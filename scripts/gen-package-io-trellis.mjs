#!/usr/bin/env node
// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Writes core/package-io-ecp5.js and core/package-io-machxo.js (#8057): the user I/O pins of every ECP5, MachXO2 and
// MachXO3 package Silinx offers (core/devices.js PARTS), read from Project Trellis's databases (YosysHQ/prjtrellis-db,
// MIT), which @yowasp/nextpnr-ecp5 and @yowasp/nextpnr-machxo2 ship in their resources
// (trellis/database/<family>/<device>/iodb.json: no download), so that New Project gives every port of an example a free
// pin on a bare chip. Trellis's iodb: by package, each pin its PIO's place; by PIO, its bank and its function. Every pin
// of a package a user I/O, a clock's when its PIO's function is a primary clock's true input (PCLKT, by its bank and
// number); an LFE5UM / LFE5UM5G its LFE5U's die's (its TQFP144 Trellis gives the LFE5U only), an LCMXO2-640U the
// LCMXO2-1200's (its die). A MachXO2's or MachXO3's pins with a configuration function (JTAG, SPI, PROGRAMN, DONE…: an I/O
// once configured) listed last, so that a default pin is another first; Trellis lists one pin more than the datasheet's
// user I/O count on each of their packages (checked). A package Trellis has not, the LCMXO3-4300's CABGA400 (#8212), is
// read from Lattice's pinout file (public on latticesemi.com: each pad, its function, its dual function, its ball in each
// package; checked by its SHA-256, PINOUTS) as Trellis's are: its pins the same one more than the datasheet's count, its
// configuration's last; the reader checked on the LCMXO3-6900's pinout file, each of its packages the same pins as
// Trellis's. Each list in the pins' natural order. Its version follows the packages' (package-lock.json): regenerate when
// nextpnr-ecp5 or nextpnr-machxo2 updates.
//
//   node scripts/gen-package-io-trellis.mjs [folder]   (folder: Lattice's pinout files already downloaded, <document id>.csv)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { PARTS } from '../core/devices.js';
import { tarFind } from '../packages/silinx-fpga/src/node.js';

const ROOT = path.join(import.meta.dirname, '..');
const URL = 'https://www.latticesemi.com/view_document?document_id=';
/** Lattice's MachXO3 pinout files: each one's SHA-256 (2026-12-12), their place said (scripts/check-pins.mjs). */
export const PINNED = [{ kind: 'reported', name: 'Lattice\'s MachXO3 pinout files (core/package-io-machxo.js)', current: 'MachXO3-4300 400 Ball 1.1, MachXO3-6900 1.2 (2026-12-12)',
  note: `${URL}<id>: each checked by its SHA-256 (scripts/gen-package-io-trellis.mjs PINOUTS); a new pinout file: node scripts/gen-package-io-trellis.mjs <its folder>` }];
// each pinout file by its document's id: its SHA-256, the Trellis device whose packages it gives (`check`: those Trellis
// has, read to check the reader against them)
const PINOUTS = {
  50660: { name: 'MachXO3-4300 Pinout 400 Ball', sha256: '0ee8bd4040df1b30bffc65a05b68c0e03e5a90bfea130b35d464f5616dd82324', device: 'LCMXO3-4300' },
  50412: { name: 'MachXO3-6900 Pinout', sha256: 'aeec3e82b6d7c51974256a08c265e1b1dd7c1e2632b1efe868fb9f07ac8c219d', device: 'LCMXO3-6900', check: true },
};

// a pin's natural order: its letters, then its number
const key = (p) => { const m = /^([A-Z]*)(\d+)$/.exec(p); return m ? [m[1].length, m[1], Number(m[2])] : [9, p, 0]; };
const natural = (a, b) => { const x = key(a), y = key(b); return x[0] - y[0] || (x[1] < y[1] ? -1 : x[1] > y[1] ? 1 : 0) || x[2] - y[2]; };

/** A package's pins in a Trellis iodb (its JSON read) and package (its name there): { io: [pin], clock: [pin] (PCLKT's,
 *  by function) }, or null (no such package). */
export function iodbPins(iodb, pkg, { configLast = false } = {}) {
  const pins = iodb?.packages?.[pkg];
  if (!pins) return null;
  const fn = new Map((iodb.pio_metadata ?? []).map((m) => [`${m.row},${m.col},${m.pio}`, m.function ?? '']));
  const f = (v) => fn.get(`${v.row},${v.col},${v.pio}`) ?? '', pclk = (v) => /(?:^|\/)PCLKT(\d+)_(\d+)$/.exec(f(v));
  const clock = Object.entries(pins).filter(([, v]) => pclk(v)).sort((a, b) => { const x = pclk(a[1]), y = pclk(b[1]); return x[1] - y[1] || x[2] - y[2]; });
  // (a configuration pin last: its function a JTAG's, an SPI's, the configuration's)
  const config = (p) => configLast && CONFIG.test(f(pins[p]));
  const io = Object.keys(pins).sort(natural);
  return { io: [...io.filter((p) => !config(p)), ...io.filter(config)], clock: clock.map(([p]) => p).filter((p) => !config(p)) };
}
/** A Lattice pinout file's text (its CSV) read as a Trellis iodb (#8212): { packages: { <package, its column's name>:
 *  { ball: its pad } }, pio_metadata: [its pad's dual function] }: each pad of the PIOs' (PL2A, PT36D…), its ball in
 *  each package that bonds it; iodbPins reads it. */
export function pinoutIodb(text) {
  const lines = String(text).split(/\r?\n/), h = lines.findIndex((l) => /^PAD,/.test(l));
  if (h < 0) throw new Error('no PAD header');
  const head = lines[h].split(','), first = head.indexOf('I/O Grouping') + 1, packages = {}, pio_metadata = [];
  head.forEach((p, i) => { if (i >= first && p) packages[p] = {}; });
  for (const l of lines.slice(h + 1)) {
    const r = l.split(',');
    if (!/^P[LRTB]\d+[A-D]$/.test(r[1] ?? '')) continue;
    const at = { row: 0, col: pio_metadata.length, pio: 0 };
    pio_metadata.push({ ...at, function: r[3] === '-' ? '' : r[3] });
    head.forEach((p, i) => {
      if (i < first || !p || !/^[A-Z]{1,2}\d+$/.test(r[i] ?? '')) return;
      if (packages[p][r[i]]) throw new Error(`${p}: ${r[i]} listed twice`);
      packages[p][r[i]] = at;
    });
  }
  return { packages, pio_metadata };
}

const CONFIG = /^(TMS|TCK|TDI|TDO|JTAGENB|PROGRAMN|INITN|DONE|SN|MCLK|SO|SI|CSSPIN)\b/;

// a part's device in Trellis's database: its LFE5U's for a package the LFE5UM's lacks; a MachXO2's or MachXO3's by its
// family and size (LCMXO2-1200, an LCMXO2-640U the LCMXO2-1200's die)
const trellisDevice = (part, pkg, has) => {
  const d = part.toUpperCase(), xo = /^(LCMXO\d)[A-Z]*-(\d+)/.exec(d);
  if (xo) return `${xo[1]}-${xo[2] === '640' && /^LCMXO2-640U/.test(d) ? '1200' : xo[2]}`;
  return has(d, pkg) ? d : d.replace(/^LFE5UM5?G?-/, 'LFE5U-');
};
// a MachXO2's or MachXO3's package by its name in Trellis (Silinx's names are Lattice's ordering codes')
const XO_PACKAGE = { tg100: 'TQFP100', tg144: 'TQFP144', sg32: 'QFN32', mg132: 'CSBGA132', uwg25: 'WLCSP25', bg256: 'CABGA256',
  bg324: 'CABGA324', bg400: 'CABGA400', mg256: 'CSFBGA256', mg324: 'CSFBGA324' };

if (process.argv[1] === import.meta.filename) {
  const dir = process.argv[2] ?? null;
  const resources = (pkg) => {
    const gen = path.join(ROOT, `node_modules/@yowasp/${pkg}/gen`), parts = [];
    for (let i = 0; fs.existsSync(path.join(gen, `${pkg}-resources.${i}.tar`)); i++) parts.push(new Uint8Array(fs.readFileSync(path.join(gen, `${pkg}-resources.${i}.tar`))));
    return parts;
  };
  // (Lattice's pinout files, each checked by its SHA-256: by its Trellis device)
  const pinouts = new Map();
  for (const [id, f] of Object.entries(PINOUTS)) {
    const bytes = dir ? fs.readFileSync(path.join(dir, `${id}.csv`)) : Buffer.from(await (await fetch(`${URL}${id}`)).arrayBuffer());
    const sha = crypto.createHash('sha256').update(bytes).digest('hex');
    if (sha !== f.sha256) throw new Error(`${f.name}: SHA-256 ${sha}, not ${f.sha256} (PINOUTS)`);
    pinouts.set(f.device, { ...f, iodb: pinoutIodb(bytes.toString('latin1')) });
  }
  const dbs = new Map(), iodb = (parts, fam, d) => {
    if (!dbs.has(`${fam}/${d}`)) {
      const f = tarFind(parts, new RegExp(`(^|/)trellis/database/${fam}/${d}/iodb\\.json$`));
      dbs.set(`${fam}/${d}`, f ? JSON.parse(new TextDecoder().decode(f.bytes)) : null);
    }
    return dbs.get(`${fam}/${d}`);
  };
  const FAMILIES = [
    { file: 'core/package-io-ecp5.js', name: 'PACKAGE_IO_ECP5', what: 'ECP5', families: { ecp5: 'ECP5' }, tar: resources('nextpnr-ecp5'), pkg: (k) => k.toUpperCase() },
    { file: 'core/package-io-machxo.js', name: 'PACKAGE_IO_MACHXO', what: 'MachXO2 and MachXO3', families: { machxo2: 'MachXO2', machxo3: 'MachXO3' },
      tar: resources('nextpnr-machxo2'), pkg: (k) => XO_PACKAGE[k], configLast: true, extra: 1 },
  ];
  for (const F of FAMILIES) {
    const out = {}, skipped = [];
    for (const part of PARTS.filter((x) => F.families[x.family])) {
      const fam = F.families[part.family];
      for (const pkg of Object.keys(part.packages ?? {})) {
        const k = F.pkg(pkg), dev = trellisDevice(part.part, k, (d, kk) => !!iodb(F.tar, fam, d)?.packages?.[kk]);
        const db = iodb(F.tar, fam, dev), pinout = pinouts.get(dev);
        // (a package Trellis has not, from Lattice's pinout file; one it has, the same pins in both when both have it)
        const r = iodbPins(db, k, { configLast: F.configLast }) ?? (pinout?.check ? null : iodbPins(pinout?.iodb, k, { configLast: F.configLast }));
        if (r && pinout?.check) {
          const p = iodbPins(pinout.iodb, k, { configLast: F.configLast });
          if (JSON.stringify(p) !== JSON.stringify(r)) throw new Error(`${part.part} ${pkg}: ${pinout.name}'s pins not Trellis's`);
        }
        if (!r) { if (F.extra) { skipped.push(`${part.part}-${pkg}`); continue; } throw new Error(`${part.part} ${pkg}: not in Trellis's ${dev}`); }
        const want = part.packages[pkg].userIo + (F.extra ?? 0);
        if (r.io.length !== want) throw new Error(`${part.part} ${pkg}: ${r.io.length} I/O pins read, ${want} expected`);
        out[`${part.part}-${pkg}`] = r;
      }
    }
    // (the generated module's export, written so that this script seems to export nothing more itself)
    const EXPORT = ['export', `const ${F.name}`].join(' ');
    fs.writeFileSync(path.join(ROOT, F.file), `// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// GENERATED by scripts/gen-package-io-trellis.mjs from Project Trellis's databases (#8057)${F.configLast ? ` and, for a package they
// have not, Lattice's pinout files (#8212)` : ''}: do not edit. The user I/O pins
// of each ${F.what} package Silinx offers, by <part>-<package>: \`io\` its inputs and outputs, in the pins' natural order${F.configLast ? `
// (the configuration's pins last)` : ''},
// \`clock\` its primary clocks' true inputs (PCLKT), by bank and number; space-separated. Read by core/package-pins.js.
${EXPORT} = {
${Object.entries(out).map(([k, v]) => `  '${k}': {\n    io: '${v.io.join(' ')}',\n    clock: '${v.clock.join(' ')}',\n  },`).join('\n')}
};
`);
    console.log(Object.entries(out).map(([k, v]) => `${k}: ${v.io.length} I/O, ${v.clock.length} clock`).join('\n'));
    if (skipped.length) console.log(`not in Trellis: ${skipped.join(', ')}`);
  }
}
