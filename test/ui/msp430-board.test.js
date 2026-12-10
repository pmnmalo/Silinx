// UI: the MSP430 LaunchPads (#6648, phase 4b). New Project's Board Type MSP430 LaunchPad, its two boards (the
// MSP-EXP430G2ET, the MSP-EXP430FR2433), its summary (its starter's main.c, its .hex its Build's); Finish: its Board
// project opened, its main.c open, the console's line, in English and in Portuguese. Emulate Bench (its firmware built by
// msp430-elf-gcc, as the browser edition and the local server build it) draws the G2ET (its header pins, its LEDs, S1 and
// its note) and runs its program: D1 blinks; a program that lights D1 while S1 is pressed, S1 held lights it. The Circuit
// editor's parts, each pin on the drawing's. Portuguese. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { setupUi, uiTest, writeWs, makeProject } from './harness.js';
import { partsView } from './bench-view.js';
import { newCircuit } from '../../core/circuit.js';
import { nodeMsp430 } from '../../core/system-plan.js';
import { buildMsp430Node } from '../../core/msp430-node-build.js';
import { MSP430_GCC } from '../../core/msp430-gcc-pin.js';

process.env.SILINX_MSP430_GCC_DIR ??= path.join(os.tmpdir(), 'silinx-msp430-gcc-tests', MSP430_GCC.version);
let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const EMU = '.doc:not([hidden]) .sys-emu', BOARD = `${EMU} [data-node=g2et]`, ED = '.doc:not([hidden]) .circuit-editor';
const warnings = async page => (await page.consoleText()).split('\n').filter(l => /WARNING|ERROR/.test(l));
// a board part's pins with no pin of its drawing under them (as test/ui/stm32-board.test.js's)
const unmatched = (page, id) => page.eval((ed, pid) => {
  const g = document.querySelector(`${ed} [data-id=${pid}]`);
  const mid = (e) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width, r.height]; };
  const pitch = g.querySelector('.circ-pin').getBoundingClientRect().width / 6 * 20;
  const pads = [...g.querySelectorAll('.circ-board-art circle, .circ-board-art rect')].map(mid).filter(([, , w, h]) => w < pitch * 0.8 && h < pitch * 0.8);
  return [...g.querySelectorAll('.circ-pin')].map((p, i) => [i + 1, mid(p)]).filter(([, [x, y]]) => !pads.some(([a, b]) => Math.abs(a - x) < 1 && Math.abs(b - y) < 1)).map(([n]) => n);
}, ED, id);

/** The project's node's main.c `c` built by msp430-elf-gcc, its .hex written, as the Build does. */
async function buildHex(project, id, board, c) {
  const { serverMsp430Gcc } = await import('../../server/msp430-gcc.js');
  const n = { id, kind: 'mcu', board, firmware: `${id}/build/${id}.hex` }, prog = nodeMsp430(n, [`${id}/main.c`]);
  const r = await buildMsp430Node(await serverMsp430Gcc(), n, prog, async () => c);
  assert.equal(r.ok, true, r.error);
  await writeWs(env, project, `${id}/main.c`, c);
  await writeWs(env, project, prog.hex, r.hex);
}

// New Project's settings page: the board select's options offered, then `board` chosen
async function newLaunchpad(page, name, board, { next = 'Next >', label = 'Evaluation Development Board:' } = {}) {
  await page.fill('.dlg-overlay .board-type', 'msp430');
  await page.dialogButton(next);
  await page.fill('.dlg-overlay .wiz-main input[type=text]', name);
  const index = await page.eval((l) => { const s = [...document.querySelectorAll('.dlg-overlay .form-grid > label')].find((x) => x.textContent === l)?.nextElementSibling; return s ? [...document.querySelectorAll('.dlg-overlay .wiz-main select')].indexOf(s) : 0; }, label);
  const offered = await page.eval((i) => [...document.querySelectorAll('.dlg-overlay .wiz-main select')[i].options].filter((o) => !o.hidden).map((o) => o.value), index);
  await page.fill('.dlg-overlay .wiz-main select', board, { index });
  return offered;
}

uiTest('#6648 New Project: the MSP430 LaunchPad Board Type, its two boards, its summary; the G2ET\'s Board project opened, its main.c, its line', E, async (page) => {
  await page.menu('File', 'New Project…');
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .kind-cards'), [], { what: 'New Project' });
  assert.deepEqual(await newLaunchpad(page, 'LpG', 'msp-exp430g2et'), ['msp-exp430g2et', 'msp-exp430fr2433']);
  await page.dialogButton('Next >');
  await page.waitFor(() => !!document.querySelector('.dlg-overlay pre'), [], { what: 'the summary' });
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay pre').textContent), 'Project Navigator will create a new project with the following specifications.\n\n'
    + 'Project:\n  Project Name: LpG\n  Start with:   Single device\n\nBoard:\n  Board:        MSP-EXP430G2ET\n  Processor:    MSP430G2553\n\nFirmware:\n  Starter:      g2et/main.c (its Build makes g2et/build/g2et.hex)');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project?.name === 'LpG' && [...document.querySelectorAll('#hier .row .lbl')].some((e) => e.textContent === 'main.c'), [], { what: 'LpG open, its main.c' });
  assert.deepEqual(await page.eval(() => [window.Silinx.project.board, (window.Silinx.project.onBench ?? []).map((d) => d.kind).join()]), ['msp-exp430g2et', 'mcu']);   // (format 6, #7925: a processor board's single device read from its bench, its profile System's)
  await page.waitFor(() => [...document.querySelectorAll('.tab, .doc-tab')].some(t => /main\.c/.test(t.textContent)), [], { what: 'its main.c open' });
  assert.ok((await page.consoleText()).includes('Single device project \'LpG\' made for the MSP-EXP430G2ET: its program g2et/main.c, which blinks its LED: Implement\'s Build makes its firmware g2et/build/g2et.hex.'));
  assert.deepEqual(await warnings(page), []);
});

uiTest('#6648 New Project in Portuguese: an MSP-EXP430FR2433\'s Board project, its line', E, async (page) => {
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.menu('Ficheiro', 'Novo Projeto…').catch(() => page.menu('Ficheiro', 'New Project…'));
    await page.waitFor(() => !!document.querySelector('.dlg-overlay .kind-cards'), [], { what: 'Novo Projeto' });
    await newLaunchpad(page, 'LpPt', 'msp-exp430fr2433', { next: 'Seguinte >', label: 'Placa de Desenvolvimento:' });
    await page.dialogButton('Seguinte >');
    await page.dialogButton('Concluir');
    await page.waitNoDialog();
    await page.waitFor(() => window.Silinx.project?.name === 'LpPt', [], { what: 'LpPt open' });
    await page.waitFor(() => /Projeto de dispositivo único 'LpPt' criado para a MSP-EXP430FR2433: o seu programa fr2433\/main\.c, que faz piscar o seu LED: o Construir da Implementação faz o seu firmware fr2433\/build\/fr2433\.hex\./.test(window.__console()), [], { what: 'its line in Portuguese' });
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(await warnings(page), []);
});

uiTest('#6648 Emulate Bench: the G2ET drawn, D1 blinking; S1 held read by the program; Portuguese', E, async (page) => {
  const STARTER = (await import('../../core/processor-board.js')).msp430Starter('msp-exp430g2et');
  await buildHex('LpG', 'g2et', 'msp-exp430g2et', STARTER);
  await page.openProject('LpG');
  await page.eval(async () => (await import('/js/system-emulate-ui.js')).emulateSystem());
  await page.waitFor((b) => !!document.querySelector(`${b} .emu-pcb`), [BOARD], { what: 'the board', timeout: 120000 });
  const drawn = await page.eval((b) => { const e = document.querySelector(b); return [e.querySelectorAll('.sys-pin').length, [...e.querySelectorAll('.sys-mb-btn')].map(x => x.dataset.button), [...e.querySelectorAll('[data-led]')].map(x => x.dataset.led), e.querySelector('.emu-board-note').textContent]; }, BOARD);
  assert.deepEqual(drawn, [16, ['S1'], ['D1', 'D2', 'D3 red', 'D3 green', 'D3 blue'], 'MSP-EXP430G2ET — g2et · MSP430G2553, its program on silinx-msp430']);
  if (await page.eval((e) => document.querySelector(`${e} .sysemu-run`)?.textContent !== '⏸ Pause', EMU)) await page.click(`${EMU} .sysemu-run`);
  // (P1.0 high, then low: D1 blinking)
  await page.waitFor((b) => document.querySelector(`${b} .sys-pin[data-pin=P1_0]`).classList.contains('high'), [BOARD], { what: 'D1 on', timeout: 120000 });
  await page.waitFor((b) => document.querySelector(`${b} .sys-pin[data-pin=P1_0]`).classList.contains('low'), [BOARD], { what: 'D1 off', timeout: 120000 });
  await page.click(`${EMU} .sysemu-run`);
  // (a program that lights D1 while S1 is pressed)
  await buildHex('LpG', 'g2et', 'msp-exp430g2et', '#include <msp430.h>\nint main(void) {\n    WDTCTL = WDTPW | WDTHOLD;\n    P1DIR |= BIT0;\n    for (;;) P1OUT = (P1IN & BIT3) ? 0 : BIT0;\n}\n');
  await page.openProject('LpG');
  await page.eval(async () => (await import('/js/system-emulate-ui.js')).emulateSystem());
  await page.waitFor((b) => !!document.querySelector(`${b} .sys-mb-btn[data-button=S1]`), [BOARD], { what: 'the board again', timeout: 120000 });
  if (await page.eval((e) => document.querySelector(`${e} .sysemu-run`)?.textContent !== '⏸ Pause', EMU)) await page.click(`${EMU} .sysemu-run`);
  await page.waitFor((b) => document.querySelector(`${b} .sys-pin[data-pin=P1_0]`).classList.contains('low'), [BOARD], { what: 'D1 off, S1 released', timeout: 120000 });
  const box = await page.eval((b) => { const r = document.querySelector(`${b} .sys-mb-btn[data-button=S1]`).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, BOARD);
  await page.mouse('mouseMoved', box.x, box.y);
  await page.mouse('mousePressed', box.x, box.y);
  await page.waitFor((b) => document.querySelector(`${b} .sys-pin[data-pin=P1_0]`).classList.contains('high'), [BOARD], { what: 'D1 on, S1 held', timeout: 60000 });
  await page.mouse('mouseReleased', box.x, box.y);
  await page.waitFor((b) => document.querySelector(`${b} .sys-pin[data-pin=P1_0]`).classList.contains('low'), [BOARD], { what: 'D1 off again', timeout: 60000 });
  await page.click(`${EMU} .sysemu-run`);
  await page.screenshot(`${env.shotDir}/msp430-g2et-emulate.png`);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.waitFor((b) => document.querySelector(`${b} .sys-mb-btn[data-button=S1]`)?.title === 'S1 (P1.3, 0 enquanto premido)', [BOARD], { what: 'Portuguese' });
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  const lines = await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent.trim()));
  assert.deepEqual(lines.filter((l) => /^(ERROR|WARNING): Emulate/.test(l)), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 300000 });

uiTest('#6648 Circuit editor: the MSP-EXP430G2ET and the MSP-EXP430FR2433, each pin on the drawing\'s', E, async (page) => {
  await makeProject(env, { name: 'LpCirc', top: '', files: { 'bench.circ.json': JSON.stringify({ ...newCircuit('s'), parts: [{ id: 'LP1', type: 'msp-exp430g2et', x: 4, y: 20 }, { id: 'LF1', type: 'msp-exp430fr2433', x: 40, y: 20 }], wires: [] }) } });
  await page.openProject('LpCirc');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await partsView(page);   // (several boards: a multi-device project's bench, format 6, #7925)
  await page.waitFor((ed) => !!document.querySelector(`${ed} [data-id=LP1] .circ-board-art`) && !!document.querySelector(`${ed} [data-id=LF1] .circ-board-art`), [ED], { what: 'the boards drawn' });
  await page.eval(() => window.Silinx.active.circuitEditor.fit());
  assert.deepEqual([await unmatched(page, 'LP1'), await unmatched(page, 'LF1')], [[], []]);
  await page.screenshot(`${env.shotDir}/msp430-circuit.png`);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
});
