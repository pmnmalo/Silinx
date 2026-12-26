// The circuit editor's Try it (#5357, moved from web/js/circuit-editor.js's mountCircuitEditor as it was): the circuit's
// live simulation (core/circuit-sim.js) started, run after each of its inputs set, stopped; its clock sources ticking in
// real time while the circuit is seen; its messages (a short, an oscillation, a servo's pulses) in the console; shared
// live as its steps (web/js/collab-try.js, #4244). A System's bench holding its devices runs whole, on its drawing, as
// Emulate Bench runs it (#7785: web/js/circuit-try-bench.js), its boards' own inputs set (boardInput), shared live as its
// run (#8478: running or paused, its rate, its inputs as set; a follower's own run given them).
import { advanceClocked, clocksOf } from '/core/circuit-clocks.js';
import { adoptOps, recordCircuit, replayCircuit, replayPlan, tryOps } from '/core/collab-try.js';
import { checkCircuit } from '/core/circuit-check.js';
import { boardsNote } from '/core/circuit-parts.js';
import { createCircuitSim, runMessages } from '/core/circuit-sim.js';
import { intervalWhileSeen } from './when-hidden.js';
import { encoderTurn, ENCODER_STEP_NS } from '/core/circuit-encoder.js';
import { isAnalogCircuit } from '/core/circuit-analog.js';
import { createScopeRecorder, scopeSettings } from '/core/circuit-scope.js';
import { turnKnob } from '/core/scope.js';
import { spiceNetlist, readSpiceResult, spiceReadings } from '/core/circuit-spice.js';
import { partDefOf } from '/core/circuit-parts.js';
import { BENCH_PATH, isNodePart } from '/core/bench-doc.js';
import { singleBenchSystem } from '/core/project-bench-model.js';

/** Whether the circuit `m` at `path` is a bench whose Try it runs it whole (#7785: its devices too, web/js/circuit-try-bench.js):
 *  the bench of the project's System (`system`: a multi-device project's, a processor board's; its circuit node's), holding
 *  a device (a board, a device's chip, an instrument: a node of the System), on it or in one of its sub-circuits (#7852);
 *  the other circuits' Try it their own. */
const benchRuns = (m, path, system) => !!system?.nodes.some((n) => n.circuit === path) && ((m?.parts ?? []).some((p) => isNodePart(partDefOf(p))) || system.nodes.some((n) => n.within));

/**
 * Its Try it: ctx { M() (the circuit), opts (the editor's: hdl), root, status(msg, err), render(), destroyed() }; returns
 * { sim() (the simulation, or null), startSim, stopSim, stopTicks, setInput, runSim, tryState, setTryState, toggleSim, turn(id,
 * dir) (an encoder's detent, #5451), detents() (its turns), scopes() (each oscilloscope's screen, settings and cursors,
 * #5383), scopeInput(id, input, at) (a knob of its, a click on its screen at `at`, 0 to 1), ngspice() (the run so far by
 * ngspice, #5386) }.
 */
export function mountCircuitTry({ M, opts, root, status, render, destroyed }) {
  let sim = null, steps = null, saidServo = 0, detents = {};
  let ticks = [];                       // the clocks' timers while trying it (each ticking at its frequency, in real time)
  let clocks = [];                      // (those of a circuit that keeps time, each with its next flip in simulated time)
  let wakeTimer = null, seen = 0;       // (a device's own wake-up, its timer; the real time last caught up with, #5456)
  let rec = null, views = {};           // (the oscilloscopes' recording, and each one's settings and cursors while trying it, #5383)
  let bench = null, starting = false;   // (the bench's whole run, #7785, and whether it is being prepared)
  let following = null;                // (a shared project's owner's bench run, put on this one once it runs, #8478)
  // (a single FPGA project's bench its own System, #7785: its board's node the project's device, core/project-bench-model.js)
  const benchHere = () => {
    const b = opts.bench?.(), single = b && !b.system && b.path === BENCH_PATH ? singleBenchSystem(b.project, M(), b.path) : null;
    return b && benchRuns(M(), b.path, single ?? b.system) ? { ...b, system: single ?? b.system, single: !!single } : null;
  };
  // (each oscilloscope's view while trying it: its settings from its part's, changed by its keys for the run alone, #8799)
  const viewsOf = (r) => Object.fromEntries(r.scopes.map((s) => [s.id, { settings: scopeSettings(s.part), cursors: [] }]));
  // a simulation of the circuit, its oscilloscopes recording it
  function makeSim() {
    rec = createScopeRecorder(M());
    views = viewsOf(rec);
    let made = null;
    made = createCircuitSim(M(), { runner: opts.hdl?.()?.runner, onUpdate: (t) => made && rec.sample(made, t) });
    rec.sample(made, made.time);
    // (its analog side recorded from time 0, for ngspice: #5386)
    if (made.analog && opts.ngspice) made.recordSpice();
    return made;
  }
  function startSim() {
    const b = benchHere();
    if (b) { startBench(b); return; }
    const errs = checkCircuit(M(), undefined, opts.hdl?.() ?? {}).filter((d) => d.severity === 'error');
    if (errs.length) { status(`The circuit cannot be simulated: ${errs.map((d) => d.message).join('; ')}`, true); stopSim(); return; }
    stopTicks();
    sim = makeSim();
    saidServo = 0; seen = performance.now();
    recordCircuit(sim, steps = tryOps(null));   // (its steps, as live sharing sends them, #4244)
    runSim();
    // (a clock source flips its level every half period, in real time; the simulated time moves on by as much; held
    // while the circuit is not seen, its time standing still, and on again with no burst of ticks, #5276)
    // (a circuit that keeps time: its clocks flipped at their own instants of it, core/circuit-clocks.js, one timer moving
    // them on, so that an oscilloscope reads their frequency on a slow computer too, #11090)
    clocks = timed() ? clocksOf(M().parts, sim.time) : [];
    ticks = clocks.length ? [intervalWhileSeen(root, Math.min(50, ...clocks.map((c) => c.half / 1e6)), () => { if (!sim || destroyed()) return; catchUp(); runSim(); })]
      : M().parts.filter((p) => p.type === 'clock').map((p) => intervalWhileSeen(root, 500 / (p.hz || 1), () => {
        if (!sim || destroyed()) return;
        sim.advance(5e8 / (p.hz || 1));
        setInput(p.id, !sim.inputs()[p.id]);
      }));
    // (an oscilloscope's screen, #5383: in real time, twenty times a second)
    // (an analog circuit's own steps redraw it already)
    if (rec.scopes.length && !sim.analog && !clocks.length) ticks.push(intervalWhileSeen(root, 50, () => { if (!sim || destroyed()) return; catchUp(); render(); }));
  }
  // the bench run whole, on its drawing (#7785): its run prepared (compiled, its worker started), then shown
  async function startBench(b) {
    if (starting) return;
    stopTicks(); stopBench(); sim = null; rec = null; render();
    // (its oscilloscopes, #8799: their samples the run's, sent with each of its states; their views this page's)
    const scopes = createScopeRecorder(M());
    starting = true;
    let r = null;
    try { r = await (await import('./circuit-try-bench.js')).startBenchTry({ path: b.path, root, render, model: M, single: b.single ? b.system : null, scopes }); } finally { starting = false; }
    if (!r) { render(); return; }
    if (destroyed()) { r.stop(); return; }
    bench = r; sim = r.sim; detents = {};
    rec = scopes; views = viewsOf(rec);
    if (following) followBench();
    render();
  }
  function stopBench() { if (bench) import('./circuit-try-terminal.js').then((m) => m.closeLine()); bench?.stop(); bench = null; }
  /** A board's switch or button (`res`, its index `k`) on or off on the bench's run (#7785). */
  function boardInput(id, res, k, on, opts) { if (!bench) return; sim.board(id, res, k, on, opts); render(); }
  function boardNudge(id, res, dir) { if (!bench) return; sim.nudge(id, res, dir); render(); }
  function boardTurn(id, dir) { if (!bench) return; sim.turn(id, dir); render(); }   // (a board's knob, #8496)
  function boardPower(id, on) { if (!bench) return; sim.power(id, on); render(); }   // (a board's power switch, #8504)
  // (a Terminal's screen clicked: a line typed over it, sent to the run; web/js/circuit-try-terminal.js)
  function terminalLine(id, screen) { if (!bench) return; const s = sim; import('./circuit-try-terminal.js').then((m) => m.typeLine(root, screen, (line) => s.type(id, line))); }
  function stopTicks() { for (const t of ticks) t.stop(); ticks = []; clocks = []; clearTimeout(wakeTimer); wakeTimer = null; }
  // (a device that keeps time, #5456: an ultrasonic sensor, a motion sensor (#5463), a DHT (#5470), a stepper motor
  // (#5476); the simulated time follows the real one, at most a second at a time, so that a trigger pressed by hand lasts
  // what it lasted; its wake-ups reached in real time)
  // (an analog circuit, its capacitors charging, #5382; an oscilloscope's, #5383)
  const timed = () => M().parts.some((p) => ['hc-sr04', 'hc-sr501', 'dht11', 'dht22', 'stepper-28byj48', 'oscilloscope'].includes(p.type)) || isAnalogCircuit(M());
  function catchUp() {
    // (an analog circuit, an oscilloscope, a clock: a tenth of a second at a time, slower than real time rather than falling
    // behind; a clock's circuit not seen: its time standing still, #5276)
    const t = performance.now(), ns = Math.min(sim?.analog || rec?.scopes.length || clocks.length ? 1e8 : 1e9, Math.round((t - seen) * 1e6));
    seen = t;
    if (ns > 0 && timed() && !(clocks.length && ticks[0]?.held())) advanceClocked(sim, clocks, ns, sayRun);
  }
  function pumpWakes() {
    clearTimeout(wakeTimer); wakeTimer = null;
    const at = sim?.nextWake();
    if (at == null) return;
    // (an analog circuit's steps, #5382: in real time, a frame at a time)
    if (sim.analog) { wakeTimer = setTimeout(() => { wakeTimer = null; if (!sim || destroyed()) return; catchUp(); runSim(); }, Math.min(40, Math.max(1, (at - sim.time) / 1e6))); return; }
    wakeTimer = setTimeout(() => { wakeTimer = null; if (!sim || destroyed()) return; seen = performance.now(); advanceClocked(sim, clocks, Math.max(0, at - sim.time), sayRun); runSim(); }, Math.max(1, (at - sim.time) / 1e6));
  }
  // a rotary encoder turned a detent (`dir` 1 clockwise, -1 anticlockwise, #5451): its quadrature a quarter at a time, the
  // simulated time moving on between them, its knob's detents counted
  function turn(id, dir) {
    // (on the bench's run, its quadrature a quarter every 5 ms, as the System Emulator's)
    if (bench) { encoderTurn(dir).forEach(([a, q], k) => setTimeout(() => { sim?.set(id, a, 0); sim?.set(id, q, 1); }, k * 5)); detents[id] = (detents[id] ?? 0) + dir; render(); return; }
    for (const [a, b] of encoderTurn(dir)) { sim.set(id, a, 0); sim.set(id, b, 1); sim.advance(ENCODER_STEP_NS); }
    detents[id] = (detents[id] ?? 0) + dir;
    runSim();
  }
  // one of a part's inputs set while trying it, then run
  function setInput(id, v, index = 0) { if (bench) { sim.set(id, v, index); render(); return; } catchUp(); sim.set(id, v, index); runSim(); }
  function sayRun(r) { for (const line of runMessages(sim, r)) status(line.replace(/^(ERROR|WARNING): /, ''), true); }
  function runSim() {
    if (bench) { render(); return; }
    sayRun(sim.run());
    // (a servo's pulses that are no servo's, #5347: once each)
    const ws = sim.servoWarnings();
    for (const w of ws.slice(saidServo)) status(w, true);
    saidServo = ws.length;
    pumpWakes();
    render();
  }
  function stopSim() { stopTicks(); stopBench(); sim = null; steps = null; detents = {}; render(); }
  // (shared live, #4244, web/js/collab-try.js: the owner's Try it as its steps, replayed by its follower, its own clocks
  // stopped: the owner's ticks are among them)
  function tryState() {
    if (bench) return { kind: 'bench', ...sim.shared(), detents: { ...detents } };   // (the bench's run, #8478)
    if (!sim || !steps) return null;
    const lv = (v) => (Array.isArray(v) ? v.map((x) => (x ? '1' : '0')).join('') : v ? '1' : '0');
    return { kind: 'circ', sum: { state: null, steps: steps.n, inputs: Object.fromEntries(Object.entries(sim.inputs()).slice(0, 64).map(([k, v]) => [k, lv(v)])), outputs: sim.outputs() }, ...steps.wire() };
  }
  function setTryState(o, applied) {
    if (!o) { following = null; if (sim || bench) stopSim(); return null; }
    // (the bench's run, #8478: this bench's own started once, the owner's run put on it as it goes)
    if (o.kind === 'bench' || bench) {
      following = o.kind === 'bench' ? o : null;
      if (bench) { if (following) followBench(); } else if (following && !starting) { const b = benchHere(); if (b) startBench(b); }
      return null;
    }
    if (!sim) startSim();
    if (!sim) return null;
    stopTicks();
    const plan = replayPlan(applied, o);
    if (plan.restart) recordCircuit(sim = makeSim(), steps = tryOps(null));
    replayCircuit(sim, plan.ops);
    adoptOps(steps, o);
    runSim();
    return plan;
  }
  // the owner's bench run put on this one: its run, rate and inputs, then its circuit's encoders' turns
  function followBench() {
    sim.follow(following);
    for (const [id, n] of Object.entries(following.detents).filter(([id]) => M().parts.some((p) => p.id === id))) for (let d = n - (detents[id] ?? 0), i = 0; d && i < 100; d -= Math.sign(d), i++) turn(id, Math.sign(d));
    render();
  }
  function toggleSim() { if (sim || bench) stopSim(); else { startSim(); if (sim) sayBoards(); } }
  // (a bench's boards and devices' chips are not run by Try it, #7550: their designs and programs run in Emulate Bench; said
  // once as it starts, their names)
  function sayBoards() { const note = boardsNote(M()); if (note) status(note); }
  // an oscilloscope while trying it (#5383): each one's screen now
  function scopes() {
    if (!sim || !rec) return null;
    return Object.fromEntries(rec.scopes.map((s) => [s.id, { ...views[s.id], screen: rec.screen(s.id, views[s.id].settings, sim.time * 1e-9) }]));
  }
  // a knob of its (its time base, its scale, its trigger's source, edge, level and mode), or a click on its screen (a cursor)
  function scopeInput(id, input, at = 0) {
    const v = views[id];
    if (!v) return;
    if (input === 'scope-screen') v.cursors = [...(v.cursors.length >= 2 ? [] : v.cursors), Math.min(1, Math.max(0, at)) * v.settings.tdiv * 10];
    else { if (turnKnob(v.settings, input)) v.cursors = []; rec.rearm(id); }
    render();
  }


  // the run so far simulated again by ngspice (#5386, the local server's: server/ngspice-routes.js), one way: its lines in
  // the console, as try_it's (core/circuit-spice.js spiceReadings)
  let spicing = false;
  async function ngspice() {
    if (!sim?.analog || !opts.ngspice || spicing) return;
    const at = sim, base = M().name || 'circuit';
    let n;
    try { n = spiceNetlist(at.spiceRecord(), { title: base }); } catch (e) { status(`ngspice: ${e.message}`, true); return; }
    spicing = true;
    status(`ngspice: running ${base}'s ${n.tstop >= 1 ? `${+n.tstop.toPrecision(3)} s` : `${+(n.tstop * 1e3).toPrecision(3)} ms`}…`);
    try {
      const r = await opts.ngspice(n.text);
      for (const l of r.said ?? []) status(l);
      for (const w of [...n.warnings, ...[...new Set(r.errors ?? [])].map((e) => `ngspice: ${e}`)]) status(w, true);
      for (const l of spiceReadings(M(), at, readSpiceResult(r.result, n.nodes)).lines) status(l);
    } catch (e) { status(`ngspice: ${e.message}`, true); } finally { spicing = false; }
  }

  return { sim: () => sim, ngspice, startSim, stopSim, stopTicks: () => { stopTicks(); stopBench(); }, setInput, boardInput, boardNudge, boardTurn, boardPower, terminalLine, runSim, tryState, setTryState, toggleSim, turn, detents: () => (sim ? detents : null), scopes, scopeInput };
}
