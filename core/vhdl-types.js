// The types of VHDL's expressions checked (#9697): a condition is a boolean, an operator is one declared for its
// operands' types, a call's arguments and an instance's ports go with their declarations, as do a case's choices, the
// indexes, the ranges, the values assigned; IEEE 1076-1993 or -2008.
//
//   checkVhdlTypes([{ path, text, standard?: '93' | '2008' }], { standard: '93', primitive?: name => its entity's VHDL, or null })
//     -> { findings: [{ file, line, col, rule, severity, message, in2008?: legal in VHDL-2008 }],
//          unread: [{ file, why }],                  the files this pass cannot read (nothing is said of them)
//          count: { values, unknown },               the expressions typed, and those whose type is not known
//          passes: [Pass] }                          the pass of each standard, with the instances it read
//
// Nothing is said of an expression whose type is not known (a package that is not here, an external name, a Verilog
// module's port): a false error on correct code is worse than a missed one. The design checks call it
// (core/lint-vhdl-types.js: Check Syntax, the flows, the grader, the MCP server); scripts/vhdl-types-measure.mjs measures it.
import { readVhdl } from './vhdl-types-parse.js';
import { ANY, UINT, isAny, predefined, unify } from './vhdl-types-ops.js';
import { COMPONENTS_ONLY, standardPackage } from './vhdl-types-std.js';
import { Declarer, Scope } from './vhdl-types-scope.js';
import { valueMethods } from './vhdl-types-values.js';
import { Resolver } from './vhdl-types-resolve.js';
import { Called } from './vhdl-types-called.js';
import { losesInXst, varying } from './vhdl-types-static.js';
import { boundsOfName, subtypeBounds } from './vhdl-types-width.js';
import { uncovered } from './vhdl-types-cover.js';
import { typeMessage } from './vhdl-types-messages.js';

/** Each rule's severity (#9697, the maintainer's decision): an error is what the language does not allow, the
 *  conversion of an aggregate too, whatever a synthesizer makes of it; a warning, a choice that XST builds wrong (#10242). */
export const TYPE_SEVERITY = {
  condition: 'error', operator: 'error', 'declared-operator': 'error', 'other-overload': 'error', 'mixed-logic': 'error', argument: 'error', 'argument-count': 'error', conversion: 'error', 'conversion-literal': 'error',
  'conversion-aggregate': 'error', qualified: 'error', port: 'error', generic: 'error', choice: 'error', index: 'error', indexed: 'error', range: 'error', element: 'error', value: 'error',
  'choice-static': 'error', 'choice-missing': 'error', 'choice-range': 'error', 'choice-select': 'warning', 'choice-deferred': 'warning',
};
export const TYPE_RULES = Object.keys(TYPE_SEVERITY);

/** A design's units in one standard: its packages' scopes, made when they are first used, and the pass over each file. */
export class Pass {
  constructor(files, std, primitive = null) {
    this.std = std;
    this.primitive = primitive;
    this.files = files;
    this.types = new Map();
    this.dens = new Map();
    this.packages = new Map();
    this.entities = new Map();
    this.findings = [];
    this.reported = new Set();
    this.count = { values: 0, unknown: 0 };
    this.file = null;
    this.declarer = new Declarer(this);
    this.resolver = new Resolver(this);
    this.called = new Called(this);
    this.instances = [];   // (each instance read, with its declarations, for core/lint-port-lengths.js)
    this.maybe = 0;   // (in how many conditional generates: what they hold may not be in the design)
    this.units = new Map();
    for (const f of files) for (const u of f.units) if (u.k === 'package' || u.k === 'entity') { const key = `${u.k} ${u.name}`; if (!this.units.has(key)) this.units.set(key, { u, file: f.path }); }
    // (STANDARD's own types, which its own declarations need: made as it is read)
    this.standard = { integer: UINT };
    this.predefined = null;
    const s = this.packageScope('std', 'standard');
    const t = n => s.names.get(n).find(d => d.d === 'type').t;
    Object.assign(this.standard, { scope: s, bool: t('boolean'), bit: t('bit'), bitv: t('bit_vector'), string: t('string'), time: t('time'), integer: t('integer'), severity: t('severity_level') });
    this.predefined = predefined(this.standard, std);
  }

  noOperators(lib) { return COMPONENTS_ONLY.has(lib); }
  root() {
    const s = new Scope(null, this);
    if (this.standard.scope) s.imports.push({ from: this.standard.scope, name: null });
    return s;
  }
  /** The scope of a package's declarations, null when it is not known. */
  packageScope(lib, name) {
    const std = lib === 'ieee' || lib === 'std';
    const key = std ? `${lib}.${name}` : name;
    if (this.packages.has(key)) return this.packages.get(key);
    const known = std ? standardPackage(lib, name, this.std) : this.units.get(`package ${name}`);
    if (!known) { this.packages.set(key, null); return null; }
    const s = this.root();
    this.packages.set(key, s);
    const file = this.file;
    if (std) this.file = null;
    if (std) for (const u of known.uses) s.imports.push({ from: this.packageScope(...u.split('.')), name: null });
    else { this.file = known.file; this.uses(known.u, s); s.unknown ||= !!known.u.open; }
    for (const d of std ? known.decls : known.u.decls) this.declarer.declare(d, s);
    if (!std) for (const d of known.u.decls) if (d.k === 'obj' && d.cls === 'constant' && !d.init) for (const x of s.names.get(d.name) || []) x.deferred = true;
    this.file = file;
    return s;
  }
  uses(u, scope) { for (const e of u.uses) this.declarer.use(e, scope); }

  /** An entity's scope: its generics, its ports and its declarations. */
  /** The scope of a primitive's ports, a component no declaration in reach is of (the libraries' packages are not read); null of another. */
  primitiveScope(name) {
    const key = `primitive ${name}`;
    if (!this.units.has(key)) {
      const text = this.primitive?.(name), u = text && readVhdl(text).find(x => x.k === 'entity');
      this.units.set(key, u ? { u, file: null } : null);
    }
    return this.units.get(key) && this.entityScope(name, 'primitive');
  }
  entityScope(name, kind = 'entity') {
    const key = `${kind} ${name}`;
    if (this.entities.has(key)) return this.entities.get(key);
    const known = this.units.get(key);
    if (!known) { this.entities.set(key, null); return null; }
    const file = this.file;
    this.file = known.file;
    const s = this.root();
    this.entities.set(key, s);
    this.uses(known.u, s);
    for (const d of [...known.u.generics, ...known.u.ports, ...known.u.decls]) this.declarer.declare(d, s);
    for (const p of known.u.ports) for (const d of s.names.get(p.name) || []) d.port = true;
    for (const g of known.u.generics) for (const d of s.names.get(g.name) || []) if (d.node === g) d.generic = true;
    this.file = file;
    return s;
  }

  report(rule, e, data) {
    this.reported.add(e);
    this.findings.push({ file: this.file, line: e.line, col: e.col, rule, severity: TYPE_SEVERITY[rule], message: typeMessage(rule, { ...data, at: data.e || e, std: this.std }), ...(data.unsure && { unsure: true }) });
  }
  once(rule, e, data) { if (!this.reported.has(e)) this.report(rule, e, data); }

  // ------------------------------------------------------------------- the walk
  check(f) {
    this.file = f.path;
    for (const u of f.units) {
      if (u.k === 'package') { const s = this.packageScope('work', u.name); this.declarations(u.decls, s, false); }
      else if (u.k === 'body') {
        const p = this.packageScope('work', u.name);
        const s = new Scope(p || this.root(), this);
        if (!p) s.unknown = true;
        this.uses(u, s);
        this.declarations(u.decls, s);
      } else if (u.k === 'entity') {
        const s = this.entityScope(u.name);
        for (const d of [...u.generics, ...u.ports]) this.initial(d, s);
        this.declarations(u.decls, s, false);
        this.statements(u.items, s);
      } else {
        const e = this.entityScope(u.of);
        const s = new Scope(e || this.root(), this);
        if (!e) s.unknown = true;
        this.uses(u, s);
        this.declarations(u.decls, s);
        this.statements(u.items, s);
      }
    }
  }
  initial(d, scope) { if (d.init) this.expect(d.init, this.declarer.sub(d.sub, scope), scope, 'value', { to: d.name, bounds: () => subtypeBounds(this, d.sub, scope), into: d.name }); }
  declarations(decls, scope, declare = true) {
    for (const d of decls || []) {
      if (declare) this.declarer.declare(d, scope);
      if (d.k === 'obj') this.initial(d, scope);
      else if (d.k === 'spec') this.value(d.e, scope);
      else if (d.k === 'fn') this.subprogram(d, scope);
      else if (d.k === 'comp') {
        const s = new Scope(scope, this);
        for (const p of [...d.generics, ...d.ports]) { this.declarer.declare(p, s); this.initial(p, s); }
      }
    }
  }
  subprogram(d, scope) {
    const s = new Scope(scope, this);
    for (const p of d.params) { this.declarer.declare(p, s); this.initial(p, s); }
    if (!d.body) return;
    this.declarations(d.decls, s);
    this.statements(d.body, s, d.ret ? this.declarer.sub(d.ret, scope) : null);
  }

  statements(list, scope, ret = null) { for (const s of list || []) this.statement(s, scope, ret); }
  statement(s, scope, ret) {
    const inner = (x) => {
      const n = new Scope(scope, this);
      this.declarations(x.decls, n);
      if (s.generate) this.maybe++;
      this.statements(x.body || x.items, n, ret);
      if (s.generate) this.maybe--;
    };
    switch (s.k) {
      case 'if': for (const b of s.branches) { this.condition(b.c, scope); inner(b); } break;
      case 'case': {
        const set = this.value(s.e, scope);
        this.called.selector(s.e, s.alts, scope);
        for (const a of s.alts) { this.choices(a.ch, set, scope, s.e); inner(a); }
        const missing = uncovered(this, s, set, scope);
        if (missing) this.report('choice-missing', s, missing);
        break;
      }
      case 'for': {
        const n = new Scope(scope, this);
        n.add(s.v, { d: 'obj', t: this.loopType(s.r, scope), loop: !s.generate, over: s.r, in: scope });
        this.declarations(s.decls, n);
        this.statements(s.body, n, ret);
        break;
      }
      case 'while': this.condition(s.c, scope); this.statements(s.body, scope, ret); break;
      case 'process': case 'block': this.condition(s.c, scope); inner(s); break;
      case 'asg': {
        const t = this.target(s.t, scope);
        for (const a of s.alts) { this.waves(a.e, t, s, scope); this.condition(a.c, scope); }
        break;
      }
      case 'selasg': {
        const set = this.value(s.e, scope), t = this.target(s.t, scope);
        this.called.selector(s.e, s.alts, scope);
        for (const a of s.alts) { this.waves(a.e, t, s, scope); this.choices(a.ch, set, scope, s.e, true); }
        break;
      }
      case 'call': this.procedure(s.p, scope); break;
      case 'wait': this.condition(s.c, scope); if (s.t) this.expect(s.t, this.standard.time, scope, 'value'); break;
      case 'assert':
        this.condition(s.c, scope);
        this.called.message = true;
        if (s.msg) this.expect(s.msg, this.standard.string, scope, 'value');
        this.called.message = false;
        if (s.sev) this.expect(s.sev, this.standard.severity, scope, 'value');
        break;
      case 'return': this.condition(s.c, scope); if (s.e) { if (ret) this.expect(s.e, ret, scope, 'value', { to: 'return' }); else this.value(s.e, scope); } break;
      case 'exit': this.condition(s.c, scope); break;
      case 'inst': this.instance(s, scope); break;
      default:
    }
  }
  /** The type an assignment's target wants, ANY when it is not one alone. */
  target(t, scope) {
    const set = this.value(t, scope);
    this.called.settle(t, null, scope);
    return set.length === 1 && set[0].kind !== 'agg' ? set[0] : ANY;
  }
  waves(waves, t, s, scope) {
    for (const w of waves) {
      this.expect(w.e, t, scope, 'value', { to: s.t, bounds: () => boundsOfName(this, s.t, scope), into: s.t });
      if (w.after) this.expect(w.after, this.standard.time, scope, 'value');
    }
  }
  /** A case's choices, or a with … select's (`select`), on `on`. */
  choices(ch, set, scope, on, select = false) {
    for (const c of ch) {
      if (c.k === 'others') continue;
      const got = this.rangeTypes(c, scope);
      if (!isAny(set) && !isAny(got) && !set.some(t => got.some(x => unify(x, t)))) { this.report('choice', c, { set: got, wanted: set }); continue; }
      const v = varying(this, c, scope);
      if (v) { this.report('choice-static', c, { of: v.e, what: v.what, on }); continue; }
      const lost = losesInXst(this, c, scope, select);
      if (lost) this.report(lost.rule, c, { of: lost.e });
    }
  }
  procedure(p, scope) {
    const args = p.k === 'call' ? p.args : [];
    for (const a of args) if (a.e && !this.isRange(a.e, scope)) this.value(a.e, scope);
    const den = this.den(p.k === 'call' ? p.p : p, scope);
    const fns = (den.fns || []).filter(d => d.d === 'fn' && !d.ret);
    if (!fns.length || scope.open) return;
    const found = fns.filter(f => this.matches(f, args, scope));
    this.called.procedure(p, args, found, fns, scope);
    if (found.length === 1) { this.intoParams(found[0], args, scope); for (const [q, a] of this.associate(found[0], args) || []) if (a.e && !this.isRange(a.e, scope)) this.called.settle(a.e, q.t, scope); }
    if (!found.length) this.badCall(p.k === 'call' ? p : { k: 'call', p, args, line: p.line, col: p.col }, fns, scope);
  }

  /** The declarations an instance's maps are of, the component's or the entity's: { io: { generics, ports }, formals: their
   *  scope }, both null when it is not known. */
  formalsOf(s, scope) {
    let io = null, formals = null;
    if (s.unit === 'component') {
      const c = scope.lookup(s.name)[0];
      if (c?.d === 'comp') {
        io = c.node;
        formals = new Scope(c.scope, this);
        const file = this.file;
        for (const d of [...io.generics, ...io.ports]) this.declarer.declare(d, formals);
        this.file = file;
      } else if (!c && !scope.open) {
        // (its ports alone: its generics' types are Silinx's model's, not always the library's)
        formals = this.primitiveScope(s.name);
        io = formals && { generics: [], ports: this.units.get(`primitive ${s.name}`).u.ports };
      }
    } else if (s.unit === 'entity') {
      formals = this.entityScope(s.name);
      io = formals && this.units.get(`entity ${s.name}`).u;
    }
    return { io, formals };
  }
  /** An instance: its generics' and ports' actuals with the component's, or the entity's, declarations. */
  instance(s, scope) {
    const { io, formals } = this.formalsOf(s, scope);
    this.instances.push({ s, scope, io, formals, file: this.file });
    for (const [list, args, rule] of [[io?.generics, s.generics, 'generic'], [io?.ports, s.ports, 'port']]) {
      args.forEach((a, k) => {
        if (!a.e || this.isRange(a.e, scope)) return;
        const t = list && this.formalType(list, a, k, formals);
        if (t) this.expect(a.e, t, scope, rule, { name: s.name, param: this.formalName(list, a, k) }); else this.value(a.e, scope);
      });
    }
  }
  formalName(list, a, k) { let f = a.f; while (f && f.p) f = f.p; return f ? f.s || f.n : list[k]?.name; }
  /** The type a formal takes, null when it is not known: p, p(3), p(7 downto 4), r.f; to_x(p) is not followed. */
  formalType(list, a, k, formals) {
    if (!a.f) return list[k]?.k === 'obj' ? this.declarer.sub(list[k].sub, formals) : null;
    let root = a.f;
    while (root.p) root = root.p;
    if (!list.some(d => d.k === 'obj' && d.name === root.n)) return null;
    // (an index may be of the place's own names: only a slice from an index is read)
    let t = formals.lookup(root.n)[0]?.t;
    const path = [];
    for (let f = a.f; f.p; f = f.p) path.unshift(f);
    for (const f of path) {
      if (!t) return null;
      if (f.k === 'sel') t = t.kind === 'record' ? t.fields.get(f.n) : null;
      else if (t.kind !== 'array' || t.index.length !== f.args.length) return null;
      else if (!f.args.some(x => x.e && ['range', 'sub', 'attr'].includes(x.e.k))) t = f.args.every(x => x.e && ['int', 'chain', 'id'].includes(x.e.k)) ? t.elem : null;
    }
    return t || null;
  }
}
Object.assign(Pass.prototype, valueMethods);

/** The findings of every VHDL source of a design (the others' types are read from them all). */
export function checkVhdlTypes(sources, { standard = '93', primitive = null } = {}) {
  const unread = [], files = [];
  for (const { path, text, standard: own } of sources) {
    try { files.push({ path, std: own || standard, units: readVhdl(String(text ?? '')) }); } catch (e) {
      // (the front end reports what is not VHDL; a nesting deeper than the stack is a file not checked)
      unread.push({ file: path, why: e.message });
    }
  }
  const run = (std, list) => {
    const p = new Pass(files, std, primitive);
    for (const f of list) {
      try { p.check(f); } catch (e) { if (!(e instanceof RangeError)) throw e; unread.push({ file: f.path, why: e.message }); }
    }
    // (a unit's own findings, once: a package is read where it is used and where it is checked)
    const names = new Set(list.map(f => f.path)), seen = new Set();
    p.findings = p.findings.filter(x => names.has(x.file)).filter((x) => {
      const key = `${x.file} ${x.line} ${x.col} ${x.rule}`;
      return !seen.has(key) && seen.add(key);
    });
    return p;
  };
  const findings = [], count = { values: 0, unknown: 0 }, passes = [];
  for (const std of ['93', '2008']) {
    const list = files.filter(f => f.std === std);
    if (!list.length) continue;
    const p = run(std, list);
    passes.push(p);
    count.values += p.count.values; count.unknown += p.count.unknown;
    // (what VHDL-93 refuses and VHDL-2008 takes: said as such)
    const with93 = std === '93' ? list.filter(f => p.findings.some(x => x.file === f.path)) : [];
    const later = with93.length ? run('2008', with93).findings : [];
    for (const x of p.findings) {
      if (x.unsure) continue;
      const in2008 = std === '93' && !later.some(y => y.file === x.file && y.line === x.line);
      findings.push(in2008 ? { ...x, in2008, message: `${x.message} (VHDL-2008 accepts it)` } : x);
    }
  }
  const order = new Map(sources.map((s, k) => [s.path, k]));
  findings.sort((a, b) => order.get(a.file) - order.get(b.file) || a.line - b.line || a.col - b.col);
  return { findings, unread, count, passes };
}
