// UI (#10124): the Arduino Nano 33 BLE Rev2 (its nRF52840). In the Circuit editor, drawn as it is once its drawing has loaded
// (web/js/emulator-nano33.js: its chips' markings, its pins' names), each pin of its part on one of its holes, its Check's
// warning, its Part info in English and in Portuguese; a Nano 33 BLE's single device project made in Portuguese: its own
// examples alone offered, its console's line, its node's row, its LED live in its Try it. No other warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { tryDeviceOnBench, boardArtOf } from './try-device.js';
import { newCircuit } from '../../core/circuit.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';
const CIRC = { ...newCircuit('board'), parts: [{ id: 'E1', type: 'nano-33-ble', x: 0, y: 0 }], wires: [] };
const warnings = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR)/.test(l)));
const texts = (page) => page.eval((ed) => [...document.querySelectorAll(`${ed} [data-id=E1] .circ-board-art text`)].map((t) => t.textContent), ED);
// each pin of the part with no pad's hole of its drawing under it, their middles within a pixel
const unmatched = (page) => page.eval((ed) => {
  const mid = (e) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width]; };
  const pins = [...document.querySelectorAll(`${ed} [data-id=E1] .circ-pin`)].map(mid);
  const holes = [...document.querySelectorAll(`${ed} [data-id=E1] .circ-board-art circle`)].map(mid).filter(([, , w]) => w < pins[0][2] * 2.4);
  return { pins: pins.length, off: pins.filter(([x, y]) => !holes.some(([a, b]) => Math.abs(a - x) < 1 && Math.abs(b - y) < 1)).length };
}, ED);

uiTest('#10124 Circuit editor: the Arduino Nano 33 BLE Rev2 drawn, its pins on its pads; Check; Part info in English and Portuguese', E, async (page) => {
  await makeProject(env, { name: 'NanoBle', top: '', files: { 'bench.circ.json': JSON.stringify(CIRC, null, 2) } });
  await page.setViewport(1440, 900);
  await page.openProject('NanoBle');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor((ed) => document.querySelectorAll(`${ed} .circ-canvas .circ-board-art text`).length > 0, [ED], { what: 'the board drawn' });
  await page.click(`${ED} [data-act=fit]`).catch(() => page.eval(() => window.Silinx.active.circuitEditor.fit()));
  await page.screenshot(`${env.shotDir}/nano-33-ble.png`);
  assert.deepEqual((await texts(page)).sort(), ['3V3', '5V', ...[0, 1, 2, 3, 4, 5, 6, 7].map((n) => `A${n}`), 'AREF', 'BLE REV2', ...[2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13].map((n) => `D${n}`), 'GND', 'GND', 'L', 'NANO 33', 'NINA-B306', 'ON', 'RST', 'RST', 'RST', 'RX', 'TX', 'VIN', 'VUSB', 'u-blox'].sort());
  assert.deepEqual(await unmatched(page), { pins: 30, off: 0 });
  await page.click(`${ED} .circ-check`);
  // (a board alone on its bench joins nothing, and need not: no warning, #6834)
  await page.waitFor(() => /Process "Check Circuit" completed successfully$/m.test(window.__console()), [], { what: 'the Check' });
  assert.deepEqual(await warnings(page), []);
  const at = await page.eval((ed) => { const r = document.querySelector(`${ed} [data-id=E1] .circ-board-art`).getBoundingClientRect(); return { x: r.left + r.width * 0.6, y: r.top + r.height * 0.5 }; }, ED);
  await page.click(at);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection .circ-info .circ-note`), [ED], { what: 'E1 selected' });
  const note = () => page.eval((ed) => document.querySelector(`${ed} .circ-selection .circ-info .circ-note`).textContent, ED);
  const en = await note();
  assert.match(en, /^A DIP-30 that straddles a breadboard's channel, D2…D13/);
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  try {
    await page.waitFor((ed, was) => document.querySelector(`${ed} .circ-selection .circ-info .circ-note`)?.textContent !== was, [ED, en], { what: 'Portuguese' });
    assert.match(await note(), /^Um DIP-30 que atravessa o canal/);
  } finally {
    await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  }
  assert.deepEqual(await warnings(page), []);
});

uiTest('#10124 New Project in Portuguese: an Arduino Nano 33 BLE Rev2\'s, its own examples alone offered, its line, its node\'s row; its Try it, its LED live; no warning', E, async (page) => {
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.menu('Ficheiro', 'Novo Projeto…').catch(() => page.menu('Ficheiro', 'New Project…'));
    await page.waitFor(() => !!document.querySelector('.dlg-overlay .kind-cards'), [], { what: 'Novo Projeto' });
    await page.fill('.dlg-overlay .board-type', 'avr');
    await page.dialogButton('Seguinte >');
    await page.waitFor(() => document.querySelector('.dlg-overlay .wiz-main h3')?.textContent === 'Criar Novo Projeto', [], { what: 'Criar Novo Projeto' });
    await page.fill('.dlg-overlay .wiz-main input[type=text]', 'NanoBlePt');
    const index = await page.eval(() => [...document.querySelectorAll('.dlg-overlay .wiz-main select')].indexOf([...document.querySelectorAll('.dlg-overlay .form-grid > label')].find((l) => l.textContent === 'Placa de Desenvolvimento:').nextElementSibling));
    await page.fill('.dlg-overlay .wiz-main select', 'nano-33-ble', { index });
    const examples = await page.eval(() => [...document.querySelectorAll('.dlg-overlay option')].filter((o) => /-(arduino|nano33ble)$/.test(o.value) && !o.hidden).map((o) => o.value));
    assert.deepEqual(examples, ['blinky-nano33ble', 'traffic-nano33ble', 'stopwatch-nano33ble', 'clock-nano33ble', 'lock-nano33ble', 'uart-nano33ble']);
    await page.dialogButton('Seguinte >');
    await page.dialogButton('Concluir');
    await page.waitNoDialog();
    await page.waitFor(() => window.Silinx.project?.name === 'NanoBlePt' && [...document.querySelectorAll('#hier .row .lbl')].some((e) => e.textContent === 'nano33ble'), [], { what: 'NanoBlePt open' });
    await page.waitFor(() => /Projeto de dispositivo único 'NanoBlePt' criado para a Arduino Nano 33 BLE Rev2: o seu firmware nano33ble\/main\.py, que faz piscar o seu LED\./.test(window.__console()), [], { what: 'its line' });
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  // (its row's Try it: its LED, D13's, P13: toggled every half second by its starter, drawn lit then dark, its tip)
  await tryDeviceOnBench(page, 'nano33ble');
  const art = await boardArtOf(page, 'nano33ble');
  assert.equal(await page.eval((a) => document.querySelector(`${a} .circ-bd-led title`).textContent, art), 'LED L (D13)');
  for (const on of [true, false]) await page.waitFor((a, want) => document.querySelector(`${a} .circ-bd-led`).classList.contains('circ-bd-on') === want, [art, on], { what: `the LED drawn ${on ? 'lit' : 'dark'}`, timeout: 60000 });
  assert.deepEqual(await warnings(page), []);
});
