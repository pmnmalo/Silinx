// UI (#7604's second part, the maintainer's decisions): Change… a processor board. uart-fpga-pico's Pico (its program in
// MicroPython): its Design pane row's Change… opens New Project's fields for a processor board (Device Type: its type's and,
// a MicroPython program's, the other types that run it; its boards; a Pico's Python Firmware) and what changes; an ESP32
// DevKitC: its part the new board's on the bench, its name its board's default (esp32), its folder with it, its cable on
// the ESP32's UART2, the console's lines, its pins said to differ; one Undo gives the Pico back. A single device project's
// Arduino from its part's menu: a Nano, its silinx.json's board. In Portuguese: its fields. No warnings but its own.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const disk = (name, f) => path.join(env.server.workspace, name, f);
const read = (name, f) => (fs.existsSync(disk(name, f)) ? fs.readFileSync(disk(name, f), 'utf8') : null);
const bench = (name) => JSON.parse(read(name, 'bench.circ.json'));
const until = async (f, what) => { for (let t0 = Date.now(); Date.now() - t0 < 20000; await new Promise((r) => setTimeout(r, 100))) if (f()) return; assert.fail(`timed out waiting for ${what}`); };
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
async function rowMenu(page, row, item) {
  await page.leftTab('design');
  await page.treeRow('#hier', row, { right: true, exact: true });
  await page.waitForSelector('body > .menu-popup');
  await page.click('body > .menu-popup .mi', { text: item });
}
// the dialog: its type and board chosen; its labels, its types, its boards, whether its Python Firmware shows, what changes
async function choose(page, { type = null, board = null }) {
  await page.waitFor(() => !!document.querySelector('.dlg-overlay select.chg-type'), [], { what: 'the Change dialog' });
  return page.eval((ty, b) => {
    const q = (s) => document.querySelector(`.dlg-overlay ${s}`), set = (s, v) => { s.value = v; s.dispatchEvent(new Event('change')); };
    if (ty) set(q('select.chg-type'), ty);
    if (b) set(q('select.chg-board'), b);
    return { labels: [...document.querySelectorAll('.dlg-overlay .form-grid label')].filter((x) => x.style.display !== 'none').map((x) => x.textContent),
      types: [...q('select.chg-type').options].map((o) => o.textContent), boards: [...q('select.chg-board').options].map((o) => o.value),
      said: [...document.querySelectorAll('.dlg-overlay .chg-lines li')].map((x) => x.textContent) };
  }, type, board);
}

uiTest('#7604 Change… a processor board: a Pico an ESP32 from its row, its name, folder and cable following, one Undo; a single Arduino from its part; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'ChgPico', template: 'uart-fpga-pico' });
  await page.openProject('ChgPico');
  await page.leftTab('design');
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent.trim() === 'pico'), [], { what: 'its rows' });
  await rowMenu(page, 'pico', 'Change…');
  const d = await choose(page, {});
  assert.deepEqual(d.labels, ['Device Type:', 'Evaluation Development Board:', 'Python Firmware:']);
  assert.deepEqual(d.types, ['Raspberry Pi Pico', 'ESP32', 'micro:bit', 'Arduino']);
  assert.deepEqual(d.boards, ['pico', 'pico-w', 'pico2', 'pico2-w', 'chip:rp2040-qfn56']);   // (its bare chip too, #7675)
  const e = await choose(page, { type: 'ESP32' });
  assert.deepEqual([e.labels, e.boards], [['Device Type:', 'Evaluation Development Board:'], ['esp32-devkitc', 'esp32-devkit-v1', 'esp32-c3-devkitm', 'esp32-s3-devkitc', 'xiao-esp32c3', 'xiao-esp32s3', 'esp32c3-supermini', 'nano-esp32', 'd1-mini', 'nodemcu-v1']]);
  assert.deepEqual(e.said, ['pico: its Python firmware MicroPython now (the ESP32 DevKitC has no CircuitPython)', 'pico: its program\'s pins are the Raspberry Pi Pico\'s: check them on the ESP32 DevKitC (ESP32)',
    'pico: its UART0 the ESP32 DevKitC\'s UART2 now', 'pico: named esp32, its folder with it']);
  await page.click('.dlg-overlay button', { text: 'Change' });
  await page.waitConsole(/^esp32: its program esp32\/code\.py kept$/m);
  assert.ok((await lines(page)).includes('pico: its Raspberry Pi Pico the ESP32 DevKitC now, where it was'));
  await until(() => bench('ChgPico').parts.some((p) => p.label === 'esp32' && p.type === 'esp32-devkitc') && !!read('ChgPico', 'esp32/code.py'), 'the ESP32, its folder');
  assert.deepEqual(bench('ChgPico').cables, [{ id: 'serial', a: 'esp32.UART2', b: 'fpga.uart' }]);
  // one Undo: the Pico, its folder and its cable back
  await page.waitFor(() => { const h = window.SilinxApp.history; return h.settled() && h.undoLabel() === 'Change Device pico'; }, [], { what: 'the command done' });
  await page.menu('Edit', 'Undo Change Device pico');
  await until(() => bench('ChgPico').parts.some((p) => p.label === 'pico' && p.type === 'pico') && !!read('ChgPico', 'pico/code.py'), 'undone');
  assert.deepEqual(bench('ChgPico').cables, [{ id: 'serial', a: 'pico.UART0', b: 'fpga.uart' }]);
  // (the Undo done, its project opened again, before another project opens: on a slow machine its reload came after it)
  await page.waitFor(() => window.SilinxApp.history.settled() && window.SilinxApp.history.redoLabel() === 'Change Device pico', [], { what: 'the Undo done', timeout: 30000 });
  // a single device project's Arduino, from its part's menu: a Nano, its board silinx.json's
  await makeProject(env, { name: 'ChgUno', template: 'blinky-arduino' });
  await page.openProject('ChgUno');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  const sel = '.doc:not([hidden]) .circuit-editor [data-kind=part][data-id=A1]';
  await page.waitFor((s, n) => window.Silinx.project?.name === n && !!document.querySelector(s), [sel, 'ChgUno'], { what: 'the bench', timeout: 30000 });
  // (a point of the board no wire of its bench covers)
  const at = await page.eval((s) => {
    const r = document.querySelector(s).getBoundingClientRect();
    for (let fy = 0.1; fy < 1; fy += 0.1) for (let fx = 0.1; fx < 1; fx += 0.1) { const x = r.x + r.width * fx, y = r.y + r.height * fy; if (document.elementFromPoint(x, y)?.closest?.('[data-kind=part]')?.dataset.id === 'A1') return { x, y }; }
    return null;
  }, sel);
  assert.ok(at, 'a point of the Uno');
  await page.click(at, { button: 'right' });
  await page.waitForSelector('body > .menu-popup');
  await page.click('body > .menu-popup .mi', { text: 'Change…' });
  assert.deepEqual((await choose(page, { board: 'arduino-nano' })).types, ['Arduino']);
  await page.click('.dlg-overlay button', { text: 'Change' });
  // (its board its bench's part, format 6, #7925: silinx.json names none)
  await until(() => bench('ChgUno').parts.some((p) => p.type === 'arduino-nano') && !!read('ChgUno', 'nano/blinky.ino'), 'its board a Nano, its folder nano/');
  // (and the open bench too: its Change… reads its parts, the Uno's until the project has reloaded it)
  await page.waitFor(() => window.SilinxApp.findDoc('circ:bench.circ.json')?.circuitEditor?.getModel().parts.some((p) => p.type === 'arduino-nano'), [], { what: 'the open bench\'s Nano', timeout: 30000 });
  // in Portuguese: its fields
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await rowMenu(page, 'nano', 'Alterar…');
    const p = await choose(page, {});
    assert.deepEqual(p.labels, ['Tipo de Dispositivo:', 'Placa de Desenvolvimento:']);
    await page.click('.dlg-overlay button', { text: 'Cancelar' });
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 180000 });

// (#7675) a microcontroller's bare chip (an ATmega328P on uart-avr's bench): its row's Change… offers its own, its type's
// boards; an Arduino Uno: its part the Uno's where it was, its LED's wire on the Uno's D13 (its PB5), its name its part's
// default following (uno_2: uno taken), its folder with it; back to its chip from the Uno's row. In Portuguese: its fields.
uiTest('#7675 Change… a microcontroller chip: an ATmega328P an Arduino Uno, its wire and name following; back to its chip; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'ChgChip', template: 'uart-avr' });
  await page.openProject('ChgChip');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor(() => !!window.Silinx.active?.circuitEditor, [], { what: 'the bench' });
  // (the chip at 80,30, its PB5 (pin 19) at 89,27, an LED wired to it)
  await page.eval(async () => {
    const ed = window.Silinx.active.circuitEditor, m = ed.getModel();
    ed.applyModel({ ...m, parts: [...m.parts, { id: 'X1', type: 'chip:atmega328p-pdip28', x: 80, y: 30, label: 'atmega328p' }, { id: 'D9', type: 'led', x: 89, y: 23 }], wires: [...m.wires, { id: 'w9', points: [[89, 27], [89, 23]] }] }, { mine: true });
    await (await import('/js/app.js')).flushDoc(window.Silinx.active);
  });
  await until(() => bench('ChgChip').parts.some((p) => p.label === 'atmega328p'), 'the chip saved');
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent.trim() === 'atmega328p'), [], { what: 'its row' });
  await rowMenu(page, 'atmega328p', 'Change…');
  const d = await choose(page, {});
  assert.deepEqual(d.boards, ['chip:atmega328p-pdip28', 'arduino-uno', 'arduino-nano', 'arduino-pro-mini', 'arduino-pro-mini-3v3', 'arduino-mega', 'arduino-leonardo', 'pro-micro', 'pro-micro-3v3']);
  const u = await choose(page, { board: 'arduino-uno' });
  assert.ok(u.said.includes('atmega328p: named uno_2, its folder with it'), u.said.join(' | '));
  await page.click('.dlg-overlay button', { text: 'Change' });
  await until(() => bench('ChgChip').parts.some((p) => p.id === 'X1' && p.type === 'arduino-uno' && p.label === 'uno_2'), 'the Uno');
  // (its LED's wire on the Uno's D13)
  const b = bench('ChgChip'), d13 = await page.eval(async () => (await import('/core/circuit-parts.js')).partPins({ id: 'X1', type: 'arduino-uno', x: 80, y: 30 }).find((q) => q.name === 'D13'));
  assert.deepEqual(b.wires.find((w) => w.id === 'w9').points[0], [d13.x, d13.y]);
  // back to its chip, from the Uno's row
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent.trim() === 'uno_2'), [], { what: 'its row renamed' });
  await rowMenu(page, 'uno_2', 'Change…');
  await choose(page, { board: 'chip:atmega328p-pdip28' });
  await page.click('.dlg-overlay button', { text: 'Change' });
  await until(() => bench('ChgChip').parts.some((p) => p.id === 'X1' && p.type === 'chip:atmega328p-pdip28'), 'its chip again');
  assert.deepEqual(bench('ChgChip').wires.find((w) => w.id === 'w9').points[0], [89, 27]);
  // in Portuguese: its fields
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await rowMenu(page, 'uno_2', 'Alterar…');
    const pt = await choose(page, {});
    assert.deepEqual(pt.labels, ['Tipo de Dispositivo:', 'Placa de Desenvolvimento:']);
    await page.click('.dlg-overlay button', { text: 'Cancelar' });
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});
