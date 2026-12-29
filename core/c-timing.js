// Silinx HLS (#1924): the delay of a combinational function's longest path, estimated from its dataflow graph
// (core/c-graph.js), and whether it fits the target clock: a function that does not is scheduled over cycles, as Vitis HLS does,
// a sequential module with ap_clk and ap_rst (core/c-fsmd.js). The clock is the project's: syn.clock of
// hls_config.cfg, else Vitis HLS's 10 ns. Vitis HLS keeps 27 % of the period for its clock uncertainty; the estimate
// is checked against the rest. The delays, in ns, are of the order of Vitis HLS's own for an Artix-7 (its default
// part): enough to tell a function of a few additions (it fits) from a chain of them, a wide multiplication, a table
// read or a floating-point operation (it does not).
// Isomorphic ES module: no DOM and no Node APIs.

import { operandOf } from './c-mul-split.js';

export const DEFAULT_CLOCK = 10;
export const UNCERTAINTY = 0.27;

/** Whether a path is over the time it has, both in ns: one exactly as long fits it, whatever its sum's rounding
 *  (14.600000000000001 for 14.6, #10188). */
export const over = (ns, budget) => ns > budget + 1e-9;

// (an operation's delay by its kind and its result's width)
const delays = ({ carry, eq, mul, lut, shift, block = Infinity }) => ({
  block,   // (the bits of a multiplier block's wider side, where a path through more of them was measured longer)
  add: carry, sub: carry, neg: carry, lt: carry, le: carry, gt: carry, ge: carry,
  eq, ne: eq,   // (n: the operands' width)
  mul,
  mux: () => lut.mux, and: () => lut.gate, or: () => lut.gate, xor: () => lut.gate, not: () => 0,
  shl: (w, n, k) => (k ? 0 : shift(w)), shr: (w, n, k) => (k ? 0 : shift(w)),
});
// The delays of a family (#2080). artix7: of the order of Vitis HLS's own, to compare with it. spartan3e: the boards',
// fitted on small designs through the open flow, speed grade -4 (test/c-timing.test.js has the periods measured): an
// operation between two registers takes its delay here and about 1.2 ns of the registers'. A chain of additions costs
// less than the sum of its additions (their carries overlap): the estimate of a chain is high, never low.
export const FAMILIES = {
  artix7: delays({
    carry: (w) => 0.8 + 0.04 * w,   // add, sub, a comparison: a carry chain
    eq: (w, n) => 0.6 + 0.02 * n,
    mul: (w) => 3.4 * Math.ceil(w / 36),   // one DSP slice up to 18 x 18, a cascade beyond
    block: 25,   // (a DSP48E1's 25 x 18: 24 x 24 bits routed in 8.6 ns, 33 x 33 in 12.0, unsigned, by nextpnr's estimate)
    lut: { mux: 0.5, gate: 0.3 },
    shift: (w) => 0.5 * Math.ceil(Math.log2(w + 1)),
  }),
  spartan3e: delays({
    carry: (w) => 3.1 + 0.03 * w,
    eq: (w, n) => 1.4 + 0.03 * n,
    mul: (w) => 7 * Math.ceil(w / 36),   // one MULT18X18 up to 18 x 18, more beyond
    lut: { mux: 1.4, gate: 1.4 },
    shift: (w) => 1.4 * Math.ceil(Math.log2(w + 1) / 2),   // (a LUT and its F5 mux: two bits of the amount)
  }),
};
/** The devices' families of 4-input LUTs with no delays of their own: the Artix-7's, and LUTs counted as theirs (#10238). */
const LUT4_FAMILIES = ['spartan3', 'spartan3a', 'spartan3adsp', 'virtex4', 'ice40', 'ecp5', 'gowin', 'gatemate', 'machxo2', 'machxo3', 'crosslinknx', 'certusnx', 'max10', 'cyclone4e'];
FAMILIES.lut4 = FAMILIES.artix7;

/** A family's LUTs, for the estimate of how many a module takes (core/c-area.js, #10238): their inputs, whether its
 *  synthesis narrows a value to its range (an exponent counted down in 32 bits): the 7-series' does, the Spartan-3E's not; and
 *  the words and the bits from which it gives a memory a block RAM, not LUTs, and whether an AXI master's read buffer has one
 *  whatever its size (block, core/c-room.js, #2454: measured). */
const LUTS = new Map([['artix7', { inputs: 6, ranges: true, block: { words: 256, bits: 4096 } }],
  ...['spartan3e', 'lut4'].map((f) => [f, { inputs: 4, ranges: false, block: { words: 32, bits: 1024, buffers: true } }])]);
export const lutsOf = (family = 'artix7') => LUTS.get(family);

/** The blocks one after another a multiplication's path goes through (#10197): the 17-bit limbs of its wider operand, a float's
 *  24 x 24 bits in 128 two, and one more when both are wider than a block's wider side (block; its other products added). */
function mulSteps(graph, n, block) {
  const w = n.args.map((a) => operandOf(graph, a, n.s)[1]);
  return Math.max(1, ...w.map((x) => Math.ceil((x - 1) / 17))) + (Math.min(...w) > block ? 1 : 0);
}

/** The estimated delay, in ns, of one node's operation (core/c-schedule.js's, #2080). typed: a multiplication's by its type. */
export function nodeDelay(graph, n, family = 'artix7', typed = false) {
  const d = FAMILIES[family][n.op];
  const args = n.args || [];
  if (n.wires) return 0;   // (a field put in its word, core/c-agg-mem.js: no logic, #10953)
  // (a shift by a constant is wiring; the operands' width of a comparison its own)
  const constAmount = (n.op === 'shl' || n.op === 'shr') && args.length > 1 && graph.nodes[args[1]].op === 'const';
  // (a multiplication by a power of 2: a shift by a constant, wiring)
  const pow2 = (a) => { const x = graph.nodes[a]; return x.op === 'const' && x.k > 0n && (x.k & (x.k - 1n)) === 0n; };
  if (n.op === 'mul' && args.some(pow2)) return 0;
  if (n.op === 'mul' && !typed) return d(Math.min(n.w, 36 * mulSteps(graph, n, FAMILIES[family].block)));
  return d ? d(n.w, args.length ? graph.nodes[args[0]].w : n.w, constAmount) : 0;
}

/** The delay, in ns, that each access of a pipeline's memories adds after its operations where a port has several, of which the stage
 *  chooses one (#11011): ops: { mem, write }, in order, as core/c-pipe-sched.js's pipeMachine puts them together. -> [{ addr, d, en }]. */
export function portDelays(ops, family = 'artix7') {
  const { mux, and, or } = FAMILIES[family];
  // (the last chosen first: it goes through one multiplexer, the first through all)
  const levels = (k, on) => { const its = on.indexOf(k); return its < 0 || on.length < 2 ? 0 : on.length - 1 - its + (its ? 1 : 0); };
  return ops.map((op, k) => {
    const on = ops.flatMap((o, j) => (o.mem === op.mem ? [j] : [])), writes = on.filter((j) => ops[j].write), n = levels(k, on);
    return { addr: n * mux(), d: levels(k, writes) * mux(), en: n ? and() + n * or() : 0 };
  });
}

/** The estimated delay, in ns, of the graph's longest path from an input or a constant to any node, a multiplication's by its
 *  type: a function that Vitis HLS makes sequential for one is made so (its ports), however narrow its operands (#10197). */
export function pathDelay(graph, family = 'artix7') {
  const at = new Array(graph.nodes.length).fill(0);
  let worst = 0;
  // (in an order where each node comes after its operands: a sum balanced in place reads nodes made after it, #3028)
  for (const n of graph.needed(graph.nodes.map((x) => x.id))) {
    const start = (n.args || []).reduce((m, a) => Math.max(m, at[a] ?? 0), 0);
    at[n.id] = start + nodeDelay(graph, n, family, true);
    if (at[n.id] > worst) worst = at[n.id];
  }
  return worst;
}

/** Whether a combinational function's graph fits the clock (ns): its estimate within the period less its
 *  uncertainty. */
/** The delays of a device family (a project's, spartan3e…): its own, else the Artix-7's (#2080). */
export function familyOf(deviceFamily) {
  return Object.hasOwn(FAMILIES, deviceFamily) ? deviceFamily : LUT4_FAMILIES.includes(deviceFamily) ? 'lut4' : 'artix7';
}

export function fitsClock(graph, clock = DEFAULT_CLOCK, family = 'artix7') {
  return !over(pathDelay(graph, family), clock * (1 - UNCERTAINTY));
}
