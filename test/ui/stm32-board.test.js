// UI: the STM32 boards (#6647, phase 5). New Project's Board Type STM32, its two boards (the Nucleo-F401RE, the Blue
// Pill), its summary (its starter's main.c, its .hex its Build's); Finish: its Board project opened, its main.c open, the
// console's line, in English and in Portuguese. Its Try it (its firmware built by clang here, as the browser edition
// builds it) draws the Nucleo (its morpho pins, LD2, B1 and its note) and runs its program: LD2 blinks; a program that
// copies B1 to LD2, B1 held lights it. The Circuit editor's parts, each pin on the drawing's. A board part's + SPI and + I²C,
// its SPI1 and I2C1 (#9039). Portuguese. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, writeWs, makeProject } from './harness.js';
import { tryDeviceOnBench, boardArtOf, clickOnBoard } from './try-device.js';
import { partsView } from './bench-view.js';
import { newCircuit } from '../../core/circuit.js';
import { PARTS } from '../../core/circuit-parts.js';
import { clangRun } from '../stm32-lib.mjs';
import { nodeStm32 } from '../../core/bench-plan.js';
import { buildStm32Node } from '../../core/stm32-device-build.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const ED = '.doc:not([hidden]) .circuit-editor';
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
  assert.deepEqual(await newStm32(page, 'NuB', 'nucleo-f401re'), ['nucleo-f401re', 'nucleo-f446re', 'bluepill', 'blackpill']);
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

uiTest('#6647 #8051 #8503 Try it: the Nucleo drawn on the bench, LD2 blinking; B1 held read by the program; Portuguese', E, async (page) => {
  const STARTER = (await import('../../core/processor-board.js')).stm32Starter('nucleo-f401re');
  await buildHex('NuB', 'nucleo', 'nucleo-f401re', STARTER);
  await page.openProject('NuB');
  // (its Try it, on the bench's drawing, #8372, #8503: the board's B1 its place, its pins the circuit's at their levels,
  // #8514; the old view's board note none there)
  await tryDeviceOnBench(page, 'nucleo');
  let art = await boardArtOf(page, 'nucleo');
  const pin = (a, n) => page.eval((x, m) => { const c = [...document.querySelector(x).closest('[data-id]').querySelectorAll('circle.circ-pin')].find((e) => e.querySelector('title')?.textContent.includes(`(${m})`)); return ['lv1', 'lv0'].find((k) => c.classList.contains(k)) ?? null; }, a, n);
  const until = async (a, n, lv, what) => { for (let k = 0; k < 400; k++) { if (await pin(a, n) === lv) return; await new Promise((r) => setTimeout(r, 300)); } throw new Error(`timed out waiting for ${what}`); };
  const drawn = await page.eval((a) => { const e = document.querySelector(a); return [e.closest('[data-id]').querySelectorAll('circle.circ-pin').length, [...e.querySelectorAll('[data-input=bd-btn]')].map(x => x.dataset.part)]; }, art);
  assert.deepEqual(drawn, [76, ['B1']]);   // (its Arduino and Morpho headers' 76 pins; B1 its button)
  // (PA5 high, then low: LD2 blinking)
  await until(art, 'PA5', 'lv1', 'LD2 on');
  await until(art, 'PA5', 'lv0', 'LD2 off');
  await page.click('.doc:not([hidden]) .circ-simbar .sysemu-run');
  // (a program that copies B1 to LD2: B1 held, LD2 lit)
  await buildHex('NuB', 'nucleo', 'nucleo-f401re', '#include "stm32.h"\nint main(void) {\n  RCC->AHB1ENR |= RCC_AHB1ENR_GPIOAEN | RCC_AHB1ENR_GPIOCEN;\n  GPIOA->MODER |= GPIO_MODER_MODER5_0;\n'
    + '  for (;;) { if (GPIOC->IDR & (1UL << 13)) GPIOA->BSRR = GPIO_BSRR_BR5; else GPIOA->BSRR = GPIO_BSRR_BS5; }\n}\n');
  await page.openProject('NuB');
  await tryDeviceOnBench(page, 'nucleo');
  art = await boardArtOf(page, 'nucleo');
  await until(art, 'PA5', 'lv0', 'LD2 off, B1 released');
  const release = await clickOnBoard(page, art, 'B1', { hold: true });
  await until(art, 'PA5', 'lv1', 'LD2 on, B1 held');
  await release();
  await until(art, 'PA5', 'lv0', 'LD2 off again');
  await page.click('.doc:not([hidden]) .circ-simbar .sysemu-run');
  await page.screenshot(`${env.shotDir}/stm32-nucleo-emulate.png`);
  // in Portuguese: its Try it panel
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.waitFor(() => /DEPURADOR|Sem entradas/.test(document.querySelector('.doc:not([hidden]) .circ-simbar .try-body')?.innerText || ''), [], { what: 'Portuguese' });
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

uiTest('#9039 a board part\'s Properties: the Nucleo\'s and the Blue Pill\'s + SPI and + I²C, their SPI1 and I2C1 and their pins; each adds it, no second SPI; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'StmSpi', top: '', files: { 'bench.circ.json': JSON.stringify({ ...newCircuit('s'), parts: [{ id: 'NU1', type: 'nucleo-f401re', label: 'nu', x: 2, y: 2 }, { id: 'BP1', type: 'bluepill', label: 'bp', x: 2, y: 40 }], wires: [] }, null, 2) } });
  await page.openProject('StmSpi');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await partsView(page);
  const select = async (id, node) => {
    await page.eval((i) => window.Silinx.active.circuitEditor.select({ id: i }), id);
    await page.waitFor((ed, n) => [...document.querySelectorAll(`${ed} .circ-selection .circ-lib-title`)].some((t) => t.textContent === `Node ${n}`), [ED, node], { what: `${node}'s properties` });
  };
  const side = () => page.eval((ed) => { const s = document.querySelector(`${ed} .circ-selection`); return { adds: [...s.querySelectorAll('.circ-add-iface')].map((b) => b.textContent.trim()), spi: s.querySelector('.circ-add-spi')?.title ?? null, i2c: s.querySelector('.circ-add-i2c')?.title ?? null }; }, ED);
  await select('BP1', 'bp');
  assert.deepEqual(await side(), { adds: ['+ GPIO', '+ SPI', '+ I²C'], spi: 'Add the board\'s SPI bus (SPI1), the master: SCK PA5, MOSI PA7, MISO PA6, SS PA4', i2c: 'Add the board\'s I²C bus (I2C1), the master: SCL PB6, SDA PB7' });
  await select('NU1', 'nu');
  assert.deepEqual(await side(), { adds: ['+ GPIO', '+ SPI', '+ I²C'], spi: 'Add the board\'s SPI bus (SPI1), the master: SCK PA5, MOSI PA7, MISO PA6, SS PB6', i2c: 'Add the board\'s I²C bus (I2C1), the master: SCL PB8, SDA PB9' });
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection .circ-add-spi`)?.title.startsWith('Acrescentar'), [ED], { what: 'Portuguese' });
    assert.deepEqual(await page.eval((ed) => ['spi', 'i2c'].map((k) => document.querySelector(`${ed} .circ-selection .circ-add-${k}`).title), ED),
      ['Acrescentar o barramento SPI da placa (SPI1), o mestre: SCK PA5, MOSI PA7, MISO PA6, SS PB6', 'Acrescentar o barramento I²C da placa (I2C1), o mestre: SCL PB8, SDA PB9']);
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  await select('NU1', 'nu');
  await page.eval((ed) => document.querySelector(`${ed} .circ-selection .circ-add-spi`).scrollIntoView({ block: 'center' }), ED);
  await page.click(`${ED} .circ-selection .circ-add-spi`);
  await page.waitFor(() => (window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === 'NU1').interfaces ?? []).some((f) => f.name === 'SPI1'), [], { what: 'SPI1 added' });
  await select('NU1', 'nu');
  assert.deepEqual(await page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-selection .circ-iface`)].map((x) => x.textContent), ED), ['UART USART2', 'SPI SPI1']);
  // (+ I²C: its I2C1)
  await page.click(`${ED} .circ-selection .circ-add-i2c`);
  await page.waitFor(() => (window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === 'NU1').interfaces ?? []).some((f) => f.name === 'I2C1'), [], { what: 'I2C1 added' });
  await select('NU1', 'nu');
  // (its one SPI bus: + SPI again refused, the console says why)
  await page.click(`${ED} .circ-selection .circ-add-spi`);
  await page.waitConsole(/^WARNING: bench\.circ\.json: nu: an interface named 'SPI1' is there already$/m);
  assert.deepEqual((await warnings(page)).length, 1);
});

uiTest('#9774 the Nucleo\'s PA2 and PA3 wired on CN10: one warning a pin in the console, in English and in Portuguese', E, async (page) => {
  const q = (n) => PARTS['nucleo-f401re'].pins.find((x) => x.name === n), names = ['PA2', 'PA3'];
  const doc = { ...newCircuit('s'), parts: [{ id: 'NU1', type: 'nucleo-f401re', x: 0, y: 0 }, { id: 'R1', type: 'resistor', x: 40, y: 0 }, { id: 'R2', type: 'resistor', x: 40, y: 4 }],
    wires: names.map((n, i) => ({ id: `w${i + 1}`, points: [[q(n).dx, q(n).dy], [40, 4 * i]], color: 'blue' })) };
  await makeProject(env, { name: 'NuPa', top: '', files: { 'bench.circ.json': JSON.stringify(doc) } });
  await page.openProject('NuPa');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor((ed) => !!document.querySelector(`${ed} [data-id=NU1] .circ-board-art`), [ED], { what: 'the board drawn' });
  // the lines one click on Check adds to the console, of its ST-LINK
  const check = async () => {
    const n = await page.eval(() => document.querySelectorAll('#console-log .ln').length);
    await page.click(`${ED} .circ-check`);
    await page.waitFor((k) => [...document.querySelectorAll('#console-log .ln')].slice(k).some((l) => /Check Circuit|Verificar/.test(l.textContent)), [n], { what: 'Check' });
    return page.eval((k) => [...document.querySelectorAll('#console-log .ln')].slice(k).map((l) => l.textContent).filter((t) => /ST-LINK/.test(t)), n);
  };
  const en = await check();
  assert.deepEqual([en.length, ...names.map((n) => en.filter((l) => l.includes(`${n} reaches only the ST-LINK's serial port on the board as shipped, not CN10`)).length)], [2, 1, 1], en.join('\n'));
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    const pt = await check();
    assert.deepEqual([pt.length, ...names.map((n) => pt.filter((l) => l.includes(`${n} só chega à porta série do ST-LINK na placa tal como vem de fábrica, não ao CN10`)).length)], [2, 1, 1], pt.join('\n'));
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
});
