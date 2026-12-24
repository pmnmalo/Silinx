// UI (#10122): the Black Pill (WeAct Studio's MiniSTM32F4x1 V3.1, its STM32F411CE). In the Circuit editor, drawn as it is once
// its drawing has loaded (web/js/emulator-blackpill.js: its pins' names), each pin of its part on one of its pads, its Check,
// its Part info in English and in Portuguese; a Black Pill's single device project made in Portuguese: its own examples alone
// offered, its console's line; a program that copies its KEY to its LED run in its Try it: dark, lit while the KEY is held. No
// warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, writeWs } from './harness.js';
import { tryDeviceOnBench, boardArtOf, clickOnBoard } from './try-device.js';
import { clangRun } from '../stm32-lib.mjs';
import { nodeStm32 } from '../../core/bench-plan.js';
import { buildStm32Node } from '../../core/stm32-device-build.js';
import { newCircuit } from '../../core/circuit.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';
const CIRC = { ...newCircuit('board'), parts: [{ id: 'E1', type: 'blackpill', x: 0, y: 0 }], wires: [] };
const warnings = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR)/.test(l)));
const texts = (page) => page.eval((ed) => [...document.querySelectorAll(`${ed} [data-id=E1] .circ-board-art text`)].map((t) => t.textContent), ED);
// each pin of the part with no pad's hole of its drawing under it, their middles within a pixel
const unmatched = (page) => page.eval((ed) => {
  const mid = (e) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width]; };
  const pins = [...document.querySelectorAll(`${ed} [data-id=E1] .circ-pin`)].map(mid);
  const holes = [...document.querySelectorAll(`${ed} [data-id=E1] .circ-board-art circle`)].map(mid).filter(([, , w]) => w < pins[0][2] * 2.4);
  return { pins: pins.length, off: pins.filter(([x, y]) => !holes.some(([a, b]) => Math.abs(a - x) < 1 && Math.abs(b - y) < 1)).length };
}, ED);

// (its pins as its silkscreen names them, its parts' names)
const TEXTS = [...[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 15].map((n) => `A${n}`), ...[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 13, 14, 15].map((n) => `B${n}`), 'C13', 'C14', 'C15', 'R', 'VB', 'G', 'G', '3V3', '3V3', '5V', '5V',
  'C13', 'PWR', 'KEY', 'NRST', 'BOOT0', 'STM32', 'F411CEU6', 'SW', 'GND', 'SCK', 'DIO', '3V3'].sort();

uiTest('#10122 Circuit editor: the Black Pill drawn, its pins on its pads; Check; Part info in English and Portuguese', E, async (page) => {
  await makeProject(env, { name: 'Black', top: '', files: { 'bench.circ.json': JSON.stringify(CIRC, null, 2) } });
  await page.setViewport(1440, 900);
  await page.openProject('Black');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor((ed) => document.querySelectorAll(`${ed} .circ-canvas .circ-board-art text`).length > 0, [ED], { what: 'the board drawn' });
  await page.click(`${ED} [data-act=fit]`).catch(() => page.eval(() => window.Silinx.active.circuitEditor.fit()));
  await page.screenshot(`${env.shotDir}/blackpill.png`);
  assert.deepEqual((await texts(page)).sort(), TEXTS);
  assert.deepEqual(await unmatched(page), { pins: 40, off: 0 });
  await page.click(`${ED} .circ-check`);
  // (a board alone on its bench joins nothing, and need not: no warning, #6834)
  await page.waitFor(() => /Process "Check Circuit" completed successfully$/m.test(window.__console()), [], { what: 'the Check' });
  assert.deepEqual(await warnings(page), []);
  const at = await page.eval((ed) => { const r = document.querySelector(`${ed} [data-id=E1] .circ-board-art`).getBoundingClientRect(); return { x: r.left + r.width * 0.6, y: r.top + r.height * 0.5 }; }, ED);
  await page.click(at);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection .circ-info .circ-note`), [ED], { what: 'E1 selected' });
  const note = () => page.eval((ed) => document.querySelector(`${ed} .circ-selection .circ-info .circ-note`).textContent, ED);
  const en = await note();
  assert.match(en, /^WeAct Studio's MiniSTM32F4x1 V3\.1: its two rows of 20 pins, 0\.6 inch apart/);
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  try {
    await page.waitFor((ed, was) => document.querySelector(`${ed} .circ-selection .circ-info .circ-note`)?.textContent !== was, [ED, en], { what: 'Portuguese' });
    assert.match(await note(), /^A MiniSTM32F4x1 V3\.1 da WeAct Studio: as suas duas filas de 20 pinos/);
  } finally {
    await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  }
  assert.deepEqual(await warnings(page), []);
});

uiTest('#10122 New Project in Portuguese: a Black Pill\'s, its own examples alone offered, its line; its Try it: its LED dark, lit while its KEY is held; no warning', E, async (page) => {
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.menu('Ficheiro', 'Novo Projeto…').catch(() => page.menu('Ficheiro', 'New Project…'));
    await page.waitFor(() => !!document.querySelector('.dlg-overlay .kind-cards'), [], { what: 'Novo Projeto' });
    await page.fill('.dlg-overlay .board-type', 'stm32');
    await page.dialogButton('Seguinte >');
    await page.waitFor(() => document.querySelector('.dlg-overlay .wiz-main h3')?.textContent === 'Criar Novo Projeto', [], { what: 'Criar Novo Projeto' });
    await page.fill('.dlg-overlay .wiz-main input[type=text]', 'BlackPt');
    const index = await page.eval(() => [...document.querySelectorAll('.dlg-overlay .wiz-main select')].indexOf([...document.querySelectorAll('.dlg-overlay .form-grid > label')].find((l) => l.textContent === 'Placa de Desenvolvimento:').nextElementSibling));
    await page.fill('.dlg-overlay .wiz-main select', 'blackpill', { index });
    const examples = await page.eval(() => [...document.querySelectorAll('.dlg-overlay option')].filter((o) => /-(nucleo|nucleof446|bluepill|blackpill)$/.test(o.value) && !o.hidden).map((o) => o.value));
    assert.deepEqual(examples, ['blinky', 'traffic', 'stopwatch', 'clock', 'lock', 'uart'].map((n) => `${n}-blackpill`));
    await page.dialogButton('Seguinte >');
    await page.dialogButton('Concluir');
    await page.waitNoDialog();
    await page.waitFor(() => window.Silinx.project?.name === 'BlackPt', [], { what: 'BlackPt open' });
    await page.waitFor(() => /Projeto de dispositivo único 'BlackPt' criado para a Black Pill: o seu programa blackpill\/main\.c, que faz piscar o seu LED: o Construir da Implementação faz o seu firmware blackpill\/build\/blackpill\.hex\./.test(window.__console()), [], { what: 'its line' });
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  // (its program built here by clang, its .hex written, as the browser edition's Build does)
  const c = '#include "stm32.h"\nint main(void) {\n  RCC->AHB1ENR |= RCC_AHB1ENR_GPIOAEN | RCC_AHB1ENR_GPIOCEN;\n  GPIOA->PUPDR |= 1UL;\n  GPIOC->BSRR = 1UL << 13;\n  GPIOC->MODER |= 1UL << 26;\n'
    + '  for (;;) GPIOC->BSRR = (GPIOA->IDR & 1UL) ? 1UL << 13 : 1UL << 29;\n}\n';
  const n = { id: 'blackpill', kind: 'mcu', board: 'blackpill', firmware: 'blackpill/build/blackpill.hex' }, prog = nodeStm32(n, ['blackpill/main.c']);
  const r = await buildStm32Node(n, prog, async () => c, clangRun);
  assert.deepEqual([r.ok, r.warnings], [true, 0], r.lines.join('\n'));
  await writeWs(env, 'BlackPt', 'blackpill/main.c', c);
  await writeWs(env, 'BlackPt', prog.hex, r.hex);
  await page.openProject('BlackPt');
  await tryDeviceOnBench(page, 'blackpill');
  const art = await boardArtOf(page, 'blackpill');
  assert.equal(await page.eval((a) => document.querySelector(`${a} .circ-bd-led title`).textContent, art), 'LED (PC13, on at 0)');
  const led = (want, what) => page.waitFor((a, on) => document.querySelector(`${a} .circ-bd-led`).classList.contains('circ-bd-on') === on, [art, want], { what, timeout: 60000 });
  await led(false, 'the LED dark, the KEY released');
  const release = await clickOnBoard(page, art, 'KEY', { hold: true });
  await led(true, 'the LED lit, the KEY held');
  await release();
  await led(false, 'the LED dark again');
  assert.deepEqual(await warnings(page), []);
}, { timeout: 300000 });
