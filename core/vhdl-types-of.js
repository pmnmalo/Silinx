// The type of a VHDL expression, worked out once by the type pass (core/vhdl-types.js, #9697) and kept for the tools that
// ask (#9759): the pass run over a design's sources, the names each place sees remembered.
//
//   const types = vhdlTypes([{ path, text, standard? }], { standard: '93' });
//   types.typeOf(expression, { file, line, col }, wanted)
//     -> { name, base, signed, range, width, overload }, or null when it is not known
//
// expression: the front end's own (docs/IR.md). Its place: where the statement or the declaration that holds it starts,
// as the front end's `loc` says. wanted: what its place takes, a type typeOf gave (an assignment's target's), for what has
// no type of its own (a literal, an aggregate, an & of elements), and the length of (others => …); without it, null.
// Without the lengths, for a tool that asks for every expression of a design:
//   types.chosen(expression, place, base) -> { base, overload } or null   (base: the type wanted, a typeOf's base)
//   types.functionAt(name, place) -> { params: [type], ret } of the function declared at a place, or null
//   name      the base type's ('unsigned'; a subtype's is its type's: 'integer' of a natural)
//   base      the type itself, one object each: two expressions of one type have the same
//   signed    true: signed, integer and real; false: unsigned; null: the type says no sign
//   range     { left, dir, right } of an array, where a declaration or a slice gives it, else null
//   width     an array's length, 1 of a std_logic or a bit; null: not known, or no such thing (an integer, a boolean)
//             (a length and a bound: { n, e }, core/vhdl-types-width.js)
//   overload  of an operator or a call, the declaration it is: { name, pkg: 'ieee.numeric_std', a design's package, or null
//             (declared in the unit), params: [type], ret, node }; { name, predefined: true, params } an operator with no
//             declaration; null for the rest, and when more than one fits
//
// Not known: a name or an operator that is not declared in the sources, an expression with an error, one that may be of
// more than one type. Isomorphic; loaded by the tools that ask, not at the page's start.
import { Pass } from './vhdl-types.js';
import { readVhdl } from './vhdl-types-parse.js';
import { passExpr } from './vhdl-types-ir.js';
import { Declarer } from './vhdl-types-scope.js';
import { goes, isVector, unify } from './vhdl-types-ops.js';
import { before, widthOf } from './vhdl-types-width.js';

/** The declarations read as the pass does, each keeping its own node and scope, for its range. */
class KeptDeclarer extends Declarer {
  declare(d, scope) {
    this.w.place(d, scope);
    super.declare(d, scope);
    if (!d.name || !['obj', 'type', 'subtype', 'fn'].includes(d.k)) return;
    const made = scope.names.get(d.name)?.at(-1);
    if (made) Object.assign(made, { node: d, at: scope });
    if (d.k === 'type' && d.def && made?.t) made.t.def = { node: d.def, at: scope };
  }
}

/** The pass, the scope of each place remembered. */
class KeptPass extends Pass {
  constructor(files, std) {
    super(files, std);
    this.places = new Map();   // file -> [{ line, col, after, scope }]
    this.quiet = false;   // (what is read is not at its own place: a standard package, a component's ports at an instance)
    this.last = null;
    this.declarer = new KeptDeclarer(this);
  }
  place(e, scope, after = 0) {
    if (this.quiet || !this.file) return;
    if (!this.places.has(this.file)) this.places.set(this.file, []);
    this.last = { line: e.line, col: e.col, after, scope };
    this.places.get(this.file).push(this.last);
  }
  /** Read what `read` reads, the place it is read from then as it was (a unit read where it is first named). */
  aside(read, quiet = false) {
    const before = [this.last, this.quiet];
    this.quiet = quiet;
    try { return read(); } finally { [this.last, this.quiet] = before; }
  }
  packageScope(lib, name) {
    const std = lib === 'ieee' || lib === 'std';
    const s = this.aside(() => super.packageScope(lib, name), std);
    if (s && !s.pkg) s.pkg = std ? `${lib}.${name}` : name;
    return s;
  }
  entityScope(name) { return this.aside(() => super.entityScope(name)); }
  instance(s, scope) { this.aside(() => super.instance(s, scope), true); }
  statement(s, scope, ret) {
    this.place(s, scope);
    super.statement(s, scope, ret);
    // (what follows the statements in it, an elsif's condition, is of its scope again)
    if (this.last) this.place(this.last, scope, this.last.after + 1);
  }
  subprogram(d, scope) {
    super.subprogram(d, scope);
    if (this.last) this.place(this.last, scope, this.last.after + 1);
  }
  /** Where the statement labelled at a place starts: the front end's place is its label's, the pass's is after it. */
  unlabelled(file, line, col) {
    const f = this.files.find(x => x.path === file);
    f.lines ||= f.text.split('\n');
    const label = LABEL.exec(f.lines[line - 1]?.slice(col - 1) ?? '');
    if (!label) return [line, col];
    for (col += label[0].length; line <= f.lines.length; line++, col = 1) {
      const rest = f.lines[line - 1].slice(col - 1).replace(/--.*/, '');
      if (rest.trim()) return [line, col + rest.search(/\S/)];
    }
    return [line, col];
  }
  scopeAt({ file, line, col }) {
    const list = this.places.get(file);
    if (!list) return null;
    if (!list.starts) {
      // (what starts there: its scope; one place met twice: the first)
      list.starts = new Map();
      for (const p of list) if (!p.after && !list.starts.has(`${p.line}:${p.col}`)) list.starts.set(`${p.line}:${p.col}`, p.scope);
      list.sort((a, b) => a.line - b.line || a.col - b.col || a.after - b.after);
    }
    // (a line alone: what starts first on it)
    col ??= list.find(p => p.line === line && !p.after)?.col ?? 1;
    const start = list.starts.get(`${line}:${col}`);
    if (start) return start;
    [line, col] = this.unlabelled(file, line, col);
    const own = list.starts.get(`${line}:${col}`);
    if (own) return own;
    let lo = 0, hi = list.length;
    while (lo < hi) { const m = (lo + hi) >> 1, p = list[m]; if (p.line < line || (p.line === line && p.col <= col)) lo = m + 1; else hi = m; }
    return list[lo - 1]?.scope ?? null;
  }
}

const LABEL = /^(?:\w+|\\[^\\]+\\)\s*:(?!=)/;
const SPECIAL = new Set(['uint', 'ureal', 'str', 'agg', 'cat', 'any', 'incomplete']);
const uniq = list => [...new Set(list)];

/** What an expression is, from the types the pass gives it and the one its place wants: { t, overload, of } (of: what its
 *  operands or its arguments are wanted as, the overload's parameters). */
class Resolver {
  constructor(pass) { this.pass = pass; }

  /** The one type of e (wanted: a type, or null), null when there is none, or more. */
  type(e, scope, wanted = null) {
    const set = this.pass.value(e, scope), S = this.pass.standard;
    if (set.some(t => t.kind === 'any')) return null;
    if (wanted && wanted.kind !== 'any') {
      const got = uniq(set.map(t => unify(t, wanted)).filter(Boolean));
      return got.length === 1 && !SPECIAL.has(got[0].kind) ? got[0] : got.length ? wanted : null;
    }
    if (set.length !== 1) return null;
    const [t] = set;
    if (t.kind === 'uint') return S.integer;
    if (t.kind === 'ureal') return S.scope.names.get('real')[0].t;
    return SPECIAL.has(t.kind) ? null : t;
  }

  /** The declaration an operator or a call is, t the type of its value; { predefined }, or null. */
  overload(e, scope, t) {
    if (e.k === 'paren') return this.overload(e.e, scope, t);
    if (e.k === 'un') {
      const set = this.pass.value(e.e, scope);
      return this.operator(e.o, [set], t, scope, () => set.filter(a => this.pass.predefined.unary(e.o, a).some(r => unify(r, t))).map(a => [a]));
    }
    if (e.k === 'chain') {
      const op = e.ops.at(-1), l = this.pass.value(before(e), scope), r = this.pass.value(op.e, scope);
      return this.operator(op.o, [l, r], t, scope, () => l.flatMap(a => r.filter(b => this.pass.predefined.binary(op.o, a, b).some(x => unify(x, t))).map(b => [a, b])));
    }
    if (e.k !== 'call' && e.k !== 'id' && e.k !== 'sel') return null;
    const args = e.k === 'call' ? e.args : [];
    const { fns } = this.pass.den(e.k === 'call' ? e.p : e, scope);
    const fit = (fns || []).filter(f => f.d === 'fn' && f.ret && unify(f.ret, t) && this.pass.matches(f, args, scope));
    return this.one(fit, () => (args.length ? this.pass.associate(fit[0], args) : []));
  }
  operator(o, sets, t, scope, predefined) {
    const fit = this.pass.operatorsOf(o, sets.length, scope).filter(f => unify(f.ret, t) && sets.every((s, k) => goes(s, f.params[k].t)));
    // (a declared operator before the one its type has: std_logic_unsigned's = of two std_logic_vector, as the tools take it)
    if (fit.length) return this.one(fit);
    const pairs = predefined();
    if (pairs.length !== 1) return null;
    let [a, b] = pairs[0];
    // (an array's logical and relational operators, its two operands of one type; a shift's amount an integer)
    const u = b && o !== '&' && unify(a, b);
    if (u) a = b = u;
    return { name: o, predefined: true, params: b ? [a, b] : [a], pkg: null };
  }
  one(fit, pairs = null) {
    // (one declaration used twice, through two clauses, is one; two are two)
    const all = uniq(fit);
    if (all.length !== 1) return null;
    const [f] = all;
    return { name: f.name.replace(/"/g, ''), pkg: f.at?.pkg ?? null, params: f.params.map(p => p.t), names: f.params.map(p => p.name), ret: f.ret, node: f.node, at: f.at, ...(pairs ? { pairs: pairs() } : {}) };
  }
}

const signOf = (t) => {
  if (['int', 'real'].includes(t.kind)) return true;
  if (!isVector(t) || (t.name !== 'signed' && t.name !== 'unsigned')) return null;
  return t.name === 'signed';
};

/** A design's types, asked by the front end's expressions: { typeOf(expression, place, wanted) }. */
export function vhdlTypes(sources, { standard = '93' } = {}) {
  const files = [], of = new Map(), passes = new Map();
  for (const { path, text, standard: own } of sources) {
    // (what this pass cannot read, the front end reports: no type is known there)
    try { files.push({ path, text: String(text ?? ''), std: own || standard, units: readVhdl(String(text ?? '')) }); of.set(path, own || standard); } catch { /* not read */ }
  }
  const passOf = (std) => {
    if (!passes.has(std)) {
      const p = new KeptPass(files, std);
      for (const f of files) if (f.std === std) try { p.check(f); } catch (e) { if (!(e instanceof RangeError)) throw e; }
      p.resolver = new Resolver(p);
      passes.set(std, p);
    }
    return passes.get(std);
  };
  const at = (place) => {
    const std = of.get(place.file), pass = std && passOf(std), scope = pass && pass.scopeAt(place);
    return scope ? { pass, scope } : null;
  };
  const chosen = (expression, place, wanted = null) => {
    const p = expression && at(place);
    if (!p) return null;
    const e = passExpr(expression), base = p.pass.resolver.type(e, p.scope, wanted);
    return base && { base, overload: p.pass.resolver.overload(e, p.scope, base) };
  };
  const functionAt = (name, place) => {
    const f = at(place)?.scope.names.get(name)?.find(d => d.d === 'fn' && d.node?.line === place.line && d.node.col === place.col);
    return f ? { params: f.params.map(p => p.t), ret: f.ret } : null;
  };
  const typeOf = (expression, place, wanted = null) => {
    const c = chosen(expression, place, wanted?.base ?? null);
    if (!c) return null;
    const { pass, scope } = at(place), e = passExpr(expression), { base: t, overload: o } = c;
    let { width, range } = widthOf(pass, e, scope, t);
    // ((others => '0'): as long as what its place wants)
    if (!width && wanted && e.k === 'agg') ({ width, range } = wanted);
    return { name: t.name, base: t, signed: signOf(t), range, width, overload: o && { name: o.name, pkg: o.pkg, params: o.params, ...(o.predefined ? { predefined: true } : { ret: o.ret, node: o.node }) } };
  };
  return { typeOf, chosen, functionAt };
}
