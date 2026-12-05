// UI (#6394, phase 4): the Part editor. A part package opened from its file: its footprint and pins drawn, a pin
// selected by a click, named and directed in the Properties panel (the table's columns following it), saved through the
// import's check (its line in the console, its file written back); a draft that does not pass: its error in the
// console, not saved, its file as it was; undone; the table's rows added and removed; drawn only; ⋮ ▸ Edit as JSON…;
// the Parts panel's New Part… opening a new part in it; the side panel folded and expanded; Portuguese. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';
import { newCircuit } from '../../core/circuit.js';

let env;
// (its files in the device's folder, as the product's: #7013, #7200)
process.env.SILINX_DEVICE_FOLDERS = '1';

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
  await makeProject(env, { name: 'PartEd', top: '', files: { [PATH]: MAJ3, 'xc3s250e/src/pc.circ.json': JSON.stringify(m, null, 2) } });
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
  assert.deepEqual(await page.eval((d) => [...document.querySelectorAll(`${d} .asm-section h3`)].map((x) => x.textContent), D), ['Pino 1', 'Identificação', 'Comportamento', 'Testes']);
  assert.deepEqual((await panel(page)).status, ['7 pino(s) · 3 entrada(s) · 2 saída(s) · 6 linha(s)']);
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  // the Parts panel's New Part…: its id asked, the part made and opened here
  await page.eval(() => window.SilinxApp.openFile('xc3s250e/src/pc.circ.json'));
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

// a module drawn only: its supply, its ground, an output (#6394 phase 4b)
const MODULE = { format: 'silinx-part', version: 1, id: 'mod', name: 'A module', number: 'MOD', footprint: 'PinHeader_1x03_P2.54mm', behaviour: { kind: 'drawn' },
  pins: [{ n: 1, name: 'VCC', dir: 'vcc' }, { n: 2, name: 'GND', dir: 'gnd' }, { n: 3, name: 'OUT', dir: 'out' }] };
const MOD = 'parts/mod.silinx-part.json';

uiTest('#6394 the Part editor\'s bits and tests: an LED and a switch placed by their tools, set, dragged; test steps run, their outcome; saved; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'PartBits', top: '', files: { [MOD]: JSON.stringify(MODULE, null, 2) } });
  await page.setViewport(1440, 900);
  await page.openProject('PartBits');
  await page.eval((p) => window.SilinxApp.openFile(p), MOD);
  await page.waitFor((d) => document.querySelector(`${d} .part-pin`), [D], { what: 'the Part editor' });
  // the toolbar: the select arrow first, then each bit's tool
  assert.deepEqual(await page.eval((d) => [...document.querySelectorAll(`${d} .part-tool`)].map((b) => b.dataset.tool ?? b.dataset.act), D), ['select', 'led', 'seg7', 'switch', 'button', 'text', 'pot', 'serial']);
  // a click with the LED's tool: an LED placed there, selected, its fields in the panel; the tool back to select
  const canvasAt = (fx, fy) => page.eval((d, x, y) => { const r = document.querySelector(`${d} .part-canvas`).getBoundingClientRect(); return { x: r.left + r.width * x, y: r.top + r.height * y }; }, D, fx, fy);
  await page.click(`${D} .part-tool[data-tool=led]`);
  await page.click(await canvasAt(0.2, 0.15));
  await page.waitFor((d) => document.querySelector(`${d} .part-bit[data-bit=led1]`), [D], { what: 'the LED placed' });
  assert.equal(await page.eval((d) => document.querySelector(`${d} .part-bit-section h3`).textContent, D), 'Bit led1');
  assert.deepEqual(await page.eval((d) => [document.querySelector(`${d} .part-bit-anode`).value, document.querySelector(`${d} .part-bit-cathode`).value, document.querySelector(`${d} .part-bit-color`).value], D), ['OUT', 'GND', 'red']);
  assert.equal(await page.eval((d) => document.querySelector(`${d} .part-tool.active`).dataset.act, D), 'select');
  await setField(page, '.part-bit-color', 'green');
  assert.match(await page.eval((d) => document.querySelector(`${d} .part-bit[data-bit=led1] circle`).getAttribute('class'), D), /circ-led-green/);
  // dragged: its place changed
  const before = await page.eval(() => JSON.stringify(window.Silinx.active.partEditor.getModel().bits[0].at));
  const c = await page.eval((d) => { const r = document.querySelector(`${d} .part-bit[data-bit=led1] circle`).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, D);
  await page.mouse('mouseMoved', c.x, c.y);
  await page.mouse('mousePressed', c.x, c.y, { button: 'left', clickCount: 1 });
  await page.mouse('mouseMoved', c.x + 60, c.y + 5, { buttons: 1 });
  await page.mouse('mouseReleased', c.x + 60, c.y + 5, { button: 'left', clickCount: 1 });
  await page.waitFor((b) => JSON.stringify(window.Silinx.active.partEditor.getModel().bits[0].at) !== b, [before], { what: 'the LED moved' });
  // a switch on OUT
  await page.click(`${D} .part-tool[data-tool=switch]`);
  await page.click(await canvasAt(0.8, 0.15));
  await page.waitFor((d) => document.querySelector(`${d} .part-bit[data-bit=sw1]`), [D], { what: 'the switch placed' });
  assert.equal(await page.eval((d) => document.querySelector(`${d} .part-bit-pin`).value, D), 'OUT');
  // a test step: the switch on, OUT high: ✓; OUT expected low: ✗, what it got in its tip
  await page.click(`${D} .part-test-add`);
  await setField(page, '.part-test[data-step="0"] td:nth-child(2) input', 'sw1=1');
  await setField(page, '.part-test[data-step="0"] td:nth-child(3) input', 'OUT=1');
  await page.waitFor((d) => document.querySelector(`${d} .part-test[data-step="0"] .part-test-run`)?.textContent === '✓', [D], { what: 'the step passes' });
  await setField(page, '.part-test[data-step="0"] td:nth-child(3) input', 'OUT=0');
  await page.waitFor((d) => document.querySelector(`${d} .part-test[data-step="0"] .part-test-run`)?.textContent === '✗', [D], { what: 'the step fails' });
  assert.equal(await page.eval((d) => document.querySelector(`${d} .part-test[data-step="0"] .part-test-run`).title, D), 'step 1: OUT is 1, not 0');
  // a level that is not one: said in the console, nothing changed
  await setField(page, '.part-test[data-step="0"] td:nth-child(3) input', 'OUT=2');
  await page.waitFor(() => window.__console().includes('\'OUT=2\' is not a name=0 or a name=1'), [], { what: 'the wrong level said' });
  await setField(page, '.part-test[data-step="0"] td:nth-child(3) input', 'OUT=1');
  // saved: its bits and its test
  await page.eval(() => window.SilinxApp.saveAll());
  await page.waitConsole(/^parts\/mod\.silinx-part\.json replaced: MOD, A module: drawn only: not simulated; its 1 test step\(s\) pass$/m);
  const saved = JSON.parse(await readWs(env, 'PartBits', MOD));
  assert.deepEqual([saved.bits.map((b) => [b.kind, b.name]), saved.bits[0].color, saved.tests], [[['led', 'led1'], ['switch', 'sw1']], 'green', [{ set: { sw1: '1' }, expect: { OUT: '1' } }]]);
  // in Portuguese
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  await page.waitFor((d) => document.querySelector(`${d} .part-tool[data-tool=switch]`).textContent === 'Interruptor deslizante', [D], { what: 'Portuguese' });
  assert.deepEqual(await page.eval((d) => [...document.querySelectorAll(`${d} .part-tool[data-tool]`)].map((b) => b.textContent), D), ['LED', 'Mostrador', 'Interruptor deslizante', 'Botão', 'Texto', 'Potenciómetro', 'Mostrador série']);
  assert.equal(await page.eval((d) => document.querySelector(`${d} .part-tests h3`).textContent, D), 'Testes');
  // a serial display (#6504): placed on the first input, its fields (its pin, baud rate, lines, columns) in Portuguese
  await page.click(`${D} .part-tool[data-tool=serial]`);
  await page.click(await canvasAt(0.5, 0.1));
  await page.waitFor((d) => document.querySelector(`${d} .part-bit[data-bit=term1]`), [D], { what: 'the serial display placed' });
  assert.deepEqual(await page.eval((d) => [...document.querySelectorAll(`${d} .part-bit-section .asm-field > span`)].map((x) => x.textContent), D), ['Nome', 'Pino', 'Débito (baud)', 'Linhas', 'Colunas']);
  assert.deepEqual(await page.eval((d) => [document.querySelector(`${d} .part-bit-baud`).value, [...document.querySelector(`${d} .part-bit-baud`).options].map((o) => o.value).join(' '), document.querySelector(`${d} .part-bit-rows`).value, document.querySelector(`${d} .part-bit-cols`).value], D),
    ['9600', '1200 2400 4800 9600 19200 38400 57600 115200', '2', '16']);
  await setField(page, '.part-bit-baud', '115200');
  await page.waitFor(() => window.Silinx.active.partEditor.getModel().bits.at(-1).baud === 115200, [], { what: 'its baud rate set' });
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  assert.deepEqual(page.console.filter((c2) => c2.type === 'warning' || c2.type === 'warn' || c2.type === 'error').map((c2) => c2.text), []);
}, { timeout: 180000 });

// a chip of a toggle's pins (#6394 phase 4c): CLK, RST, T in; Q out
const CHIP = { format: 'silinx-part', version: 1, id: 'tg', name: 'Toggle', number: 'TG1', footprint: 'DIP-8_W7.62mm', family: 'ttl',
  pins: [{ n: 1, name: 'CLK', dir: 'in' }, { n: 2, name: 'RST', dir: 'in' }, { n: 3, name: 'T', dir: 'in' }, { n: 4, name: 'GND', dir: 'gnd' }, { n: 5, name: 'Q', dir: 'out' }, { n: 8, name: 'VCC', dir: 'vcc' }],
  behaviour: { kind: 'drawn' } };
const TG = 'parts/tg.silinx-part.json';

uiTest('#6394 the Part editor\'s state machine and module of HDL: built, its deeper check, tried; a drawing imported; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'PartLogic', top: '', files: { [TG]: JSON.stringify(CHIP, null, 2) } });
  await page.setViewport(1440, 900);
  await page.openProject('PartLogic');
  await page.eval((p) => window.SilinxApp.openFile(p), TG);
  await page.waitFor((d) => document.querySelector(`${d} .part-pin`), [D], { what: 'the Part editor' });
  // a state machine: its clock and reset found by their names, two states; the toggle built
  await setField(page, '.part-kind', 'fsm');
  assert.deepEqual(await page.eval((d) => [document.querySelector(`${d} .part-fsm-clock`).value, document.querySelector(`${d} .part-fsm-reset`).value, [...document.querySelectorAll(`${d} .part-state-name`)].map((i) => i.value)], D), ['CLK', 'RST', ['S0', 'S1']]);
  await setField(page, '.part-state[data-state="1"] .part-state-out', 'Q=1');
  await page.click(`${D} .part-tr-add`);
  await setField(page, '.part-transition[data-transition="0"] .part-tr-cond', 'T');
  await page.click(`${D} .part-tr-add`);
  await setField(page, '.part-transition[data-transition="1"] .part-tr-from', 'S1');
  await setField(page, '.part-transition[data-transition="1"] .part-tr-to', 'S0');
  await setField(page, '.part-transition[data-transition="1"] .part-tr-cond', 'T');
  assert.deepEqual(await page.eval(() => window.Silinx.active.partEditor.getModel().behaviour.transitions), [{ from: 'S0', to: 'S1', cond: 'T' }, { from: 'S1', to: 'S0', cond: 'T' }]);
  // a condition that names no input: the deeper check's error (its FSM's) in the console
  await setField(page, '.part-transition[data-transition="0"] .part-tr-cond', 'T & NOPE');
  await page.waitFor(() => /its state machine: /.test(window.__console()), [], { what: 'the deeper check\'s error' });
  await setField(page, '.part-transition[data-transition="0"] .part-tr-cond', 'T');
  // Try it: T high, the clock clicked low then high: Q toggles; the reset first
  const level = (n) => page.eval((d, x) => (/lv-(\w)/.exec(document.querySelector(`${d} .part-pin[data-pin="${x}"]`).getAttribute('class')) ?? [])[1] ?? null, D, n);
  const clickPin = async (n) => { await page.click(`${D} .part-pin[data-pin="${n}"] circle`); };
  await page.click(`${D} .part-try`);
  await page.waitFor((d) => document.querySelector(d).classList.contains('part-trying'), [D], { what: 'trying it' });
  assert.deepEqual([await level(1), await level(5)], ['0', '0']);
  await clickPin(2); await clickPin(1); await clickPin(1); await clickPin(2);   // (reset: a clock with RST high)
  await clickPin(3);   // (T high)
  await clickPin(1);   // (the clock high: toggled)
  await page.waitFor((d) => /lv-1/.test(document.querySelector(`${d} .part-pin[data-pin="5"]`).getAttribute('class')), [D], { what: 'Q toggled to 1' });
  await page.click(`${D} .part-try`);
  // a module of HDL: its source made of the pins, checked and run
  await setField(page, '.part-kind', 'hdl');
  assert.match(await page.eval((d) => document.querySelector(`${d} .part-hdl-source`).value, D), /^module tg\(input clk, input rst, input t, output q\);$/m);
  await setField(page, '.part-hdl-source', 'module tg(input clk, input rst, input t, output q);\n  assign q = t;\nendmodule\n');
  await page.click(`${D} .part-try`);
  await page.waitFor((d) => document.querySelector(d).classList.contains('part-trying'), [D], { what: 'trying the module' });
  await clickPin(3);
  await page.waitFor((d) => /lv-1/.test(document.querySelector(`${d} .part-pin[data-pin="5"]`).getAttribute('class')), [D], { what: 'Q follows T' });
  await page.click(`${D} .part-try`);
  // a module that calls $system: refused by the check, said
  await setField(page, '.part-hdl-source', 'module tg(input clk, input rst, input t, output q);\n  initial $system("x");\n  assign q = t;\nendmodule\n');
  await page.waitFor(() => /its line 2 calls \$system/.test(window.__console()), [], { what: 'the refusal said' });
  // a drawing imported: rebuilt, shown as an image; a hostile one refused
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-part-draw-'));
  const put = (name, text) => { const f = path.join(dir, name); fs.writeFileSync(f, text); return f; };
  await setField(page, '.part-hdl-source', 'module tg(input clk, input rst, input t, output q);\n  assign q = t;\nendmodule\n');
  await page.setFiles(`${D} input[data-field=part-drawing-file]`, [put('body.svg', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 20"><rect width="40" height="20" fill="#224466"/></svg>')]);
  await page.waitFor((d) => document.querySelector(`${d} image.part-drawing`), [D], { what: 'the drawing shown' });
  assert.match(await page.eval((d) => document.querySelector(`${d} image.part-drawing`).getAttribute('href'), D), /^data:image\/svg\+xml,%3Csvg/);
  await page.setFiles(`${D} input[data-field=part-drawing-file]`, [put('evil.svg', '<svg xmlns="http://www.w3.org/2000/svg" onload="window.__pwned=1"/>')]);
  await page.waitFor(() => /"drawing": <svg> has an attribute onload/.test(window.__console()), [], { what: 'the hostile drawing refused' });
  assert.equal(await page.eval((d) => document.querySelectorAll(`${d} image.part-drawing`).length, D), 0, 'not shown');
  assert.equal(await page.eval(() => window.__pwned ?? null), null);
  fs.rmSync(dir, { recursive: true, force: true });
  // in Portuguese
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  await page.waitFor((d) => [...document.querySelectorAll(`${d} .part-kind option`)].some((o) => o.textContent === 'Máquina de estados'), [D], { what: 'Portuguese' });
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 180000 });
