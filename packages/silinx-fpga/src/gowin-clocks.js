// Silinx toolchain - the Gowin's clocks (#3488): the CST's clocks (Silinx's create_clock comment) and those the design makes, each
// rPLL's and PLLA's outputs and each oscillator's, at their own frequencies, written as the SDC nextpnr-himbaechel-gowin reads (--sdc): it
// derives no clock through a PLL, and its --freq applied every clock it had no constraint for (a 54 MHz CLKOUT checked at 27 MHz).
//   rPLL (UG286, Gowin Clock User Guide): CLKOUT = CLKOUTP = FCLKIN*(FBDIV_SEL+1)/(IDIV_SEL+1); CLKOUTD = its source (CLKOUTD_SRC)
//   / DYN_SDIV_SEL; CLKOUTD3 = its source (CLKOUTD3_SRC) / 3; an output bypassed (CLKOUT_BYPASS…) is CLKIN, FCLKIN; FCLKIN out of
//   its range is 100 MHz, as gowin_pack takes it; dividers dynamic (DYN_IDIV_SEL…): not known, no constraint.
//   OSC: f_osc / FREQ_DIV, f_osc 210 MHz on the GW1N(R)-4s, 250 MHz on the others (UG286's 6.1.1); the GW5A's OSCA: 210 MHz /
//   FREQ_DIV (UG306, Arora V Clock User Guide); the other oscillators: none.
//   PLLA (the GW5A's, #7041; UG306), its feedback internal: VCO = FCLKIN / IDIV_SEL x FBDIV_SEL x MDIV_SEL, CLKOUTn = VCO / ODIVn_SEL,
//   each output on when its CLKOUTn_EN is (gowin_pack's default: on); FCLKIN out of its range 100 MHz, as gowin_pack takes it;
//   CLKn_OUT_SEL 1, FCLKIN itself, and CLKn_IN_SEL 1 (output 4's 2), FCLKIN / ODIVn_SEL (#11459); output 4's cascade (1), a
//   fractional MDIV or ODIV0 (MDIV_FRAC_SEL, ODIV0_FRAC_SEL) or an external feedback: not known, no constraint.
//   CLKDIV (#7133): CLKOUT = HCLKIN / DIV_MODE (2, 3.5, 4, 5, 8; 2 by default), CLKDIV2's by 2, their HCLKIN's clock the CST's, a
//   PLL's, an oscillator's or another divider's, through its input buffer (IBUF), a BUFG or a DHCEN, DQCE: as nextpnr derives a
//   divider's output where it knows it (an ECP5's CLKDIVF), here written, nextpnr-himbaechel-gowin deriving none.
//   Buffers (#9929): nextpnr keeps a port's clock on the pad's net, never past its IBUF, so the flip-flops' clock had --freq, the
//   fastest of the CST's; a clock is written at each buffer's output it passes through (IBUF, BUFG, DHCEN, DQCE) too.
import { PERMITTED_FREQS, PLL_DEFAULTS, PLLA_CASCADE, pllaSelect } from './fpga/gowin/pll-osc.js';
import { portBits } from './nextpnr-ports.js';

const bin = v => parseInt(String(v).trim(), 2);
const isTrue = v => String(v).trim().toUpperCase() === 'TRUE';

/** An rPLL's outputs' frequencies (MHz) from its parameters (Yosys's: integers in binary), on a device (family): { CLKOUT,
 *  CLKOUTP, CLKOUTD, CLKOUTD3 }, or null when its dividers are dynamic. */
export function pllFrequencies(parms, device) {
  const p = { ...PLL_DEFAULTS, ...parms };
  if (['DYN_IDIV_SEL', 'DYN_FBDIV_SEL', 'DYN_ODIV_SEL'].some(k => isTrue(p[k]))) return null;
  let fclkin = parseFloat(p.FCLKIN);
  if (!(fclkin >= 3 && fclkin <= (PERMITTED_FREQS[device]?.[0] ?? 400))) fclkin = 100;
  const pll = fclkin * (1 + bin(p.FBDIV_SEL)) / (1 + bin(p.IDIV_SEL));
  const f = { CLKOUT: isTrue(p.CLKOUT_BYPASS) ? fclkin : pll, CLKOUTP: isTrue(p.CLKOUTP_BYPASS) ? fclkin : pll };
  const src = k => (String(p[k]).trim().toUpperCase() === 'CLKOUTP' ? f.CLKOUTP : f.CLKOUT);
  f.CLKOUTD = isTrue(p.CLKOUTD_BYPASS) ? fclkin : src('CLKOUTD_SRC') / bin(p.DYN_SDIV_SEL);
  f.CLKOUTD3 = src('CLKOUTD3_SRC') / 3;
  return f;
}

/** A PLLA's outputs' frequencies (MHz) from its parameters: { CLKOUT0 … CLKOUT6 } (those on), or null when not known. */
export function pllaFrequencies(parms) {
  const p = Object.fromEntries(Object.entries(parms).map(([k, v]) => [k, String(v).trim().toUpperCase()]));
  if (['MDIV_FRAC_SEL', 'ODIV0_FRAC_SEL'].some(k => p[k] && bin(p[k]) !== 0) || (p.CLKFB_SEL && p.CLKFB_SEL !== 'INTERNAL')) return null;
  let fclkin = parseFloat(p.FCLKIN ?? '100');
  if (!(fclkin >= 3 && fclkin <= PERMITTED_FREQS['GW5A-25A'][0])) fclkin = 100;
  const idiv = bin(p.IDIV_SEL ?? '1'), vco = fclkin / idiv * bin(p.FBDIV_SEL ?? '1') * bin(p.MDIV_SEL ?? '1000');
  if (!(vco > 0) || !Number.isFinite(vco)) return null;
  const f = {};
  for (let i = 0; i < 7; i++) if ((p[`CLKOUT${i}_EN`] ?? 'TRUE') === 'TRUE') {
    const [from, out] = ['IN', 'OUT'].map(k => pllaSelect(`CLK${i}_${k}_SEL`, p[`CLK${i}_${k}_SEL`] ?? '0'));
    if (!out && from === PLLA_CASCADE) continue;
    f[`CLKOUT${i}`] = out ? fclkin : (from ? fclkin : vco) / bin(p[`ODIV${i}_SEL`] ?? '1000');
  }
  return f;
}

/** An oscillator's frequency (MHz): OSC's, f_osc / FREQ_DIV (100 by default); OSCA's, 210 MHz / FREQ_DIV; null for the others. */
export function oscFrequency(type, parms, device) {
  if (type === 'OSCA') return 210 / bin(parms.FREQ_DIV ?? '1100100');
  if (type !== 'OSC') return null;
  return (/-4/.test(device) ? 210 : 250) / bin(parms.FREQ_DIV ?? '1100100');
}

const brace = s => `{${s}}`;

// the dividers (their input, their output, their ratio) and the cells a clock passes through as it is
const DIVIDERS = { CLKDIV: { from: 'HCLKIN', to: 'CLKOUT', by: p => parseFloat(String(p.DIV_MODE ?? '2').trim()) }, CLKDIV2: { from: 'HCLKIN', to: 'CLKOUT', by: () => 2 } };
const THROUGH = { IBUF: ['I', 'O'], BUFG: ['I', 'O'], DHCEN: ['CLKIN', 'CLKOUT'], DQCE: ['CLKIN', 'CLKOUT'] };
const DIV_MODES = [2, 3.5, 4, 5, 8];

// each buffer's and each divider's connected output whose input's clock is known (bits: a net's bit -> MHz), its own clock in turn
function passedClocks(cells, bits) {
  const out = [], done = new Set();
  const add = (name, pin, mhz) => out.push({ target: `get_pins ${brace(`${name}/${pin}`)}`, name: `${name}/${pin}`, mhz });
  for (let changed = true; changed;) {
    changed = false;
    for (const [name, cell] of Object.entries(cells)) {
      const [i, o] = THROUGH[cell.type] || [];
      const bi = cell.connections?.[i]?.[0], bo = cell.connections?.[o]?.[0];
      if (i && bits.has(bi) && typeof bo === 'number' && !bits.has(bo)) { bits.set(bo, bits.get(bi)); add(name, o, bits.get(bo)); changed = true; }
      const d = DIVIDERS[cell.type];
      if (!d || done.has(name)) continue;
      const hclk = cell.connections?.[d.from]?.[0], clk = cell.connections?.[d.to]?.[0], by = d.by(cell.parameters || {});
      if (!bits.has(hclk) || typeof clk !== 'number' || !DIV_MODES.includes(by)) continue;
      done.add(name);
      bits.set(clk, bits.get(hclk) / by);
      add(name, d.to, bits.get(clk));
      changed = true;
    }
  }
  return out;
}

/** The design's clocks (its synthesized netlist, JSON) as nextpnr's constraints: [{ target, name, mhz }] (target: an SDC
 *  get_ports or get_pins), the CST's clocks (cstClocks: [{ net, period }]) first, then each rPLL's and oscillator's connected
 *  outputs, then each buffer's, CLKDIV's and CLKDIV2's whose input's clock is one of them; sdc: their text ('' with none). */
export function gowinClocks(netlist, top, device, cstClocks = []) {
  const json = typeof netlist === 'string' ? JSON.parse(netlist) : netlist;
  const clocks = cstClocks.map(c => ({ target: `get_ports ${brace(c.net)}`, name: c.net, mhz: 1000 / c.period }));
  const mod = json.modules?.[top] || {}, cells = mod.cells || {};
  // (the clocks' nets' bits: a CST clock's port's, a bus's bit's (c[0]) or net's, each output's below)
  const bits = new Map(), flat = Object.values(mod.ports || {}).flatMap(p => p.bits);
  const port = new Map(portBits(typeof netlist === 'string' ? netlist : JSON.stringify(netlist), top).map((b, i) => [b.name, [flat[i]]]));
  for (const c of cstClocks) for (const b of port.get(c.net) || mod.netnames?.[c.net]?.bits || []) if (typeof b === 'number') bits.set(b, 1000 / c.period);
  for (const [name, cell] of Object.entries(cells)) {
    const out = cell.type === 'rPLL' ? pllFrequencies(cell.parameters || {}, device) : cell.type === 'PLLA' ? pllaFrequencies(cell.parameters || {})
      : /^OSC/.test(cell.type) ? { OSCOUT: oscFrequency(cell.type, cell.parameters || {}, device) } : null;
    for (const [pin, mhz] of Object.entries(out || {})) {
      if (!mhz || typeof cell.connections?.[pin]?.[0] !== 'number') continue;
      clocks.push({ target: `get_pins ${brace(`${name}/${pin}`)}`, name: `${name}/${pin}`, mhz });
      bits.set(cell.connections[pin][0], mhz);
    }
  }
  clocks.push(...passedClocks(cells, bits));
  const sdc = clocks.map(c => `create_clock -period ${(1000 / c.mhz).toFixed(6)} [${c.target}]\n`).join('');
  return { clocks, sdc };
}
