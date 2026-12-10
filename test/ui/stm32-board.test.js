// UI: the STM32 boards (#6647, phase 5). New Project's Board Type STM32, its two boards (the Nucleo-F401RE, the Blue
// Pill), its summary (its starter's main.c, its .hex its Build's); Finish: its Board project opened, its main.c open, the
// console's line, in English and in Portuguese. Emulate Bench (its firmware built by clang here, as the browser edition
// builds it) draws the Nucleo (its morpho pins, LD2, B1 and its note) and runs its program: LD2 blinks; a program that
// copies B1 to LD2, B1 held lights it. The Circuit editor's parts, each pin on the drawing's. Portuguese. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, writeWs, makeProject } from './harness.js';
import { partsView } from './bench-view.js';
import { newCircuit } from '../../core/circuit.js';
import { clangRun } from '../stm32-lib.mjs';
import { nodeStm32 } from '../../core/system-plan.js';
import { buildStm32Node } from '../../core/stm32-node-build.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const EMU = '.doc:not([hidden]) .sys-emu', BOARD = `${EMU} [data-node=nucleo]`, ED = '.doc:not([hidden]) .circuit-editor';
const warnings = async page => (await page.consoleText()).split('\n').filter(l => /WARNING|ERROR/.test(l));
// a board part's pins with no pin of its drawing under them (as test/ui/microbit.test.js's)
const unmatched = (page, id) => page.eval((ed, pid) => {
  const g = document.querySelector(`${ed} [data-id=${pid}]`);
  const mid = (e) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width, r.height]; };
  const pitch = g.querySelector('.circ-pin').getBoundingClientRect().width / 6 * 20;
  const pads = [...g.querySelectorAll('.circ-board-art circle, .circ-board-art rect')].map(mid).filter(([, , w, h]) => w < pitch * 0.8 && h < pitch * 0.8);
  return [...g.querySelectorAll('.circ-pin')].map((p, i) => [i + 1, mid(p)]).filter(([, [x, y]]) => !pads.some(([a, b]) => Math.abs(a - x) < 1 && Math.abs(b - y) < 1)).map(([n]) => n);
}, ED, id);

/** The project's node's main.c `c` built by clang, its .hex written, as the browser edition's Build does. */
async function buildHex(project, id, board, c) {
  const n = { id, kind: 'mcu', board, firmware: `${id}/build/${id}.hex` }, prog = nodeStm32(n, [`${id}/main.c`]);
  const r = await buildStm32Node(n, prog, async () => c, clangRun);
  assert.equal(r.ok, true, r.error);
  await writeWs(env, project, `${id}/main.c`, c);
  await writeWs(env, project, prog.hex, r.hex);
}

// New Project's settings page: the board select's options offered, then `board` chosen
async function newStm32(page, name, board, { next = 'Next >', label = 'Evaluation Development Board:' } = {}) {
  await page.fill('.dlg-overlay .board-type', 'stm32');
  await page.dialogButton(next);
  await page.fill('.dlg-overlay .wiz-main input[type=text]', name);
  const sel = () => page.eval((l) => { const s = [...document.querySelectorAll('.dlg-overlay .form-grid > label')].find((x) => x.textContent === l)?.nextElementSibling; return s ? [...document.querySelectorAll('.dlg-overlay .wiz-main select')].indexOf(s) : -1; }, label);
  const index = await sel();
  const offered = await page.eval((i) => [...document.querySelectorAll('.dlg-overlay .wiz-main select')[i].options].filter((o) => !o.hidden).map((o) => o.value), index);
  await page.fill('.dlg-overlay .wiz-main select', board, { index });
  return offered;
}

uiTest('#6647 New Project: the STM32 Board Type, its two boards, its summary; the Nucleo\'s Board project opened, its main.c, its line', E, async (page) => {
  await page.menu('File', 'New Project…');
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .kind-cards'), [], { what: 'New Project' });
  assert.deepEqual(await newStm32(page, 'NuB', 'nucleo-f401re'), ['nucleo-f401re', 'bluepill']);
  await page.dialogButton('Next >');
  await page.waitFor(() => !!document.querySelector('.dlg-overlay pre'), [], { what: 'the summary' });
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay pre').textContent), 'Project Navigator will create a new project with the following specifications.\n\n'
    + 'Project:\n  Project Name: NuB\n  Start with:   Single device\n\nBoard:\n  Board:        Nucleo-F401RE\n  Processor:    STM32F401RE\n\nFirmware:\n  Starter:      nucleo/main.c (its Build makes nucleo/build/nucleo.hex)');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project?.name === 'NuB' && [...document.querySelectorAll('#hier .row .lbl')].some((e) => e.textContent === 'main.c'), [], { what: 'NuB open, its main.c' });
  assert.deepEqual(await page.eval(() => [window.Silinx.project.board, (window.Silinx.project.onBench ?? []).map((d) => d.kind).join()]), ['nucleo-f401re', 'mcu']);   // (format 6, #7925: a processor board's single device read from its bench, its profile System's)
  await page.waitFor(() => [...document.querySelectorAll('.tab, .doc-tab')].some(t => /main\.c/.test(t.textContent)), [], { what: 'its main.c open' });
  assert.ok((await page.consoleText()).includes('Single device project \'NuB\' made for the Nucleo-F401RE: its program nucleo/main.c, which blinks its LED: Implement\'s Build makes its firmware nucleo/build/nucleo.hex.'));
  assert.deepEqual(await warnings(page), []);
});

uiTest('#6647 New Project in Portuguese: a Blue Pill\'s Board project, its line', E, async (page) => {
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.menu('Ficheiro', 'Novo Projeto…').catch(() => page.menu('Ficheiro', 'New Project…'));
    await page.waitFor(() => !!document.querySelector('.dlg-overlay .kind-cards'), [], { what: 'Novo Projeto' });
    await newStm32(page, 'BpPt', 'bluepill', { next: 'Seguinte >', label: 'Placa de Desenvolvimento:' });
    await page.dialogButton('Seguinte >');
    await page.dialogButton('Concluir');
    await page.waitNoDialog();
    await page.waitFor(() => window.Silinx.project?.name === 'BpPt', [], { what: 'BpPt open' });
    await page.waitFor(() => /Projeto de dispositivo único 'BpPt' criado para a Blue Pill: o seu programa bluepill\/main\.c, que faz piscar o seu LED: o Construir da Implementação faz o seu firmware bluepill\/build\/bluepill\.hex\./.test(window.__console()), [], { what: 'its line' });
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(await warnings(page), []);
});

uiTest('#6647 Emulate Bench: the Nucleo drawn, LD2 blinking; B1 held read by the program; Portuguese', E, async (page) => {
  const STARTER = (await import('../../core/processor-board.js')).stm32Starter('nucleo-f401re');
  await buildHex('NuB', 'nucleo', 'nucleo-f401re', STARTER);
  await page.openProject('NuB');
  await page.eval(async () => (await import('/js/system-emulate-ui.js')).emulateSystem());
  await page.waitFor((b) => !!document.querySelector(`${b} .emu-pcb`), [BOARD], { what: 'the board', timeout: 120000 });
  const drawn = await page.eval((b) => { const e = document.querySelector(b); return [e.querySelectorAll('.sys-pin').length, [...e.querySelectorAll('.sys-mb-btn')].map(x => x.dataset.button), e.querySelector('.emu-board-note').textContent]; }, BOARD);
  assert.deepEqual(drawn, [44, ['B1'], 'Nucleo-F401RE — nucleo · STM32F401RE, its program on silinx-cortexm']);
  if (await page.eval((e) => document.querySelector(`${e} .sysemu-run`)?.textContent !== '⏸ Pause', EMU)) await page.click(`${EMU} .sysemu-run`);
  // (PA5 high, then low: LD2 blinking)
  await page.waitFor((b) => document.querySelector(`${b} .sys-pin[data-pin=PA5]`).classList.contains('high'), [BOARD], { what: 'LD2 on', timeout: 120000 });
  await page.waitFor((b) => document.querySelector(`${b} .sys-pin[data-pin=PA5]`).classList.contains('low'), [BOARD], { what: 'LD2 off', timeout: 120000 });
  await page.click(`${EMU} .sysemu-run`);
  // (a program that copies B1 to LD2: B1 held, LD2 lit)
  await buildHex('NuB', 'nucleo', 'nucleo-f401re', '#include "stm32.h"\nint main(void) {\n  RCC->AHB1ENR |= RCC_AHB1ENR_GPIOAEN | RCC_AHB1ENR_GPIOCEN;\n  GPIOA->MODER |= GPIO_MODER_MODER5_0;\n'
    + '  for (;;) { if (GPIOC->IDR & (1UL << 13)) GPIOA->BSRR = GPIO_BSRR_BR5; else GPIOA->BSRR = GPIO_BSRR_BS5; }\n}\n');
  await page.openProject('NuB');
  await page.eval(async () => (await import('/js/system-emulate-ui.js')).emulateSystem());
  await page.waitFor((b) => !!document.querySelector(`${b} .sys-mb-btn[data-button=B1]`), [BOARD], { what: 'the board again', timeout: 120000 });
  if (await page.eval((e) => document.querySelector(`${e} .sysemu-run`)?.textContent !== '⏸ Pause', EMU)) await page.click(`${EMU} .sysemu-run`);
  await page.waitFor((b) => document.querySelector(`${b} .sys-pin[data-pin=PA5]`).classList.contains('low'), [BOARD], { what: 'LD2 off, B1 released', timeout: 120000 });
  const box = await page.eval((b) => { const r = document.querySelector(`${b} .sys-mb-btn[data-button=B1]`).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, BOARD);
  await page.mouse('mouseMoved', box.x, box.y);
  await page.mouse('mousePressed', box.x, box.y);
  await page.waitFor((b) => document.querySelector(`${b} .sys-pin[data-pin=PA5]`).classList.contains('high'), [BOARD], { what: 'LD2 on, B1 held', timeout: 60000 });
  await page.mouse('mouseReleased', box.x, box.y);
  await page.waitFor((b) => document.querySelector(`${b} .sys-pin[data-pin=PA5]`).classList.contains('low'), [BOARD], { what: 'LD2 off again', timeout: 60000 });
  await page.click(`${EMU} .sysemu-run`);
  await page.screenshot(`${env.shotDir}/stm32-nucleo-emulate.png`);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.waitFor((b) => document.querySelector(`${b} .sys-mb-btn[data-button=B1]`)?.title === 'B1 USER (PC13, 0 enquanto premido)', [BOARD], { what: 'Portuguese' });
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  const lines = await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent.trim()));
  assert.deepEqual(lines.filter((l) => /^(ERROR|WARNING): Emulate/.test(l)), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 300000 });

uiTest('#6647 Circuit editor: the Blue Pill and the Nucleo-F401RE, each pin on the drawing\'s', E, async (page) => {
  await makeProject(env, { name: 'StmCirc', top: '', files: { 'bench.circ.json': JSON.stringify({ ...newCircuit('s'), parts: [{ id: 'BP1', type: 'bluepill', x: 2, y: 2 }, { id: 'NU1', type: 'nucleo-f401re', x: 2, y: 30 }], wires: [] }, null, 2) } });
  await page.openProject('StmCirc');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await partsView(page);   // (several boards: a multi-device project's bench, format 6, #7925)
  await page.waitFor((ed) => !!document.querySelector(`${ed} [data-id=BP1] .circ-board-art`) && !!document.querySelector(`${ed} [data-id=NU1] .circ-board-art`), [ED], { what: 'the boards drawn' });
  await page.eval(() => window.Silinx.active.circuitEditor.fit());
  assert.deepEqual([await unmatched(page, 'BP1'), await unmatched(page, 'NU1')], [[], []]);
  await page.screenshot(`${env.shotDir}/stm32-circuit.png`);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
});
