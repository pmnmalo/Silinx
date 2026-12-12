#!/usr/bin/env node
// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Writes core/package-balls-pinouts.js (#8153): the balls of the BGA packages Silinx offers whose vendors give them in
// pinout files (one module, its packages' balls at start-up: Lattice's), read from Lattice's pinout files (public on latticesemi.com, a CSV per device: each pad, its function, and its ball in each package), so
// that a bare chip's part draws each ball where the package has it, its grid, its rows' letters and its places with no
// ball, as the 7-series' are (#8123). The ECP5's packages have the same balls on every device that has them (the
// LFE5U's, LFE5UM's and LFE5UM5G's files, compared on 2026-12-12): the LFE5U-85's file gives the CABGA756, CABGA554,
// CABGA381 and CSFBGA285, the LFE5U-45's the CABGA256. Each file is checked against its SHA-256 (FILES) before it is read,
// and each package's I/O pins (core/package-io-ecp5.js, Project Trellis's) against its balls.
//
//   node scripts/gen-package-balls-pinouts.mjs [folder]   (folder: the pinout files already downloaded, <document id>.csv)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { PARTS } from '../core/devices.js';
import { PACKAGE_IO_ECP5 } from '../core/package-io-ecp5.js';
import { ballGrid, ballsTable } from './gen-package-io-xc7.mjs';

const ROOT = path.join(import.meta.dirname, '..');
const URL = 'https://www.latticesemi.com/view_document?document_id=';
/** Lattice's pinout files: each one's SHA-256 (2026-12-12), their place said (scripts/check-pins.mjs). */
export const PINNED = [{ kind: 'reported', name: 'Lattice\'s pinout files (core/package-balls-pinouts.js)', current: 'ECP5U-85 1.0, ECP5U-45 3.0',
  note: `${URL}<id>: each checked by its SHA-256 (scripts/gen-package-balls-pinouts.mjs FILES); a new pinout file: node scripts/gen-package-balls-pinouts.mjs <its folder>` }];
// each pinout file by its document's id: its SHA-256, its family, the packages read from it
const FILES = {
  50487: { name: 'ECP5U-85 Pinout', sha256: 'c97b21eca6f07893c6e4643a74221436c889c2580238537e9f679a7731ca45a3', family: 'ecp5', packages: ['cabga756', 'cabga554', 'cabga381', 'csfbga285'] },
  50486: { name: 'ECP5U-45 Pinout', sha256: '327deb708c605b8bc3cb0788537eb8bbd6a2b5396f558b1b99c0fb81c76ef1c5', family: 'ecp5', packages: ['cabga256'] },
};

/** A pinout file's text read: { <package, in lower case>: [ball] }, each package's balls (every pad's: I/O, power,
 *  ground, configuration, no connection), from its columns after the pad's (PAD, its function, its bank…). */
export function readPinout(text) {
  const lines = String(text).split(/\r?\n/), h = lines.findIndex((l) => /^PAD,/.test(l));
  if (h < 0) throw new Error('no PAD header');
  const head = lines[h].split(','), first = head.indexOf('DQS') + 1, out = {};
  head.forEach((p, i) => { if (i >= first && p) out[p.toLowerCase()] = []; });
  for (const l of lines.slice(h + 1)) {
    const r = l.split(',');
    head.forEach((p, i) => { if (i >= first && p && /^[A-Z]{1,2}\d+$/.test(r[i] ?? '')) out[p.toLowerCase()].push(r[i]); });
  }
  for (const [p, b] of Object.entries(out)) if (new Set(b).size !== b.length) throw new Error(`${p}: a ball listed twice`);
  return out;
}

if (process.argv[1] === import.meta.filename) {
  const dir = process.argv[2], balls = {};
  for (const [id, f] of Object.entries(FILES)) {
    const bytes = dir ? fs.readFileSync(path.join(dir, `${id}.csv`)) : Buffer.from(await (await fetch(`${URL}${id}`)).arrayBuffer());
    const sha = crypto.createHash('sha256').update(bytes).digest('hex');
    if (sha !== f.sha256) throw new Error(`${f.name}: SHA-256 ${sha}, not ${f.sha256} (FILES)`);
    const r = readPinout(bytes.toString('utf8'));
    for (const p of f.packages) {
      const n = Number(/\d+$/.exec(p)[0]);
      if (r[p]?.length !== n) throw new Error(`${f.name} ${p}: ${r[p]?.length ?? 0} balls read, not ${n}`);
      balls[`${f.family}:${p}`] = { balls: new Set(r[p]), ...ballGrid(r[p]) };
    }
  }
  // each part's BGA packages, their I/O pins among the package's balls
  const out = {};
  for (const part of PARTS.filter((x) => x.family === 'ecp5')) {
    for (const pkg of Object.keys(part.packages ?? {}).filter((p) => !/^tqfp/.test(p))) {
      const k = `${part.part}-${pkg}`, b = balls[`ecp5:${pkg}`];
      if (!b) throw new Error(`${k}: no pinout file gives its balls`);
      const io = PACKAGE_IO_ECP5[k] ? PACKAGE_IO_ECP5[k].io.split(' ') : [];
      const lost = io.filter((x) => !b.balls.has(x));
      if (lost.length) throw new Error(`${k}: I/O pins not among its balls: ${lost.join(' ')}`);
      out[k] = `ecp5:${pkg}`;
    }
  }
  // (the generated module's export, written so that this script seems to export nothing more itself; each package's
  // balls written once, its parts' packages listed)
  const EXPORT = (n) => ['export', `const ${n}`].join(' ');
  fs.writeFileSync(path.join(ROOT, 'core/package-balls-pinouts.js'), `// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// GENERATED by scripts/gen-package-balls-pinouts.mjs from Lattice's pinout files (#8153): do not edit. The balls of each
// Lattice BGA package whose balls Silinx knows, by <part>-<package>: \`grid\` its side (its rows JEDEC's, A…, no I, O, Q,
// S, X, Z; its columns 1…), \`absent\` the places of its grid with no ball, by row, space-separated (a row's columns
// together, its runs as ranges: A1,6,12 G1-26). Read by core/circuit-parts.js chipPart.
${EXPORT('PACKAGE_BALLS_PINOUTS')} = ${ballsTable(Object.fromEntries(Object.entries(out).map(([k, v]) => [k, balls[v]])))};
`);
}
