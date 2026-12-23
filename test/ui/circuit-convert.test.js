// UI: Convert to Schematic of a circuit (#3901): in the menu of its row (a circuit of the bench) and of the project's row (the
// bench of a project with no device); the schematic beside it, opened, editable, its console's line and its warning; the
// circuit's row as it was; one refused, its ERROR line, nothing written; in Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';
import { halfAdder, wiredCircuit } from '../circuit-helpers.mjs';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const P = { id: 'P1', type: 'supply' }, U = { id: 'U1', type: '7400' }, S = { id: 'S1', type: 'logic-switch', label: 'a' };
const files = (pj) => fs.readdir(path.join(env.server.workspace, pj, 'src')).then((x) => x.sort());
const convert = async (page, row, text = 'Convert to Schematic') => { await page.treeRow('#hier', row, { right: true, exact: true }); await page.click('body > .menu-popup .mi', { text }); };
const opened = (page, p) => page.waitFor((p) => window.Silinx.active?.id === `sch:${p}` && !!window.Silinx.active.schEditor, [p], { what: `${p} open`, timeout: 30000 });
const lines = async (page, re) => (await page.consoleText()).split('\n').filter((l) => re.test(l));

uiTest('#3901 Convert to Schematic: a circuit\'s row and the project\'s, the schematic opened, a warning, a refusal, Portuguese', E, async (page) => {
  await makeProject(env, { name: 'CircConv', start: 'circuit', top: '', files: {
    'src/half_adder.circ.json': JSON.stringify(halfAdder(), null, 2),
    'src/open.circ.json': JSON.stringify(wiredCircuit([P, U, S, { id: 'D1', type: 'led', label: 'y' }], ['P1.1 U1.14', 'P1.2 U1.7 D1.2', 'S1.1 U1.1', 'U1.3 D1.1'], { name: 'open' })),
    'src/dark.circ.json': JSON.stringify(wiredCircuit([P, U], ['P1.1 U1.14', 'P1.2 U1.7'], { name: 'dark' })) } });
  await page.setViewport(1440, 900);
  await page.openProject('CircConv');
  await convert(page, 'half_adder');
  await opened(page, 'src/half_adder_sch.sch.json');
  const doc = await page.eval(() => { const d = window.Silinx.active.schEditor.getDoc(); return { ports: d.ports.map((p) => `${p.dir} ${p.name}`).sort(), types: d.symbols.map((s) => s.type).sort() }; });
  assert.deepEqual(doc, { ports: ['in a', 'in b', 'out c', 'out s'], types: ['and2', 'xor2'] });
  assert.deepEqual(await lines(page, /half_adder_sch/), ['Circuit \'src/half_adder.circ.json\' -> schematic src/half_adder_sch.sch.json (module \'half_adder_sch\', 2 palette symbols and 0 module symbols; not linked to the circuit).']);
  assert.doesNotMatch(await page.consoleText(), /WARNING|ERROR/);
  // a floating input: its warning
  await convert(page, 'open');
  await opened(page, 'src/open_sch.sch.json');
  assert.deepEqual(await lines(page, /WARNING/), ['WARNING: Convert to Schematic: the net of U1 pin 2 (1B) is floating: the schematic reads it high (VCC)']);
  // refused, in Portuguese: nothing written
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  const was = await files('CircConv');
  await convert(page, 'dark', 'Converter para Esquemático');
  await page.waitFor(() => /ERROR: /.test(document.querySelector('#console-text, .console-text, #console')?.textContent || ''), [], { what: 'its error' });
  assert.deepEqual(await lines(page, /ERROR/), ['ERROR: Converter para Esquemático: o circuito \'dark\' não tem LED nem mostrador: um esquemático dele não teria saídas']);
  assert.deepEqual(await files('CircConv'), was);
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
}, { timeout: 120000 });

uiTest('#3901 the bench of a project with no device: Convert to Schematic in the project\'s row\'s menu', E, async (page) => {
  await makeProject(env, { name: 'CircBench', start: 'circuit', top: '', files: { 'bench.circ.json': JSON.stringify({ ...halfAdder(), name: 'bench' }, null, 2) } });
  await page.setViewport(1440, 900);
  await page.openProject('CircBench');
  await convert(page, 'CircBench');
  await opened(page, 'src/bench_sch.sch.json');
  assert.deepEqual(await files('CircBench'), ['bench_sch.sch.json']);
  assert.doesNotMatch(await page.consoleText(), /WARNING|ERROR/);
}, { timeout: 120000 });
