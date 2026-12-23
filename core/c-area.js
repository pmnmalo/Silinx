// Silinx HLS (#2249): the LUTs a machine (core/c-fsmd.js's, scheduled) takes, estimated from its operations before any
// synthesis, to choose between two ways of making a loop: of the order of the open flow's for a Spartan-3E (its 4-input
// LUTs), on the high side. Its registers are not in it: a delay line's are mostly made of RAM or shift registers.
//
//   logicOf(m, inLuts) -> LUTs     inLuts: the device has no multiplier blocks, its multiplications of LUTs
//   graphLuts(graph, nodes, inLuts) -> LUTs     graphBlocks(graph) -> the 18 x 18 blocks of a combinational module
//   withInner(own, gens) -> { luts, blocks }: a module's with those of the modules in it, each instance's
//   bankedOf(gens) -> the loops so unrolled of a module and those in it
//   notUnrolled(why), overBlocks(n, most), overLuts(n, device) -> the text of the warning that says so
//   blocksIn(units) -> the multiplier blocks of a machine's units (core/c-bind.js)
import { bindable } from './c-bind.js';
import { operandOf } from './c-mul-split.js';

const LIMB = 17;
const constant = (g, x) => g.nodes[x].op === 'const';

function nodeLuts(g, n, inLuts) {
  const a = n.args || [], w = (x) => g.nodes[x].w;
  switch (n.op) {
    case 'add': case 'sub': case 'neg': case 'mux': return n.w;
    case 'lt': case 'le': case 'gt': case 'ge': return w(a[0]);
    case 'eq': case 'ne': return Math.ceil(w(a[0]) / 2);
    case 'and': case 'or': case 'xor': return a.some((x) => constant(g, x)) ? 0 : n.w;
    case 'shl': case 'shr': return constant(g, a[1]) ? 0 : n.w * Math.ceil(Math.log2(n.w + 1) / 2);
    // (one not in a multiplier block: BIND_OP fabric's, or of few bits)
    case 'mul': return a.some((x) => constant(g, x)) || (!inLuts && bindable(g, n)) ? 0 : operandOf(g, a[0], n.s)[1] * operandOf(g, a[1], n.s)[1];
    default: return 0;
  }
}

export const graphLuts = (g, nodes, inLuts = false) => nodes.reduce((a, n) => a + nodeLuts(g, n, inLuts), 0);

export const graphBlocks = (g) => g.nodes.reduce((a, n) => a + (n.op === 'mul' && bindable(g, n)
  ? n.args.reduce((k, x) => k * Math.max(1, Math.ceil((operandOf(g, x, n.s)[1] - 1) / LIMB)), 1) : 0), 0);

export const blocksIn = (units) => (units || []).reduce((a, u) => a + u.blocks, 0);

export function logicOf(m, inLuts = false) {
  const g = m.graph;
  const roots = m.states.flatMap((st) => [st.next, st.stall, ...st.updates.values(),
    ...[...st.access.values()].flatMap((a) => [a.addr, a.ce, a.we, a.d]),
    ...[...(st.fifo?.values() || [])].flatMap((a) => [a.d, a.g, a.ok]), ...(st.call ? st.call.drive.values() : [])]);
  return graphLuts(g, g.needed([...new Set(roots.filter((x) => x !== null && x !== undefined))]), inLuts);
}

export const withInner = (own, gens) => gens.reduce((a, x) => ({ luts: a.luts + (x.logic?.luts ?? 0), blocks: a.blocks + (x.logic?.blocks ?? 0) }), own);

/** The warning of a loop made without its inner loops unrolled, and why. */
export const notUnrolled = (why) => `this loop's inner loops are not unrolled over its arrays' memories: ${why}`;
export const overBlocks = (n, most) => `${n} multiplier blocks, ${most} at most`;
export const overLuts = (n, device) => `about ${n} LUTs, over half the device's ${device}`;

/** The loops with their inner loops unrolled over memories, of a module and those in it, each once; or null. */
export function bankedOf(gens) {
  const at = new Map(gens.flatMap((x) => x.banked || []).map((loc) => [`${loc.line}:${loc.col}`, loc]));
  return at.size ? [...at.values()] : null;
}
