// A design's circuit quality, its size and speed (#6235): what open-flow.mjs --quality writes and the design corpus
// compares (test/designs-corpus/lib.mjs re-exports it); here, beside the documented tool, as a release has no test/.

/** The quality of a design's circuit for the expectations: { part, slices, luts, ffs, period }
 *  (period: the critical path by Silinx's STA, ns, the worst of the clocks; null without a clock). */
export function qualityOf(part, packStats, staClocks) {
  const period = staClocks.length ? Math.max(...staClocks.map(c => c.period)) : null;
  return { part, slices: packStats.slices, luts: packStats.luts, ffs: packStats.ffs, period: period === null ? null : +period.toFixed(3) };
}

/** '131 slices, 259 LUTs, 79 FFs, 5.625 ns on the xc3s250ecp132-4' */
export function describeQuality(q) {
  return `${q.slices} slices, ${q.luts} LUTs, ${q.ffs} FFs${typeof q.period === 'number' ? `, ${q.period.toFixed(3)} ns` : ''} on the ${q.part}`;
}
