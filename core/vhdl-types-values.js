// The VHDL type pass's expressions (#9697): the types an expression may be of, from its parts up: what its names are,
// the overloads its operators and calls find (the packages' and the design's own), its indexes, attributes and
// conversions; and, from its place down, whether it goes with the type wanted there.
//
//   value(e, scope)             -> [type]: every type e may be of; [ANY] when it is not known, or was reported
//   expect(e, type, scope, …)   e where a value of `type` is wanted
import { boundsOfElement, boundsOfField, choiceOutside } from './vhdl-types-static.js';
import { before, markBounds } from './vhdl-types-width.js';
import { declaredOperator, operatorFor } from './vhdl-types-declared.js';
import { AGG, ANY, UINT, UREAL, converts, goes, isAny, isDiscrete, isInt, isVector, strOf, unify } from './vhdl-types-ops.js';

const LOGICAL = new Set(['and', 'or', 'xor', 'xnor', 'nand', 'nor']);
const RELATION = new Set(['=', '/=', '<', '<=', '>', '>=']);
const bare = e => { while (e && e.k === 'paren') e = e.e; return e; };

const uniq = set => (set.length < 2 ? set : [...new Set(set)]);
const required = params => params.filter(p => !p.opt).length;

export const valueMethods = {
  value(e, scope) {
    let t = this.types.get(e);
    if (!t) {
      t = this.typesOf(e, scope);
      this.types.set(e, t);
      this.count.values++;
      if (isAny(t)) this.count.unknown++;
    }
    return t;
  },

  typesOf(e, scope) {
    switch (e.k) {
      case 'int': return [UINT];
      case 'real': return [UREAL];
      case 'phys': { const u = scope.lookup(e.n).find(d => d.d === 'unit'); return [u ? u.t : ANY]; }
      case 'char': return this.character(e.v, scope);
      case 'str': return [strOf(e.v)];
      case 'bits': return [strOf(e.v)];
      case 'paren': return this.value(e.e, scope);
      case 'agg': for (const it of e.items) if (it.e.k !== 'range' && it.e.k !== 'sub') this.value(it.e, scope); return [AGG];
      case 'un': return this.unary(e, scope);
      case 'chain': return this.chain(e, scope);
      case 'qual': {
        const t = this.den(e.p, scope).type || ANY;
        if (t !== ANY) this.expect(e.e, t, scope, 'qualified', { type: t, bounds: () => markBounds(this, e.p, scope) }); else this.value(e.e, scope);
        return [t];
      }
      case 'attr': return this.attribute(e, scope);
      case 'id': case 'sel': case 'call': return this.named(this.den(e, scope));
      default: return [ANY];
    }
  },
  named(den) {
    if (den.value) return den.value;
    if (!den.fns) return [ANY];
    const out = den.fns.filter(d => d.d === 'lit' || (d.ret && !required(d.params))).map(d => d.t || d.ret);
    return out.length ? uniq(out) : [ANY];
  },
  character(c, scope) {
    const lits = scope.lookup(`'${c}'`).filter(d => d.d === 'lit').map(d => d.t);
    // (a std_logic's letter in lower case: as in a string, core/vhdl-types-ops.js)
    if (/[uxzwlh]/.test(c)) for (const d of scope.lookup(`'${c.toUpperCase()}'`)) if (d.d === 'lit' && d.t.logic) lits.push(d.t);
    return lits.length ? uniq(lits) : [ANY];
  },

  // ----------------------------------------------------------------- names
  /** What a name is: { value: [type] }, { type }, { fns: [declaration] }, { pkg: scope }, {} (not known). */
  den(e, scope) {
    let d = this.dens.get(e);
    if (!d) this.dens.set(e, d = this.denOf(e, scope));
    return d;
  },
  denOf(e, scope) {
    if (e.k === 'id') return this.decls(scope.lookup(e.n));
    if (e.k === 'call') return this.call(e, scope);
    if (e.k === 'attr') return e.a === 'base' || e.a === 'subtype' || e.a === 'element' ? this.typeAttribute(e, scope) : { value: this.value(e, scope) };
    if (e.k !== 'sel') return { value: this.value(e, scope) };
    // (lib.pkg, pkg.name, record.field, pointer.all)
    let p = this.den(e.p, scope);
    if (e.p.k === 'id' && !scope.lookup(e.p.n).length) {
      const pkg = this.packageScope(e.p.n, e.n);
      if (pkg) return { pkg };
      const own = this.packageScope('work', e.p.n);
      if (own) p = { pkg: own };
    }
    if (p.pkg) return this.decls(p.pkg.names.get(e.n) || []);
    const set = p.value || (p.fns ? this.named(p) : [ANY]);
    const out = [];
    for (const t0 of set) {
      if (t0.kind === 'access' && e.n === 'all') { out.push(t0.to); continue; }
      const t = t0.kind === 'access' ? t0.to : t0;
      if (t.kind === 'record' && t.fields.has(e.n)) out.push(t.fields.get(e.n));
    }
    return out.length ? { value: uniq(out) } : {};
  },
  decls(ds) {
    if (!ds.length) return {};
    const [d] = ds;
    if (d.d === 'fn' || d.d === 'lit') return { fns: ds };
    if (d.d === 'obj' || d.d === 'unit') return { value: [d.t] };
    if (d.d === 'type') return { type: d.t };
    return d.d === 'pkg' ? { pkg: d.scope } : {};
  },

  /** p(…): a conversion, a call, an index or a slice. */
  call(e, scope) {
    const p = this.den(e.p, scope);
    if (p.type) return { value: [this.conversion(e, p.type, scope)] };
    if (p.value) return { value: this.indexed(e, p.value, scope) };
    for (const a of e.args) if (a.e && !this.isRange(a.e, scope)) this.value(a.e, scope);
    if (!p.fns) return {};
    const fns = p.fns.filter(d => d.d === 'fn' && d.ret);
    if (!fns.length) return {};
    const found = fns.filter(f => this.matches(f, e.args, scope));
    const out = found.map(f => f.ret);
    // (a function with no parameter needed, its result indexed)
    const whole = fns.filter(f => !required(f.params)).map(f => f.ret).filter(t => t.kind === 'any' || (t.kind === 'array' && t.index.length === e.args.length));
    if (!out.length && whole.length) return { value: this.indexed(e, uniq(whole), scope) };
    if (out.length) {
      if (found.length === 1) this.intoParams(found[0], e.args, scope);
      return { value: uniq(out) };
    }
    if (!scope.open) this.badCall(e, fns, scope);
    return { value: [ANY] };
  },
  /** The arguments as the parameters take them: [[parameter, argument]], null when they do not fit in number or name. */
  associate(f, args) {
    const out = [], seen = new Set();
    for (const [k, a] of args.entries()) {
      if (a.f && a.f.k !== 'id') return out;   // (a part of a parameter: p(0) => …, not followed)
      const p = a.f ? f.params.find(x => x.name === a.f.n) : f.params[k];
      if (!p) return null;
      seen.add(p);
      out.push([p, a]);
    }
    return f.params.every(p => p.opt || seen.has(p)) ? out : null;
  },
  matches(f, args, scope) {
    const pairs = this.associate(f, args);
    return !!pairs && pairs.every(([p, a]) => !a.e || this.isRange(a.e, scope) || goes(this.value(a.e, scope), p.t));
  },
  intoParams(f, args, scope) {
    for (const [p, a] of this.associate(f, args) || []) if (a.e && bare(a.e).k === 'agg') this.expect(a.e, p.t, scope, 'argument', { name: f.name, param: p.name });
  },
  /** The report of a call no declaration of the name takes. */
  badCall(e, fns, scope) {
    const name = e.p.s || e.p.n;
    const near = fns.map(f => ({ f, pairs: this.associate(f, e.args) })).filter(x => x.pairs);
    const bad = near.map(({ pairs }) => pairs.filter(([p, a]) => a.e && !goes(this.value(a.e, scope), p.t)));
    if (!near.length) { this.report('argument-count', e, { name, given: e.args.length }); return; }
    // (the argument every declaration refuses, else the first one's)
    const a = bad[0].find(([, x]) => bad.every(b => b.some(([, y]) => y === x)))?.[1] || bad[0][0][1];
    const wanted = uniq(near.map(({ pairs }) => pairs.find(([, x]) => x === a)?.[0].t).filter(Boolean));
    this.report('argument', a.e, { name, set: this.value(a.e, scope), wanted });
  },

  conversion(e, to, scope) {
    const arg = e.args.length === 1 ? e.args[0].e : null;
    if (!arg || this.isRange(arg, scope)) return to;   // (a subtype with its constraint, in a range)
    const set = this.value(arg, scope);
    if (isAny(set) || to.kind === 'any') return to;
    const k = bare(arg).k;
    if (k === 'str' || k === 'bits' || k === 'agg') this.report(k === 'agg' ? 'conversion-aggregate' : 'conversion-literal', arg, { to });
    else if (!set.some(t => converts(t, to))) this.report('conversion', arg, { to, set });
    return to;
  },

  isRange(e, scope) {
    if (e.k === 'range' || e.k === 'sub') return true;
    if (e.k === 'attr') return e.a === 'range' || e.a === 'reverse_range';
    return (e.k === 'id' || e.k === 'sel') && !!this.den(e, scope).type;
  },
  /** An index or a slice of values of the types `set`. */
  indexed(e, set, scope) {
    const arrays = set.map(t => (t.kind === 'access' ? t.to : t)).filter(t => t.kind === 'array' && t.index.length === e.args.length);
    const ranges = e.args.map(a => !!a.e && this.isRange(a.e, scope));
    if (!arrays.length) {
      // (e(0) of a std_logic: nothing in e to index; what may be an array of a type not known is left)
      if (set.length && !set.some(t => ['any', 'array'].includes((t.kind === 'access' ? t.to : t)?.kind ?? 'any'))) this.report('indexed', e, { of: e.p, set });
      for (const [k, a] of e.args.entries()) if (a.e) { if (ranges[k]) this.rangeTypes(a.e, scope); else this.value(a.e, scope); }
      return [ANY];
    }
    for (const [k, a] of e.args.entries()) {
      if (!a.e) continue;
      if (ranges[k]) { this.checkRange(a.e, arrays[0].index[k], scope); continue; }
      const got = this.value(a.e, scope);
      if (!arrays.some(t => goes(got, t.index[k]))) this.report('index', a.e, { set: got, wanted: [arrays[0].index[k]] });
    }
    return uniq(arrays.map(t => (ranges[0] ? t : t.elem)));
  },

  // --------------------------------------------------------------- attributes
  typeAttribute(e, scope) {
    const p = this.den(e.p, scope);
    const t = p.type || (p.value?.length === 1 ? p.value[0] : ANY);
    return { type: e.a === 'element' ? (t.kind === 'array' ? t.elem : ANY) : t };
  },
  attribute(e, scope) {
    const p = this.den(e.p, scope);
    const own = p.type || null;
    const set = own ? [own] : p.value || (p.fns ? this.named(p) : [ANY]);
    const S = this.standard;
    for (const a of e.args) if (a.e && e.a !== 'range' && e.a !== 'reverse_range') this.value(a.e, scope);
    const index = () => { const t = set[0].kind === 'access' ? set[0].to : set[0]; return t.kind === 'array' ? [t.index[Number(e.args[0]?.e?.v || 1) - 1] || ANY] : null; };
    const argument = (wanted) => {
      if (wanted && e.args[0]?.e && !goes(this.value(e.args[0].e, scope), wanted)) this.report('argument', e.args[0].e, { name: `'${e.a}`, set: this.value(e.args[0].e, scope), wanted: [wanted] });
    };
    switch (e.a) {
      case 'event': case 'active': case 'stable': case 'quiet': case 'ascending': case 'driving': return [S.bool];
      case 'last_value': case 'delayed': case 'driving_value': return set;
      case 'last_event': case 'last_active': return [S.time];
      case 'length': return [UINT];
      case 'left': case 'right': case 'high': case 'low': return index() || (own ? [own] : [ANY]);
      case 'range': case 'reverse_range': return index() || [ANY];
      case 'image': argument(own); return [S.string];
      case 'pos': argument(own); return [UINT];
      case 'value': return own ? [own] : [ANY];
      case 'val': return own ? [own] : [ANY];
      case 'succ': case 'pred': case 'leftof': case 'rightof': argument(own); return own ? [own] : [ANY];
      case 'instance_name': case 'path_name': case 'simple_name': return [S.string];
      default: { const d = scope.lookup(`'${e.a}`)[0]; return [d?.t || ANY]; }
    }
  },

  // --------------------------------------------------------------- operators
  chain(e, scope) {
    let l = this.value(e.first, scope), left = e.first;
    const logical = LOGICAL.has(e.ops[0].o);
    if (logical && e.ops.length > 1 && (e.ops.some(x => x.o !== e.ops[0].o) || e.ops[0].o === 'nand' || e.ops[0].o === 'nor')) {
      const at = e.ops.find((x, k) => k && (x.o !== e.ops[0].o || x.o === 'nand' || x.o === 'nor'));
      this.report('mixed-logic', at, { ops: uniq(e.ops.map(x => x.o)), e });
    }
    for (const op of e.ops) {
      const r = this.value(op.e, scope);
      l = this.operator(op.o, l, r, { left, right: op.e, op, scope });
      left = null;
    }
    return l;
  },
  operator(o, l, r, at) {
    const { scope } = at;
    const unknown = isAny(l) || isAny(r);
    const out = [];
    if (unknown) { if (RELATION.has(o)) out.push(this.standard.bool); }
    else for (const a of l) for (const b of r) out.push(...this.predefined.binary(o, a, b));
    this.uncalled(o, [l, r], at.op, scope);
    for (const f of this.operatorsOf(o, 2, scope)) if (goes(l, f.params[0].t) && goes(r, f.params[1].t)) out.push(f.ret);
    // (an operand not known: the result is, but for a comparison's)
    if (unknown) return RELATION.has(o) && !scope.open ? uniq(out) : [ANY];
    if (out.length) return isAny(out) ? [ANY] : uniq(out);
    if (!scope.open) this.report('operator', at.op, { o, l, r, left: at.left, right: at.right, scope });
    return [ANY];
  },
  unary(e, scope) {
    const set = this.value(e.e, scope);
    if (isAny(set)) return e.o === '??' ? [this.standard.bool] : [ANY];
    const out = set.flatMap(t => this.predefined.unary(e.o, t));
    this.uncalled(e.o, [set], e, scope);
    for (const f of this.operatorsOf(e.o, 1, scope)) if (goes(set, f.params[0].t)) out.push(f.ret);
    if (out.length) return uniq(out);
    if (!scope.open) this.report('operator', e, { o: e.o, l: set, r: null, left: e.e, scope });
    return [ANY];
  },
  /** An operator of the design's own, which the front end does not call (#10469). */
  uncalled(o, sets, at, scope) {
    const f = declaredOperator(sets, this.operatorsOf(o, sets.length, scope));
    if (f) this.once('declared-operator', at, { o, file: f.file, line: f.node.line, here: this.file });
  },
  /** The last operator of e, whose value is wanted as a t: the design's own, when no other gives one (#12080). */
  operatorWanted(e, t, scope) {
    const at = e.k === 'un' ? e : e.ops.at(-1), fns = this.operatorsOf(at.o, e.k === 'un' ? 1 : 2, scope);
    if (!fns.some(f => f.file)) return;
    const sets = (e.k === 'un' ? [e.e] : [before(e), at.e]).map(x => this.value(x, scope));
    if (sets.some(isAny)) return;
    const own = this.predefined, made = e.k === 'un' ? sets[0].flatMap(a => own.unary(at.o, a)) : sets[0].flatMap(a => sets[1].flatMap(b => own.binary(at.o, a, b)));
    const f = operatorFor(sets, fns, t, made);
    if (f) this.once('declared-operator', at, { o: at.o, file: f.file, line: f.node.line, here: this.file });
  },
  operatorsOf(o, n, scope) {
    const key = `${o} ${n}`;
    let r = (scope.operators ||= new Map()).get(key);
    if (!r) scope.operators.set(key, r = scope.lookup(`"${o}"`).filter(d => d.d === 'fn' && d.ret && d.params.length === n));
    return r;
  },

  // ----------------------------------------------------- what a place wants
  /** e where a value of type t is wanted: reported by `rule` when none of its types is t. */
  expect(e, t, scope, rule, more = {}) {
    const x = bare(e);
    if (x.k === 'agg' && (t.kind === 'array' || t.kind === 'record')) { this.aggregate(x, t, scope, more.bounds, more.into); return; }
    const set = this.value(e, scope);
    if (!goes(set, t)) this.report(rule, e, { set, wanted: [t], ...more }); else this.called.settle(e, t, scope);
  },
  /** An aggregate where a value of type t is wanted; bounds(): the range of what takes it, `into` its name, when it has one. */
  aggregate(e, t, scope, bounds = null, into = null) {
    if (t.kind === 'record') {
      const fields = [...t.fields];
      e.items.forEach((it, k) => {
        const names = it.ch ? it.ch.filter(c => c.k === 'id').map(c => c.n) : [fields[k]?.[0]];
        for (const n of names) if (t.fields.has(n)) this.expect(it.e, t.fields.get(n), scope, 'element', { of: t, bounds: () => boundsOfField(this, t, n) });
        if (!names.length) this.value(it.e, scope);
      });
      return;
    }
    const [index, ...rest] = t.index;
    const elem = rest.length ? { kind: 'array', name: t.name, index: rest, elem: t.elem } : t.elem;
    // (with others, its choices are of the range it is given to; without, it has its own: only its length counts)
    const within = !this.maybe && e.items.some(it => it.ch?.some(c => c.k === 'others')) && e.items.length > 1 ? bounds?.() : null;
    for (const it of e.items) {
      for (const c of it.ch || []) if (c.k !== 'others') {
        this.checkRange(c, index, scope);
        const out = within && !this.reported.has(c) && choiceOutside(this, c, scope, within);
        if (out) this.report('choice-range', c, { out, within, into });
      }
      if (this.isRange(it.e, scope)) continue;
      // (VHDL-2008: an array of the type itself among its elements, (a, "00"))
      if (this.std === '2008' && !it.ch?.some(c => c.k === 'others') && isVector(t) && bare(it.e).k !== 'agg' && goes(this.value(it.e, scope), t)) {
        // (0 => f(x): f's value is an element, though one of its functions returns an array, #11990)
        const either = goes(this.value(it.e, scope), elem);
        if (!either) this.called.settle(it.e, t, scope);
        if (!either || !it.ch || it.ch.some(c => this.isRange(c, scope))) continue;
      }
      if (rest.length && bare(it.e).k !== 'agg') { this.value(it.e, scope); continue; }   // (a string for a row)
      this.expect(it.e, elem, scope, 'element', { of: t, ...(!rest.length && { bounds: () => boundsOfElement(this, t) }) });
    }
  },

  /** A condition: a boolean, or in VHDL-2008 what ?? takes. */
  condition(e, scope) {
    if (!e) return;
    const set = this.value(e, scope);
    if (isAny(set) || goes(set, this.standard.bool)) { this.called.settle(e, isAny(set) ? null : this.standard.bool, scope); return; }
    // (if '1' then in VHDL-2008: no source says whether ?? takes a literal alone, so nothing is said of it, neither
    // there nor, of a VHDL-93 file, that VHDL-2008 accepts it)
    const unsure = this.std === '2008' && bare(e).k === 'char';
    if (this.std === '2008' && !unsure) {
      if (set.some(t => this.predefined.unary('??', t).length) || this.operatorsOf('??', 1, scope).some(f => goes(set, f.params[0].t)) || scope.open) { this.called.settle(e, null, scope); return; }
    }
    this.report('condition', e, { set, unsure });
  },

  // ------------------------------------------------------------------ ranges
  /** The types of a discrete range's values: l to r, a type, x'range, a subtype. */
  rangeTypes(r, scope) {
    if (r.k === 'any') return [ANY];
    if (r.k === 'range') {
      const l = this.value(r.l, scope), h = this.value(r.r, scope), out = [];
      for (const a of l) for (const b of h) { const u = unify(a, b); if (u) out.push(u); }
      const of = uniq(out.map(t => (t.kind === 'uint' ? this.standard.integer : t)));   // (1 + 2 downto 0: integers)
      for (const x of [r.l, r.r]) this.called.settle(x, of.length === 1 ? of[0] : null, scope);
      if (out.length) return uniq(out);
      this.once('range', r, { set: l, right: h });
      return [ANY];
    }
    if (r.k === 'sub') { const t = this.declarer.sub(r, scope); return [t]; }
    if (r.k === 'id' || r.k === 'sel') { const { type } = this.den(r, scope); if (type) return [type]; }
    return this.value(r, scope);
  },
  /** The index type of an array's definition, or a loop's parameter's. */
  indexType(r, scope) {
    const set = this.rangeTypes(r, scope).filter(t => t.kind !== 'uint');
    if (!set.length) return this.standard.integer;
    return set.length === 1 ? set[0] : ANY;
  },
  /** A range, or one value, where type t's are wanted (a constraint, a slice, a choice). */
  checkRange(r, t, scope) {
    if (r.k === 'open') return;
    const set = this.rangeTypes(r, scope);
    if (!goes(set, t)) this.once('index', r, { set, wanted: [t] });
  },
  /** A loop's or a generate's parameter's type; its range is of a discrete type. */
  loopType(r, scope) {
    const set = this.rangeTypes(r, scope);
    if (!isAny(set) && !set.some(isDiscrete)) { this.once('range', r, { set, right: set }); return ANY; }
    return set.every(isInt) && set.some(t => t.kind === 'uint') ? this.standard.integer : set.length === 1 ? set[0] : ANY;
  },
};
