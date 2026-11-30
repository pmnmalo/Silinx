// UI (#6394, phase 4): the Part editor. A part package opened from its file: its footprint and pins drawn, a pin
// selected by a click, named and directed in the Properties panel (the table's columns following it), saved through the
// import's check (its line in the console, its file written back); a draft that does not pass: its error in the
// console, not saved, its file as it was; undone; the table's rows added and removed; drawn only; ⋮ ▸ Edit as JSON…;
// the Parts panel's New Part… opening a new part in it; the side panel folded and expanded; Portuguese. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';
import { newCircuit } from '../../core/circuit.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const D = '.doc:not([hidden]) .part-editor';
const MAJ3 = fs.readFileSync(new URL('../fixtures/parts/maj3.silinx-part.json', import.meta.url), 'utf8');
const PATH = 'parts/maj3.silinx-part.json';

const panel = (page) => page.eval((d) => {
  const e = document.querySelector(d);
  return { pin: e.querySelector('.part-pin-section h3').textContent, name: e.querySelector('.part-pin-name-input').value, dir: e.querySelector('.part-pin-dir').value,
    head: [...e.querySelectorAll('.part-table th')].slice(0, 2).map((x) => x.textContent), rows: [...e.querySelectorAll('.part-row')].map((r) => [...r.querySelectorAll('input')].map((i) => i.value)),
    status: [...e.querySelectorAll('.doc-status .ds-f')].map((f) => f.textContent) };
}, D);
const setField = (page, sel, value) => page.eval((d, s, v) => { const i = document.querySelector(`${d} ${s}`); i.value = v; i.dispatchEvent(new Event('change')); }, D, sel, value);

uiTest('#6394 the Part editor: pins on the footprint, named and directed, the table following; saved, refused, undone; rows; drawn only; JSON; Portuguese', E, async (page) => {
  const m = newCircuit('pc', 'vhdl');
  await makeProject(env, { name: 'PartEd', top: '', files: { [PATH]: MAJ3, 'src/pc.circ.json': JSON.stringify(m, null, 2) } });
  await page.setViewport(1440, 900);
  await page.openProject('PartEd');
  await page.eval((p) => window.SilinxApp.openFile(p), PATH);
  await page.waitFor((d) => document.querySelector(`${d} .part-pin`), [D], { what: 'the Part editor' });
  // its footprint's eight pins, pin 1 selected
  assert.deepEqual(await page.eval((d) => [...document.querySelectorAll(`${d} .part-pin`)].map((g) => [g.dataset.pin, g.getAttribute('class')]), D), [
    ['1', 'part-pin sel dir-in'], ['2', 'part-pin dir-in'], ['3', 'part-pin dir-in'], ['4', 'part-pin dir-gnd'], ['5', 'part-pin dir-out'], ['6', 'part-pin nc'], ['7', 'part-pin nc'], ['8', 'part-pin dir-vcc']]);
  assert.deepEqual(await panel(page), { pin: 'Pin 1', name: 'A', dir: 'in', head: ['A B C', 'Y'], rows: [['11-', '1'], ['1-1', '1'], ['-11', '1'], ['00-', '0'], ['0-0', '0'], ['-00', '0']],
    status: ['6 pin(s) · 3 input(s) · 1 output(s) · 6 row(s)'] });
  // pin 6 clicked, made an output Z: the table's outputs follow
  await page.click(`${D} .part-pin[data-pin="6"] circle`);
  await page.waitFor((d) => document.querySelector(`${d} .part-pin-section h3`).textContent === 'Pin 6', [D], { what: 'pin 6 selected' });
  await setField(page, '.part-pin-dir', 'out');
  await setField(page, '.part-pin-name-input', 'Z');
  const p6 = await panel(page);
  assert.deepEqual([p6.name, p6.dir, p6.head, p6.rows[0], p6.status], ['Z', 'out', ['A B C', 'Y Z'], ['11-', '10'], ['7 pin(s) · 3 input(s) · 2 output(s) · 6 row(s)']]);
  // saved: through the import's check, its file written back
  await page.eval(() => window.SilinxApp.saveAll());
  await page.waitConsole(/^parts\/maj3\.silinx-part\.json replaced: MAJ3, Majority of three: a truth table of 3 input\(s\) and 2 output\(s\), its delay 20 ns$/m);
  assert.match(await readWs(env, 'PartEd', PATH), /^ {4}\{ "n": 6, "name": "Z", "dir": "out" \},$/m);
  const saved = await readWs(env, 'PartEd', PATH);
  // a draft that does not pass: its error in the console, not saved
  await page.click(`${D} .part-pin[data-pin="1"] circle`);
  await setField(page, '.part-pin-name-input', 'A B');
  await page.waitFor(() => window.__console().includes('pin 1\'s "name" is not a name'), [], { what: 'its problem in the console' });
  await page.eval(() => window.SilinxApp.saveAll());
  await page.waitConsole(/^ERROR: maj3\.silinx-part\.json: not saved: pin 1's "name" is not a name of 1 to 16 letters, digits and single underscores, starting with a letter$/m);
  assert.equal(await readWs(env, 'PartEd', PATH), saved, 'its file as it was');
  // undone
  await page.eval(() => window.Silinx.active.partEditor.undo());
  assert.equal((await panel(page)).name, 'A');
  // the table's rows: one added, one removed
  await page.click(`${D} .part-row-add`);
  assert.deepEqual((await panel(page)).rows.at(-1), ['---', '00']);
  await page.click(`${D} .part-row[data-row="6"] .part-row-remove`);
  assert.equal((await panel(page)).rows.length, 6);
  // drawn only: no table
  await setField(page, '.part-kind', 'drawn');
  assert.deepEqual([await page.eval((d) => document.querySelectorAll(`${d} .part-table`).length, D), (await panel(page)).status], [0, ['7 pin(s) · 3 input(s) · 2 output(s)']]);
  await page.eval(() => window.Silinx.active.partEditor.undo());
  // ⋮ ▸ Edit as JSON…: its text in a dialog
  await page.click(`${D} .tb-more-btn`);
  await page.click(`${D} .part-json`);
  await page.waitDialog('Edit Part');
  assert.match(await page.eval(() => document.querySelector('.dlg-overlay textarea[data-field=part-json]').value), /"id": "maj3"/);
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  // the side panel: folded and expanded
  const folded = () => page.eval((d) => document.querySelector(d).classList.contains('props-folded'), D);
  await page.click(`${D} .asm-side .asm-fold`);
  assert.equal(await folded(), true);
  await page.click(`${D} .asm-fold`);
  assert.equal(await folded(), false);
  // in Portuguese
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  await page.waitFor((d) => document.querySelector(`${d} .part-behaviour h3`).textContent === 'Comportamento', [D], { what: 'Portuguese' });
  assert.deepEqual(await page.eval((d) => [...document.querySelectorAll(`${d} .asm-section h3`)].map((x) => x.textContent), D), ['Pino 1', 'Identificação', 'Comportamento']);
  assert.deepEqual((await panel(page)).status, ['7 pino(s) · 3 entrada(s) · 2 saída(s) · 6 linha(s)']);
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  // the Parts panel's New Part…: its id asked, the part made and opened here
  await page.eval(() => window.SilinxApp.openFile('src/pc.circ.json'));
  await page.waitFor(() => document.querySelector('.doc:not([hidden]) .circuit-editor .circ-new-part'), [], { what: 'the circuit editor' });
  await page.click('.doc:not([hidden]) .circuit-editor .circ-new-part');
  await page.waitDialog('New Part');
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay [data-field=part-id]').value), 'my_part');
  await page.eval(() => { const i = document.querySelector('.dlg-overlay [data-field=part-id]'); i.value = 'Bad'; });
  await page.dialogButton('Create');
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay [data-field=part-why]').textContent), 'Its id: 2 to 32 lower-case letters, digits and single underscores, starting with a letter.');
  await page.eval(() => { const i = document.querySelector('.dlg-overlay [data-field=part-id]'); i.value = 'and2'; });
  await page.dialogButton('Create');
  await page.waitNoDialog();
  await page.waitConsole(/^parts\/and2\.silinx-part\.json written: AND2, My part: a truth table of 2 input\(s\) and 1 output\(s\), its delay 10 ns$/m);
  await page.waitFor(() => window.Silinx.active?.path === 'parts/and2.silinx-part.json' && document.querySelector('.doc:not([hidden]) .part-editor .part-pin'), [], { what: 'the new part in the Part editor' });
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 180000 });
