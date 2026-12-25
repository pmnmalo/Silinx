// Usability (#5206, phase 6): a tablet's screen in portrait (820 × 1180, touch: narrower than 1024 px, web/js/narrow.js),
// the sessions of phases 3 and 5 by a finger: the traffic example's state diagram opened by a double tap on its Design
// row (the Silinx interface's side panel folded and shown again by its Layout button), its states dragged by one finger (their transitions follow), the view panned by
// two fingers and zoomed by a pinch (the diagram as it was), a state tapped and renamed in Properties (behind the
// toolbar's ☰ Properties, over the canvas), Check tapped (its warnings exactly), the main toolbar's Undo tapped back to
// the start and Redo to the end; the stopwatch on Try it by taps (the Board Emulator's until #8051 phase 6: its ☰
// Terminals, its side panel's Engine ▸ Compiled, the board's buttons: started, stopped, cleared; the display read). After every step the diagram's Check and its HDL in
// VHDL and Verilog (lib/draw-kit.js), the console's lines exactly. In Portuguese too (SILINX_USABILITY_LANG=pt).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from '../ui/harness.js';
import { Session, RUN } from './lib/session.js';
import { drawKit } from './lib/draw-kit.js';
import { fsmActions } from './lib/fsm-actions.js';
import { touchActions, viewOfTransform } from './lib/touch-actions.js';
import { emuActions, displayText, earliestNumber } from './lib/emu-actions.js';
import { consoleCount } from './lib/project-actions.js';
import { sameLines } from './lib/hier-kit.js';
import { tr } from './lib/hdl-actions.js';
import { tryOwnOnBench, boardArtOf, clickOnBoard, onBench } from '../ui/try-device.js';
import { NOT_SIMULATED } from './lib/not-simulated.js';
import { runRowItem } from '../ui/row-menu.js';

const FILE = 'test/usability/tablet.test.js';
let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const frame = (page) => page.eval(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true)))));
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} is not ${b} ± ${tol}`);

/** A project made from `example` opened on the tablet in the run's language; the console's lines checked from the
 *  end of its opening on (`lines(want)`: those said since the last check, exactly). */
async function tabletProject(page, example, name) {
  await makeProject(env, { name, template: example });
  await page.openProject(name);
  if (RUN.lang !== 'en') await page.eval(async (l) => { (await import('/js/i18n.js')).setLanguage(l); }, RUN.lang);
  let n = await consoleCount(page);
  for (let k = 0, m = -1; k < 40 && n !== m; k++) { await sleep(250); m = n; n = await consoleCount(page); }
  const lines = async (want) => { await sameLines(page, n, want); n = await consoleCount(page); };
  return { T: touchActions(page), lines };
}

// the state diagram's kit, its Undo and Redo the main toolbar's buttons tapped, its Check its own button tapped
const KIT = drawKit('fsm', (page, b) => {
  const T = touchActions(page);
  return {
    ...fsmActions(page, b),
    undo: () => T.tap('#toolbar .tb-btn[data-cmd=undo]'),
    redo: () => T.tap('#toolbar .tb-btn[data-cmd=redo]'),
    async check() {
      const n0 = await page.eval(() => document.getElementById('console-log').textContent.length);
      await T.tap(`${b.ed} .fsm-check`);
      await page.waitFor((n) => document.getElementById('console-log').textContent.length > n, [n0], { what: 'checked' });
      await sleep(300);
      return page.eval((n) => document.getElementById('console-log').textContent.slice(n), n0);
    },
  };
});
const state = (d, name) => d.states.find((x) => x.name === name);

uiTest('usability: tablet: the traffic\'s state diagram by touch: opened from its Design row, states dragged by a finger, panned and pinched, a state renamed in Properties behind its ☰, Check, Undo and Redo tapped', E, async (page) => {
  const { T, lines } = await tabletProject(page, 'traffic', 'UsabTabletFsm');
  // the left side: the Silinx interface's panel docked beside the document, folded and shown by its Layout button
  await T.tap('#task-view [data-act=side]');
  await page.waitFor(() => document.documentElement.dataset.side === 'folded', [], { what: 'the side panel folded' });
  await T.tap('#task-view [data-act=side]');
  await page.waitFor(() => document.documentElement.dataset.side !== 'folded', [], { what: 'the side panel shown' });
  // the diagram opened by a double tap on its row
  await T.doubleTap('#hier .row .lbl', { text: 'u_fsm' });
  await page.waitFor(() => window.Silinx.active?.fsmEditor, [], { what: 'the state diagram' });
  await sleep(300);
  const s = new Session(page, env, { file: FILE, title: 'tablet: traffic: the state diagram', kit: KIT });
  s.docs.push(await s.settled());
  const { a } = s;
  const ed = '.doc:not([hidden]) .fsm-editor';
  // one finger on a state's middle, dragged: the state moved (to the grid), its transitions with it
  const drag = async (id, dx, dy) => {
    const st = s.doc.states.find((x) => x.id === id);
    const [p, q] = await a.view([[st.x, st.y], [st.x + dx, st.y + dy]]);
    await T.drag(p, q, { steps: 10 });
  };
  await s.step('finger drag', { state: 'WALK', dx: 60, dy: 40 }, () => drag('s4', 60, 40), { expect: (d) => assert.deepEqual([state(d, 'WALK').x, state(d, 'WALK').y], [840, 400]) });
  await s.step('finger drag', { state: 'NIGHT', dx: -40, dy: 120 }, () => drag('s7', -40, 120), { expect: (d) => assert.deepEqual([state(d, 'NIGHT').x, state(d, 'NIGHT').y], [40, 240]) });
  // two fingers and a pinch on the canvas: the view panned and zoomed, the diagram as it was
  const view = async () => viewOfTransform(await page.eval((e) => document.querySelector(`${e} .fsm-vp`).getAttribute('transform'), ed));
  const empty = await page.eval((e) => { const r = document.querySelector(`${e} .fsm-canvas`).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.bottom - 60 }; }, ed);
  let v0;
  await s.step('two fingers', { dx: 40, dy: -30 }, async () => { v0 = await view(); await T.pan(empty, 40, -30); await frame(page); }, {
    changes: false, expect: async () => { const v1 = await view(); near(v1.tx - v0.tx, 40, 1.5, 'panned (x)'); near(v1.ty - v0.ty, -30, 1.5, 'panned (y)'); },
  });
  await s.step('pinch', { spread: 1.5 }, async () => { v0 = await view(); await T.pinch(empty, 40, 60); await frame(page); }, {
    changes: false, expect: async () => near((await view()).s / v0.s, 1.5, 0.05, 'the zoom'),
  });
  // CARS tapped: selected; Properties behind the toolbar's ☰ shown over the canvas by a tap, the state's name typed
  // there (its field tapped, the tablet's keyboard)
  const props = () => page.eval((e) => document.querySelector(e).classList.contains('side-open'), ed);
  assert.equal(await props(), false, 'Properties hidden at first');
  const [propsL] = await tr(page, ['☰ Properties']);
  await s.step('rename in Properties', { state: 'CARS', to: 'GO' }, async () => {
    const [c] = await a.view([[state(s.doc, 'CARS').x, state(s.doc, 'CARS').y]]);
    await T.tap(c);
    await page.waitFor((e) => document.querySelector(`${e} [data-state="s1"].sel`), [ed], { what: 'CARS selected' });
    await T.tap(`${ed} button.narrow-only`, { text: propsL });
    await page.waitFor((e) => document.querySelector(e).classList.contains('side-open') && document.querySelector(`${e} .fsm-sname`)?.getClientRects().length, [ed], { what: 'Properties shown, the state\'s name' });
    await T.tap(`${ed} .fsm-sname`);
    await page.key('End');
    for (const _ of 'CARS') await page.key('Backspace');
    await page.type('GO');
    await page.key('Enter');
  }, { expect: (d) => assert.equal(state(d, 'GO')?.id, 's1') });
  // ☰ again: Properties hidden, the canvas whole
  await T.tap(`${ed} button.narrow-only`, { text: propsL });
  await page.waitFor((e) => !document.querySelector(e).classList.contains('side-open'), [ed], { what: 'Properties hidden' });
  // Check tapped: no warnings; its lines (where the machine stays in a state)
  await s.warnings([]);
  const stays = (st, when) => `INFO: State ${st}: no transition is true when ${when}; the machine stays in ${st}`;
  await lines(['Started : "Check State Diagram" of traffic.fsm.json.', stays('GO', 'req=0, done=0, night=0 (and 2 other combination(s))'),
    ...['CARS_YELLOW', 'ALL_RED', 'WALK', 'WALK_END', 'ALL_RED_2'].map((st) => stays(st, 'done=0')), stays('NIGHT', 'night=1'), 'Process "Check State Diagram" completed successfully']);
  await s.undoRedo();
  await lines([]);
  assert.equal(await page.eval(() => document.documentElement.scrollWidth > innerWidth), false, 'no sideways scroll');
}, { tablet: 'portrait', timeout: 180000 });

// the stopwatch's opening lines: its Check Syntax, Try it's, the event-driven engine by default on a tablet (#8135)
const parsed = ['debounce', 'to_decimal', 'sevenseg', 'stopwatch'].map((f) => `Parsing VHDL file "basys2/src/${f}.vhd" into library work`);
const SW_CHECK = ['Started : "Check Syntax".', ...parsed, 'Elaborating top module <stopwatch>: 56 signals, 23 processes.', 'Process "Check Syntax" completed successfully'];
const SW_READY = ['Try it: basys2: compiling…', NOT_SIMULATED.event('basys2'), 'Try it: basys2: basys2: Clock clk: 50 MHz on the board', 'Try it: basys2: basys2 ready, 1 board(s).'];
const SW_EVENT = [...SW_CHECK, 'Try it: stopwatch on its board', ...SW_READY,
  'Try it: basys2: basys2: the design is simulated from its HDL (behavioural RTL) at a reduced clock rate; registers without an initial value start at 0, as on the FPGA; each display digit keeps the last pattern it showed between its refreshes, as your eye does on the real board.',
  "Try it: basys2: basys2: the event-driven engine by default on this device (a phone or tablet): choose Engine ▸ Compiled to run the design at the board's real speed."];
// (the engine chosen in its side panel: the bench run again on it, its Check not again)
const SW_COMPILED = ['Try it: basys2: compiling…', NOT_SIMULATED.compiled('basys2'), 'Try it: basys2: basys2 ready, 1 board(s).',   // (its clock said once, its first run, #8496; what the engine does not simulate, #5499, the engine's)
  "Try it: basys2: basys2: the design is compiled (its netlist, by Yosys) and runs at up to the board's clock rate; registers without an initial value start at 0, as on the FPGA; the event-driven engine shows X values and the design's messages. Each display digit keeps the last pattern it showed between its refreshes, as your eye does on the real board."];
// (Pause's line, its time: "Try it: basys2: paused at 1.234 s.", in Portuguese "… em pausa a …")
const PAUSED = /: (paused at|em pausa a) [\d.]+ m?s\.$/;
const hundredths = (t) => Number(t.replace(/[^\d]/g, '') || 0);

uiTest('usability: tablet: the stopwatch on Try it by taps: Engine ▸ Compiled in its Try it panel, started, stopped (the time kept), cleared', E, async (page) => {
  const { T, lines } = await tabletProject(page, 'stopwatch', 'UsabTabletSw');
  // Try it, in Design (the Emulate task's tree tapped before #8051, which retired the task: the device's Try it, below), on
  // the bench's drawing (#8503: the System Emulator's view's before)
  const art = await boardArtOf(page, await tryOwnOnBench(page));
  await sleep(1500);
  await lines(SW_EVENT);
  const BAR = '.doc:not([hidden]) .circ-simbar';
  const [runL, pauseL] = await tr(page, ['▶ Run', '⏸ Pause']);
  // (paused: the run in flight over, its time still)
  const now = () => page.eval(() => window.Silinx.active.circuitEditor.sim()?.time ?? -1);
  const pause = async () => {
    await T.tap(`${BAR} .sysemu-run`, { text: pauseL });
    let c = -1;
    for (let k = 0; k < 100; k++) { await sleep(60); const n = await now(); if (n >= 0 && n === c) break; c = n; }
    await sleep(300);
  };
  const run = () => T.tap(`${BAR} .sysemu-run`, { text: runL });
  await pause();
  await lines([PAUSED]);
  // its FPGA's Engine ▸ Compiled, in its box in the Try it panel below the board (the old view's side panel behind its
  // ☰ Terminals): the bench run again on it
  await page.eval((b) => document.querySelector(`${b} .sysemu-engine`).scrollIntoView({ block: 'nearest' }), BAR);
  const from = await consoleCount(page), [ready] = await tr(page, [SW_COMPILED[2]]);
  await page.fill(`${BAR} .sysemu-engine`, 'compiled');
  // (its time reset at once, its netlist compiled by Yosys later: its ready line waited for, which a slow runner writes
  // seconds after, #9179)
  await page.waitFor((b, k, r) => document.querySelector(`${b} .sysemu-engine`)?.value === 'compiled' && window.Silinx.active.circuitEditor.sim()?.time === 0
    && [...document.querySelectorAll('#console-log .ln')].slice(k).some((l) => l.textContent === r), [BAR, from, ready], { what: 'the compiled engine', timeout: 120000 });
  await sleep(1500);
  await lines(SW_COMPILED);
  const a = emuActions(page, art);
  const shown = async () => displayText(await a.digits());
  const tapButton = (k) => clickOnBoard(page, art, `btn${k}`, { touch: true });   // (a finger, where the drawing shows it)
  // (each button tapped while the board runs, as on the real board; then paused to read it)
  const press = async (k, ms) => { await run(); await tapButton(k); await sleep(ms); await pause(); return shown(); };
  // (Power cycle by the engine's change leaves it paused: run a moment, the display lit)
  await run();
  await sleep(500);
  await pause();
  assert.equal(await shown(), ' 0.00', 'the start');
  // BTN0: the time runs
  const t1 = await press(0, 1500);
  assert.ok(hundredths(t1) > 0, `started: ${t1}`);
  const from1 = earliestNumber(await a.digits());   // (a digit caught as it changes shows two numbers at once, a 3 and a 4 as a 9, #10928)
  // BTN0 again: stopped; the time kept while the board runs on
  const t2 = await press(0, 300);
  assert.ok(hundredths(t2) > from1, `stopped at ${t2}, after ${t1} (${from1} hundredths or more)`);
  await run();
  await sleep(1000);
  await pause();
  assert.equal(await shown(), t2, 'the time kept while stopped');
  // BTN2: cleared
  assert.equal(await press(2, 800), ' 0.00', 'cleared');
  // BTN0 tapped while paused (#5331): kept down until the design ran with it, the time running once it runs again
  await tapButton(0);
  await sleep(300);
  assert.equal(await shown(), ' 0.00', 'nothing runs while paused');
  await run();
  await sleep(1500);
  await pause();
  const t3 = await shown();
  assert.ok(hundredths(t3) > 0, `started by the tap made while paused: ${t3}`);
  // (each Pause said in the console, at its time)
  await lines(Array(6).fill(PAUSED));
}, { tablet: 'portrait', timeout: 180000 });

// (#5299: on a tablet in portrait the Silinx interface's Emulate page showed nothing to start the emulator, its side
// panel folded; #8051: Try it in its place, the device's, its board in Design, which folds its side panel for the board)
uiTest('usability: tablet: Try it tapped: the board on the screen, in Design (#5299, #8051)', E, async (page) => {
  const { lines } = await tabletProject(page, 'stopwatch', 'UsabTabletEmuStart');
  assert.equal(await page.eval(() => document.querySelector('.task-btn[data-task="emu"]')), null, 'no Emulate task');
  // (the device's Try it, its Design row's menu: the Tasks interface hides the main toolbar's steps)
  await page.leftTab('design');
  const dev = await page.waitFor(() => document.querySelector('#hier .row[data-key="device"] .lbl')?.textContent, [], { what: 'the device\'s row' });
  await runRowItem(page, '#hier', dev, (await tr(page, ['Try it']))[0]);
  await onBench(page, { what: 'Try it\'s board' });   // (on the bench's drawing, #8503)
  await page.waitFor(() => document.documentElement.dataset.side === 'folded', [], { what: 'the side panel folded for the board' });
  assert.equal(await page.eval(() => document.documentElement.dataset.task), 'edit');
  await sleep(1500);
  await lines(SW_EVENT);
}, { tablet: 'portrait', timeout: 120000 });
