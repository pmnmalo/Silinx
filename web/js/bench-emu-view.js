// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The bench's run (#5212, #7785): its boards, run together in real time by the co-simulation scheduler in its Web Worker
// (web/js/bench-remote.js, `emulate`: core/bench-emu.js), for the bench's Try it on its own drawing
// (web/js/circuit-try-bench.js, which draws what it shows from state(), `onFrame`). Its controls (#5613: Run / Pause, Step,
// Power cycle, its rate against real time; its ⋮ menu what it does while hidden) are the Try it bar's, its panels (each
// FPGA's box: its model, engine, timing divider, Watch, oscilloscope, XADC, VGA monitor and serial terminal; the terminals;
// the debugger's) the Try it panel's body (#8372 phases 2–4); the nodes' and the decoders' messages in the console
// (`onMessage`), never in the view (docs/UI-GUIDELINES.md). Pause stops its processor where it runs too (#6627, #6541's
// phase 4d: the first one with a source to debug), its debugger's panels shown (web/js/bench-debug-view.js: its registers,
// its call stack since Pause, its memory or its variables) and its steps offered (Step Into, Step Over, Step Out, Run to
// Cursor: run in real time until it stops again). The System Emulator's own view, its boards drawn apart from the bench,
// is gone (#8372 phase 6).
//
//   const v = mountSystemEmulator({ system, prepare(system) -> { run, inputs } | { error }, onMessage(text, level), models(),
//     cursor(file) (its editor's cursor's line, #6627), seen (the element whose sight holds it), onFrame(), onRestart(), name,
//     onState(st) (each state the run sends, in order: what is new since the last, an oscilloscope's samples, #8799) });
//   v.run(); v.pause(); v.step(); v.restart(); v.rate(f); v.press(node, res, idx, on); v.set(node, pin, value); v.hold(node, pin, on); v.power(node, on) (an FPGA board's power switch, as its click, #8504); v.powered(node) (whether it is on, as its last click set it; null: no such board, #8503); v.state(); v.boards(); v.load(); v.held(); v.destroy();
// While it is not seen (another browser tab, another document tab) it is held (#5276: web/js/when-hidden.js, its When
// hidden setting), and on in real time when seen again, the time held not caught up.
import { h } from './ui.js';
import { fpgaPanelViews } from './bench-emu-fpga.js';
import { engineNotes, fpgaSideBoxes, rateSelect, setEnginePref, tryEngine } from './bench-emu-side.js';
import { lookInto } from './bench-emu-look.js';
import { injectStyle } from './emulator-style.js';
import { microbitPanelViews } from './microbit-sensors.js';

import { emulationBoards, pinOf } from '/core/bench-emu.js';
import { pressHolds, pressEnd, PRESS_MS, HOLD_MAX_MS } from '/core/emulate-press.js';
import { runTimeText, esp32EngineText, readyText } from '/core/bench-run.js';
import { unsaid } from '/core/bench-said.js';
import { nextFrame, watchSeen, hiddenPref, setHiddenPref } from './when-hidden.js';
import { menuChoice, toolbarMenu } from './toolbar-menu.js';
import { terminalViews, termTexts } from './bench-emu-terms.js';
import { mountEmuDebugger } from './bench-emu-debug.js';
import { api } from './api.js';
import { loadText, slowWarning, slowWatch } from '/core/emulation-load.js';
import { runLength, MAX_STEP, RUN_MS } from '/core/bench-run-length.js';
import { PLAN_KINDS } from '/core/bench-doc.js';

// (the status line's rewrites while running: twice a second at most, the Board Emulator's #1106, #8135: every frame, its
// figures changed too fast to be read; paused or stopped, at once)
const STAT_MS = 500;
export function statusPace() {
  let at = -Infinity;
  return (now, fn) => { const t = performance.now(); if (now || t - at >= STAT_MS) { at = t; fn(); } };
}
const STEP_PS = 100e6;     // Step in a System of several FPGA nodes or none: one step of its scheduler (ps), 100 µs
const BEHIND = 200e9;      // behind real time by more (ps): the backlog dropped

// an FPGA board's button let go: when the run lets it go (from its press's board time), as the Board Emulator's
// (core/emulate-press.js pressEnd, #8457): PRESS_MS of the user's time at a set rate (`factor` of real time, in cycles a
// second of its clock, `period` ps), of the board's own at Max speed or real time; at least a clock cycle
const fpgaPressEnd = (period, { max, factor }) => from => pressEnd({ from, period, speed: max || factor === 1 ? 'real' : factor * 1e12 / period });

export function mountSystemEmulator(opts) {
  injectStyle();   // (its panels' boxes' style: an FPGA's VGA monitor, serial terminal, Watch, XADC)
  // (its messages' name, the bench's Try it's by default)
  const NAME = opts.name ?? 'Try it: bench';
  let ready = null, boards = [], views = new Map(), shown = {}, report = null, running = false, busy = false, destroyed = false;
  let stopLooks = () => {};   // (its FPGAs' Watch, oscilloscope and XADC: web/js/bench-emu-look.js lookInto)
  const reals = new Map();   // (each terminal's Real Board, #5449)
  // (its devices, the bench's boards; its slowness watched, #7199)
  const slow = slowWatch(), devices = () => (ready?.system ?? opts.system()).nodes.filter(n => !n.real && PLAN_KINDS.includes(n.kind)).length;   // (its FPGAs and processors, a chip with no board too, #11163)
  let wall0 = 0, sim0 = 0, rate = null, rateAt = { wall: 0, sim: 0 }, said = new Map(), factor = 1, preparing = null, pausedSay = false, flight = null;   // (factor: the run's rate against real time, #5613)
  let max = false; const engines = {}, scales = {}, pace = runLength();   // (Max speed: the run unpaced; each FPGA's engine, its side panel's: #8051 phase 3b)
  const say = (text, level = 'info') => opts.onMessage?.(text, level);
  // (a button let go held down until the design saw a real press, as the Board Emulator's, #3109; the boards' time)
  const holds = pressHolds(), clock = { now: 0, busy: false };
  let stepping = false;   // (Step the last asked: a run waiting for the bench to be ready with it leaves it paused after its step, #10403)
  let ranAt = 0;   // (since when the user's time of its run is not told to `holds` yet, #9207)
  const btn = (label, title, onclick, cls = '') => h('button', { type: 'button', class: `asm-btn ${cls}`, title, onclick }, label);
  // (its toolbar, the Board Emulator's controls that a System has, #5613: Run / Pause, Step, Power cycle, its rate against
  // real time; its menu: what it does while hidden)
  const runBtn = btn('▶ Run', 'Run the bench at its rate until Pause', () => (running ? D.pauseHere() : run()), 'sysemu-run');
  const stepBtn = btn('⏭ Step', 'Advance one clock cycle of its FPGA board (a bench of several boards: one step of its scheduler, 100 µs)', () => step(), 'sysemu-step');
  const resetBtn = btn('⟲ Power cycle', 'Power-cycle the boards: restart the bench from time 0 (its modules compiled again)', () => restart(), 'sysemu-restart');
  const rates = rateSelect(o => setRate(o));   // (its options its bench's: a lone FPGA's clock's rates too, #8051 phase 3b)
  const rateEl = h('label', { class: 'asm-group sysemu-rate-group' }, 'Rate:', rates.el), runControls = [runBtn, stepBtn, resetBtn, rateEl];   // (the bench's Try it bar's, #8372 phase 2)
  const more = toolbarMenu(menuChoice('When hidden', [{ value: 'pause', label: 'Pause' }, { value: 'run', label: 'Keep running' }], {
    value: hiddenPref(), title: 'What the emulator and every Try it do while not seen (another browser tab, a minimised window, another document tab): pause, and go on where they were when shown again, or keep running',
    onChange: v => setHiddenPref(v) }), { title: 'When hidden', btnClass: 'asm-btn' });
  // an FPGA node's model, as its box names it (#5612: its Emulation Properties'; the RTL by default)
  const modelName = id => opts.models?.()?.[id] ?? 'Behavioral (RTL)';
  const terms = h('div', { class: 'sys-terms' });
  // (its processor's debugger, #6627: web/js/bench-emu-debug.js; its steps and panels shown while it is stopped)
  const D = mountEmuDebugger({ btn, say, opts, get: () => ({ ready, report, busy, running, flight }), set: o => ({ report, shown, busy } = { report, shown, busy, ...o }),
    pause: () => pause(), run: () => run(), paint: () => paint(), boards: () => shown, clock });
  const fpgaBoxes = h('div', { class: 'sysemu-fpgas' });   // (each FPGA's box, #8051 phase 3b)
  const termsCap = h('div', { class: 'asm-cap' }, 'Terminals');
  // (next: the next frame's cancel; none while held)
  let next = null;
  const seen = watchSeen(opts.seen, () => {
    if (seen.held()) { next?.(); next = null; return; }
    if (running && report) { wall0 = ranAt = performance.now(); sim0 = report.now; rateAt = { wall: wall0, sim: sim0 }; }
    schedule();
  });
  function schedule() { if (!next && running && !destroyed && !seen.held()) next = nextFrame(() => { next = null; frame(); }); }

  function layout() {
    // (no boards drawn here, the bench's drawing is theirs: its FPGAs' boxes (their VGA monitors, serial terminals), a
    // micro:bit's sensors' controls (#8536) and its terminals its panels, #8372)
    views = new Map([...fpgaPanelViews(boards, { ready: () => ready, say: (t, level) => say(level === 'warn' ? `WARNING: ${NAME}: ${t}` : `${NAME}: ${t}`, level) }),
      ...microbitPanelViews(boards, { set: (id, name, v) => ready?.set(id, name, v) })]);
    fpgaBoxes.replaceChildren(...fpgaSideBoxes({ ready, boards, model: modelName, onEngine: (id, e) => { engines[id] = e; setEnginePref(e); restart(); },
      onScale: (id, k) => { scales[id] = k; restart(); } }));   // (its timing generics' divider, #8135)
    for (const v of views.values()) v.mount(fpgaBoxes);   // (each FPGA's VGA monitor and serial terminal in its box, #8372)
    stopLooks = lookInto(fpgaBoxes, ready, (t, level) => say(level === 'warn' ? `WARNING: ${NAME}: ${t}` : `${NAME}: ${t}`, level));   // (each FPGA's Watch, oscilloscope and XADC, #8051 phase 3d)
    rates.fill(boards, ready.inputs.plan.fpga[0]?.clock.period);
    terms.replaceChildren(...terminalViews({ ready, opts, reals, say, changed: () => opts.onFrame?.() }));   // (its terminals: web/js/bench-emu-terms.js)
    paint();
  }
  // (whether a run brings the FPGA boards' VGA frames: one of them draws one, at most 30 times a second; a step always, #8051)
  function wantsVga(always = false) { let w = false; for (const v of views.values()) if (v.wantsVga?.() || (always && v.wantsVga)) w = true; return w; }
  function paint() {
    for (const [id, v] of views) v.paint(shown[id]);
    for (const [id, text] of Object.entries(report?.terminals || {})) { if (reals.get(id)?.connected()) continue; const el = terms.querySelector(`.sys-term-out[data-term="${CSS.escape(id)}"]`); if (el && el.textContent !== text) { el.textContent = text; el.scrollTop = el.scrollHeight; } }
    // (each line once: the report's lists rebuilt every time, a new one not always last, #6248)
    const lines = [...(report?.errors || []).map(e => ['ERROR', e, 'error']), ...(report?.warnings || []).map(w => ['WARNING', w, 'warn'])];
    for (const [tag, text, level] of unsaid(lines, said)) say(`${tag}: ${NAME}: ${text}`, level);
    opts.onFrame?.();
  }

  // the System made ready (again after Restart): compiled, its worker started with its boards
  // (one at a time, #6249: Run, Step or Power cycle while it compiles wait for it, not a second worker; a worker made
  // for a view closed meanwhile closed; its first state, at time 0, waited for too: Run and Step start from it, #10403)
  function prepare() {
    if (ready && report) return Promise.resolve(ready);
    preparing ??= start().finally(() => { preparing = null; });
    return preparing;
  }
  async function start() {
    say(`${NAME}: compiling…`);   // (in the console, #6256)
    const r = await opts.prepare(opts.system(), { engines, scales });
    if (destroyed) { r.close?.(); return null; }
    if (r.error) { say(`ERROR: ${NAME}: ${r.error}`, 'error'); return null; }
    ready = r; boards = emulationBoards(r.system ?? opts.system(), r.inputs); said = new Map(); clock.now = 0;   // (its nodes' pins read, #5581)
    say(readyText(r.nodes, r.system ?? opts.system(), boards.length, NAME));   // (not a board's USB terminal, #6201)
    for (const [id, b] of Object.entries(r.engines ?? {})) say(`${NAME}: ${esp32EngineText(id, b)}.`);   // (#5658)
    for (const t of engineNotes(r, boards, NAME, Object.keys(engines).length ? null : tryEngine().auto)) say(t);   // (each FPGA's engine and why, #8135)
    const st = await r.run(0);
    report = st.report; shown = st.boards || {}; opts.onState?.(st);
    layout();
    return r;
  }
  // a frame: the run ahead to real time (at most `pace`'s length a run, one at a time), what the boards showed painted
  async function frame() {
    if (!running || busy || destroyed || seen.held()) return;
    const target = max ? report.now + MAX_STEP : sim0 + (performance.now() - wall0) * 1e9 * factor;   // (Max speed: unpaced)
    if (!max && target - report.now > BEHIND) { sim0 = report.now; wall0 = performance.now(); }   // (too slow: the backlog dropped)
    // (ahead of its rate, a frame of a faster rate landed after it changed, #8051 phase 3b: paced from where it is)
    if (!max && target < report.now) { sim0 = report.now; wall0 = performance.now(); }
    busy = true; clock.busy = true;
    // (its landing awaited by a Step clicked meanwhile, #6254: not dropped because a frame was still in flight)
    let landed;
    flight = new Promise(r => { landed = r; });
    try { await frameRun(target); } finally { landed(); }
  }
  async function frameRun(target) {
    const was = ready;
    let st;
    try { st = await was.run(Math.min(Math.max(target, report.now), report.now + pace.from(report.now)), { vga: wantsVga(), budget: RUN_MS }); } catch (e) { if (ready !== was) return; say(`ERROR: ${NAME}: ${e.message}`, 'error'); busy = false; pause(); return; }
    if (ready !== was) return;   // (power-cycled meanwhile: the old run's answer dropped)
    busy = false; clock.busy = false;
    if (destroyed) return;
    report = st.report; shown = st.boards || shown; opts.onState?.(st); clock.now = report.now; pace.done(report.now, st.ms);   // (paced by its engine's time, #8502)
    const t = performance.now(), ms = t - ranAt; ranAt = t;
    holds.tick(clock.now, { settled: true, ms });
    // (its processor stopped, a step's end, #6627: paused there, its panels shown)
    if (st.stopped) { pause(); D.showStop(st.stopped); return; }
    // (paused while it ran, #6254: its time and boards shown, the next Step from there, the pause said at it)
    if (!running) { paint(); if (pausedSay) { pausedSay = false; say(`${NAME}: paused at ${runTimeText(report.now)}.`); } return; }
    const wall = performance.now();
    if (wall - rateAt.wall > 500) {
      rate = (report.now - rateAt.sim) / 1e9 / (wall - rateAt.wall); rateAt = { wall, sim: report.now };
      // (slowed down to keep up, said once, #7199: never refused)
      if (!max && slow.feed(rate / factor, wall)) say(`WARNING: ${NAME}: ${slowWarning(devices(), rate, { browser: !!api.standalone })}`, 'warn');
    }
    paint();
    if (st.finished) { pause(); return; }
    schedule();
  }
  async function run() {
    if (running) return;
    stepping = false;
    if (!(await prepare()) || stepping) return;
    // (on from a stopped processor, #6627)
    if (D.stopped()) { await ready.resume({ mode: 'continue' }); D.hideStop(); }
    running = true; runBtn.textContent = '⏸ Pause';
    wall0 = ranAt = performance.now(); sim0 = report.now; rateAt = { wall: wall0, sim: sim0 }; rate = null; slow.reset();
    schedule();
  }
  function pause() {
    if (!running) return;
    running = false; runBtn.textContent = '▶ Run';
    next?.(); next = null;
    if (busy) pausedSay = true;   // (a frame in flight: said when it lands, at its time)
    else if (report) say(`${NAME}: paused at ${runTimeText(report.now)}.`);
    paint();
  }
  // its rate changed (rateSelect's: Max speed, else its factor against real time): from now on
  function setRate(o) {
    ({ max, factor } = o);
    if (running && report) { wall0 = performance.now(); sim0 = report.now; rateAt = { wall: wall0, sim: sim0 }; rate = null; }
    slow.reset();
  }
  // Step: one clock cycle of its one FPGA node, else one step of the scheduler (Pedro's, #5613); paused first
  async function step() {
    pause();
    stepping = true;
    if (busy) await flight;   // (the frame in flight landed first, its time the step's start, #6254)
    if (busy || !(await prepare()) || busy || !stepping) return;
    const fpga = ready.inputs.plan.fpga;
    const dt = fpga.length === 1 ? fpga[0].clock.period : STEP_PS;
    busy = true;
    let st;
    try { st = await ready.run(report.now + dt, { vga: wantsVga(true) }); } catch (e) { say(`ERROR: ${NAME}: ${e.message}`, 'error'); return; } finally { busy = false; }
    report = st.report; shown = st.boards || shown; opts.onState?.(st); clock.now = report.now;
    holds.tick(clock.now, { settled: true });
    paint();
  }
  function closeReals() { for (const rb of reals.values()) rb.close(); reals.clear(); }
  // (Power cycle: running again if it was, as the Board Emulator's; its runs' length from the least: another engine perhaps, #8528)
  async function restart() {
    const was = running; stepping = false; opts.onRestart?.();   // (its boards' switches and buttons drawn as the new run has them: off, #8508)
    // (a run in flight on the old worker never answers: not busy with it any more)
    pause(); D.hideStop(); holds.flush(); stopLooks(); ready?.close(); ready = null; report = null; shown = {}; busy = false; clock.busy = false; pace.reset(); terms.replaceChildren(); closeReals();
    if (await prepare() && was && !destroyed && !stepping) run();
  }
  // (running once ready, as the Board Emulator: a button let go is held until the design saw a real press, and paused it
  // stayed pressed, #5619)
  prepare().then(r => { if (r && !destroyed && !running && !stepping) run(); });

  return {
    run, pause, step, restart, rate: f => (f === undefined ? rates.el.value : rates.set(f)),   // (its rate list's value read, a follower's, #8478)
    controls: () => [...runControls, ...D.steps], panels: () => [fpgaBoxes, ...(terms.childElementCount ? [termsCap, terms] : []), D.cap, D.el], running: () => running,   // (its Run / Pause, Step, Power cycle, rate and debugger's steps; its panels: its FPGAs' boxes, its terminals, its debugger's, #8372 phases 3, 4)
    /** Pause with its processor stopped where it runs, its panels shown (#6627); a step of it. */
    pauseHere: () => D.pauseHere(), stepDebug: mode => D.stepDebug(mode),
    /** A board's switch or button set as its click does (res, idx: its resource and index; on: pressed or on). */
    press(node, res, idx, on) {
      const b = boards.find(x => x.id === node && x.kind === 'fpga'), x = b?.wiring.bits.find(y => y.res.name === res && y.idx === idx);
      if (!x) throw new Error(`no ${res}${idx} on ${node}'s board`);
      ready.set(node, pinOf(x), on ? 1 : 0);
    },
    /** A board's or a circuit's input set to `value` (its pin: core/bench-emu.js setBoardInput's), as its click does. */
    set(node, pin, value) { ready?.set(node, pin, value); },
    /** A processor board's button (its pin: the Explorer 16/32's S3, #8362), an FPGA's (`fpga`: fpgaPressEnd, #8457) pressed
     *  (on) or let go as its click does: let go, held down for PRESS_MS (#5618), then `released()`. */
    hold(node, pin, on, { released = null, fpga = false, atOnce = false } = {}) {   // (atOnce: let go now, a Shift+click's hold, #8512)
      const key = `${node}.${pin}`, period = ready?.inputs.plan.fpga.find(f => f.id === node)?.clock.period ?? 20000;
      const until = atOnce ? from => from : fpga ? fpgaPressEnd(period, { max, factor }) : from => from + PRESS_MS * 1e9;
      if (on) { holds.press(key, { now: clock.now, busy: !!clock.busy }); ready?.set(node, pin, 1); return; }
      holds.release(key, { until, now: clock.now, ...(fpga ? { max: HOLD_MAX_MS, least: period } : {}), go: () => { ready?.set(node, pin, 0); released?.(); } });
    },
    power: (node, on) => views?.get(node)?.setPower?.(on), powered: (node) => views?.get(node)?.powered?.() ?? null, send(node, bytes) { const rb = reals.get(node); if (rb?.connected()) rb.send(bytes); else ready?.send(node, bytes); },   // (a terminal's line typed: the bench's Try it's, #7785; a real board's while joined, #8475)
    terminals: () => ready?.terminals ?? [], more: () => more.el, sequence: (node, steps) => ready?.sequence?.(node, steps),   // (its ⋮, When hidden: the bench's Try it bar's too, #8476; an FPGA board's levels in time: a knob's turn, #8496)
    /** The boards it runs (core/bench-emu.js emulationBoards'), and the rate against real time it keeps (load: its text). */
    boards: () => boards,
    load: () => (rate != null && running ? loadText(devices(), rate) : null),
    state: () => (report ? { now: report.now, running, boards: shown, terminals: termTexts(report, reals), warnings: report.warnings, errors: report.errors, stopped: D.stopped() } : null),
    /** Held while not seen (#5276). */
    held: () => running && seen.held(),
    destroy() { destroyed = true; running = false; next?.(); seen.destroy(); stopLooks(); ready?.close(); closeReals(); },
  };
}
