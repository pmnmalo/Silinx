// Silinx HLS (#2249): the LUTs a machine (core/c-fsmd.js's, scheduled) takes, estimated from its operations before any
// synthesis, to choose between two ways of making a loop: on the high side of the open flow's, for the device's LUTs (#10238:
// the bits that take hardware; the operations one LUT holds). Its registers are not
// in it: a delay line's are mostly made of RAM or shift registers.
//
//   logicOf(m, how) -> LUTs     how: { inLuts: the device has no multiplier blocks, its multiplications of LUTs;
//                               inputs, ranges: the family's, core/c-timing.js's lutsOf }
//   graphLuts(graph, nodes, roots, how) -> LUTs     roots: the ids read outside
//   liveBits(graph, nodes, roots, ranges) -> Map node id -> { known, value, width, live }
//       nodes: those needed, each after its operands; roots: whole; ranges: with the least and the greatest value of each, not
//       its bits alone; known: the mask of the bits with one value always, value: theirs; width: the bits from it on copy the
//       one under it; live: the mask of the bits that take hardware: read, not known, no copies
//   withInner(own, gens) -> { luts, blocks }: a module's with those of the modules in it, each instance's
//   loopsOf(gens, key) -> the loops so made of a module and those in it
//   notUnrolled(why), overLuts(n, device) -> the text of the warning that says so
//   fewer(m, most, make) -> { how, said }: the options that make m's function within `most` multiplier blocks, or nearer; none
//                        when no other way takes fewer
import { bindable } from './c-bind.js';
import { liveRegs } from './c-hdl-seq.js';
import { operandOf } from './c-mul-split.js';

// ---- the bits that take hardware (#10238) ----
// C computes in 32 and 64 bits what holds a flag, an exponent or a constant: the synthesis drops the bits that are always
// the same, the copies of a sign and the bits nothing reads, and so does this, from the operands down and back from what
// reads them.

const mask = (w) => (1n << BigInt(w)) - 1n;
/** How many bits a mask has. */
export const ones = (x) => { let n = 0; for (let s = x.toString(16), i = 0; i < s.length; i++) n += [0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4][parseInt(s[i], 16)]; return n; };
/** How many bits a mask spans, from bit 0 to its highest. */
export const span = (x) => (x ? x.toString(2).length : 0);
const trailing = (x, w) => { let n = 0; while (n < w && !((x >> BigInt(n)) & 1n)) n++; return n; };   // (the zeros under its lowest bit)
const all = (w) => ({ known: 0n, value: 0n, width: w });

/** The highest value a node's bits can have, and the width that holds it as a signed value. */
const most = (b, w) => b.value | (mask(w) & ~b.known);
const signed = (b, w) => Math.min(b.width, span(most(b, w)) + 1);
/** The bits over `top` known to be zero. */
const under = (top, w) => { const k = span(top); return k >= w ? all(w) : { known: mask(w) & ~mask(k), value: 0n, width: w }; };

/** What is known of node n's bits, of its operands' (get). */
function forward(g, n, get) {
  const w = n.w, W = mask(w), arg = (i) => get(n.args[i]), aw = (i) => g.nodes[n.args[i]].w;
  const k = (i) => (g.nodes[n.args[i]].op === 'const' ? Number(g.nodes[n.args[i]].k) : null);
  switch (n.op) {
    case 'const': return { known: W, value: n.k & W, width: Math.min(w, span(n.k < 0n ? ~n.k : n.k) + 1) };
    case 'ext': {
      const a = arg(0), A = aw(0);
      if (A >= w) return { known: a.known & W, value: a.value & W, width: Math.min(a.width, w) };
      const top = W & ~mask(A), sign = 1n << BigInt(A - 1);
      if (!g.nodes[n.args[0]].s) return { known: a.known | top, value: a.value, width: w };
      return a.known & sign ? { known: a.known | top, value: a.value & sign ? a.value | top : a.value, width: a.width } : { known: a.known, value: a.value, width: a.width };
    }
    case 'slice': { const a = arg(0), lo = BigInt(n.lo); return { known: (a.known >> lo) & W, value: (a.value >> lo) & W, width: Math.max(1, Math.min(w, a.width - n.lo)) }; }
    case 'not': { const a = arg(0); return { known: a.known, value: ~a.value & a.known, width: a.width }; }
    case 'and': case 'or': case 'xor': {
      const a = arg(0), b = arg(1), one = a.value & b.value, zero = (a.known & ~a.value) | (b.known & ~b.value), both = a.known & b.known, width = Math.max(a.width, b.width);
      if (n.op === 'and') return { known: zero | one, value: one, width };
      if (n.op === 'or') return { known: a.value | b.value | both, value: a.value | b.value, width };
      return { known: both, value: (a.value ^ b.value) & both, width };
    }
    case 'mux': { const a = chosen(g, n, 1, true, get), b = chosen(g, n, 2, false, get), known = a.known & b.known & ~(a.value ^ b.value); return { known, value: a.value & known, width: Math.max(a.width, b.width) }; }
    case 'add': case 'sub': case 'neg': {
      const a = n.op === 'neg' ? { known: W, value: 0n, width: 1 } : arg(0), b = arg(n.op === 'neg' ? 0 : 1), low = mask(trailing(~(a.known & b.known) & W, w));
      const width = Math.min(w, Math.max(signed(a, w), signed(b, w)) + 1), up = n.op === 'add' ? under(most(a, w) + most(b, w), w) : all(w);
      return { known: up.known | low, value: (n.op === 'add' ? a.value + b.value : a.value - b.value) & low & W, width };
    }
    case 'mul': return under(most(arg(0), aw(0)) * most(arg(1), aw(1)), w);
    case 'shl': {
      const a = arg(0), s = k(1);
      if (s === null) { const z = mask(trailing(most(a, w), w)); return { known: z, value: 0n, width: w }; }
      return s >= w ? { known: W, value: 0n, width: 1 } : { known: ((a.known << BigInt(s)) | mask(s)) & W, value: (a.value << BigInt(s)) & W, width: Math.min(w, a.width + s) };
    }
    case 'shr': {
      const a = arg(0), s = k(1), A = aw(0), fill = !g.nodes[n.args[0]].s || (a.known & ~a.value) >> BigInt(A - 1) & 1n;   // (zeros come in)
      if (A !== w) return all(w);
      if (s === null) return fill ? { ...under(most(a, w), w), width: w } : { known: 0n, value: 0n, width: a.width };
      const by = BigInt(Math.min(s, w)), in0 = W & ~mask(Math.max(0, w - s));
      return fill ? { known: (a.known >> by) | in0, value: a.value >> by, width: w } : { known: (a.known >> by) & ~in0, value: (a.value >> by) & ~in0, width: Math.max(1, a.width - s) };
    }
    default: return all(w);
  }
}

/** The bits of its operands that node n reads, of its own `live`: read(argument's index, mask). */
function backward(g, n, live, get, read) {
  const w = n.w, whole = (i) => mask(g.nodes[n.args[i]].w), low = mask(span(live));
  if (!live) return;
  const constant = (i) => g.nodes[n.args[i]].op === 'const';
  switch (n.op) {
    case 'ext': { const A = whole(0); read(0, (live & A) | (live > A ? 1n << BigInt(g.nodes[n.args[0]].w - 1) : 0n)); return; }
    case 'slice': read(0, live << BigInt(n.lo)); return;
    case 'not': read(0, live); return;
    case 'and': case 'or': for (const [i, j] of [[0, 1], [1, 0]]) { const b = get(n.args[j]); read(i, live & ~(n.op === 'and' ? b.known & ~b.value : b.value)); } return;
    case 'xor': read(0, live); read(1, live); return;
    case 'mux': read(0, 1n); read(1, live); read(2, live); return;
    case 'add': case 'sub': case 'mul': read(0, low & whole(0)); read(1, low & whole(1)); return;
    case 'neg': read(0, low); return;
    case 'shl': if (constant(1)) { read(0, live >> g.nodes[n.args[1]].k); return; } read(0, low); read(1, whole(1)); return;
    case 'shr': {
      if (!constant(1)) { read(0, whole(0) & ~mask(trailing(live, w))); read(1, whole(1)); return; }
      const x = live << g.nodes[n.args[1]].k; read(0, (x & whole(0)) | (x > whole(0) ? 1n << BigInt(g.nodes[n.args[0]].w - 1) : 0n)); return;
    }
    default: n.args.forEach((_, i) => read(i, whole(i)));
  }
}

/** What a condition says of the bits of the values it tests, when it is `is`: [[node id, the bits known, their value]].
 *  (x & 64) == 0, alone or with others: of a normalization's `while (!(x & top)) x <<= 1`, so x never grows past the top. */
function facts(g, id, is, get, out = []) {
  const n = g.nodes[id], a = n.args, isK = (i) => g.nodes[a[i]].op === 'const';
  if (n.op === 'not') facts(g, a[0], !is, get, out);
  else if (n.op === 'ext' || (n.op === 'slice' && n.lo === 0 && g.nodes[a[0]].w === 1)) { if (g.nodes[a[0]].w === 1) facts(g, a[0], is, get, out); }
  else if (n.op === (is ? 'and' : 'or') && n.w === 1) { facts(g, a[0], is, get, out); facts(g, a[1], is, get, out); }
  else if ((n.op === 'eq' || n.op === 'ne') && isK(1)) {
    const x = g.nodes[a[0]], k = g.nodes[a[1]].k, same = is === (n.op === 'eq');
    if (x.w === 1) facts(g, a[0], same === (k !== 0n), get, out);
    else if (k === 0n && x.op === 'and' && g.nodes[x.args[1]].op === 'const') {
      const m = g.nodes[x.args[1]].k & mask(x.w);
      if (same) out.push([x.args[0], m, 0n]);
      else if (m && !(m & (m - 1n))) out.push([x.args[0], m, m]);
    }
  }
  return out;
}

/** What is known of a multiplexer's argument i, chosen when its select is `is`: with what the select says. */
function chosen(g, n, i, is, get) {
  const x = g.nodes[n.args[i]], said = facts(g, n.args[0], is, get);
  if (!said.length || x.op === 'const') return get(x.id);
  const more = (id) => said.reduce((b, [y, k, v]) => (y === id ? { ...b, known: b.known | k, value: b.value | (v & ~b.known) } : b), get(id));
  return said.some(([y]) => y === x.id) ? more(x.id) : x.args.length ? { ...forward(g, x, more), width: get(x.id).width } : get(x.id);
}

/** The least and the greatest value of node n, [lo, hi]: of its operands' (of), else of what its bits can hold. */
function rangeOf(g, n, b, of) {
  const w = n.w, half = 1n << BigInt(w - 1), top = n.s ? half - 1n : mask(w), low = n.s ? -half : 0n;
  const free = n.s && !((b.known & ~b.value) & half), bits = [free ? -(1n << BigInt(Math.max(0, b.width - 1))) : 0n, free ? (1n << BigInt(Math.max(0, b.width - 1))) - 1n : most(b, w)];
  if (n.op === 'const') return [n.k, n.k];
  const r = (i) => of(n.args[i]);
  let v = null;
  if (n.op === 'ext') v = r(0);
  else if (n.op === 'mux') { const [x, y] = [r(1), r(2)]; v = [x[0] < y[0] ? x[0] : y[0], x[1] > y[1] ? x[1] : y[1]]; }
  else if (n.op === 'add') { const [x, y] = [r(0), r(1)]; v = [x[0] + y[0], x[1] + y[1]]; }
  else if (n.op === 'sub') { const [x, y] = [r(0), r(1)]; v = [x[0] - y[1], x[1] - y[0]]; }
  else if (n.op === 'neg') { const x = r(0); v = [-x[1], -x[0]]; }
  // (one that can leave the node's own range wraps: the bits' alone)
  if (!v || v[0] < low || v[1] > top) return bits;
  return [v[0] > bits[0] ? v[0] : bits[0], v[1] < bits[1] ? v[1] : bits[1]];
}

/** What a range adds to what is known of a node's bits: the zeros over a value never negative, the copies of a sign. */
function ranged(b, [lo, hi], w) {
  if (lo >= 0n) { const z = under(hi, w); return { known: b.known | z.known, value: b.value, width: b.width }; }
  const m = -lo - 1n > hi ? -lo - 1n : hi;
  return { ...b, width: Math.min(b.width, span(m) + 1) };
}

export function liveBits(g, nodes, roots, ranges = true) {
  const at = new Map(), spans = new Map(), get = (id) => at.get(id) ?? all(g.nodes[id].w);
  const of = (id) => spans.get(id) ?? rangeOf(g, { ...g.nodes[id], op: 'in' }, all(g.nodes[id].w), null);
  for (const n of nodes) {
    const b = forward(g, n, get), r = ranges && n.op !== 'const' ? rangeOf(g, n, b, of) : [n.k ?? 0n, n.k ?? 0n];
    spans.set(n.id, r);
    at.set(n.id, { ...(ranges && n.op !== 'const' ? ranged(b, r, n.w) : b), live: 0n });
  }
  for (const id of roots) if (at.has(id)) at.get(id).live = mask(g.nodes[id].w);
  for (let i = nodes.length - 1; i >= 0; i--) {
    const n = nodes[i], b = at.get(n.id);
    // (the copies of a bit are that bit's)
    if (b.live >> BigInt(b.width)) b.live |= 1n << BigInt(b.width - 1);
    b.live &= mask(b.width) & ~b.known;
    backward(g, n, b.live, get, (k, m) => { const a = at.get(n.args[k]); if (a) a.live |= m; });
  }
  return at;
}

// ---- the graph covered with LUTs (#10238) ----
// A multiplexer that chooses between two others, or a gate on its select, goes in one LUT with them when their inputs fit;
// the synthesis maps bit by bit, this a word at a time (its bits all alike), by the cuts of each node and the area they come to.
// The operations that take LUTs whole (OWN) are always there: how many LUTs is nodeLuts'.

const OWN = new Set(['add', 'sub', 'neg', 'lt', 'le', 'gt', 'ge', 'eq', 'ne', 'shl', 'shr', 'mul']);
const CUTS = 6;   // (kept of each node: more change the count by under 1 %)
const SPREAD = 1 << 14, HALF = SPREAD / 2;
// (a cut's leaf: a node's bit at a distance from the one computed, or, of a select, one bit for them all)
const beside = (id, off) => id * SPREAD + off + HALF, alone = (id, bit) => -(id * SPREAD + bit + 1);
const nodeOf = (leaf) => Math.floor((leaf < 0 ? -leaf - 1 : leaf) / SPREAD);
const moved = (leaf, by) => (leaf < 0 ? leaf : leaf + by);
const fixed = (leaf, bit) => (leaf < 0 ? leaf : alone(nodeOf(leaf), leaf - nodeOf(leaf) * SPREAD - HALF + bit));
const lowest = (m) => { let k = 0; while (!((m >> BigInt(k)) & 1n)) k++; return k; };

function union(a, b, most) {
  const out = [...a];
  for (const x of b) if (!out.includes(x)) { if (out.length === most) return null; out.push(x); }
  return out;
}

/** Node n as a wire: { arg, off } its bit k is bit k + off of its argument's (inverted or not); null: it is logic. */
function wire(g, n, bits) {
  const known = (i) => bits.get(n.args[i])?.known ?? 0n, w = (i) => g.nodes[n.args[i]].w, whole = (i) => known(i) === (1n << BigInt(w(i))) - 1n, k = (i) => Number(g.nodes[n.args[i]].k);
  const live = bits.get(n.id).live;
  switch (n.op) {
    case 'ext': case 'not': return { arg: 0, off: 0 };
    case 'slice': return { arg: 0, off: n.lo };
    case 'shl': return g.nodes[n.args[1]].op === 'const' ? { arg: 0, off: -k(1) } : null;
    case 'shr': return g.nodes[n.args[1]].op === 'const' ? { arg: 0, off: k(1) } : null;
    case 'and': case 'or': case 'xor': return !(live & ~known(1)) ? { arg: 0, off: 0 } : !(live & ~known(0)) ? { arg: 1, off: 0 } : null;
    // (one bit compared with a constant)
    case 'eq': case 'ne': for (const [i, j] of [[0, 1], [1, 0]]) { const free = ((1n << BigInt(w(i))) - 1n) & ~known(i); if (whole(j) && free && !(free & (free - 1n))) return { arg: i, off: lowest(free) }; } return null;
    default: return null;
  }
}

/** Whether a gate only puts its operands' bits side by side: each of its bits a constant in one of them. */
const joins = (n, bits) => ['and', 'or', 'xor'].includes(n.op) && !(bits.get(n.id).live & ~(bits.get(n.args[0])?.known ?? 0n) & ~(bits.get(n.args[1])?.known ?? 0n));

/** A comparison with a constant of so few bits that one LUT makes it: { arg, at: the bits }; null: not one. */
function small(g, n, bits, inputs) {
  if (!['eq', 'ne', 'lt', 'le', 'gt', 'ge'].includes(n.op)) return null;
  const free = n.args.map((a) => ((1n << BigInt(g.nodes[a].w)) - 1n) & ~(bits.get(a)?.known ?? 0n)), i = free[1] === 0n ? 0 : 1;
  if (free[1 - i] || !free[i]) return null;
  const width = bits.get(n.args[i])?.width ?? g.nodes[n.args[i]].w, own = free[i] & ((1n << BigInt(width)) - 1n);
  if (ones(own) > inputs) return null;
  return { arg: n.args[i], at: Array.from({ length: width }, (_, k) => k).filter((k) => (own >> BigInt(k)) & 1n) };
}

/** { need: Map node id -> the mask of its bits that have LUTs of their own, packed: those whose LUTs hold others' operations too };
 *  bits: liveBits', inputs: the LUTs'. */
function covered(g, nodes, roots, bits, inputs) {
  const at = new Map(), live = (id) => bits.get(id)?.live, size = (id) => ones(live(id) ?? 0n) || 1;
  // (who reads a node, through wires and inversions: a select one bit of it, any other all)
  const source = (id) => { while (at.get(id)?.wire !== undefined) id = at.get(id).wire; return id; };
  const readers = new Map(), reads = (id, part) => readers.set(id, (readers.get(id) || 0) + part);
  const flow = (cut) => cut.reduce((s, x) => { const id = nodeOf(x), a = at.get(id)?.area ?? 0; return s + (x < 0 ? a / size(id) : a) / Math.max(1, readers.get(id) || 1); }, 0);
  // (what a node reads of argument a: its cuts, or the argument itself; nothing: a constant)
  const cutsOf = (a) => at.get(a)?.cuts ?? [live(a) ? [beside(a, 0)] : []];
  // (the readers first, each node's distinct sources; then the cuts, whose areas share a node among its readers)
  for (const n of nodes) {
    const thru = bits.get(n.id).live && n.op !== 'const' ? wire(g, n, bits) : null;
    at.set(n.id, thru ? { wire: n.args[thru.arg], off: thru.off } : {});
    if (thru || !bits.get(n.id).live) continue;
    const one = new Set(), word = new Set(), few = small(g, n, bits, inputs);
    n.args.forEach((a, k) => (few || (n.op === 'mux' && k === 0) ? one : word).add(source(a)));
    for (const x of word) reads(x, 1);
    for (const x of one) if (!word.has(x)) reads(x, 1 / size(x));
  }
  for (const n of nodes) {
    const b = bits.get(n.id), w = at.get(n.id);
    if (!b.live || n.op === 'const') { at.set(n.id, { cuts: [[]], area: 0 }); continue; }
    const self = [beside(n.id, 0)];
    if (w.wire !== undefined) { at.set(n.id, { ...w, cuts: cutsOf(w.wire).map((c) => c.map((x) => moved(x, w.off))), area: at.get(w.wire)?.area ?? 0 }); continue; }
    const few = small(g, n, bits, inputs);
    if (few) {
      const cuts = cutsOf(few.arg).map((c) => few.at.reduce((u, k) => u && union(u, c.map((x) => fixed(x, k)), inputs), [])).filter(Boolean);
      if (!cuts.length) cuts.push(few.at.map((k) => alone(few.arg, k)));
      const best = cuts.map((c) => [1 + flow(c), c]).sort((x, y) => x[0] - y[0])[0];
      at.set(n.id, { cuts: [...cuts, self], area: best[0], best: best[1] });
      continue;
    }
    // (bits of one operand beside bits of the other, `(r << 1) | b`: no LUT, each its own operand's)
    if (joins(n, bits)) { at.set(n.id, { cuts: [self], area: flow(n.args.map((x) => beside(source(x), 0))), join: true }); continue; }
    if (!['and', 'or', 'xor', 'mux'].includes(n.op)) { at.set(n.id, { cuts: [self], area: OWN.has(n.op) ? ones(b.live) + flow(n.args.map((a) => beside(source(a), 0))) : 0, own: true }); continue; }
    let cuts = [[]];
    n.args.forEach((a, i) => {
      const mine = i === 0 && n.op === 'mux' ? cutsOf(a).map((c) => c.map((x) => fixed(x, 0))) : cutsOf(a), next = [];
      for (const c of cuts) for (const d of mine) { const u = union(c, d, inputs); if (u && !next.some((x) => x.length === u.length && x.every((y) => u.includes(y)))) next.push(u); }
      cuts = next;
    });
    const priced = cuts.map((c) => [ones(b.live) + flow(c), c]).sort((x, y) => x[0] - y[0] || x[1].length - y[1].length).slice(0, CUTS - 1);
    // (its own LUTs' output last: what reads it may start from there)
    at.set(n.id, { cuts: [...priced.map((x) => x[1]), self], area: priced[0][0], best: priced[0][1] });
  }
  // (from the roots down: the bits of each node that its readers, as chosen, read)
  const need = new Map(), want = (id, m) => { const x = m & (live(id) ?? 0n); if (x) need.set(id, (need.get(id) ?? 0n) | x); };
  const shift = (m, by) => (by < 0 ? m >> BigInt(-by) : m << BigInt(by));
  for (const id of roots) want(id, live(id) ?? 0n);
  for (let i = nodes.length - 1; i >= 0; i--) {
    const n = nodes[i], m = need.get(n.id), a = at.get(n.id);
    if (!m) continue;
    if (a.wire !== undefined) { want(a.wire, shift(m, a.off)); need.delete(n.id); continue; }
    if (a.join) { n.args.forEach((x) => want(x, m & ~(bits.get(x)?.known ?? 0n))); need.delete(n.id); continue; }
    if (a.best) for (const x of a.best) { const id = nodeOf(x); want(id, x < 0 ? 1n << BigInt(-x - 1 - id * SPREAD) : shift(m, x - id * SPREAD - HALF)); }
    else if (a.own) for (const x of n.args) want(x, live(x) ?? 0n);
  }
  // (those whose LUTs hold more than their own operation)
  const packed = new Set([...need.keys()].filter((id) => (at.get(id).best?.length ?? 0) > (g.nodes[id].op === 'mux' ? 3 : 2)));
  return { need, packed };
}

// ---- the estimate ----

// The LUTs of one operation of the bits that take hardware, by the inputs of the device's LUTs, as the open
// synthesis makes them (#10238, test/c-area.test.js has the figures measured), a little on the high side.
const COST = {
  __proto__: null,
  6: { take: (w) => w + 1, less: (w) => Math.ceil(0.7 * w) + 1, lessK: (w) => Math.ceil(w / 5) + 1, equal: (w) => Math.ceil(0.66 * w), equalK: (w) => Math.ceil(w / 5), shift: (w, a) => Math.ceil(0.8 * a * w) },
  4: { take: (w) => Math.ceil(1.1 * w), less: (w) => w, lessK: (w) => Math.ceil(w / 2) + 1, equal: (w) => Math.ceil(0.7 * w), equalK: (w) => Math.ceil(w / 3), shift: (w, a) => Math.ceil(a * w) },
};

// (LUTs that hold several operations: a word at a time all their bits fit alike, the synthesis's bit by bit not quite)
const PACKED = 1.15;

function nodeLuts(g, n, bits, made, cost, inLuts) {
  const live = ones(made), a = n.args || [], of = (i) => bits.get(a[i]) ?? { known: 0n, value: 0n, width: g.nodes[a[i]].w }, whole = (i) => of(i).known === (1n << BigInt(g.nodes[a[i]].w)) - 1n;
  if (!live) return 0;
  switch (n.op) {
    case 'add': case 'neg': return live;
    case 'sub': return cost.take(live);   // (its carry in)
    case 'and': case 'or': case 'xor': return ones(made & ~of(0).known & ~of(1).known);
    case 'mux': return ones(made & ~(of(1).known & of(2).known));   // (a bit of two constants is the select)
    // (as wide as what its operands hold)
    case 'lt': case 'le': case 'gt': case 'ge': case 'eq': case 'ne': {
      const w = Math.max(...[0, 1].map((i) => Math.min(of(i).width, span(((1n << BigInt(g.nodes[a[i]].w)) - 1n) & ~of(i).known)))), one = whole(0) || whole(1), eq = n.op === 'eq' || n.op === 'ne';
      return cost[eq ? (one ? 'equalK' : 'equal') : one ? 'lessK' : 'less'](w);
    }
    case 'shl': case 'shr': return whole(1) ? 0 : cost.shift(live, Math.min(ones(((1n << BigInt(g.nodes[a[1]].w)) - 1n) & ~of(1).known), Math.ceil(Math.log2(n.w))));
    // (one not in a multiplier block: BIND_OP fabric's, or of few bits)
    case 'mul': return a.some((x) => g.nodes[x].op === 'const') || (!inLuts && bindable(g, n)) ? 0 : operandOf(g, a[0], n.s)[1] * operandOf(g, a[1], n.s)[1];
    default: return 0;
  }
}

export function graphLuts(g, nodes, roots, { inLuts = false, inputs = 6, ranges = true } = {}) {
  const bits = liveBits(g, nodes, roots, ranges), cost = COST[inputs], { need, packed } = covered(g, nodes, roots, bits, inputs);
  return nodes.reduce((a, n) => a + (need.has(n.id) ? Math.ceil(nodeLuts(g, n, bits, need.get(n.id), cost, inLuts) * (packed.has(n.id) ? PACKED : 1)) : 0), 0);
}

/** A machine's: the next state, its registers' values and what its accesses drive. */
export function logicOf(m, how) {
  const g = m.graph;
  const roots = m.states.flatMap((st) => [st.next, st.stall, ...st.updates.values(),
    ...[...st.access.values()].flatMap((a) => [a.addr, a.ce, a.we, a.d]),
    ...[...(st.fifo?.values() || [])].flatMap((a) => [a.d, a.g, a.ok]), ...(st.call ? st.call.drive.values() : [])]);
  const read = [...new Set(roots.filter((x) => x !== null && x !== undefined))];
  return graphLuts(g, g.needed(read), read, how);
}

export const withInner = (own, gens) => gens.reduce((a, x) => ({ luts: a.luts + (x.logic?.luts ?? 0), blocks: a.blocks + (x.logic?.blocks ?? 0), regs: a.regs + (x.logic?.regs ?? 0) }), { regs: 0, ...own });

/** The bits of the registers a machine keeps. */
export const regBits = (m) => liveRegs(m).reduce((a, r) => a + r.w, 0);

/** The warning of a loop made without its inner loops unrolled, and why. */
export const notUnrolled = (why) => `this loop's inner loops are not unrolled over its arrays' memories: ${why}`;
export const overBlocks = (n, most) => `about ${n} multiplier blocks, ${most} at most`;
export const overLuts = (n, device) => `about ${n} LUTs, over half the device's ${device}`;

/** The loops so made of a module and those in it (key: banked, their inner loops over memories; nested, pipelined
 *  automatically around others), each once; or null. */
export function loopsOf(gens, key) {
  const at = new Map(gens.flatMap((x) => x[key] || []).map((loc) => [`${loc.line}:${loc.col}`, loc]));
  return at.size ? [...at.values()] : null;
}

const notPaired = (why, at) => (at.apart ? `this loop's copies are made one after another: ${why}` : `this loop's accesses are not shared between its memories' two ports: ${why}`);
const notWhole = (why) => `this loop is not pipelined automatically, the loops in it are: ${why}`;
// (the loops in a nested one pipelined instead: only when that takes no more registers or LUTs, by the estimates, and
// comes within the blocks: of a loop over a stream's vectors it made twice the logic, and slower)
const worth = (key, now, m, most) => key !== 'nested' || (now.made <= most && now.logic.regs <= m.logic.regs && now.logic.luts <= m.logic.luts);
/** A design with the loops unrolled whole over a memory that take it over the device made as with no UNROLL, #2247: one after
 *  another, the one of most copies first, until over(design), why it does not fit, is null. -> { now, rolled: key -> why } */
export function lessWhole(m, over, make) {
  let now = m;
  const rolled = new Map(m.rolled);
  for (let why = over(now); why && now.whole?.length; why = over(now)) {
    const big = now.whole.reduce((a, b) => (b.copies > a.copies ? b : a));
    rolled.set(big.key, why);
    now = make(new Map(rolled));
  }
  return { now, rolled };
}
export function fewer(m, most, make) {
  const why = overBlocks(m.made, most), warn = ({ file, line, col }, message) => ({ file, line, col, message, severity: 'warning' });
  let best = { made: m.made, how: null, said: [] }, how = {}, said = [], now = m;
  // (first the loops unrolled whole over a memory, the one of most copies before, #2247)
  if (now.whole) {
    const r = lessWhole(now, (x) => (x.made > most ? why : null), (rolled) => make({ rolled }));
    if (r.now.made < best.made) { now = r.now; how = { rolled: r.rolled }; best = { made: now.made, how, said }; }
  }
  for (const [key, opt, text] of [['paired', 'pairs', notPaired], ['banked', 'banks', notUnrolled], ['nested', 'nests', notWhole]]) {
    if (best.made <= most || !now[key]) continue;
    const was = { said, how, now };
    // (a loop said once: what was made of it in the end)
    said = [...said.filter((d) => !now[key].some((at) => at.line === d.line && at.col === d.col)), ...now[key].map((at) => warn(at, text(why, at)))];
    how = { ...how, [opt]: false };
    now = make(how);
    if (now.made < best.made && worth(key, now, m, most)) best = { made: now.made, how, said };
    else if (key === 'paired') ({ said, how, now } = was);   // (its ports shared again: no fewer blocks without, #2247)
  }
  return best;
}
