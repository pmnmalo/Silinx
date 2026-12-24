// UI (#10122): the Nucleo-F446RE (its STM32F446RE), the Nucleo-F401RE's board with another chip. In the Circuit editor, drawn
// with its chip's and its own name, each pin of its part on one of its headers', its Check, its Part info in English and in
// Portuguese; its single device project made in Portuguese: its own examples alone offered, its console's line; a program
// that copies B1 to LD2 run in its Try it: dark, lit while B1 is held. No warnings.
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
const CIRC = { ...newCircuit('board'), parts: [{ id: 'E1', type: 'nucleo-f446re', x: 0, y: 0 }], wires: [] };
const warnings = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR)/.test(l)));
const texts = (page) => page.eval((ed) => [...document.querySelectorAll(`${ed} [data-id=E1] .circ-board-art text`)].map((t) => t.textContent), ED);
// each pin of the part with no pin of its drawing's headers under it (squares, a Nucleo's), their middles within a pixel
const unmatched = (page) => page.eval((ed) => {
  const mid = (e) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width]; };
  const pins = [...document.querySelectorAll(`${ed} [data-id=E1] .circ-pin`)].map(mid);
  const holes = [...document.querySelectorAll(`${ed} [data-id=E1] .circ-board-art :is(circle, rect)`)].map(mid).filter(([, , w]) => w < pins[0][2] * 2.4);
  return { pins: pins.length, off: pins.filter(([x, y]) => !holes.some(([a, b]) => Math.abs(a - x) < 1 && Math.abs(b - y) < 1)).length };
}, ED);

uiTest('#10122 Circuit editor: the Nucleo-F446RE drawn, its pins on its pads; Check; Part info in English and Portuguese', E, async (page) => {
  await makeProject(env, { name: 'NucF446', top: '', files: { 'bench.circ.json': JSON.stringify(CIRC, null, 2) } });
  await page.setViewport(1440, 900);
  await page.openProject('NucF446');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor((ed) => document.querySelectorAll(`${ed} .circ-canvas .circ-board-art text`).length > 0, [ED], { what: 'the board drawn' });
  await page.click(`${ED} [data-act=fit]`).catch(() => page.eval(() => window.Silinx.active.circuitEditor.fit()));
  await page.screenshot(`${env.shotDir}/nucleo-f446re.png`);
  assert.deepEqual((await texts(page)).filter((t) => /F4\d\d/.test(t)).sort(), ['F446RET6', 'NUCLEO-F446RE']);
  assert.deepEqual(await unmatched(page), { pins: 76, off: 0 });
  await page.click(`${ED} .circ-check`);
  // (a board alone on its bench joins nothing, and need not: no warning, #6834)
  await page.waitFor(() => /Process "Check Circuit" completed successfully$/m.test(window.__console()), [], { what: 'the Check' });
  assert.deepEqual(await warnings(page), []);
  const at = await page.eval((ed) => { const r = document.querySelector(`${ed} [data-id=E1] .circ-board-art`).getBoundingClientRect(); return { x: r.left + r.width * 0.6, y: r.top + r.height * 0.5 }; }, ED);
  await page.click(at);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection .circ-info .circ-note`), [ED], { what: 'E1 selected' });
  const note = () => page.eval((ed) => document.querySelector(`${ed} .circ-selection .circ-info .circ-note`).textContent, ED);
  const en = await note();
  assert.match(en, /^Its morpho connectors CN7 and CN10 .* the STM32F446RE's port pins at 3\.3 V/);
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  try {
    await page.waitFor((ed, was) => document.querySelector(`${ed} .circ-selection .circ-info .circ-note`)?.textContent !== was, [ED, en], { what: 'Portuguese' });
    assert.match(await note(), /^Os seus conectores morpho CN7 e CN10 .* os pinos dos portos do STM32F446RE a 3,3 V/);
  } finally {
    await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  }
  assert.deepEqual(await warnings(page), []);
});

uiTest('#10122 New Project in Portuguese: a Nucleo-F446RE\'s, its own examples alone offered, its line; its Try it: LD2 dark, lit while B1 is held; no warning', E, async (page) => {
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.menu('Ficheiro', 'Novo Projeto…').catch(() => page.menu('Ficheiro', 'New Project…'));
    await page.waitFor(() => !!document.querySelector('.dlg-overlay .kind-cards'), [], { what: 'Novo Projeto' });
    await page.fill('.dlg-overlay .board-type', 'stm32');
    await page.dialogButton('Seguinte >');
    await page.waitFor(() => document.querySelector('.dlg-overlay .wiz-main h3')?.textContent === 'Criar Novo Projeto', [], { what: 'Criar Novo Projeto' });
    await page.fill('.dlg-overlay .wiz-main input[type=text]', 'NucF446Pt');
    const index = await page.eval(() => [...document.querySelectorAll('.dlg-overlay .wiz-main select')].indexOf([...document.querySelectorAll('.dlg-overlay .form-grid > label')].find((l) => l.textContent === 'Placa de Desenvolvimento:').nextElementSibling));
    await page.fill('.dlg-overlay .wiz-main select', 'nucleo-f446re', { index });
    const examples = await page.eval(() => [...document.querySelectorAll('.dlg-overlay option')].filter((o) => /-(nucleo|nucleof446|bluepill|blackpill)$/.test(o.value) && !o.hidden).map((o) => o.value));
    assert.deepEqual(examples, ['blinky', 'traffic', 'stopwatch', 'clock', 'lock', 'uart'].map((n) => `${n}-nucleof446`));
    await page.dialogButton('Seguinte >');
    await page.dialogButton('Concluir');
    await page.waitNoDialog();
    await page.waitFor(() => window.Silinx.project?.name === 'NucF446Pt', [], { what: 'NucF446Pt open' });
    await page.waitFor(() => /Projeto de dispositivo único 'NucF446Pt' criado para a Nucleo-F446RE: o seu programa nucleof446\/main\.c, que faz piscar o seu LED: o Construir da Implementação faz o seu firmware nucleof446\/build\/nucleof446\.hex\./.test(window.__console()), [], { what: 'its line' });
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  // (its program built here by clang, its .hex written, as the browser edition's Build does)
  const c = '#include "stm32.h"\nint main(void) {\n  RCC->AHB1ENR |= RCC_AHB1ENR_GPIOAEN | RCC_AHB1ENR_GPIOCEN;\n  GPIOA->MODER |= 1UL << 10;\n'
    + '  for (;;) GPIOA->BSRR = (GPIOC->IDR & (1UL << 13)) ? 1UL << 21 : 1UL << 5;\n}\n';
  const n = { id: 'nucleof446', kind: 'mcu', board: 'nucleo-f446re', firmware: 'nucleof446/build/nucleof446.hex' }, prog = nodeStm32(n, ['nucleof446/main.c']);
  const r = await buildStm32Node(n, prog, async () => c, clangRun);
  assert.deepEqual([r.ok, r.warnings], [true, 0], r.lines.join('\n'));
  await writeWs(env, 'NucF446Pt', 'nucleof446/main.c', c);
  await writeWs(env, 'NucF446Pt', prog.hex, r.hex);
  await page.openProject('NucF446Pt');
  await tryDeviceOnBench(page, 'nucleof446');
  const art = await boardArtOf(page, 'nucleof446');
  assert.equal(await page.eval((a) => document.querySelector(`${a} .circ-bd-led title`).textContent, art), 'LD2 (PA5)');
  const led = (want, what) => page.waitFor((a, on) => document.querySelector(`${a} .circ-bd-led`).classList.contains('circ-bd-on') === on, [art, want], { what, timeout: 60000 });
  await led(false, 'the LED dark, B1 released');
  const release = await clickOnBoard(page, art, 'B1', { hold: true });
  await led(true, 'the LED lit, B1 held');
  await release();
  await led(false, 'the LED dark again');
  assert.deepEqual(await warnings(page), []);
}, { timeout: 300000 });
