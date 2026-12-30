// Silinx toolchain - the Gowin's block SRAMs and DSPs in gowin_pack (#2303), ported from Apicula's gowin_pack.py (YosysHQ/apicula,
// MIT): set_bsram_attrs and its byte enables, store_bsram_init_val (the initial values' map, below the main grid),
// the DSPs' set_dsp_attrs moved to dsp.js (#4333), re-exported.
import { ATTRIDS } from './attrids.js';
import { GW5A } from './gw5a.js';
import { addAttrVal, setBits } from './chipdb.js';

const BIT_WIDTHS = { 1: '1', 2: '2', 4: '4', 8: '9', 9: '9', 16: '16', 18: '16', 32: 'X36', 36: 'X36' };
const bin = v => parseInt(v, 2);
/** attrs_upper: a cell's string values upper case, in place. */
const attrsUpper = o => { for (const [k, v] of Object.entries(o)) if (typeof v === 'string') o[k] = v.toUpperCase(); };

function byteEnables(ctx, typ, cell, a, ports, both) {
  const allConst = ports.every(p => ctx.isConst(cell.connections[p][0]));
  const v = allConst ? 'ENABLE' : 'DISABLE';
  return v;
}
const be = (a, typ, side, v) => { a[`${typ}${side}_BEHB`] = v; a[`${typ}${side}_BELB`] = v; };
const WIDE = new Set([16, 18, 32, 36]);
// the byte enables of a two-port block RAM's ports of 16 or 18 bits, when they are constants (#11463, left out by Apicula 0.32): Gowin's tools
// mark them in port A and, by its width, in port B (Apicula's 517bc1f, from their bitstreams and code); in a dual port with two widths, in neither
function narrowByteEnables(ctx, typ, cell, a, params) {
  const [w0, w1] = [0, 1].map(k => (params[`BIT_WIDTH_${k}`] === undefined ? 32 : bin(params[`BIT_WIDTH_${k}`])));
  if (w0 !== 16 && w0 !== 18) return;
  const constant = side => byteEnables(ctx, typ, cell, a, [`AD${side}0`, `AD${side}1`]) === 'ENABLE';
  if (typ === 'SDP' && constant('A')) { be(a, typ, 'A', 'ENABLE'); if (WIDE.has(w1)) be(a, typ, 'B', 'ENABLE'); }
  if (typ === 'DP' && w0 === w1) for (const side of 'AB') if (constant(side)) be(a, typ, side, 'ENABLE');
}

/** set_bsram_attrs: the block SRAM's attribute codes. */
export function bsramAttrs(ctx, cell, typ, params) {
  const a = { MODE: 'ENABLE', GSR: 'DISABLE' };
  attrsUpper(params);
  if (typ === 'ROM') { a.CEMUX_CEA = 'INV'; be(a, typ, 'A', 'DISABLE'); be(a, typ, 'B', 'DISABLE'); }
  const fail = m => { throw new Error(`gowin_pack: ${m}`); };
  for (const [parm, raw] of Object.entries(params)) {
    let val = raw;
    if (parm === 'BIT_WIDTH') {
      val = bin(val);
      if (!(val in BIT_WIDTHS)) fail(`BSRAM width of ${val} isn't supported for now`);
      if (typ !== 'ROM') {
        if (val === 16 || val === 18) { be(a, typ, 'A', byteEnables(ctx, typ, cell, a, ['AD0', 'AD1'])); be(a, typ, 'B', 'DISABLE'); }
        else if (val === 32 || val === 36) { const v = byteEnables(ctx, typ, cell, a, ['AD0', 'AD1', 'AD2', 'AD3']); be(a, typ, 'A', v); be(a, typ, 'B', v); }
        else { be(a, typ, 'A', 'DISABLE'); be(a, typ, 'B', 'DISABLE'); }
      }
      if (val !== 32 && val !== 36) { a[`${typ}A_DATA_WIDTH`] = BIT_WIDTHS[val]; a[`${typ}B_DATA_WIDTH`] = BIT_WIDTHS[val]; }
      else if (typ !== 'SP') { a.DBLWA = BIT_WIDTHS[val]; a.DBLWB = BIT_WIDTHS[val]; }
    } else if (parm === 'BIT_WIDTH_0') {
      val = bin(val);
      if (!(val in BIT_WIDTHS)) fail(`BSRAM width of ${val} isn't supported for now`);
      if (val !== 32 && val !== 36) a[`${typ}A_DATA_WIDTH`] = BIT_WIDTHS[val];
      else {
        a.DBLWA = BIT_WIDTHS[val];
        // (gowin_pack.py's branches as they are: under 32 and 36 only)
        if (typ === 'SDP') { const v = byteEnables(ctx, typ, cell, a, ['ADA0', 'ADA1', 'ADA2', 'ADA3']); be(a, typ, 'A', v); be(a, typ, 'B', v); }
        else fail(`BIT_WIDTH_0=${val} for BSRAM type ${typ} isn't supported`);
      }
    } else if (parm === 'BIT_WIDTH_1') {
      val = bin(val);
      if (!(val in BIT_WIDTHS)) fail(`BSRAM width of ${val} isn't supported for now`);
      if (val !== 32 && val !== 36) a[`${typ}B_DATA_WIDTH`] = BIT_WIDTHS[val];
      else {
        a.DBLWB = BIT_WIDTHS[val];
        if (typ !== 'SDP') fail(`BIT_WIDTH_1=${val} for BSRAM type ${typ} isn't supported`);
      }
    } else if (parm === 'BLK_SEL' || parm === 'BLK_SEL_0' || parm === 'BLK_SEL_1') {
      for (let i = 0; i < 3; i++) {
        if (val.at(-1 - i) !== '0') continue;
        if (parm !== 'BLK_SEL_1') a[`CSA_${i}`] = 'SET';
        if (parm !== 'BLK_SEL_0') a[`CSB_${i}`] = 'SET';
      }
    } else if (parm === 'READ_MODE0') { if (bin(val) === 1) a[`${typ}A_REGMODE`] = 'OUTREG'; }
    else if (parm === 'READ_MODE1') { if (bin(val) === 1) a[`${typ}B_REGMODE`] = 'OUTREG'; }
    else if (parm === 'READ_MODE') { if (bin(val) === 1) { a[`${typ}A_REGMODE`] = 'OUTREG'; a[`${typ}B_REGMODE`] = 'OUTREG'; } }
    else if (parm === 'RESET_MODE') { if (val === 'ASYNC') a.OUTREG_ASYNC = 'RESET'; }
    else if (parm === 'WRITE_MODE0' || parm === 'WRITE_MODE1' || parm === 'WRITE_MODE') {
      const m = { 1: 'WT', 2: 'RBW' }[bin(val)];
      if (m && parm !== 'WRITE_MODE1') a[`${typ}A_MODE`] = m;
      if (m && parm !== 'WRITE_MODE0') a[`${typ}B_MODE`] = m;
    }
  }
  narrowByteEnables(ctx, typ, cell, a, params);
  const fin = new Set();
  // (#11463, Apicula's 1506fe7: seven attributes with no name that Gowin's tools set on this chip, in these two kinds; their function is not known)
  if (ctx.device === 'GW1NZ-1' && (typ === 'SP' || typ === 'SDP')) for (let k = 86; k <= 92; k++) addAttrVal(ctx.db, 'BSRAM', fin, k, 16);
  for (const [attr, v] of Object.entries(a)) addAttrVal(ctx.db, 'BSRAM', fin, ATTRIDS.bsram.ids[attr], ATTRIDS.bsram.vals[v]);
  return fin;
}

/** store_bsram_init_val: a block SRAM's INIT_RAM_xx into the initial values' map (ctx.bsramInit, rows of Uint8Array); on the
 *  GW5A, each block 72 bits wide, the map's columns the blocks' (mapOffset: the block's order among the used ones). */
export function storeBsramInit(ctx, row, col, typ, parms, attrs, mapOffset = 0) {
  const { db } = ctx, gw5 = GW5A.has(ctx.device), height = gw5 ? 72 : 256;
  // (any INIT_RAM_xx is enough, #11453: Apicula 0.32's gowin_pack wants INIT_RAM_00; the words not given are 0)
  if (typ === 'BSRAM_AUX' || !Object.keys(parms).some(k => k.startsWith('INIT_RAM_'))) return;
  attrsUpper(attrs);
  const subtype = attrs.BSRAM_SUBTYPE;
  if (!ctx.bsramInit) ctx.bsramInit = Array.from({ length: height * db.simplio_rows.length }, () => new Uint8Array(db.width));
  const loc = Array.from({ length: 256 }, () => new Uint8Array(gw5 ? 72 : 180));
  let width;
  if (!subtype.trim()) width = 256;
  else if (subtype === 'X9') width = 288;
  else throw new Error(`gowin_pack: Init for ${subtype} is not supported`);
  const logic = db.revLogicinfo('BSRAM_INIT');
  let addr = -1;
  for (let r = 0; r < 0x40; r++) {
    const name = `INIT_RAM_${r.toString(16).toUpperCase().padStart(2, '0')}`;
    if (!(name in parms)) { addr += 0x100; continue; }
    const data = parms[name];
    // get_bits: the bits from the last, two of every 18 the parity's
    let bitNo = 0, ptr = -1;
    while (ptr >= -width) {
      let bit, inc;
      if (bitNo === 8 || bitNo === 17) {
        if (width === 288) { bit = data.at(ptr); ptr -= 1; } else bit = '0';
        inc = 0;
      } else { bit = data.at(ptr); ptr -= 1; inc = 1; }
      const no = bitNo;
      bitNo = (bitNo + 1) % 18;
      addr += inc;
      if (bit === '0') continue;
      const line = no * 4 + (addr >> 12);
      const b = logic.get(line)[0] - 1;
      const quad = { 0x30: 0xC0, 0x20: 0x40, 0x10: 0x80, 0x00: 0x00 }[addr & 0x30];
      loc[quad + ((addr >> 6) & 0x3F)][b] = 1;
    }
  }
  let y = 0;
  for (const brow of [...db.simplio_rows].sort((p, q) => p - q)) { if (row === brow) break; y += height; }
  if (gw5) {
    // (the block's map turned: 72 rows of 256, at its place among the used blocks; flipud)
    const x = 256 * mapOffset;
    for (let i = 71; i >= 0; i--, y++) for (let j = 0; j < 256; j++) ctx.bsramInit[y][x + j] = loc[j][i];
    return;
  }
  let x = 0;
  for (let j = 0; j < col; j++) x += db.tileAt(0, j).get('width');
  for (let i = 255; i >= 0; i--, y++) ctx.bsramInit[y].set(loc[i], x);   // (flipud)
}

export { dspAttrs } from './dsp.js';
export { setBits };
