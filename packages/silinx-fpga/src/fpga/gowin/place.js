// Silinx toolchain - gowin_pack's place (#2303), ported from Apicula's gowin_pack.py (YosysHQ/apicula, MIT) for the GW1N: each
// bel's fuses (LUTs, ALUs, flip-flops, the slices' shared attributes, distributed RAM, I/O buffers and their banks, block SRAMs,
// the DSPs, the rPLLs and oscillators: pll-osc.js, the I/O logic: iologic.js, the HCLK's dividers, DHCEN, DCS and DQCE: hclk.js),
// then the banks' I/O standards (differential, MIPI and I3C I/O among them), then the configuration pins' defaults (db.io_cfg).
// The primitives the GW1N-9C has not (PLLVR, PLLA, DLLDLY, EMCU, BUFS, ADC, the GW5A's) are refused by name (the GW1NZ-1's BANDGAP, #6984: no fuses). The GW5A-25A
// (#6642): its I/O (default LVCMOS33, a clock input through an HCLK, the fuses in another cell, the unused pins' pulls), the block
// SRAMs' initial values by block (pack.js), its PLLA (its fuses in a slot after the grid, ctx.slots) and OSCA (#7041), its other
// primitives refused (GW5A_PORTED).
import { ATTRIDS } from './attrids.js';
import { addAttrVal, setBits, shortvalFuses, longvalFuses, bankFuses, bankIoFuses, locBank } from './chipdb.js';
import { bsramAttrs, storeBsramInit } from './bsram-dsp.js';
import { placeDsp } from './dsp.js';
import { pllAttrs, pllaAttrs, PLLA_SLOT, oscAttrs, oscPowerSave } from './pll-osc.js';
import { IOLOGIC_TYPES, placeIologic } from './iologic.js';
import { hclkAttrs, dhcenFuses, dcsFuses, dqceFuses } from './hclk.js';
import { GW5A } from './gw5a.js';

const DEFAULT_IOSTD = { IBUF: 'LVCMOS18', OBUF: 'LVCMOS18', TBUF: 'LVCMOS18', IOBUF: 'LVCMOS18', TLVDS_IBUF: 'LVDS25', TLVDS_OBUF: 'LVDS25',
  TLVDS_TBUF: 'LVDS25', TLVDS_IOBUF: 'LVDS25', ELVDS_IBUF: 'LVCMOS33D', ELVDS_OBUF: 'LVCMOS33D', ELVDS_TBUF: 'LVCMOS33D', ELVDS_IOBUF: 'LVCMOS33D' };
const VCC_IOS = { LVCMOS10: '1.0', LVCMOS12: '1.2', LVCMOS15: '1.5', LVCMOS18: '1.8', LVCMOS25: '2.5', LVCMOS33: '3.3', LVDS25: '2.5', LVCMOS33D: '3.3',
  LVCMOS_D: '3.3', MIPI: '1.2', SSTL15: '1.5', SSTL18_I: '1.8', SSTL18_II: '1.8', SSTL25_I: '2.5', SSTL25_II: '2.5', SSTL33_I: '3.3', SSTL33_II: '3.3',
  SSTL15D: '1.5', SSTL18D_I: '1.8', SSTL18D_II: '1.8', SSTL25D_I: '2.5', SSTL25D_II: '2.5', SSTL33D_I: '3.3', SSTL33D_II: '3.3',
  // (Apicula's since 0.33, #11454)
  LVDS25E: '2.5', PCI33: '3.3', LVTTL33: '3.3', HSTL15: '1.5', HSTL15_I: '1.5', HSTL18_I: '1.8', HSTL18_II: '1.8', HSTL15D: '1.5', HSTL15D_I: '1.5', HSTL18D_I: '1.8',
  HSTL18D_II: '1.8', LVCMOS12D: '1.2', LVCMOS15D: '1.5', LVCMOS18D: '1.8', LVCMOS25D: '2.5', MINILVDS: '2.5', PPLVDS: '2.5', RSDS: '2.5', RSDS25: '2.5', RSDS25E: '2.5',
  BLVDS25: '2.5', BLVDS25E: '2.5', MLVDS25: '2.5', MLVDS25E: '2.5', LVPECL33: '3.3', LVPECL33E: '3.3' };
const INIT_IO_ATTRS = {
  // (an input's PCI clamp on, as Gowin's tools write it: #11835, Apicula's caeca08, off in its 0.32; PCI_CLAMP=OFF turns it off)
  IBUF: { PADDI: 'PADDI', HYSTERESIS: 'NONE', PULLMODE: 'UP', SLEWRATE: 'SLOW', DRIVE: '0', CLAMP: 'ON', OPENDRAIN: 'OFF', DIFFRESISTOR: 'OFF', VREF: 'OFF', LVDS_OUT: 'OFF' },
  OBUF: { ODMUX_1: '1', PULLMODE: 'UP', SLEWRATE: 'FAST', DRIVE: '8', HYSTERESIS: 'NONE', CLAMP: 'OFF', SINGLERESISTOR: 'OFF', BANK_VCCIO: '1.8', LVDS_OUT: 'OFF',
    DDR_DYNTERM: 'NA', TO: 'INV', OPENDRAIN: 'OFF' },
  TBUF: { ODMUX_1: 'UNKNOWN', PULLMODE: 'UP', SLEWRATE: 'FAST', DRIVE: '8', HYSTERESIS: 'NONE', CLAMP: 'OFF', SINGLERESISTOR: 'OFF', BANK_VCCIO: '1.8', LVDS_OUT: 'OFF',
    DDR_DYNTERM: 'NA', TO: 'INV', PERSISTENT: 'OFF', ODMUX: 'TRIMUX', OPENDRAIN: 'OFF' },
  IOBUF: { ODMUX_1: 'UNKNOWN', PULLMODE: 'UP', SLEWRATE: 'FAST', DRIVE: '8', HYSTERESIS: 'NONE', CLAMP: 'OFF', DIFFRESISTOR: 'OFF', SINGLERESISTOR: 'OFF', BANK_VCCIO: '1.8',
    LVDS_OUT: 'OFF', DDR_DYNTERM: 'NA', TO: 'INV', PERSISTENT: 'OFF', ODMUX: 'TRIMUX', PADDI: 'PADDI', OPENDRAIN: 'OFF' },
};
const IOSTD_ALIAS = [[['BLVDS25E'], 'BLVDS_E'], [['LVTTL33'], 'LVCMOS33'], [['LVCMOS12D', 'LVCMOS15D', 'LVCMOS18D', 'LVCMOS25D', 'LVCMOS33D'], 'LVCMOS_D'],
  [['HSTL15', 'HSTL18_I', 'HSTL18_II'], 'HSTL'], [['SSTL15', 'SSTL18_I', 'SSTL18_II', 'SSTL25_I', 'SSTL25_II', 'SSTL33_I', 'SSTL33_II'], 'SSTL'], [['MLVDS25E'], 'MLVDS_E'],
  [['SSTL15D', 'SSTL18D_I', 'SSTL18D_II', 'SSTL25D_I', 'SSTL25D_II', 'SSTL33D_I', 'SSTL33D_II'], 'SSTL_D'], [['HSTL15D', 'HSTL18D_I', 'HSTL18D_II'], 'HSTL_D'],
  [['RSDS'], 'RSDS25'], [['RSDS25E'], 'RSDS_E']];
// (the GW5A's: its buffers' standard LVCMOS33, their pull's strength medium and no clamp, as gowin_pack's main sets them)
const GW5_IOSTD = { ...DEFAULT_IOSTD, IBUF: 'LVCMOS33', OBUF: 'LVCMOS33', TBUF: 'LVCMOS33', IOBUF: 'LVCMOS33' };
const GW5_INIT_IO_ATTRS = Object.fromEntries(Object.entries(INIT_IO_ATTRS).map(([k, v]) => [k, { ...v, CLAMP: 'OFF', PULL_STRENGTH: 'MEDIUM' }]));
// the GW5A-25A's clock inputs on its bottom edge whose HCLK routing sets the fuses of another input too (gowin_pack's _hclk_io_pairs)
const HCLK_IO_PAIRS = new Map([['36,11', [36, 30]], ['36,25', [36, 32]], ['36,53', [36, 28]], ['36,74', [36, 90]]]);
// get_pullup_io: an unused configuration pin's pull (the GW5A's)
const NO_PULLUP = new Set([...Array.from({ length: 24 }, (_, i) => `D${String(i + 8).padStart(2, '0')}`), 'INITDLY0', 'INITDLY1']);
function pullupIo(cfg) {
  if (cfg.includes('TDO') || cfg.includes('DOUT')) return { TO: 'INV', ODMUX_1: '1', PULLMODE: 'UP' };
  if (cfg.includes('RDWR') || cfg.includes('RDWR_B') || cfg.includes('PUDC_B')) return { PADDI: 'PADDI', PULLMODE: 'DOWN' };
  return cfg.some(c => NO_PULLUP.has(c)) ? { PADDI: 'PADDI', PULLMODE: 'NONE' } : { PADDI: 'PADDI', PULLMODE: 'UP' };
}
// iob_is_connected_to_HCLK_GCLK: an input whose output's net is routed through an HCLK to a global clock
const hclkGclk = (ctx, connections) => !!connections?.O && Object.values(ctx.netnames).some(net => String(net.attributes?.ROUTING ?? '').includes('HCLK_GCLK')
  && connections.O.some(b => net.bits.includes(b)));
// an I/O buffer's fuses: in its own cell, or (the GW5A's) in the cell its bel names; the IOR3's B in its A's table
function iobFuseCell(ctx, row, col, iobIdx) {
  const { db } = ctx, t = db.tileAt(row, col);
  if (!GW5A.has(ctx.device)) return [row, col, t.get('ttyp'), iobIdx];
  const off = t.get('bels').get(`IOB${iobIdx}`).get('fuse_cell_offset');
  const [r, c] = off ? [row + off[0], col + off[1]] : [row, col];
  return [r, c, db.grid[r][c], row === 2 && col === 91 && iobIdx === 'B' ? 'A' : iobIdx];
}
const iostdAlias = s => IOSTD_ALIAS.find(([k]) => k.includes(s))?.[1] ?? s;
const REFINE = { SLEW_RATE: 'SLEWRATE', PULL_MODE: 'PULLMODE', OPEN_DRAIN: 'OPENDRAIN', PCI_CLAMP: 'CLAMP' };
const BSRAM_TYPES = new Set(['DP', 'SDP', 'SP', 'ROM']);
const DSP_TYPES = new Set(['MULTADDALU18X18', 'MULTALU36X18', 'MULTALU18X18', 'MULT36X36', 'MULT18X18', 'MULT9X9', 'PADD18', 'PADD9', 'ALU54D', 'MULT12X12', 'MULTALU27X18', 'MULTADDALU12X12']);
const UNSUPPORTED = /^(EMCU|BUFS|OSC|ADC|PLL|DLLDLY)/;
// the GW5A's primitives ported (#6642): the I/O buffers, the slices' (LUTs, flip-flops, ALUs, wide muxes), the block SRAMs, the global
// buffers and the configuration's; its PLLA and OSCA, its I/O logic, its clock dividers and DCS (#7041); its DSPs and distributed
// RAM have fuses of their own in gowin_pack.py, not ported: refused rather than written as the GW1N's (it has no DHCEN; a DQCE's
// fuses are its clock pip's, nextpnr routes none on it: refused too)
const GW5A_PORTED = /^(IOB|GSR|PINCFG|BUFG|MUX2_|DFF|LUT|ALU|DP$|SDP$|SP$|ROM$|BSRAM_AUX$|OSCA$|PLLA$|CLKDIV2?$|DCS$|IOLOGIC|ODDRC?$|IDDRC?$|OSER(4|8|10)$|IDES(4|8|10)$|OVIDEO$|IVIDEO$|MULT12X12$|MULTALU27X18$|MULTADDALU12X12$|DSP_AUX$)/;
const OSC_TYPES = new Set(['OSC', 'OSCZ', 'OSCF', 'OSCH', 'OSCW', 'OSCO', 'OSCA']);
// a MIPI input's B pin, in its aux cell
const MIPI_AUX = { A: { IO_TYPE: 'LVDS25', LPRX_A2: 'ENABLE', ODMUX: 'TRIMUX', OPENDRAIN: 'OFF', DIFFRESISTOR: 'OFF', BANK_VCCIO: '2.5' },
  B: { IO_TYPE: 'LVDS25', BANK_VCCIO: '2.5' } };
const bin = v => parseInt(v, 2);

function placeLut(ctx, t, tile, parms, num, row, col) {
  const lutmap = t.get('bels').get(`LUT${num}`).get('flags');
  let init = String(parms.INIT);
  init = init.length > 16 ? init.slice(-16) : init.repeat(Math.floor(16 / init.length));
  [...init].reverse().forEach((bit, i) => { if (bit === '0') setBits(tile, lutmap.get(i)); });
  slice(ctx, row, col, num >> 1);
}

function placeAlu(ctx, t, tile, parms, num, row, col) {
  const lutmap = t.get('bels').get(`LUT${num}`).get('flags'), alu = t.get('bels').get(`ALU${num}`);
  for (const bits of lutmap.values()) setBits(tile, bits, 0);
  if (parms.ALU_MODE === '0 ') parms.RAW_ALU_LUT = '0011000011001100';
  let bits;
  if ('RAW_ALU_LUT' in parms) {
    let init = parms.RAW_ALU_LUT;
    init = init.length > 16 ? init.slice(-16) : init.repeat(Math.floor(16 / init.length));
    bits = [];
    [...init].reverse().forEach((bit, i) => { if (bit === '0') bits.push(...lutmap.get(i)); });
  } else {
    const mode = String(parms.ALU_MODE), modes = alu.get('modes');
    bits = modes.has(mode) ? modes.get(mode) : modes.get(String(parseInt(mode, 2)));
  }
  setBits(tile, bits);
  const a = slice(ctx, row, col, num >> 1);
  a.MODE = 'ALU';
  a[`MODE_5A_${num % 2}`] = 'ALU';
  if ('CIN_NETTYPE' in parms) a.ALU_CIN_MUX = { VCC: 'ALU_5A_CIN_VCC', GND: 'ALU_5A_CIN_GND' }[parms.CIN_NETTYPE] || 'ALU_5A_CIN_COUT';
  else if (!('ALU_CIN_MUX' in a)) a.ALU_CIN_MUX = 'ALU_5A_CIN_COUT';
}

function placeDff(ctx, num, mode, row, col, isLatch) {
  const a = slice(ctx, row, col, num >> 1);
  a.REGMODE = isLatch ? 'LATCH' : 'FF';
  a.CEMUX_1 = 'UNKNOWN'; a.CEMUX_CE = 'SIG';
  a[`REG${num % 2}_REGSET`] = ['DFFR', 'DFFC', 'DFFNR', 'DFFNC', 'DFF', 'DFFN'].includes(mode) ? 'RESET' : 'SET';
  if (mode !== 'DFF' && mode !== 'DFFN') a.LSRONMUX = 'LSRMUX';
  a.CLKMUX_CLK = ['DFFN', 'DFFNR', 'DFFNC', 'DFFNP', 'DFFNS'].includes(mode) ? 'INV' : 'SIG';
  if (['DFFNC', 'DFFNP', 'DFFC', 'DFFP'].includes(mode)) a.SRMODE = 'ASYNC';
}

// slice_attrvals: the attributes a slice's LUTs, ALUs, flip-flops and RAM share, set once they are all known
function slice(ctx, row, col, idx) {
  const k = `${row},${col},${idx}`;
  if (!ctx.slices.has(k)) ctx.slices.set(k, {});
  return ctx.slices.get(k);
}

/** set_slice_fuses: each slice's shared attributes' fuses. */
export function sliceFuses(ctx) {
  const { db } = ctx;
  for (const [k, a] of ctx.slices) {
    const [row, col, num] = k.split(',').map(Number);
    if (a.MODE === 'SSRAM') { a.REG0_REGSET = 'UNKNOWN'; a.REG1_REGSET = 'UNKNOWN'; }
    else if (!('REGMODE' in a)) { a.LSRONMUX = '0'; a.CLKMUX_1 = '1'; }
    if (!('REG0_REGSET' in a)) a.REG0_REGSET = 'RESET';
    if (!('REG1_REGSET' in a)) a.REG1_REGSET = 'RESET';
    if (num === 0 && !('ALU_CIN_MUX' in a)) a.ALU_CIN_MUX = 'ALU_5A_CIN_COUT';
    const av = new Set();
    for (const [attr, v] of Object.entries(a)) addAttrVal(db, 'SLICE', av, ATTRIDS.cls.ids[attr], ATTRIDS.cls.vals[v]);
    const ttyp = db.grid[row - 1][col - 1];
    if (db.shortval.get(ttyp)?.has(`CLS${num}`)) setBits(ctx.tilemap.get(`${row - 1},${col - 1}`), shortvalFuses(db, ttyp, av, `CLS${num}`));
  }
}

// an I/O buffer: its bank, its mode and attributes, set after every bel is placed (ctx.ioBels); a differential pair's on its
// P pin (its N pin's cell skipped), a MIPI input's on its A pin
function placeIob(ctx, t, parms, attrs, num, row, col, name, cell) {
  const { db } = ctx;
  let edge = 'T', idx = col;
  if (row === db.rows) edge = 'B';
  else if (col === 1) { edge = 'L'; idx = row; } else if (col === db.cols) { edge = 'R'; idx = row; }
  const belName = `IO${edge}${idx}${num}`, iob = t.get('bels').get(`IOB${num}`);
  if ('MIPI_IBUF' in parms && num === 'B') return;
  let mode;
  if ('DIFF' in parms) {
    if (parms.DIFF === 'N') return;
    const fail = why => { throw new Error(`gowin_pack: Cannot place ${name} at ${belName} - ${why}`); };
    if (!iob.get('is_diff')) fail('not a diff pin');
    if (!iob.get('is_diff_p')) fail('not a P pin');
    mode = parms.DIFF_TYPE;
    if (iob.get('is_true_lvds') && mode[0] !== 'T') fail('it is a true lvds pin');
    if (!iob.get('is_true_lvds') && mode[0] === 'T') fail('it is an emulated lvds pin');
    if (mode === 'TLVDS_IBUF_ADC') throw new Error(`gowin_pack: the primitive ADC's input (${name}) is not supported yet`);
  } else if (bin(parms.ENABLE_USED)) mode = bin(parms.INPUT_USED) ? 'IOBUF' : 'TBUF';
  else if (bin(parms.INPUT_USED)) mode = 'IBUF';
  else if (bin(parms.OUTPUT_USED)) mode = 'OBUF';
  else throw new Error('gowin_pack: IOB has no in or output');
  let bank;
  try { bank = locBank(db, row - 1, col - 1); } catch (e) {
    if (e.pinless) throw new Error(`gowin_pack: IO${edge}${idx}${num} is not allowed for a given package`);
    throw e;
  }
  if (!ctx.banks.has(bank)) ctx.banks.set(bank, { iostd: null });
  const flags = { mode, mipi: 'MIPI_OBUF' in parms || 'MIPI_IBUF' in parms, ...Object.fromEntries(Object.entries(parms).filter(([p]) => p.startsWith('NET_'))) };
  if (bin(parms.IOLOGIC_IOB || '0')) flags.USED_BY_IOLOGIC = true;
  const desc = { pos: [row - 1, col - 1, num], attrs: {}, flags };
  if (!ctx.ioBels.has(bank)) ctx.ioBels.set(bank, new Map());
  ctx.ioBels.get(bank).set(belName, desc);
  const gw5 = GW5A.has(ctx.device);
  let iostd = (gw5 ? GW5_IOSTD : DEFAULT_IOSTD)[mode];
  if (!iostd) throw new Error(`gowin_pack: no default I/O standard for ${mode} (${name})`);
  for (const flag of Object.keys(attrs)) {
    const nv = flag.split('=');
    if (nv.length < 2 || flag[0] !== '&') continue;
    // (gowin_pack.py's _iostd_alias.get(name, name): its keys are sets, so the name itself)
    if (nv[0] === '&IO_TYPE') iostd = nv[1];
    else desc.attrs[nv[0].slice(1)] = nv[1];
  }
  desc.attrs.IO_TYPE = iostd;
  if ('DIFF' in parms && 'MIPI_OBUF' in parms) desc.attrs.MIPI = 'ENABLE';
  if ('I3C_IOBUF' in parms) desc.attrs.I3C_IOBUF = 'ENABLE';
  // (the GW5A-25A: an input that feeds a clock through an HCLK; some of them set the fuses of another input of the edge too)
  if (ctx.device === 'GW5A-25A' && hclkGclk(ctx, cell?.connections)) {
    const pair = HCLK_IO_PAIRS.get(`${row - 1},${col - 1}`);
    if (pair) ctx.ioBels.get(bank).set(`${belName}$pair`, { pos: [...pair, 'A'], attrs: { IO_TYPE: iostd }, flags: { ...flags, HCLK_PAIR: true } });
    flags.HCLK = true;
  }
}

const IN_MODES = new Set(['IBUF', 'IOBUF', 'TLVDS_IBUF', 'TLVDS_IOBUF', 'ELVDS_IBUF', 'ELVDS_IOBUF']);
const OUT_MODES = new Set(['OBUF', 'TBUF', 'IOBUF', 'TLVDS_OBUF', 'TLVDS_IOBUF', 'TLVDS_TBUF', 'ELVDS_OBUF', 'ELVDS_TBUF', 'ELVDS_IOBUF']);
const DIFF_IN = new Set(['TLVDS_IBUF', 'ELVDS_IBUF']);
const TLVDS_OUT = new Set(['TLVDS_OBUF', 'TLVDS_TBUF', 'TLVDS_IOBUF']), ELVDS_OUT = new Set(['ELVDS_OBUF', 'ELVDS_TBUF', 'ELVDS_IOBUF']);

// an I/O buffer's attributes, and its differential pair's B pin's ([a, b]: b empty for a single pin)
function iobAttrs(ctx, iob, inBank) {
  const { mode } = iob.flags, [row] = iob.pos;
  let base = mode, lvds = null;
  if (mode.startsWith('TLVDS_') || mode.startsWith('ELVDS_')) { base = mode.slice(6); lvds = { HYSTERESIS: 'NA', PULLMODE: 'NONE', OPENDRAIN: 'OFF', CLAMP: 'OFF' }; }
  const io = { ...(GW5A.has(ctx.device) ? GW5_INIT_IO_ATTRS : INIT_IO_ATTRS)[base], ...lvds };
  // (a constant output enable takes special fuses)
  if (mode !== 'IBUF' && !DIFF_IN.has(mode)) {
    if ('NET_OEN' in iob.flags) {
      if (iob.flags.NET_OEN === 'GND') io.TRIMUX_PADDT = 'SIG';
      else if (iob.flags.NET_OEN === 'VCC') io.ODMUX_1 = '0';
      else { io.TRIMUX_PADDT = 'SIG'; io.TO = 'SIG'; }
    } else io.ODMUX_1 = '1';
  }
  for (const [k, v] of Object.entries(iob.attrs)) io[REFINE[k] || k] = v;
  io.BANK_VCCIO = inBank.BANK_VCCIO;
  if (TLVDS_OUT.has(mode)) Object.assign(io, { LVDS_OUT: 'ON', ODMUX_1: 'UNKNOWN', ODMUX: 'TRIMUX', SLEWRATE: 'FAST', PERSISTENT: 'OFF', DRIVE: '0', DIFFRESISTOR: 'OFF' });
  else if (ELVDS_OUT.has(mode)) {
    Object.assign(io, { ODMUX_1: 'UNKNOWN', ODMUX: 'TRIMUX', PERSISTENT: 'OFF', DIFFRESISTOR: 'OFF' });
    io.IO_TYPE = iostdAlias(io.IO_TYPE);
  }
  if (DIFF_IN.has(mode)) { io.ODMUX_1 = 'UNKNOWN'; delete io.BANK_VCCIO; }
  if (io.IO_TYPE === 'MIPI') {
    io.LPRX_A1 = 'ENABLE'; delete io.SLEWRATE; delete io.BANK_VCCIO;
    Object.assign(io, { PULLMODE: 'NONE', LVDS_ON: 'ENABLE', IOBUF_MIPI_LP: 'ENABLE' });
  }
  if ('I3C_IOBUF' in io) {
    delete io.I3C_IOBUF;
    Object.assign(io, { PULLMODE: 'NONE', OPENDRAIN: 'OFF', OD: 'ENABLE', DIFFRESISTOR: 'NA', SINGLERESISTOR: 'NA', DRIVE: '16' });
  }
  if (ctx.device === 'GW1N-1' && row + 1 === 5 && base === 'OBUF') io.TO = 'UNKNOWN';
  // (each buffer's drive its own, #11455: Apicula 0.32's gowin_pack drops them all when the last cell it placed is an LVDS buffer)
  let b = {};
  if (io.IO_TYPE === 'MIPI') {
    io.IO_TYPE = 'LVDS25';
    b = { IO_TYPE: 'LVDS25', PULLMODE: 'NONE', OPENDRAIN: 'OFF', IOBUF_MIPI_LP: 'ENABLE', PERSISTENT: 'OFF' };
  }
  if (TLVDS_OUT.has(mode)) b = { ...io };
  else if (DIFF_IN.has(mode)) {
    b = { ...io };
    if (mode === 'ELVDS_IBUF') { io.PULLMODE = 'UP'; b.PULLMODE = 'NONE'; }
    b.IO_TYPE = io.IO_TYPE ?? 'UNKNOWN';
    b.DIFFRESISTOR = io.DIFFRESISTOR ?? 'OFF';
  } else if (ELVDS_OUT.has(mode)) {
    if (mode === 'ELVDS_IOBUF') { io.PULLMODE = 'UP'; b.PULLMODE = 'UP'; }
    b = { ...io };
  }
  return [io, b, lvds];
}

// a drive asked for that the pin has no fuses for at its standard, refused, never written as none, which is another drive: 24 mA at LVCMOS33 on the
// GW5A (#11466) and on some of the GW1N's pins (#11472: the drives are each tile type's own). A pin whose table has no drives takes any.
function knownDrive({ db, device }, name, { IO_TYPE, DRIVE }, ttyp, table) {
  const codeOf = (k, v) => db.logicinfo.get('IOB').get(`${ATTRIDS.iob.ids[k]},${ATTRIDS.iob.vals[v]}`), std = codeOf('IO_TYPE', iostdAlias(IO_TYPE));
  const records = [...db.longval.get(ttyp).get(table).keys()].map(k => k.split(',').map(Number)).filter(k => k.includes(std));
  const has = ['2', '4', '6', '8', '12', '16', '20', '24'].filter(d => records.some(k => k.includes(codeOf('DRIVE', d))));
  if (has.length && !has.includes(DRIVE)) throw new Error(`gowin_pack: ${name}: the ${device}${GW5A.has(device) ? '' : "'s pin"} has no DRIVE=${DRIVE} at ${IO_TYPE}: ${has.join(', ')} (mA)`);
}

// A bank's voltage and standard, from its buffers, and its LVDS outputs' standards (#11454, Apicula's 81d10fd, as its developers measured
// Gowin's tools; its 0.32 wrote 1.2 V for some LVDS outputs): the outputs' that are no pair, all at one voltage; else the LVDS outputs',
// 1.2 V for MIPI's; with inputs alone 1.2 V, the GW5A's 3.3 V. An LVDS output takes its bank's voltage or less.
function bankStandard(ctx, bank, ios) {
  let single = null;
  const pairs = [];
  for (const [name, iob] of ios) {
    const { mode, mipi } = iob.flags, std = iob.attrs.IO_TYPE, volts = VCC_IOS[std], pair = /^[TE]LVDS_/.test(mode);
    // (a differential pair cannot be on a simplified row)
    if (pair && ctx.db.simplio_rows.includes(iob.pos[0])) throw new Error(`gowin_pack: Differential IO cant be placed at special row ${iob.pos[0]}`);
    if (IN_MODES.has(mode)) {
      iob.attrs.IO_TYPE = iostdAlias(std);
      if ((iob.attrs.SINGLERESISTOR ?? 'OFF') !== 'OFF') iob.attrs.DDR_DYNTERM = 'ON';
    }
    if (!OUT_MODES.has(mode)) continue;
    if ('BANK_VCCIO' in iob.attrs && iob.attrs.BANK_VCCIO !== volts) throw new Error(`gowin_pack: Conflict bank VCC at ${name}.`);
    if (pair) pairs.push({ name, std, mipi, volts: mipi ? '1.2' : volts });
    else if (!single) single = { name, std, volts };
    else if (single.volts !== volts) throw new Error(`gowin_pack: Different IO standard for bank ${bank}: ${single.name} sets ${single.std}, ${name} sets ${std}.`);
  }
  const most = pairs.reduce((m, p) => (!m || Number(p.volts) > Number(m.volts) ? p : m), null);
  if (single && most && !most.mipi && Number(most.volts) > Number(single.volts)) {
    throw new Error(`gowin_pack: bank ${bank} is at ${single.volts} V, its output ${single.name}'s (${single.std}), and its LVDS output ${most.name} needs ${most.volts} V: `
      + `set IO_TYPE=LVCMOS${most.volts.replace('.', '')} on the bank's other outputs, or move them to another bank`);
  }
  const vccio = (single ?? most)?.volts ?? (GW5A.has(ctx.device) ? '3.3' : '1.2');
  return { vccio, iostd: single?.std ?? `LVCMOS${vccio.replace('.', '')}`, lvds: pairs.filter(p => !p.mipi).map(p => iostdAlias(p.std)) };
}

/** The I/O banks' standards and the I/O buffers' fuses; then the configuration pins' (place's last part). */
function ioBanks(ctx) {
  const { db } = ctx;
  let inBank = {};
  for (const [bank, ios] of ctx.ioBels) {
    const standard = bankStandard(ctx, bank, ios);
    inBank = { BANK_VCCIO: standard.vccio };
    Object.assign(ctx.banks.get(bank), standard);
    for (const [name, iob] of ios) {
      const [row, col, idx] = iob.pos, gw5 = GW5A.has(ctx.device);
      const [io, b, lvds] = iobAttrs(ctx, iob, inBank);
      const base = iob.flags.mode.replace(/^[TE]LVDS_/, '');
      for (const [iobIdx, atr] of [[idx, io], ['B', b]]) {
        const ioAttrs = new Set();
        for (const [k, v] of Object.entries(atr)) {
          if (!(k in ATTRIDS.iob.ids)) continue;   // (gowin_pack prints "XXX IO: add … key handle")
          addAttrVal(db, 'IOB', ioAttrs, ATTRIDS.iob.ids[k], need(ATTRIDS.iob.vals, v, k));
          if (k === 'LVDS_OUT' && v !== 'ENABLE' && v !== 'ON' && !gw5) continue;
          if (k === 'IO_TYPE' && k in inBank && inBank[k].startsWith('LVDS')) continue;
          inBank[k] = v;
        }
        if (gw5) {
          // (an output's tristate mux; an HCLK clock input's, and its pair's, own code)
          if (['OBUF', 'IOBUF', 'TBUF'].includes(base)) addAttrVal(db, 'IOB', ioAttrs, ATTRIDS.iob.ids.IOB_UNKNOWN51, ATTRIDS.iob.vals.TRIMUX);
          else if (base === 'IBUF' && iob.flags.HCLK) addAttrVal(db, 'IOB', ioAttrs, ATTRIDS.iob.ids.IOB_UNKNOWN67, ATTRIDS.iob.vals.UNKNOWN263);
          else if (base === 'IBUF' && iob.flags.HCLK_PAIR) addAttrVal(db, 'IOB', ioAttrs, ATTRIDS.iob.ids.IOB_UNKNOWN67, ATTRIDS.iob.vals.UNKNOWN266);
        }
        const [fr, fc, fttyp, fidx] = iobFuseCell(ctx, row, col, iobIdx);
        if (iob.attrs.DRIVE && ['OBUF', 'IOBUF', 'TBUF'].includes(iob.flags.mode)) knownDrive(ctx, name, atr, fttyp, `IOB${fidx}`);
        setBits(ctx.tilemap.get(`${fr},${fc}`), longvalFuses(db, fttyp, ioAttrs, `IOB${fidx}`));
        if (idx === 'B' || !lvds) break;
      }
    }
    const [brow, bcol] = db.bankTiles.get(bank);
    const bankAttrs = new Set();
    for (const [k, v] of Object.entries(inBank)) {
      if (k in ATTRIDS.iob.ids && ['BANK_VCCIO', 'IO_TYPE', 'LVDS_OUT', 'DRIVE', 'OPENDRAIN', 'PULL_STRENGTH'].includes(k)) addAttrVal(db, 'IOB', bankAttrs, ATTRIDS.iob.ids[k], need(ATTRIDS.iob.vals, v, k));
    }
    // (each LVDS output's standard in the bank's fuses, whatever buffer comes last)
    for (const std of standard.lvds) addAttrVal(db, 'IOB', bankAttrs, ATTRIDS.iob.ids.IO_TYPE, need(ATTRIDS.iob.vals, std, 'IO_TYPE'));
    const ttyp = db.tileAt(brow, bcol).get('ttyp');
    setBits(ctx.tilemap.get(`${brow},${bcol}`), [...bankFuses(db, ttyp, bankAttrs, 'BANK', bank), ...bankIoFuses(db, ttyp, bankAttrs)]);
  }
  // the pins of the configuration (db.io_cfg) the design does not use: their bank's standard; a bank no I/O uses at 1.8 V
  // (the used ones, a differential pair's B too, have their own fuses alone, #11460, #11466: Apicula 0.32's gowin_pack adds an unused pin's;
  // the GW5A's other input that an HCLK's clock input sets fuses of is no pin the design uses)
  const used = new Set();
  for (const ios of ctx.ioBels.values()) for (const { pos: [row, col, idx], flags } of ios.values()) {
    if (flags.HCLK_PAIR) continue;
    used.add(`${row},${col},${idx}`);
    if (/^[TE]LVDS_/.test(flags.mode)) used.add(`${row},${col},B`);
  }
  for (const [bel, cfg] of db.io_cfg) {
    const bank = db.pin_bank.get(bel);
    if (bank === undefined) {
      if (cfg.length) throw new Error(`gowin_pack: Pin ${bel} with alt configurstions ${cfg} has no bank.`);
      continue;
    }
    const gw5 = GW5A.has(ctx.device);
    if (!ctx.banks.has(bank)) {
      const ioStd = gw5 ? 'LVCMOS33' : 'LVCMOS18';
      ctx.banks.set(bank, { iostd: ioStd, vccio: VCC_IOS[ioStd] });
      const [brow, bcol] = db.bankTiles.get(bank);
      const bankAttrs = new Set();
      // (gowin_pack.py adds the bank's VCCIO once for each attribute of the last bank's: none when it had none)
      for (const k of Object.keys(inBank)) if (k in ATTRIDS.iob.ids) addAttrVal(db, 'IOB', bankAttrs, ATTRIDS.iob.ids.BANK_VCCIO, ATTRIDS.iob.vals[VCC_IOS[ioStd]]);
      const ttyp = db.tileAt(brow, bcol).get('ttyp');
      setBits(ctx.tilemap.get(`${brow},${bcol}`), [...bankFuses(db, ttyp, bankAttrs, 'BANK', bank), ...bankIoFuses(db, ttyp, bankAttrs)]);
    }
    const { iostd: ioStd, vccio } = ctx.banks.get(bank);
    const attrs = { IO_TYPE: ioStd, BANK_VCCIO: vccio };
    if (gw5) {
      const drive = ioStd === 'LVCMOS10' ? '4' : '8';
      Object.assign(attrs, { OPENDRAIN: 'OFF', DRIVE: drive, DRIVE_LEVEL: drive }, pullupIo(cfg));
    }
    const side = bel[2], num = Number(bel.slice(3, -1)), iobIdx = bel.at(-1);
    const [row, col] = { T: [0, num - 1], B: [db.rows - 1, num - 1], L: [num - 1, 0], R: [num - 1, db.cols - 1] }[side];
    const t = db.tileAt(row, col);
    if (!t.get('bels').has(`IOB${iobIdx}`) || used.has(`${row},${col},${iobIdx}`)) continue;
    const ioAttrs = new Set();
    for (const [k, v] of Object.entries(attrs)) addAttrVal(db, 'IOB', ioAttrs, ATTRIDS.iob.ids[k], need(ATTRIDS.iob.vals, v, k));
    // (the GW5A's IOR3: its B pin's cell has none of its own)
    if (gw5 && row === 3 && col === 91) continue;
    const [fr, fc, fttyp, fidx] = iobFuseCell(ctx, row, col, iobIdx);
    setBits(ctx.tilemap.get(`${fr},${fc}`), longvalFuses(db, fttyp, ioAttrs, `IOB${fidx}`));
  }
}
const need = (o, k, what) => { if (!(k in o)) throw new Error(`gowin_pack: no code for ${what}=${k}`); return o[k]; };

/** place: every bel's fuses, then the slices', the banks' and the configuration pins'. bels: get_bels' tuples. */
export function place(ctx, bels) {
  const { db } = ctx;
  for (const b of bels) {
    let { typ, num } = b;
    const { row, col, parms, attrs, cell } = b;
    const t = db.tileAt(row - 1, col - 1), tile = ctx.tilemap.get(`${row - 1},${col - 1}`);
    if (['IBUF', 'OBUF', 'TBUF', 'IOBUF'].includes(typ)) {
      const [o, i, e] = { IBUF: '010', TBUF: '101', IOBUF: '111', OBUF: '100' }[typ];
      parms.OUTPUT_USED = o; parms.INPUT_USED = i; parms.ENABLE_USED = e;
      typ = 'IOB';
    }
    if (GW5A.has(ctx.device) && !GW5A_PORTED.test(typ)) throw new Error(`gowin_pack: the primitive ${typ} (${b.name}) is not supported on the ${ctx.device} yet`);
    if (IOLOGIC_TYPES.has(typ)) { placeIologic(ctx, ctx.cells, b); continue; }
    // (no fuses of their own: the user flash, the MIPI pins' cells; the I2C and SSPI pins' configuration, as gowin_pack's defaults)
    if (typ === 'GSR' || typ.startsWith('MUX2_') || typ.startsWith('FLASH') || typ.startsWith('MIPI_OBUF') || (typ.startsWith('MIPI_IBUF') && !typ.startsWith('MIPI_IBUF_AUX'))) continue;
    if (typ === 'PINCFG') {
      if (!!ctx.opts.i2c !== ('I2C' in parms)) throw new Error(' i2c_as_gpio has conflicting settings in nexpnr and gowin_pack.');
      if (!!ctx.opts.sspi !== ('SSPI' in parms)) throw new Error(' sspi_as_gpio has conflicting settings in nexpnr and gowin_pack.');
      continue;
    }
    if (typ.startsWith('MIPI_IBUF_AUX')) {
      for (const [idx, attrsOf] of Object.entries(MIPI_AUX)) {
        const a = new Set();
        for (const [k, v] of Object.entries(attrsOf)) addAttrVal(db, 'IOB', a, ATTRIDS.iob.ids[k], ATTRIDS.iob.vals[v]);
        setBits(tile, longvalFuses(db, t.get('ttyp'), a, `IOB${idx}`));
      }
      continue;
    }
    if (typ === 'DHCEN') {
      if (!('DHCEN_USED' in attrs)) continue;
      const [, wire, , side] = db.extra_func.get(`${row - 1},${col - 1}`).get('dhcen')[Number(num)].get('pip');
      dhcenFuses(ctx, wire, side);
      continue;
    }
    if (typ.startsWith('CLKDIV')) { setBits(tile, shortvalFuses(db, t.get('ttyp'), hclkAttrs(db, ctx.device, parms, num, typ, b.name), 'HCLK')); continue; }
    if (typ === 'DQCE') { dqceFuses(ctx, b.name, attrs); continue; }
    if (typ === 'DCS') { dcsFuses(ctx, row - 1, col - 1, num, attrs); continue; }
    if (typ.startsWith('RPLL')) {
      // (an rPLL's own cell and its RPLLB's: the PLL table of those that have one)
      if (db.shortval.get(t.get('ttyp'))?.has('PLL')) setBits(tile, shortvalFuses(db, t.get('ttyp'), pllAttrs(db, ctx.device, parms), 'PLL'));
      continue;
    }
    if (OSC_TYPES.has(typ)) {
      if (ctx.device === 'GW1NZ-1') throw new Error(`gowin_pack: the oscillator of the GW1NZ-1 is not supported yet (${b.name})`);
      setBits(tile, shortvalFuses(db, t.get('ttyp'), oscPowerSave(db), 'OSC'), 0);   // (its power save's fuses cleared)
      const osc = oscAttrs(db, typ, parms, ctx.device);
      if (!GW5A.has(ctx.device)) setBits(tile, shortvalFuses(db, t.get('ttyp'), osc, 'OSC'));
      // (the GW5A's: in every cell of the oscillator's, extra_func's osc and osc_fuses_only)
      else for (const [rc, desc] of db.extra_func) {
        if (!desc.has('osc') && !desc.has('osc_fuses_only')) continue;
        const [r, c] = rc.split(',').map(Number);
        setBits(ctx.tilemap.get(rc), shortvalFuses(db, db.grid[r][c], osc, 'OSC'));
      }
      continue;
    }
    if (typ === 'PLLA' && GW5A.has(ctx.device)) {
      // (the GW5A's PLL: its fuses in its slot, after the grid; the slots in the order their PLLs are placed)
      const idx = db.extra_func.get(`${row - 1},${col - 1}`).get('pll').get('slot_idx');
      if (!ctx.slots.has(idx)) ctx.slots.set(idx, { w: PLLA_SLOT.cols, h: PLLA_SLOT.rows, bits: new Uint8Array(PLLA_SLOT.cols * PLLA_SLOT.rows) });
      setBits(ctx.slots.get(idx), shortvalFuses(db, PLLA_SLOT.table, pllaAttrs(db, parms), 'PLL'));
      continue;
    }
    if (typ.startsWith('BUFG')) continue;   // (a global buffer: no fuses of its own, the GW2A's clock)
    if (typ === 'BANDGAP') continue;   // (the GW1NZ-1's, which nextpnr adds: no fuses of its own in gowin_pack, #6984)
    if (UNSUPPORTED.test(typ)) throw new Error(`gowin_pack: the primitive ${typ} (${b.name}) is not supported yet`);
    if (typ.startsWith('DFF')) {
      placeDff(ctx, Number(num), typ.replace(/^E+|E+$/g, ''), row, col, attrs.LATCH === '00000000000000000000000000000001');
    }
    else if (typ.startsWith('LUT')) placeLut(ctx, t, tile, parms, Number(num), row, col);
    else if (typ.slice(0, 3) === 'IOB') placeIob(ctx, t, parms, attrs, num, row, col, b.name, cell);
    else if (typ.startsWith('RAM16SDP') || typ === 'RAMW') {
      for (let i = 0; i < 4; i++) slice(ctx, row, col, i).MODE = 'SSRAM';
      Object.assign(slice(ctx, row, col, 2), { LSRONMUX: 'LSRMUX', LSR_MUX_LSR: 'INV', CLKMUX_1: 'UNKNOWN', CLKMUX_CLK: 'SIG' });
    } else if (BSRAM_TYPES.has(typ) || typ === 'BSRAM_AUX') {
      if (typ === 'BSRAM_AUX') typ = cell.type;
      // (the GW5A's initial values written once every block is known: their order, gowin_pack's gw5a_bsrams)
      else if (GW5A.has(ctx.device)) ctx.gw5Bsrams.push({ col: col - 1, row: row - 1, typ, parms, attrs });
      else storeBsramInit(ctx, row - 1, col - 1, typ, parms, attrs);
      setBits(tile, shortvalFuses(db, t.get('ttyp'), bsramAttrs(ctx, cell, typ, parms), `BSRAM_${typ}`));
    } else if (DSP_TYPES.has(typ) || typ === 'DSP_AUX') {
      if (typ === 'DSP_AUX') typ = cell.type;
      placeDsp(ctx, t, tile, typ, parms, num, attrs);
    } else if (typ.startsWith('ALU')) placeAlu(ctx, t, tile, parms, Number(num), row, col);
    else throw new Error(`gowin_pack: unknown type ${typ} (${b.name})`);
  }
  ioBanks(ctx);
}
