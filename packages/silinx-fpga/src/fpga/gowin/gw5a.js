// Silinx toolchain - gowin_pack's GW5A-25A (#6642, the Tang Primer 25K), ported from Apicula's gowin_pack.py and its
// wirenames.py and chipdb.py (YosysHQ/apicula, MIT, Copyright (c) 2019 Pepijn de Vos): the clock wires' numbers
// (wirenames.clknames_5a25a, reversed: clknumbers), which of a pip's wires the clock network's (route's is_clock_pip), a
// clock pip's fuses set in every cell that has them with the spine's enable (set_clock_fuses), the HCLKs' index of a cell
// (gw5_hclk_idx) and the inter-HCLK gates (do_gw5_ihclk).
import { ATTRIDS } from './attrids.js';
import { addAttrVal, setBits, shortvalFuses } from './chipdb.js';

/** The GW5A families' devices (gowin_pack's is_GW5_family). */
export const GW5A = new Set(['GW5A-25A']);

const range = (a, b, f) => Array.from({ length: b - a }, (_, i) => [a + i, f(a + i)]);
// clknames_5a25a in its order of insertion (a key set again keeps its place, as a Python dict's)
const NAMES = new Map([
  ...range(0, 32, n => `SPINE${n}`), ...range(32, 40, n => `LWT${n - 32}`), ...range(40, 48, n => `LWB${n - 40}`),
  ...['P16', 'P17', 'P26', 'P27', 'P36', 'P37', 'P46', 'P47'].flatMap((p, i) => [...'ABCD'].map((s, j) => [48 + i * 4 + j, `${p}${s}`])),
  [80, 'VSS'],
  ...[4, 3, 2, 8, 6, 5].flatMap((pll, i) => Array.from({ length: 8 }, (_, k) => [81 + i * 8 + k, `PLL${pll}CLKOUT${k}`])),
  ...['TRBDCLK', 'TLBDCLK', 'BRBDCLK', 'BLBDCLK'].flatMap((w, i) => Array.from({ length: 4 }, (_, k) => [129 + i * 4 + k, `${w}${k}`])),
  ...['TRMDCLK', 'TLMDCLK', 'BRMDCLK', 'BLMDCLK'].flatMap((w, i) => Array.from({ length: 2 }, (_, k) => [145 + i * 2 + k, `${w}${k}`])),
  ...range(153, 170, n => `UNK${n}`),
  ...['TBDHCLK', 'RBDHCLK', 'BBDHCLK', 'LBDHCLK', 'HCLKDIV0', 'HCLKDIV3', 'HCLKDIV1', 'HCLKDIV2']
    .flatMap((w, i) => Array.from({ length: 4 }, (_, k) => [169 + i * 4 + k, `${w}${k}`])),
  ...range(201, 277, n => `UNK${n}`), [277, 'VCC'], ...range(278, 281, n => `UNK${n}`), [291, 'GT00'], [292, 'GT10'],
  ...range(309, 335, n => `UNK${n}`),
  ...[4, 3, 2, 8, 6, 5].flatMap((pll, i) => ['CLKOUT0', 'CLKOUT1', 'CLKOUT2', 'CLKOUT3', 'CLKOUT4', 'CLKOUT5', 'CLKOUT6', 'CLKFBOUT', 'CLKIN2', 'CLKIN6', 'CLKIN7']
    .map((w, k) => [501 + i * 11 + k, `MPLL${pll}${w}`])),
  ...range(567, 570, n => `UNK${n}`),
  [1000, 'HCLKMUX0'], [1001, 'HCLKMUX1'],
  ...[0, 1, 2, 3].flatMap(h => [[1002 + h * 2, `HCLK${h}_BANK_OUT0`], [1003 + h * 2, `HCLK${h}_BANK_OUT1`]]),
]);
for (const [w, a] of [['LWSPINETL', 1001], ['LWSPINETR', 1009], ['LWSPINEBL', 1017], ['LWSPINEBR', 1025], ['LWSPINEB1L', 1033], ['LWSPINEB1R', 1041]]) {
  for (let n = a; n < a + 8; n++) NAMES.set(n, `${w}${n - a}`);
}
for (const [a, b] of [[1049, 1225], [1273, 1289], [1353, 1369], [1433, 1449], [1513, 1529], [1593, 1609], [1673, 1689], [1753, 1769], [1833, 1849], [1913, 1929], [1993, 2009]]) {
  for (let n = a; n < b; n++) NAMES.set(n, `UNK${n}`);
}
/** wirenames.clknumbers of the GW5A-25A: a clock wire's number by its name. */
export const CLKNUMBERS = new Map([...NAMES].map(([n, name]) => [name, n]));

/** route's is_clock_pip on the GW5A-25A: a pip of the clock network, whose fuses may be in several cells. */
export function isClockPip(src, dest) {
  if (src.slice(8).startsWith('_BOT') || src.slice(8).startsWith('_TOP')) return true;
  const s = CLKNUMBERS.get(src);
  if (s === undefined || !CLKNUMBERS.has(dest)) return false;
  return s < CLKNUMBERS.get('UNK212') || (s >= CLKNUMBERS.get('MPLL4CLKOUT0') && s <= CLKNUMBERS.get('UNK569'));
}

/** route's set_clock_fuses on the GW5A-25A (row, col from 1): the pip's fuses in every cell that has them, and once per
 *  spine its enable (the cells' 5A_PCLK_ENABLE_nn table); usedSpines the spines enabled so far. */
export function setClockFuses(ctx, row, col, src, dest, usedSpines) {
  const { db, tilemap } = ctx;
  // (SPINE->GT00, GT10: in the pip's cell only)
  if (dest === 'GT00' || dest === 'GT10') {
    setBits(tilemap.get(`${row - 1},${col - 1}`), db.tileAt(row - 1, col - 1).get('clock_pips').get(dest).get(src));
    return;
  }
  let table = null;
  if (dest.startsWith('SPINE') && !usedSpines.has(dest)) {
    usedSpines.add(dest);
    table = `5A_PCLK_ENABLE_${String(CLKNUMBERS.get(dest)).padStart(2, '0')}`;
  }
  for (let r = 0; r < db.rows; r++) for (let c = 0; c < db.cols; c++) {
    const bits = [...(db.tileAt(r, c).get('clock_pips').get(dest)?.get(src) ?? [])];
    const enable = table && db.shortval.get(db.grid[r][c])?.get(table)?.get('1,0');
    if (enable) bits.push(...enable);
    if (bits.length) setBits(tilemap.get(`${r},${c}`), bits);
  }
}

/** chipdb.gw5_hclk_idx: the HCLK of a cell on the GW5A-25A's edges. */
export function hclkIndex(db, row, col) {
  if (row === 0) return col < 28 ? 2 : 0;
  if (row === db.rows - 1) return col < 64 ? 1 : 3;
  return col === 0 ? 2 : 3;
}

/** do_gw5_ihclk: the gates of the inter-HCLK wires routed (HCLK_TO_IHCLKnm), in the cells of their HCLK. */
export function ihclkGates(ctx) {
  const { db, tilemap, ihclk } = ctx;
  if (!ihclk.size) return;
  for (let r = 0; r < db.rows; r++) for (let c = 0; c < db.cols; c++) {
    const ttyp = db.grid[r][c];
    if (!db.shortval.get(ttyp)?.has('HCLK')) continue;
    for (const wire of ihclk) {
      if (hclkIndex(db, r, c) !== Number(wire.at(-2))) continue;
      const a = new Set();
      addAttrVal(db, 'HCLK', a, ATTRIDS.hclk.ids[`TO_IHCLK${'0213'[Number(wire.at(-1))]}`], ATTRIDS.hclk.vals.ENABLE);
      setBits(tilemap.get(`${r},${c}`), shortvalFuses(db, ttyp, a, 'HCLK'));
    }
  }
}
