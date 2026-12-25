// Silinx - SystemVerilog's dynamic arrays, queues and associative arrays (#8782, #8664 phase 1; IEEE 1800-2017 7.5,
// 7.8–7.10): a test bench's arrays of a length set as it runs (the associative ones: below). A dynamic array `T d[]` and a queue `T q[$]` (bounded: `T q[$:max]`) are the type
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
import { ElabError, INT, Scope, bindLvalue, constOf, defaultValue, elabType } from './elaborate.js';
import { bindExpr, bindTo } from './elab-expr.js';
import { refType } from './elab-stmt.js';
import { SimError, doAssign, evalE } from './interp.js';
import * as V from './values.js';
import { svClasses } from './verilog/sv-interfaces-lazy.js';

/** The type of a dynamic dimension (the parser's { dyn: 'array' | 'queue' | 'assoc', max, key }) of elements elem. */
export function queueType(E, range, elem, loc) {
  if (range.dyn === 'assoc') return { kind: 'assoc', key: range.key ? elabType(E, range.key) : null, keySpec: range.key, elem, w: 0 };
  const max = range.max ? V.toNum(constOf(E, bindExpr(E, range.max, null, loc), loc)) : null;
  return { kind: 'queue', dyn: range.dyn === 'array', ...(max !== null ? { max } : {}), elem, lo: 0, w: 0 };
}

const dfltOf = t => defaultValue(t.elem, 'verilog');
const name = t => (t.dyn ? 'a dynamic array' : 'a queue');

/** Expression e bound by its queue hooks (a queue's $, {…} or new[] where a queue is expected), or undefined. */
export function bindQueueExpr(E, e, expect, loc) {
  if (e.op === 'ref' && e.name === '$' && E.dollar) return { k: 'svq', op: 'last', args: [E.dollar], t: INT };
  if (e.op === 'new' && e.size) {
    if (expect?.kind !== 'queue' || !expect.dyn) throw new ElabError('new[] makes a dynamic array: assign it to one', loc);
    const args = [bindTo(E, e.size, null, loc), ...(e.init ? [bindExpr(E, e.init, expect, loc)] : [])];
    return { k: 'svq', op: 'new', args, dflt: dfltOf(expect), t: expect };
  }
  if (e.op === 'pattern') return svClasses(ElabError, loc).bindPattern(E, e, expect, loc);   // ('{…}: sv-pattern.js, loaded with the classes, #8665)
  if (e.op === 'concat' && expect?.kind === 'queue') {
    const args = e.parts.map(p => bindTo(E, p, expect.elem, loc));
    return { k: 'svq', op: 'cat', args, spread: args.map(a => a.t.kind === 'queue'), t: expect };
  }
  return undefined;
}

/** q[i] (read): its element node; the index bound with $ as q's last index (an associative array's: assocElem). */
export const queueElem = (E, base, idxExpr, loc) => (base.t.kind === 'assoc' ? assocElem(E, base, idxExpr, loc) : {
  k: 'svq', op: 'get', args: [base, bindTo({ ...E, dollar: base }, idxExpr, null, loc)], dflt: dfltOf(base.t), t: base.t.elem });

/** q[a:b] (read): the elements a to b. */
export const queueSlice = (E, base, l, r, loc) =>
  ({ k: 'svq', op: 'slice', args: [base, bindTo({ ...E, dollar: base }, l, null, loc), bindTo({ ...E, dollar: base }, r, null, loc)], t: { ...base.t, dyn: false } });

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
export function bindQueue(E, q, m, args, loc, lv, withE) {
  if (ARRAY_METHODS.has(m)) return bindArrayMethod(E, q, m, args, withE, loc);
  if (withE) throw new ElabError(`${m}() takes no 'with' clause`, loc);
  if (q.t.kind === 'array') return null;
  if (q.t.kind === 'assoc') return bindAssoc(E, q, m, args, loc);
  const d = METHODS[m];
  if (!d || (q.t.dyn && !d[1])) throw new ElabError(`'${m}' is not a method of ${name(q.t)} (${Object.keys(METHODS).filter(k => !q.t.dyn || METHODS[k][1]).join(', ')}; the array methods: sum, find, sort…)`, loc);
  const counts = [d[0]].flat();
  if (!counts.includes(args.length) || (q.t.dyn && m === 'delete' && args.length)) throw new ElabError(`${name(q.t)}'s ${m}() takes ${q.t.dyn && m === 'delete' ? 'no' : counts.join(' or ').replace(/^0$/, 'no')} argument${counts.join() === '1' ? '' : 's'}`, loc);
  const bound = args.map((a, k) => bindTo({ ...E, dollar: q }, a, (m === 'insert' ? k === 1 : m.startsWith('push')) ? q.t.elem : null, loc));
  const node = { k: 'svq', op: m, args: [q, ...bound], dflt: dfltOf(q.t), t: d[2] === 'int' ? INT : d[2] === 'elem' ? q.t.elem : q.t };
  if (d[2] === 'int') return { node };
  if (!d[2]) return { node, assign: true };
  const target = bindLvalue(E, lv, loc);
  return { node: { ...node, wb: target }, stmt: { ...node, op: m === 'pop_front' ? 'drop_front' : 'drop_back', t: q.t } };
}

// an element's value at its type: a vector at its width, anything else as it is
// (an element of a 2-state type, int q[$]: its x and z bits 0, #8805)
const fit = (v, et) => (Array.isArray(v) || v instanceof Map || v.str !== undefined || et.kind === 'queue' || et.kind === 'array' || et.kind === 'str' || v.real !== undefined || V.isObj(v) ? v
  : et.two ? V.twoState(V.resize(v, et.w, et.s)) : V.resize(v, et.w, et.s));
const bounded = (t, a) => (t.max !== undefined && a.length > t.max + 1 ? a.slice(0, t.max + 1) : a);

/** The value of queue q (of type t) with v appended. */
export const queueAppend = (q, v, t) => bounded(t, [...q, fit(v, t.elem)]);

/** The value of node n ({ k: 'svq' }) in ctx. */
export function evalSvq(n, ctx) {
  const ev = x => evalE(x, ctx);
  const int = x => { const v = ev(x); return v.x ? null : V.toNum(v); };
  if (n.op === 'item') return ITERS.get(n.id)[n.idx ? 1 : 0];   // (an array method's iterator, item or item.index)
  if (n.op === 'am') return evalArrayMethod(n, ctx, ev);
  if (n.op === 'alit') return assocLiteral(n, ev);
  const q = n.op === 'new' || n.op === 'cat' ? null : ev(n.args[0]);
  if (q instanceof Map) return evalAssoc(n, ctx, q, ev);   // (an associative array's)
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

// ---------------- associative arrays (IEEE 1800-2017 7.8, 7.9) ----------------
// T m[K] (K a type; [*]: any integral key) is { kind: 'assoc', key (null for [*]), keySpec (the parser's), elem }, its
// value a Map of a key's text to [key, element]: a write makes a new Map (a value is never changed in place). Its keys
// in order: numbers by value, strings by their characters. Nodes { k: 'svq', op }: aget m[k] (the default for a key it
// has not), aset (m with m[k] = v: the assignment m[k] = v), num, size, exists(k), delete(), delete(k), and first,
// last, next, prev (k written, wb: 1, or 0 with k unchanged).
const ASSOC = { __proto__: null, num: [0, 'int'], size: [0, 'int'], exists: [1, 'int'], delete: [[0, 1], null], first: [1, 'ref'], last: [1, 'ref'], next: [1, 'ref'], prev: [1, 'ref'] };

/** m[k] (read) of associative array node m. */
const assocElem = (E, base, idxExpr, loc) =>
  ({ k: 'svq', op: 'aget', args: [base, bindTo(E, idxExpr, base.t.key, loc)], dflt: dfltOf(base.t), t: base.t.elem });

// (an associative array's element assigned, m[k] = v: elab-stmt.js's assocWrite and assignTo, eager, #9074)
export { assignTo, assocTarget, assocWrite } from './elab-stmt.js';

/** The method `m` of associative array node a (args unbound): as bindQueue's. */
function bindAssoc(E, a, m, args, loc) {
  const d = ASSOC[m];
  if (!d) throw new ElabError(`'${m}' is not a method of an associative array (${Object.keys(ASSOC).join(', ')})`, loc);
  if (![d[0]].flat().includes(args.length)) throw new ElabError(`an associative array's ${m}() takes ${[d[0]].flat().join(' or ').replace(/^0$/, 'no')} argument${d[0] === 1 ? '' : 's'}`, loc);
  const bound = args.map(x => bindTo(E, x, a.t.key, loc));
  const node = { k: 'svq', op: `a${m}`, args: [a, ...bound], t: d[1] ? INT : a.t };
  if (d[1] === 'ref') node.wb = bindLvalue(E, args[0], loc);
  return d[1] ? { node } : { node, assign: true };
}

/** foreach (m[k]) s over associative array m: its keys in order (first, then next), or null for another array. */
export function assocForeach(E, s) {
  const f = s.foreach, a = f.arr;
  if (!f.vars[0]) return null;
  const t = refType(E, a);   // (an object's array too, foreach (h.m_successors[p]), #8665)
  if (t?.kind !== 'assoc') return null;
  const k = f.vars[0], ok = `\u0000${k}_ok`;
  // (foreach (m[k, j]): j over each element's own dimension, a queue's, UVM's all[prec][i], #8665)
  const body = f.vars.length > 1 ? dimLoops({ op: 'index', base: structuredClone(a), index: { op: 'ref', name: k } }, f.vars.slice(1), f.body) : f.body;
  // (through an index, foreach (succ[s].m_pred[p]): the array's methods called on it, #8665)
  const call = m => (a.path ? { op: 'call', name: m, args: [{ op: 'ref', name: k }], recv: structuredClone(a) } : { op: 'call', name: `${a.name}.${m}`, args: [{ op: 'ref', name: k }] });
  const set = (v, value) => ({ kind: 'assign', target: { op: 'ref', name: v }, value, nonblocking: false, delay: null });
  const decl = (name, type) => ({ kind: 'signal', name, type, init: null, net: 'variable' });
  return {
    kind: 'block', label: null, loc: s.loc, decls: [decl(k, t.keySpec ?? { kind: 'integer', range: null }), decl(ok, { kind: 'integer', range: null })],
    stmts: [set(ok, call('first')), { kind: 'while', cond: { op: 'ref', name: ok }, body: { kind: 'block', label: null, decls: [], stmts: [body, set(ok, call('next'))] } }],
  };
}
// a loop per variable over arr's dimensions, from its $left to its $right (the parser's foreach's, parser-stmts.js)
function dimLoops(arr, vars, body) {
  const q = (f, d) => ({ op: 'call', name: f, args: [structuredClone(arr), { op: 'int', value: String(d) }] });
  const asg = (v, value) => ({ kind: 'assign', target: { op: 'ref', name: v }, value, nonblocking: false, delay: null });
  for (let d = vars.length; d >= 1; d--) {
    const v = vars[d - 1];
    if (!v) continue;
    const ref = { op: 'ref', name: v };
    const cond = { op: 'cond', cond: { op: 'binary', o: '>', a: q('$increment', d), b: { op: 'int', value: '0' } },
      then: { op: 'binary', o: '>=', a: ref, b: q('$right', d) }, else: { op: 'binary', o: '<=', a: ref, b: q('$right', d) } };
    const loop = { kind: 'for', init: asg(v, q('$left', d)), cond, step: asg(v, { op: 'binary', o: '-', a: ref, b: q('$increment', d) }), body };
    body = { kind: 'block', label: null, decls: [{ kind: 'signal', name: v, type: { kind: 'integer', range: null }, init: null, net: 'variable' }], stmts: [loop] };
  }
  return body;
}

// a key's text in the Map ([*] and an integral key: its value at the key's type), null for an unknown one
// '{k: v, default: d} (sv-pattern.js): its entries, and d the value of a key it has not, kept by the Map (DFLT) and by
// the Maps made of it (IEEE 1800-2017 7.9.11, #8665)
const DFLT = Symbol.for('silinx.assoc-default');   // (interp.js's sameDeep compares it)
const keep = (r, m) => { if (m[DFLT] !== undefined) r[DFLT] = m[DFLT]; return r; };
function assocLiteral(n, ev) {
  const kt = n.t.key, m = new Map();
  n.keys.forEach((k, i) => {
    const kv = ev(k), key = keyText(kv, kt);
    if (key !== null) m.set(key, [keyValue(kv, kt), fit(ev(n.vals[i]), n.t.elem)]);
  });
  if (n.ad) m[DFLT] = fit(ev(n.ad), n.t.elem);
  return m;
}
function keyText(v, kt) {
  if (kt?.kind === 'class') return `h${v.cls ? v.id : 0}`;   // (a handle: its object's number, null 0, #8665)
  if (v.str !== undefined) return `s${v.str}`;
  if (v.x) return null;
  return `n${V.toBig(kt && kt.kind !== 'str' ? V.resize(v, kt.w, kt.s) : v)}`;
}
/** The key i (its value) of an element written in part, m[i].n = v or m[i][3:0] = v (L its node), as a write's elem: its text,
 *  its value at the key's type and the value of an element that m has not; null for an unknown key (#10467). */
export function assocAt(L, i) {
  const kt = L.base.t.key, key = keyText(i, kt);
  return key === null ? null : { key, val: keyValue(i, kt), dflt: L.dflt, toString: () => key };
}
/** The associative array m with its element at `at` (assocAt's) made f(its value). */
export const assocWith = (m, at, f) => keep(new Map(m).set(at.key, [at.val, f(m.has(at.key) ? m.get(at.key)[1] : m[DFLT] ?? at.dflt)]), m);
const keyValue = (v, kt) => (kt && kt.kind !== 'class' && v.str === undefined ? V.resize(v, kt.w, kt.s) : v);
function keyOrder([a], [b]) {
  if (a === b) return 0;
  if (a[0] === 'n' && b[0] === 'n') return BigInt(a.slice(1)) < BigInt(b.slice(1)) ? -1 : 1;
  if (a[0] === 'h' && b[0] === 'h') return +a.slice(1) < +b.slice(1) ? -1 : 1;   // (handles: in the order made)
  return a < b ? -1 : 1;
}

// an associative array's operation (op without its a), m its value
function evalAssoc(n, ctx, m, ev) {
  const kt = n.args[0].t.key, et = n.args[0].t.elem;
  const key = n.args[1] ? keyText(ev(n.args[1]), kt) : null;
  switch (n.op) {
    case 'aget': return key !== null && m.has(key) ? m.get(key)[1] : m[DFLT] ?? n.dflt;
    case 'aset': {
      if (key === null) return m;
      const kv = ev(n.args[1]);
      return keep(new Map(m).set(key, [keyValue(kv, kt), fit(ev(n.args[2]), et)]), m);
    }
    case 'anum': case 'asize': return V.fromInt(m.size);
    case 'aexists': return V.fromInt(key !== null && m.has(key) ? 1 : 0);
    case 'adelete': {
      if (n.args.length === 1) return keep(new Map(), m);
      if (key === null || !m.has(key)) return m;
      const r = keep(new Map(m), m); r.delete(key); return r;
    }
    default: {   // first, last, next, prev
      const keys = [...m].sort(keyOrder), op = n.op.slice(1);
      let at;
      if (op === 'first' || op === 'last') at = keys[op === 'first' ? 0 : keys.length - 1];
      else if (key !== null) {
        const me = [key];
        at = op === 'next' ? keys.find(e => keyOrder(e, me) > 0) : keys.findLast(e => keyOrder(e, me) < 0);
      }
      if (!at) return V.fromInt(0);
      doAssign({ target: n.wb, value: { k: 'c', val: at[1][0], t: n.wb.t }, nb: false }, ctx);
      return V.fromInt(1);
    }
  }
}

// ---------------- the array methods (IEEE 1800-2017 7.12) ----------------
// Of a queue, a dynamic array, a fixed unpacked array (its elements low index first) and, but the ordering ones, an
// associative array (its keys in order): one node { k: 'svq', op: 'am', m, args: [a, with?], id, t }. `with (e)` gives
// each element's key, e read with the iterator `item` (or the name given, a.find(x) with (x > 2)) and `item.index`:
// nodes { k: 'svq', op: 'item', id, idx } whose values evalArrayMethod sets in ITERS before each element's e.
//   find, find_first, find_last (their _index too: the indexes), min, max, unique, unique_index: a queue
//   sum, product, and, or, xor: one value, of the element's type (with: of e's)
//   reverse, sort, rsort, shuffle: statements, the array reordered (sort, rsort: by e with)
const LOCATORS = ['find', 'find_index', 'find_first', 'find_first_index', 'find_last', 'find_last_index'];
const ORDERING = ['reverse', 'sort', 'rsort', 'shuffle'], REDUCTIONS = ['sum', 'product', 'and', 'or', 'xor'];
const ARRAY_METHODS = new Set([...LOCATORS, 'min', 'max', 'unique', 'unique_index', ...ORDERING, ...REDUCTIONS]);
const ITERS = new Map();
let iterIds = 0;
const queueOf = elem => ({ kind: 'queue', dyn: false, elem, lo: 0, w: 0 });
const what = t => ({ assoc: 'an associative array', array: 'an array' }[t.kind] ?? name(t));

/** The array method `m` of array node a (args unbound; withE its `with` expression, or null): as bindQueue's. */
function bindArrayMethod(E, a, m, args, withE, loc) {
  const t = a.t, ordering = ORDERING.includes(m);
  if (ordering && t.kind === 'assoc') throw new ElabError(`an associative array has no ${m}(): its keys keep it in order`, loc);
  if (args.length > 1 || (args.length && (args[0].op !== 'ref' || args[0].path || args[0].name.includes('.')))) {
    throw new ElabError(`${what(t)}'s ${m}() takes the name of its iterator, or no argument`, loc);
  }
  if (LOCATORS.includes(m) && !withE) throw new ElabError(`${m}() needs a 'with (…)' clause: the elements it looks for`, loc);
  if ((m === 'reverse' || m === 'shuffle') && withE) throw new ElabError(`${m}() takes no 'with' clause`, loc);
  const it = args[0]?.name ?? 'item', id = ++iterIds, idxT = t.kind === 'assoc' ? t.key ?? INT : INT;
  let w = null;
  if (withE) {
    const sc = new Scope(E.sc);
    sc.def(it, { kind: 'alias', rv: { k: 'svq', op: 'item', id, args: [], t: t.elem } });
    sc.def(`${it}.index`, { kind: 'alias', rv: { k: 'svq', op: 'item', id, idx: true, args: [], t: idxT } });
    w = bindTo({ ...E, sc }, withE, null, loc);
  }
  const index = m.endsWith('index');
  const rt = ordering ? t : REDUCTIONS.includes(m) ? (w ? w.t : t.elem) : queueOf(index ? idxT : t.elem);
  const node = { k: 'svq', op: 'am', m, args: w ? [a, w] : [a], id, t: rt };
  return ordering ? { node, assign: true } : { node };
}

// a value's order (strings by their characters, vectors by value, an unknown one first) and its identity (unique)
const before = (a, b) => (a.str !== undefined ? a.str < b.str : a.x || b.x ? !!a.x && !b.x : V.toBig(a) < V.toBig(b));
const ident = a => (a.str !== undefined ? `s${a.str}` : Array.isArray(a) ? JSON.stringify(a, (_, x) => (typeof x === 'bigint' ? `${x}` : x)) : `${a.v}:${a.x}`);

// an array method's value (or, an ordering one's, the array reordered)
function evalArrayMethod(n, ctx, ev) {
  const a = ev(n.args[0]), t = n.args[0].t, w = n.args[1];
  let els, idx;
  if (a instanceof Map) { const e = [...a].sort(keyOrder); els = e.map(x => x[1][1]); idx = e.map(x => x[1][0]); }
  else { const lo = t.kind === 'array' ? t.lo : 0; els = a; idx = a.map((_, k) => V.fromInt(lo + k)); }
  const keys = els.map((e, k) => {
    if (!w) return e;
    ITERS.set(n.id, [e, idx[k]]);
    try { return ev(w); } finally { ITERS.delete(n.id); }
  });
  const all = els.map((_, k) => k), m = n.m;
  const pick = ks => (m.endsWith('index') ? ks.map(k => idx[k]) : ks.map(k => els[k]));
  switch (m) {
    case 'find': case 'find_index': return pick(all.filter(k => V.isTrue(keys[k])));
    case 'find_first': case 'find_first_index': return pick(all.filter(k => V.isTrue(keys[k])).slice(0, 1));
    case 'find_last': case 'find_last_index': return pick(all.filter(k => V.isTrue(keys[k])).slice(-1));
    case 'min': case 'max': {
      if (!els.length) return [];
      const best = all.reduce((b, k) => ((m === 'min' ? before(keys[k], keys[b]) : before(keys[b], keys[k])) ? k : b));
      return [els[best]];
    }
    case 'unique': case 'unique_index': {
      const seen = new Set();
      return pick(all.filter(k => !seen.has(ident(keys[k])) && seen.add(ident(keys[k]))));
    }
    case 'reverse': return els.slice().reverse();
    case 'sort': case 'rsort': {
      const o = all.slice().sort((p, q) => (before(keys[p], keys[q]) ? -1 : before(keys[q], keys[p]) ? 1 : p - q));
      return (m === 'rsort' ? o.reverse() : o).map(k => els[k]);
    }
    case 'shuffle': {
      const r = els.slice();
      for (let k = r.length - 1; k > 0; k--) { const j = ((ctx.sim?.random() ?? 0) >>> 0) % (k + 1); [r[k], r[j]] = [r[j], r[k]]; }
      return r;
    }
    default: {   // sum, product, and, or, xor: at the type of the value
      const rt = n.t, f = { sum: V.add, product: V.mul, and: V.and, or: V.or, xor: V.xor }[m];
      if (rt.w === undefined || !rt.w || keys.some(k => k.v === undefined)) throw new SimError(`${m}() of elements that are not numbers`);
      const unit = V.fromInt(m === 'product' ? 1 : m === 'and' ? -1 : 0, rt.w, rt.s);
      return keys.reduce((acc, k) => f(acc, V.resize(k, rt.w, rt.s), rt.w, rt.s), unit);
    }
  }
}

