// UI: the MSP430 LaunchPads (#6648, phase 4b). New Project's Board Type MSP430 LaunchPad, its two boards (the
// MSP-EXP430G2ET, the MSP-EXP430FR2433), its summary (its starter's main.c, its .hex its Build's); Finish: its Board
// project opened, its main.c open, the console's line, in English and in Portuguese. Its Try it (its firmware built by
// msp430-elf-gcc, as the browser edition and the local server build it) draws the G2ET (its header pins, its LEDs, S1 and
// its note) and runs its program: D1 blinks; a program that lights D1 while S1 is pressed, S1 held lights it. The Circuit
// editor's parts, each pin on the drawing's. Portuguese. Try it started while the project is read again: run once, S1
// held from its start kept down (#9537). No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { setupUi, uiTest, writeWs, makeProject } from './harness.js';
import { tryDeviceOnBench, boardArtOf, clickOnBoard } from './try-device.js';
import { partsView } from './bench-view.js';
import { newCircuit } from '../../core/circuit.js';
import { nodeMsp430 } from '../../core/bench-plan.js';
import { buildMsp430Node } from '../../core/msp430-device-build.js';
import { MSP430_GCC } from '../../core/msp430-gcc-pin.js';

process.env.SILINX_MSP430_GCC_DIR ??= path.join(os.tmpdir(), 'silinx-msp430-gcc-tests', MSP430_GCC.version);
let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const ED = '.doc:not([hidden]) .circuit-editor';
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

uiTest('#6648 #8051 #8503 Try it: the G2ET drawn on the bench, D1 blinking; S1 held read by the program; Portuguese', E, async (page) => {
  const STARTER = (await import('../../core/processor-board.js')).msp430Starter('msp-exp430g2et');
  await buildHex('LpG', 'g2et', 'msp-exp430g2et', STARTER);
  await page.openProject('LpG');
  // (its Try it, on the bench's drawing, #8372, #8503: the board's LEDs and S1 its places, its pins the circuit's at their
  // levels, #8514; the old view's board note none there)
  await tryDeviceOnBench(page, 'g2et');
  let art = await boardArtOf(page, 'g2et');
  const pin = (a, n) => page.eval((x, m) => { const c = [...document.querySelector(x).closest('[data-id]').querySelectorAll('circle.circ-pin')].find((e) => e.querySelector('title')?.textContent.includes(`(${m})`)); return ['lv1', 'lv0'].find((k) => c.classList.contains(k)) ?? null; }, a, n);
  const until = async (a, n, lv, what) => { for (let k = 0; k < 400; k++) { if (await pin(a, n) === lv) return; await new Promise((r) => setTimeout(r, 300)); } throw new Error(`timed out waiting for ${what}`); };
  const drawn = await page.eval((a) => { const e = document.querySelector(a); return [e.closest('[data-id]').querySelectorAll('circle.circ-pin').length, [...e.querySelectorAll('[data-input=bd-btn]')].map(x => x.dataset.part), [...e.querySelectorAll('.circ-bd-led')].map(x => `${x.dataset.part}${x.dataset.k ? ` ${x.dataset.k}` : ''}`)]; }, art);
  assert.deepEqual(drawn, [22, ['S1'], ['D1', 'D3 red', 'D3 green', 'D3 blue', 'D2']]);   // (its 22 header pins; D3 its three colours)
  // (P1.0 high, then low: D1 blinking)
  await until(art, 'P1_0', 'lv1', 'D1 on');
  await until(art, 'P1_0', 'lv0', 'D1 off');
  await page.click('.doc:not([hidden]) .circ-simbar .sysemu-run');
  // (a program that lights D1 while S1 is pressed)
  await buildHex('LpG', 'g2et', 'msp-exp430g2et', '#include <msp430.h>\nint main(void) {\n    WDTCTL = WDTPW | WDTHOLD;\n    P1DIR |= BIT0;\n    for (;;) P1OUT = (P1IN & BIT3) ? 0 : BIT0;\n}\n');
  await page.openProject('LpG');
  await tryDeviceOnBench(page, 'g2et');
  art = await boardArtOf(page, 'g2et');
  await until(art, 'P1_0', 'lv0', 'D1 off, S1 released');
  // (the program running before S1 is held: D1 is off from reset on, so the line above says nothing of it, and a press
  // before the bench's first steps was lost under load, #9175's run)
  await page.waitFor(() => Number(document.querySelector('.doc:not([hidden]) .circ-time')?.textContent.match(/\d+/)?.[0] ?? 0) > 0, [], { what: 'the bench running', timeout: 120000 });
  const release = await clickOnBoard(page, art, 'S1', { hold: true });
  await until(art, 'P1_0', 'lv1', 'D1 on, S1 held');
  await release();
  await until(art, 'P1_0', 'lv0', 'D1 off again');
  await page.click('.doc:not([hidden]) .circ-simbar .sysemu-run');
  await page.screenshot(`${env.shotDir}/msp430-g2et-emulate.png`);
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

// #9537: a reload of the project under way as Try it takes the design it runs, held there between its sources and its
// drawings (web/js/project.js reloadProjectNow: the bench's HDL not made yet): asked once Try it's checks are done, as its
// bench is read to be opened. The design it runs is the one read, not a change seen a moment later
uiTest('#9537 Try it started while the project is read again: not run again for it, S1 held from its start kept down', E, async (page) => {
  await page.openProject('LpG');   // (the test before's: D1 lit while S1 is pressed)
  await page.eval(async () => {
    const { api } = await import('/js/api.js'), P = await import('/js/project.js'), read = api.readFile, wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const said = (t) => [...document.querySelectorAll('#console-log .ln')].some((l) => l.textContent === t);
    window.__half = null;   // ('asked', then 'half': the reload's sources read, its first drawing's read held till the run
    // compiles, or 2 s: a run that waits for the reload)
    api.readFile = async (...a) => {
      if (window.__half === 'asked' && /reloadProjectNow/.test(new Error().stack)) {
        window.__half = 'half';
        for (let k = 0; k < 100 && !said('Try it: bench: compiling…'); k++) await wait(20);
      }
      else if (!window.__half && a[1] === 'bench.circ.json' && said('Try it: g2et on its board')) { window.__half = 'asked'; P.reloadProject(); while (window.__half !== 'half') await wait(5); }
      return read(...a);
    };
  });
  await tryDeviceOnBench(page, 'g2et');
  assert.equal(await page.eval(() => window.__half), 'half', 'a reload under way as it started');
  const art = await boardArtOf(page, 'g2et'), release = await clickOnBoard(page, art, 'S1', { hold: true });
  // (held past the reload's end and a run again's 800 ms after it: S1 as set, no run again said)
  await page.eval(async () => { await (await import('/js/project.js')).currentProject(); });
  await new Promise((r) => setTimeout(r, 2000));
  assert.equal((await page.consoleText()).includes('the design changed: run again'), false, 'nothing changed: not run again');
  assert.deepEqual(await page.eval(() => Object.values(window.Silinx.active.circuitEditor.sim().boards()).map((b) => b.ins)), [{ S10: true }]);
  await release();
  assert.deepEqual(await warnings(page), []);
}, { timeout: 180000 });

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
