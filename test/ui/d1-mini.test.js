// UI (#10123): the LOLIN D1 mini (its ESP8266). In the Circuit editor, drawn as it is once its drawing has loaded
// (web/js/emulator-d1mini.js: its chips' markings, its pins' names), each pin of its part on one of its holes, its Check's
// warning, its Part info in English and in Portuguese; a D1 mini's single device project made in Portuguese: its own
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
const CIRC = { ...newCircuit('board'), parts: [{ id: 'E1', type: 'd1-mini', x: 0, y: 0 }], wires: [] };
const warnings = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR)/.test(l)));
const texts = (page) => page.eval((ed) => [...document.querySelectorAll(`${ed} [data-id=E1] .circ-board-art text`)].map((t) => t.textContent), ED);
// each pin of the part with no pad's hole of its drawing under it, their middles within a pixel
const unmatched = (page) => page.eval((ed) => {
  const mid = (e) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width]; };
  const pins = [...document.querySelectorAll(`${ed} [data-id=E1] .circ-pin`)].map(mid);
  const holes = [...document.querySelectorAll(`${ed} [data-id=E1] .circ-board-art circle`)].map(mid).filter(([, , w]) => w < pins[0][2] * 2.4);
  return { pins: pins.length, off: pins.filter(([x, y]) => !holes.some(([a, b]) => Math.abs(a - x) < 1 && Math.abs(b - y) < 1)).length };
}, ED);

uiTest('#10123 Circuit editor: the LOLIN D1 mini drawn, its pins on its pads; Check; Part info in English and Portuguese', E, async (page) => {
  await makeProject(env, { name: 'D1Mini', top: '', files: { 'bench.circ.json': JSON.stringify(CIRC, null, 2) } });
  await page.setViewport(1440, 900);
  await page.openProject('D1Mini');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor((ed) => document.querySelectorAll(`${ed} .circ-canvas .circ-board-art text`).length > 0, [ED], { what: 'the board drawn' });
  await page.click(`${ED} [data-act=fit]`).catch(() => page.eval(() => window.Silinx.active.circuitEditor.fit()));
  await page.screenshot(`${env.shotDir}/d1-mini.png`);
  assert.deepEqual((await texts(page)).sort(), ['0', '12', '13', '14', '15', '16', '2', '26 MHz', '3V3', '4', '5', 'A0', 'CH340C', 'ESP8266EX', 'FLASH', 'GND', 'I2C', 'RST', 'RST', 'RX', 'TX', 'VBUS']);
  assert.deepEqual(await unmatched(page), { pins: 16, off: 0 });
  await page.click(`${ED} .circ-check`);
  // (a board alone on its bench joins nothing, and need not: no warning, #6834)
  await page.waitFor(() => /Process "Check Circuit" completed successfully$/m.test(window.__console()), [], { what: 'the Check' });
  assert.deepEqual(await warnings(page), []);
  const at = await page.eval((ed) => { const r = document.querySelector(`${ed} [data-id=E1] .circ-board-art`).getBoundingClientRect(); return { x: r.left + r.width * 0.6, y: r.top + r.height * 0.5 }; }, ED);
  await page.click(at);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection .circ-info .circ-note`), [ED], { what: 'E1 selected' });
  const note = () => page.eval((ed) => document.querySelector(`${ed} .circ-selection .circ-info .circ-note`).textContent, ED);
  const en = await note();
  assert.match(en, /^Its two rows of 8 pins, 0\.9 inch apart/);
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  try {
    await page.waitFor((ed, was) => document.querySelector(`${ed} .circ-selection .circ-info .circ-note`)?.textContent !== was, [ED, en], { what: 'Portuguese' });
    assert.match(await note(), /^As suas duas filas de 8 pinos, a 0,9 polegadas/);
  } finally {
    await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  }
  assert.deepEqual(await warnings(page), []);
});

uiTest('#10123 New Project in Portuguese: a LOLIN D1 mini\'s, its own examples alone offered, its line, its node\'s row; its Try it, its LED live; no warning', E, async (page) => {
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.menu('Ficheiro', 'Novo Projeto…').catch(() => page.menu('Ficheiro', 'New Project…'));
    await page.waitFor(() => !!document.querySelector('.dlg-overlay .kind-cards'), [], { what: 'Novo Projeto' });
    await page.fill('.dlg-overlay .board-type', 'esp32');
    await page.dialogButton('Seguinte >');
    await page.waitFor(() => document.querySelector('.dlg-overlay .wiz-main h3')?.textContent === 'Criar Novo Projeto', [], { what: 'Criar Novo Projeto' });
    await page.fill('.dlg-overlay .wiz-main input[type=text]', 'D1MiniPt');
    const index = await page.eval(() => [...document.querySelectorAll('.dlg-overlay .wiz-main select')].indexOf([...document.querySelectorAll('.dlg-overlay .form-grid > label')].find((l) => l.textContent === 'Placa de Desenvolvimento:').nextElementSibling));
    await page.fill('.dlg-overlay .wiz-main select', 'd1-mini', { index });
    const examples = await page.eval(() => [...document.querySelectorAll('.dlg-overlay option')].filter((o) => /-(esp32\w*|xiao\w+|d1mini)$/.test(o.value) && !/^(xiao|esp32|nano)/.test(o.value) && !o.hidden).map((o) => o.value));
    assert.deepEqual(examples, ['blinky-d1mini', 'traffic-d1mini', 'stopwatch-d1mini', 'clock-d1mini', 'lock-d1mini', 'uart-d1mini']);
    await page.dialogButton('Seguinte >');
    await page.dialogButton('Concluir');
    await page.waitNoDialog();
    await page.waitFor(() => window.Silinx.project?.name === 'D1MiniPt' && [...document.querySelectorAll('#hier .row .lbl')].some((e) => e.textContent === 'd1mini'), [], { what: 'D1MiniPt open' });
    await page.waitFor(() => /Projeto 'D1MiniPt' criado para a LOLIN D1 mini: o seu firmware d1mini\/main\.py, que faz piscar o seu LED\./.test(window.__console()), [], { what: 'its line' });
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  // (its row's Try it: its LED, GPIO2's, on at 0: toggled every half second by its starter, drawn lit then dark, its tip)
  await tryDeviceOnBench(page, 'd1mini');
  const art = await boardArtOf(page, 'd1mini');
  assert.equal(await page.eval((a) => document.querySelector(`${a} .circ-bd-led title`).textContent, art), 'LED (GPIO2, on at 0)');
  // (#10541: lit blue, as the real one)
  await page.waitFor((a) => document.querySelector(`${a} .circ-bd-led`).classList.contains('circ-bd-on'), [art], { what: 'the LED drawn lit', timeout: 60000 });
  assert.equal(await page.eval((a) => getComputedStyle(document.querySelector(`${a} .circ-bd-led`)).fill, art), 'rgb(58, 160, 255)');
  for (const on of [true, false]) await page.waitFor((a, want) => document.querySelector(`${a} .circ-bd-led`).classList.contains('circ-bd-on') === want, [art, on], { what: `the LED drawn ${on ? 'lit' : 'dark'}`, timeout: 60000 });
  assert.deepEqual(await warnings(page), []);
});
