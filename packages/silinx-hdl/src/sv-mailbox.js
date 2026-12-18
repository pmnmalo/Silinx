// Silinx - SystemVerilog's built-in classes mailbox and semaphore in test benches (#8814, #8664 phase 3; IEEE 1800-2017
// 15.3, 15.4), on the classes of sv-class.js (handles, null, passed to tasks, held in queues): loaded with them, on first
// use. A mailbox is `mailbox` (any value) or `mailbox #(T)` (values of T, checked), a class of its own per T; a
// semaphore, `semaphore`. An object is { cls, id, f: [], q: [{ val, t }] (a mailbox's messages), n (its bound, 0: none;
// a semaphore's keys), sig }: sig, a signal of its own that its waiting processes wait on (yield { triggers }), changed
// when a message or a key is put or taken, so they look again. Their nodes { k: 'svc', op: 'bnew' | 'bcall' } (an
// expression's: new, num, try_put, try_get, try_peek, a semaphore's try_get) and the statement { k: 'svtask' } (put,
// get, peek, a semaphore's get and put: they wait).
import { ElabError, bindLvalue, checkAssignable, elabType } from './elaborate.js';
import { bindExpr } from './elab-expr.js';
import { stringOf } from './elab-call.js';
import { SimError, doAssign, evalE } from './interp.js';
import { typeKey, typeShown } from './sv-class.js';
import * as V from './values.js';
import { PROCESS, processCall } from './sv-process.js';

const INT = { kind: 'integer', w: 32, s: true };
const BIT1 = { kind: 'logic', w: 1, s: false };
const SEMAPHORE = { kind: 'class', cls: { name: 'semaphore', builtin: 'semaphore', props: [], statics: new Map(), methods: new Map(), subs: [] }, w: 0 };
// (a chandle, IEEE 1800-2017 6.14, #8665: a C pointer's handle, null until the DPI gives one; no methods, no new)
const CHANDLE = { kind: 'class', cls: { name: 'chandle', builtin: 'chandle', props: [], statics: new Map(), methods: new Map(), subs: [] }, w: 0 };
const mailboxes = new Map();   // the key of T ('' untyped) → its mailbox class's type

// each method: its arguments (min, max), whether it is a task (a statement that may wait) and what its argument is
const METHODS = { __proto__: null,
  mailbox: { __proto__: null,
    num: { args: [0, 0] }, put: { args: [1, 1], task: true, value: true }, try_put: { args: [1, 1], value: true },
    get: { args: [1, 1], task: true, target: true }, try_get: { args: [1, 1], target: true },
    peek: { args: [1, 1], task: true, target: true }, try_peek: { args: [1, 1], target: true },
  },
  semaphore: { __proto__: null, get: { args: [0, 1], task: true }, put: { args: [0, 1], task: true }, try_get: { args: [0, 1] } },
  chandle: { __proto__: null },
};

/** The type of built-in class kind ('mailbox', 'semaphore', 'chandle' or 'process') given args (its #(…): a mailbox's one type). */
export function builtinType(E, kind, args, loc) {
  if (kind === 'chandle') return CHANDLE;
  if (kind === 'process') {   // (sv-process.js, #8665)
    if (args.length) throw new ElabError('process has no parameters', loc);
    return PROCESS;
  }
  if (kind === 'semaphore') {
    if (args.length) throw new ElabError('semaphore has no parameters: #(…) gives a mailbox its messages\' type', loc);
    return SEMAPHORE;
  }
  if (args.length > 1 || (args.length && !args[0].type)) throw new ElabError('mailbox #(T) takes one type, its messages\'', loc);
  const T = args.length ? elabType(E, args[0].type) : null, key = T ? typeKey(T) : '';
  if (!mailboxes.has(key)) mailboxes.set(key, { kind: 'class', cls: { name: T ? `mailbox#(${typeShown(T)})` : 'mailbox', tname: 'mailbox', builtin: 'mailbox', elemT: T, props: [], statics: new Map(), methods: new Map(), subs: [] }, w: 0 });
  return mailboxes.get(key);
}

/** new(n) of built-in class type t: a mailbox's bound (0: none), a semaphore's keys (0 if none). */
export function newBuiltin(E, e, t, loc) {
  if (t.cls.builtin === 'process') throw new ElabError('a process is not made by new: process::self() gives the running one', loc);
  if (t.cls.builtin === 'chandle') throw new ElabError('a chandle is made by C (a DPI function), not by new: it is null until one gives it', loc);
  if (e.copy) throw new ElabError(`a ${t.cls.builtin} is not copied by new`, loc);
  if (e.args.length > 1) throw new ElabError(`new of a ${t.cls.builtin} takes at most one argument: ${t.cls.builtin === 'mailbox' ? 'its bound' : 'its keys'}`, loc);
  return { k: 'svc', op: 'bnew', args: e.args.map(a => bindExpr(E, a, INT, loc)), t };
}

/** h.m(args) of a built-in class's handle node h: an expression's node (stmt false) or a statement's. */
export function builtinCall(E, h, m, args, loc, stmt) {
  if (h.t.cls.builtin === 'process') return processCall(E, h, m, args, loc, stmt);   // (sv-process.js, #8665)
  const kind = h.t.cls.builtin, spec = METHODS[kind][m];
  if (!spec) throw new ElabError(`${kind} has no method '${m}'`, loc);
  if (args.length < spec.args[0] || args.length > spec.args[1]) throw new ElabError(`${kind}'s ${m} takes ${spec.args[1] ? (spec.args[0] === spec.args[1] ? 'one argument' : 'at most one argument') : 'no argument'}`, loc);
  if (spec.task && !stmt) throw new ElabError(`${kind}'s ${m} is a task (it may wait): call it as a statement`, loc);
  const T = h.t.cls.elemT, node = { obj: h, m, loc };
  if (spec.value) {
    const v = bindExpr(E, args[0], T, loc);
    if (T && T.kind !== 'str' && v.t.kind === 'str' && args[0].op !== 'str') throw new ElabError(`${h.t.cls.name}'s messages are ${typeShown(T)}: ${m} is given a string`, loc);
    if (T) checkAssignable(E, { t: T }, v, loc);
    node.value = T?.kind === 'str' ? stringOf(v) : v;
  } else if (spec.target) {
    node.target = bindLvalue(E, args[0], loc);
    if (T && (T.kind === 'str') !== (node.target.t.kind === 'str')) throw new ElabError(`${h.t.cls.name}'s messages are ${typeShown(T)}: ${m} takes a variable of that type`, loc);
    if (T) checkAssignable(E, node.target, { t: T, k: 'c' }, loc);
  } else if (args.length) node.count = bindExpr(E, args[0], INT, loc);
  return stmt ? { k: 'svtask', ...node } : { k: 'svc', op: 'bcall', ...node, t: m === 'num' ? INT : BIT1 };
}

const mkSig = name => ({ name, waiters: new Set(), val: V.ZERO, prev: null, evStamp: -1, lastT: undefined, t: BIT1 });
// a change of o's state: its waiting processes look again
function wake(o, ctx) {
  const old = o.sig.val, nv = old === V.ZERO ? V.ONE : V.ZERO;
  if (ctx.sim) ctx.sim.changed(o.sig, old, nv); else o.sig.val = nv;
}
const objectOf = (n, ctx) => {
  const o = evalE(n.obj, ctx);
  if (!o.cls) throw new SimError(`null handle: its ${n.m} called`);
  return o;
};
const valueOf = (n, ctx) => { const v = evalE(n.value, ctx); return { val: Array.isArray(v) ? v.slice() : v, t: n.value.t }; };
const take = (n, msg, ctx) => doAssign({ target: n.target, value: { k: 'c', val: msg.val, t: msg.t }, nb: false }, ctx);
const countOf = (n, ctx) => (n.count ? V.toNum(evalE(n.count, ctx)) : 1);

/** An expression's node: new, num and the try_ methods. */
export function evalBuiltin(n, ctx, newId) {
  if (n.op === 'bnew') {
    const cls = n.t.cls, k = n.args.length ? V.toNum(evalE(n.args[0], ctx)) : 0;
    if (cls.builtin === 'mailbox' && k < 0) throw new SimError(`a mailbox's bound is 0 (none) or more, not ${k}`);
    return { cls, id: newId(), f: [], q: [], n: k, sig: mkSig(cls.name) };
  }
  const o = objectOf(n, ctx);
  if (o.cls.builtin === 'semaphore') {   // try_get(n)
    const c = countOf(n, ctx);
    if (o.n < c) return V.ZERO;
    o.n -= c;
    return V.ONE;
  }
  switch (n.m) {
    case 'num': return V.fromInt(o.q.length, 32, true);
    case 'try_put':
      if (o.n && o.q.length >= o.n) return V.ZERO;
      o.q.push(valueOf(n, ctx));
      wake(o, ctx);
      return V.ONE;
    default:   // try_get, try_peek
      if (!o.q.length) return V.ZERO;
      take(n, n.m === 'try_get' ? o.q.shift() : o.q[0], ctx);
      if (n.m === 'try_get') wake(o, ctx);
      return V.ONE;
  }
}

/** A statement's: put, get, peek, a semaphore's get and put, waiting while they cannot go on. */
export function* execBuiltin(s, ctx) {
  const o = objectOf(s, ctx), until = () => ({ triggers: [{ sig: o.sig, edge: 'any' }] });
  if (o.cls.builtin === 'semaphore') {
    const c = countOf(s, ctx);
    if (s.m === 'put') { o.n += c; wake(o, ctx); return; }
    while (o.n < c) yield until();
    o.n -= c;
    return;
  }
  if (s.m === 'put') {
    const msg = valueOf(s, ctx);
    while (o.n && o.q.length >= o.n) yield until();
    o.q.push(msg);
    wake(o, ctx);
    return;
  }
  while (!o.q.length) yield until();
  take(s, s.m === 'get' ? o.q.shift() : o.q[0], ctx);
  if (s.m === 'get') wake(o, ctx);
}
