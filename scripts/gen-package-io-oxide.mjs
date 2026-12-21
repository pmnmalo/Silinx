#!/usr/bin/env node
// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Writes core/package-io-nexus.js (#9212): the user I/O pins of every CrossLink-NX and Certus-NX package Silinx offers
// (core/devices.js PARTS), read from Project Oxide's database (gatecat/prjoxide-db, ISC: LIFCL/<device>/iodb.json, at
// OXIDE_COMMIT, each file checked by its SHA-256; YoWASP's @yowasp/nextpnr-nexus ships nextpnr's chip database, not it),
// so that New Project gives every port of an example a free pin on a bare chip. Its iodb: by pad, its bank, its PIO, its
// functions and its ball in each package. A package's user I/O its pads with a PIO, but those nextpnr-nexus refuses
// ('not a general purpose IO pin': REFUSED, each found by a design using every pin, #9212); its pads with no PIO (the
// ADC's dedicated inputs, JTAG_EN, the SerDes's and the D-PHYs' hard pads) not I/O: the data sheet's I/O count less its ADC
// inputs, each package's (checked; the LIFCL-17's QFN72 one fewer than its data sheet says, EXTRA). Its pads with a
// configuration function (JTAG, SPI, PROGRAMN, DONE…: an I/O once configured) listed last, so that a default pin is another
// first; `clock` its primary clocks' true inputs (PCLKT), by bank and number. Each list in the pins' natural order.
//
//   node scripts/gen-package-io-oxide.mjs [folder]   (folder: the iodb files already downloaded, <device>.json)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { PARTS } from '../core/devices.js';

const ROOT = path.join(import.meta.dirname, '..');
const OXIDE_COMMIT = '8d8174509356fa5bde12db614c230f7c425f9d2b';
// each device's iodb.json: its SHA-256 at OXIDE_COMMIT
const IODB = {
  'LIFCL-40': '24bb18371a0ad9c94af4d650c4726360b4017100596fb6ccc8815e6aff5cf8e7',
  'LIFCL-17': '242afb10bb2822c46530802a7dcfb8afa033bd1e02001892081fbe5feb12ee5e',
  'LFD2NX-40': 'a0f83c62022c3361b60a2373afa1052543e3ab2f7456de144609c6ffd5f52496',
};
/** Project Oxide's database, its place said (scripts/check-pins.mjs). */
export const PINNED = [{ kind: 'commit', name: 'Project Oxide\'s database (core/package-io-nexus.js)', repo: 'gatecat/prjoxide-db', commit: OXIDE_COMMIT,
  watch: Object.keys(IODB).map((d) => `LIFCL/${d}/iodb.json`), update: 'OXIDE_COMMIT and IODB\'s SHA-256 in scripts/gen-package-io-oxide.mjs, then node scripts/gen-package-io-oxide.mjs' }];

// a Nexus package by its name in the database (Silinx's names are Lattice's ordering codes')
const PACKAGE = { bg400: 'CABGA400', mg289: 'CSBGA289', sg72: 'QFN72', mg121: 'CSFBGA121', bg256: 'CABGA256', uwg72: 'WLCSP72', bg196: 'CABGA196' };
// the pads nextpnr-nexus 0.11.825 refuses, by <device>-<package> (#9212: scripts/nexus-measure.mjs's PINS's note)
const REFUSED = { 'LIFCL-40-sg72': ['50'], 'LIFCL-40-mg121': ['A1'], 'LIFCL-17-mg121': ['K9', 'A1'], 'LIFCL-17-uwg72': ['C2'], 'LIFCL-17-sg72': ['50'],
  'LIFCL-17-bg256': ['R2'], 'LFD2NX-40-bg196': ['A13'], 'LFD2NX-40-mg121': ['A1'] };
const EXTRA = { 'LIFCL-17-sg72': -1 };
const CONFIG = /^(TCK|TDI|TDO|TMS|SCLK|SSI|SSO|SCSN|MCSNO?|MSDO|MD\d|MISO|MOSI|MCLK|DONE|PROGRAMN|INITN|SCL|SDA|PMU_EXT_CLK|PMU_WAKEUP)$/;

// a pin's natural order: its letters, then its number
const key = (p) => { const m = /^([A-Z]*)(\d+)$/.exec(p); return m ? [m[1].length, m[1], Number(m[2])] : [9, p, 0]; };
const natural = (a, b) => { const x = key(a), y = key(b); return x[0] - y[0] || (x[1] < y[1] ? -1 : x[1] > y[1] ? 1 : 0) || x[2] - y[2]; };

/** A package's pins in an Oxide iodb (its JSON read) and package (its name there): { io: [pin], clock: [pin] (PCLKT's, by
 *  bank and number), adc: its ADC's dedicated inputs bonded, refused: how many of its PIOs' pads `refused` left out },
 *  or null (no such package); `refused`: pins left out. */
export function oxidePins(iodb, pkg, { refused = [] } = {}) {
  const i = iodb?.packages?.indexOf(pkg) ?? -1;
  if (i < 0) return null;
  const bonded = iodb.pads.filter((p) => p.pins[i] && p.pins[i] !== '-'), pin = (p) => p.pins[i];
  const pads = bonded.filter((p) => p.pio >= 0 && !refused.includes(pin(p))), gone = bonded.filter((p) => p.pio >= 0 && refused.includes(pin(p))).length;
  const config = (p) => p.func.some((f) => CONFIG.test(f));
  const io = (l) => l.map(pin).sort(natural);
  const pclk = (p) => p.func.map((f) => /^PCLKT(\d+)_(\d+)$/.exec(f)).find(Boolean);
  const clock = pads.filter((p) => pclk(p) && !config(p)).sort((a, b) => { const x = pclk(a), y = pclk(b); return x[1] - y[1] || x[2] - y[2]; });
  return { io: [...io(pads.filter((p) => !config(p))), ...io(pads.filter(config))], clock: clock.map(pin), adc: bonded.filter((p) => p.pio < 0 && p.func.some((f) => /^ADC_/.test(f))).length, refused: gone };
}

if (process.argv[1] === import.meta.filename) {
  const dir = process.argv[2] ?? null, dbs = new Map();
  for (const [d, sha256] of Object.entries(IODB)) {
    const bytes = dir ? fs.readFileSync(path.join(dir, `${d}.json`)) : Buffer.from(await (await fetch(`https://raw.githubusercontent.com/gatecat/prjoxide-db/${OXIDE_COMMIT}/LIFCL/${d}/iodb.json`)).arrayBuffer());
    const sha = crypto.createHash('sha256').update(bytes).digest('hex');
    if (sha !== sha256) throw new Error(`${d}'s iodb.json: SHA-256 ${sha}, not ${sha256} (IODB)`);
    dbs.set(d, JSON.parse(bytes.toString('utf8')));
  }
  const out = {};
  for (const part of PARTS.filter((x) => x.family === 'crosslinknx' || x.family === 'certusnx')) {
    const d = part.part.toUpperCase();
    for (const pkg of Object.keys(part.packages ?? {})) {
      const k = `${d}-${pkg}`, r = oxidePins(dbs.get(d), PACKAGE[pkg], { refused: REFUSED[k] });
      if (!r) throw new Error(`${part.part} ${pkg}: not in Project Oxide's ${d}`);
      const want = part.packages[pkg].userIo - r.adc - r.refused + (EXTRA[k] ?? 0);
      if (r.io.length !== want) throw new Error(`${part.part} ${pkg}: ${r.io.length} I/O pins read, ${want} expected`);
      out[`${part.part}-${pkg}`] = r;
    }
  }
  // (the generated module's export, written so that this script seems to export nothing more itself)
  const EXPORT = ['export', 'const PACKAGE_IO_NEXUS'].join(' ');
  fs.writeFileSync(path.join(ROOT, 'core/package-io-nexus.js'), `// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// GENERATED by scripts/gen-package-io-oxide.mjs from Project Oxide's database (#9212): do not edit. The user I/O pins of
// each CrossLink-NX and Certus-NX package Silinx offers, by <part>-<package>: \`io\` its inputs and outputs, in the pins'
// natural order (the configuration's pins last), \`clock\` its primary clocks' true inputs (PCLKT), by bank and number;
// space-separated. Read by core/package-pins.js.
${EXPORT} = {
${Object.entries(out).map(([k, v]) => `  '${k}': {\n    io: '${v.io.join(' ')}',\n    clock: '${v.clock.join(' ')}',\n  },`).join('\n')}
};
`);
  console.log(Object.entries(out).map(([k, v]) => `${k}: ${v.io.length} I/O, ${v.clock.length} clock`).join('\n'));
}
