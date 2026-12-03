// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
//
// #1506's checks of a sheet laid out (test/schbeautify-sheet.test.js), shared with test/schbeautify-sheet-micro80.test.js:
// micro80's modules each a test of their own, in a file of its own (#6991: one test of the whole example took 15 minutes).
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import * as sd from '../core/schdoc.js';
import { beautifySheet, overlaps } from '../core/schbeautify-sheet.js';
import { wireStats } from '../core/schbeautify.js';
import { convertModuleToSchematic } from '../core/hdl-to-sch.js';
import { example } from './examples-lib.mjs';

const ELK = (await import('elkjs/lib/elk.bundled.js')).default;
const elk = new ELK();
export const layout = g => elk.layout(g);

export const P = (x, y) => ({ x, y });
export const port = (id, name, dir, x, y) => ({ id, name, dir, width: 1, x, y });
// the meaning compared independently of the module: nets, diagnostics, HDL in both languages
export function meaning(doc, modules = {}) {
  const d = sd.normalizeDoc(structuredClone(doc), { modules });
  const nl = sd.netlist(d, { modules });
  return {
    nets: nl.nets.map(n => `${n.name}: ${n.endpoints.map(e => (e.kind === 'pin' ? `${e.sym}.${e.pin}` : `port:${e.port}`)).sort().join(' ')}`).sort(),
    diags: nl.diagnostics.map(x => `${x.severity}: ${x.message}`).sort(),
    vhdl: sd.generateHdl(structuredClone(d), { lang: 'vhdl', modules }).code,
    verilog: sd.generateHdl({ ...structuredClone(d), lang: 'verilog' }, { lang: 'verilog', modules }).code,
  };
}
// the right edge of the input markers is left of the left edge of the output markers
export function inputsLeft(doc) {
  const ins = doc.ports.filter(p => p.dir === 'in').map(p => sd.portBox(p)), outs = doc.ports.filter(p => p.dir === 'out').map(p => sd.portBox(p));
  if (!ins.length || !outs.length) return true;
  return Math.max(...ins.map(b => b.x + b.w)) < Math.min(...outs.map(b => b.x));
}
// laid out: the same meaning, no overlap, the inputs left of the outputs, every symbol upright, no clash of the wires;
// returns beautifySheet's answer and the document laid out
export async function check(doc, modules, what, opts = { layout }) {
  doc = sd.normalizeDoc(doc, { modules });
  const m0 = meaning(doc, modules), ids0 = [doc.symbols.map(s => s.id), doc.ports.map(p => p.id)];
  const r = await beautifySheet(doc, { modules, ...opts });
  assert.deepEqual(meaning(doc, modules), m0, `${what}: the netlist and the HDL the same`);
  assert.deepEqual([doc.symbols.map(s => s.id), doc.ports.map(p => p.id)], ids0, `${what}: the same symbols and markers`);
  if (r.sheet) {
    assert.deepEqual(overlaps(doc, modules), [], `${what}: no overlap`);
    assert.ok(inputsLeft(doc), `${what}: the inputs left of the outputs`);
    assert.ok(doc.symbols.every(s => s.rot === 0 && !s.mirror), `${what}: upright`);
    assert.deepEqual(wireStats(doc, { modules }).clashes, {}, `${what}: no clash`);
  }
  return { ...r, doc };
}

// ------------------------------------------------------------------ a drawing made untidy
// y = not a (its net named ny), z = a and b: the gates turned round, the output markers on the left and the inputs on
// the right; its wires drawn by the editor's router

/** An example's modules of its own (the files of the example), its library, its sources' texts and its modules' symbols. */
export function exampleModules(name) {
  const ex = example(name);
  const lib = compile(ex.sources);
  const files = new Set(ex.sources.map(s => s.path));
  const texts = Object.fromEntries(ex.sources.map(s => [s.path, s.text]));
  const modules = sd.modulesFromLibrary(lib, { sources: texts });
  return { ex, lib, texts, modules, own: [...lib.modules.values()].filter(m => files.has(m.archFile || m.file)) };
}

/** A module of an example as a schematic laid out again (with ELK and with the columns), and without a layout: the same
 *  meaning; or some of these (ways: 'elk', 'columns', 'plain'; micro80's light8080 a test each, #6991). */
export async function moduleLaidOut(name, { ex, lib, texts, modules }, m, ways = ['elk', 'columns', 'plain']) {
  const conv = ways.includes('elk') || ways.includes('columns') ? (await convertModuleToSchematic({ sources: ex.sources, module: m.name, layout })).doc : null;
  if (ways.includes('elk')) assert.equal((await check(structuredClone(conv), modules, `${name}/${m.name}`)).sheet, true, `${name}/${m.name}`);
  // without ELK: the columns, or the wires only when the columns would change a name; never a different meaning
  if (ways.includes('columns')) await check(structuredClone(conv), modules, `${name}/${m.name} in columns`, {});
  if (!ways.includes('plain')) return;
  const plain = await sd.schematicFromHdl(elaborate(lib, m.name).top, { sources: texts, modules, lang: m.lang });
  assert.equal((await check(plain, modules, `${name}/${m.name} without a layout`)).sheet, true);
}
