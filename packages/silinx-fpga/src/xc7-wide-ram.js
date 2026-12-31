// Silinx toolchain - the 7-series' block RAMs read more than 18 bits wide, in nextpnr's timing (#12094): the outputs of the port B
// of such a RAMB18E1 (RAM_MODE "SDP") are the word's upper half, read on the port A's clock, CLKARDCLK. nextpnr takes them as
// clocked by CLKBWRCLK: with it tied off (a ROM's) their paths start at a constant, in no clock's frequency.

import { CONSTANT_CLOCK } from './timing-untimed.js';

const event = e => /^(posedge|negedge) (.*)$/.exec(e || '');
const one = v => (typeof v === 'string' ? /1/.test(v) : !!v);
const delayOf = cp => (cp.path || []).reduce((ns, s) => ns + (s.delay || 0), 0);

/** Whether a report of nextpnr's (--report) has paths from a constant's clock to a clock: those timedWideRams looks at. */
export const fromConstant = report => (report?.critical_paths || []).some(cp => {
  const a = event(cp.from), b = event(cp.to);
  return !!a && !!b && CONSTANT_CLOCK.test(a[2]) && !CONSTANT_CLOCK.test(b[2]);
});

/**
 * The report with the paths from those outputs on the clock that reads them: the clock's frequency (fmax) lowered to its slowest
 * path, or given when it had none (mhz(net): its constraint). routed: nextpnr's routed design (--write), its JSON. A path to
 * another clock is one between two clocks, which nextpnr checks against no constraint. The other paths from a constant stay as
 * they are: an unused port's, whose outputs never change. nextpnr gives the slowest path alone from a constant to a clock's edge.
 */
export function timedWideRams(report, routed, mhz) {
  const modules = Object.values((typeof routed === 'string' ? JSON.parse(routed) : routed)?.modules || {});
  const top = modules.find(m => Number(m.attributes?.top)) ?? modules[0];
  const nets = new Map(Object.entries(top?.netnames || {}).filter(([, n]) => n.bits?.length === 1).map(([name, n]) => [n.bits[0], name]));
  const fmax = { ...report.fmax };
  const critical_paths = report.critical_paths.map(cp => {
    const a = event(cp.from), b = event(cp.to), start = cp.path?.[0]?.from, cell = top?.cells?.[start?.cell];
    if (!a || !b || !CONSTANT_CLOCK.test(a[2]) || CONSTANT_CLOCK.test(b[2])) return cp;
    if (!/^RAMB18E1/.test(cell?.type) || cell.parameters?.RAM_MODE !== 'SDP' || !/^DOP?B/.test(start.port)) return cp;
    const net = nets.get(cell.connections?.CLKARDCLK?.[0]);
    if (net == null || CONSTANT_CLOCK.test(net)) return cp;
    const edge = one(cell.parameters.IS_CLKARDCLK_INVERTED) ? 'negedge' : 'posedge';
    if (net === b[2]) {
      const achieved = 1000 / (delayOf(cp) * (edge === b[1] ? 1 : 2));   // (between a clock's two edges: half its period)
      if (!fmax[net] || achieved < fmax[net].achieved) fmax[net] = { constraint: fmax[net]?.constraint ?? mhz(net), achieved };
    }
    return { ...cp, from: `${edge} ${net}` };
  });
  return { ...report, fmax, critical_paths };
}
