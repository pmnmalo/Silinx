// The bit database of a Spartan-3E device (packages/silinx-fpga/bitdb/*.json) for the experiments that build it: the loader is
// packages/silinx-fpga/src/fpga/bitdb-node.js (the open flow's, #407), here with the experiments' default part (PART) and
// their helpers (edges, windowKeyOf). The files are described there.
import fs from 'node:fs';
import path from 'node:path';
import { splitPart, mergeTiles, withDcmClkinGclk, DCM_ROUTED } from '../../src/fpga/bitdb.js';
import * as node from '../../src/fpga/bitdb-node.js';
import { tileOf, tileBase } from '../../src/fpga/bitgen.js';
import { findDeviceGraph } from '../../src/fpga/device-node.js';

// (the database's logic is packages/silinx-fpga/src/fpga/bitdb.js, shared with the browser; its loader packages/silinx-fpga/src/fpga/bitdb-node.js,
// the open flow's, #407: this module gives the experiments both, with their default part)
export { splitPart, mergeTiles, withDcmClkinGclk, DCM_ROUTED };

/** The database's folder: packages/silinx-fpga/bitdb, or SILINX_BITDB, a folder of one's own (a copy of it, where the
 *  experiments write a die that is being measured: measure-die.mjs, #10099). */
const OWN = process.env.SILINX_BITDB ? path.resolve(process.env.SILINX_BITDB) : null;
export const DB_DIR = OWN || node.DB_DIR;
export const dbPackages = OWN ? (device, dir = OWN) => node.dbPackages(device, dir) : node.dbPackages;
export const hasBitDb = OWN ? (device, opts = {}) => node.hasBitDb(device, { dir: OWN, ...opts }) : node.hasBitDb;
export const readDbFiles = OWN ? (device, opts = {}) => node.readDbFiles(device, { dir: OWN, ...opts }) : node.readDbFiles;

/** The parts whose database is complete to their package's pads and whose device description is there, the smallest device first ('xc3s250ecp132-4'…). */
export function dbParts(dir = DB_DIR) {
  return fs.readdirSync(dir).map(f => /^xc3s(\d+)e-([a-z]+\d+)-pads\.json$/.exec(f)).filter(m => m && hasBitDb(`xc3s${m[1]}e`, { dir }) && findDeviceGraph(`xc3s${m[1]}e${m[2]}-4`))
    .sort((a, b) => a[1] - b[1] || a[2].localeCompare(b[2])).map(m => `xc3s${m[1]}e${m[2]}-4`);
}

// the dies measured in October 2026: the notes of their files, as they were written
const STAGE_F = ['xc3s100e', 'xc3s250e', 'xc3s500e', 'xc3s1200e'];
/** When a file's values were measured, for its `source`: the text given for those four dies; for another, its name and
 *  the day (MEASURED=2027-01-31, default today). */
export function measuredOn(part, text) {
  const { device } = splitPart(part);
  return STAGE_F.includes(device) ? text : `${process.env.MEASURED || new Date().toISOString().slice(0, 10)} (${device.toUpperCase()})`;
}

/** The part of the experiments (environment PART, default the Basys2-250's XC3S250E-CP132). */
export const PART = process.env.PART || 'xc3s250ecp132-4';

/** The I/O column on the right and the I/O row at the top of a layout: { maxX, maxY }. */
export function edges(layout) {
  return { maxX: Math.max(...Object.keys(layout.cols).map(Number)), maxY: Math.max(...Object.keys(layout.rows).map(Number)) };
}

/** The bit database of a part (default PART), ready for bitgen() (packages/silinx-fpga/src/fpga/bitdb-node.js loadDb). */
export const loadDb = (part = PART, opts = {}) => node.loadDb(part, { dir: DB_DIR, ...opts });

/** The window of a tile in the frame data by tile name ("frame:bit" where it starts, from the layout;
 *  null when the layout does not place it, or for a device without a database yet): tiles with the same
 *  window (CLKL_X0Y17 and LIOIS_CLK_PCI_X0Y17) need different codewords in a PIP batch
 *  (separateWindows in lib.mjs, #48). */
export function windowKeyOf(part = PART) {
  if (!hasBitDb(splitPart(part).device)) return () => null;
  const db = loadDb(part);
  return t => { const tt = tileOf(t, db), b = tt && tileBase(tt, db); return b ? `${b.frame}:${b.bit}` : null; };
}
