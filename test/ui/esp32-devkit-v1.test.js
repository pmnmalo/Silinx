// UI (#10123): the ESP32 DevKit V1. In the Circuit editor, drawn as it is once its drawing has loaded
// (web/js/emulator-devkit-v1.js: its chips' markings, its pins' names), each pin of its part on one of its holes, its Check
// with no warning, its Part info in English and in Portuguese; its single device project made in Portuguese: its own examples
// alone offered, its console's line, its device's row, its LED live in its Try it. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { tryDeviceOnBench, boardArtOf } from './try-device.js';
import { problems } from './console-helpers.js';
import { newCircuit } from '../../core/circuit.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';
const CIRC = { ...newCircuit('board'), parts: [{ id: 'E1', type: 'esp32-devkit-v1', x: 0, y: 0 }], wires: [] };
const texts = (page) => page.eval((ed) => [...document.querySelectorAll(`${ed} [data-id=E1] .circ-board-art text`)].map((t) => t.textContent), ED);
// each pin of the part with no pad's hole of its drawing under it, their middles within a pixel
const unmatched = (page) => page.eval((ed) => {
  const mid = (e) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width]; };
  const pins = [...document.querySelectorAll(`${ed} [data-id=E1] .circ-pin`)].map(mid);
  const holes = [...document.querySelectorAll(`${ed} [data-id=E1] .circ-board-art circle`)].map(mid).filter(([, , w]) => w < pins[0][2] * 2.4);
  return { pins: pins.length, off: pins.filter(([x, y]) => !holes.some(([a, b]) => Math.abs(a - x) < 1 && Math.abs(b - y) < 1)).length };
}, ED);

uiTest('#10123 Circuit editor: the ESP32 DevKit V1 drawn, its pins on its pads; Check; Part info in English and Portuguese', E, async (page) => {
  await makeProject(env, { name: 'DevkitV1', top: '', files: { 'bench.circ.json': JSON.stringify(CIRC, null, 2) } });
  await page.setViewport(1440, 900);
  await page.openProject('DevkitV1');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor((ed) => document.querySelectorAll(`${ed} .circ-canvas .circ-board-art text`).length > 0, [ED], { what: 'the board drawn' });
  await page.click(`${ED} [data-act=fit]`).catch(() => page.eval(() => window.Silinx.active.circuitEditor.fit()));
  await page.screenshot(`${env.shotDir}/esp32-devkit-v1.png`);
  assert.deepEqual((await texts(page)).sort(), ['3.3', '3V3', 'AMS1117', 'BOOT', 'CP2102', 'D12', 'D13', 'D14', 'D15', 'D18', 'D19', 'D2', 'D21', 'D22', 'D23', 'D25', 'D26', 'D27', 'D32', 'D33', 'D34', 'D35', 'D4', 'D5', 'EN', 'EN', 'ESP-WROOM-32', 'GND', 'GND', 'RX0', 'RX2', 'TX0', 'TX2', 'VIN', 'VN', 'VP', 'WiFi']);
  assert.deepEqual(await unmatched(page), { pins: 30, off: 0 });
  await page.click(`${ED} .circ-check`);
  // (a board alone on its bench joins nothing, and need not: no warning, #6834)
  await page.waitFor(() => /Process "Check Circuit" completed successfully$/m.test(window.__console()), [], { what: 'the Check' });
  assert.deepEqual(await problems(page), []);
  const at = await page.eval((ed) => { const r = document.querySelector(`${ed} [data-id=E1] .circ-board-art`).getBoundingClientRect(); return { x: r.left + r.width * 0.6, y: r.top + r.height * 0.5 }; }, ED);
  await page.click(at);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection .circ-info .circ-note`), [ED], { what: 'E1 selected' });
  const note = () => page.eval((ed) => document.querySelector(`${ed} .circ-selection .circ-info .circ-note`).textContent, ED);
  const en = await note();
  assert.match(en, /^Its two rows of 15 pins, 1 inch apart/);
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  try {
    await page.waitFor((ed, was) => document.querySelector(`${ed} .circ-selection .circ-info .circ-note`)?.textContent !== was, [ED, en], { what: 'Portuguese' });
    assert.match(await note(), /^As suas duas filas de 15 pinos, a 1 polegada/);
  } finally {
    await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  }
  assert.deepEqual(await problems(page), []);
});

uiTest('#10123 New Project in Portuguese: a ESP32 DevKit V1\'s, its own examples alone offered, its line, its device\'s row; its Try it, its LED live; no warning', E, async (page) => {
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.menu('Ficheiro', 'Novo Projeto…').catch(() => page.menu('Ficheiro', 'New Project…'));
    await page.waitFor(() => !!document.querySelector('.dlg-overlay .kind-cards'), [], { what: 'Novo Projeto' });
    await page.fill('.dlg-overlay .board-type', 'esp32');
    await page.dialogButton('Seguinte >');
    await page.waitFor(() => document.querySelector('.dlg-overlay .wiz-main h3')?.textContent === 'Criar Novo Projeto', [], { what: 'Criar Novo Projeto' });
    await page.fill('.dlg-overlay .wiz-main input[type=text]', 'DevkitV1Pt');
    const index = await page.eval(() => [...document.querySelectorAll('.dlg-overlay .wiz-main select')].indexOf([...document.querySelectorAll('.dlg-overlay .form-grid > label')].find((l) => l.textContent === 'Placa de Desenvolvimento:').nextElementSibling));
    await page.fill('.dlg-overlay .wiz-main select', 'esp32-devkit-v1', { index });
    const examples = await page.eval(() => [...document.querySelectorAll('.dlg-overlay option')].filter((o) => /-(esp32\w*|xiao\w+|d1mini|nodemcu|devkitv1)$/.test(o.value) && !/^(xiao|esp32|nano|d1|devkitv1)/.test(o.value) && !o.hidden).map((o) => o.value));
    assert.deepEqual(examples, ['blinky-devkitv1', 'traffic-devkitv1', 'stopwatch-devkitv1', 'clock-devkitv1', 'lock-devkitv1', 'uart-devkitv1']);
    await page.dialogButton('Seguinte >');
    await page.dialogButton('Concluir');
    await page.waitNoDialog();
    await page.waitFor(() => window.Silinx.project?.name === 'DevkitV1Pt' && [...document.querySelectorAll('#hier .row .lbl')].some((e) => e.textContent === 'devkitv1'), [], { what: 'DevkitV1Pt open' });
    await page.waitFor(() => /Projeto 'DevkitV1Pt' criado para a ESP32 DevKit V1: o seu firmware devkitv1\/main\.py, que faz piscar o seu LED\./.test(window.__console()), [], { what: 'its line' });
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  // (its row's Try it: its LED, GPIO2's, on at 1: toggled every half second by its starter, drawn lit then dark, its tip)
  await tryDeviceOnBench(page, 'devkitv1');
  const art = await boardArtOf(page, 'devkitv1');
  assert.equal(await page.eval((a) => document.querySelector(`${a} .circ-bd-led title`).textContent, art), 'LED (GPIO2)');
  // (lit blue as the real one, its power LED red)
  await page.waitFor((a) => document.querySelector(`${a} .circ-bd-led`).classList.contains('circ-bd-on'), [art], { what: 'the LED drawn lit', timeout: 60000 });
  assert.deepEqual(await page.eval((a) => [...document.querySelectorAll(`${a} .circ-bd-led`)].map((e) => getComputedStyle(e).fill), art), ['rgb(58, 160, 255)', 'rgb(255, 59, 48)']);
  await page.screenshot(`${env.shotDir}/esp32-devkit-v1-lit.png`);
  for (const on of [true, false]) await page.waitFor((a, want) => document.querySelector(`${a} .circ-bd-led`).classList.contains('circ-bd-on') === want, [art, on], { what: `the LED drawn ${on ? 'lit' : 'dark'}`, timeout: 60000 });
  assert.deepEqual(await problems(page), []);
});
