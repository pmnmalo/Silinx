// Silinx HLS (#2454): whether a design fits the device it is made for, by an estimate, where the compiler chooses between a
// larger design and one it can go back to (local arrays of whole vectors, core/c-whole-words.js): up to half of the device's LUTs,
// registers and block RAMs, the rest of the project not known here. A source with no device has no limit. Isomorphic ES module.
//
//   blockRams(memories, family, size) -> the block RAMs of size Kbits that memories [{ words, bits }] take
//   overRoom(now, was, limits)        -> what now takes more of than half the device's, and than was: a text, or null

import { lutsOf } from './c-timing.js';

/** The share of the device a design may grow to: half, as its loops unrolled (core/c-schedule.js). */
const SHARE = 1 / 2;

/** The block RAMs those memories take, of size Kbits (18, a 36's half each), each as wide as it can be at its depth. The shallow
 *  ones are in LUTs, in no block: those of fewer words or bits than the family's synthesis gives a block (lutsOf's block); an AXI
 *  master's read buffer (buffer) is in blocks however shallow where its buffers says so. */
export function blockRams(memories, family, size = 18) {
  const { words: least, bits: few, buffers } = lutsOf(family).block;
  const half = size > 20, kb = half ? size / 2 : size, widest = kb < 8 ? 4 * kb : 2 * kb;
  const n = memories.reduce((a, m) => {
    if (!(m.buffer && buffers) && (m.words < least || m.words * m.bits < few)) return a;
    const deep = 2 ** Math.ceil(Math.log2(m.words));
    return a + Math.ceil(m.bits / Math.min(widest, (kb * 1024) / deep));
  }, 0);
  return half ? n / 2 : n;
}

/** A design's LUTs, registers and block RAMs, its modules' and its AXI masters' too. */
function sizeOf(gen, family, size) {
  const memories = [gen, ...(gen.modules || [])].flatMap((g) => (g.report?.memories || []).filter((m) => m.kind !== 'ap_memory'));
  return { luts: (gen.logic?.luts ?? 0) + (gen.bus?.luts ?? 0), regs: (gen.logic?.regs ?? 0) + (gen.bus?.regs ?? 0),
    brams: blockRams([...memories, ...(gen.bus?.memories || [])], family, size) };
}

/** limits: { family, luts, room: { ffs, brams, bramSize } }, the device's, each null or not given: none. */
export function overRoom(now, was, { family, luts = null, room = null }) {
  const a = sizeOf(now, family, room?.bramSize), b = sizeOf(was, family, room?.bramSize);
  for (const [n, before, most, what] of [[a.brams, b.brams, room?.brams, 'block RAMs'], [a.luts, b.luts, luts, 'LUTs'], [a.regs, b.regs, room?.ffs, 'registers']]) {
    if ((most ?? null) !== null && n > most * SHARE && n > before) return `about ${Math.ceil(n)} ${n > 1 ? what : what.slice(0, -1)}, over half the device's ${most}`;
  }
  return null;
}
