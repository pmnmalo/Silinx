// Silinx HLS (#2249): the LUTs a machine (core/c-fsmd.js's, scheduled) takes, estimated from its operations before any
// synthesis, to choose between two ways of making a loop: of the order of the open flow's for a Spartan-3E (its 4-input
// LUTs), on the high side. Its registers are not in it: a delay line's are mostly made of RAM or shift registers.
//
//   logicOf(m, inLuts) -> LUTs     inLuts: the device has no multiplier blocks, its multiplications of LUTs
//   graphLuts(graph, nodes, inLuts) -> LUTs
//   withInner(own, gens) -> { luts, blocks }: a module's with those of the modules in it, each instance's
//   loopsOf(gens, key) -> the loops so made of a module and those in it
//   notUnrolled(why), overLuts(n, device) -> the text of the warning that says so
//   fewer(m, most, make) -> { how, said }: the options that make m's function within `most` multiplier blocks, or nearer; none
//                        when no other way takes fewer
import { bindable } from './c-bind.js';
import { liveRegs } from './c-hdl-seq.js';
import { operandOf } from './c-mul-split.js';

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

export function logicOf(m, inLuts = false) {
  const g = m.graph;
  const roots = m.states.flatMap((st) => [st.next, st.stall, ...st.updates.values(),
    ...[...st.access.values()].flatMap((a) => [a.addr, a.ce, a.we, a.d]),
    ...[...(st.fifo?.values() || [])].flatMap((a) => [a.d, a.g, a.ok]), ...(st.call ? st.call.drive.values() : [])]);
  return graphLuts(g, g.needed([...new Set(roots.filter((x) => x !== null && x !== undefined))]), inLuts);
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

const notWhole = (why) => `this loop is not pipelined automatically, the loops in it are: ${why}`;
// (the loops in a nested one pipelined instead: only when that takes no more registers or LUTs, by the estimates, and
// comes within the blocks: of a loop over a stream's vectors it made twice the logic, and slower)
const worth = (key, now, m, most) => key !== 'nested' || (now.made <= most && now.logic.regs <= m.logic.regs && now.logic.luts <= m.logic.luts);
export function fewer(m, most, make) {
  const why = overBlocks(m.made, most), warn = ({ file, line, col }, message) => ({ file, line, col, message, severity: 'warning' });
  let best = { made: m.made, how: null, said: [] }, how = {}, said = [], now = m;
  for (const [key, opt, text] of [['banked', 'banks', notUnrolled], ['nested', 'nests', notWhole]]) {
    if (best.made <= most || !now[key]) continue;
    // (a loop said once: what was made of it in the end)
    said = [...said.filter((d) => !now[key].some((at) => at.line === d.line && at.col === d.col)), ...now[key].map((at) => warn(at, text(why)))];
    how = { ...how, [opt]: false };
    now = make(how);
    if (now.made < best.made && worth(key, now, m, most)) best = { made: now.made, how, said };
  }
  return best;
}
