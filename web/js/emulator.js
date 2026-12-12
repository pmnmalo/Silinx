// Silinx - Board Emulator: the design running on a virtual board. Switches and buttons drive the input
// ports, LEDs and 7-segment displays show the outputs, following the pin assignments of the UCF and the
// resources of the project's board. Two engines (#418): the compiled cycle simulator (core/emulate-compiled.js:
// the design's netlist as JavaScript, at the board's real speed) when the design compiles, else (or when
// chosen, to debug: X values, the design's messages) the event-driven simulator of the behavioural RTL.
// The compiled engine runs in a Web Worker of its own (#427: core/emulate-remote.js), the event-driven one on
// the page's thread, in frame budgets.
import { Simulator } from '/core/simulator.js';
import { CompiledBoard } from '/core/emulate-compiled.js';
import { RemoteBoard, hostBoard } from '/core/emulate-remote.js';
import * as V from '/core/values.js';
import { formatTime } from '/core/interp.js';
import { boardWiring, boardOutputs, lcdState, lcdFeed, emulatorClocks, manualClocks } from '/core/emulate.js';
import { h } from './dom.js';
import { mountBoardParts } from './emulator-board.js';
import { mountEmuSerial } from './emulator-serial.js';
import { uartBit } from '/core/uart.js';
import { pressHolds } from '/core/emulate-press.js';
import { mountEmuSide } from './emulator-side.js';
import { countText, mountEmuPaint } from './emulator-paint.js';
import { mountEmuToolbar } from './emulator-toolbar.js';
import { emuPrintView } from './emulator-print.js';
import { mountEmuModules } from './emulator-modules.js';
import { hiddenPref, setHiddenPref, watchSeen } from './when-hidden.js';
import { BOARD_LAYOUTS } from './emulator-layouts.js';
import { injectStyle } from './emulator-style.js';

export const SPEEDS = [['real', 'Real time'], ['max', 'Max speed'], [1e5, '100 kHz'], [1e4, '10 kHz'], [1e3, '1 kHz'], [100, '100 Hz'], [10, '10 Hz'], [1, '1 Hz']];
const FRAME_BUDGET_MS = 14;
// what the emulator does while it is not seen (another browser tab, a minimised window, another document tab,
// #719): 'pause' (the default: it goes on where it was when shown again) or 'run' (it simulates on, drawing nothing);
// one setting for every Try it (web/js/when-hidden.js, #5276)
export { HIDDEN_KEY } from './when-hidden.js';

export { BOARD_LAYOUTS };
// (its style, its digit and its Yosys: their modules', web/js/emulator-style.js and emulator-yosys.js, Try it's too, #8051 phase 6b)
export { injectStyle, makeDigit } from './emulator-style.js';
export { emulatorYosys } from './emulator-yosys.js';

// the compiled engine's worker (#427): started from its file (the local server) or, in the single-file
// edition, from its embedded text (a Blob, a classic worker: a file:// page cannot start a module one, #512);
// on the page's thread (a MessageChannel) when no worker starts, or with SILINX_EMU_IN_PAGE (to compare the two)
let emuWorkerUrl = null;
const liveWorkers = new Set();
function compiledHost() {
  if (!globalThis.SILINX_EMU_IN_PAGE && typeof Worker === 'function') {
    try {
      const src = globalThis.SILINX_EMU_WORKER_SRC;
      if (src) emuWorkerUrl ??= URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
      const w = src ? new Worker(emuWorkerUrl) : new Worker('/js/emulator-worker.js', { type: 'module' });
      liveWorkers.add(w);
      return { port: w, worker: true, close: () => { w.terminate(); liveWorkers.delete(w); } };
    } catch { /* (no worker: on the page's thread) */ }
  }
  const { port1, port2 } = new MessageChannel();
  hostBoard(port2);
  return { port: port1, worker: false, close: () => { port1.close(); port2.close(); } };
}

/** The board's switches and buttons, on or not, in the board's order (#4002: a shared project's viewer's board given
 *  the owner's); running or paused, the clock's rate: added to the emulator's API, `api` (main: the board's area). */
// (the cycles a second the board runs, for a press's longest hold, #5849: the last second's, else since it ran; 0: not known)
function runRate(win, running) {
  if (win.rate > 0 || !running) return win.rate;
  const dt = performance.now() - win.t;
  return dt > 0 && win.cyc > 0 ? win.cyc * 1000 / dt : 0;
}

function withBoardControls(main, running, speed, setRunning, api) {
  const inputs = () => [...main.querySelectorAll('.emu-sw, .emu-btn')];
  return Object.defineProperties(Object.assign(api, { inputElements: inputs, run: (on) => { if (!!on !== running()) setRunning(!!on); } }), {
    inputs: { get: () => inputs().map((el) => el.classList.contains('on')), enumerable: true },
    running: { get: running, enumerable: true },
    speed: { get: speed, enumerable: true },
  });
}

/**
 * Mount the emulator.
 * @param {HTMLElement} container
 * @param {{ design, board, assignments, title?, files?, onOpenSource? }} opts
 *   engine: { netlist: { json, top } (netlistOf: the compiled engine) | null, reason: why not, auto: why the event-driven
 *     engine by default (a slow device, #952), onChange(engine) }
 *   view: { module, project(), setProject(pj) }: its Watch and its scope as the project keeps them (core/emulator-view.js,
 *     #6812)
 */
export function mountEmulator(container, { design, board, assignments, title = '', files, timing = null, model = null, engine = null, onNote = () => {}, view = null }) {
  injectStyle();
  const wiring = boardWiring({ ports: design.top.ports, assignments, board });
  const inputPorts = design.top.ports.filter((p) => p.dir === 'in');
  const outputSigs = new Set(wiring.bits.filter((b) => b.dir !== 'in').map((b) => b.sig));
  const clockSigs = new Set(wiring.clocks.map((c) => c.sig));
  // a clock port that is not on a board clock pin: named clk*, driven at 50 MHz, unless it is on a button or a
  // switch (a manual clock, #347)
  wiring.clocks = emulatorClocks(wiring, design.top.ports);
  const manual = manualClocks(wiring);
  const period = wiring.clocks[0]?.period || 20000;
  // the engine: the compiled cycle simulator when the design was compiled (engine.netlist: core/compiled-sim.js
  // netlistOf's), else the event-driven one; engineNote: why not compiled
  // (checked on the page, which reports what cannot be; compiled and run by the worker, the RemoteBoard, #4741)
  const hasLcd = wiring.bits.some((b) => b.res.name === 'lcd_e');
  let compiled = null, host = null, engineNote = engine?.reason || null;
  if (engine?.netlist && wiring.clocks.length > 1) engineNote = `more than one clock on the board (${wiring.clocks.map((c) => c.port).join(', ')})`;
  else if (engine?.netlist) {
    try {
      const local = CompiledBoard.checked({ json: engine.netlist.json, top: engine.netlist.top, design, wiring, clock: wiring.clocks[0]?.port || null, period, board });
      host = compiledHost();
      compiled = new RemoteBoard(host.port, local, { design, wiring, board, hasLcd, close: host.close });
    } catch (e) { engineNote = e.message; host?.close(); host = null; }
  }
  const sim = compiled || new Simulator(design, { files, maxWaveEvents: 1e9 });
  const inVal = new Map(inputPorts.map((p) => [p.sig, 0n]));   // value of each input port (unmapped bits 0)
  // inputs with a pull-up on the board (e.g. the rotary encoder's A / B) rest at '1', and an active-low button (the
  // iCEBreaker's BTN_N, #2511) released
  // the serial port's RX idle (#2536)
  const restsHigh = (b) => (b.res.pull === 'up' && b.kind !== 'sw' && b.kind !== 'btn') || (b.res.extra?.activeLow && (b.kind === 'btn' || b.kind === 'sw'))
    || uartBit(b);
  for (const b of wiring.bits) if (b.dir === 'in' && restsHigh(b)) inVal.set(b.sig, (inVal.get(b.sig) ?? 0n) | (1n << BigInt(b.pos)));
  let lcd = lcdState(), lcdView = null;

  let running = false, speed = compiled ? 'real' : 'max', prev = null, destroyed = false, knobEnd = 0;
  // the next frame: an animation frame while the page is visible, a timer while it is hidden (when it keeps
  // running hidden); none while paused, powered off or held (#719)
  let raf = 0, timer = 0, paintRaf = 0, dirty = true, lastFrame = 0, paints = 0;
  // not seen: the page hidden or the emulator's document tab not the active one (seen: web/js/when-hidden.js);
  // held: paused while not seen (the default setting)
  let held = false, seen = null;
  const shown = () => seen?.shown() ?? !document.hidden;
  let powered = true;   // the board's power switch: off = nothing runs, outputs dark
  // (cycles per run of the event-driven engine: the compiled one slices its runs itself)
  const maxSlice = 200000;
  let slice = 2000, cyclesAcc = 0, lastT = 0, rateWin = { t: performance.now(), cyc: 0, rate: 0 }, vgaFetched = 0;
  let logN = 0;
  let lcdDirty = true;

  // ------------------------------------------------------------------------------- DOM (emulator-toolbar.js)
  const { main, menu, resetBtn, root, runBtn, stat, stepBtn } = mountEmuToolbar({
    container, engine, model, timing, title, compiled: () => compiled, engineNote: () => engineNote,
    powerCycle: (...a) => powerCycle(...a), running: () => running, setRunning: (...a) => setRunning(...a),
    speed: () => speed, step: (...a) => step(...a), visibility: (...a) => visibility(...a),
    whenHidden: hiddenPref, setSpeed: (v) => { speed = v; }, setWhenHidden: setHiddenPref
  });

  // the port bit on resource `res` (its pin `idx`); widgets are addressed by board resource name
  const bitFor = (res, idx = 0) => wiring.bits.find((b) => b.res.name === res && b.idx === idx);
  const resOf = (name) => board.resources.find((r) => r.name === name);
  const resLabel = { led: 'LD', sw: 'SW', btn: 'BTN', an: 'AN' };
  const resName = (res, idx) => (resLabel[res] ? `${resLabel[res]}${idx}` : res.toUpperCase());
  const tip = (res, idx = 0) => { const b = bitFor(res, idx); return b ? `${resName(res, idx)} = ${b.bit} (pin ${b.loc})` : `${resName(res, idx)}: not connected in the UCF`; };
  const setInputBit = (b, v) => {
    if (!b || b.dir !== 'in') return;
    const cur = inVal.get(b.sig) ?? 0n;
    const m = 1n << BigInt(b.pos);
    const nv = v ? cur | m : cur & ~m;
    if (nv === cur) return;
    inVal.set(b.sig, nv);
    applyInput(b.sig, m);
  };

  const holds = pressHolds();   // (a push button let go held down until the design saw a real press, #3109)
  // ---- interactive parts (placed by the board layout below) (emulator-board.js)
  const { digits, leds, powerSwitches, vgaWired } = mountBoardParts({
    board, title, after: (...a) => after(...a), bitFor, compiled: () => compiled, hasLcd, holds, inVal, knobEnd: () => knobEnd,
    lcdView: () => lcdView, main, manual, period, powered: () => powered, refresh: (...a) => refresh(...a), resLabel,
    resOf, runCycles: (...a) => runCycles(...a), running: () => running, setInputBit, speed: () => speed, rate: () => runRate(rateWin, running),
    setPower: (...a) => setPower(...a), sim, tip, wiring, setKnobEnd: (v) => { knobEnd = v; },
    setLcdView: (v) => { lcdView = v; }
  });

  // the VGA monitor (#420): the picture the design scans out on the board's VGA connector, as a monitor
  // finds it in the sync pulses (core/vga.js), in the board's time; with the compiled engine only
  let vgaView = null;
  // (the VGA monitor, the side panel: emulator-side.js)
  const { logEl, side, watched, xadc, scope } = mountEmuSide({
    board, design, engine, timing, title, after: (...a) => after(...a), clockSigs, compiled: () => compiled,
    engineNote: () => engineNote, main, note: onNote, powered: () => powered, refresh: (...a) => refresh(...a), root,
    running: () => running, sim, vgaView: () => vgaView, vgaWired, wiring, setVgaView: (v) => { vgaView = v; }, view
  });
  // (the modules outside the board shown or hidden, #2522: emulator-modules.js; shown when paused, the picture of now)
  // the serial terminal (#2536: emulator-serial.js), after the VGA monitor
  const serialView = mountEmuSerial({ compiled: () => compiled, main, note: onNote, sim, wiring });
  mountEmuModules({ main, menu, changed: () => { if (compiled && !running) after(advance(0)); } });

  // ------------------------------------------------------------------------------- simulation
  // (mask: the bits that changed, to the compiled engine: the rotary knob's may be the worker's to set)
  function applyInput(sig, mask = -1n) {
    if (clockSigs.has(sig) || wiring.clocks.some((c) => c.sig === sig)) return;
    if (compiled) sim.force(sig, V.fromInt(inVal.get(sig) ?? 0n, sig.t.w), mask);
    else sim.force(sig, V.fromInt(inVal.get(sig) ?? 0n, sig.t.w));
  }
  // Like the FPGA after configuration: every register / memory without an explicit initial value
  // starts at 0 (in simulation it would stay 'U'/X, e.g. a free-running counter never starts).
  const allX = (v) => v && !Array.isArray(v) && v.w > 0 && v.x === (1n << BigInt(v.w)) - 1n;
  const zeroOf = (v) => V.withSign(V.fromInt(0, v.w, false), v.s);
  function powerUpZero() {
    for (const s of design.signals) {
      if (Array.isArray(s.val)) { if (s.val.some(allX)) s.val = s.val.map((e) => (allX(e) ? zeroOf(e) : e)); }
      else if (allX(s.val)) s.val = zeroOf(s.val);
    }
  }
  function setupSim() {
    if (!compiled) { powerUpZero(); xadc?.apply(); }   // (the compiled engine's registers start at their initial value or 0)
    for (const s of design.signals) s.wave = null;
    for (const p of inputPorts) applyInput(p.sig);
    for (const c of wiring.clocks) sim.addClock(c.sig, { period: c.period });
    prev = null; knobEnd = 0;
    lcd = lcdState(); lcdDirty = true;
    logN = 0;
    logEl.textContent = '';
  }
  function powerCycle() {
    sim.reset();
    holds.flush();   // (the buttons let go held down released, paused too: its time may not have moved since, #5331)
    setupSim();
    refresh();
  }
  function setPower(on) {
    if (on === powered) return;
    powered = on;
    for (const el of powerSwitches) { el.classList.toggle('on', on); el.setAttribute('aria-checked', String(on)); }
    root.classList.toggle('off', !on);
    if (on) { powerCycle(); setRunning(true); }
    else { setRunning(false); compiled?.invalidate(); prev = null; lcd = lcdState(); lcdDirty = true; refresh(); }
  }
  // n cycles; the compiled engine: a promise (the worker's state once they ran), else at once
  function runCycles(n) {
    if (!powered) return null;
    if (compiled) return advance(n);
    const t0 = sim.now;
    for (const s of outputSigs) s.wave = { t: [sim.now], v: [s.val] };
    sim.waveEvents = 0; sim.waveTruncated = false;
    sim.run(sim.now + n * period);
    prev = boardOutputs(wiring, t0, Math.max(sim.now, t0 + 1), prev);
    if (hasLcd && lcdFeed(lcd, wiring, t0, sim.now)) lcdDirty = true;
    rateWin.cyc += n;
  }
  // (what the board shows from what the compiled code counted in the run; the VGA picture 30 times a second)
  async function advance(n) {
    const vga = !!vgaView?.shown() && (!running || performance.now() - vgaFetched >= 30);
    const st = await sim.advance(n, { budget: FRAME_BUDGET_MS, vga });
    if (!st || destroyed) return null;
    if (vga) vgaFetched = performance.now();
    prev = sim.outputs;
    if (st.lcd) { lcd = st.lcd; lcdDirty = true; }
    rateWin.cyc += st.cycles;
    return st;
  }
  /** refresh() once what `p` ran is in (runCycles' promise), at once without one. */
  function after(p) { if (p) p.then((st) => { if (st) refresh(); }); else refresh(); }
  function step() { setRunning(false); after(runCycles(1)); }
  function setRunning(on) {
    running = on && powered && !sim.finished;
    if (!powered) holds.flush();   // (powered off: the buttons let go held down released; paused, kept, #5331)
    runBtn.textContent = running ? '⏸ Pause' : '▶ Run';
    stepBtn.disabled = running || !powered;
    runBtn.disabled = !powered;
    resetBtn.disabled = !powered;
    lastT = performance.now();
    cyclesAcc = 0;
    rateWin = { t: lastT, cyc: 0, rate: rateWin.rate };   // (a new window: the pause's time not in the rate, #5849)
    unschedule();
    schedule();
    refresh();
  }

  // one frame per displayed frame while it is seen (it simulates and draws); a timer while the page is hidden and
  // it keeps running (simulated, not drawn; slower: the browser slows a hidden page's timers)
  function schedule() {
    if (destroyed || raf || timer || !running || held) return;
    if (document.hidden) timer = setTimeout(() => { timer = 0; frame(performance.now()); }, 4);
    else raf = requestAnimationFrame(() => { raf = 0; frame(performance.now()); });
  }
  function unschedule() { cancelAnimationFrame(raf); clearTimeout(timer); raf = timer = 0; }
  // seen or not (the page's visibility, the document tab's): held while not seen with the default setting, and
  // on from where it was when seen again (real time: no backlog)
  function visibility() {
    if (destroyed) return;
    const hold = !!seen?.held();
    if (hold !== held) {
      held = hold;
      if (!held) { lastT = performance.now(); cyclesAcc = 0; rateWin = { t: lastT, cyc: 0, rate: rateWin.rate }; }
    }
    unschedule();
    schedule();
    if (held && powered) setStat(`t = ${formatTime(sim.now)} · ${countText(sim.now / period)} cycles · paused while hidden`);
    else refresh();
  }
  // (the page's visibility, the document tab's: its element is hidden when another tab is active; the setting)
  seen = watchSeen(root, visibility);

  function frame(now) {
    if (destroyed || !running || held) return;
    schedule();
    // (at most 60 a second: every other frame of a 120 Hz display)
    if (!document.hidden && now - lastFrame < 15) return;
    lastFrame = now;
    if (compiled) { pump(now); paint(); return; }
    const start = performance.now();
    if (speed === 'max') {
      // as many cycles as fit in the frame budget
      let done = 0;
      do {
        runCycles(slice);
        done += slice;
        if (sim.finished) break;
      } while (performance.now() - start < FRAME_BUDGET_MS * 0.85);
      const perCycle = (performance.now() - start) / Math.max(1, done);   // ms per clock cycle
      slice = Math.max(50, Math.min(maxSlice, Math.round((FRAME_BUDGET_MS * 0.2) / Math.max(1e-6, perCycle))));
    } else {
      // (real time: the board's clock rate)
      cyclesAcc += (speed === 'real' ? 1e12 / period : speed) * Math.min(0.25, (now - lastT) / 1000);
      lastT = now;
      let n = Math.floor(cyclesAcc);
      cyclesAcc -= n;
      while (n > 0 && performance.now() - start < FRAME_BUDGET_MS) {
        const k = Math.min(n, slice);
        runCycles(k);
        n -= k;
        if (sim.finished) break;
      }
      if (n > 0) cyclesAcc = 0;   // could not keep up: drop the backlog
    }
    if (sim.finished) setRunning(false);
    refresh();
    paint();
  }

  // the compiled engine: one run in the worker at a time, the cycles owed in real time (or, Max speed, as many
  // as its budget allows); the next one asked for as soon as a run took its whole budget, so that the
  // worker does not wait
  function pump(now = performance.now()) {
    if (speed !== 'max') {
      cyclesAcc += (speed === 'real' ? 1e12 / period : speed) * Math.min(0.25, (now - lastT) / 1000);
      lastT = now;
    }
    if (sim.busy || !running || held) return;
    if (sim.finished) { setRunning(false); refresh(); return; }   // (the worker stopped by an error)
    const n = speed === 'max' ? Infinity : Math.floor(cyclesAcc);
    if (n <= 0) return;
    if (speed !== 'max') cyclesAcc -= n;
    runCycles(n).then((st) => {
      if (!st) return;
      const behind = st.cycles < n;
      if (behind && speed !== 'max') cyclesAcc = 0;   // could not keep up: drop the backlog
      if (sim.finished) setRunning(false);
      // (the worker's next run asked for before the page draws this one)
      if (behind && host.worker) pump();
      refresh();
    });
  }

  // what the board shows is to be drawn: at once when paused (a step, a power cycle), else by the next frame,
  // at most once per displayed frame; nothing while it is not seen (drawn when it is again, #719)
  function refresh() {
    dirty = true; holds.tick(sim.now, { settled: !sim.busy });   // (after every run: a button let go whose press the design saw released, #3727)
    if (!running) paint();
    else if (!raf && !paintRaf && shown()) paintRaf = requestAnimationFrame(() => { paintRaf = 0; paint(); });
  }
  const { paint, setStat } = mountEmuPaint({
    compiled: () => compiled, digits, dirty: () => dirty, lcd: () => lcd, lcdDirty: () => lcdDirty,
    lcdView: () => lcdView, leds, logEl, logN: () => logN, paints: () => paints, period, powered: () => powered,
    prev: () => prev, rateWin: () => rateWin, running: () => running, serialView: () => serialView, shown, sim, stat, vgaView: () => vgaView, watched,
    setDirty: (v) => { dirty = v; }, setPaints: (v) => { paints = v; }, setLcdDirty: (v) => { lcdDirty = v; },
    setRateWin: (v) => { rateWin = v; }, setLogN: (v) => { logN = v; }
  });

  setupSim();
  if (!compiled) sim.run(0);
  refresh();
  setRunning(true);

  return withBoardControls(main, () => running, () => speed, setRunning, {   // (#4002)
    destroy() { destroyed = true; unschedule(); cancelAnimationFrame(paintRaf); seen.destroy(); scope?.stop(); compiled?.destroy(); root.remove(); },
    pause: () => setRunning(false),
    power: (on) => setPower(!!on),
    get powered() { return powered; },
    wiring,
    sim,
    engine: compiled ? 'compiled' : 'event',
    worker: !!host?.worker,
    get outputs() { return prev; },
    get paints() { return paints; },
    get held() { return held; },
    printView: () => emuPrintView({ main, side, stat }),   // (#1512)
  });
}
