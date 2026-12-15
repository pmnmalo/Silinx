// The System Emulator (#5212, docs/SYSTEMS.md, Emulation): a System's boards side by side, interactive, run
// together in real time by the co-simulation scheduler in its Web Worker (web/js/bench-remote.js, `emulate`: core/
// bench-emu.js). An FPGA node's board is the Board Emulator's drawing and parts (web/js/emulator-board.js
// mountBoardParts: its switches and buttons set the node's pins, its LEDs and digits painted from what the worker says
// they showed; its LCD, VGA monitor and serial terminal the Board Emulator's too, web/js/bench-emu-fpga.js, #8051); an Arduino's is Silinx's own (web/js/emulator-arduino.js), an Explorer 16/32's too (web/js/emulator-explorer.js, #5484); a serial terminal per terminal node in the
// side panel; a circuit node's circuit as the Circuit editor draws it (#5322: its LEDs lit from the run, a click on a
// switch or a DIP switch's lever turning it, a button held down while pressed). its toolbar the Board Emulator's controls a System has (#5613: Run / Pause, Step, Power cycle, its rate against real time;
// its ⋮ menu what it does while hidden); its status line the time, the rate against real time and each FPGA node's model; the
// nodes' and the decoders' messages in the console (`onMessage`), never in the view (docs/UI-GUIDELINES.md). Pause stops
// its processor where it runs too (#6627, #6541's phase 4d: the first one with a source to debug), its debugger's panels in
// the side panel (web/js/bench-debug-view.js: its registers, its call stack since Pause, its memory or its variables) and
// its steps offered (Step Into, Step Over, Step Out, Run to Cursor: run in real time until it stops again).
//
//   const v = mountSystemEmulator(host, { system, prepare(system) -> { run, inputs } | { error }, onMessage(text, level), models(),
//     cursor(file) (its editor's cursor's line, #6627) });
//   v.run(); v.pause(); v.step(); v.restart(); v.rate(f); v.press(node, res, idx, on); v.set(node, pin, value); v.hold(node, pin, on); v.power(node, on) (an FPGA board's power switch, as its click, #8504); v.powered(node) (whether it is on, as its last click set it; null: no such board, #8503); v.pin(node, pin, mode); v.state(); v.boards(); v.load(); v.held(); v.destroy();
// Its options name (its messages' run, Emulate Bench by default), headless, seen and onFrame: the bench's Try it on its own
// drawing (#7785, web/js/circuit-try-bench.js).
// While it is not seen (another browser tab, another document tab) it is held, as the Board Emulator (#5276:
// web/js/when-hidden.js, its When hidden setting), and on in real time when seen again, the time held not caught up.
import { h } from './ui.js';
import { mountBoardParts } from './emulator-board.js';
import { manualClocks } from '/core/emulate.js';
import { mountEmuZoom } from './bench-emu-zoom.js';
import { fpgaPeripherals, fpgaPanelViews } from './bench-emu-fpga.js';
import { engineNotes, fpgaSideBoxes, rateSelect, setEnginePref, tryEngine } from './bench-emu-side.js';
import { lookInto } from './bench-emu-look.js';
import { injectStyle } from './emulator-style.js';
import { ledLook } from './emulator-paint.js';
import { arduinoLayout } from './emulator-arduino.js';
import { explorerLayout } from './emulator-explorer.js';
import { esp32Layout } from './emulator-esp32.js';
import { picoLayout } from './emulator-pico.js';
import { microbitLayout } from './emulator-microbit.js';
import { microbitPanelViews } from './microbit-sensors.js';
import { stm32Layout } from './emulator-stm32.js';
import { msp430Layout } from './emulator-msp430.js';

import { statusLine } from './status-line.js';
import { mountSideFold } from './side-fold.js';
import { panelToggle, PROPS_KEY } from './narrow.js';
import { emulationBoards, pinOf } from '/core/bench-emu.js';
import { pressHolds, pressEnd, PRESS_MS } from '/core/emulate-press.js';
import { runTimeText, esp32EngineText, readyText } from '/core/bench-run.js';
import { unsaid } from '/core/bench-said.js';
import { nextFrame, watchSeen, hiddenPref, setHiddenPref } from './when-hidden.js';
import { menuChoice, toolbarMenu } from './toolbar-menu.js';
import { mountEmuModules } from './emulator-modules.js';
import { sv } from './dom.js';
import { drawCircuit } from './circuit-draw.js';
import { encoderTurn } from '/core/circuit-encoder.js';
import { nudged, sensePin, partDefOf } from '/core/circuit-parts.js';
import { terminalViews, termTexts } from './bench-emu-terms.js';
import { headerPins } from './bench-emu-pins.js';
import { mountEmuDebugger } from './bench-emu-debug.js';
import { api } from './api.js';
import { loadText, slowWarning, slowWatch } from '/core/emulation-load.js';
import { runLength, MAX_STEP, RUN_MS } from '/core/bench-run-length.js';

// the boards drawn by their own layout, with their emulated board and its pins' setter (a micro:bit's buttons, #6646; an
// STM32 board's, its Nucleo's B1, #6647; an MSP430 LaunchPad's, its LEDs and buttons, #6648)
const OWN_LAYOUTS = { nrf52: (o) => microbitLayout(o), stm32: (o) => stm32Layout(o), msp430: (o) => msp430Layout(o) };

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
// second of its clock, `period` ps), of the board's own at Max speed or real time; at most HOLD_MAX_MS at the run's
// measured `rate` (of real time); at least a clock cycle
const fpgaPressEnd = (period = 20000, { max, factor, rate }) => from => pressEnd({ from, period,
  speed: max || factor === 1 ? 'real' : factor * 1e12 / period, rate: rate ? rate * 1e12 / period : 0 });

export function mountSystemEmulator(host, opts) {
  injectStyle();
  // (its messages' name, Emulate Bench's; `headless`: no boards nor terminals drawn, what it shows painted by `onFrame`
  // from state(), `seen` the element whose sight holds it: the bench's Try it on its own drawing, #7785)
  const NAME = opts.name ?? 'Try it: bench';
  let ready = null, boards = [], views = new Map(), shown = {}, report = null, running = false, busy = false, destroyed = false;
  let stopLooks = () => {};   // (its FPGAs' Watch, oscilloscope and XADC: web/js/bench-emu-look.js lookInto)
  const reals = new Map();   // (each terminal's Real Board, #5449)
  const pinsOf = new Map();  // (each processor board's header pins as inputs, #5885)
  // (its devices, the bench's boards; its slowness watched, #7199)
  const slow = slowWatch(), devices = () => boards.filter(b => b.board).length;   // (a device: a board; a circuit none)
  let wall0 = 0, sim0 = 0, rate = null, rateAt = { wall: 0, sim: 0 }, said = new Map(), factor = 1, preparing = null, pausedSay = false, flight = null;   // (factor: the run's rate against real time, #5613)
  let max = false; const engines = {}, scales = {}, pace = runLength(), status = statusPace();   // (Max speed: the run unpaced; each FPGA's engine, its side panel's: #8051 phase 3b)
  const say = (text, level = 'info') => opts.onMessage?.(text, level);
  // (a button let go held down until the design saw a real press, as the Board Emulator's, #3109; the boards' time)
  const holds = pressHolds(), clock = { now: 0, busy: false };
  const btn = (label, title, onclick, cls = '') => h('button', { type: 'button', class: `asm-btn ${cls}`, title, onclick }, label);
  // (its toolbar, the Board Emulator's controls that a System has, #5613: Run / Pause, Step, Power cycle, its rate against
  // real time; its menu: what it does while hidden; each FPGA node's model in its status line)
  const runBtn = btn('▶ Run', 'Run the bench at its rate until Pause', () => (running ? D.pauseHere() : run()), 'sysemu-run');
  const stepBtn = btn('⏭ Step', 'Advance one clock cycle of its FPGA board (a bench of several boards: one step of its scheduler, 100 µs)', () => step(), 'sysemu-step');
  const resetBtn = btn('⟲ Power cycle', 'Power-cycle the boards: restart the bench from time 0 (its modules compiled again)', () => restart(), 'sysemu-restart');
  const rates = rateSelect(o => setRate(o));   // (its options its bench's: a lone FPGA's clock's rates too, #8051 phase 3b)
  const rateEl = h('label', { class: 'asm-group sysemu-rate-group' }, 'Rate:', rates.el), runControls = [runBtn, stepBtn, resetBtn, rateEl];   // (headless: the bench's Try it bar's, #8372 phase 2)
  const more = toolbarMenu(menuChoice('When hidden', [{ value: 'pause', label: 'Pause' }, { value: 'run', label: 'Keep running' }], {
    value: hiddenPref(), title: 'What the emulator and every Try it do while not seen (another browser tab, a minimised window, another document tab): pause, and go on where they were when shown again, or keep running',
    onChange: v => setHiddenPref(v) }), { title: 'When hidden', btnClass: 'asm-btn' });
  // an FPGA node's model, as its status line names it (#5612: its Emulation Properties'; the RTL by default)
  const modelName = id => opts.models?.()?.[id] ?? 'Behavioral (RTL)';
  const root = h('div', { class: 'asm-editor sys-emu' }), zoom = mountEmuZoom(root, () => paint());   // (its boards' zoom, #8135)
  const boardsEl = h('div', { class: 'sys-emu-boards' });
  const terms = h('div', { class: 'sys-terms' });
  // (its processor's debugger, #6627: web/js/bench-emu-debug.js; its steps and panels shown while it is stopped)
  const D = mountEmuDebugger({ btn, say, opts, get: () => ({ ready, report, busy, running, flight }), set: o => ({ report, shown, busy } = { report, shown, busy, ...o }),
    pause: () => pause(), run: () => run(), paint: () => paint(), boards: () => shown, clock });
  const fpgaBoxes = h('div', { class: 'sysemu-fpgas' });   // (each FPGA's box, #8051 phase 3b)
  const termsCap = h('div', { class: 'asm-cap' }, 'Terminals'), side = h('aside', { class: 'asm-side' }, fpgaBoxes, termsCap, terms, D.cap, D.el);
  const info = statusLine();
  root.append(h('div', { class: 'asm-toolbar' }, h('div', { class: 'asm-group' }, runBtn, stepBtn, resetBtn), h('div', { class: 'asm-group' }, ...D.steps), rateEl, zoom.el,
    h('div', { class: 'asm-spacer' }), h('div', { class: 'asm-group' }, panelToggle(root, btn('☰ Terminals', 'Show / hide the terminals panel'), { key: PROPS_KEY }), more.el)),
  h('div', { class: 'asm-body' }, h('div', { class: 'asm-main sys-emu-main' }, boardsEl), side), info.el);
  host.replaceChildren(root);
  mountSideFold({ root, side, key: 'silinx.sysemu.side.folded', titles: { fold: 'Collapse the terminals panel', unfold: 'Expand the terminals panel' } });
  // (next: the next frame's cancel; none while held)
  let next = null;
  const seen = watchSeen(opts.seen ?? root, () => {
    if (seen.held()) { next?.(); next = null; return; }
    if (running && report) { wall0 = performance.now(); sim0 = report.now; rateAt = { wall: wall0, sim: sim0 }; }
    schedule();
  });
  function schedule() { if (!next && running && !destroyed && !seen.held()) next = nextFrame(() => { next = null; frame(); }); }

  // an FPGA node's board: the Board Emulator's parts, its inputs the node's pins; its chip its variant's (an Arty A7-100's XC7A100T, #8051 phase 6b)
  function fpgaView(b) {
    const bitFor = (res, k = 0) => b.wiring.bits.find(x => x.res.name === res && x.idx === k) || null;
    const resOf = name => b.board.resources.find(r => r.name === name) || null;
    const tip = (res, k = 0) => { const x = bitFor(res, k); return x ? `${res.toUpperCase()}${k}: ${x.bit} (${x.loc})` : `${res.toUpperCase()}${k}: not connected`; };
    const period = ready.inputs.plan.fpga.find(f => f.id === b.id)?.clock.period ?? 20000;
    const main = h('div', { class: 'sys-emu-board', 'data-node': b.id });
    // (its LCD, VGA monitor and serial terminal, the Board Emulator's, #8051 phase 3a: web/js/bench-emu-fpga.js)
    const engine = ready.inputs.plan.fpga.find(f => f.id === b.id)?.engine;
    const p = fpgaPeripherals({ b, compiled: engine !== 'event', setBaud: baud => ready?.baud?.(b.id, baud), sequence: s => ready?.sequence?.(b.id, s), power: on => ready?.power?.(b.id, on),
      say: (t, level) => say(level === 'warn' ? `WARNING: ${NAME}: ${t}` : `${NAME}: ${t}`, level) });
    const { leds, digits } = mountBoardParts({
      board: { ...b.board.board, device: b.board.device ?? b.board.board.device, resources: b.board.resources }, title: b.id, main, wiring: b.wiring, period, bitFor, resOf, tip, resLabel: {},
      setInputBit: (x, level) => x && ready?.set(b.id, pinOf(x), level !== !!x.res.extra?.activeLow ? 1 : 0),
      // (its rotary encoder and power switch the worker's, #8051 phase 3c; its manual clock, on a button, said, #8135)
      holds, sim: clock, compiled: () => false, vgaDrawn: p.vgaDrawn, running: () => running,
      // (its speed for a press's length, #5619: real time, else its rate's cycles a second, as the Board Emulator's set speeds; its rate measured, #8134)
      refresh() {}, after() {}, runCycles() {}, speed: () => (max ? 'max' : factor === 1 ? 'real' : factor * 1e12 / period), rate: () => (rate != null && running ? rate * 1e12 / period : 0), hasLcd: p.hasLcd, lcdView: p.lcdView, setLcdView: p.setLcdView, knobEnd: () => 0,
      setKnobEnd() {}, inVal: new Map(), manual: manualClocks(b.wiring), turn: p.turn, powered: p.powered, setPower: v => p.setPower(v),
    });
    p.mount(main);
    return { el: main, wantsVga: p.wantsVga, setPower: on => p.setPower(on), powered: () => p.powered(), paint(s) {
      leds.forEach((l, k) => Object.assign(l.style, ledLook(s?.leds[k] ?? 0, l.dataset.colour)));
      digits.forEach((d, k) => d && d.set(s?.digits[k] ?? null));
      p.paint(s);
    } };
  }
  // a circuit node: its circuit drawn, its lamps and inputs painted from what the worker says (#5322)
  function circuitView(b) {
    const svg = sv('svg', { class: 'sys-emu-circ', 'data-no-i18n': 'true' });
    const el = h('div', { class: 'sys-emu-board circuit-editor sys-emu-circuit', 'data-node': b.id }, h('div', { class: 'sys-emu-cap', 'data-no-i18n': 'true' }, b.id), svg);
    let cur = null, said = null;
    const detents = {};   // (each rotary encoder's turns, its knob's angle, #5451)
    const set = (pin, on) => ready?.set(b.id, pin, on ? 1 : 0);
    svg.addEventListener('pointerdown', e => {
      const i = e.target.closest?.('[data-input]'), g = e.target.closest?.('[data-kind="part"]');
      if (!i || !g || !ready) return;
      const id = g.dataset.id, now = cur?.inputs?.[id];
      // (a temperature sensor's − and +, #5342: a degree less or more)
      if (i.dataset.input === 'temp-up' || i.dataset.input === 'temp-down') { const t = cur?.sensors?.[id]?.temp ?? 25; ready?.set(b.id, id, t + (i.dataset.input === 'temp-up' ? 1 : -1)); }
      // (what a part senses, its − and +: an ultrasonic sensor's distance, #5456, a DHT's temperature and humidity, #5470)
      else if (i.dataset.input === 'sense-up' || i.dataset.input === 'sense-down') {
        const p = b.model.parts.find((q) => q.id === id), x = partDefOf(p).sense[Number(i.dataset.lever) || 0];
        const v = cur?.sonars?.[id]?.[x.prop] ?? cur?.dhts?.[id]?.[x.prop] ?? p[x.prop] ?? x.default;
        ready?.set(b.id, sensePin(p, x), nudged(x, v, i.dataset.input === 'sense-up' ? 1 : -1));
      }
      else if (i.dataset.input === 'button') { set(id, true); window.addEventListener('pointerup', () => set(id, false), { once: true }); }
      // (a keypad's key, #5364: held while the mouse is down, its pin `KP1:<n>`)
      else if (i.dataset.input === 'key' || i.dataset.input === 'push') { const k = `${id}:${Number(i.dataset.lever) + 1}`; set(k, true); window.addEventListener('pointerup', () => set(k, false), { once: true }); }
      // (a rotary encoder's ↺ and ↻, #5451: its quadrature on A and B, `ENC1:1` and `ENC1:2`, a quarter every 5 ms)
      else if (i.dataset.input === 'enc-cw' || i.dataset.input === 'enc-ccw') {
        const dir = i.dataset.input === 'enc-cw' ? 1 : -1;
        encoderTurn(dir).forEach(([a, q], k) => setTimeout(() => { set(`${id}:1`, a); set(`${id}:2`, q); }, k * 5));
        detents[id] = (detents[id] ?? 0) + dir; said = null;
      }
      else if (i.dataset.input === 'dip') { const k = Number(i.dataset.lever); set(`${id}:${k + 1}`, !(Array.isArray(now) && now[k])); }
      else set(id, !now);
      e.preventDefault();
    });
    return { el, paint(s) {
      const key = JSON.stringify([s?.leds, s?.inputs, s?.lcds, s?.oleds, s?.sensors, s?.servos, s?.buzzers, s?.steppers, s?.sds, s?.sonars, s?.pirs, s?.dhts, s?.serials, detents]);
      if (key === said) return;
      said = key; cur = s;
      svg.replaceChildren(drawCircuit(b.model, { leds: s?.leds ?? null, lcds: s?.lcds ?? null, oleds: s?.oleds ?? null, sensors: s?.sensors ?? null, servos: s?.servos ?? null, buzzers: s?.buzzers ?? null, shields: s?.shields ?? null, serials: s?.serials ?? null, steppers: s?.steppers ?? null, sds: s?.sds ?? null, sonars: s?.sonars ?? null, pirs: s?.pirs ?? null, dhts: s?.dhts ?? null, inputs: s?.inputs ?? null, encoders: detents }));
      // (its size the drawing's, at most 720 pixels wide)
      const r = svg.firstChild.getBBox?.();
      if (r && r.width) { svg.setAttribute('viewBox', `${r.x - 10} ${r.y - 10} ${r.width + 20} ${r.height + 20}`); svg.style.width = `${Math.min(720, r.width + 20)}px`; }
    } };
  }
  function layout() {
    pinsOf.clear();
    // (headless, the bench's Try it's: no boards drawn here; its FPGAs' boxes (their VGA monitors, serial terminals) and its terminals its panels, #8372; a micro:bit's sensors' controls its box, #8536)
    views = opts.headless ? new Map([...fpgaPanelViews(boards, { ready: () => ready, say: (t, level) => say(level === 'warn' ? `WARNING: ${NAME}: ${t}` : `${NAME}: ${t}`, level) }), ...microbitPanelViews(boards, { set: (id, name, v) => ready?.set(id, name, v) })]) : new Map(boards.map(b => {
      if (b.kind === 'fpga') return [b.id, fpgaView(b)];
      if (b.kind === 'circuit') return [b.id, circuitView(b)];
      // (an Explorer 16/32's buttons, potentiometer and temperature sensor set through the worker, #5484)
      const a = b.arch === 'pic24' ? explorerLayout({ h, emu: b, title: b.id, set: (part, v) => ready?.set(b.id, part, v), holds, clock })
        : b.board.arch === 'esp32' ? esp32Layout({ h, board: b.board, title: b.id })
          : ['rp2040', 'rp2350'].includes(b.board.arch) ? picoLayout({ h, board: b.board, title: b.id })
            : OWN_LAYOUTS[b.board.arch] ? OWN_LAYOUTS[b.board.arch]({ h, emu: b, title: b.id, set: (pin, v) => ready?.set(b.id, pin, v) }) : arduinoLayout({ h, board: b.board, title: b.id });
      // (its header pins no wire uses driven from outside, #5885; the Explorer's are its buttons')
      if (!b.header) return [b.id, { el: h('div', { class: 'sys-emu-board', 'data-node': b.id }, a.wrap), paint: a.paint }];
      const pins = headerPins({ wrap: a.wrap, board: b, set: (pin, v) => ready?.set(b.id, pin, v), say, name: NAME });
      pinsOf.set(b.id, pins);
      return [b.id, { el: h('div', { class: 'sys-emu-board', 'data-node': b.id }, a.wrap), paint: a.paint }];
    }));
    if (!opts.headless) { boardsEl.replaceChildren(...[...views.values()].map(v => v.el));
      mountEmuModules({ main: boardsEl, menu: more.menu, changed: () => paint() }); }   // (its VGA monitor, serial terminal… shown or hidden, #8135)
    fpgaBoxes.replaceChildren(...fpgaSideBoxes({ ready, boards, model: modelName, onEngine: (id, e) => { engines[id] = e; setEnginePref(e); restart(); },
      onScale: (id, k) => { scales[id] = k; restart(); } }));   // (its timing generics' divider, #8135)
    if (opts.headless) for (const v of views.values()) v.mount(fpgaBoxes);   // (each FPGA's VGA monitor and serial terminal in its box, #8372)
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
    status(!running, () => info.set([report && `t = ${runTimeText(report.now)}`, rate != null && running && { text: loadText(devices(), rate), cls: 'sysemu-rate' },   // (its load, #7199)
      ...boards.filter(b => b.kind === 'fpga').map(b => ({ text: `${b.id}: ${modelName(b.id)}`, cls: 'sysemu-model' })), zoom.field()]));
    // (each line once: the report's lists rebuilt every time, a new one not always last, #6248)
    const lines = [...(report?.errors || []).map(e => ['ERROR', e, 'error']), ...(report?.warnings || []).map(w => ['WARNING', w, 'warn'])];
    for (const [tag, text, level] of unsaid(lines, said)) say(`${tag}: ${NAME}: ${text}`, level);
    opts.onFrame?.();
  }

  // the System made ready (again after Restart): compiled, its worker started with its boards
  // (one at a time, #6249: Run, Step or Power cycle while it compiles wait for it, not a second worker; a worker made
  // for a view closed meanwhile closed)
  function prepare() {
    if (ready) return Promise.resolve(ready);
    preparing ??= start().finally(() => { preparing = null; });
    return preparing;
  }
  async function start() {
    info.set([]); say(`${NAME}: compiling…`);   // (in the console; the status line empty until the time is known, #6256)
    const r = await opts.prepare(opts.system(), { engines, scales });
    if (destroyed) { r.close?.(); return null; }
    if (r.error) { say(`ERROR: ${NAME}: ${r.error}`, 'error'); info.set([]); return null; }
    ready = r; boards = emulationBoards(r.system ?? opts.system(), r.inputs); said = new Map(); clock.now = 0;   // (its nodes' pins read, #5581)
    say(readyText(r.nodes, r.system ?? opts.system(), boards.length, NAME));   // (not a board's USB terminal, #6201)
    for (const [id, b] of Object.entries(r.engines ?? {})) say(`${NAME}: ${esp32EngineText(id, b)}.`);   // (#5658)
    for (const t of engineNotes(r, boards, NAME, Object.keys(engines).length ? null : tryEngine().auto)) say(t);   // (each FPGA's engine and why, #8135)
    const st = await r.run(0);
    report = st.report; shown = st.boards || {};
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
    report = st.report; shown = st.boards || shown; clock.now = report.now; pace.done(report.now, st.ms);   // (paced by its engine's time, #8502)
    holds.tick(clock.now, { settled: true });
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
    if (running || !(await prepare())) return;
    // (on from a stopped processor, #6627)
    if (D.stopped()) { await ready.resume({ mode: 'continue' }); D.hideStop(); }
    running = true; runBtn.textContent = '⏸ Pause';
    wall0 = performance.now(); sim0 = report.now; rateAt = { wall: wall0, sim: sim0 }; rate = null; slow.reset();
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
    if (busy) await flight;   // (the frame in flight landed first, its time the step's start, #6254)
    if (busy || !(await prepare())) return;
    const fpga = ready.inputs.plan.fpga;
    const dt = fpga.length === 1 ? fpga[0].clock.period : STEP_PS;
    busy = true;
    let st;
    try { st = await ready.run(report.now + dt, { vga: wantsVga(true) }); } catch (e) { say(`ERROR: ${NAME}: ${e.message}`, 'error'); return; } finally { busy = false; }
    report = st.report; shown = st.boards || shown; clock.now = report.now;
    holds.tick(clock.now, { settled: true });
    paint();
  }
  function closeReals() { for (const rb of reals.values()) rb.close(); reals.clear(); }
  // (Power cycle: running again if it was, as the Board Emulator's; its runs' length from the least: another engine perhaps, #8528)
  async function restart() {
    const was = running; opts.onRestart?.();   // (its boards' switches and buttons drawn as the new run has them: off, #8508)
    // (a run in flight on the old worker never answers: not busy with it any more)
    pause(); D.hideStop(); holds.flush(); stopLooks(); ready?.close(); ready = null; report = null; shown = {}; busy = false; clock.busy = false; pace.reset(); boardsEl.replaceChildren(); terms.replaceChildren(); closeReals();
    if (await prepare() && was && !destroyed) run();
  }
  // (running once ready, as the Board Emulator: a button let go is held until the design saw a real press, and paused it
  // stayed pressed, #5619)
  prepare().then(r => { if (r && !destroyed && !running) run(); });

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
      const key = `${node}.${pin}`, until = atOnce ? from => from : fpga ? fpgaPressEnd(ready?.inputs.plan.fpga.find(f => f.id === node)?.clock.period, { max, factor, rate }) : from => from + PRESS_MS * 1e9;
      if (on) { holds.press(key, { now: clock.now, busy: !!clock.busy }); ready?.set(node, pin, 1); return; }
      holds.release(key, { until, now: clock.now, go: () => { ready?.set(node, pin, 0); released?.(); } });
    },
    power: (node, on) => views?.get(node)?.setPower?.(on), powered: (node) => views?.get(node)?.powered?.() ?? null, send(node, bytes) { const rb = reals.get(node); if (rb?.connected()) rb.send(bytes); else ready?.send(node, bytes); },   // (a terminal's line typed: the bench's Try it's, #7785; a real board's while joined, #8475)
    terminals: () => ready?.terminals ?? [], more: () => more.el, sequence: (node, steps) => ready?.sequence?.(node, steps),   // (its ⋮, When hidden: the bench's Try it bar's too, #8476; an FPGA board's levels in time: a knob's turn, #8496)
    /** The boards it runs (core/bench-emu.js emulationBoards'), and the rate against real time it keeps (load: its text). */
    boards: () => boards,
    load: () => (rate != null && running ? loadText(devices(), rate) : null),
    /** A processor board's header pin driven as its menu does (#5885: float, low, high, press-low, press-high). */
    pin(node, pin, mode) { const p = pinsOf.get(node); if (!p) throw new Error(`no header pins to drive on ${node}`); p.mode(pin, mode); },
    state: () => (report ? { now: report.now, running, boards: shown, terminals: termTexts(report, reals), warnings: report.warnings, errors: report.errors, stopped: D.stopped() } : null),
    /** Held while not seen (#5276). */
    held: () => running && seen.held(),
    destroy() { destroyed = true; running = false; next?.(); seen.destroy(); stopLooks(); ready?.close(); closeReals(); host.replaceChildren(); },
  };
}
