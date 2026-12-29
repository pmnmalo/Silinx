// Silinx HLS (#10292): the period a path needs once placed and routed, estimated from its operations' graph as the tools make
// them: gates and multiplexers packed in LUTs, comparisons and wide gates in trees of them, additions on carry chains, shifts
// in levels of multiplexers, products in the multiplier blocks; each level's wires in its delay, the bits known not counted
// (core/c-area.js). It schedules nothing (core/c-timing.js's delays do, on the Artix-7 those of Vitis HLS's order): it says
// which pipelined loops will not reach the clock, those to schedule again (#10953, #11011). Fitted on operations, short chains and loops routed by the open flow
// (test/c-routed.test.js has their periods). Isomorphic ES module: no DOM and no Node APIs.
import { liveBits, ones, span } from './c-area.js';
import { over } from './c-timing.js';

/** The families measured, their delays in ns: a level (a LUT and the wires to it); a carry chain's start and each 4 bits of
 *  it; a product, and each of its blocks one after another; the registers at a path's two ends. And a LUT's inputs, a
 *  block's wider side, and the bits of a shift's amount a level takes, but the last. The Artix-7 of speed grade -1, by
 *  nextpnr's estimate; the Spartan-3E -4, by the delays of Silinx's own timing analysis. `over`: how much over the clock a
 *  period is said to miss it, by the loops that meet theirs (on the Artix-7 one of 6.9 ns, estimated 8.6: a shift's amount, its low bits 0 before a
 *  register, not known after it). */
const ROUTED = {
  __proto__: null,
  artix7: { level: 1, fan: 0.5, carry: 0.5, carry4: 0.23, mul: 3.8, block: 2.6, registers: 0.5, inputs: 6, wide: 25, shift: 1, over: 1.1 },
  spartan3e: { level: 1.5, fan: 3, carry: 1.2, carry4: 0.24, mul: 3.1, block: 4.3, registers: 0.8, inputs: 4, wide: 25, shift: 2, over: 1 },
};
export const isRouted = (family) => family in ROUTED;
/** Whether a period estimated is said to miss the clock (ns). */
export const missesClock = (ns, clock, family) => over(ns, clock * ROUTED[family].over);

const BITWISE = new Set(['and', 'or', 'xor']);
const COMPARE = new Set(['lt', 'le', 'gt', 'ge']);
const WORD = 16;   // (the bits from which a select's wires are long)
const FLAT = 64;   // (the terms of a chain of one gate looked at, at most)

/** The period, in ns, of the longest path to the roots given, once routed. */
export function routedPeriod(graph, roots, family) {
  const T = ROUTED[family], node = (id) => graph.nodes[id];
  const nodes = graph.needed(roots), bits = liveBits(graph, nodes, roots);
  const live = (id) => bits.get(id)?.live ?? 0n, known = (id) => bits.get(id)?.known ?? 0n;
  const at = new Map();    // (a node's value ready, on a wire of its own)
  const low = new Map();   // (its lowest bit, where it is ready before: a chain of additions waits for its carries once)
  const cone = new Map();  // (what a LUT that makes a bit of it reads: node -> bits; none: not made by a LUT alone)
  const ready = (id) => at.get(id) ?? 0, first = (id) => low.get(id) ?? ready(id);
  const latest = (ids, when = ready) => { let t = 0; for (const id of ids) t = Math.max(t, when(id)); return t; };
  const own = (id) => (live(id) ? new Map([[id, 1]]) : new Map());
  const merge = (cs) => { const m = new Map(); for (const c of cs) for (const [k, b] of c) m.set(k, Math.max(b, m.get(k) ?? 0)); return m; };
  const size = (c) => { let k = 0; for (const b of c.values()) k += b; return k; };
  const set = (n, hi, lo = hi) => { at.set(n.id, hi); if (lo < hi) low.set(n.id, lo); };
  // (a tree of LUTs over inputs ready at different times: the first ready first)
  const tree = (inputs) => {
    const q = inputs.slice().sort((a, b) => a - b);
    while (q.length > 1) {
      const t = q.splice(0, Math.min(T.inputs, q.length)).pop() + T.level;
      let i = q.length;
      while (i > 0 && q[i - 1] > t) i--;
      q.splice(i, 0, t);
    }
    return q[0] ?? 0;
  };
  // (a bit that logic makes and that drives a whole word: longer wires)
  const driven = (n, id) => ready(id) + (ready(id) && ones(live(n.id)) >= WORD ? T.fan : 0);
  const times = (k, t) => Array(k).fill(t);
  // (each bit of a gate or a multiplexer by its own bits, a multiplexer's condition by its last)
  const lut = (n, c) => {
    cone.set(n.id, c);
    const bit = (id) => driven(n, id);
    if (c.size) set(n, latest(c.keys(), (id) => (node(id).w > 1 ? ready(id) : bit(id))) + T.level, latest(c.keys(), (id) => (node(id).w > 1 ? first(id) : bit(id))) + T.level); else set(n, 0);
  };
  const wire = (n, x) => { set(n, ready(x), first(x)); cone.set(n.id, cone.get(x) ?? own(x)); };
  // (a gate or a multiplexer: in one LUT with those before it while its inputs are enough, those that come last first)
  const packed = (n, args) => {
    const c = merge(args.map((a) => cone.get(a) ?? own(a)));
    if (size(c) <= T.inputs) return lut(n, c);
    let m = merge(args.map(own));
    for (const a of args.filter((x) => cone.get(x)).sort((x, y) => ready(y) - ready(x))) {
      const t = merge([...[...m.keys()].filter((k) => k !== a).map(own), cone.get(a)]);
      if (size(t) <= T.inputs) m = t;
    }
    return lut(n, m);
  };
  const flat = (op, id, out) => {
    const n = node(id);
    if (n.op === op && out.length < FLAT) for (const a of n.args) flat(op, a, out); else out.push(id);
    return out;
  };
  // (a chain of multiplexers made a tree: each value and its condition; a level more to put the conditions in order, but where
  // no two of them hold at once: one value compared with constants, an element of an array of registers)
  const chosen = (n) => {
    const inputs = [], of = new Set();
    let x = n, k = 0;
    for (; x.op === 'mux' && k < FLAT; k++) {
      const [c, y, z] = x.args, on = ready(y) > ready(z) ? y : z;
      inputs.push(driven(n, c), ready(on === y ? z : y));
      of.add(node(c).op === 'eq' && node(node(c).args[1]).op === 'const' ? node(c).args[0] : c);
      x = node(on);
    }
    return k < 3 ? Infinity : tree([...inputs, ready(x.id)]) + (of.size > 1 ? T.level : 0);
  };
  // (a multiplication's blocks one after another: the 17-bit limbs of its wider operand, and one more when both are wide,
  // but for a product of which no more bits than an operand's are read)
  const steps = (n) => {
    const w = n.args.map((x) => { const b = bits.get(x); return Math.min(b.width, span(((1n << BigInt(node(x).w)) - 1n) & ~(b.known & ~b.value))); });
    const wide = Math.min(...w) > T.wide - 1 && span(live(n.id)) > Math.max(...w);
    return Math.max(1, ...w.map((x) => Math.ceil(x / 17))) + (wide ? 1 : 0);
  };
  for (const n of nodes) {
    const a = (n.args || []).filter((x) => live(x)), start = latest(a);
    if (!a.length || !live(n.id)) { set(n, 0); continue; }
    const side = n.wires || BITWISE.has(n.op) && n.args.length === 2 && !(live(n.id) & ~known(n.args[0]) & ~known(n.args[1]));
    if (['ext', 'slice', 'not'].includes(n.op) || ((n.op === 'shl' || n.op === 'shr') && !live(n.args[1]))) wire(n, a[0]);
    else if (side) { set(n, start, latest(a, first)); if (a.length === 1) cone.set(n.id, cone.get(a[0]) ?? own(a[0])); }   // (their bits side by side, or a mask's)
    else if (BITWISE.has(n.op)) {
      packed(n, a);
      const terms = flat(n.op, n.id, []).filter((x) => live(x)), t = terms.length > T.inputs ? tree(terms.map(ready)) : Infinity;
      if (t < ready(n.id)) { set(n, t); low.delete(n.id); cone.delete(n.id); }
    } else if (n.op === 'mux') {
      packed(n, a);
      const t = chosen(n);
      if (t < ready(n.id)) { set(n, t); low.delete(n.id); cone.delete(n.id); }
    } else if (n.op === 'eq' || n.op === 'ne') {
      const w = a.map((x) => ones(live(x)));
      if (a.length === 1 && w[0] === 1) { wire(n, a[0]); continue; }
      // (a gate before it in the tree's first LUTs: x & y != 0)
      const inputs = a.flatMap((x, i) => times(w[i], ready(x))), within = a.flatMap((x, i) => (cone.get(x) ? [...cone.get(x)].flatMap(([id, b]) => times(w[i] * b, ready(id))) : times(w[i], ready(x))));
      if (inputs.length <= T.inputs) lut(n, new Map(a.map((x, i) => [x, w[i]]))); else set(n, Math.min(tree(inputs), tree(within)));
    } else if (n.op === 'shl' || n.op === 'shr') {
      // (an amount of more bits than the value's: whether it is over them, and a level more; a constant shifted: a decoder)
      const sel = Math.ceil(Math.log2(n.w)), amount = ones(live(n.args[1])), by = ready(n.args[1]), k = Math.min(sel, amount);
      const moved = !live(n.args[0]) ? tree(times(k, by)) : Math.max(start, driven(n, n.args[1])) + Math.max(1, T.shift > 1 ? Math.ceil(k / T.shift) : k - 1) * T.level;
      set(n, amount > sel ? Math.max(moved, tree(times(amount - sel, by))) + T.level : moved);
    } else if (n.op === 'mul') {
      const pow2 = n.args.some((x) => node(x).op === 'const' && node(x).k > 0n && (node(x).k & (node(x).k - 1n)) === 0n);
      set(n, pow2 ? start : start + T.mul + steps(n) * T.block);
    } else {
      // (add, sub, neg, a comparison: its bits in LUTs, those before them packed in, then the carries: two bits of a
      // comparison a LUT of six inputs)
      const w = Math.max(...a.map((x) => { const l = live(x); return span(l) - span(l & -l) + 1; })), c = merge(a.map((x) => cone.get(x) ?? own(x)));
      const packs = size(c) < T.inputs, from = packs ? [...c.keys()] : a, into = T.level + T.carry;
      const along = T.carry4 * (Math.ceil(w / (COMPARE.has(n.op) && T.inputs > 4 ? 8 : 4)) - 1), lo = latest(from, first) + into;
      const hi = Math.max(latest(from) + into, lo + along);
      set(n, hi, COMPARE.has(n.op) ? hi : lo);
    }
  }
  // (a product alone between registers: the blocks take them in, and no period of it so was measured)
  const alone = (id) => { let n = node(id); while (n.op === 'ext' || n.op === 'slice') n = node(n.args[0]); return n.op === 'mul' && !latest(n.args); };
  const worst = latest(roots.filter((id) => !alone(id)));
  return worst ? worst + T.registers : 0;
}

/** What a register's value ends at: of a multiplexer that keeps the register's own value (a pipeline's stall), its condition,
 *  the register's enable, and the value written. */
export function loadsOf(graph, key, id) {
  const out = [], keeps = (x) => graph.nodes[x].op === 'reg' && graph.nodes[x].port.key === `reg:${key}`;
  for (let n = graph.nodes[id]; ; n = graph.nodes[id]) {
    const at = n.op === 'mux' ? n.args.slice(1).findIndex(keeps) : -1;
    if (at < 0) return [...out, id];
    out.push(n.args[0]);
    id = n.args[2 - at];
  }
}
