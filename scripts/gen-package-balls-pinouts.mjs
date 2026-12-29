#!/usr/bin/env node
// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Writes core/package-balls-pinouts.js (#8153, #8159): the balls of the BGA packages Silinx offers whose vendors give them in
// pinout files, read from them, so that a bare chip's part draws each ball where the package has it, its grid, its rows'
// letters and its places with no ball, as the 7-series' are (#8123); a package its part draws right by its balls' count
// left out (scripts/gen-package-io-xc7.mjs ballsTable: the module at start-up kept short).
//   - Lattice's pinout files (public on latticesemi.com): the ECP5's, a CSV per device, each pad and its ball in each
//     package; its packages have the same balls on every device that has them (the LFE5U's, LFE5UM's and LFE5UM5G's
//     files, compared on 2026-12-12): the LFE5U-85's file gives the CABGA756, CABGA554, CABGA381 and CSFBGA285, the
//     LFE5U-45's the CABGA256 (#8153). The iCE40's, a workbook per device (#8159): its BGAs (a CB132's 14 by 14 grid,
//     depopulated; a UWG30's 6 rows of 5), and its QN84, a QFN of two rows of pads, A1…A48 and B1…B36 (`pads`).
//     The CrossLink-NX's LIFCL-17 (#11573), a CSV as the ECP5's: its BGAs, named there as its datasheet names them
//     (WLCSP72 the UWG72, 8 rows of 9).
//   - Intel's pin-out files (scripts/gen-package-io-intel.mjs's, #8057): a Cyclone V SE's U23, 28 by 28, its 112 places
//     with no ball (#8159).
// Each file is checked against its SHA-256 (FILES, gen-package-io-intel.mjs's) before it is read, and each package's I/O
// pins (core/package-io-ecp5.js, core/package-io-ice40.js, core/package-io-nexus.js, core/package-io-intel.js) against its balls.
//
//   node scripts/gen-package-balls-pinouts.mjs [folder]   (folder: the pinout files already downloaded, Lattice's
//   <document id>.csv or .xlsx, Intel's <part>.txt, 10m50da.zip)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { PARTS } from '../core/devices.js';
import { PACKAGE_IO_ECP5 } from '../core/package-io-ecp5.js';
import { PACKAGE_IO_ICE40 } from '../core/package-io-ice40.js';
import { PACKAGE_IO_NEXUS } from '../core/package-io-nexus.js';
import { PACKAGE_IO_INTEL } from '../core/package-io-intel.js';
import { countGrid } from '../core/circuit-parts.js';
import { ballGrid, ballsTable } from './gen-package-io-xc7.mjs';
import { xlsxSheets, intelPackages } from './gen-package-io-intel.mjs';

const ROOT = path.join(import.meta.dirname, '..');
const URL = 'https://www.latticesemi.com/view_document?document_id=';
/** Lattice's pinout files: each one's SHA-256 (2026-12-12; the LIFCL-17's 2026-12-29), their place said (scripts/check-pins.mjs). */
export const PINNED = [{ kind: 'reported', name: 'Lattice\'s pinout files (core/package-balls-pinouts.js)', current: 'ECP5U-85 1.0, ECP5U-45 3.0, iCE40 pinouts (2026-12-12), LIFCL-17 0.92 (2026-12-29)',
  note: `${URL}<id>: each checked by its SHA-256 (scripts/gen-package-balls-pinouts.mjs FILES); a new pinout file: node scripts/gen-package-balls-pinouts.mjs <its folder>` }];
// each pinout file by its document's id: its SHA-256, its family, the packages read from it (the ECP5's), the parts it
// gives (the iCE40's: every one's BGAs and QN84), a Nexus part and its packages by the file's names
const FILES = {
  50487: { name: 'ECP5U-85 Pinout', sha256: 'c97b21eca6f07893c6e4643a74221436c889c2580238537e9f679a7731ca45a3', family: 'ecp5', packages: ['cabga756', 'cabga554', 'cabga381', 'csfbga285'] },
  50486: { name: 'ECP5U-45 Pinout', sha256: '327deb708c605b8bc3cb0788537eb8bbd6a2b5396f558b1b99c0fb81c76ef1c5', family: 'ecp5', packages: ['cabga256'] },
  49391: { name: 'iCE40 Pinout LP384', sha256: '8221e88134ec3cfc6784e4258986eec92de6a78776c2a43469109592ab23046b', family: 'ice40', parts: ['ice40lp384'] },
  49387: { name: 'iCE40 Pinout LP1K', sha256: '5ad5a17e9719a3dcea02a1831c1370317551dc04614bb9d518c269ba0ac209da', family: 'ice40', parts: ['ice40lp1k'] },
  49388: { name: 'iCE40 Pinout LP4K', sha256: '0f0c2707ce6b1ae26855a630ec6f9a9cd9b75c939704c52c684d4152451c9566', family: 'ice40', parts: ['ice40lp4k'] },
  49390: { name: 'iCE40 Pinout LP8K', sha256: 'ac68910f01bc671a252ee916f0926a90b0a4fe9ec36b34a93c344a07ab616089', family: 'ice40', parts: ['ice40lp8k'] },
  49383: { name: 'iCE40 Pinout HX1K', sha256: '25954a28ca00c39545d87c396435a112a3b857206bcbe653a2e5ad8f7168293b', family: 'ice40', parts: ['ice40hx1k'] },
  49385: { name: 'iCE40 Pinout HX4K', sha256: '94b070fa63bd4ccc16b6c55256dffcaf5b33f7ccc61080033d2c793119189547', family: 'ice40', parts: ['ice40hx4k'] },
  49386: { name: 'iCE40 Pinout HX8K', sha256: '877cd985b893426908ed6dedc46934f8d6d0f85234de83b44b170f3c22462fdd', family: 'ice40', parts: ['ice40hx8k'] },
  51970: { name: 'iCE40UP3K Pinout', sha256: 'ed52f17bb840afc2698a0372f76059e2b7bfef867453382932db6643acf7fdaf', family: 'ice40', parts: ['ice40up3k'] },
  51971: { name: 'iCE40UP5K Pinout', sha256: 'cee14ad47beaf22298246228e913e539c87e33bf078e04d65988d1a24237d938', family: 'ice40', parts: ['ice40up5k'] },
  53007: { name: 'LIFCL-17 Pinout', sha256: '282f1fe9aa552bb87de26f56c3a5fb62ed06680eb877029fbf5eb25cdb96fa7f', family: 'nexus', part: 'lifcl-17', packages: { csfbga121: 'mg121', wlcsp72: 'uwg72', cabga256: 'bg256' } },
};

/** An ECP5 or Nexus pinout file's text read: { <package, in lower case>: [ball] }, each package's balls (every pad's: I/O, power,
 *  ground, configuration, no connection), from its columns after the pad's (PAD, a Nexus's PADN, its function, its bank…). */
export function readPinout(text) {
  const lines = String(text).split(/\r?\n/), h = lines.findIndex((l) => /^PADN?,/.test(l));
  if (h < 0) throw new Error('no PAD header');
  const head = lines[h].split(','), first = Math.max(head.indexOf('DQS'), head.indexOf('HIGHSPEED')) + 1, out = {};
  head.forEach((p, i) => { if (i >= first && p) out[p.toLowerCase()] = []; });
  for (const l of lines.slice(h + 1)) {
    const r = l.split(',');
    head.forEach((p, i) => { if (i >= first && p && /^[A-Z]{1,2}\d+$/.test(r[i] ?? '')) out[p.toLowerCase()].push(r[i]); });
  }
  for (const [p, b] of Object.entries(out)) if (new Set(b).size !== b.length) throw new Error(`${p}: a ball listed twice`);
  return out;
}

/** An iCE40 pinout workbook's sheet read (its rows of cells): { <package, in lower case>: [ball or pad] }, each package's
 *  (its column's header's name, (CB132), or the name alone, UWG30) balls, its pins' (QFN's, TQFP's numbers too). */
export function readIce40Pinout(rows) {
  const h = rows.findIndex((r) => r.some((x) => /^bank$/i.test(x))), out = {};
  if (h < 0) throw new Error('no Bank header');
  const head = rows[h].map((x, i) => (i > rows[h].findIndex((y) => /^bank$/i.test(y)) ? (/\((\w+)\)/.exec(x)?.[1] ?? /^\s*([A-Z]+\d+[A-Z]*)\s*$/.exec(x)?.[1] ?? null) : null));
  head.forEach((p) => { if (p) out[p.toLowerCase()] = []; });
  for (const r of rows.slice(h + 1)) head.forEach((p, i) => { if (p && /^[A-Z]{0,2}\d+$/.test(r[i] ?? '')) out[p.toLowerCase()].push(r[i]); });
  for (const [p, b] of Object.entries(out)) if (new Set(b).size !== b.length) throw new Error(`${p}: a ball listed twice`);
  return out;
}

/** A QFN's two rows of pads (A1…An, B1…Bm) from its pads' names: [n, m], or null (one row, or a row's pads not all
 *  there, or not four sides' each). */
export function padRows(pads) {
  const n = (l) => pads.filter((x) => x.startsWith(l)).length, [a, b] = [n('A'), n('B')];
  if (!a || !b || a + b !== pads.length || a % 4 || b % 4) return null;
  const all = new Set(pads);
  for (const [l, c] of [['A', a], ['B', b]]) for (let i = 1; i <= c; i++) if (!all.has(`${l}${i}`)) return null;
  return [a, b];
}

if (process.argv[1] === import.meta.filename) {
  const dir = process.argv[2];
  const pkgs = {}, out = {}, read = (id) => dir ? fs.readFileSync(path.join(dir, `${id}.${FILES[id].family === 'ice40' ? 'xlsx' : 'csv'}`)) : fetch(`${URL}${id}`).then(async (r) => Buffer.from(await r.arrayBuffer()));
  // (each package's balls, and the I/O pins a package's must hold)
  const add = (k, list, io) => {
    const pads = /^qn/.test(k.slice(k.lastIndexOf('-') + 1)) ? padRows(list) : null;
    if (/^qn/.test(k.slice(k.lastIndexOf('-') + 1)) && !pads) throw new Error(`${k}: not two rows of pads (A…, B…)`);
    const lost = io.filter((x) => !list.includes(x));
    if (lost.length) throw new Error(`${k}: I/O pins not among its balls: ${lost.join(' ')}`);
    out[k] = pads ? { pads, absent: [] } : ballGrid(list);
  };
  for (const [id, f] of Object.entries(FILES)) {
    const bytes = await read(id), sha = crypto.createHash('sha256').update(bytes).digest('hex');
    if (sha !== f.sha256) throw new Error(`${f.name}: SHA-256 ${sha}, not ${f.sha256} (FILES)`);
    if (f.family === 'ecp5') {
      const r = readPinout(bytes.toString('utf8'));
      for (const p of f.packages) {
        const n = Number(/\d+$/.exec(p)[0]);
        if (r[p]?.length !== n) throw new Error(`${f.name} ${p}: ${r[p]?.length ?? 0} balls read, not ${n}`);
        pkgs[p] = r[p];
      }
      continue;
    }
    if (f.family === 'nexus') {
      const r = readPinout(bytes.toString('utf8'));
      for (const [p, pkg] of Object.entries(f.packages)) {
        const n = Number(/\d+$/.exec(p)[0]);
        if (r[p]?.length !== n) throw new Error(`${f.name} ${p}: ${r[p]?.length ?? 0} balls read, not ${n}`);
        add(`${f.part}-${pkg}`, r[p], PACKAGE_IO_NEXUS[`${f.part}-${pkg}`].io.split(' '));
      }
      continue;
    }
    // (an iCE40's: its first sheet; a package as Silinx names it, its column's name its start, SWG16 the SWG16TR)
    const r = readIce40Pinout(Object.values(await xlsxSheets(bytes))[0]);
    for (const part of PARTS.filter((x) => f.parts.includes(x.part))) {
      for (const pkg of Object.keys(part.packages ?? {}).filter((p) => countGrid(p) || /^qn84/.test(p))) {
        const col = Object.keys(r).find((c) => pkg === c || pkg.startsWith(c) && /^[a-z]+$/.test(pkg.slice(c.length)));
        if (!col) throw new Error(`${part.part} ${pkg}: not in ${f.name}`);
        add(`${part.part}-${pkg}`, r[col], PACKAGE_IO_ICE40[`${part.part}-${pkg}`]?.io.split(' ') ?? []);
      }
    }
  }
  // (every ECP5 part's BGAs, the same balls on each)
  for (const part of PARTS.filter((x) => x.family === 'ecp5')) {
    for (const pkg of Object.keys(part.packages ?? {}).filter((p) => countGrid(p))) {
      if (!pkgs[pkg]) throw new Error(`${part.part}-${pkg}: no pinout file gives its balls`);
      add(`${part.part}-${pkg}`, pkgs[pkg], PACKAGE_IO_ECP5[`${part.part}-${pkg}`]?.io.split(' ') ?? []);
    }
  }
  // (Intel's: its pin-out files' balls, its pins PIN_A8)
  for (const [k, p] of Object.entries(await intelPackages(dir))) {
    const io = PACKAGE_IO_INTEL[k], pins = io ? [...io.io.split(' '), ...io.input.split(' ')].filter(Boolean).map((x) => x.replace(/^PIN_/, '')) : [];
    add(k, p.balls, pins);
  }
  // (the generated module's export, written so that this script seems to export nothing more itself; each package's
  // balls written once, its parts' packages listed)
  const EXPORT = (n) => ['export', `const ${n}`].join(' ');
  fs.writeFileSync(path.join(ROOT, 'core/package-balls-pinouts.js'), `// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// GENERATED by scripts/gen-package-balls-pinouts.mjs from Lattice's and Intel's pinout files (#8153, #8159, #11573): do not edit.
// The balls of each package whose balls Silinx knows from them and its chip part draws not right by their count, by
// <part>-<package>: \`grid\` its columns (its rows JEDEC's, A…, no I, O, Q, S, X, Z; its columns 1…), \`rows\` its rows
// when not as many, \`absent\` the places of its grid with no ball, by row, space-separated (a row's columns together,
// its runs as ranges: A1,6,12 G1-26); a QFN of two rows of pads, \`pads\` their counts (A…, B…). Read by
// core/circuit-parts.js chipPart.
${EXPORT('PACKAGE_BALLS_PINOUTS')} = ${ballsTable(out)};
`);
}
