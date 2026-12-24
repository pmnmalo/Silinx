// Silinx toolchain - the Spartan-6's 16 global clock lines as Silinx's bit database has them (#9905). Each clock pad has
// one line, its BUFGMUX's (BUFGMUX_X<2 or 3>Y<n>: line n - 1), and a line reaches every slice and block RAM of the device,
// but through switches some of whose bits are not measured: nextpnr's chip database leaves those out, so there a line
// reaches a part of the device only. Nor does it have a way from the logic, or from a pad that is no clock pin, to a
// global buffer (its switches' bits are not measured either; line 0's are).
//
//   lineMisses(part, bufg)  -> how many of the device's slices the line of a BUFGMUX does not reach
//   clockPadsS6(phys, fixed) -> Map I/O buffer -> its pad's name, for the clock inputs without a LOC
//   clockRouteReason(design, sites, message) -> why nextpnr could not route a clock, { reason, hint, final } | null

// the slices each line does not reach (test/s6-clock-lines.test.js finds them again from the device and the bit database)
const MISSES = {
  xc6slx9: { 0: 1078, 1: 354, 4: 1078, 5: 1078, 6: 1078, 10: 728, 14: 1078 },
  xc6slx16: { 0: 1138, 4: 1138, 5: 1138, 6: 1138, 14: 1138 },
  xc6slx45: { 0: 3102, 3: 184, 4: 4970, 5: 4970, 6: 4970, 7: 184, 8: 184, 10: 184, 11: 184, 13: 184, 14: 3102 },
};

/** The global clock line of a BUFGMUX. */
export const lineOf = bufg => +/Y(\d+)$/.exec(bufg)[1] - 1;
export const lineMisses = (part, bufg) => MISSES[/^xc6slx\d+/.exec(part)?.[0]]?.[lineOf(bufg)] ?? 0;

const loadsBufg = (phys, i) => phys.nets.some(n => n.driver?.inst === i && n.loads.some(l => phys.insts[l.inst].kind === 'bufg'));

/** A free clock pad for a clock input: the one whose line reaches most of the device, the device's first of them. */
export function clockPad(sites, free) {
  let best = null, least = Infinity;
  for (const p of sites.pads.values()) {
    const b = p.bufg.length && free.pad(p) ? p.bufg.find(free.bufg) : undefined;
    const misses = b ? lineMisses(sites.part, b) : Infinity;
    if (misses < least) { best = p; least = misses; }
  }
  return best;
}

/** The pads of the clock inputs without a LOC (fixedSitesS6's choice, for nextpnr's own packer): see above. */
export function clockPadsS6(phys, fixed) {
  const out = new Map();
  phys.insts.forEach((inst, i) => { if (inst.kind === 'iob' && !inst.loc && fixed.has(inst.name) && loadsBufg(phys, i)) out.set(inst.name, fixed.get(inst.name)); });
  return out;
}

const HINT = 'Clock the logic with a clock from a clock pin (GCLK), and use an enable for what must not change at every edge: if (enable) inside the clocked process.';

/**
 * Why nextpnr could not route an arc of a clock (its message; the design placed): the global buffer is driven by logic, or by
 * a pad that is no clock pin; or a line does not reach a site. final: another placement would not route it either.
 */
export function clockRouteReason(design, sites, message) {
  const m = /Failed to route arc \S+ of net '(.*)', from (\S+) to (\S+?)\.*$/.exec(String(message));
  if (!m) return null;
  const insts = new Map(design.insts.map(i => [i.name, i])), net = design.nets.find(n => n.name === m[1]);
  const driver = insts.get(net?.outpins[0]?.inst);
  if (!driver) return null;
  const to = /\/I[01]_GCLK_SITE(\d+)$/.exec(m[3]), from = /\/O_GCLK_SITE(\d+)$/.exec(m[2]);
  if (to) {
    const final = +to[1] !== 0;
    if (/^IOB/.test(driver.type)) {
      const port = driver.cfg.find(c => c.attr === 'PAD')?.name || driver.name, pad = sites.pads.get(driver.site);
      if (pad?.bufg.length) return null;
      return { reason: `the clock ${port} is on pad ${driver.site}, not a clock pin (GCLK): Silinx has no route from it to a global clock buffer of the ${sites.part}`, hint: `Give ${port} a clock pin in the constraints file.`, final };
    }
    if (!/^SLICE|^RAMB|^DSP/.test(driver.type)) return null;
    return { reason: `a clock of the design is made by its logic (${madeBy(design, driver, net)}): Silinx has no route from the logic to a global clock buffer of the ${sites.part}`, hint: HINT, final };
  }
  if (from && /\/CLK\d?$|_CLK\d?$|CLK(A|B)?$/.test(m[3])) {
    return { reason: `the global clock line ${from[1]} does not reach a part of the ${sites.part} in Silinx's bit database`, hint: 'Give the clock another clock pin (GCLK) in the constraints file.', final: false };
  }
  return null;
}

// what makes a clock: its signal's name (the global buffer's output, or its input: Yosys's own names, with a $, are not one),
// and whether a flip-flop or a LUT drives it
function madeBy(design, driver, net) {
  const buffers = new Set(net.inpins.map(p => p.inst)), out = design.nets.find(n => buffers.has(n.outpins[0]?.inst) && n.outpins[0].pin === 'O');
  const name = [out?.name, net.name].find(n => n && !n.includes('$'));
  const how = /^SLICE/.test(driver.type) ? (/Q$/.test(net.outpins[0].pin) ? 'a flip-flop' : 'a LUT') : `a ${driver.type}`;
  return name ? `${name}, from ${how}` : `from ${how}`;
}
