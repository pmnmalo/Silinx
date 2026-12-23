// The layout of a Spartan-3E's frame data (packages/silinx-fpga/bitdb/<device>-layout.json): where every tile starts, and the
// bitstream format (IDCODE, frame length, frames). Tiles are named TYPE_X<x>Y<y>; tiles with the same
// x share a column of frames, tiles with the same y a row of bits (special tile types have their own
// tables in typeCols / typeRows).
//   cols[x]: first frame of column x. Every tile column but the I/O columns has CLB tiles (the
//            block-RAM columns at their top and bottom), so the chip map of stage A (gen-map.mjs,
//            decode-map.mjs: the frame of the LUTs of the column's even slices) gives them all; the
//            left I/O column is the 21 frames before the first CLB column, the right one the 21
//            frames after the last CLB column of the main block (the block-RAM columns follow it)
//   rows[y]: first bit of row y (CLB rows: 64 bits; the I/O rows at the top and bottom: 80 bits)
//   defaults: the bits set in the frame data of an empty design
// The tiles (their names, the CLB rows of type CENTER_SMALL_BRK) are the die's measured ones (#2502: research/s3e-device
// grid.mjs, from the die's data folder), not the device report's; of a die not measured there yet, its device description's
// (build-device.mjs), whose tiles give the four measured dies the same layouts (#10099).
//   PART=xc3s250ecp132-4 node gen-layout.mjs map.json EMPTY.bit [extra.json] [--data dir | --graph part-or-file]
//        [--clock-rows rows.json] > packages/silinx-fpga/bitdb/xc3s250e-layout.json
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readBit, diffFrames } from '../../src/fpga/bitstream.js';
import { loadDeviceCache } from '../../src/fpga/device-node.js';
import { brkRowsOf } from '../s3e-device/grid.mjs';
import { PART, splitPart, measuredOn } from './db.mjs';

/** The tiles of each type: TYPE -> [[x, y]], and the CLBs' largest X and Y. */
export function tilesByType(names) {
  const tilesOf = {};
  let maxX = 0, maxY = 0;
  for (const name of names) {
    const m = /^(.*)_X(\d+)Y(\d+)$/.exec(name);
    if (!m) continue;
    (tilesOf[m[1]] ||= []).push([+m[2], +m[3]]);
    if (m[1] === 'CLB') { maxX = Math.max(maxX, +m[2]); maxY = Math.max(maxY, +m[3]); }
  }
  return { tilesOf, maxX, maxY };
}

/** The first frame of each tile column and the first bit of each tile row, from the chip map's LUT frames and bits
 *  (lut: { colFrame, rowBit }) and the tile names. */
export function frameGrid(lut, names) {
  const { maxX, maxY } = tilesByType(names);
  const cols = {}, rows = {};
  for (let x = 1; x <= maxX; x++) cols[x] = lut.colFrame[2 * (x - 1)];
  for (let y = 1; y <= maxY; y++) rows[y] = lut.rowBit[2 * (y - 1) + 1] - 16;
  rows[0] = lut.rowBit[0] + 16; rows[maxY + 1] = 0;
  // the I/O columns: 21 frames each; the frames before the left one hold the global clock columns
  cols[0] = cols[1] - 21;
  const starts = new Set(Object.values(cols));
  let f = cols[1];
  while (starts.has(f)) f += 19;
  cols[maxX + 1] = f;
  return { cols, rows };
}

// The bit of the outermost upper clock row (GCLKH): the next ones follow it down to the centre. Measured per die, since it
// follows from nothing else known; a die not here needs its rows measured (clock-rows.mjs): a wrong one stops the clock of
// part of the die, with no error from bitgen.
const TOP_CLOCK_BIT = { xc3s100e: 3, xc3s250e: 3, xc3s500e: 3, xc3s1200e: 4 };

/** The bit of each horizontal clock row of a die (ys: the rows' Y; centre: the clock centre's Y; FB: a frame's bits):
 *  { Y: bit }, from `measured` (clock-rows.mjs) when given, which must have every row. */
export function clockRowBits(part, ys, { centre, FB, measured = null }) {
  const upper = ys.filter(y => y > centre).sort((a, b) => b - a), lower = ys.filter(y => y < centre).sort((a, b) => a - b);
  const top = TOP_CLOCK_BIT[splitPart(part).device];
  if (!measured && top === undefined) throw new Error(`gen-layout: the clock rows of ${part} are not measured: --clock-rows (clock-rows.mjs)`);
  const missing = measured ? ys.filter(y => !Number.isInteger(measured[y])) : [];
  if (missing.length) throw new Error(`gen-layout: no measured bit of the clock rows at Y ${missing.join(', ')}`);
  const out = {};
  upper.forEach((y, i) => { out[y] = measured ? measured[y] : top - i; });
  lower.forEach((y, i) => { out[y] = measured ? measured[y] : FB - 1 - i; });
  return out;
}

/** The names of a die's tiles: the measured ones (dir: their folder), else those of its device description (graph: a part
 *  or a file; by default the part's when the die is not measured). */
export async function tileNamesOf(part, { data = null, graph = null } = {}) {
  const { measuredGridOf, dieOf } = await import('../s3e-device/build-measured.mjs');
  if (graph || (!data && !dieOf(part))) return [...loadDeviceCache(graph || part).tileNames];
  return measuredGridOf(part, data || undefined).tiles.map(t => t.name);
}

/**
 * The special tile types' frames and bits, from the tile names, the columns' and rows' starts (frameGrid) and the frame
 * length in words (clockRows: the clock rows' measured bits, clockRowBits): { brkRows, typeCols, typeRows, typeFrames, typeBits }.
 */
export function typeTables(names, { cols, rows, frameWords, part, clockRows = null }) {
  const { tilesOf } = tilesByType(names);
  // tiles of the global clock network with one instance: their bits are in the frames before the left
  // I/O column (the buffers at the bottom and top in the I/O rows; the centre: GCLKVML frame 0, GCLKVMR
  // frame 1, CLKC frame 2, in the row above theirs). The XC3S1200E's types have the suffix _LL.
  const typeCols = {}, typeRows = {}, typeFrames = {}, typeBits = {};
  const one = t => (tilesOf[t] || tilesOf[`${t}_LL`] || [])[0];
  const typeName = t => (tilesOf[t] ? t : `${t}_LL`);
  for (const [type, frame, frames, bitOf, bits] of [['CLKB', 0, 3, () => rows[0], 80], ['CLKT', 0, 3, () => 0, 80], ['CLKC', 2, 1, y => rows[y + 1], 128],
    ['GCLKVML', 0, 1, y => rows[y + 1], 128], ['GCLKVMR', 1, 1, y => rows[y + 1], 128]]) {
    const xy = one(type);
    if (!xy) continue;
    const tn = typeName(type);
    typeCols[tn] = { [xy[0]]: frame }; typeRows[tn] = { [xy[1]]: bitOf(xy[1]) }; typeFrames[tn] = frames; typeBits[tn] = bits;
  }
  // the horizontal clock rows (GCLKH): one bit in the I/O rows at the top and bottom of the frame, the
  // outermost row first (XC3S250E: Y29 bit 3, Y21 bit 2, Y13 bit FB - 2, Y5 bit FB - 1; XC3S100E: Y15
  // bit 3, Y7 bit FB - 1; XC3S500E the same as the XC3S250E). The XC3S1200E's upper rows start one bit
  // further (Y54 bit 4, Y38 bit 3; its lower rows as the others'): measured in its reference designs (TOP_CLOCK_BIT).
  const FB = frameWords * 32;
  const centre = one('CLKC')[1];
  const gy = [...new Set((tilesOf.GCLKH || []).map(([, y]) => y))];
  typeRows.GCLKH = clockRowBits(part, gy, { centre, FB, measured: clockRows });
  typeBits.GCLKH = 1;
  // the GCLKH tiles of the I/O and block-RAM columns (share-sb.mjs GCLKH_TYPES): the same bits by row
  for (const type of Object.keys(tilesOf)) if (/^(GCLKH_PCI_CE_[NS]|BRAM\w*_(UP|DN)_GCLKH\w*)$/.test(type)) {
    typeRows[type] = Object.fromEntries(tilesOf[type].map(([, y]) => [y, typeRows.GCLKH[y]]));
    typeBits[type] = 1;
  }
  // (in the left I/O column, X0, the clock rows' switches are GCLKH's 2 frames further: the column's two extra
  // frames come first; in the right one at GCLKH's frames, #671: every switch of every row measured)
  for (const type of ['GCLKH_PCI_CE_N', 'GCLKH_PCI_CE_S']) if (tilesOf[type]) typeCols[type] = Object.fromEntries(tilesOf[type].map(([x]) => [x, cols[x] + (x === 0 ? 2 : 0)]));
  // the XC3S1200E's long-line splitters at the centre row (CLKH_LL): one bit each in the I/O rows of the
  // frame, stored as bits of the whole frame (row bit 0; clkh-ll.mjs)
  if (tilesOf.CLKH_LL) { typeRows.CLKH_LL = Object.fromEntries(tilesOf.CLKH_LL.map(([, y]) => [y, 0])); typeBits.CLKH_LL = FB; }
  return { brkRows: brkRowsOf(names), typeCols, typeRows, typeFrames, typeBits };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const opt = k => { const i = args.indexOf(k); return i < 0 ? null : args.splice(i, 2)[1]; };
  const data = opt('--data'), graph = opt('--graph'), rowsFile = opt('--clock-rows');
  const [mapFile, emptyBit, extra] = args;
  const part = PART;
  const map = JSON.parse(fs.readFileSync(mapFile, 'utf8'));
  const names = await tileNamesOf(part, { data, graph });
  const clockRows = rowsFile ? JSON.parse(fs.readFileSync(rowsFile, 'utf8')).rows : null;
  const { cols, rows } = frameGrid(map.lutF, names);
  const tables = typeTables(names, { cols, rows, frameWords: map.frameWords, part, clockRows });
  const empty = readBit(fs.readFileSync(emptyBit));
  const defaults = diffFrames(new Uint32Array(empty.frames.length), empty.frames, map.frameWords).map(d => [d.frame, d.bit]);
  const idcode = empty.packets.find(p => p.reg === 'IDCODE').words[0];
  const more = extra ? JSON.parse(fs.readFileSync(extra, 'utf8')) : {};
  const out = {
    device: part.replace(/^(xc3s\d+e)([a-z]+\d+)-(\d+)$/, '$1-$3-$2'),
    source: `research/s3e-bitstream: gen-layout.mjs from the chip map (gen-map.mjs, decode-map.mjs), the empty design and the die's tiles (the device report's grid until #2502, its measured tiles since); ISE 14.7 xdl P.20131013 + bitgen; measured ${measuredOn(part, '2026-10-10 (XC3S250E), 2026-10-11 (XC3S100E, XC3S500E, XC3S1200E)')}`,
    note: 'Tile TYPE_X<x>Y<y> starts at frame cols[x] (typeCols[TYPE][x] for special types) and bit rows[y]. CLB tiles (CLB_X<x>Y<y>) are of type CENTER_SMALL, CENTER_SMALL_BRK in rows brkRows. defaults: [frame, bit] set in the frame data of an empty design. idcode, frameWords, frames: the bitstream format (an empty design written by bitgen).',
    idcode: `0x${(idcode >>> 0).toString(16).padStart(8, '0')}`,
    frameWords: map.frameWords, frames: empty.frames.length / map.frameWords,
    brkRows: tables.brkRows,
    cols, rows, typeCols: tables.typeCols, typeRows: tables.typeRows, typeFrames: tables.typeFrames, typeBits: tables.typeBits,
    defaults,
    ...more,
  };
  console.log(JSON.stringify(out, null, 1).replace(/\[\n\s+(-?\d+),\n\s+(-?\d+)\n\s+\]/g, '[$1, $2]'));
}
