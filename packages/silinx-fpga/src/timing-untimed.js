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

/** nextpnr's nets of the constants: no clock (the clock of a block RAM's unused port, tied to 0 or 1; a wide one's: xc7-wide-ram.js). */
export const CONSTANT_CLOCK = /^\$PACKER_(VCC|GND)/;

/** The pairs of clocks of nextpnr's critical paths (its --report's critical_paths), by the clocks' names (clockName(net)). */
export function nextpnrUntimed(report, clockName = n => n) {
  const net = e => /^(?:posedge|negedge) (.*)$/.exec(e || '')?.[1] ?? null, pairs = [];
  for (const cp of report?.critical_paths || []) {
    const a = net(cp.from), b = net(cp.to);
    if (a != null && b != null && !CONSTANT_CLOCK.test(a) && !CONSTANT_CLOCK.test(b) && clockName(a) !== clockName(b)) pairs.push([clockName(a), clockName(b)]);
  }
  return uniquePairs(pairs);
}

/**
 * The pairs to say, without the logic analyzer's own: its clock and JTAG's (silinx_tck, the wrapper's net: core/ila-insert.js), whose
 * paths are its core's alone and cross safely (#9936); that pair stays in timing.txt. capture: the flow's (null: none).
 */
export const besideCapture = (pairs, capture) => (capture ? (pairs || []).filter(p => !p.includes('silinx_tck')) : pairs || []);

// a register parameter of a DSP48E1 as nextpnr takes it (Yosys's bits, or a number; not given: 1, a register)
const DSP_REGS = ['AREG', 'BREG', 'CREG', 'DREG', 'ADREG', 'MREG', 'PREG', 'ACASCREG', 'BCASCREG', 'ALUMODEREG', 'CARRYINREG', 'CARRYINSELREG', 'INMODEREG', 'OPMODEREG'];
const registered = c => DSP_REGS.some(r => { const v = c.parameters?.[r]; return v == null || (typeof v === 'string' ? /1/.test(v) : v !== 0); });

/**
 * The blocks with paths nextpnr's 7-series timing leaves out (#9916, #9958), as measured of each: [the count's name, is a cell
 * one, the paths of n of them]. Its slice's LUT has no delay from its clock to its output, nor a setup of its DI2 pin; a RAMB36E1's
 * arcs but its enables' name clock pins it has not (an RAMB18E1's are all there, its output register's delay the one without it);
 * a DSP48E1 is timed with no register alone, the pins' DDR registers and SERDES never.
 */
const UNTIMED_BLOCKS = [
  ['shiftRegisters', c => /^SRL(16E|C32E)$/.test(c.type), n => `from ${n} shift register(s) made of LUTs, and those to an SRL16E's data`],
  ['lutRams', c => /^RAM\d+(M|X\d+[SD])/.test(c.type), n => `from a write of ${n} LUT RAM(s) to its output, and those to the odd data bits of a RAM32M`],
  ['blockRams', c => c.type === 'RAMB36E1', n => `from the outputs of ${n} RAMB36E1(s), and those to its addresses and data`],
  ['dsps', c => c.type === 'DSP48E1' && registered(c), n => `to and from ${n} DSP48E1(s) with registers of its own`],
  ['ioRegisters', c => /^([IO]DDR|[IO]SERDESE2)$/.test(c.type), n => `to and from ${n} DDR register(s) or SERDES of the pins`],
];

/** Those blocks of a flattened netlist (Yosys's JSON) of a 7-series design: { shiftRegisters: n, … }, those there are; null: none.
 *  top: the design's; the netlist's own, when it says one, may be another (the logic analyzer's wrapper, silinx_capture_top). */
export function untimedBlocks(netlist, top) {
  const modules = (typeof netlist === 'string' ? JSON.parse(netlist) : netlist)?.modules || {};
  const cells = Object.values((Object.values(modules).find(m => Number(m.attributes?.top)) ?? modules[top])?.cells || {});
  const counts = UNTIMED_BLOCKS.map(([name, is]) => [name, cells.filter(is).length]).filter(([, n]) => n);
  return counts.length ? Object.fromEntries(counts) : null;
}

/** The lines of those blocks (untimedBlocks's; null: none). */
export const untimedBlockLines = blocks => UNTIMED_BLOCKS.filter(([name]) => blocks?.[name])
  .map(([name, , paths]) => `Not timed: the paths ${paths(blocks[name])} (nextpnr's 7-series timing has no delay for them).`);
