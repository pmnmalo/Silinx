// Silinx - the values a design compares its registers with (#11230, core/chip-reset.js): a comparison that is true for one value
// of a wide register is not met by a few random power-ups, so some are aimed at it. Read from the elaborated design: a
// comparison's or a case's constant, on a register, a part of it, or a wire that is only its copy. Isomorphic (no DOM, no Node APIs).
//
//   aimsOf(design, state) = [[{ v, mask }]] for each register of `state` ({ sig, t } or { p, i, t }, core/chip-reset.js), the
//     values compared with it (mask: the bits compared), in the design's order
//   aimed(r, x, aim) = the register r's value x with the aim's bits; back(r, x, y) = the value it started from to end at x, when
//     it ended at y from x (a counter: as far before x as y is after it), or null: no value of its type
import { eachStmt, exprsOf } from './lint.js';

const EQUAL = new Set(['==', '!=', '===', '!==', '==?', '!=?']), ORDER = new Set(['<', '<=', '>', '>=']);
const MOST = 64;            // the values of one register at most (a case of a byte has 256)
const ones = w => (1n << BigInt(w)) - 1n;

/** What an expression is, when it is a register's bits alone: { sig } or { i } (a variable), its lowest bit and its width; else null. */
function bitsOf(n) {
  if (n?.k === 'sig' && n.sig?.t?.w > 0) return { sig: n.sig, lo: 0, w: n.sig.t.w };
  if (n?.k === 'loc' && n.up == null) return { i: n.i, lo: 0, w: null };
  if (n?.k === 'conv') return bitsOf(n.a);
  if (n?.k === 'slice' && Number.isInteger(n.lo)) { const b = bitsOf(n.base); return b && { ...b, lo: b.lo + n.lo, w: n.t?.w ?? null }; }
  return null;
}
/** A constant's number (its unknown bits at 0: a casez's), or null. */
const numberOf = n => (n?.k === 'conv' ? numberOf(n.a) : n?.k === 'c' && typeof n.val?.v === 'bigint' ? (n.val.s ? BigInt.asIntN(n.val.w, n.val.v & ~n.val.x) : n.val.v & ~n.val.x) : null);

/** The comparisons in an expression: f(what is compared, the constant's number, whether it is of order). */
function comparisons(n, f) {
  if (!n || typeof n !== 'object') return;
  if (Array.isArray(n)) { for (const x of n) comparisons(x, f); return; }
  if (n.k === 'bin' && (EQUAL.has(n.o) || ORDER.has(n.o))) for (const [a, b] of [[n.a, n.b], [n.b, n.a]]) { const c = numberOf(b); if (c != null) f(a, c, ORDER.has(n.o)); }
  for (const [k, x] of Object.entries(n)) if (x && typeof x === 'object' && !['sig', 't', 'fn', 'val', 'loc', 'src'].includes(k)) comparisons(x, f);
}

/** The least and the most a register of type t holds, as the power-ups draw them. */
function rangeOf(t, w) {
  if (t?.kind === 'int') return [BigInt(t.rlo ?? -(2 ** 31)), BigInt(t.rhi ?? 2 ** 31 - 1)];
  return [0n, t?.kind === 'enum' && t.names?.length ? BigInt(t.names.length - 1) : ones(w)];
}
const asNumber = (r, v) => (r.t?.kind === 'int' ? BigInt.asIntN(r.t.w, v) : v);
const holds = (r, v) => { const [lo, hi] = rangeOf(r.t, r.t.w), x = asNumber(r, v); return x >= lo && x <= hi; };

export function aimsOf(design, state) {
  const places = new Map(), locals = new Map(), copies = new Map(), out = state.map(() => []);
  state.forEach((s, i) => { if (s.sig) places.set(s.sig, i); else locals.set(s.p, (locals.get(s.p) ?? new Map()).set(s.i, i)); });
  for (const p of design.procs) {   // (a wire that is a register's copy: a port's connection, an assignment of it alone)
    let s = p.body;
    while (s?.k === 'blk' && s.stmts.length === 1) s = s.stmts[0];
    const from = s?.k === 'asg' && s.target?.k === 'sig' && !places.has(s.target.sig) ? bitsOf(s.value) : null;
    if (from?.sig) copies.set(s.target.sig, copies.has(s.target.sig) ? null : from);
  }
  const add = (p, n, c, order) => {
    let b = bitsOf(n);
    for (let k = 0; b?.sig && !places.has(b.sig) && k < 32; k++) { const from = copies.get(b.sig); b = from && { ...from, lo: from.lo + b.lo, w: b.w }; }
    const at = b && (b.sig ? places.get(b.sig) : locals.get(p)?.get(b.i)), r = state[at];
    if (!r || !(r.t?.w > 0) || r.t.kind === 'array') return;
    const w = Math.min(b.w ?? r.t.w - b.lo, r.t.w - b.lo);
    if (w < 1) return;
    for (const v of order ? [c, c - 1n, c + 1n] : [c]) {
      if (v < -(1n << BigInt(w - 1)) || v > ones(w)) continue;
      const aim = { v: (v & ones(w)) << BigInt(b.lo), mask: ones(w) << BigInt(b.lo) }, list = out[at];
      if (list.length < MOST && (w < r.t.w || holds(r, aim.v)) && !list.some(x => x.v === aim.v && x.mask === aim.mask)) list.push(aim);
    }
  };
  for (const p of design.procs) eachStmt(p.body, s => {
    comparisons(exprsOf(s), (n, c, order) => add(p, n, c, order));
    if (s.k === 'case') for (const c of s.items.flatMap(it => it.choices)) for (const x of c.range ? [c.range.lo, c.range.hi] : [c]) { const v = numberOf(x); if (v != null) add(p, s.sel, v, false); }
  });
  return out;
}

export function aimed(r, x, aim) {
  const v = (x & ~aim.mask) | aim.v;
  return holds(r, v) ? v : x;
}

export function back(r, x, y) {
  const [lo, hi] = rangeOf(r.t, r.t.w), n = hi - lo + 1n, d = (2n * asNumber(r, x) - asNumber(r, y) - lo) % n;
  return (lo + (d < 0n ? d + n : d)) & ones(r.t.w);
}
