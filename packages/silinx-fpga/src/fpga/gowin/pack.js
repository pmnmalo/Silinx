// Silinx toolchain - the Gowin's bitstream writer (#2303): Apicula's gowin_pack (YosysHQ/apicula, MIT, Copyright (c) 2019
// Pepijn de Vos) ported to JavaScript for the GW1N, byte for byte (test/gowin-pack.test.js: its .fs on the examples;
// test/gowin-pll-osc.test.js: the rPLL and the oscillator). From nextpnr-himbaechel-gowin's routed netlist and the device's
// chip database (chipdb.js): the routing's fuses, the isolated segments, the GSR and configuration, each bel's (place.js), the
// dual-mode pins', the constant ones, then the fuses' bitmap with its checksum, and the .fs text: header, the rows with their
// CRC, the slots (the GW5A's PLLs', #7041), the block SRAMs' initial values, footer. Isomorphic: gowinPack(netlist, db, device) -> the .fs text.
import { ATTRIDS } from './attrids.js';
import { addAttrVal, setBits, shortvalFuses, tileMap, fuseBitmap } from './chipdb.js';
import { place, sliceFuses } from './place.js';
import { pllAuxCols } from './pll-osc.js';
import { storeBsramInit } from './bsram-dsp.js';
import { GW5A, isClockPip, setClockFuses, ihclkGates } from './gw5a.js';

const BEL = /^X(\d+)Y(\d+)\/(?:GSR|LUT|DFF|IOB|MUX|ALU|ODDR|OSC[ZFHWOA]?|BUF[GS]|RAM16SDP4|RAM16SDP2|RAM16SDP1|PLL|IOLOGIC|CLKDIV2|CLKDIV|BSRAM|ALU|MULTALU18X18|MULTALU27X18|MULTALU36X18|MULTADDALU18X18|MULTADDALU12X12|MULT36X36|MULT18X18|MULT12X12|MULT9X9|PADD18|PADD9|BANDGAP|DQCE|DCS|USERFLASH|EMCU|DHCEN|MIPI_OBUF|MIPI_IBUF|DLLDLY|PINCFG|PLLA|ADC)(\w*)/;
const BSRAM_TYPES = new Set(['DP', 'SDP', 'SP', 'ROM']);
const DSP_TYPES = new Set(['ALU54D', 'MULT36X36', 'MULTALU36X18', 'MULTADDALU18X18', 'MULTALU18X18', 'MULT18X18', 'MULT9X9', 'PADD18', 'PADD9', 'MULT12X12', 'MULTALU27X18', 'MULTADDALU12X12']);

/** get_bels: the cells placed on bels, as { typ, row, col, num, parms, attrs, name, cell } (row, col from 1), with the aux bels
 *  of the rPLLs, CLKDIVs, block SRAMs, DSPs and MIPI inputs; a differential buffer's cells last (they take their bank's standard). */
function* bels(top, device) {
  const later = [];
  for (const [name, cell] of Object.entries(top.cells)) {
    if (cell.type.startsWith('DUMMY_') || cell.type === 'OSER16' || cell.type === 'IDES16' || !('NEXTPNR_BEL' in cell.attributes)) continue;
    const bel = cell.attributes.NEXTPNR_BEL;
    if (bel === 'VCC' || bel === 'GND' || bel.endsWith('/GND') || bel.endsWith('/VCC')) continue;
    const m = BEL.exec(bel);
    if (!m) throw new Error(`gowin_pack: Unknown bel:${bel}`);
    const col = Number(m[1]) + 1, row = Number(m[2]) + 1, num = m[3];
    const one = (typ, c, n = num) => ({ typ, row, col: c, num: n, parms: cell.parameters, attrs: cell.attributes, name, cell });
    if ('DIFF' in cell.attributes) { later.push(one(cell.type, col)); continue; }
    if (cell.type === 'rPLL') {
      for (const c of pllAuxCols(device, col)) yield one('RPLLB', c);
      yield one('RPLLA', col);
      continue;
    }
    // (extra_clkdiv_bels: the GW1NS-4's CLKDIVs take a cell beside theirs)
    if ((cell.type === 'CLKDIV' || cell.type === 'CLKDIV2') && device === 'GW1NS-4' && (col === 18 || col === 17)) yield one(`${cell.type}_AUX`, col + (col === 18 ? 3 : 1));
    if (BSRAM_TYPES.has(cell.type)) for (const off of [1, 2]) yield one('BSRAM_AUX', col + off);
    // (extra_dsp_bels: a DSP's 8 aux cells, the GW5A's 2, #7041)
    if (DSP_TYPES.has(cell.type)) for (let off = 1; off < (GW5A.has(device) ? 3 : 9); off++) yield one('DSP_AUX', col + off);
    if (cell.type === 'MIPI_IBUF') yield one('MIPI_IBUF_AUX', col + 1);
    yield one(cell.type, col);
  }
  yield* later;
}

// get_pips: the routing's pips (row, col from 1; src and dest as gowin_pack reads them); a pass-through LUT for a pip from XD
function pipsOf(top, passLuts) {
  const out = [];
  for (const net of Object.values(top.netnames)) {
    const routing = String(net.attributes?.ROUTING ?? '').split(';');
    for (let i = 1; i < routing.length; i += 3) {
      const pip = routing[i];
      const m = /^X(\d+)Y(\d+)\/(\w+)\/(\w+)$/.exec(pip);
      if (!m) continue;
      const [, x, y, a, b] = m;
      if (a.startsWith('XD')) {
        if (b.startsWith('F')) continue;
        const init = { A: '1010101010101010', B: '1100110011001100', C: '1111000011110000', D: '1111111100000000' }[b[0]];
        passLuts.push({ typ: 'LUT4', row: Number(y) + 1, col: Number(x) + 1, num: b[1], parms: { INIT: init }, attrs: {}, name: `$PACKER_PASS_LUT_${passLuts.length}`, cell: null });
        continue;
      }
      out.push({ row: Number(y) + 1, col: Number(x) + 1, src: b, dest: a });
    }
  }
  return out;
}

// do_hclk_banks: a bank's HCLK output enabled where it is routed
function hclkBanks(ctx, row, col, dest) {
  const { db } = ctx;
  // (an inter-HCLK wire: its gate set after the routing, do_gw5_ihclk)
  if (dest.startsWith('HCLK_TO_IHCLK')) ctx.ihclk.add(dest);
  if (dest !== 'HCLK_BANK_OUT0' && dest !== 'HCLK_BANK_OUT1') return [];
  const a = new Set();
  addAttrVal(db, 'HCLK', a, ATTRIDS.hclk.ids[`BRGMUX${dest.at(-1)}_BRGOUT`], ATTRIDS.hclk.vals.ENABLE);
  const ttyp = db.grid[row][col];
  return db.shortval.get(ttyp)?.has('HCLK') ? shortvalFuses(db, ttyp, a, 'HCLK') : [];
}

// route: each pip's fuses (a clock pip's, an HCLK wire's, a general one's with its alone nodes')
function route(ctx, pips) {
  const { db, tilemap } = ctx;
  const hclkFuses = (src, dest) => {
    let set = false;
    for (const [k, dests] of db.hclk_pips) {
      const srcs = dests.get(dest);
      if (!srcs?.has(src)) continue;
      set = true;
      const [row, col] = k.split(',').map(Number), bits = srcs.get(src);
      bits.push(...hclkBanks(ctx, row, col, dest));   // (gowin_pack.py updates the database's set)
      setBits(tilemap.get(k), bits);
    }
    return set;
  };
  const gw5 = GW5A.has(ctx.device), usedSpines = new Set();
  for (const { row, col, src, dest } of pips) {
    // (the GW5A's clock pips: their fuses in several cells)
    if (gw5 && isClockPip(src, dest)) { setClockFuses(ctx, row, col, src, dest, usedSpines); continue; }
    const t = db.tileAt(row - 1, col - 1), tile = tilemap.get(`${row - 1},${col - 1}`);
    let bits;
    const clock = t.get('clock_pips');
    if (!gw5 && clock.has(dest)) bits = clock.get(dest).get(src);
    else if (dest === 'FCLKA' || dest === 'FCLKB' || hclkFuses(src, dest)) continue;
    else {
      bits = t.get('pips').get(dest)?.get(src);
      const alone = t.get('alonenode').get(dest);
      if (bits && alone) for (const [srcs, fuses] of alone) if (!srcs.includes(src)) bits.push(...fuses);
    }
    if (!bits) throw new Error(`gowin_pack: ${src} ${dest} not found in tile ${row} ${col}`);
    setBits(tile, bits);
  }
}

// isolate_segments: the segment wires nextpnr asks to cut
function isolateSegments(ctx, top) {
  const { db, tilemap } = ctx;
  for (const net of Object.values(top.netnames)) {
    const val = net.attributes?.SEG_WIRES_TO_ISOLATE;
    if (val === undefined) continue;
    for (const w of String(val).split(';')) {
      const m = /^X(\d+)Y(\d+)\/(\w+)$/.exec(w);
      if (!m) continue;
      const col = Number(m[1]), row = Number(m[2]), wire = m[3];
      const alone = db.tileAt(row, col).get('alonenode_6').get(wire);
      if (!alone) throw new Error(`gowin_pack: Wire ${wire} is not in alonenode fuse table`);
      if (alone.length !== 1) throw new Error(`gowin_pack: Incorrect alonenode fuse table for ${wire}`);
      setBits(tilemap.get(`${row},${col}`), alone[0][1]);
    }
  }
}

// the tile types of the GSR's fuses and the configuration's: the GW1N's 50, 83 and 51, the GW2A's 1, 83 and 51, the GW5A-25A's
// 49, 83 and 51
const GW2A = new Set(['GW2A-18', 'GW2A-18C']);
const configTypes = device => (GW2A.has(device) ? { gsr: [1, 83], cfg: [1, 51] } : GW5A.has(device) ? { gsr: [49, 83], cfg: [49, 51] } : { gsr: [50, 83], cfg: [50, 51] });

// gsr and dualmode_pins: the configuration's; the dual-mode pins used as I/O, the flags of gowin_pack's options (opts: jtag,
// sspi, mspi, ready, done, reconfign, cpu, i2c as GPIO)
function configFuses(ctx, opts) {
  const { db, tilemap } = ctx, types = configTypes(ctx.device), gw5 = GW5A.has(ctx.device);
  const gsr = new Set(), cfg = new Set(), set = new Set(), clr = new Set();
  addAttrVal(db, 'GSR', gsr, ATTRIDS.gsr.ids.GSRMODE, ATTRIDS.gsr.vals.ACTIVE_LOW);
  const [fn, done] = gw5 ? ['F1', 'F3'] : ['F0', 'F0'];
  for (const [k, v] of [['GSR', 'USED'], ['GOE', fn], ['GSR', fn], ['DONE', done], ['GWD', fn]]) addAttrVal(db, 'CFG', cfg, ATTRIDS.cfg.ids[k], ATTRIDS.cfg.vals[v]);
  const yes = { JTAG_AS_GPIO: opts.jtag, SSPI_AS_GPIO: opts.sspi, MSPI_AS_GPIO: opts.mspi, DONE_AS_GPIO: opts.done, RECONFIG_AS_GPIO: opts.reconfign,
    READY_AS_GPIO: opts.ready, CPU_AS_GPIO_25: opts.cpu && ctx.device === 'GW5A-25A', CPU_AS_GPIO_0: false, CPU_AS_GPIO_1: false, I2C_AS_GPIO: opts.i2c };
  for (const k of Object.keys(yes)) {
    if (!(k in ATTRIDS.cfg.ids)) continue;
    addAttrVal(db, 'CFG', set, ATTRIDS.cfg.ids[k], ATTRIDS.cfg.vals[yes[k] ? 'YES' : 'UNKNOWN']);
    addAttrVal(db, 'CFG', clr, ATTRIDS.cfg.ids[k], ATTRIDS.cfg.vals.YES);
  }
  const each = f => { for (let r = 0; r < db.rows; r++) for (let c = 0; c < db.cols; c++) f(r, c, db.grid[r][c], tilemap.get(`${r},${c}`)); };
  each((r, c, ttyp, tile) => {
    const bits = [];
    if (types.gsr.includes(ttyp)) bits.push(...shortvalFuses(db, ttyp, gsr, 'GSR'));
    if (types.cfg.includes(ttyp)) bits.push(...shortvalFuses(db, ttyp, cfg, 'CFG'));
    setBits(tile, bits);
  });
  return () => each((r, c, ttyp, tile) => {
    if (!types.cfg.includes(ttyp)) return;
    const clrBits = shortvalFuses(db, ttyp, clr, 'CFG');
    if (!clrBits.length) return;
    setBits(tile, clrBits, 0);
    setBits(tile, shortvalFuses(db, ttyp, set, 'CFG'));
  });
}

// CRC-16/ARC (poly 0x8005 reflected, init 0)
const CRC_TABLE = (() => {
  const t = new Uint16Array(256);
  for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xA001 : c >>> 1; t[i] = c; }
  return t;
})();
const crc16 = bytes => { let c = 0; for (const b of bytes) c = (c >>> 8) ^ CRC_TABLE[(c ^ b) & 0xFF]; return c; };
const B2B = Array.from({ length: 256 }, (_, i) => i.toString(2).padStart(8, '0'));
const bitsText = bytes => { let s = ''; for (const b of bytes) s += B2B[b]; return s; };

// a row of bits, reversed (fliplr), packed into bytes (np.packbits: the first bit the most significant), padded with ones on the left
function packRow(row, pad) {
  const n = row.length + pad, out = new Uint8Array(n / 8);
  for (let i = 0; i < n; i++) {
    const bit = i < pad ? 1 : row[row.length - 1 - (i - pad)];
    if (bit) out[i >> 3] |= 0x80 >> (i & 7);
  }
  return out;
}

// header_footer: the checksum of the main grid (fliplr, packed as one bit string) in the footer's second command
function checksumFooter(rows, ftr) {
  let even = 0, odd = 0, acc = 0, nbits = 0, idx = 0;
  for (const row of rows) for (let i = row.length - 1; i >= 0; i--) {
    acc = (acc << 1) | row[i]; nbits++;
    if (nbits === 8) { if (idx % 2 === 0) even += acc; else odd += acc; idx++; acc = 0; nbits = 0; }
  }
  if (nbits) { acc <<= 8 - nbits; if (idx % 2 === 0) even += acc; else odd += acc; }
  const sum = (even * 256 + odd) & 0xFFFF;
  ftr[1] = Uint8Array.from([0x0A, 0, 0, 0, 0, 0, sum >> 8, sum & 0xFF]);
}

// write_gw5_bsram_init_map: the GW5A's block SRAMs' initial values after the grid, a command block for each run of neighbouring
// blocks (3 cells apart): its columns' offset, its blocks' count, then each block's 256 rows of the map (turned and mirrored), with
// their CRC; blocks: gowin_pack's gw5a_bsrams, sorted
function gw5BsramLines(ctx, blocks, crcdat = []) {
  const seqs = new Map();
  let lastCol = -1, used = 0, last = null;
  for (const { col } of blocks) {
    if (col === lastCol) continue;
    used++;
    if (col - lastCol !== 3) { last = Math.floor(col / 3); if (!seqs.has(last)) seqs.set(last, 0); }
    seqs.set(last, seqs.get(last) + 1);
    lastCol = col;
  }
  const map = ctx.bsramInit, w = map.length, rowBytes = i => {
    const out = new Uint8Array(w / 8);
    for (let j = 0; j < w; j++) if (map[w - 1 - j][i]) out[j >> 3] |= 0x80 >> (j & 7);
    return out;
  };
  const lines = [];
  let first = 0;
  const cmd = (...parts) => { const ba = parts.flat(); crcdat.push(...ba); return bitsText(ba); };
  for (const [start, cnt] of seqs) {
    lines.push(cmd([0x12, 0, 0, 0]));
    lines.push(cmd([0x70, 0, 0], [start + 1], new Array(start + 1).fill(0)));
    lines.push(cmd([0x4E, 0x80], [cnt % 256], [cnt >> 8]));
    for (let i = first; i < first + 256 * cnt && i < used * 256; i++) {
      const ba = rowBytes(i);
      crcdat.push(...ba);
      const crc = crc16(crcdat);
      crcdat = [0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF];
      lines.push(`${bitsText(ba)}${B2B[crc & 0xFF]}${B2B[crc >> 8]}${'1'.repeat(48)}`);
    }
    first += 256 * cnt;
    const end = new Array(18).fill(0xFF);
    crcdat.push(...end);
    const crc = crc16(crcdat);
    crcdat = [];
    lines.push(`${bitsText(end)}${B2B[crc & 0xFF]}${B2B[crc >> 8]}`);
  }
  return lines;
}

// write_bitstream's extra slots (the GW5A's PLLs'), after the grid: their preamble, then each slot's header and its bitmap (each of
// its columns a byte, its first row the lowest bit) with their CRC; the CRC's data goes on into the block SRAMs' lines
function slotLines(slots) {
  if (!slots.size) return { lines: [], crcdat: [] };
  const lines = [];
  let crcdat = [0x6A, 0, 0, 0, 0, 0, 0, 0xFF, 0x6D, 0, 0, 0];
  lines.push(bitsText(crcdat.slice(0, 8)), bitsText([...crcdat.slice(8), ...new Array(16).fill(0xFF)]));
  for (const [idx, { w, h, bits }] of slots) {
    const head = [0x6A, 0, 0, 0, 0, 0, 0, idx], data = [0x6B, 0x80, 0, (w * h) / 8];
    for (let c = 0; c < w; c++) { let b = 0; for (let r = 0; r < h; r++) if (bits[r * w + c]) b |= 1 << r; data.push(b); }
    crcdat.push(...head, ...data);
    const crc = crc16(crcdat);
    crcdat = [0xFF, 0xFF];
    lines.push(bitsText(head), `${bitsText(data)}${B2B[crc & 0xFF]}${B2B[crc >> 8]}${'1'.repeat(128)}`);
  }
  return { lines, crcdat };
}

// write_bitstream: the .fs text (after the grid's end, the GW5A's block SRAMs' lines)
function fsText(rows, hdr, ftr, afterGrid = []) {
  const w = rows[0].length, pad = Math.ceil(w / 8) * 8 - w;
  hdr[hdr.length - 1] = Uint8Array.from([...hdr.at(-1).subarray(0, 2), rows.length >> 8, rows.length & 0xFF]);
  const out = [];
  let crcdat = [], preamble = 3;
  for (const ba of hdr) {
    if (!preamble && ba[0] !== 0xD2) crcdat.push(...ba);
    preamble = Math.max(0, preamble - 1);
    out.push(`${bitsText(ba)}\n`);
  }
  const ones = '1'.repeat(48);
  for (const row of rows) {
    const ba = packRow(row, pad);
    crcdat.push(...ba);
    const crc = crc16(crcdat);
    crcdat = [0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF];
    out.push(`${bitsText(ba)}${B2B[crc & 0xFF]}${B2B[crc >> 8]}${ones}\n`);
  }
  out.push(`${bitsText(ftr[0])}\n`);
  for (const l of afterGrid) out.push(`${l}\n`);
  for (const ba of ftr.slice(1)) out.push(`${bitsText(ba)}\n`);
  return out.join('');
}

/** gowin_pack: the .fs text of a routed netlist (nextpnr-himbaechel-gowin's JSON, parsed) on a device's database (chipdb.js);
 *  device: its name in Apicula ('GW1N-9C'), which an rPLL's limits and cells depend on. */
export function gowinPack(netlist, db, device = 'GW1N-9C', opts = {}) {
  const top = netlist.modules?.top;
  if (top?.settings?.['packer.arch'] !== 'himbaechel/gowin') throw new Error('gowin_pack: only netlists made by nextpnr-himbaechel-gowin are supported');
  const nets = name => new Set(top.netnames[name]?.bits || []);
  const gnd = nets('$PACKER_GND'), vcc = nets('$PACKER_VCC');
  // (the GW5A-25A's SSPI pins always as GPIO, as gowin_pack forces them)
  if (device === 'GW5A-25A') opts = { ...opts, sspi: true };
  const ctx = { db, device, opts, cells: top.cells, netnames: top.netnames, tilemap: tileMap(db), slices: new Map(), banks: new Map(), ioBels: new Map(), bsramInit: null, lastMode: '', ihclk: new Set(),
    isConst: w => gnd.has(w) || vcc.has(w), gw5Bsrams: [], slots: new Map() };
  const passLuts = [];
  route(ctx, pipsOf(top, passLuts));
  ihclkGates(ctx);
  isolateSegments(ctx, top);
  const dualmode = configFuses(ctx, opts);
  place(ctx, [...bels(top, device), ...passLuts]);
  sliceFuses(ctx);
  dualmode();
  // (the GW1NZ-1's: a bit of its last cell cleared, as gowin_pack does, its PLL's or not, #6984)
  if (device === 'GW1NZ-1') setBits(ctx.tilemap.get(`${db.rows - 1},${db.cols - 1}`), [[23, 63]], 0);
  for (let r = 0; r < db.rows; r++) for (let c = 0; c < db.cols; c++) {
    const own = db.const.get(db.grid[r][c]);
    if (own) setBits(ctx.tilemap.get(`${r},${c}`), own);
  }
  let main = fuseBitmap(db, ctx.tilemap);
  // (the GW5A's frames are the map's columns)
  if (GW5A.has(device)) main = Array.from({ length: main[0].length }, (_, c) => Uint8Array.from(main, row => row[c]));
  const hdr = db.cmd_hdr.map(b => Uint8Array.from(b)), ftr = db.cmd_ftr.map(b => Uint8Array.from(b));
  checksumFooter(main, ftr);
  if (GW5A.has(device)) {
    ftr.splice(1, 0, Uint8Array.from([0x68, 0, 0, 0, 0, 0, 0, 0]));
    const slots = slotLines(ctx.slots);
    if (!ctx.gw5Bsrams.length) return fsText(main, hdr, ftr, slots.lines);
    // (the blocks by column then row, each column one offset in the map)
    const blocks = ctx.gw5Bsrams.sort((p, q) => p.col - q.col || p.row - q.row || (p.typ < q.typ ? -1 : p.typ > q.typ ? 1 : 0));
    let lastCol = -1, offset = -1;
    for (const b of blocks) {
      if (b.col !== lastCol) { lastCol = b.col; offset++; }
      storeBsramInit(ctx, b.row, b.col, b.typ, b.parms, b.attrs, offset);
    }
    // (no initial values at all: the map is zeros, where gowin_pack fails)
    ctx.bsramInit ??= Array.from({ length: 72 * db.simplio_rows.length }, () => new Uint8Array(db.width));
    return fsText(main, hdr, ftr, [...slots.lines, ...gw5BsramLines(ctx, blocks, slots.crcdat)]);
  }
  return fsText(ctx.bsramInit ? [...main, ...ctx.bsramInit] : main, hdr, ftr);
}
