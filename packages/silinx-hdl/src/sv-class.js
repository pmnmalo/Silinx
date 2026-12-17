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
import { ElabError, Scope, defaultValue, elabType } from './elaborate.js';
import { bindCall } from './elab-call.js';
import { bindExpr } from './elab-expr.js';
import { bindCallStmt } from './elab-stmt.js';
import { SimError, evalE, exec, runSync } from './interp.js';
import * as V from './values.js';

export const NULL_T = { kind: 'null', w: 0 };
const isHandle = t => t?.kind === 'class' || t?.kind === 'null';
const thisRef = { op: 'ref', name: 'this' };

/** Declaration d of a class (the parser's { kind: 'class', … }) in scope E: its type, its properties and methods. */
export function declareClass(E, d) {
  if (d.virtual) throw new ElabError(`virtual class '${d.name}': not supported yet (#8804)`, d.loc);
  if (d.base) throw new ElabError(`class '${d.name}' extends '${d.base}': inheritance is not supported yet (#8804)`, d.loc);
  const cls = { name: d.name, props: [], methods: new Map(), ctor: null };
  const t = { kind: 'class', cls, w: 0 };
  E.sc.def(d.name, { kind: 'type', t });
  const sc = new Scope(E.sc);
  const CE = { ...E, sc, fb: null, outerFb: E.fb, inProcess: false };
  cls.CE = CE;
  for (const p of d.props) {
    unsupported(p.qual, `property '${p.name}'`, p.loc);
    if (cls.props.some(q => q.name === p.name)) throw new ElabError(`'${p.name}' is declared twice in class '${d.name}'`, p.loc);
    const pt = elabType(CE, p.type);
    sc.def(p.name, { kind: 'prop', i: cls.props.length, t: pt });
    cls.props.push({ name: p.name, t: pt, init: p.init, loc: p.loc });
  }
  for (const m of d.methods) {
    unsupported(m.qual, `method '${m.name}'`, m.loc);
    if (cls.methods.has(m.name)) throw new ElabError(`method '${m.name}' is declared twice in class '${d.name}'`, m.loc);
    const decl = { ...m, params: [{ name: 'this', dir: 'in', type: { kind: 'named', name: d.name } }, ...m.params] };
    const ent = { kind: 'func', decl, E: CE, cache: new Map(), method: true };
    sc.def(m.name, ent);
    cls.methods.set(m.name, ent);
  }
}

// the qualifiers of the next pull requests of #8804
function unsupported(q, what, loc) {
  const w = Object.keys(q || {}).find(k => k !== 'automatic');
  if (w) throw new ElabError(`'${w}' ${what}: not supported yet (#8804)`, loc);
}

/** A property's entry in a method (its name alone): this.name. */
export function propRef(E, entry, name) {
  return { k: 'svc', op: 'prop', obj: bindExpr(E, thisRef, null), i: entry.i, t: entry.t, name };
}

/** h.name of handle node h (a property, read or written). */
export function propNode(E, h, name, loc) {
  if (h.t.kind === 'null') throw new ElabError(`null has no property '${name}'`, loc);
  const cls = h.t.cls, i = cls.props.findIndex(p => p.name === name);
  if (i < 0) {
    if (cls.methods.has(name)) return null;   // (a method called without parentheses: methodCall)
    throw new ElabError(`class '${cls.name}' has no property '${name}'`, loc);
  }
  return { k: 'svc', op: 'prop', obj: h, i, t: cls.props[i].t, name };
}

/** h.m(args) of handle node h: { method: entry, args } (args unbound, h the first: `this`). */
export function methodCall(E, h, m, args, loc) {
  const ent = h.t.cls?.methods.get(m);
  if (!ent) throw new ElabError(`class '${h.t.cls?.name ?? 'null'}' has no method '${m}'`, loc);
  if (ent.decl.ctor) throw new ElabError(`'new' is called by 'new(…)', not through a handle`, loc);
  return { method: { ...ent, method: false }, args: [{ op: 'bound', node: h }, ...args] };
}

/** new(args) where a handle of class type t is expected. */
export function newNode(E, e, t, loc) {
  if (t?.kind !== 'class') throw new ElabError('new(…) makes an object: assign it to a handle of its class', loc);
  const cls = t.cls;
  const init = cls.props.map(p => (p.init ? bindExpr(cls.CE, p.init, p.t, p.loc) : null));
  const ent = cls.methods.get('new');
  let ctor = null;
  if (ent) {
    const sc = new Scope(E.sc);
    sc.def('\u0000new', { ...ent, method: false });
    ctor = bindCallStmt({ ...E, sc }, { kind: 'call', name: '\u0000new', args: [{ op: 'bound', node: { k: 'svc', op: 'cur', t } }, ...e.args] }, loc);
  } else if (e.args.length) throw new ElabError(`class '${cls.name}' has no constructor: new takes no arguments`, loc);
  return { k: 'svc', op: 'new', init, ctor, t };   // (its class t.cls: a walk does not follow a node's type)
}

/** a == b, a != b of handles a, b (nodes): their node; null when neither is a handle. */
export function compareHandles(o, a, b, loc) {
  if (!isHandle(a.t) && !isHandle(b.t)) return null;
  if (!isHandle(a.t) || !isHandle(b.t) || (o !== '==' && o !== '!=' && o !== '===' && o !== '!==')) throw new ElabError(`a class handle is compared with == or != to another handle or null, not with '${o}'`, loc);
  if (a.t.kind === 'class' && b.t.kind === 'class' && a.t.cls !== b.t.cls) throw new ElabError(`handles of classes '${a.t.cls.name}' and '${b.t.cls.name}' compared`, loc);
  return { k: 'svc', op: 'eq', neg: o[0] === '!', args: [a, b], t: { kind: 'logic', w: 1, s: false } };
}

/** Is handle value v (or null) assignable to a handle of type t (from one of type vt)? An error otherwise. */
export function checkHandle(t, vt, loc) {
  if (t.kind !== 'class' && !isHandle(vt)) return;
  if (t.kind === 'class' && !isHandle(vt)) throw new ElabError(`a handle of class '${t.cls.name}' takes a handle of its class or null, not a value`, loc);
  if (t.kind !== 'class') throw new ElabError(vt.kind === 'null' ? 'null is assigned to a class handle, not to a value' : `a handle of class '${vt.cls.name}' is assigned to a handle of its class, not to a value`, loc);
  if (vt.kind === 'class' && vt.cls !== t.cls) throw new ElabError(`a handle of class '${vt.cls.name}' assigned to one of class '${t.cls.name}'`, loc);
}

let objects = 0;
export function evalSvc(n, ctx) {
  switch (n.op) {
    case 'prop': {
      const o = evalE(n.obj, ctx);
      if (!o.cls) throw new SimError(`null handle: its property '${n.name}' read`);
      return o.f[n.i];
    }
    case 'cur': return ctx.newObj;
    case 'eq': { const same = evalE(n.args[0], ctx) === evalE(n.args[1], ctx); return same !== n.neg ? V.ONE : V.ZERO; }
    case 'new': {
      const cls = n.t.cls;
      const id = ctx.sim ? (ctx.sim.objects = (ctx.sim.objects ?? 0) + 1) : ++objects;   // (numbered from 1 in each run)
      const o = { cls, id, f: cls.props.map((p, k) => (n.init[k] ? evalE(n.init[k], ctx) : defaultValue(p.t, 'verilog'))) };
      if (n.ctor) {
        const saved = ctx.newObj;
        ctx.newObj = o;
        try { runSync(exec(n.ctor, ctx)); } finally { ctx.newObj = saved; }
      }
      return o;
    }
  }
  throw new SimError(`unknown class operation ${n.op}`);
}

/** The write of property node L (resolveTarget's): the object's slot, written at once. */
export function svcTarget(L, ctx, out) {
  const o = evalE(L.obj, ctx);
  if (!o.cls) throw new SimError(`null handle: its property '${L.name}' written`);
  out.push({ loc: L.i, fr: o.f, elem: null, lo: 0, w: L.t.w, whole: true });
}
