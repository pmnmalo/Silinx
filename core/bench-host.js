// Silinx - a System's run at the other end of a message port (#4701): in a Web Worker, where the compiled
// engine may make its code (the page's Content-Security-Policy runs no eval), as the Board Emulator's engine runs
// (core/emulate-remote.js). The page reads what the run needs (core/bench-run.js systemInputs: the plan, the FPGA nodes'
// netlists, the firmware) and drives the run by messages; the host builds it (systemFromInputs) and answers each with
// the run as it is then (systemReport).
//
// The messages, page -> host: init { system, inputs, emulate, stimulus, esp32, jspi, wasm, rp2040 } (esp32: an ESP32's back end forced, #5658; jspi: where its JSPI build is, the page's address of it, #7784; wasm, rp2040: where its Worker's MicroPython and a Pico's firmware are, #8559, #8560) (its stimulus file's, #5581: core/bench-stimulus.js), run { id, until, vga, budget } (ps; budget: ms of the engine's time a run stops at, short of until, the page's Try it's RUN_MS, #8523; vga: an FPGA board's VGA frame too), baud { node, baud } (an FPGA board's serial port's, #8051), send { node, bytes } (a
// terminal's line), set { node, pin, value } (a board's switch or button, a circuit's, #5322, a processor board's header pin, #5885: the System Emulator's), sequence { node, steps: [{ dt, pin, level }] } (an FPGA board's levels in time after its last sequence: its rotary encoder's turn, its serial port's RX, #8051 phase 3c), power { id, node, on } (an FPGA board's power switch, answered by power { id, node, on, restarted }), watch / scope { node, sigs: [{ path, net, w }] } (an FPGA's Watch's signals, its oscilloscope's channels: each state's looks { node: { values, waves } }, #8051 phase 3d), xadc { id, node, inst, what, value } (an XADC's input, answered by xadc { id, error }), resume { id, mode, step, line } (#6565, #6609: a step, Run to Cursor), pause { id } (#6609), grade { id, request, jspi, wasm, rp2040 } (a run test of an exercise's bench, core/grade-bench-run.js runBenchTest's, #7894, answered by graded { id, result }), waves { id }; host ->
// page: ready { nodes, wires, terminals, boards, engines } (engines: an ESP32's back end, { id: 'jspi' | 'worker' }, #5658; a Pico 2's { backend, name }, #6644) or failed { error }, state { id, report (what is new since the last state, #6247: core/bench-report-delta.js), finished, stopped (a processor at a breakpoint, #6565), boards }, waves
// { id, design } (core/bench-waves.js), error { id, message }. emulate: the boards emulated too (core/bench-emu.js,
// #5212): `ready`'s boards, each state's what they show since the last.
//
// Isomorphic ES module, no DOM.
import { systemFromInputs, systemReport, loadEngines, disposeSystem } from './bench-run.js';
import { reportState } from './bench-report-delta.js';
import { recordNodes, systemWaves } from './bench-waves.js';
import { setTriggers, triggerSignals } from './bench-trigger.js';
import { wireFrames } from './bench-build.js';
import { esp32Engines, setEsp32JspiBase, setEsp32WasmBase } from './bench-sim-esp32.js';
import { setRp2040Base } from './bench-sim-rp2040.js';
import { engineOf } from './bench-contract.js';
import { loadBoardIo } from './circuit-boards.js';
import { emulationBoards, withBoards, watchBoards, boardStates, setBoardInput } from './bench-emu.js';
import { setsControls, stimulusSteps, runSteps } from './bench-stimulus.js';
import { sequenceInputs, setPower } from './bench-emu-fpga-io.js';
import { watchValues, scopeWaves, setXadc } from './bench-emu-watch.js';
import { matchInWorker } from './pattern-worker.js';
import { realLagText } from './bench-real.js';
import { RealTimeClock } from './bench-realtime.js';

// (#10577) an Emulate run's changes kept for each link, the last of them: its reports read those new since the last alone;
// not an SPI or I²C link's, decoded from the run's start for its warnings
const KEEP = 50_000;

/** The host: a System's run driven by the messages of `port` (a worker's self, a MessagePort). */
export function hostSystemRun(port) {
  let run = null, name = 'system', boards = null, shown = 0, prev = {}, steps = [], since = reportState(), seqEnd = {}, looks = {}, clock = null, buses = null;
  const real = new Map(), qemus = new Set();   // (its real boards' engines, their ports the page's, #9248; those in a QEMU, #9773)
  const post = m => port.postMessage(m), tell = (node, m) => post({ type: 'tell', node, tell: m });
  const fpgaBoard = node => { const b = boards?.find(x => x.id === node && x.wiring); if (!b) throw new Error(`no FPGA board '${node}'`); return b; };
  const handle = {
    init({ system, inputs, emulate = false, stimulus = null, triggers = [] }) {
      disposeSystem(run);   // (the last run's resources: an ESP32's Worker, #5495)
      // (a stimulus that sets a board's controls: the boards emulated, #5581)
      boards = emulate || setsControls(stimulus) ? emulationBoards(system, inputs) : null;
      // (a real board's channel: its port the page's, its bytes messages both ways; a QEMU's, the local server's (#9773), told
      // too to wait or go on, held with the bench, and what is taken of it)
      real.clear(); qemus.clear();
      clock = inputs.plan?.real?.length ? new RealTimeClock() : null;
      const channel = ({ id: node, qemu }) => ({ write: bytes => post({ type: 'real', node, bytes }), close() {}, join(engine) { real.set(node, engine); if (qemu) qemus.add(node); },
        ...(qemu ? { flow: on => tell(node, { flow: on }), hold: on => tell(node, { hold: on }) } : {}) });
      const channels = Object.fromEntries((inputs.plan?.real ?? []).map(x => [x.id, channel(x)]));
      const r = systemFromInputs(system, boards ? withBoards(inputs, boards) : inputs, { record: !emulate, real: channels, clock });   // (a Simulate run's FPGA nodes' every output, #6651)
      if (r.error) { run = null; post({ type: 'failed', error: r.error }); return; }
      try { steps = stimulus ? stimulusSteps(stimulus, { boards: boards || [], terminals: [...r.terminals.keys()], nodes: r.sim.nodes }) : []; }
      catch (e) { run = null; post({ type: 'failed', error: `its stimulus file: ${e.message}` }); return; }
      run = r; buses = emulate ? new Set(r.wires.filter(w => w.kind === 'spi' || w.kind === 'i2c').map(w => w.name)) : null; name = system.name; shown = 0; prev = {}; since = reportState(); seqEnd = {}; looks = {};
      if (boards) watchBoards(r.sim, boards);
      // (a Simulate run, which ends: its processors' and its FPGA nodes' pins recorded, each once in its waves, #6550, #6651;
      // an Emulate run has no end)
      // (and its triggers, #5497, on the pins recorded)
      if (!emulate) { recordNodes(r.sim, system); setTriggers(r, triggers); }
      // (an Emulate run, in real time: its processors not run instruction by instruction for a call stack it never
      // shows, #6609)
      // (nor their inputs kept for a state nobody saves, #10577)
      else for (const a of r.sim.nodes.values()) { const d = engineOf(a)?.dbg; if (d) d.track = false; (a.unkept ? a : a.node)?.unkept?.(); }
      post({ type: 'ready', nodes: [...r.sim.nodes.keys()], wires: r.wires, terminals: [...r.terminals.keys()], engines: esp32Engines(r.sim), signals: emulate ? null : triggerSignals(r),
        fidelity: Object.fromEntries([...r.sim.nodes].map(([id, a]) => [id, a.fidelity ?? []])),   // (what each device's engine leaves out, #5499)
        boards: boards && boards.map(b => (b.kind === 'circuit' ? { id: b.id, kind: b.kind, inputs: b.inputs, outputs: [] }
          : { id: b.id, kind: b.kind, board: b.kind === 'fpga' ? b.board.board.id : b.board.id, variant: b.board.variant?.id ?? null, inputs: b.inputs ?? [], outputs: b.outputs })) });
    },
    async run({ id, until, vga = false, budget = null }) {
      if (!run) throw new Error('no bench: init first');
      // (its stimulus's steps due on the way, #5581; awaited: an ESP32 on JSPI, #5658); its engine's time, the page's pace (#8502)
      // (the page's Try it's at most about `budget` ms of it: a run asked for while its engine idled, cheap then, cut short
      // once it is busy, #8523)
      const t0 = performance.now(), f = await runSteps(run, steps, until, Number.isFinite(budget) && budget > 0 ? { deadline: t0 + budget } : {}), ms = performance.now() - t0;
      // (an FPGA board's LCD and serial port too, #8051; its VGA monitor's frame when the page asks it: shown, #8051 phase 3a)
      const shows = boards ? (prev = boardStates(run.sim, boards, shown, run.sim.now, prev, { more: true, vga })) : undefined;
      // (each FPGA's watched signals' values, its oscilloscope's channels since the last state, #8051 phase 3d)
      const looked = Object.entries(looks).map(([node, l]) => [node, { values: watchValues(run.sim, node, l.watch ?? []), waves: scopeWaves(run.sim, node, l.scope ?? [], shown) }]);
      shown = run.sim.now;
      // (what is new since the last state alone, #6247: web/js/bench-remote.js merges it)
      const report = systemReport(run, { since });
      if (buses) run.sim.forget(KEEP, buses);
      post({ type: 'state', id, report, finished: f.finished, stopped: f.stopped ?? null, boards: shows, ms, ...(clock ? { lag: realLagText(run.sim.nodes) } : {}),
        ...(looked.length ? { looks: Object.fromEntries(looked) } : {}) });
    },
    set({ node, pin, value }) {
      const b = boards?.find(x => x.id === node);
      // (a processor board's header pin too, #5885)
      if (!b) throw new Error(`no board of an FPGA, a circuit or a processor board '${node}'`);
      setBoardInput(run.sim, b, pin, value);
    },
    // (an FPGA board's levels in time, its rotary encoder's turn, the line typed to its serial port, #8051 phase 3c:
    // after its last sequence)
    sequence({ node, steps: s }) { seqEnd[node] = sequenceInputs(run.sim, fpgaBoard(node), s, seqEnd[node] ?? 0); },
    // (an FPGA board's power switch, #8051 phase 3c: `power` { node, restarted } said back)
    // (an FPGA's design looked into, #8051 phase 3d: its Watch's signals, its oscilloscope's channels; an XADC input set)
    watch({ node, sigs }) { fpgaBoard(node); (looks[node] ??= {}).watch = sigs; },
    scope({ node, sigs }) { fpgaBoard(node); (looks[node] ??= {}).scope = sigs; },
    xadc({ id, node, inst = '', what, value }) {
      try { setXadc(run.sim, fpgaBoard(node).id, inst, what, value); post({ type: 'xadc', id, error: null }); } catch (e) { post({ type: 'xadc', id, error: e.message }); }
    },
    power({ id, node, on }) { post({ type: 'power', id, node, on: !!on, restarted: setPower(run.sim, fpgaBoard(node), !!on) }); },
    // (a processor stopped at a breakpoint on again, or one instruction of it then stopped, #6565)
    resume({ id, mode, step = false, line = null }) { const r = run?.sim.resume({ mode, step, line }); post({ type: 'resumed', id, error: r?.error ?? null }); },
    // (its triggers changed, #5497: from now on)
    triggers({ id, list }) { if (run) setTriggers(run, list); post({ type: 'triggered', id }); },
    // (Pause, #6609: a processor stopped before its next instruction, in the run's next window)
    // (a breakpoint by address, this run's, #4690)
    breakAt({ id, node, addr, on }) { post({ type: 'brokeAt', id, error: run?.sim.breakAt(node, addr, on)?.error ?? null }); },
    pause({ id }) { post({ type: 'paused', id, node: run?.sim.pause() ?? null }); },
    // (the run paused: its real boards' wall clock held, #9248, and its QEMUs, #9773)
    hold() { clock?.hold(); for (const e of real.values()) e.hold(); },
    // (an FPGA board's serial terminal's baud rate, #8051 phase 3a: its decoder's)
    baud({ node, baud }) { engineOf(run?.sim.nodes.get(node))?.board?.setBaud?.(baud); },
    send({ node, bytes }) {
      const t = run?.terminals.get(node);
      if (!t) throw new Error(`no terminal '${node}'`);
      t.send(bytes);
    },
    // (a run test of an exercise's bench, graded or filled, #7894: a run of its own, its patterns tried in a Worker; loaded when asked)
    async grade({ id, request }) {
      const { runBenchTest } = await import('./grade-bench-run.js');
      post({ type: 'graded', id, result: await runBenchTest(request, { matches: matchInWorker }) });
    },
    // (a Zynq program's function compared in the PS and in the PL, #9246: loaded when asked)
    async calls({ id, request }) {
      const { runCalls } = await import('./zynq-pl-calls.js');
      post({ type: 'called', id, result: runCalls(request) });
    },
    waves({ id }) {
      if (!run) throw new Error('no bench: init first');
      post({ type: 'waves', id, design: systemWaves(run.sim, { name, frames: wireFrames(run.wires) }).design, now: run.sim.now });
    },
  };
  const dispatch = m => {
    const fail = err => post({ type: 'error', id: m.id, message: err.message });
    try { const r = handle[m.type]?.(m); return r?.then ? r.then(null, fail) : null; } catch (err) { fail(err); return null; }
  };
  // (a System's microcontrollers' engines loaded before its init, the messages after it waiting for them: a Pico's
  // rp2040js and firmware, #5494; a run that is awaited, an ESP32's on JSPI, #5658, holds the messages after it; the FPGA
  // boards' I/O pins first, their table read, #8992)
  let gate = loadBoardIo().then(() => null, (err) => err.message);
  const onMessage = e => {
    const m = e.data;
    // (a real board's bytes, its port gone: at once, not after the run they are for, #9248)
    // (what a QEMU sent said taken once its device has it, after what that made it say: the server sends no more than its
    // window before)
    if (m.type === 'heard') { real.get(m.node)?.receive(m.bytes); if (qemus.has(m.node)) tell(m.node, { took: m.bytes.length }); return; }
    if (m.type === 'unread') { real.get(m.node)?.missed(m.bytes); return; }
    if (m.type === 'gone') { real.get(m.node)?.end(m.why); return; }
    const starts = m.type === 'init' || m.type === 'grade';
    if (starts && m.jspi) setEsp32JspiBase(m.jspi);   // (#7784)
    // (the page's addresses of the ESP32's MicroPython and the Pico's firmware, #8559, #8560: a Blob's resolves no path)
    if (starts && 'wasm' in m) setEsp32WasmBase(m.wasm);
    if (starts && 'rp2040' in m) setRp2040Base(m.rp2040);
    if (m.type === 'init') gate = (gate || Promise.resolve()).then(() => loadEngines(m.system, { esp32: m.esp32 ?? null })).then(() => null, err => err.message);
    if (!gate) { const r = dispatch(m); if (r) gate = r.then(() => null); return; }
    gate = gate.then(async failed => {
      if (m.type === 'init' && failed) { run = null; post({ type: 'failed', error: failed }); return failed; }
      await dispatch(m);
      return null;
    });
  };
  if (port.addEventListener) { port.addEventListener('message', onMessage); port.start?.(); } else port.onmessage = onMessage;
}
