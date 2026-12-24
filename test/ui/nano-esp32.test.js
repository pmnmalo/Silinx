// UI (#10123): the Arduino Nano ESP32. In the Circuit editor, drawn as it is once its drawing has loaded
// (web/js/emulator-nano-esp32.js: its pads', its button's, its module's and its LEDs' names), each pin of its part on a pad, its Check, its Part
// info in English and in Portuguese; its single device project made in Portuguese: its own examples alone offered, its
// console's line, its node's row. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { newCircuit } from '../../core/circuit.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';
const CIRC = { ...newCircuit('board'), parts: [{ id: 'E1', type: 'nano-esp32', x: 0, y: 0 }], wires: [] };
const warnings = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR)/.test(l)));
const texts = (page) => page.eval((ed) => [...document.querySelectorAll(`${ed} [data-id=E1] .circ-board-art text`)].map((t) => t.textContent), ED);
// each pin of the part with no pad's hole of its drawing under it, their middles within a pixel
const unmatched = (page) => page.eval((ed) => {
  const mid = (e) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width]; };
  const pins = [...document.querySelectorAll(`${ed} [data-id=E1] .circ-pin`)].map(mid);
  const holes = [...document.querySelectorAll(`${ed} [data-id=E1] .circ-board-art circle`)].map(mid).filter(([, , w]) => w < pins[0][2] * 2.4);
  return { pins: pins.length, off: pins.filter(([x, y]) => !holes.some(([a, b]) => Math.abs(a - x) < 1 && Math.abs(b - y) < 1)).length };
}, ED);

uiTest('#10123 Circuit editor: the Arduino Nano ESP32 drawn, its pins on its pads; Check; Part info in English and Portuguese', E, async (page) => {
  await makeProject(env, { name: 'NEsp', top: '', files: { 'bench.circ.json': JSON.stringify(CIRC, null, 2) } });
  await page.setViewport(1440, 900);
  await page.openProject('NEsp');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor((ed) => document.querySelectorAll(`${ed} .circ-canvas .circ-board-art text`).length > 0, [ED], { what: 'the board drawn' });
  await page.click(`${ED} [data-act=fit]`).catch(() => page.eval(() => window.Silinx.active.circuitEditor.fit()));
  await page.screenshot(`${env.shotDir}/nano-esp32.png`);
  assert.deepEqual((await texts(page)).sort(), ['3V3', 'A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'B0', 'B1', 'D0', 'D1', 'D10', 'D11', 'D12', 'D13', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8', 'D9', 'ESP32', 'GND', 'GND', 'L', 'NANO', 'NORA-W106', 'ON', 'RST', 'RST', 'VBUS', 'VIN', 'u-blox']);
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
  assert.match(en, /^A DIP-30 that straddles a breadboard's channel, its pins in the Arduino Nano's places, each its ESP32-S3's GPIO /);
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  try {
    await page.waitFor((ed, was) => document.querySelector(`${ed} .circ-selection .circ-info .circ-note`)?.textContent !== was, [ED, en], { what: 'Portuguese' });
    assert.match(await note(), /^Um DIP-30 .*, os seus pinos nos lugares dos do Arduino Nano, /);
  } finally {
    await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  }
  assert.deepEqual(await warnings(page), []);
});

uiTest('#10123 New Project in Portuguese: an Arduino Nano ESP32\'s, its own examples alone offered, its line, its node\'s row; no warning', E, async (page) => {
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.menu('Ficheiro', 'Novo Projeto…').catch(() => page.menu('Ficheiro', 'New Project…'));
    await page.waitFor(() => !!document.querySelector('.dlg-overlay .kind-cards'), [], { what: 'Novo Projeto' });
    await page.fill('.dlg-overlay .board-type', 'esp32');
    await page.dialogButton('Seguinte >');
    await page.waitFor(() => document.querySelector('.dlg-overlay .wiz-main h3')?.textContent === 'Criar Novo Projeto', [], { what: 'Criar Novo Projeto' });
    await page.fill('.dlg-overlay .wiz-main input[type=text]', 'NEspPt');
    const index = await page.eval(() => [...document.querySelectorAll('.dlg-overlay .wiz-main select')].indexOf([...document.querySelectorAll('.dlg-overlay .form-grid > label')].find((l) => l.textContent === 'Placa de Desenvolvimento:').nextElementSibling));
    await page.fill('.dlg-overlay .wiz-main select', 'nano-esp32', { index });
    const examples = await page.eval(() => [...document.querySelectorAll('.dlg-overlay option')].filter((o) => /-(esp32\w*|xiaoc3|supermini|nanoesp32)$/.test(o.value) && !/^(xiao|esp32|nano)/.test(o.value) && !o.hidden).map((o) => o.value));
    assert.deepEqual(examples, ['blinky-nanoesp32', 'traffic-nanoesp32', 'stopwatch-nanoesp32', 'clock-nanoesp32', 'lock-nanoesp32', 'uart-nanoesp32']);
    await page.dialogButton('Seguinte >');
    await page.dialogButton('Concluir');
    await page.waitNoDialog();
    await page.waitFor(() => window.Silinx.project?.name === 'NEspPt' && [...document.querySelectorAll('#hier .row .lbl')].some((e) => e.textContent === 'nanoesp32'), [], { what: 'NEspPt open' });
    await page.waitFor(() => /Projeto de dispositivo único 'NEspPt' criado para a Arduino Nano ESP32: o seu firmware nanoesp32\/main\.py, que faz piscar o seu LED\./.test(window.__console()), [], { what: 'its line' });
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(await warnings(page), []);
});
