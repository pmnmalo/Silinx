// Silinx toolchain - gowin_pack's rPLL and oscillators (#2303), ported from Apicula's gowin_pack.py (YosysHQ/apicula, MIT,
// Copyright (c) 2019 Pepijn de Vos) for the GW1N: the rPLL's attributes (set_pll_attrs: its dividers checked against the device's
// frequencies, its charge pump and loop filter from them, calc_pll_pump) and the cells it takes beside its own (extra_pll_bels);
// an oscillator's (set_osc_attrs: its divider, even). The GW5A's PLLA (#7041: its dividers, its charge pump and loop filter, its
// fuses in a slot after the grid) and OSCA. The PLLVR is not ported.
import { ATTRIDS } from './attrids.js';
import { addAttrVal } from './chipdb.js';

// { device: [max_in, max_out, min_out, max_vco, min_vco] } (MHz)
export const PERMITTED_FREQS = {
  'GW1N-1': [400, 450, 3.125, 900, 400], 'GW1NZ-1': [400, 400, 3.125, 800, 400], 'GW1N-4': [400, 500, 3.125, 1000, 400],
  'GW1NS-4': [400, 600, 4.6875, 1200, 400], 'GW1N-9': [400, 500, 3.125, 1000, 400], 'GW1N-9C': [400, 600, 3.125, 1200, 400],
  'GW1NS-2': [400, 500, 3.125, 1200, 400], 'GW2A-18': [500, 625, 3.90625, 1250, 500], 'GW2A-18C': [500, 625, 3.90625, 1250, 500],
  'GW5A-25A': [800, 1600, 6.25, 1600, 800],
};
// the loop filter's resistors: [above this reference frequency (MHz), its resistance (ohm)]
const FREQ_R = {
  gw1n: [[2.6, 65100.0], [3.87, 43800.0], [7.53, 22250.0], [14.35, 11800.0], [28.51, 5940.0], [57.01, 2970.0], [114.41, 1480], [206.34, 820.0]],
  gw2a: [[2.4, 69410.0], [3.53, 47150.0], [6.82, 24430.0], [12.93, 12880.0], [25.7, 6480.0], [51.4, 3240.0], [102.81, 1620], [187.13, 890.0]],
  gw5a: [[3.24, 72300], [4.79, 48900], [9.22, 25400], [17.09, 13700], [34.08, 6870], [68.05, 3440], [136.1, 1720], [270.95, 864]],
};
const GW2A = new Set(['GW2A-18', 'GW2A-18C']);

/** calc_pll_pump: the input frequency's range index, the charge current and the resistor's index (UG286, Gowin Clock User Guide). */
export function pllPump(device, fref, fvco) {
  let fclkinIdx = Math.floor((fref - 1) / 30);
  if ((fclkinIdx === 13 && fref <= 395) || (fclkinIdx === 14 && fref <= 430) || (fclkinIdx === 15 && fref <= 465) || fclkinIdx === 16) fclkinIdx--;
  const freqR = GW2A.has(device) ? FREQ_R.gw2a : device === 'GW5A-25A' ? FREQ_R.gw5a : FREQ_R.gw1n;
  const rVals = freqR.map(([f, r], i) => [f, r, freqR.length - 1 - i]).filter(([f]) => f < fref).reverse();
  let K1, C1 = 6.69244e-11;
  if (GW2A.has(device)) {
    const K0 = (-28.938 + Math.sqrt(837.407844 - (385.07 - fvco) * 0.9892)) / 0.4846;
    K1 = 0.1942 * K0 * K0 - 13.173 * K0 + 518.86;
  } else if (device === 'GW5A-25A') {
    K1 = fvco >= 1400.0 ? 240 : 120;
    C1 = 4.725e-11;
  } else {
    const K0 = (497.5 - Math.sqrt(247506.25 - (2675.4 - fvco) * 78.46)) / 39.23;
    K1 = 4.8714 * K0 * K0 + 6.5257 * K0 + 142.67;
  }
  const Kvco = 1000000.0 * K1, Ndiv = fvco / fref;
  // the resistor that gives the least current through the capacitor
  for (const [, R1, rIdx] of rVals) {
    const Ic = (1.8769 / (R1 * R1 * Kvco * C1)) * 4.0 * Ndiv;
    if (Ic <= 0.00028) return [(fclkinIdx + 1) * 16, Math.floor(Ic * 100000.0 + 0.5) * 10, rIdx];
  }
  throw new Error(`gowin_pack: no charge pump for the PLL's reference ${fref} MHz and VCO ${fvco} MHz`);
}

// the rPLL's parameters by default (the documentation's), and its internal attributes'
export const PLL_DEFAULTS = {
  FCLKIN: '100.00', IDIV_SEL: '0', DYN_IDIV_SEL: 'FALSE', FBDIV_SEL: '0', DYN_FBDIV_SEL: 'FALSE', ODIV_SEL: '1000', DYN_ODIV_SEL: 'FALSE',
  PSDA_SEL: '0000 ', DUTYDA_SEL: '1000 ', DYN_DA_EN: 'FALSE', CLKOUT_FT_DIR: '1', CLKOUT_DLY_STEP: '0', CLKOUTP_FT_DIR: '1', CLKOUTP_DLY_STEP: '0',
  DYN_SDIV_SEL: '10', CLKFB_SEL: 'INTERNAL', CLKOUTD_SRC: 'CLKOUT', CLKOUTD3_SRC: 'CLKOUT', CLKOUT_BYPASS: 'FALSE', CLKOUTP_BYPASS: 'FALSE',
  CLKOUTD_BYPASS: 'FALSE', DEVICE: 'GW1N-1',
};
const PLL_INTERNAL = {
  INSEL: 'CLKIN1', FBSEL: 'CLKFB3', PLOCK: 'ENABLE', FLOCK: 'ENABLE', FLTOP: 'ENABLE', GMCMODE: 15, CLKOUTDIV3: 'ENABLE', CLKOUTDIV: 'ENABLE',
  CLKOUTPS: 'ENABLE', PDN: 'ENABLE', PASEL: 0, IRSTEN: 'DISABLE', SRSTEN: 'DISABLE', PWDEN: 'ENABLE', RSTEN: 'ENABLE', FLDCOUNT: 16, GMCGAIN: 0,
  LPR: 'R4', ICPSEL: 50,
};
// a parameter that sets an internal attribute to a value when it is TRUE (or a given value)
const PLL_SWITCH = {
  CLKOUTD_SRC: ['CLKOUTP', 'CLKOUTDIVSEL', 'CLKOUTPS'], CLKOUTD3_SRC: ['CLKOUTP', 'CLKOUTDIV3SEL', 'CLKOUTPS'],
  DYN_IDIV_SEL: ['TRUE', 'IDIVSEL', 'DYN'], DYN_FBDIV_SEL: ['TRUE', 'FDIVSEL', 'DYN'], DYN_ODIV_SEL: ['TRUE', 'ODIVSEL', 'DYN'],
  CLKOUT_BYPASS: ['TRUE', 'BYPCK', 'BYPASS'], CLKOUTP_BYPASS: ['TRUE', 'BYPCKPS', 'BYPASS'], CLKOUTD_BYPASS: ['TRUE', 'BYPCKDIV', 'BYPASS'],
};
const bin = v => parseInt(String(v).trim(), 2);
const upper = parms => Object.fromEntries(Object.entries(parms).map(([k, v]) => [k, typeof v === 'string' ? v.toUpperCase() : v]));

/** set_pll_attrs for an rPLL: its parameters (nextpnr's cell's) to the PLL table's attribute codes. */
export function pllAttrs(db, device, parms) {
  const freqs = PERMITTED_FREQS[device];
  if (!freqs || device === 'GW5A-25A') throw new Error(`gowin_pack: the rPLL of the ${device} is not supported`);
  const inattrs = { ...upper(parms) };
  for (const [k, v] of Object.entries(PLL_DEFAULTS)) if (!(k in inattrs)) inattrs[k] = v;
  const a = { ...PLL_INTERNAL };
  let fclkin, idiv, fbdiv, odiv;
  for (const [attr, val] of Object.entries(inattrs)) {
    if (attr in a) a[attr] = val;
    if (attr in PLL_SWITCH) { const [when, k, v] = PLL_SWITCH[attr]; if (val === when) a[k] = v; continue; }
    if (attr === 'IDIV_SEL') idiv = a.IDIV = 1 + bin(val);
    else if (attr === 'FBDIV_SEL') fbdiv = a.FDIV = 1 + bin(val);
    else if (attr === 'DYN_SDIV_SEL') a.SDIV = bin(val);
    else if (attr === 'ODIV_SEL') odiv = a.ODIV = bin(val);
    else if (attr === 'DYN_DA_EN') {
      if (val === 'TRUE') {
        Object.assign(a, { DPSEL: 'DYN', DUTY: 0, PHASE: 0, PASEL: 'DISABLE' });
        a.OPDLY = bin(inattrs.CLKOUT_DLY_STEP) * 50;   // (steps of 50 ps)
        a.OSDLY = bin(inattrs.CLKOUTP_DLY_STEP) * 50;
      } else {
        a.OSDLY = 'DISABLE'; a.OPDLY = 'DISABLE';
        const phase = bin(inattrs.PSDA_SEL), duty = bin(inattrs.DUTYDA_SEL);
        a.PHASE = phase;
        a.DUTY = phase + duty < 16 ? phase + duty : phase + duty - 16;
      }
    } else if (attr === 'FCLKIN') {
      fclkin = parseFloat(val);
      if (!(fclkin >= 3 && fclkin <= freqs[0])) fclkin = 100.0;   // (gowin_pack says the frequency is out of range and takes 100 MHz)
    }
  }
  if (inattrs.DYN_IDIV_SEL === 'FALSE' && inattrs.DYN_FBDIV_SEL === 'FALSE' && inattrs.DYN_ODIV_SEL === 'FALSE') {
    // static: the dividers' frequencies checked now
    const clkout = fclkin * fbdiv / idiv;
    if (clkout <= freqs[2] || clkout > freqs[1]) throw new Error(`gowin_pack: CLKOUT = FCLKIN*(FBDIV_SEL+1)/(IDIV_SEL+1) = ${clkout}MHz not in range ${freqs[2]} - ${freqs[1]}MHz`);
    const pfd = fclkin / idiv;
    if (pfd < 3.0 || pfd > freqs[0]) throw new Error(`gowin_pack: PFD = FCLKIN/(IDIV_SEL+1) = ${pfd}MHz not in range 3.0 - ${freqs[0]}MHz`);
    const fvco = odiv * fclkin * fbdiv / idiv;
    if (fvco < freqs[4] || fvco > freqs[3]) throw new Error(`gowin_pack: VCO = FCLKIN*(FBDIV_SEL+1)*ODIV_SEL/(IDIV_SEL+1) = ${fvco}MHz not in range ${freqs[4]} - ${freqs[3]}MHz`);
  }
  const [fclkinIdx, icp, rIdx] = pllPump(device, fclkin / idiv, (odiv * fbdiv * fclkin) / idiv);
  // (a static output divider of 32, #11461: Gowin's tools set this for it alone, as Apicula's developers read in their bitstreams, a7ce2dd;
  // what it does is not documented; Apicula 0.32 leaves it out)
  if (odiv === 32 && inattrs.DYN_ODIV_SEL !== 'TRUE') a.SFTDLY = 1;
  a.ICPSEL = icp; a.LPR = `R${rIdx}`; a.FLDCOUNT = fclkinIdx;
  const fin = new Set();
  for (let i = 0; i < 16; i++) addAttrVal(db, 'PLL', fin, i, 0);
  for (const [attr, val] of Object.entries(a)) addAttrVal(db, 'PLL', fin, ATTRIDS.pll.ids[attr], typeof val === 'string' ? ATTRIDS.pll.vals[val] : val);
  return fin;
}

// the PLLA's parameters by default (gowin_pack's _default_plla_inattrs, named with A_ as plla_attr_rename names them; its dividers'
// 8s not binary: a PLLA without its MDIV_SEL or one of its ODIVn_SEL is refused, as gowin_pack fails on it), its internal attributes'
const n7 = f => Array.from({ length: 7 }, (_, i) => f(i));
const n4 = f => Array.from({ length: 4 }, (_, i) => f(i));
const PLLA_DEFAULTS = Object.fromEntries([
  ['FCLKIN', '100.00'], ['A_IDIV_SEL', '1'], ['A_FBDIV_SEL', '1'], ...n7(i => [`A_ODIV${i}_SEL`, '8']), ['A_MDIV_SEL', '8'],
  ['A_MDIV_FRAC_SEL', '0'], ['A_ODIV0_FRAC_SEL', '0'], ...n7(i => [`A_CLKOUT${i}_EN`, 'TRUE']), ['A_CLKFB_SEL', 'INTERNAL'],
  ...n4(i => [`A_CLKOUT${i}_DT_DIR`, '1']), ...n4(i => [`A_CLKOUT${i}_DT_STEP`, '0']), ...n7(i => [[`A_CLK${i}_IN_SEL`, '0'], [`A_CLK${i}_OUT_SEL`, '0']]).flat(),
  ['A_DYN_DPA_EN', 'FALSE'], ...n7(i => [[`A_CLKOUT${i}_PE_COARSE`, '0'], [`A_CLKOUT${i}_PE_FINE`, '0']]).flat(), ...n7(i => [`A_DYN_PE${i}_SEL`, 'FALSE']),
  ...n7(i => [`A_DE${i}_EN`, 'FALSE']), ['A_RESET_I_EN', 'FALSE'], ['A_RESET_O_EN', 'FALSE'], ['A_DYN_ICP_SEL', 'FALSE'], ['A_ICP_SEL', '0'],
  ['A_DYN_LPF_SEL', 'FALSE'], ['A_LPF_RES', '0'], ['A_LPF_CAP', '0'], ['A_SSC_EN', '0']]);
const PLLA_INTERNAL = {
  A_RESET_EN: 'TRUE', PWDEN: 'ENABLE', PDN: 'ENABLE', PLOCK: 'ENABLE', FLOCK: 'ENABLE', FLTOP: 'ENABLE', A_GMC_SEL: 15, A_CLKIN_SEL: 'CLKIN0',
  FLDCOUNT: 32, A_VR_EN: 'DISABLE', A_DYN_DPA_EN: 'FALSE', A_RESET_I_EN: 'FALSE', A_RESET_O_EN: 'FALSE', A_DYN_ICP_SEL: 'FALSE',
  A_DYN_LPF_SEL: 'FALSE', A_SSC_EN: 'FALSE', A_CLKFBOUT_PE_COARSE: 0, A_CLKFBOUT_PE_FINE: 0,
};
// the parameters set as they are, and those read as binary numbers
const PLLA_AS_IS = /^A_(CLKOUT\d_EN|DYN_PE\d_SEL|DE\d_EN)$/;
const PLLA_NUMBERS = new Set(['A_IDIV_SEL', 'A_FBDIV_SEL', 'A_MDIV_SEL', 'A_MDIV_FRAC_SEL', 'A_ODIV0_FRAC_SEL', ...n7(i => `A_ODIV${i}_SEL`),
  ...n4(i => [`A_CLKOUT${i}_DT_DIR`, `A_CLKOUT${i}_DT_STEP`]).flat(), ...n7(i => [`A_CLKIN${i}_SEL`, `A_CLKOUT${i}_SEL`]).flat(),
  ...n7(i => [`A_CLKOUT${i}_PE_COARSE`, `A_CLKOUT${i}_PE_FINE`]).flat()]);
// where an output's clock comes from (#11459, which gowin_pack 0.32 ignores): CLKn_OUT_SEL 1, the input clock itself; CLKn_IN_SEL 1, its
// divider's input the input clock, not the VCO (output 4's, two bits: 2 the input clock, 1 the cascade); 0 has no fuse
const PLLA_SELECT = /^A_CLK(\d)_(IN|OUT)_SEL$/;
export const PLLA_CASCADE = 'CASCADE';
const PLLA_INPUT = 'A_BYPASS';
/** A PLLA's select's value by its name ('CLK4_IN_SEL'), from its binary text: undefined for the VCO's divider. */
export function pllaSelect(name, val) {
  const n = binary(val, `A_${name}`), values = name === 'CLK4_IN_SEL' ? [undefined, PLLA_CASCADE, PLLA_INPUT] : [undefined, PLLA_INPUT];
  if (n >= values.length) throw new Error(`gowin_pack: the PLLA's ${name} = ${n} has no code`);
  return values[n];
}
// Python's int(val, 2): a binary number, or gowin_pack's ValueError
function binary(val, attr) {
  const v = String(val).trim();
  if (!/^[01]+$/.test(v)) throw new Error(`gowin_pack: the PLLA's ${attr.slice(2)} is ${v}, not a binary number (gowin_pack's defaults' 8s are not: give the PLLA its MDIV_SEL and every ODIVn_SEL)`);
  return parseInt(v, 2);
}

/** set_pll_attrs for the GW5A-25A's PLLA: its parameters (nextpnr's cell's) to the PLL table's attribute codes, its dividers static. */
export function pllaAttrs(db, parms) {
  const freqs = PERMITTED_FREQS['GW5A-25A'];
  const inattrs = Object.fromEntries(Object.entries(upper(parms)).map(([k, v]) => [k === 'FCLKIN' ? k : `A_${k}`, v]));
  for (const [k, v] of Object.entries(PLLA_DEFAULTS)) if (!(k in inattrs)) inattrs[k] = v;
  const a = { ...PLLA_INTERNAL };
  let fclkin, idiv, fbdiv, mdiv;
  for (const [attr, val] of Object.entries(inattrs)) {
    if (attr in a) a[attr] = val;
    if (PLLA_AS_IS.test(attr)) a[attr] = val;
    else if (attr === 'A_CLKFB_SEL') { if (val === 'INTERNAL') a[attr] = 'CLKFB2'; }
    else if (PLLA_NUMBERS.has(attr)) {
      a[attr] = binary(val, attr);
      if (attr === 'A_IDIV_SEL') idiv = a[attr];
      else if (attr === 'A_FBDIV_SEL') fbdiv = a[attr];
      else if (attr === 'A_MDIV_SEL') mdiv = a[attr];
    } else if (PLLA_SELECT.test(attr)) { const from = pllaSelect(attr.slice(2), val); if (from) a[attr] = from; }
    else if (attr === 'FCLKIN') {
      fclkin = parseFloat(val);
      if (!(fclkin >= 3 && fclkin <= freqs[0])) fclkin = 100.0;   // (gowin_pack says the frequency is out of range and takes 100 MHz)
    }
  }
  // (static only, its feedback internal)
  if (!idiv) throw new Error('gowin_pack: the PLLA\'s IDIV_SEL is 0 (gowin_pack divides by it)');
  const fpfd = fclkin / idiv, fvco = fpfd * fbdiv * mdiv;
  let [fclkinIdx, icp, rIdx] = pllPump('GW5A-25A', fpfd, fvco);
  a.KVCO = Math.floor(fclkinIdx / 16);
  if (fvco >= 1400.0) fclkinIdx++;
  a.A_ICP_SEL = icp; a.A_LPF_RES_SEL = `R${rIdx}`; a.FLDCOUNT = fclkinIdx;
  const fin = new Set();
  for (let i = 0; i < 16; i++) addAttrVal(db, 'PLL', fin, i, 0);
  for (const [attr, val] of Object.entries(a)) {
    if (!(attr in ATTRIDS.pll.ids) || (typeof val === 'string' && !(val in ATTRIDS.pll.vals))) throw new Error(`gowin_pack: the PLLA's ${attr} = ${val} has no code`);
    addAttrVal(db, 'PLL', fin, ATTRIDS.pll.ids[attr], typeof val === 'string' ? ATTRIDS.pll.vals[val] : val);
  }
  return fin;
}

/** The PLLA's slot (its fuses after the grid: 8 rows of 35 bits): extra_func's slot_idx of its cell (row, col from 0). */
export const PLLA_SLOT = { rows: 8, cols: 35, table: 1024 };

/** extra_pll_bels: the cells an rPLL takes beside its own (col from 1), RPLLB's: three on the GW1N-9C's side, one on the small GW1Ns. */
export function pllAuxCols(device, col) {
  if (['GW1N-9C', 'GW1N-9', 'GW2A-18', 'GW2A-18C'].includes(device)) { const dx = col > 28 ? -1 : 1; return [1, 2, 3].map(off => col + dx * off); }
  if (['GW1N-1', 'GW1NZ-1', 'GW1N-4'].includes(device)) return [col + 1];
  return [];
}

/** set_osc_attrs: an oscillator's (OSC, OSCZ, OSCF, OSCH, OSCW, OSCO) parameters to the OSC table's codes; its divider even. */
export function oscAttrs(db, typ, parms, device) {
  const a = {};
  for (const [p, val] of Object.entries(upper(parms))) {
    if (p === 'FREQ_DIV') {
      let fdiv = bin(val);
      // (the GW5A-25A's by 3: its code 0)
      if (fdiv % 2 === 1) {
        if (fdiv === 3 && device === 'GW5A-25A') fdiv = 0;
        else throw new Error(`gowin_pack: Divisor of ${typ} must be even`);
      }
      a.MCLKCIB = fdiv; a.MCLKCIB_EN = 'ENABLE';
    } else if (p === 'REGULATOR_EN' && bin(val) === 1) a.OSCREG = 'ENABLE';
  }
  if (typ !== 'OSCA') a.NORMAL = 'ENABLE';
  if (typ !== 'OSC' && typ !== 'OSCW') a.USERPOWER_SAVE = 'ENABLE';
  const fin = new Set();
  for (const [attr, val] of Object.entries(a)) addAttrVal(db, 'OSC', fin, ATTRIDS.osc.ids[attr], typeof val === 'string' ? ATTRIDS.osc.vals[val] : val);
  return fin;
}

/** The OSC table's codes of its power save on (the fuses an oscillator clears first). */
export function oscPowerSave(db) {
  const s = new Set();
  addAttrVal(db, 'OSC', s, ATTRIDS.osc.ids.POWER_SAVE, ATTRIDS.osc.vals.ENABLE);
  return s;
}
