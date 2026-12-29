// Every hand-written list of the constraints formats' extensions is the whole set (#6052, the architecture audit #5902):
// a list of three formats or more (`ucf|pcf|…`, `['ucf', 'pcf', …]`, `'.ucf,.pcf,…'`) in web/js, core/, server/ or the
// toolchain's package names every format of FAMILY_INFO (and the UCF), so that a new family's format cannot be
// forgotten in one of them (Import Source's .xdc, #5928; a message's CCF and QSF lines, #6057). SUBSETS lists the
// deliberate ones, by file and formats, with their reason; until a formats registry derives the lists (the audit's
// roadmap, wave 3).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FAMILY_INFO } from '../packages/silinx-fpga/src/family.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const FORMATS = [...new Set(['ucf', ...Object.values(FAMILY_INFO).map(f => f.constraints).filter(Boolean)])].sort();
// the subsets on purpose: 'file: formats' → why
const SUBSETS = new Map([
  ['web/js/project-zip-dialogs.js: cst,lpf,pcf,ucf', 'Import Project\'s Xilinx ISE choice (#3548): its accept as written then (why PCF, LPF and CST and not the others: to review)'],
  ['core/pin-planning.js: ccf,cst,lpf,pcf,pdc,qsf', 'the formats whose text constraintsDiagnostics checks'],
  ['packages/silinx-fpga/src/nextpnr-ports.js: ccf,cst,lpf,pdc', 'the formats whose model keeps attributes of its own, a port\'s { lpf: { KEY: value } } (#9481; test/io-attributes.test.js checks they are all)'],
  ['packages/silinx-fpga/src/constraint-paths.js: lpf,pcf,ucf', 'the formats that name an instance or an internal net (#11603): the others are read for ports only'],
]);
const IDS = FORMATS.join('|');
// a run of three format ids or more joined by | or , (each quoted or not, with its dot or not)
const RUN = new RegExp(`(?:['"\`]?\\.?\\b(?:${IDS})\\b['"\`]?\\s*[|,]\\s*){2,}['"\`]?\\.?\\b(?:${IDS})\\b['"\`]?`, 'g');

/** The lists of formats of a source: [{ line, formats (sorted, unique) }]. Comments do not count. */
export function formatLists(text) {
  const out = [];
  text.split('\n').forEach((line, i) => {
    if (/^\s*(\/\/|\*|\/\*)/.test(line)) return;
    for (const m of line.replace(/\s\/\/\s.*$/, '').matchAll(RUN)) out.push({ line: i + 1, formats: [...new Set(m[0].match(new RegExp(`\\b(?:${IDS})\\b`, 'g')))].sort() });
  });
  return out;
}

function sources(dir) {
  return fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap(e => {
    const p = `${dir}/${e.name}`;
    return e.isDirectory() ? sources(p) : /\.m?js$/.test(e.name) ? [p] : [];
  });
}

test('#6052 the formats: the UCF and every family\'s; the scan finds a list in its forms, not two formats nor a comment', () => {
  assert.deepEqual(FORMATS, ['ccf', 'cst', 'lpf', 'pcf', 'pdc', 'qsf', 'ucf', 'xdc']);
  for (const line of ["const RE = /\\.(ucf|pcf|lpf)$/i;", "const L = ['ucf', 'xdc', 'qsf'];", "accept: '.ucf,.pcf,.xdc',"]) assert.equal(formatLists(line).length, 1, line);
  assert.deepEqual(formatLists("if (/\\.(ucf|pcf|lpf|cst|ccf|xdc|qsf|pdc)$/.test(p)) {}")[0].formats, FORMATS);
  for (const line of ["if (['ucf', 'xdc'].includes(f)) {}", "// ucf|pcf|lpf in a comment", " * 'pcf', 'lpf', 'cst'", "const s = 'ucf pcf lpf';"]) assert.deepEqual(formatLists(line), [], line);
});

test('#6052 every list of the constraints formats names them all, but the deliberate subsets', () => {
  const bad = [], used = new Set();
  for (const f of ['web/js', 'core', 'server', 'packages/silinx-fpga/src'].flatMap(sources)) {
    for (const { line, formats } of formatLists(fs.readFileSync(path.join(ROOT, f), 'utf8'))) {
      if (formats.join() === FORMATS.join()) continue;
      const key = `${f}: ${formats.join(',')}`;
      if (SUBSETS.has(key)) used.add(key); else bad.push(`${f}:${line}: ${formats.join(',')} (missing ${FORMATS.filter(x => !formats.includes(x)).join(', ')})`);
    }
  }
  assert.deepEqual(bad, [], 'a list of constraints formats without them all: add the missing ones (or, a subset on purpose, to SUBSETS with its reason)');
  assert.deepEqual([...SUBSETS.keys()].filter(k => !used.has(k)), [], 'a subset listed that is no longer there: remove it');
});
