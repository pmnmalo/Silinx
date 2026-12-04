// A Spartan-6 part's configuration columns (bitstream.js COLUMNS: the frames of each major in a row) from its device
// description's grid (#7066): a major is a column of switch boxes (INT, IOI_INT, INT_BRAM, INT_GCLK) and the logic right
// of it, after the first major of 4 frames (the left I/O's). The rule, from the XC6SLX16's and XC6SLX45's majors that
// bitgen's multi-frame writes measured (#724): a CLEXL 30 frames, a CLEXM 31, a block RAM 25, a DSP48A1 24, the left and
// right I/O 30, the CLEXL beside the CMTs and the clock column 31 (the column without switch boxes is its major's), and a
// DSP48A1 column that a GTP's wires feed through (GTPDUAL_DSP_FEEDTHRU, the XC6SLX45's right one) 31.
//   node research/s6/columns6.mjs <part>    e.g. xc6slx9csg324-3
import { fileURLToPath } from 'node:url';
import { loadDeviceCache } from '../../src/fpga/device-node.js';

const SWITCH = /^(INT|IOI_INT|INT_BRAM|INT_GCLK)$/;
/** The kind of a grid column's logic, by the tile types it holds. */
const KINDS = [['CLEXL', 'XL'], ['CLEXM', 'XM'], ['BRAMSITE2', 'BRAM'], ['MACCSITE2', 'DSP'], ['IOI_LTERM', 'IO'], ['IOI_RTERM', 'IO']];
const FRAMES = { XL: 30, XM: 31, BRAM: 25, DSP: 24, IO: 30, CENTER: 31, DSP_GTP: 31 };

/** The majors of a device's grid: [{ column (the switch boxes'), kind, frames }], the first major (4 frames) left out. */
export function gridMajors(device) {
  const cols = [];
  for (let k = 0; k < device.tileCount; k++) (cols[device.tileCol[k]] ??= new Set()).add(device.tileType(k));
  const kind = c => { for (const [t, k] of KINDS) if (cols[c]?.has(t)) return k; return null; };
  const center = c => cols[c]?.has('CLKC') || [...(cols[c] ?? [])].some(t => /^CMT_/.test(t));
  const majors = [];
  for (let c = 0; c < cols.length; c++) {
    if (![...(cols[c] ?? [])].some(t => SWITCH.test(t))) continue;
    // (the logic right of the switch boxes; the right I/O's beyond their own columns, the left I/O's left of them)
    const k = kind(c + 1) ?? kind(c + 2) ?? kind(c + 3) ?? kind(c - 1);
    if (!k) throw new Error(`no logic beside the switch boxes of column ${c}`);
    const gtp = k === 'DSP' && [c + 1, c + 2].some(j => cols[j]?.has('GTPDUAL_DSP_FEEDTHRU'));
    const k2 = k === 'XL' && (center(c + 2) || center(c + 3)) ? 'CENTER' : gtp ? 'DSP_GTP' : k;
    majors.push({ column: c, kind: k2, frames: FRAMES[k2] });
  }
  return majors;
}

/** COLUMNS of a device: the first major's 4 frames, then each major's. */
export const gridColumns = device => [4, ...gridMajors(device).map(m => m.frames)];

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const part = process.argv[2];
  if (!part) { console.error('usage: node research/s6/columns6.mjs <part>'); process.exit(2); }
  const cols = gridColumns(loadDeviceCache(part));
  console.log(`${part}: ${cols.length} majors, ${cols.reduce((a, b) => a + b, 0) + 2} frames a row: [${cols.join(', ')}]`);
}
