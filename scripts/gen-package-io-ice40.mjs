#!/usr/bin/env node
// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Writes core/package-io-ice40.js (#8057): the user I/O pins of every iCE40 package Silinx offers (core/devices.js
// PARTS), read from nextpnr's iCE40 chip databases (Project IceStorm's, ISC), which @yowasp/nextpnr-ice40 ships in its
// resources (ice40/chipdb-<device>.bin: no download), so that New Project gives every port of an example a free pin on a
// bare iCE40. nextpnr's chipdb, a blob of relative pointers (nextpnr's ice40/chipdb.py, its ChipInfoPOD): its bels
// (name, type, place), its packages (each pin its bel: an SB_IO's), its global networks (the pad that drives each global
// buffer, GBIN). Every pin of a package a user I/O, a clock's when its pad drives a global buffer (by the buffer's number);
// an iCE40LP4K / HX4K its own packages of the 8K's die (cm81:4k…), an iCE40UP3K the UP5K's die's. Each list in the
// pins' natural order. Its version follows the package's (package-lock.json): regenerate when nextpnr-ice40 updates.
//
//   node scripts/gen-package-io-ice40.mjs
import fs from 'node:fs';
import path from 'node:path';
import { PARTS } from '../core/devices.js';
import { tarFind } from '../packages/silinx-fpga/src/node.js';

const ROOT = path.join(import.meta.dirname, '..');

// a pin's natural order: its letters, then its number
const key = (p) => { const m = /^([A-Z]*)(\d+)$/.exec(p); return m ? [m[1].length, m[1], Number(m[2])] : [9, p, 0]; };
const natural = (a, b) => { const x = key(a), y = key(b); return x[0] - y[0] || (x[1] < y[1] ? -1 : x[1] > y[1] ? 1 : 0) || x[2] - y[2]; };

/** nextpnr's iCE40 chipdb (its bytes) read: { <package>: { io: [pin], clock: [pin] (by global buffer) } }. Its ChipInfoPOD
 *  (the blob's first relative pointer's): width, height, num_switches, then slices (a relative pointer, a count): its
 *  bels (each 20 bytes: name, type, its wires' slice, x, y, z), wires, pips, tiles, the bits' info, the non-routing tiles,
 *  its packages (each 12 bytes: name, its pins' slice; a pin 8: name, bel), the cells' timing, the global networks (each
 *  12 bytes: the buffer's x, y, its pad's x, y, z…). */
export function chipdbPackages(bytes) {
  const b = bytes, v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const i32 = (o) => v.getInt32(o, true), rel = (o) => o + i32(o);
  const str = (o) => { let e = o; while (b[e]) e++; return new TextDecoder('latin1').decode(b.subarray(o, e)); };
  const c = rel(0), bels = rel(c + 12), pkgs = rel(c + 56), npkg = i32(c + 60), gni = rel(c + 72), ngn = i32(c + 76);
  const place = (i) => { const o = bels + 20 * i; return `${b[o + 16]},${b[o + 17]},${b[o + 18]}`; };
  const gbin = Array.from({ length: ngn }, (_, g) => { const o = gni + 12 * g; return `${b[o + 2]},${b[o + 3]},${b[o + 4]}`; });
  const out = {};
  for (let k = 0; k < npkg; k++) {
    const o = pkgs + 12 * k, pins = rel(o + 4), n = i32(o + 8);
    const ps = Array.from({ length: n }, (_, j) => ({ pin: str(rel(pins + 8 * j)), g: gbin.indexOf(place(i32(pins + 8 * j + 4))) }));
    out[str(rel(o))] = { io: ps.map((p) => p.pin).sort(natural), clock: ps.filter((p) => p.g >= 0).sort((x, y) => x.g - y.g).map((p) => p.pin) };
  }
  return out;
}

// a part's chipdb (nextpnr's device), and its package's name there (a 4K's own, of the 8K's die)
const CHIPDB = { lp384: '384', lp1k: '1k', hx1k: '1k', lp4k: '8k', hx4k: '8k', lp8k: '8k', hx8k: '8k', up3k: '5k', up5k: '5k', u1k: 'u4k', u2k: 'u4k', u4k: 'u4k' };
const chipdbOf = (part) => CHIPDB[part.replace(/^ice40/, '')];
const packageIn = (db, part, pkg) => [`${pkg}:${part.replace(/^ice40[a-z]+/, '')}`, pkg].find((n) => db[n]);

if (process.argv[1] === import.meta.filename) {
  const gen = path.join(ROOT, 'node_modules/@yowasp/nextpnr-ice40/gen'), parts = [];
  for (let i = 0; fs.existsSync(path.join(gen, `nextpnr-ice40-resources.${i}.tar`)); i++) parts.push(new Uint8Array(fs.readFileSync(path.join(gen, `nextpnr-ice40-resources.${i}.tar`))));
  const dbs = new Map(), chipdb = (d) => {
    if (!dbs.has(d)) { const f = tarFind(parts, new RegExp(`(^|/)ice40/chipdb-${d}\\.bin$`)); dbs.set(d, f ? chipdbPackages(f.bytes) : null); }
    return dbs.get(d);
  };
  const out = {};
  for (const part of PARTS.filter((x) => x.family === 'ice40')) {
    const db = chipdb(chipdbOf(part.part));
    if (!db) throw new Error(`${part.part}: no chipdb`);
    for (const pkg of Object.keys(part.packages ?? {})) {
      const name = packageIn(db, part.part, pkg), r = name && db[name];
      if (!r) throw new Error(`${part.part} ${pkg}: not in nextpnr's chipdb-${chipdbOf(part.part)}`);
      if (r.io.length !== part.packages[pkg].userIo) throw new Error(`${part.part} ${pkg}: ${r.io.length} I/O pins read, its datasheet's ${part.packages[pkg].userIo}`);
      out[`${part.part}-${pkg}`] = r;
    }
  }
  // (the generated module's export, written so that this script seems to export nothing more itself)
  const EXPORT = ['export', 'const PACKAGE_IO_ICE40'].join(' ');
  fs.writeFileSync(path.join(ROOT, 'core/package-io-ice40.js'), `// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// GENERATED by scripts/gen-package-io-ice40.mjs from nextpnr's iCE40 chip databases (#8057): do not edit. The user I/O
// pins of each iCE40 package Silinx offers, by <part>-<package>: \`io\` its inputs and outputs, in the pins' natural
// order, \`clock\` the pads of its global buffers (GBIN), by the buffer's number; space-separated. Read by
// core/package-pins.js.
${EXPORT} = {
${Object.entries(out).map(([k, v]) => `  '${k}': {\n    io: '${v.io.join(' ')}',\n    clock: '${v.clock.join(' ')}',\n  },`).join('\n')}
};
`);
  console.log(Object.entries(out).map(([k, v]) => `${k}: ${v.io.length} I/O, ${v.clock.length} clock`).join('\n'));
}
