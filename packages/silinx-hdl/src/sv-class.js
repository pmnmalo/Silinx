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
import { ElabError, Scope, bindLvalue, defaultValue, diag, elabType } from './elaborate.js';
import { bindCall, boundFunction } from './elab-call.js';
import { bindExpr } from './elab-expr.js';
import { bindCallStmt } from './elab-stmt.js';
import { SimError, doAssign, evalE, exec, runSync } from './interp.js';
import * as V from './values.js';

export const NULL_T = { kind: 'null', w: 0 };
const isHandle = t => t?.kind === 'class' || t?.kind === 'null';
const thisRef = { op: 'ref', name: 'this' };

/** Declaration d of a class (the parser's { kind: 'class', … }) in scope E: its type, its properties and methods. */
export function declareClass(E, d) {
  let base = null;
  if (d.base) {
    const be = E.sc.lookup(d.base);
    if (be?.kind !== 'type' || be.t?.kind !== 'class') throw new ElabError(`class '${d.name}' extends '${d.base}', which is not a class`, d.loc);
    base = be.t.cls;
  }
  // (a derived class's object: its base's properties first, at the same places, then its own; its methods its base's,
  // but the constructor, then its own over them)
  const cls = { name: d.name, base, virtual: d.virtual, props: base ? [...base.props] : [], methods: new Map(base ? [...base.methods].filter(([m]) => m !== 'new') : []), subs: [] };
  base?.subs.push(cls);
  const t = { kind: 'class', cls, w: 0 };
  E.sc.def(d.name, { kind: 'type', t });
  const sc = new Scope(base ? base.CE.sc : E.sc);
  const CE = { ...E, sc, fb: null, outerFb: E.fb, inProcess: false };
  cls.CE = CE;
  if (base) sc.def('super', { kind: 'super', t: { kind: 'class', cls: base, w: 0 } });
  const own = new Set();
  for (const p of d.props) {
    unsupported(p.qual, `property '${p.name}'`, p.loc);
    if (own.has(p.name)) throw new ElabError(`'${p.name}' is declared twice in class '${d.name}'`, p.loc);
    own.add(p.name);
    const pt = elabType(CE, p.type);
    sc.def(p.name, { kind: 'prop', i: cls.props.length, t: pt });
    cls.props.push({ name: p.name, t: pt, init: p.init, loc: p.loc, CE });
  }
  const methods = [...d.methods];
  // (the constructor calls its base's first: super.new(…) written first, or added, with extends B(args)'s arguments)
  const baseNew = base?.methods.has('new');
  const superNew = { kind: 'call', name: 'super.new', args: d.baseArgs || [], loc: d.loc };
  const ctor = methods.find(m => m.name === 'new');
  if (ctor && baseNew && !(ctor.body[0]?.kind === 'call' && ctor.body[0].name === 'super.new')) methods[methods.indexOf(ctor)] = { ...ctor, body: [superNew, ...ctor.body] };
  else if (!ctor && baseNew) methods.push({ kind: 'function', name: 'new', params: [], returnType: null, decls: [], body: [superNew], loc: d.loc, automatic: true, ctor: true, qual: {} });
  const mine = new Set();
  for (const m of methods) {
    unsupported(m.qual, `method '${m.name}'`, m.loc);
    if (mine.has(m.name)) throw new ElabError(`method '${m.name}' is declared twice in class '${d.name}'`, m.loc);
    mine.add(m.name);
    const over = cls.methods.get(m.name);
    const decl = { ...m, params: [{ name: 'this', dir: 'in', type: { kind: 'named', name: d.name } }, ...m.params] };
    const ent = { kind: 'func', decl, E: CE, cache: new Map(), method: true, mname: m.name, cls, virtual: !!(m.qual?.virtual || over?.virtual), pure: !!m.qual?.pure };
    if (ent.pure && !d.virtual) throw new ElabError(`pure virtual method '${m.name}' in class '${d.name}', which is not virtual`, m.loc);
    sc.def(m.name, ent);
    cls.methods.set(m.name, ent);
  }
  if (!d.virtual) {
    const pure = [...cls.methods.values()].find(m => m.pure);
    if (pure) throw new ElabError(`class '${d.name}' does not implement pure virtual method '${pure.mname}' of class '${pure.cls.name}'`, d.loc);
  }
}

// the qualifiers of the next pull request of #8804
function unsupported(q, what, loc) {
  const w = Object.keys(q || {}).find(k => k !== 'automatic' && k !== 'virtual' && k !== 'pure');
  if (w) throw new ElabError(`'${w}' ${what}: not supported yet (#8804)`, loc);
}

/** The classes declared by decls in E: each method of each bound (its errors at its line), as a call would. */
export function checkClasses(E, decls) {
  for (const d of decls) {
    const cls = E.sc.lookup(d.name)?.t?.cls;
    if (!cls) continue;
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

/** A property's entry in a method (its name alone): this.name. */
export function propRef(E, entry, name) {
  return { k: 'svc', op: 'prop', obj: bindExpr(E, thisRef, null), i: entry.i, t: entry.t, name };
}

/** h.name of handle node h (a property, read or written). */
export function propNode(E, h, name, loc) {
  if (h.t.kind === 'null') throw new ElabError(`null has no property '${name}'`, loc);
  const cls = h.t.cls, i = cls.props.findLastIndex(p => p.name === name);   // (its own, over a base's of the same name)
  if (i < 0) {
    if (cls.methods.has(name)) return null;   // (a method called without parentheses: methodCall)
    throw new ElabError(`class '${cls.name}' has no property '${name}'`, loc);
  }
  return { k: 'svc', op: 'prop', obj: h, i, t: cls.props[i].t, name };
}

/**
 * h.m(args) of handle node h (args unbound): its call, an expression's (stmt false) or a statement's. A virtual method
 * (IEEE 1800-2017 8.20) is the one of the object's class, chosen when it runs ({ op: 'vcall' } in an expression, an if
 * chain of { op: 'isa' } in a statement), but through super (h.sup), the base's.
 */
export function callNode(E, h, m, args, loc, stmt) {
  const cls = h.t.cls, ent = cls?.methods.get(m);
  if (!ent) throw new ElabError(`class '${cls?.name ?? 'null'}' has no method '${m}'`, loc);
  if (ent.decl.ctor && !(h.sup && stmt)) throw new ElabError(`'new' is called by 'new(…)', or as super.new(…) in a constructor, not through a handle`, loc);
  const all = [{ op: 'bound', node: h }, ...args];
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
  if (groups.size === 0) throw new ElabError(`pure virtual method '${m}' of class '${cls.name}': no class implements it`, loc);
  const alts = [...groups].map(([e, set]) => [set, one(e)]);
  if (alts.length === 1) return alts[0][1];
  if (!stmt) return { k: 'svc', op: 'vcall', obj: h, alts, name: m, t: alts[0][1].t };
  return alts.reduceRight((rest, [set, call]) => (rest ? { k: 'if', c: { k: 'svc', op: 'isa', obj: h, set, t: BIT1 }, then: call, else: rest, loc } : call), null);
}
const BIT1 = { kind: 'logic', w: 1, s: false };

/** new(args) where a handle of class type t is expected. */
export function newNode(E, e, t, loc) {
  if (t?.kind !== 'class') throw new ElabError('new(…) makes an object: assign it to a handle of its class', loc);
  const cls = t.cls;
  if (cls.virtual) throw new ElabError(`class '${cls.name}' is virtual: new makes an object of a class that extends it`, loc);
  const init = cls.props.map(p => (p.init ? bindExpr(p.CE, p.init, p.t, p.loc) : null));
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
  if (a.t.kind === 'class' && b.t.kind === 'class' && !isA(a.t.cls, b.t.cls) && !isA(b.t.cls, a.t.cls)) throw new ElabError(`handles of classes '${a.t.cls.name}' and '${b.t.cls.name}' compared`, loc);
  return { k: 'svc', op: 'eq', neg: o[0] === '!', args: [a, b], t: { kind: 'logic', w: 1, s: false } };
}

/** Is handle value v (or null) assignable to a handle of type t (from one of type vt)? An error otherwise. */
export function checkHandle(t, vt, loc) {
  if (t.kind !== 'class' && !isHandle(vt)) return;
  if (t.kind === 'class' && !isHandle(vt)) throw new ElabError(`a handle of class '${t.cls.name}' takes a handle of its class or null, not a value`, loc);
  if (t.kind !== 'class') throw new ElabError(vt.kind === 'null' ? 'null is assigned to a class handle, not to a value' : `a handle of class '${vt.cls.name}' is assigned to a handle of its class, not to a value`, loc);
  if (vt.kind === 'class' && !isA(vt.cls, t.cls)) throw new ElabError(`a handle of class '${vt.cls.name}' assigned to one of class '${t.cls.name}'${isA(t.cls, vt.cls) ? ': $cast(dst, src) converts a handle to a derived class' : ''}`, loc);
}

/** $cast(dst, src) of class handles (IEEE 1800-2017 8.16): a statement (stmt: an error when src's object is not one of
 *  dst's class) or a function (1 and dst assigned, or 0). */
export function castNode(E, args, loc, stmt) {
  if (args.length !== 2) throw new ElabError('$cast takes two arguments: the destination and the source', loc);
  const target = bindLvalue(E, args[0], loc), src = bindExpr(E, args[1], null, loc);
  if (target.t.kind !== 'class' || !isHandle(src.t)) throw new ElabError('$cast converts a class handle to a handle of another class here', loc);
  if (src.t.kind === 'class' && !isA(src.t.cls, target.t.cls) && !isA(target.t.cls, src.t.cls)) throw new ElabError(`$cast of a handle of class '${src.t.cls.name}' to class '${target.t.cls.name}': neither derives from the other`, loc);
  const node = { k: 'svc', op: 'cast', target, src, stmt, t: stmt ? target.t : BIT1 };   // (its class target.t.cls)
  return stmt ? { k: 'asg', target, value: node, nb: false, delay: null, delayUnit: E.timeUnit, prec: E.timePrec, loc } : node;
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
    case 'isa': return n.set.has(evalE(n.obj, ctx).cls) ? V.ONE : V.ZERO;
    case 'vcall': {
      const o = evalE(n.obj, ctx);
      if (!o.cls) throw new SimError(`null handle: its virtual method '${n.name}' called`);
      return evalE(n.alts.find(([set]) => set.has(o.cls))[1], ctx);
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
