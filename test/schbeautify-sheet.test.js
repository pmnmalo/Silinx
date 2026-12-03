// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
//
// #1506: Beautify lays out the whole sheet, as Convert to Schematic does (core/schdoc-place.js, ELK's layout or its
// columns): the input markers on the left, the output markers on the right, the symbols by the flow of the signals with
// no two overlapping, the wires routed again. The connections are identical: the same nets (names, pins, markers), the
// same diagnostics, the same VHDL and Verilog; a layout that would change them is not taken (the wires only are drawn
// again then).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as sd from '../core/schdoc.js';
import { beautifySheet, sheetMeaning } from '../core/schbeautify-sheet.js';
import { routePath, wireGrid } from '../core/schpath.js';
import { schematicFromTable } from '../core/logic.js';
import { importIseSch } from '../core/isesch.js';
import { example, HDL_EXAMPLES as EXAMPLES } from './examples-lib.mjs';   // (not a circuit's, #3901)
import { layout, P, port, meaning, inputsLeft, check, exampleModules, moduleLaidOut } from './schbeautify-sheet-lib.mjs';

function untidy() {
  const doc = sd.newDoc('untidy', 'vhdl');
  doc.ports.push(port('P1', 'a', 'in', 600, 300), port('P2', 'b', 'in', 600, 420), port('P3', 'y', 'out', 80, 100), port('P4', 'z', 'out', 80, 240));
  doc.symbols.push({ id: 'S1', type: 'inv', x: 300, y: 280, rot: 90, mirror: false, name: 'g1', params: { width: 1 } },
    { id: 'S2', type: 'and2', x: 300, y: 400, rot: 180, mirror: false, name: 'g2', params: { width: 1 } });
  const pin = (s, n) => sd.symbolPins(doc.symbols.find(x => x.id === s), {}).find(p => p.name === n);
  const at = id => doc.ports.find(p => p.id === id);
  [[at('P1'), pin('S1', 'I')], [at('P1'), pin('S2', 'I0')], [at('P2'), pin('S2', 'I1')], [pin('S1', 'O'), at('P3')], [pin('S2', 'O'), at('P4')]].forEach(([a, b], i) => {
    const pts = routePath(wireGrid(doc), P(a.x, a.y), P(b.x, b.y));
    doc.wires.push({ id: `W${i + 1}`, points: pts });
  });
  const w4 = doc.wires[3].points;
  doc.labels.push({ id: 'L1', x: w4[1].x, y: w4[1].y, net: 'ny' });
  return sd.normalizeDoc(doc);
}

test('#1506 an untidy sheet laid out: inputs on the left, outputs on the right, the gates between them, no overlap; the meaning the same', async () => {
  const doc = untidy();
  assert.deepEqual(meaning(doc).nets, ['a: S1.I S2.I0 port:P1', 'b: S2.I1 port:P2', 'y: S1.O port:P3', 'z: S2.O port:P4']);
  assert.ok(meaning(doc).diags.includes("warning: net of I/O marker 'y' also named 'ny' (marker name used)"));
  assert.equal(inputsLeft(doc), false);
  const r = await check(doc, {}, 'untidy');
  assert.equal(r.sheet, true);
  const d = r.doc, x = id => d.symbols.find(s => s.id === id)?.x ?? d.ports.find(p => p.id === id).x;
  assert.ok(x('P1') < x('S1') && x('S1') < x('P3') && x('P2') < x('S2') && x('S2') < x('P4'), 'from the inputs to the outputs');
  assert.deepEqual(d.labels.map(l => l.net), ['ny'], 'the net name kept');
});

test('#1506 one Beautify after another: the second leaves the sheet as it is', async () => {
  const doc = untidy();
  await beautifySheet(doc, { layout });
  const once = JSON.stringify(doc);
  const r = await beautifySheet(doc, { layout });
  assert.equal(r.sheet, true);
  assert.equal(JSON.stringify(doc), once);
});

test('#1506 a layout that would change the nets is not taken: a net name on a wire attached to nothing stays, the wires only drawn again', async () => {
  const doc = untidy();
  doc.wires.push({ id: 'W9', points: [P(700, 600), P(800, 600)] });
  doc.labels.push({ id: 'L2', x: 750, y: 600, net: 'spare' });
  const d = sd.normalizeDoc(doc);
  const m0 = sheetMeaning(d);
  const r = await beautifySheet(d, { layout });
  assert.equal(r.sheet, false);
  assert.ok(r.changed.length > 0, 'its wires drawn again');
  assert.equal(sheetMeaning(d), m0);
  assert.deepEqual(d.labels.find(l => l.id === 'L2'), { id: 'L2', x: 750, y: 600, net: 'spare' });
});

test('#1506 an empty sheet: nothing to lay out', async () => {
  const doc = sd.normalizeDoc(sd.newDoc('empty', 'verilog'));
  assert.deepEqual(await beautifySheet(doc, { layout }), { sheet: false, changed: [] });
});

// ------------------------------------------------------------------ the corpus
test('#1506 the gates example\'s schematic, the truth tables\' gate schematics and ISE\'s schematics laid out: the same meaning', async () => {
  assert.equal((await check(JSON.parse(fs.readFileSync(new URL('../examples/gates-fpga/src/gates.sch.json', import.meta.url), 'utf8')), {}, 'gates.sch.json')).sheet, true);
  const lamps = JSON.parse(fs.readFileSync(new URL('../examples/traffic-fpga/src/lamps.bool.json', import.meta.url), 'utf8'));
  for (const form of ['sop', 'pos', 'nand', 'nor', 'xor']) for (const lang of ['vhdl', 'verilog']) {
    assert.equal((await check(schematicFromTable(lamps, { form, lang }), {}, `lamps ${form} ${lang}`)).sheet, true, `lamps ${form} ${lang}`);
  }
  const dir = new URL('./fixtures/ise-sch/', import.meta.url);
  for (const f of fs.readdirSync(dir).filter(x => x.endsWith('.sch'))) {
    const r = importIseSch(fs.readFileSync(new URL(f, dir), 'utf8'), { name: f.replace(/\.sch$/, '') });
    assert.equal((await check(r.doc || r, {}, f)).sheet, true, f);
  }
});

// micro80's modules each a test of their own, in test/schbeautify-sheet-micro80.test.js (#6991)
for (const name of EXAMPLES.filter(n => n !== 'micro80-fpga')) {
  test(`#1506 every module of the example ${name} as a schematic laid out again (with ELK and with the columns): the same meaning`, async () => {
    const x = exampleModules(name);
    for (const m of x.own) await moduleLaidOut(name, x, m);
  });
}
