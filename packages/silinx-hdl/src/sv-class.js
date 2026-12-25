// Silinx - SystemVerilog's classes in test benches (#8804, #8664 phase 2; IEEE 1800-2017 8): a class's properties and
// methods, its objects made by `new`, handles to them. Loaded on first use with the interfaces' flattening (verilog/
// sv-interfaces.js re-exports it, sv-interfaces-lazy.js's svClasses() gives it to the elaborator and the interpreter):
// a design with no class never loads it.
//
// A class is the type { kind: 'class', cls, w: 0 }, cls its description { name, props: [{ name, t, init }], methods:
// Map name → its function's entry, CE: the scope its methods are bound in }. A handle's value is the object, { cls, id,
// f: [its properties' values] }, shared by every handle to it; null's is NULL (cls null). A method is a function or a
// task whose first parameter is `this`, the object it is called on; a property in a method is `this`'s (an entry
// { kind: 'prop', i, t }). Its nodes { k: 'svc', op, … } (evaluated by evalSvc, written through by svcTarget):
//   prop    obj.name: the property i of the object obj (read and written in place: an object is no signal)
//   new     new(args): an object of t.cls, its properties at their initial values, then its constructor called
//   cur     the object being constructed (the constructor's `this`)
//   eq      a == b, a != b (neg) of two handles: the same object
import { ElabError, Scope, bindDecl, bindLvalue, constOf, defaultValue, diag, elabType, isConstNode } from './elaborate.js';
import { addProc } from './elab-instance.js';
import { bindCall, boundFunction } from './elab-call.js';
import { bindExpr, bindTo } from './elab-expr.js';
import { bindCallStmt } from './elab-stmt.js';
import { SimError, doAssign, evalE, exec, runSync } from './interp.js';
import * as V from './values.js';
import { builtinCall, builtinType, evalBuiltin, execBuiltin as execMailbox, newBuiltin } from './sv-mailbox.js';
import { evalProcess, execProcess, processConst } from './sv-process.js';
import { evalStream } from './sv-stream.js';
import { evalScan, evalPlusargs } from './sv-scan.js';
import { assignTo, assocTarget } from './sv-queue.js';
import { declareConstraints, evalRand, execMode, execSrandom, modeNode, randomizeNode, stdRandomizeNode } from './sv-rand.js';
import { dpiCall, evalDpi } from './sv-dpi.js';
import { clockingDrive, clockingRef, clockingTriggers, clockingVar, cyclesNode, declareClocking, evalClocking, execClocking } from './sv-clocking.js';
import { checkVif, evalVif, resolveTriggers, sameVif, vifSignal, vifTarget, vifTriggers, vifType, vifValue } from './sv-vif.js';
import { bindCover, coverCall, coverNew, declareCover, evalCover, execCover, getCoverageNode } from './sv-cover.js';
export { bindPattern } from './sv-pattern.js';   // ('{…}, #8665: loaded with the classes, off the start-up)
export { processSelf } from './sv-process.js';   // (process::self(), #8665)
export { bindStream, bindUnstream } from './sv-stream.js';   // (streaming concatenations, #8665)
// (dynamic arrays, queues, associative arrays, #8782, and a string's methods: loaded with the classes, off the start-up,
// #9074)
export { assocAt, assocForeach, assocWith, bindQueue, bindQueueExpr, evalSvq, queueAppend, queueElem, queueQuery, queueSlice, queueType } from './sv-queue.js';
export { bindString } from './sv-string.js';
export { enumMethod, typeName } from './sv-enum.js';   // (an enumeration's methods, $typename, #8665)
export { bindScan, bindPlusargs } from './sv-scan.js';   // ($sscanf, #8665; $test$plusargs, $value$plusargs, #9118)
export { getCoverageNode };
export { resolveTriggers, vifSignal, vifTriggers, vifType, vifValue };   // (virtual interfaces, #8836)
export { dpiCall };   // (the DPI, #8852)
export { clockingDrive, clockingRef, clockingTriggers, clockingVar, cyclesNode, declareClocking };   // (clocking blocks, #8836)
/** A covergroup's statement (cgsample, cgtick: sv-cover.js's), bound. */
export const bindCoverStmt = (E, s, loc) => bindCover(E, s, loc, callNode);
export { modeNode, stdRandomizeNode };

const COVER_TASKS = new Set(['cgsample', 'cgtick', 'start', 'stop']);
/** A statement of a built-in method: a mailbox's or a semaphore's (they may wait), an object's srandom (#8821). */
export function* execBuiltin(s, ctx) {
  if (s.proc) return yield* execProcess(s, ctx);   // (a process's kill(), await()…, #8665)
  if (s.m === 'srandom') return execSrandom(s, ctx);
  if (s.m === 'evtrig') {   // (-> h.e: its object's event, #8665)
    const e = evalE(s.ev, ctx), nv = e.val === V.ZERO ? V.ONE : V.ZERO;
    if (ctx.sim) ctx.sim.changed(e, e.val, nv); else e.val = nv;
    return;
  }
  if (s.m === 'vlate') {   // (a virtual method's, its object's class declared after the call was bound, #8665)
    const o = evalE(s.obj, ctx);
    if (!o.cls) throw new SimError(`null handle: its virtual method '${s.late.name}' called`);
    return yield* exec(s.late.get(o.cls), ctx);
  }
  if (s.m === 'rand_mode' || s.m === 'constraint_mode') return execMode(s, ctx);
  if (COVER_TASKS.has(s.m)) return execCover(s, ctx);   // (a covergroup's, #8829)
  if (s.m === 'cbdrive' || s.m === 'cycles') return yield* execClocking(s, ctx);
  if (s.m === 'dpi') return void evalDpi(s.call, ctx);   // (a void imported function's call, #8852)   // (a clocking block's, #8836)
  return yield* execMailbox(s, ctx);
}

export const NULL_T = { kind: 'null', w: 0 };
const isHandle = t => t?.kind === 'class' || t?.kind === 'null' || t?.kind === 'vif';
const thisRef = { op: 'ref', name: 'this' };

// T::x, T a class's name that is not its declaration's (a typedef's, C #(…)'s): its static property or method, its
// typedef, its parameter, in the class's scope (#8665)
Scope.scoped = (sc, name) => {
  if (name.startsWith('process::')) return processConst(name);   // (process::KILLED…, #8665)
  const i = name.lastIndexOf('::'), c = sc.lookup(name.slice(0, i));
  const e = c?.kind === 'type' && c.t?.kind === 'class' ? c.t.cls.CE?.sc.lookup(name.slice(i + 2)) : null;
  return e && e.kind !== 'prop' ? e : null;
};

/** C #(…)::m, e { op: 'ref' | 'call', name: 'C::m', spec: [values and types] } (#8665): [E, e] binding it, the
 *  specialization a type name of a scope of its own, `C #(…)::m` found through it (Scope.scoped). */
export function specScope(E, e, loc) {
  const i = e.name.indexOf('::'), c = e.name.slice(0, i), sc = new Scope(E.sc);
  sc.def(`${c} #(…)`, { kind: 'type', t: elabType(E, { kind: 'named', name: c, params: e.spec }) });
  const { spec, ...rest } = e;
  return [{ ...E, sc }, { ...rest, name: `${c} #(…)::${e.name.slice(i + 2)}` }];
}

// a class's scope: its own names, its base classes' (their members, their parameters), then those of the scope it is
// declared in (its own parameters', a derived class's too, #8665)
class ClassScope extends Scope {
  constructor(parent, base) { super(parent); this.base = base; }
  get(name) { return this.map.get(name) ?? this.base?.get(name) ?? (this.base?.parent?.params ? this.base.parent.map.get(name) : undefined); }
}

/** Declaration d of a class (the parser's { kind: 'class', … }, or a `typedef class C;`'s { kind: 'classfwd' }) in
 *  scope E: its type, its properties and methods. */
// (the specializations' methods checked once no class is being declared: theirs may call one still being built, as
// uvm_resource_db #(T)'s call uvm_resource_db_implementation_t #(T)::get_imp(), made while the latter is declared, #8665)
// (what waits for every class being declared: a specialization's checks, static initializers, #8665)
// (and, in a package, until its end: a class it declares later, by typedef class, is declared by then, #8665)
let declaring = 0, held = 0;
const toCheck = [];
const drain = () => { while (!declaring && !held && toCheck.length) toCheck.shift()(); };
export const hold = () => { held++; };
/** A package's end: what waited for it done, each error said by report(e) (true: said). */
export function release(report) {
  held = Math.max(0, held - 1);
  while (!declaring && !held && toCheck.length) { try { toCheck.shift()(); } catch (e) { if (!report?.(e)) throw e; } }
}
const later = f => (toCheck.push(f), drain());
export function declareClass(E, d) {
  declaring++;
  try { declareClass0(E, d); } catch (e) {
    // (a package's class that uses one declared later by typedef class: declared again at the package's end, #8665;
    // until then a typedef class's)
    const t = e.waitFor && E.waits && d.kind === 'class' && !d.params ? E.sc.local?.(d.name)?.t : null;
    if (t?.kind === 'class' && !t.cls.pending) { t.cls.pending = d.loc; const s = t.cls.base?.subs; if (s?.includes(t.cls)) s.splice(s.indexOf(t.cls), 1); }
    throw e;
  } finally { declaring--; }
  drain();
}
function declareClass0(E, d) {
  // (a parameterized class: its template, a class for each list of values and types it is given, #8804)
  const prev = E.sc.local?.(d.name) ?? E.sc.map?.get(d.name);
  if (d.params) { E.sc.def(d.name, { kind: 'type', t: { kind: 'classtpl', tpl: { d, E, specs: new Map() }, w: 0 } }); return; }
  const fwd = prev?.kind === 'type' && prev.t?.kind === 'class' && prev.t.cls.pending ? prev.t : null;
  if (d.kind === 'classfwd') {
    if (!prev) E.sc.def(d.name, { kind: 'type', t: { kind: 'class', cls: { name: d.name, pending: d.loc, props: [], statics: new Map(), methods: new Map(), subs: [] }, w: 0 } });
    return;
  }
  let base = null;
  if (d.base) {
    const be = E.sc.lookup(d.base);
    const bt = be?.kind === 'type' && (be.t?.kind === 'classtpl' || d.baseParams) ? specialize(E, be.t, d.baseParams || [], d.base, d.loc) : be?.t;
    if (be?.kind !== 'type' || bt?.kind !== 'class' || bt.cls.pending) throw Object.assign(new ElabError(`class '${d.name}' extends '${d.base}', which is not a class${bt?.cls?.pending ? ' declared yet' : ''}`, d.loc), { waitFor: bt?.cls?.pending ? bt.cls : null });
    base = bt.cls;
  }
  // (a derived class's object: its base's properties first, at the same places, then its own; its methods its base's,
  // but the constructor, then its own over them; a class declared by typedef class first: that description filled)
  const cls = Object.assign(fwd?.cls ?? {}, {
    name: d.name, base, virtual: d.virtual, props: base ? [...base.props] : [], statics: new Map(base?.statics),
    methods: new Map(base ? [...base.methods].filter(([m]) => m !== 'new') : []), subs: fwd?.cls.subs ?? [],
  });
  delete cls.pending;
  base?.subs.push(cls);
  const t = fwd ?? { kind: 'class', cls, w: 0 };
  if (!fwd) E.sc.def(d.name, { kind: 'type', t });
  const sc = new ClassScope(E.sc, base?.CE.sc);
  const CE = { ...E, sc, fb: null, outerFb: E.fb, inProcess: false, cls };
  cls.CE = CE;
  if (base) sc.def('super', { kind: 'super', t: { kind: 'class', cls: base, w: 0 } });
  const own = new Set(), late = [];
  // (its typedefs and constants: types of its scope, and C::t outside it, as its static properties, #8665)
  for (const td of d.typedefs ?? []) { bindDecl(CE, td); const ent = sc.local(td.name); if (ent) E.sc.def(`${d.name}::${td.name}`, ent); }
  for (const p of d.props) {
    if (own.has(p.name)) throw new ElabError(`'${p.name}' is declared twice in class '${d.name}'`, p.loc);
    own.add(p.name);
    const pt = elabType(CE, p.type), q = p.qual || {};
    if (q.static) {
      // (one value for the class, its objects' and the derived classes': kept per run, its initial value a constant, or
      // else, its initializer calling the class's static functions, static bit m = f();, set at time 0, before the
      // procedures start, as a module's variables are (IEEE 1800-2017 8.9, 10.5; UVM's factory registers its types so, #8665))
      const cell = { init: defaultValue(pt, 'verilog') };
      if (p.init) late.push({ p, pt, cell });
      const ent = { kind: 'sprop', cell, t: pt, owner: cls, qual: q, name: p.name };
      cls.statics.set(p.name, ent);
      sc.def(p.name, ent);
      E.sc.def(`${d.name}::${p.name}`, ent);
      continue;
    }
    const ent = { kind: 'prop', i: cls.props.length, t: pt, owner: cls, qual: q };
    sc.def(p.name, ent);
    cls.props.push({ name: p.name, t: pt, init: p.init, loc: p.loc, CE, ent });
  }
  for (const g of d.covergroups ?? []) embedCover(CE, cls, d, g, own);   // (its covergroups, #8829)
  declareConstraints(CE, cls, d.constraints);   // (its rand properties and constraint blocks, #8821)
  if (d.cover) declareCover(CE, cls, d);   // (a covergroup's bins, #8829)
  const methods = d.methods.map(m => (m.qual?.extern ? externBody(E, d, m) : m));
  // (the constructor calls its base's first: super.new(…) written first, or added, with extends B(args)'s arguments)
  const baseNew = base?.methods.has('new');
  const superNew = { kind: 'call', name: 'super.new', args: d.baseArgs || [], loc: d.loc };
  const ctor = methods.find(m => m.name === 'new');
  if (ctor && baseNew && !(ctor.body[0]?.kind === 'call' && ctor.body[0].name === 'super.new')) methods[methods.indexOf(ctor)] = { ...ctor, body: [superNew, ...ctor.body] };
  else if (!ctor && baseNew) methods.push({ kind: 'function', name: 'new', params: [], returnType: null, decls: [], body: [superNew], loc: d.loc, automatic: true, ctor: true, qual: {} });
  const mine = new Set();
  for (const m of methods) {
    if (mine.has(m.name)) throw new ElabError(`method '${m.name}' is declared twice in class '${d.name}'`, m.loc);
    mine.add(m.name);
    const over = cls.methods.get(m.name), q = m.qual || {};
    if (q.static && (q.virtual || m.ctor)) throw new ElabError(`${m.ctor ? 'the constructor' : `virtual method '${m.name}'`} of class '${d.name}' is not static`, m.loc);
    // (a static method has no this: called by C::m(…), by its name in the class, or through a handle, its object unused)
    const decl = q.static ? m : { ...m, params: [{ name: 'this', dir: 'in', type: { kind: 'named', name: d.name } }, ...m.params] };
    const ent = { kind: 'func', decl, E: m.ctor ? { ...CE, ctor: true } : q.static ? { ...CE, staticMethod: m.name } : CE, cache: new Map(), method: !q.static, static: !!q.static, mname: m.name, cls, owner: cls, qual: q, virtual: !!(q.virtual || over?.virtual), pure: !!q.pure };
    if (ent.pure && !d.virtual) throw new ElabError(`pure virtual method '${m.name}' in class '${d.name}', which is not virtual`, m.loc);
    sc.def(m.name, ent);
    if (q.static) E.sc.def(`${d.name}::${m.name}`, ent);
    cls.methods.set(m.name, ent);
  }
  // (bound once every class being declared is, as the classes they call may be (a registry's get(), whose class
  // declares the specialization, #8665), and processes made of them: a specialization's once it is used, not when its
  // methods are only checked, specialize)
  const bindInits = () => {
    for (const { p, pt, cell } of late) {
      const n = bindTo(CE, p.init, pt, p.loc);
      if (isConstNode(n)) { cell.init = constOf(CE, n, p.loc); continue; }
      addProc(E, { name: `${d.name}::${p.name}_init`, kind: 'process', mode: 'initial', init: true, triggers: [], lang: 'verilog', loc: p.loc, file: E.file,
        body: { k: 'asg', target: bindLvalue(CE, { op: 'ref', name: p.name }, p.loc), value: n, nb: false, loc: p.loc } }).declInit = true;
    }
  };
  cls.startInits = () => { cls.startInits = null; if (late.length) later(bindInits); };
  if (!cls.tpl) cls.startInits();
  if (!d.virtual) {
    const pure = [...cls.methods.values()].find(m => m.pure);
    if (pure) throw new ElabError(`class '${d.name}' does not implement pure virtual method '${pure.mname}' of class '${pure.cls.name}'`, d.loc);
  }
}

// a covergroup g of class d (#8829 part 3b): a class of its own, C::cg, its objects holding their class's object
// (outer$, its constructor's first argument: new passes this), and a property cg of d's objects
function embedCover(CE, cls, d, g, own) {
  if (own.has(g.name)) throw new ElabError(`'${g.name}' is declared twice in class '${d.name}'`, g.loc);
  own.add(g.name);
  const outer = { name: 'outer$', dir: 'in', type: { kind: 'named', name: d.name } };
  const ctor = g.methods.find(m => m.ctor) ?? { kind: 'function', name: 'new', params: [], returnType: null, decls: [], body: [], loc: g.loc, automatic: true, ctor: true, qual: {} };
  const set = { kind: 'assign', target: { op: 'ref', name: 'this.outer$' }, value: { op: 'ref', name: 'outer$' }, nonblocking: false, delay: null, loc: g.loc };
  const gd = { ...g, name: `${d.name}::${g.name}`, props: [{ name: 'outer$', type: outer.type, init: null, qual: {}, loc: g.loc }, ...g.props],
    methods: [...g.methods.filter(m => !m.ctor), { ...ctor, params: [outer, ...ctor.params], body: [set, ...ctor.body] }], cover: { ...g.cover, outer: cls } };
  declareClass(CE, gd);
  const t = CE.sc.lookup(gd.name).t, ent = { kind: 'prop', i: cls.props.length, t, owner: cls, qual: {} };
  CE.sc.def(g.name, ent);
  cls.props.push({ name: g.name, t, init: null, loc: g.loc, CE, ent });
}

// an extern method's prototype m: its body, `function C::m(…) … endfunction` outside the class (IEEE 1800-2017 8.24)
function externBody(E, d, m) {
  const body = E.sc.lookup(`${d.name}::${m.name}`);
  if (body?.kind !== 'func' || !body.decl.body) throw new ElabError(`extern method '${m.name}' of class '${d.name}' has no body: write ${m.kind} ${d.name}::${m.name}(…) after the class`, m.loc);
  const b = body.decl;
  if (b.params.length !== m.params.length || b.kind !== m.kind) throw new ElabError(`${d.name}::${m.name} is not as its extern prototype in class '${d.name}' declares it`, b.loc);
  // (automatic, as a class's methods are, though written outside it, IEEE 1800-2017 8.6, #8665)
  return { ...b, name: m.name, qual: m.qual, ctor: m.ctor, automatic: true, returnType: m.ctor ? null : b.returnType, ...(b.retVar ? { retVar: m.name } : {}) };
}

/** A member of class owner with qualifiers q, used in E: an error when local or protected keep it from E. */
function access(E, owner, q, what, loc) {
  if (q?.local && E.cls !== owner) throw new ElabError(`${what} of class '${owner.name}' is local: used only in its class`, loc);
  if (q?.protected && !(E.cls && isA(E.cls, owner))) throw new ElabError(`${what} of class '${owner.name}' is protected: used only in its class and the classes that extend it`, loc);
}

/**
 * The class of parameterized class t (its template) given args ({ expr } or { type }, in its parameters' order; the
 * others their defaults), used as name: the same class for the same values and types (IEEE 1800-2017 8.25).
 */
export function specialize(E, t, args, name, loc, check = false) {
  const into = adopt; adopt = null;
  if (t?.builtin) return builtinType(E, t.builtin, args, loc);   // (mailbox, mailbox #(T), semaphore: #8814)
  if (t?.kind === 'class' && t.cls.tpl) t = t.cls.tpl;   // (C #(…) in C, whose name there is its specialization's, #8665)
  if (t?.kind !== 'classtpl') {
    const e = new ElabError(`'${name}' is not a parameterized class: #(…) gives a parameterized class's parameters`, loc);
    if (t?.kind === 'class' && t.cls.pending) e.waitFor = t.cls;   // (declared by typedef class: a typedef waits for it, #8665)
    throw e;
  }
  const { d, E: TE, specs } = t.tpl;
  if (args.length > d.params.length) throw new ElabError(`class '${d.name}' has ${d.params.length} parameter(s), given ${args.length}`, loc);
  const sc = Object.assign(new Scope(TE.sc), { params: true }), key = [], shown = [];
  d.params.forEach((p, k) => {
    const a = args[k];
    if (!a && !p.default) throw new ElabError(`class '${d.name}' needs a value for its parameter '${p.name}': it has no default`, loc);
    if (p.isType) {
      if (a && !a.type) throw new ElabError(`parameter '${p.name}' of class '${d.name}' is a type: given a value`, loc);
      const pt = a ? elabType(E, a.type) : elabType({ ...TE, sc }, p.default);
      sc.def(p.name, { kind: 'type', t: pt });
      key.push(typeKey(pt)); shown.push(typeShown(pt));
      return;
    }
    if (a?.type) throw new ElabError(`parameter '${p.name}' of class '${d.name}' is a value: given a type`, loc);
    const want = p.type ? elabType({ ...TE, sc }, p.type) : null;
    const n = a ? bindTo(E, a.expr, want, loc) : bindTo({ ...TE, sc }, p.default, want, p.loc);
    let val;
    try { val = constOf(E, n, loc); } catch (e) { if (e instanceof ElabError) throw new ElabError(`parameter '${p.name}' of class '${d.name}' takes a constant`, loc); throw e; }
    sc.def(p.name, { kind: 'const', val, t: want ?? n.t });
    key.push(JSON.stringify(val, (k2, v) => (typeof v === 'bigint' ? String(v) : v)));
    shown.push(val.str !== undefined ? JSON.stringify(val.str) : val.x ? key[key.length - 1] : String(val.s && val.w && (val.v >> BigInt(val.w - 1)) & 1n ? val.v - (1n << BigInt(val.w)) : val.v));
  });
  const k = key.join('\u0000');
  if (!specs.has(k)) {
    const label = `${d.name}#(${shown.join(', ')})`;
    const SE = { ...TE, sc };
    // (declared first, as by typedef class, and kept: its own members may name it, typedef C #(T) this_type, #8665)
    if (into) sc.def(d.name, { kind: 'type', t: { kind: 'class', cls: into, w: 0 } });   // (typedefClass's)
    else declareClass(SE, { kind: 'classfwd', name: d.name, loc: d.loc });
    const st = sc.local?.(d.name) ?? sc.map.get(d.name);
    specs.set(k, st.t);
    st.t.cls.tpl = t;
    try { declareClass(SE, { ...d, params: null }); } catch (e) { specs.delete(k); throw e; }   // (not kept half made, #8665)
    st.t.cls.name = label;
    st.t.cls.tname = d.name;
    // (its methods checked once, in the class its defaults give: the others' are bound when they are called, #8665)
    if (check) later(() => checkClasses(SE, [{ ...d, params: null }]));
  }
  if (!check) specs.get(k).cls.startInits?.();
  return specs.get(k);
}
// typedef C #(…) name; where typedef class name; came first (uvm_event_pool, #8665): the specialization made in the
// forward's class, which handles declared before hold; one made before, copied into it
let adopt = null;
export function typedefClass(E, fwd, ts) {
  adopt = fwd.cls;
  let t;
  try { t = elabType(E, ts); } finally { adopt = null; }
  if (t?.kind === 'class' && t.cls !== fwd.cls && fwd.cls.pending) { Object.assign(fwd.cls, t.cls); delete fwd.cls.pending; }
  return t;
}
const typeIds = new WeakMap();
let typeCount = 0;
export const typeKey = t => (t.kind === 'class' ? `class:${typeIds.get(t.cls) ?? typeIds.set(t.cls, ++typeCount).get(t.cls)}` : JSON.stringify(t, (k, v) => (typeof v === 'bigint' ? String(v) : k === 'cls' || k === 'atom' ? undefined : v)));   // (byte: bit signed [7:0]'s)
export const typeShown = t => (t.kind === 'class' ? t.cls.name : t.name ?? (t.kind === 'str' ? 'string' : t.kind === 'logic' ? `logic${t.s ? ' signed' : ''} [${t.w - 1}:0]` : t.kind));

/** The classes declared by decls in E: each method of each bound (its errors at its line), as a call would. */
export function checkClasses(E, decls) {
  for (const d of decls) {
    const t = E.sc.lookup(d.name)?.t;
    // (a parameterized class: its methods checked in the class its defaults give, when every parameter has one; not a
    // library's, whose defaults may be placeholders, uvm_registry_common #(type Tregistry = int): the classes used are
    // bound as they are called, #8665)
    if (t?.kind === 'classtpl') { if (t.tpl.d === d && d.params.every(p => p.default) && !E.library) specialize(E, t, [], d.name, d.loc, true); continue; }
    const cls = t?.cls;
    if (cls?.pending) diag(E, `class '${d.name}' is declared by typedef class but not defined`, d.loc);
    if (!cls || d.kind === 'classfwd') continue;
    for (const ent of cls.methods.values()) {
      if (ent.cls !== cls || ent.pure) continue;
      try {
        const args = ent.decl.params.map(p => { const t = elabType(ent.E, p.type, true); return { k: 'c', val: defaultValue(t, 'verilog'), t }; });
        boundFunction(ent, args, ent.decl.loc);
      } catch (e) {
        if (!(e instanceof ElabError)) throw e;
        diag(E, e.message, e.loc || ent.decl.loc);
      }
    }
  }
}

/** Is class a b, or derived from it? */
const isA = (a, b) => { for (let c = a; c; c = c.base) if (c === b) return true; return false; };
const descendants = cls => cls.subs.flatMap(c => [c, ...descendants(c)]);

/** super in a method: this, as its base class (its members, its methods called as they are there: not virtual). */
export const superRef = (E, entry) => ({ ...bindExpr(E, thisRef, null), t: entry.t, sup: true });

/** A property's entry in a method (its name alone): this.name, or the class's static property; C::name. */
export function propRef(E, entry, name, loc) {
  access(E, entry.owner, entry.qual, `property '${name}'`, loc);
  if (entry.kind === 'sprop') return staticNode(entry);
  if (E.staticMethod) throw new ElabError(`static method '${E.staticMethod}' uses property '${name}': it has no object (this)`, loc);
  return { k: 'svc', op: 'prop', obj: bindExpr(E, thisRef, null), i: entry.i, t: entry.t, name, konst: !!entry.qual?.const, self: true };
}
const staticNode = ent => ({ k: 'svc', op: 'sprop', cell: ent.cell, t: ent.t, name: ent.name, konst: !!ent.qual.const });   // (not its entry: a walk would follow its class)

/** h.name of handle node h (a property, read or written). */
export function propNode(E, h, name, loc) {
  if (h.t.kind === 'null') throw new ElabError(`null has no property '${name}'`, loc);
  const cls = h.t.cls, i = cls.props.findLastIndex(p => p.name === name);   // (its own, over a base's of the same name)
  if (i < 0) {
    const st = cls.statics.get(name);
    if (st) { access(E, st.owner, st.qual, `property '${name}'`, loc); return staticNode(st); }
    if (cls.methods.has(name)) return null;   // (a method called without parentheses: callNode)
    throw new ElabError(`class '${cls.name}' has no property '${name}'`, loc);
  }
  const ent = cls.props[i].ent;
  access(E, ent.owner, ent.qual, `property '${name}'`, loc);
  return { k: 'svc', op: 'prop', obj: h, i, t: ent.t, name, konst: !!ent.qual.const, self: h.name === 'this' };
}

/**
 * h.m(args) of handle node h (args unbound): its call, an expression's (stmt false) or a statement's. A virtual method
 * (IEEE 1800-2017 8.20) is the one of the object's class, chosen when it runs ({ op: 'vcall' } in an expression, an if
 * chain of { op: 'isa' } in a statement), but through super (h.sup), the base's.
 */
// pre_randomize() / post_randomize() of h's class and of the classes an object of it may be (#8821): Map class ->
// { pre, post }, each its call on the object as a statement (the class's own or inherited, not virtual: randomize() picks
// the object's class's)
function hookStmts(E, h, loc) {
  const out = new Map();
  for (const c of [h.t.cls, ...descendants(h.t.cls)]) {
    const one = (m) => {
      const ent = c.methods.get(m);
      if (!ent || ent.pure) return null;
      if (ent.decl.params?.some(p => p.name !== 'this') || ent.static) throw new ElabError(`${m} of class '${c.name}' takes no argument and is not static`, ent.decl.loc ?? loc);
      return callNode(E, { ...h, t: { ...h.t, cls: c }, sup: true }, m, [], loc, true);
    };
    const pre = one('pre_randomize'), post = one('post_randomize');
    if (pre || post) out.set(c, { pre, post });
  }
  return out.size ? out : null;
}

export function callNode(E, h, m, args, loc, stmt, withC = null) {
  if (h.t.cls?.builtin) return builtinCall(E, h, m, args, loc, stmt);
  const cls = h.t.cls, ent = cls?.methods.get(m);
  if (!ent && cls && (m === 'randomize' || m === 'srandom')) return randomizeNode(E, h, m, args, withC, loc, stmt, m === 'randomize' ? hookStmts(E, h, loc) : null);   // (built in, #8821)
  if (!ent && cls && (m === 'rand_mode' || m === 'constraint_mode')) return modeNode(E, h, m, null, args, loc, stmt);
  if (!ent && cls?.cover && ['get_coverage', 'get_inst_coverage', 'start', 'stop'].includes(m)) return coverCall(E, h, m, args, loc, stmt);
  if (!ent) throw new ElabError(`class '${cls?.name ?? 'null'}' has no method '${m}'`, loc);
  if (ent.decl.ctor && !(h.sup && stmt)) throw new ElabError(`'new' is called by 'new(…)', or as super.new(…) in a constructor, not through a handle`, loc);
  access(E, ent.owner, ent.qual, `method '${m}'`, loc);
  const all = ent.static ? args : [{ op: 'bound', node: h }, ...args];   // (a static method: the handle's class's, no object)
  const one = e => {
    if (e.pure) throw new ElabError(`pure virtual method '${m}' of class '${e.cls.name}' has no body: called through super`, loc);
    if (!stmt) return bindCall(E, { ...e, method: false }, all, m, loc);
    const sc = new Scope(E.sc);
    sc.def(m, { ...e, method: false });   // (in a scope of its own: its name in the messages)
    return bindCallStmt({ ...E, sc }, { kind: 'call', name: m, args: all }, loc);
  };
  if (!ent.virtual || h.sup) return one(ent);
  // the implementations of the classes an object of h's class may be: each with the classes that have it
  const groups = new Map();
  for (const c of [cls, ...descendants(cls)]) {
    const e = c.methods.get(m);
    if (!e.pure) (groups.get(e) ?? groups.set(e, new Set()).get(e)).add(c);
  }
  // (a package's: implemented by a class a module or the design declares, UVM's report catchers, #8665)
  if (groups.size === 0 && !E.inPackage) throw new ElabError(`pure virtual method '${m}' of class '${cls.name}': no class implements it`, loc);
  const alts = [...groups].map(([e, set]) => [set, one(e)]);
  // (an object of a class declared after the call was bound, a package's base's in a module, a library's in the design:
  // its class's implementation bound when it is first called, #8665)
  const late = { name: m, cache: new Map(), get: c => late.cache.get(c) ?? late.cache.set(c, lateBind(c, m, one)).get(c) };
  if (!stmt) return { k: 'svc', op: 'vcall', obj: h, alts, late, name: m, t: alts[0]?.[1].t ?? (ent.decl.returnType ? elabType(ent.E, ent.decl.returnType) : null) };
  return alts.reduceRight((rest, [set, call]) => ({ k: 'if', c: { k: 'svc', op: 'isa', obj: h, set, t: BIT1 }, then: call, else: rest, loc }), { k: 'svtask', m: 'vlate', obj: h, late, loc });
}
function lateBind(c, m, one) {
  const e = c.methods.get(m);
  if (e.pure) throw new SimError(`pure virtual method '${m}' of class '${c.name}' called: it has no body`);
  try { return one(e); } catch (err) { throw err instanceof ElabError ? new SimError(err.message) : err; }
}
const BIT1 = { kind: 'logic', w: 1, s: false };

/** new(args) where a handle of class type t is expected. */
export function newNode(E, e, t, loc) {
  if (t?.kind === 'class' && t.cls.builtin) return newBuiltin(E, e, t, loc);
  if (e.copy) {
    const src = bindExpr(E, e.copy, null, loc);
    if (src.t.kind !== 'class') throw new ElabError('new h copies the object of class handle h', loc);
    return { k: 'svc', op: 'copy', src, t: src.t };
  }
  if (t?.kind !== 'class') throw new ElabError('new(…) makes an object: assign it to a handle of its class', loc);
  const cls = t.cls;
  if (cls.virtual) throw new ElabError(`class '${cls.name}' is virtual: new makes an object of a class that extends it`, loc);
  if (cls.cover?.outer) {
    // (a class's covergroup: made in its class's methods, its object this)
    if (!E.cls || !isA(E.cls, cls.cover.outer)) throw new ElabError(`covergroup '${cls.name}' is made by new in a method of class '${cls.cover.outer.name}'`, loc);
    e = { ...e, args: [{ op: 'ref', name: 'this' }, ...e.args] };
  }
  // (in its class, this the object being made: a property's initializer may read those before it, call a method, #8665)
  const cur = { kind: 'node', node: { k: 'svc', op: 'icur', t } };
  const init = cls.props.map(p => (p.init ? bindTo({ ...p.CE, sc: Object.assign(new Scope(p.CE.sc), { map: new Map([['this', cur]]) }) }, p.init, p.t, p.loc) : null));
  const ent = cls.methods.get('new');
  let ctor = null;
  if (ent) {
    const sc = new Scope(E.sc);
    sc.def('new', { ...ent, method: false });
    ctor = bindCallStmt({ ...E, sc }, { kind: 'call', name: 'new', args: [{ op: 'bound', node: { k: 'svc', op: 'cur', t } }, ...e.args] }, loc);
  } else if (e.args.length) throw new ElabError(`class '${cls.name}' has no constructor: new takes no arguments`, loc);
  return { k: 'svc', op: 'new', init, ctor, t };   // (its class t.cls: a walk does not follow a node's type)
}

/** a == b, a != b of handles a, b (nodes): their node; null when neither is a handle. */
export function compareHandles(o, a, b, loc) {
  if (!isHandle(a.t) && !isHandle(b.t)) return null;
  if (!isHandle(a.t) || !isHandle(b.t) || (o !== '==' && o !== '!=' && o !== '===' && o !== '!==')) throw new ElabError(`a class handle is compared with == or != to another handle or null, not with '${o}'`, loc);
  if ((a.t.kind === 'vif' && b.t.kind === 'class') || (a.t.kind === 'class' && b.t.kind === 'vif')) throw new ElabError('a virtual interface is compared with another virtual interface or null, not with a class handle', loc);
  if (a.t.kind === 'class' && b.t.kind === 'class' && !isA(a.t.cls, b.t.cls) && !isA(b.t.cls, a.t.cls)) throw new ElabError(`handles of classes '${a.t.cls.name}' and '${b.t.cls.name}' compared`, loc);
  return { k: 'svc', op: 'eq', neg: o[0] === '!', args: [a, b], t: { kind: 'logic', w: 1, s: false } };
}

/** Is handle value v (or null) assignable to a handle of type t (from one of type vt)? An error otherwise. */
export function checkHandle(t, vt, loc, target, E) {
  if (target?.konst && !(E?.ctor && target.op === 'prop' && target.self)) {
    throw new ElabError(`property '${target.name}' is const: assigned only by its declaration${target.op === 'prop' ? ' or its class\'s constructor' : ''}`, loc);
  }
  if (t.kind === 'vif' || vt.kind === 'vif') return checkVif(t, vt, loc);   // (a virtual interface's, #8836)
  if (t.kind !== 'class' && !isHandle(vt)) return;
  if (t.kind === 'class' && !isHandle(vt)) throw new ElabError(`a handle of class '${t.cls.name}' takes a handle of its class or null, not a value`, loc);
  if (t.kind !== 'class') throw new ElabError(vt.kind === 'null' ? 'null is assigned to a class handle, not to a value' : `a handle of class '${vt.cls.name}' is assigned to a handle of its class, not to a value`, loc);
  if (vt.kind === 'class' && !isA(vt.cls, t.cls)) throw new ElabError(`a handle of class '${vt.cls.name}' assigned to one of class '${t.cls.name}'${isA(t.cls, vt.cls) ? ': $cast(dst, src) converts a handle to a derived class' : ''}`, loc);
}

/** $cast(dst, src) of class handles (IEEE 1800-2017 8.16): a statement (stmt: an error when src's object is not one of
 *  dst's class) or a function (1 and dst assigned, or 0). */
export function castNode(E, args, loc, stmt) {
  if (args.length !== 2) throw new ElabError('$cast takes two arguments: the destination and the source', loc);
  // (into an associative array's element, $cast(m[k], h), #8665: m = m with m[k] = the checked handle)
  const et = stmt && assocTarget(E, args[0]);
  const target = et ? { t: et } : bindLvalue(E, args[0], loc), src = bindTo(E, args[1], target.t, loc);
  // (to an enumeration: the value when it is one of its names', IEEE 1800-2017 6.24.2, #8665)
  if (target.t.enum && !isHandle(src.t) && src.t.kind !== 'str' && src.t.kind !== 'real') {
    const node = { k: 'svc', op: 'ecast', target, src, stmt, vals: target.t.enum.map(it => it.val), t: stmt ? target.t : BIT1 };
    return stmt ? { k: 'asg', target, value: node, nb: false, delay: null, delayUnit: E.timeUnit, prec: E.timePrec, loc } : node;
  }
  if (target.t.kind !== 'class' || !isHandle(src.t)) throw new ElabError('$cast converts a class handle to a handle of another class here', loc);
  // (a library's: failing when it runs, as UVM's in a branch its specializations never take, #8665)
  if (src.t.kind === 'class' && !isA(src.t.cls, target.t.cls) && !isA(target.t.cls, src.t.cls) && !E.library) throw new ElabError(`$cast of a handle of class '${src.t.cls.name}' to class '${target.t.cls.name}': neither derives from the other`, loc);
  const node = { k: 'svc', op: 'cast', target, src, stmt, t: stmt ? target.t : BIT1 };   // (its class target.t.cls)
  if (et) return assignTo(E, args[0], node, false, loc);
  return stmt ? { k: 'asg', target, value: node, nb: false, delay: null, delayUnit: E.timeUnit, prec: E.timePrec, loc } : node;
}

// a class's event (#8665): an object's, as a signal is (its waiters, its last change: .triggered)
const newEvent = name => ({ name, waiters: new Set(), val: V.ZERO, prev: null, evStamp: -1, lastT: undefined, t: BIT1, event: true });
let objects = 0;
const newId = ctx => (ctx.sim ? (ctx.sim.objects = (ctx.sim.objects ?? 0) + 1) : ++objects);   // (numbered from 1 in each run)
export function evalSvc(n, ctx) {
  switch (n.op) {
    case 'prop': {
      const o = evalE(n.obj, ctx);
      if (!o.cls) throw new SimError(`null handle: its property '${n.name}' read`);
      return o.f[n.i];
    }
    case 'cur': return ctx.newObj;
    case 'icur': return ctx.initObj;
    case 'rself': return ctx.rndSelf;   // (the object randomize() solves for: its constraints' this, #8665)
    case 'bnew': case 'bcall': return evalBuiltin(n, ctx, () => newId(ctx));
    case 'pself': case 'pcall': return evalProcess(n, ctx);   // (process::self(), p.status(), #8665)
    case 'stream': case 'unstream': return evalStream(n, ctx);   // ({<< …}, #8665)
    case 'sscanf': return evalScan(n, ctx);
    case 'plusargs': return evalPlusargs(n, ctx);   // (#9118)
    case 'evval': { const v = evalE(n.a, ctx); return v?.waiters ? v : newEvent('event'); }   // (e = f: f's event, else a new one)
    case 'evtrd': { const e = evalE(n.a, ctx); return e.lastT !== undefined && e.lastT === (ctx.sim ? ctx.sim.now : 0) ? V.ONE : V.ZERO; }
    case 'rnd': case 'srnd': case 'mode': return evalRand(n, ctx);
    case 'cgcur': case 'cgcov': case 'cgall': return evalCover(n, ctx);   // (a covergroup's, #8829)   // (h.randomize(), std::randomize(), h.x.rand_mode(), #8821)
    case 'sprop': return staticBox(n.cell, ctx)[0];
    case 'copy': {
      const o = evalE(n.src, ctx);
      if (!o.cls) throw new SimError('null handle: copied by new');
      return { cls: o.cls, id: newId(ctx), f: [...o.f] };   // (a shallow copy, 8.12)
    }
    case 'isa': return n.set.has(evalE(n.obj, ctx).cls) ? V.ONE : V.ZERO;
    case 'vcall': {
      const o = evalE(n.obj, ctx);
      if (!o.cls) throw new SimError(`null handle: its virtual method '${n.name}' called`);
      return evalE(n.alts.find(([set]) => set.has(o.cls))?.[1] ?? n.late.get(o.cls), ctx);
    }
    case 'ecast': {
      const v = evalE(n.src, ctx), w = V.resize(v, n.target.t.w, n.target.t.s);
      if (v.x || !n.vals.some(x => V.toBig(x) === V.toBig(V.resize(v, x.w, x.s)))) {
        if (n.stmt) throw new SimError(`$cast failed: ${v.x ? 'an unknown value' : `the value ${V.toBig(v)}`} is not one of the enumeration's`);
        return V.ZERO;
      }
      if (n.stmt) return w;
      doAssign({ target: n.target, value: { k: 'c', val: w, t: n.target.t }, nb: false }, ctx);
      return V.ONE;
    }
    case 'cast': {
      const o = evalE(n.src, ctx);
      const to = n.target.t;
      if (o.cls && !isA(o.cls, to.cls)) {
        if (n.stmt) throw new SimError(`$cast failed: an object of class '${o.cls.name}' is not a '${to.cls.name}'`);
        return V.ZERO;
      }
      if (n.stmt) return o;   // (the statement's assignment writes it)
      doAssign({ target: n.target, value: { k: 'c', val: o, t: to }, nb: false }, ctx);
      return V.ONE;
    }
    case 'vifval': case 'vifsig': return evalVif(n, ctx);   // (a virtual interface's, #8836)
    case 'cbref': case 'vifcb': case 'cbvar': return evalClocking(n, ctx);
    case 'dpi': return evalDpi(n, ctx);   // (an imported function's, #8852)   // (a clocking block's, #8836)
    case 'eq': { const same = sameVif(evalE(n.args[0], ctx), evalE(n.args[1], ctx)); return same !== n.neg ? V.ONE : V.ZERO; }
    case 'new': {
      const cls = n.t.cls;
      const id = newId(ctx);
      const o = { cls, id, f: cls.props.map(p => (p.t.event ? newEvent(p.name) : defaultValue(p.t, 'verilog'))) };
      const si = ctx.initObj;   // (its initializers' this: in order, on the object, #8665; not the constructor's arguments')
      ctx.initObj = o;
      try { n.init.forEach((e, k) => { if (e) o.f[k] = evalE(e, ctx); }); } finally { ctx.initObj = si; }
      if (n.ctor) {
        const saved = ctx.newObj;
        ctx.newObj = o;
        try { runSync(exec(n.ctor, ctx)); } finally { ctx.newObj = saved; }
      }
      if (cls.cover) coverNew(o, ctx);   // (a covergroup's bins and counts, its arguments set: #8829)
      return o;
    }
  }
  throw new SimError(`unknown class operation ${n.op}`);
}

/** The write of property node L (resolveTarget's): the object's slot, written at once. */
export function svcTarget(L, ctx, out) {
  if (L.op === 'vifsig') { vifTarget(L, ctx, out); return; }
  if (L.op === 'sprop') { out.push({ loc: 0, fr: staticBox(L.cell, ctx), elem: null, lo: 0, w: L.t.w, whole: true, ...(L.t.two ? { two: true } : {}) }); return; }
  const o = evalE(L.obj, ctx);
  if (!o.cls) throw new SimError(`null handle: its property '${L.name}' written`);
  out.push({ loc: L.i, fr: o.f, elem: null, lo: 0, w: L.t.w, whole: true, ...(L.t.two ? { two: true } : {}) });   // (two: a 2-state property's, #8805)
}

/** The watch of property n (a prop or sprop node) where a wait starts: its object's (or its static box's), written
 *  through locWrite; none for a null handle's. */
export function propWatch(n, ctx) {
  const fr = n.op === 'sprop' ? staticBox(n.cell, ctx) : evalE(n.obj, ctx).f, i = n.op === 'sprop' ? 0 : n.i;
  if (!fr) return [];
  return [((fr.watch ??= [])[i] ??= { name: n.name, waiters: new Set() })];
}

// a static property's value: one box per run ([value]), at its initial value first
function staticBox(cell, ctx) {
  const all = ctx.sim ? (ctx.sim.statics ??= new Map()) : (cell.all ??= new Map());
  return all.get(cell) ?? all.set(cell, [cell.init]).get(cell);
}
