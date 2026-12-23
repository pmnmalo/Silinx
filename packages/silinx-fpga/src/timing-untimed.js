// Silinx toolchain - the pairs of clocks with paths between them that the timing did not judge, and what is said of them
// (#9892, #9903): the same words in the console and the timing report of every family.

/** Each pair of clocks once, whichever way its paths go: pairs [[a, b]] -> [[a, b]], a pair's clocks in order. */
export const uniquePairs = pairs => [...new Map(pairs.map(p => [...p].sort()).map(p => [p.join('\u0000'), p])).values()];

/** A pair's line: why, what the clocks lack. */
export const untimedLine = ([a, b], why) => `Not timed: the paths between clock ${a} and clock ${b} (${why}).`;

/** Why nextpnr's families leave a pair out: it checks no path between two clocks against their constraints. */
export const NEXTPNR_UNTIMED = 'no constraint between two clocks: nextpnr checks each clock alone';

/** The verdict when every constraint was met and pairs were not timed. */
export const metOnTimed = pairs => `The constraints were met on the paths timed; the paths between ${pairs.length} pair(s) of clocks were not.`;

// nextpnr's nets of the constants: no clock (the clock of a block RAM's unused port, tied to 0 or 1)
const CONSTANT = /^\$PACKER_(VCC|GND)/;

/** The pairs of clocks of nextpnr's critical paths (its --report's critical_paths), by the clocks' names (clockName(net)). */
export function nextpnrUntimed(report, clockName = n => n) {
  const net = e => /^(?:posedge|negedge) (.*)$/.exec(e || '')?.[1] ?? null, pairs = [];
  for (const cp of report?.critical_paths || []) {
    const a = net(cp.from), b = net(cp.to);
    if (a != null && b != null && !CONSTANT.test(a) && !CONSTANT.test(b) && clockName(a) !== clockName(b)) pairs.push([clockName(a), clockName(b)]);
  }
  return uniquePairs(pairs);
}

/**
 * The pairs to say, without the logic analyzer's own: its clock and JTAG's (tck, the wrapper's net: core/ila-insert.js), whose
 * paths are its core's alone and cross safely (#9936); that pair stays in timing.txt. capture: the flow's (null: none).
 */
export const besideCapture = (pairs, capture) => (capture ? (pairs || []).filter(p => !p.includes('tck')) : pairs || []);
