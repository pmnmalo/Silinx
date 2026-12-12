#!/usr/bin/env node
// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Writes core/package-io-intel.js (#8057): the user I/O pins of the Intel (Altera) packages Silinx offers (the Cyclone
// IV's, the Cyclone V's, the MAX 10's), read from Intel's pin-out files (public on docs.altera.com: a table per device,
// each package's pins, their bank, their function, their optional and configuration functions; the Cyclone IV's and
// Cyclone V's in text, tab-separated, the MAX 10's a workbook in a zip), so that New Project gives every port of an
// example a free pin on a bare Intel chip. Its pins named as Quartus names them, PIN_A8, as its chip part draws its balls.
// A pin is a user I/O when its function is IO (a Cyclone V SE's HPS pins are its processor's, not the FPGA's), those with
// a configuration function (DATA0, nCSO, a MAX 10's JTAG) last, so that a default pin is another's first; an input
// when it is input only (a Cyclone IV's dedicated clock inputs, CLK0…CLK15; a MAX 10's Input_only), the datasheet's
// count with them; a clock's when it is a clock input (CLK0p…, a Cyclone IV's CLK0…), its P pins first, in their numbers'
// order. Each file is checked against its SHA-256 (FILES) before it is read.
//
//   node scripts/gen-package-io-intel.mjs [folder]   (folder: the pin-out files already downloaded, <part>.txt, 10m50da.zip)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { PARTS } from '../core/devices.js';
import { readZip, textOf } from '../core/zip.js';

const ROOT = path.join(import.meta.dirname, '..');
const URL = 'https://docs.altera.com/api/khub/documents/';
/** Intel's pin-out files: each one's SHA-256 (2026-12-12), their place said (scripts/check-pins.mjs). */
export const PINNED = [{ kind: 'reported', name: 'Intel\'s pin-out files (core/package-io-intel.js)', current: 'Cyclone IV, Cyclone V, MAX 10 pin-outs (2026-12-12)',
  note: `${URL}<document>/content: each checked by its SHA-256 (scripts/gen-package-io-intel.mjs FILES); a new pin-out file: node scripts/gen-package-io-intel.mjs <its folder>` }];
// each part's pin-out file: its document on docs.altera.com, its SHA-256, its file's name in the folder
const FILES = {
  ep4ce22: { doc: '4fWyC3zL1haa8ntGcKAluw', sha256: 'dcb83defac8296afe04d64510457057e58d8f04f9c2f907d681bf4c3560433f9', file: 'ep4ce22.txt' },
  ep4ce115: { doc: 'RSCF3fj9aZvHpoKyD_CTUg', sha256: '573c3eb76c8c4ab7bdffdceecf6abf7198912963791230c3fa4e05d705fe82f1', file: 'ep4ce115.txt' },
  '5ceba4': { doc: 'dPEs8B9W5ug3X87RWCnxOQ', sha256: 'fbb503b1f31c18c341258873c7a4a7d4b261eee068af8b1fb37d56a3e051e8ec', file: '5ceba4.txt' },
  '5csema5': { doc: 'oAOInDvZ6~g8~N2IbpwMkg', sha256: 'aa26374c7636d137161823bc3509aee9383e1cbc7230b32a290d2291fe67284e', file: '5csema5.txt' },
  '5cseba6': { doc: 'H4sXTbGndsaDwQj3pL2iwQ', sha256: '3a5ed6e208ace9072c2e2eb232a6dafa32ed8b7d099124e0722260ef819fa9e4', file: '5cseba6.txt' },
  '10m50da': { doc: '2O3sBq6PL328imB34iy5bA', sha256: '4efb1833cc41dd8aadbecdb19685d51d1c6d3262a670d72e35cd577e4f3e193e', file: '10m50da.zip' },
};
// an Intel package named by its body's size (F17) and its pin-out file's column by its balls' count (F256)
const BALLS = { f17: 'F256', f23: 'F484', f29: 'F780', f31: 'F896', u23: 'U672' };

/** A tab-separated table's rows, its fields trimmed; a field "quoted" may hold tabs and lines. */
export function tsvRows(text) {
  const out = [];
  let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { f += '"'; i++; } else if (c === '"') q = false; else f += c; }
    else if (c === '"' && !f.trim()) { q = true; f = ''; }
    else if (c === '\t') { row.push(f.trim()); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f.trim()); out.push(row); row = []; f = ''; }
    else f += c;
  }
  if (f || row.length) { row.push(f.trim()); out.push(row); }
  return out;
}

/** A workbook's sheets (an .xlsx's bytes): { <sheet name>: [[cell]] }, its rows' cells by their columns (A, B…). */
export async function xlsxSheets(bytes) {
  const files = new Map((await readZip(bytes, { inflate: (d) => zlib.inflateRawSync(d) })).map((e) => [e.path, textOf(e)]));
  const unxml = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, '\'').replace(/&amp;/g, '&');
  const strings = [...(files.get('xl/sharedStrings.xml') ?? '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => unxml([...m[1].matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((t) => t[1]).join('')));
  const names = [...files.get('xl/workbook.xml').matchAll(/<sheet [^>]*name="([^"]*)"/g)].map((m) => unxml(m[1])), out = {};
  names.forEach((n, i) => {
    out[n] = [...(files.get(`xl/worksheets/sheet${i + 1}.xml`) ?? '').matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)].map((r) => {
      const row = [];
      for (const c of r[1].matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const col = [...c[1]].reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1, v = /<v>([^<]*)<\/v>/.exec(c[3] ?? '')?.[1];
        row[col] = (/t="s"/.test(c[2]) ? strings[Number(v)] : /t="inlineStr"/.test(c[2]) ? [...(c[3] ?? '').matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((t) => unxml(t[1])).join('') : v ?? '').trim();
      }
      return Array.from(row, (x) => x ?? '');
    });
  });
  return out;
}

// a pin's natural order: its letters, then its number
const key = (p) => { const m = /^(.*?)(\d+)$/.exec(p); return m ? [m[1], Number(m[2])] : [p, 0]; };
const natural = (a, b) => { const x = key(a), y = key(b); return x[0].length - y[0].length || (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0) || x[1] - y[1]; };

/**
 * A pin-out table's packages read (its rows: a header, `Pin Name/Function` and the packages' columns, then its pins):
 * { <package's column, F484>: { balls: [ball], io: [PIN_ball], input: [PIN_ball], clock: [PIN_ball] } }, each package's
 * balls (every pin's), its user I/O (its configuration's last), its input-only pins and its clock inputs (P first).
 */
export function readPinout(rows) {
  const out = {};
  let head = null;
  for (const r of rows) {
    const fn = (h) => head.findIndex((x) => h.test(x.replace(/\s+/g, '')));
    if (r.some((x) => /^PinName\s*\/\s*Function/i.test(x.replace(/\s+/g, '')))) { head = r; continue; }
    if (!head) continue;
    const name = r[fn(/^PinName\/Function/i)] ?? '', opt = r[fn(/^OptionalFunction/i)] ?? '', conf = r[fn(/^ConfigurationFunction/i)] ?? '';
    head.forEach((h, i) => {
      const pkg = /^([A-Z]\d+)(?:\/[A-Z]\d+)?$/.exec(h.replace(/\s+/g, ''))?.[1], ball = r[i];
      if (!pkg || !/^[A-Z]{1,2}\d+$/.test(ball ?? '')) return;
      const p = (out[pkg] ??= { balls: [], io: [], late: [], input: [], clock: [] }), pin = `PIN_${ball}`;
      p.balls.push(ball);
      // (a clock input: a Cyclone V's or a MAX 10's CLK0p on an I/O pin, a Cyclone IV's dedicated CLK0, its DIFFCLK_0p)
      const clk = /(?:^|,)\s*CLK(\d+)([pn]?)\s*(?:,|$)/.exec(opt) ?? /^CLK(\d+)$/.exec(name), pole = clk?.[2] || /DIFFCLK_\d+([pn])/.exec(opt)?.[1];
      if (clk) p.clock.push([pole === 'n' ? 1 : 0, Number(clk[1]), pin]);
      if (name === 'IO') (conf ? p.late : p.io).push(pin);
      else if (/^CLK\d+$/.test(name) || /^Input_only$/i.test(name)) p.input.push(pin);
    });
  }
  for (const p of Object.values(out)) {
    p.io = [...p.io.sort(natural), ...p.late.sort(natural)];
    p.input.sort(natural);
    p.clock = p.clock.sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((c) => c[2]);
    delete p.late;
  }
  return out;
}

/** A part's pin-out file read from its bytes (its file's name: .txt, or a zip holding its .xlsx). */
async function readPinoutFile(name, bytes) {
  if (/\.txt$/.test(name)) return readPinout(tsvRows(Buffer.from(bytes).toString('latin1')));
  const xlsx = (await readZip(bytes, { inflate: (d) => zlib.inflateRawSync(d) })).find((e) => /\.xlsx$/.test(e.path));
  const out = {};
  for (const rows of Object.values(await xlsxSheets(xlsx.data))) Object.assign(out, readPinout(rows));
  return out;
}

/** Each Intel part's packages read from its pin-out file (from `dir`, else downloaded), checked by its SHA-256:
 *  { <part>-<package>: readPinout's }. */
export async function intelPackages(dir = null) {
  const out = {};
  for (const part of PARTS.filter((x) => FILES[x.part])) {
    const f = FILES[part.part];
    const bytes = dir ? fs.readFileSync(path.join(dir, f.file)) : Buffer.from(await (await fetch(`${URL}${f.doc}/content`)).arrayBuffer());
    const sha = crypto.createHash('sha256').update(bytes).digest('hex');
    if (sha !== f.sha256) throw new Error(`${part.part}: SHA-256 ${sha}, not ${f.sha256} (FILES)`);
    const r = await readPinoutFile(f.file, bytes);
    for (const pkg of Object.keys(part.packages ?? {})) {
      const p = r[BALLS[pkg] ?? pkg.toUpperCase()];
      if (!p) throw new Error(`${part.part} ${pkg}: not in its pin-out file`);
      if (p.io.length + p.input.length !== part.packages[pkg].userIo) throw new Error(`${part.part} ${pkg}: ${p.io.length} I/O and ${p.input.length} input pins read, its datasheet's ${part.packages[pkg].userIo}`);
      out[`${part.part}-${pkg}`] = p;
    }
  }
  return out;
}

if (process.argv[1] === import.meta.filename) {
  const out = await intelPackages(process.argv[2] ?? null);
  // (the generated module's export, written so that this script seems to export nothing more itself)
  const EXPORT = (n) => ['export', `const ${n}`].join(' ');
  fs.writeFileSync(path.join(ROOT, 'core/package-io-intel.js'), `// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// GENERATED by scripts/gen-package-io-intel.mjs from Intel's pin-out files (#8057): do not edit. The user I/O pins of each
// Intel package Silinx offers, by <part>-<package>: \`io\` its inputs and outputs (those with a configuration function
// last), \`input\` its input-only pins, \`clock\` its clock inputs' (their P pins first); named as Quartus names them,
// PIN_A8, space-separated. Read by core/package-pins.js.
${EXPORT('PACKAGE_IO_INTEL')} = {
${Object.entries(out).map(([k, v]) => `  '${k}': {\n    io: '${v.io.join(' ')}',\n    input: '${v.input.join(' ')}',\n    clock: '${v.clock.join(' ')}',\n  },`).join('\n')}
};
`);
  console.log(Object.entries(out).map(([k, v]) => `${k}: ${v.io.length} I/O, ${v.input.length} input, ${v.clock.length} clock, ${v.balls.length} balls`).join('\n'));
}
