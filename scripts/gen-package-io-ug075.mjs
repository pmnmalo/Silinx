#!/usr/bin/env node
// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Writes core/package-io-ug075.js (#11180): the user I/O and global clock pins of the XC4VLX15 FF676, of which Xilinx publishes no
// package file (scripts/gen-package-io-xc7.mjs), read from its Virtex-4 FPGA Packaging and Pinout Specification, UG075 v3.3
// (2008-09-19), Table 2-4: each ball, its name, and whether the LX15 has no connection there. The guide is given as a file, checked
// by its SHA-256, never kept in the repository; its text is taken by pdftotext (poppler). Before anything is written, its tables of
// the SF363 and the FF668 (2-1, 2-2), read the same way, are checked against those packages' files' pins (core/package-io-virtex.js).
//
//   node scripts/gen-package-io-ug075.mjs <ug075.pdf>
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { PARTS } from '../core/devices.js';
import { PACKAGE_IO_VIRTEX } from '../core/package-io-virtex.js';

const ROOT = path.join(import.meta.dirname, '..');
const SHA256 = 'd40db33435b36678a71f39238bcd927bab1d295a5b41a2c01207987d2a4ea921';
/** The guide, its place said (scripts/check-pins.mjs). */
export const PINNED = [{ kind: 'reported', name: 'Xilinx\'s Virtex-4 pinout guide (core/package-io-ug075.js)', current: 'UG075 v3.3 (2008-09-19)',
  note: 'Xilinx UG075, checked by its SHA-256 (scripts/gen-package-io-ug075.mjs); Virtex-4 is in its last version, its pinouts do not change' }];
/** The packages of the guide read, by their tables' names: their balls' count. */
const BALLS = { SF363: 363, FF668: 668, FF676: 676 };

const natural = (a, b) => a.localeCompare(b, 'en', { numeric: true });
/** Pins in their natural order: A3, B1, … Z9, AA1. */
const byPin = (a, b) => /^[A-Z]+/.exec(a)[0].length - /^[A-Z]+/.exec(b)[0].length || natural(a, b);

/** The guide's text (pdftotext -layout) read: { SF363: [{ name, pin, nc (no connection in the smaller devices) }], … }, the packages
 *  of BALLS. A table's rows go on over its pages, "(Continued)", till another table or the diagrams' chapter. */
export function readGuide(text) {
  const out = Object.fromEntries(Object.keys(BALLS).map((k) => [k, []]));
  let at = null;
  for (const l of String(text).split(/\r?\n/)) {
    const h = /Table (\d)-\d+:\s+(\w+)/.exec(l);
    if (h) at = h[1] === '2' ? h[2] : null;
    const m = /^\s*(?:\d+|N\/A)?\s*([A-Z][\w/]*)(?:\s*\(\d\))?\s+([A-Z]{1,2}\d{1,2})(?:\s+(NC))?\s*$/.exec(l);
    if (m && out[at]) out[at].push({ name: m[1], pin: m[2], nc: !!m[3] });
  }
  return out;
}

/** A package's pins from its rows: { io: [pin] (IO_…), clock: [pin] (GC, the P pins first) }; `nc`: without those of no connection. */
export function guidePins(rows, { nc = false } = {}) {
  const io = rows.filter((r) => /^IO_/.test(r.name) && !(nc && r.nc)), p = (r) => (/^IO_L\d+P_/.test(r.name) ? 0 : 1);
  return { io: io.map((r) => r.pin).sort(byPin), clock: io.filter((r) => /_GC(_|$)/.test(r.name)).sort((a, b) => p(a) - p(b) || byPin(a.pin, b.pin)).map((r) => r.pin) };
}

/** What the guide read (readGuide's) says otherwise than the packages' files (`known`: PACKAGE_IO_VIRTEX), the XC4VLX15's and
 *  XC4VLX25's SF363 and FF668, and than each package's count of balls: [text], empty when all is the same. */
export function guideDifferences(guide, known = PACKAGE_IO_VIRTEX) {
  const out = [];
  for (const [pkg, n] of Object.entries(BALLS)) {
    const pins = new Set(guide[pkg].map((r) => r.pin));
    if (pins.size !== n || guide[pkg].length !== n) out.push(`${pkg}: ${guide[pkg].length} rows, ${pins.size} balls, not ${n}`);
  }
  for (const part of ['xc4vlx15', 'xc4vlx25']) {
    for (const pkg of ['SF363', 'FF668']) {
      const its = known[`${part}-${pkg.toLowerCase()}`], read = guidePins(guide[pkg], { nc: part === 'xc4vlx15' });
      for (const k of ['io', 'clock']) if (read[k].join(' ') !== its[k]) out.push(`${part} ${pkg}: its ${k} pins not its package file's`);
    }
  }
  return out;
}

if (process.argv[1] === import.meta.filename) {
  const file = process.argv[2];
  if (!file) throw new Error('usage: node scripts/gen-package-io-ug075.mjs <ug075.pdf>');
  const sha = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  if (sha !== SHA256) throw new Error(`${file}: SHA-256 ${sha}, not ${SHA256}`);
  const guide = readGuide(execFileSync('pdftotext', ['-layout', file, '-'], { encoding: 'utf8', maxBuffer: 1 << 26 }));
  const wrong = guideDifferences(guide);
  if (wrong.length) throw new Error(wrong.join('\n'));
  const r = guidePins(guide.FF676, { nc: true }), want = PARTS.find((p) => p.part === 'xc4vlx15').packages.ff676.userIo;
  if (r.io.length !== want) throw new Error(`FF676: ${r.io.length} I/O pins read, its datasheet's ${want}`);
  // (the generated module's export, written so that this script seems to export nothing more itself)
  fs.writeFileSync(path.join(ROOT, 'core/package-io-ug075.js'), `// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// GENERATED by scripts/gen-package-io-ug075.mjs from Xilinx's UG075 v3.3, Table 2-4 (#11180): do not edit. The user I/O pins of
// the XC4VLX15 FF676, of which Xilinx publishes no package file: \`io\` its inputs and outputs (its IO_ pins), in the pins' natural
// order, \`clock\` its global clocks' (GC), their P pins first; space-separated. Read by core/package-pins.js.
${['export', 'const PACKAGE_IO_UG075'].join(' ')} = {
  'xc4vlx15-ff676': {
    io: '${r.io.join(' ')}',
    clock: '${r.clock.join(' ')}',
  },
};
`);
  console.log(`xc4vlx15-ff676: ${r.io.length} I/O, ${r.clock.length} clock, ${guide.FF676.length} balls; the SF363 and the FF668 as their package files`);
}
