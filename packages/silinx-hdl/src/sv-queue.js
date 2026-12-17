// Silinx - SystemVerilog's dynamic arrays and queues (#8782, #8664 phase 1; IEEE 1800-2017 7.5, 7.10): a test bench's
// arrays of a length set as it runs. A dynamic array `T d[]` and a queue `T q[$]` (bounded: `T q[$:max]`) are the type
// { kind: 'queue', dyn, max, elem, lo: 0 } (dyn: a dynamic array), their value a JavaScript array of their elements,
// empty at first. Their operations, one node { k: 'svq', op, args, t } (dflt: an element's default value):
//   get     q[i]: the element at i, the default out of range; last: $ in an index of q, its last index
//   slice   q[a:b]: the elements a to b inside q (none for a > b)
//   cat     {}, {a, q, b}: the parts' elements (spread: a part that is itself a queue)
//   new     new[n], new[n](a): n elements, a's first ones, then the default
//   size, delete, delete(i), push_back(x), push_front(x), insert(i, x), pop_front(), pop_back(): the methods (a pop
//           written back to the queue, wb, its value the element popped; a pop alone a statement: drop_front, drop_back)
// A write q[i] = v is an element's (out of range: no change). Elaborated by bindExpr's and svMethod's hooks
// (elab-expr.js, elab-call.js), evaluated by evalSvq (interp.js).
import { ElabError, INT, bindLvalue, constOf, defaultValue, vecT } from './elaborate.js';
import { bindExpr } from './elab-expr.js';
import { SimError, doAssign, evalE } from './interp.js';
import * as V from './values.js';

/** The type of a dynamic dimension (the parser's { dyn: 'array' | 'queue', max }) of elements elem. */
export function queueType(E, range, elem, loc) {
  const max = range.max ? V.toNum(constOf(E, bindExpr(E, range.max, null, loc), loc)) : null;
  return { kind: 'queue', dyn: range.dyn === 'array', ...(max !== null ? { max } : {}), elem, lo: 0, w: 0 };
}

const dfltOf = t => defaultValue(t.elem, 'verilog');
const name = t => (t.dyn ? 'a dynamic array' : 'a queue');

/** Expression e bound by its queue hooks (a queue's $, {…} or new[] where a queue is expected), or undefined. */
export function bindQueueExpr(E, e, expect, loc) {
  if (e.op === 'ref' && e.name === '$' && E.dollar) return { k: 'svq', op: 'last', args: [E.dollar], t: INT };
  if (e.op === 'new') {
    if (expect?.kind !== 'queue' || !expect.dyn) throw new ElabError('new[] makes a dynamic array: assign it to one', loc);
    const args = [bindExpr(E, e.size, null, loc), ...(e.init ? [bindExpr(E, e.init, expect, loc)] : [])];
    return { k: 'svq', op: 'new', args, dflt: dfltOf(expect), t: expect };
  }
  if (e.op === 'concat' && expect?.kind === 'queue') {
    const args = e.parts.map(p => bindExpr(E, p, expect.elem, loc));
    return { k: 'svq', op: 'cat', args, spread: args.map(a => a.t.kind === 'queue'), t: expect };
  }
  return undefined;
}

/** q[i] (read): its element node; the index bound with $ as q's last index. */
export const queueElem = (E, base, idxExpr, loc) =>
  ({ k: 'svq', op: 'get', args: [base, bindExpr({ ...E, dollar: base }, idxExpr, null, loc)], dflt: dfltOf(base.t), t: base.t.elem });

/** q[a:b] (read): the elements a to b. */
export const queueSlice = (E, base, l, r, loc) =>
  ({ k: 'svq', op: 'slice', args: [base, bindExpr({ ...E, dollar: base }, l, null, loc), bindExpr({ ...E, dollar: base }, r, null, loc)], t: { ...base.t, dyn: false } });

/** $left, $right, $low, $high, $size or $increment of queue node q (IEEE 1800-2017 20.7: 0 to its size - 1, -1). */
export function queueQuery(name, q) {
  if (name === '$increment') return { k: 'c', val: V.fromInt(-1), t: INT };
  if (name === '$left' || name === '$low') return { k: 'c', val: V.fromInt(0), t: INT };
  return { k: 'svq', op: name === '$size' ? 'size' : 'last', args: [q], t: INT };
}

// the methods: their arguments' count, a dynamic array's too, and their value's type (null: the queue's, a statement)
const METHODS = {
  __proto__: null, size: [0, true, 'int'], delete: [[0, 1], true, null], push_back: [1, false, null], push_front: [1, false, null],
  insert: [2, false, null], pop_front: [0, false, 'elem'], pop_back: [0, false, 'elem'],
};

/**
 * The method `m` of queue node q (lv: its name, an lvalue), args unbound: { node } (a value), { node, assign: true } (a
 * statement: q takes the node's value), or for a pop { node, stmt } (stmt: the statement's value, the queue without it).
 */
export function bindQueue(E, q, m, args, loc, lv) {
  const d = METHODS[m];
  if (!d || (q.t.dyn && !d[1])) throw new ElabError(`'${m}' is not a method of ${name(q.t)} (${Object.keys(METHODS).filter(k => !q.t.dyn || METHODS[k][1]).join(', ')})`, loc);
  const counts = [d[0]].flat();
  if (!counts.includes(args.length) || (q.t.dyn && m === 'delete' && args.length)) throw new ElabError(`${name(q.t)}'s ${m}() takes ${q.t.dyn && m === 'delete' ? 'no' : counts.join(' or ').replace(/^0$/, 'no')} argument${counts.join() === '1' ? '' : 's'}`, loc);
  const bound = args.map((a, k) => bindExpr({ ...E, dollar: q }, a, (m === 'insert' ? k === 1 : m.startsWith('push')) ? q.t.elem : null, loc));
  const node = { k: 'svq', op: m, args: [q, ...bound], dflt: dfltOf(q.t), t: d[2] === 'int' ? INT : d[2] === 'elem' ? q.t.elem : q.t };
  if (d[2] === 'int') return { node };
  if (!d[2]) return { node, assign: true };
  const target = bindLvalue(E, lv, loc);
  return { node: { ...node, wb: target }, stmt: { ...node, op: m === 'pop_front' ? 'drop_front' : 'drop_back', t: q.t } };
}

// an element's value at its type: a vector at its width, anything else as it is
const fit = (v, et) => (Array.isArray(v) || v.str !== undefined || et.kind === 'queue' || et.kind === 'array' || et.kind === 'str' || v.real !== undefined ? v : V.resize(v, et.w, et.s));
const bounded = (t, a) => (t.max !== undefined && a.length > t.max + 1 ? a.slice(0, t.max + 1) : a);

/** The value of node n ({ k: 'svq' }) in ctx. */
export function evalSvq(n, ctx) {
  const ev = x => evalE(x, ctx);
  const int = x => { const v = ev(x); return v.x ? null : V.toNum(v); };
  const q = n.op === 'new' || n.op === 'cat' ? null : ev(n.args[0]);
  const et = n.t.kind === 'queue' ? n.t.elem : n.t;
  switch (n.op) {
    case 'last': return V.fromInt(q.length - 1);
    case 'size': return V.fromInt(q.length);
    case 'get': { const i = int(n.args[1]); return i !== null && i >= 0 && i < q.length ? q[i] : n.dflt; }
    case 'slice': {
      const a = Math.max(int(n.args[1]) ?? 0, 0), b = Math.min(int(n.args[2]) ?? -1, q.length - 1);
      return a > b ? [] : q.slice(a, b + 1);
    }
    case 'cat': return bounded(n.t, n.args.flatMap((p, k) => (n.spread[k] ? ev(p) : [fit(ev(p), et)])));
    case 'new': {
      const len = int(n.args[0]), init = n.args[1] ? ev(n.args[1]) : [];
      if (len === null || len < 0) throw new SimError(`new[${len === null ? 'x' : len}]: a dynamic array's size is 0 or more`);
      return Array.from({ length: len }, (_, k) => (k < init.length ? init[k] : n.dflt));
    }
    case 'delete': {
      if (n.args.length === 1) return [];
      const i = int(n.args[1]);
      return i === null || i < 0 || i >= q.length ? q : [...q.slice(0, i), ...q.slice(i + 1)];
    }
    case 'push_back': return bounded(n.t, [...q, fit(ev(n.args[1]), et)]);
    case 'push_front': return bounded(n.t, [fit(ev(n.args[1]), et), ...q]);
    case 'insert': {
      const i = int(n.args[1]);
      return i === null || i < 0 || i > q.length ? q : bounded(n.t, [...q.slice(0, i), fit(ev(n.args[2]), et), ...q.slice(i)]);
    }
    case 'drop_front': return q.slice(1);
    case 'drop_back': return q.slice(0, -1);
    case 'pop_front': case 'pop_back': {
      if (!q.length) return n.dflt;
      const front = n.op === 'pop_front';
      doAssign({ target: n.wb, value: { k: 'c', val: front ? q.slice(1) : q.slice(0, -1), t: n.args[0].t }, nb: false }, ctx);
      return front ? q[0] : q[q.length - 1];
    }
  }
  throw new Error(`svq: ${n.op}`);
}
