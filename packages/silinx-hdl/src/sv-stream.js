// Silinx - SystemVerilog's streaming concatenations (#8665, for Accellera's UVM; IEEE 1800-2017 11.4.14): {>> {a, b}}
// and {<< s {a, b}}, s a number of bits or a type's (byte: 8). Its parts make one stream of bits, left to right: a
// vector's bits, a string's characters (8 bits each), an unpacked array's, a dynamic array's or a queue's elements from
// the first. >> keeps the stream as it is; << takes it in slices of s bits (1 if none) from its right end and puts them
// in the opposite order ({<< 8 {32'h11223344}} is 32'h44332211; a shorter last slice: {<< 4 {6'b11_0101}} 6'b0101_11).
// As a value, the stream fills its target: a vector from its left, 0s after (an error if it does not fit), a queue or
// a dynamic array as many elements as it holds (the last one's bits after the stream 0), a string its characters. As a
// target, {>> {a, b}} = e, the source's stream (<<'s reversed) is shared out from its left: each vector its bits, the
// first queue, dynamic array or string all of the whole elements the vectors after it leave (an error if too few).
// Loaded with the classes (svClasses: off the start-up); its nodes { k: 'svc', op: 'stream' | 'unstream' } evaluated
// by evalStream (evalSvc's).
import { ElabError, bindLvalue, constOf, elabType, vecT } from './elaborate.js';
import { bindExpr } from './elab-expr.js';
import { SimError, doAssign, evalE } from './interp.js';
import * as V from './values.js';

// the slice sizes of the built-in types a slice names ({<< byte {…}})
const SIZES = Object.freeze({ __proto__: null, byte: 8, shortint: 16, int: 32, longint: 64, integer: 32, bit: 1, logic: 1, reg: 1 });   // (no prototype, #9068)
const WHAT = '{<< …}';

// the kind of t a stream holds: 'vec' (a vector, its w bits), 'str', 'array' (fixed: len elements), 'queue', or null
function shape(t) {
  if (t.kind === 'str' || t.kind === 'queue') return t.kind === 'queue' && !shape(t.elem) ? null : t.kind;
  if (t.kind === 'array') return t.len !== undefined && shape(t.elem) ? 'array' : null;
  if (['real', 'assoc', 'class', 'vif', 'clocking', 'event'].includes(t.kind) || t.event || !(t.w > 0)) return null;
  return 'vec';
}
const typeText = t => ({ str: 'a string', queue: t.dyn ? 'a dynamic array' : 'a queue', real: 'a real', assoc: 'an associative array', class: 'a class handle' }[t.kind] ?? `a ${t.kind}`);

// the number of bits of a value of type t, or null for one of a size set as it runs (a queue's, a string's)
function fixedBits(t) {
  const s = shape(t);
  if (s === 'vec') return t.w;
  if (s === 'array') { const e = fixedBits(t.elem); return e === null ? null : e * t.len; }
  return null;
}

// a queue of bits: a stream's own value where nothing else is expected (a stream inside another, a stream's source)
const BITS = { kind: 'queue', dyn: false, elem: vecT(1), lo: 0, w: 0 };
const bindPart = (E, p, loc) => bindExpr(E, p, p.op === 'stream' ? BITS : null, loc);

// a part bound and checked: one a stream holds
function streamPart(E, p, loc, lvalue) {
  const n = lvalue ? bindLvalue(E, p, loc) : bindPart(E, p, loc);
  if (!shape(n.t)) throw new ElabError(`a streaming concatenation ${WHAT} holds vectors, strings and arrays of them, not ${typeText(n.t)}`, loc);
  return n;
}

// the slice size of e: its number (a positive constant), its type's width, 1 if none
function sliceOf(E, e, loc) {
  if (e.sliceType) {
    const w = SIZES[e.sliceType] ?? (() => { try { return elabType(E, { kind: 'named', name: e.sliceType }).w; } catch { return 0; } })();
    if (!(w > 0)) throw new ElabError(`'${e.sliceType}' is not a slice size of a streaming concatenation: a number or a type of fixed width`, loc);
    return w;
  }
  if (!e.slice) return 1;
  const n = V.toNum(constOf(E, bindExpr(E, e.slice, null, loc), loc));
  if (!(n > 0)) throw new ElabError(`a streaming concatenation's slice size is a positive constant, not ${n}`, loc);
  return n;
}

/** {>> {…}} / {<< s {…}} as a value of the type expected (a vector, a queue or dynamic array, a string), or of its
 *  own width where none is. */
export function bindStream(E, e, expect, loc) {
  const parts = e.parts.map(p => streamPart(E, p, loc, false));
  const bits = parts.reduce((a, p) => (a === null || fixedBits(p.t) === null ? null : a + fixedBits(p.t)), 0);
  let t = expect && shape(expect) !== 'array' && shape(expect) ? expect : null;
  if (!t) {
    if (bits === null) throw new ElabError(`a streaming concatenation ${WHAT} of a size set as it runs is assigned to a vector, a queue, a dynamic array or a string`, loc);
    t = vecT(Math.max(bits, 1));
  }
  if (shape(t) === 'vec' && bits !== null && bits > t.w) throw new ElabError(`a streaming concatenation's ${bits} bits do not fit its ${t.w}-bit target`, loc);
  return { k: 'svc', op: 'stream', dir: e.dir, slice: sliceOf(E, e, loc), parts, t };
}

/** {>> {a, b}} = e: the statement, e's stream shared out among a and b. */
export function bindUnstream(E, s, loc) {
  if (s.nonblocking) throw new ElabError(`a streaming concatenation ${WHAT} is assigned with =, not <=`, loc);
  const e = s.target, targets = e.parts.map(p => streamPart(E, p, loc, true));
  const src = bindPart(E, s.value, loc);
  if (!shape(src.t)) throw new ElabError(`a streaming concatenation ${WHAT} is assigned vectors, strings and arrays of them, not ${typeText(src.t)}`, loc);
  const need = targets.reduce((a, L) => a + (fixedBits(L.t) ?? 0), 0);
  if (fixedBits(src.t) !== null && fixedBits(src.t) < need) throw new ElabError(`a streaming concatenation's source has ${fixedBits(src.t)} bits: its targets take ${need}`, loc);
  const node = { k: 'svc', op: 'unstream', dir: e.dir, slice: sliceOf(E, e, loc), src, targets, t: vecT(1) };
  return { k: 'if', c: node, then: { k: 'null', loc }, else: null, loc };
}

// the stream of value v of type t (a vector of its bits; w 0 if none)
function pack(v, t) {
  switch (shape(t)) {
    case 'str': return V.concat([...v.str].map(c => V.mk(8, BigInt(c.charCodeAt(0) & 255))));
    case 'queue': case 'array': return V.concat(v.map(e => pack(e, t.elem)));
    default: return V.resize(v, t.w, false);
  }
}

// stream S in slices of s bits from its right end, in the opposite order
function reverse(S, s) {
  const out = [];
  for (let lo = 0; lo < S.w; lo += s) out.push(V.getBits(S, lo, Math.min(s, S.w - lo)));
  return V.concat(out);
}

// n elements of type et from the left of S (bits past its end 0), and the bits they take
function elements(S, at, n, et) {
  const ew = fixedBits(et), out = [];
  for (let k = 0; k < n; k++) out.push(take(S, at + k * ew, ew, et));
  return out;
}
// a value of type t of the w bits of S at `at` from its left
function take(S, at, w, t) {
  if (shape(t) === 'array') return elements(S, at, t.len, t.elem);
  const pad = Math.max(0, at + w - S.w), bits = V.concat([V.getBits(S, Math.max(0, S.w - at - w), w - pad), V.zero(pad)]);
  const v = V.mk(w, bits.v, bits.x, !!t.s);
  return t.two ? V.twoState(v) : v;
}
// a string of the bytes of S at `at`, n of them (its NULs dropped)
const chars = (S, at, n) => ({ str: Array.from({ length: n }, (_, k) => String.fromCharCode(V.toNum(take(S, at + 8 * k, 8, { w: 8 })))).join('').replace(/\0/g, '') });

/** A stream node's value (op 'stream'), or its parts written (op 'unstream'). */
export function evalStream(n, ctx) {
  if (n.op === 'stream') {
    let S = V.concat(n.parts.map(p => pack(evalE(p, ctx), p.t)));
    if (n.dir === '<<') S = reverse(S, n.slice);
    const t = n.t;
    if (t.kind === 'str') return chars(S, 0, Math.ceil(S.w / 8));
    if (t.kind === 'queue') {
      const v = elements(S, 0, Math.ceil(S.w / fixedBits(t.elem)), t.elem);
      return t.max !== undefined ? v.slice(0, t.max + 1) : v;
    }
    if (S.w > t.w) throw new SimError(`a streaming concatenation's ${S.w} bits do not fit its ${t.w}-bit target`);
    return take(S, 0, t.w, t);
  }
  let S = pack(evalE(n.src, ctx), n.src.t);
  if (n.dir === '<<') S = reverse(S, n.slice);
  const fixed = n.targets.map(L => fixedBits(L.t));
  const need = fixed.reduce((a, b) => a + (b ?? 0), 0);
  if (S.w < need) throw new SimError(`a streaming concatenation's source has ${S.w} bits: its targets take ${need}`);
  let at = 0, greedy = true;
  n.targets.forEach((L, k) => {
    let val;
    if (fixed[k] !== null) { val = take(S, at, fixed[k], L.t); at += fixed[k]; }
    else {
      // (the first of a size set as it runs: the whole elements the bits left hold, the fixed ones after it theirs)
      const ew = L.t.kind === 'str' ? 8 : fixedBits(L.t.elem), rest = fixed.slice(k + 1).reduce((a, b) => a + (b ?? 0), 0);
      const count = greedy ? Math.floor((S.w - at - rest) / ew) : 0;
      greedy = false;
      val = L.t.kind === 'str' ? chars(S, at, count) : elements(S, at, count, L.t.elem);
      at += count * ew;
    }
    doAssign({ target: L, value: { k: 'c', val, t: L.t }, nb: false }, ctx);
  });
  return V.ONE;
}
