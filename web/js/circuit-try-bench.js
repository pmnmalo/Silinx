// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The bench's Try it on its own drawing (#7785, its decision 1: the bench's Try it runs on the bench as every drawing's
// does): the whole bench run as Emulate Bench runs it (its devices, its devices' chips and its sub-circuits, one scheduler,
// in its Web Worker: web/js/bench-emu-view.js mountSystemEmulator, its run's engine and pace; the Try it
// Properties' devices and models, web/js/bench-emu-open.js prepareBenchRun), what it shows painted on the bench's
// drawing: its parts as Try it shows them (the run's circuit node's lamps, displays, inputs), each board's own LEDs,
// digits, switches and buttons on its drawing (web/js/circuit-draw-board.js), its time and its load in the status line,
// its messages in the console (Try it: bench). Its face is the circuit editor's simulation's (core/circuit-sim.js's,
// what web/js/circuit-editor.js draws from and web/js/circuit-try-input.js sets), its inputs set in the run. Loaded when
// the bench's Try it starts (web/js/circuit-try.js).
import { S, findDoc } from './app.js';
import { api } from './api.js';
import { uiLog, logError } from './console.js';
import { filesState } from './state-files.js';
import { partDefOf, sensePin } from '/core/circuit-parts.js';
import { emulateNodesOf } from '/core/bench-alone.js';
import { MODEL_NAMES } from '/core/bench-models.js';
import { BENCH_PATH } from '/core/bench-doc.js';
import { MICROBIT_BUTTONS } from './emulator-microbit-art.js';
import { singleBenchSystem, bareChipRefusal } from '/core/project-bench-model.js';
import { knobSteps } from '/core/bench-emu-fpga-io.js';
import { createSensed } from '/core/bench-sensed.js';
import { fpgaNotes } from '/core/fpga-note.js';
import { lampOutputs } from '/core/circuit-io.js';
import { touchStrips } from './circuit-try-touch.js';

/** The run's name in the console, as the MCP's try_it says it: the bench's, or the device's whose own Try it it is (#10766). */
const BENCH_RUN = 'Try it: bench';
const runNameOf = (choice) => (choice?.device ? `Try it: ${choice.device}` : BENCH_RUN);

/**
 * The bench at `path` tried on its own drawing (`root` the editor's: the run held while it is not seen; `render()` its drawing
 * again; `model()` its circuit): its run, { sim (the circuit editor's simulation's face), stop() }, or null (said in the
 * console). Its drawings saved first, its microcontrollers' firmware built first, as Emulate Bench's. `scopes`: its
 * oscilloscopes' recorder (core/circuit-scope.js createScopeRecorder: feed, clear), given their samples as the run sends them.
 */
export async function startBenchTry({ path, root, render, model, single = null, scopes = null }) {
  // (a device's own Try it, #8372: the devices it asked for and their models, else the Try it Properties')
  const choice = asked, run = runNameOf(choice);
  asked = null;
  const { savedFirst, checkedModules, withOwnPins } = await import('./try-it.js');
  const { shownSystem } = await import('./design-bench.js');
  const { designNow } = await import('./bench-emu-open.js');
  // (what Try it itself changes of the design first, its documents saved, its drawings' code made (#8051 phase 4): an edit of
  // the bench it saved after it took the design was a change, run again at once, the switches moved meanwhile lost, #10135)
  // (once: a device's Try it did before it asked, #8455)
  if (!choice?.checked && !await savedFirst()) return null;
  // (the design as run, taken before the run reads it, its pins too: a change saved meanwhile runs again, #8177, #8456;
  // its constraints read first, as runAgain's `now()` is: ones Try it regenerated just before, #3742, are not a change, #8792)
  await settled();
  const ran = designNow();
  // (a single FPGA project's bench: its own System, `single`, its board's node the project's device; every node runs)
  const s = single ? { file: path, system: await withOwnPins(single) } : shownSystem();
  if (!s?.system) { logError(`${run}: ${s ? `${s.file} is not read` : 'the project has no bench of devices'}`); return null; }
  const nodes = choice?.nodes ?? (single ? null : emulateNodesOf(S.project, s.system));
  // (then each FPGA that runs checked)
  if (!choice?.checked && !await checkedModules(s.system.nodes.filter((n) => !nodes || nodes.includes(n.id)))) return null;
  const pj = S.project?.name;
  // (a lone FPGA's model, #8118: the one asked for, else its Try it Properties'; its change of the design said, as a device's)
  const models = single ? (await import('./try-own-model.js')).ownModelsOn(s.system, choice?.model ?? null) : choice?.models ?? null;
  const netlist = single ? MODEL_NAMES[Object.values(models)[0]] ?? null : choice?.netlist ?? null;
  const R = await (await import('./bench-emu-open.js')).prepareBenchRun(s.file, single ? () => s.system : null, { nodes, models, as: 'Try it', name: choice?.device ? run : null, reopen: false, own: !!single });
  if (!R || S.project?.name !== pj) return null;
  const { mountSystemEmulator, statusPace } = await import('./bench-emu-view.js');
  // (each FPGA's clock and what the run does not show, said once, its first run, #8496: core/fpga-note.js)
  let noted = false;
  const prepare = async (x, o) => {
    const r = await R.prepare(x, o);
    if (!noted && r && !r.error) { noted = true; for (const line of fpgaNotes(r.system ?? x, r.inputs)) uiLog(`${run}: ${line}`, 'info'); }
    return r;
  };
  const v = mountSystemEmulator({ system: () => R.system(), prepare: (x, o) => prepare(x, o), models: () => R.models(),   // (o: each FPGA's engine and timing divider, #8462)
    onMessage: (text, level) => uiLog(text, level), name: run, seen: root, onFrame: () => { render(); strips(); }, onRestart: () => { face?.reset(); scopes?.clear(); },
    // (its oscilloscopes' samples, each state's, recorded where their screens are drawn, #8799)
    onState: (st) => { const d = st.boards?.[id()]?.scopes; if (d) scopes?.feed(d); },
    // (Run to Cursor's line, #8372 phase 3: the cursor's of the file's editor, when it is open, as the System Emulator's)
    cursor: (file) => { const c = findDoc(`file:${file}`)?.editor?.getCursor?.(); return c ? c.line + 1 : null; },
    // (a terminal its drawing shows, a Terminal part's (its label its node), not among the panels', #8372 phase 4)
    drawn: (node) => model().parts.some((p) => (p.label || p.id) === node) });
  // (its circuit node: the bench's)
  const id = () => R.system().nodes.find((n) => n.circuit === path)?.id;
  // (its pins read again for each run again: a single project's, its constraints', #8456)
  const stopAgain = runAgain(v, { run, netlist, ran, now: designNow, refresh: single ? async () => { s.system = await withOwnPins(single); } : null });
  const kept = keepForReload(path, choice?.reopen ? `bench-${choice.reopen}` : `${BENCH_REOPEN}${path}`);   // (a device's: bench-try:…)
  const face = benchFace(v, model, id, render, statusPace());
  // (a phone's strip of each FPGA board's switches and buttons, in its box, #8520: brought up to the run's state on every
  // frame and on every input set, the drawing's or its own, paused too)
  const strips = () => { if (face) touchStrips({ boxes: v.panels()[0], root, model, face, wiring: (node) => v.boards().find((b) => b.id === node)?.inputs, render }); };
  const board = face.board;
  face.board = function (...a) { board.apply(this, a); strips(); };
  const shown = boardShown(path);
  return { sim: face, stop: () => { stopAgain(); kept(); shown(); v.destroy(); } };
}

// (its drawing a board running while it runs, as Try it's view was, web/js/tasks.js isBoardRun: on a narrow screen Design's
// side panel folded for it, shown again once it stops, #5299, #8503) Returns what takes it away.
function boardShown(path) {
  const d = findDoc(`circ:${path}`), say = () => dispatchEvent(new Event('silinx:board-run'));
  if (!d) return () => {};
  d.boardRun = true; say();
  return () => { delete d.boardRun; say(); };
}

/** The bench's own Try it's key in the view kept for a reload (web/js/view-state.js; a device's: web/js/try-it.js reopenKey). */
export const BENCH_REOPEN = 'trybench:';

// (the bench's document's key in the view kept for a reload while its Try it runs: `key`, a reload runs it again, as the
// old Try it view's did, #163, #8135; its drawing's own again once it stops) Returns what puts it back.
function keepForReload(path, key) {
  const d = findDoc(`circ:${path}`), save = () => import('./view-state.js').then((m) => m.saveViewState());
  if (!d) return () => {};
  d.reopen = key; save();
  return () => { if (d.reopen === key) { delete d.reopen; save(); } };
}

// the project as it is read, before its design is taken (designNow): a reload under way has its sources read and its
// drawings' code not made yet, which a run taken then saw as a change later, run again with its held buttons let go
// (#9537); then its constraints read. A reload that failed is no reason not to run.
async function settled() {
  await (await import('./project.js')).currentProject().catch(() => {});
  await (await import('./processes.js')).loadUcfText();
}

// the bench's run `v` run again when the design changes (#8051 phase 4, as a device's Try it: a source saved, a drawing, its
// pins, #8456): its devices compiled again, the bench's drawing as it is, `refresh()` first (its pins read again); `now()`
// the design as it is (bench-emu-open.js designNow, the constraints read again first), `ran` as it runs; a `netlist`
// model's (a device's Try it on its Post-Synthesis… model, #8372) said instead, as the Board Emulator's; the design checked once
// as it starts too (#8405); what stops it
function runAgain(v, { run, netlist = null, ran, now, refresh = null }) {
  let soon = null, said = false, stopped = false;
  const changed = () => {
    clearTimeout(soon);
    soon = setTimeout(async () => {
      await settled();
      if (stopped || now() === ran) return;
      if (netlist) {
        if (!said) { said = true; uiLog(`WARNING: ${run}: the design changed — the ${netlist} model tried is the one before; try it again to update it.`, 'warn'); }
        return;
      }
      ran = now();
      uiLog(`${run}: the design changed: run again.`);
      await refresh?.();
      if (!stopped) v.restart();
    }, 800);
  };
  addEventListener('silinx:design-changed', changed);
  // (a change saved while the run was prepared, its event fired before anyone listened: run again at once, #8405)
  changed();
  return () => { stopped = true; clearTimeout(soon); removeEventListener('silinx:design-changed', changed); };
}

// the circuit editor's simulation's face of the run `v` (`model()` the bench's circuit, `id()` its node's): what it draws
// and sets
function benchFace(v, model, id, render = () => {}, pace = (now, fn) => fn()) {
  let shown = 0;   // (its time as the status line shows it)
  const ins = {};   // (each board's switches and buttons as set, { node: { sw0: true } })
  const own = { boards: {}, sets: {} };   // (the same, and its own parts' inputs, as a shared project's followers get them, #8478)
  const presses = {};   // (each FPGA button's presses counted: a let go's hold ended shows it up unless pressed again since, #8457)
  const knobs = {};   // (each board's knob's detents turned, its mark's angle, #8496)
  const nudged = {};   // (each board's analog part's value as its last − or + set it in this run, #10746)
  const sensed = createSensed();   // (what its parts sense, as set in this run, #9270)
  const boards = () => v.boards();
  const bench = () => boards().find((b) => b.id === id());
  const mine = () => { const b = bench(); return b ? v.state()?.boards?.[b.id] ?? null : null; };
  const of = (k) => () => mine()?.[k] ?? null, sensing = (k) => () => sensed.over(of(k)());   // (a sensor's state, its value as set)
  // (a part's input's pin in the run: a DIP switch's lever, a keypad's key, `DIP1:2`; a switch's, its id)
  const pinFor = (id, index) => { const xs = bench()?.inputs.filter((x) => x.part === id) ?? []; return (xs.find((x) => x.index === index) ?? xs[0])?.pin ?? id; };
  const set = (pin, value) => { const b = bench(); if (b) v.set(b.id, pin, value); };
  const part = (id) => model().parts.find((p) => p.id === id);
  return {
    get time() { return Math.round((v.state()?.now ?? 0) / 1000); },
    /** Its time (ns) as the status line shows it: rewritten twice a second at most while it runs, at once paused (the
     *  Board Emulator's #1106, #8135: every frame, its figures changed too fast to be read). */
    get shownTime() { const t = this.time; pace(!v.running(), () => { shown = t; }); return shown; },
    analog: false,
    inputs: () => mine()?.inputs ?? {},
    /** Its lamps' levels, as a circuit's Try it says its outputs (#11163). */
    outputs: () => lampOutputs(model().parts, mine()?.leds),
    /** A board's header pin's level (its part `id`'s pin `n`, by its name: GPIO2, GP0, D13), '1' or '0' as its run drives
     *  it (the circuit's levels), null when nothing does, as the old Try it view's header showed it (#8514); a chip's none. */
    pin(id, n) { const p = part(id), name = partDefOf(p)?.pins?.find((q) => q.n === n)?.name, lv = v.state()?.boards?.[p?.label || id]?.pins?.[name]; return lv === 0 || lv === 1 ? String(lv) : null; },
    leds: of('leds'), glow: of('glow'), lcds: of('lcds'), oleds: of('oleds'), sensors: sensing('sensors'), servos: of('servos'), buzzers: of('buzzers'), shields: of('shields'),
    steppers: of('steppers'), sds: of('sds'), sonars: sensing('sonars'), pirs: of('pirs'), dhts: sensing('dhts'), serials: of('serials'),
    meters: () => ({}), lampMeans: () => ({}), pmods: () => null,
    /** What a part senses now: as its last − or + set it in this run, else as saved (#9270). */
    sensed: (id, prop) => sensed.value(part(id), prop),
    set(id, value, index = 0) { own.sets[`${id}|${index}`] = !!value; set(pinFor(id, index), value ? 1 : 0); },
    setTemp(id, t) { if (!mine()) return; sensed.setTemp(id, t); set(id, t); },   // (no run yet, or between two: not set)
    setSensed(id, prop, value) { const p = part(id), x = partDefOf(p)?.sense?.find((y) => y.prop === prop); if (!x || !mine()) return; sensed.set(id, prop, value); set(sensePin(p, x), value); },
    /** A board's switch or button (`res`, its index `k`) on or off, as the Board Emulator's; a microcontroller board's
     *  button by its name (`res`: the Explorer 16/32's S3, #8362), as the System Emulator's. */
    board(id, res, k, on, { atOnce = false } = {}) {
      const p = part(id), node = p?.label || id, b = boards().find((x) => x.id === node), key = `${res}${k}`;
      const x = b?.wiring && b.inputs.find((y) => y.res === res && y.idx === k);
      // (shown as set, a button the design leaves unused too; an FPGA's button let go shown down while the run holds it, #8457)
      const mine = (ins[node] ??= {});
      if (!(x?.kind === 'btn' && !on)) mine[key] = !!on;
      own.boards[JSON.stringify([node, res, k ?? null])] = !!on;
      if (!b?.wiring) {
        // (a button by its name or its pin, held as the System Emulator's: the Explorer's, a LaunchPad's, the Nucleo's B1,
        // #8366; a micro:bit's A and B low while pressed, on a free pin, floating once let go)
        // (a micro:bit's touch logo, touched while held, as the old view's, #8536)
        if (res === 'LOGO' && b?.board?.id === 'microbit-v2') { v.set(node, 'LOGO', on ? 1 : 0); return; }
        const y = b?.inputs.find((x) => (x.kind === 'button' || x.kind === 'btn') && (x.pin === res || x.name === res));
        if (y) v.hold(node, y.pin, !!on);
        const mb = MICROBIT_BUTTONS.find(([name]) => name === res)?.[1];
        if (!y && mb && b?.inputs.some((x) => x.kind === 'pin' && x.pin === mb)) v.set(node, mb, on ? 0 : null);
        return;
      }
      // (pressed 1, let go 0: an active-low button's level the run's, core/bench-emu.js, #8364; a button let go held down
      // until the design has run with it, PRESS_MS of the board's time, as the Board Emulator's, #3109, #5331, #8457)
      if (x?.kind === 'btn') {
        const n = `${node}.${key}`, press = (presses[n] ?? 0) + (on ? 1 : 0);
        if (on) presses[n] = press;
        v.hold(node, x.pin, !!on, { fpga: true, atOnce, released: () => { if (presses[n] === press) { mine[key] = false; render(); } } });
      } else if (x) v.set(node, x.pin, on ? 1 : 0);
    },
    /** A board's rotary encoder turned a detent (`dir` 1 clockwise, -1 anticlockwise, #8496), as the Board Emulator's knob;
     *  a knob its design does not read stays where it is. */
    turn(id, dir) {
      const node = part(id)?.label || id, b = boards().find((x) => x.id === node && x.wiring), pin = (res) => b?.inputs.find((x) => x.res === res)?.pin;
      if (!pin('rot_a') || !pin('rot_b')) return;
      v.sequence(node, knobSteps(dir, pin('rot_a'), pin('rot_b')));   // (core/bench-emu-fpga-io.js: the MCP's rot control's)
      knobs[node] = (knobs[node] ?? 0) + dir;
    },
    /** A board's power switch turned on or off (#8504), as the Board Emulator's: off, the board dark; on, its design
     *  started again (the console saying when the event-driven engine cannot). */
    power(id, on) { const node = part(id)?.label || id; if (boards().some((x) => x.id === node && x.wiring)) v.power(node, !!on); },
    /** A board's analog part (`res`: the Explorer 16/32's R6, its TC1047A, #8362) a step down (dir −1) or up (1): R6 a
     *  twentieth of its travel, the temperature a degree, within their ranges; from where its last click set it, not as the
     *  worker's last state says: a second click before that state came was lost (#10746). */
    nudge(id, res, dir) {
      const p = part(id), node = p?.label || id, x = boards().find((y) => y.id === node)?.inputs.find((y) => y.pin === res && y.min != null);
      if (!x) return;
      const key = `${node}.${res}`, now = nudged[key] ?? v.state()?.boards?.[node]?.analog?.[res] ?? (x.min + x.max) / 2, step = x.kind === 'pot' ? 0.05 : 1;
      nudged[key] = Math.min(x.max, Math.max(x.min, Math.round((now + Math.sign(dir) * step) / step) * step));
      v.set(node, res, nudged[key]);
    },
    /** What each board shows, by its part's id (its LEDs, digits, LED L) and its switches and buttons as set; a Terminal its text. */
    boards() {
      const st = v.state()?.boards ?? {}, text = v.state()?.terminals ?? {}, terms = new Set(v.terminals());
      return Object.fromEntries(model().parts.flatMap((p) => {
        const node = p.label || p.id;
        if (terms.has(node)) return [[p.id, { text: text[node] ?? '' }]];   // (a Terminal: its text received)
        // (its power switch as its last click set it, not as the worker's last state says: a click on it again before that
        // state came turned it off again, #8525; off, dark at once, as that state is: core/bench-emu.js)
        const on = v.powered(node), shows = on === false ? { leds: [], digits: [], off: true } : on ? { ...st[node], off: false } : st[node];
        return partDefOf(p)?.kind === 'board' ? [[p.id, { ...shows, ins: ins[node] ?? {}, knob: knobs[node] ?? 0 }]] : [];
      }));
    },
    /** A line typed into a Terminal (its part `id`), sent with its newline, as the Emulator's terminal sends it. */
    type(id, line) { const p = part(id); v.send(p?.label || id, [...new TextEncoder().encode(`${line}\n`)]); },
    load: () => v.load(),
    /** The run's Run / Pause, Step, Power cycle, rate and its debugger's steps, for the Try it bar (#8372 phases 2 and 3);
     *  its panels, for its body: each FPGA's box (its model, engine, divider, Watch, oscilloscope, XADC), the terminals its
     *  drawing does not show (a processor board's USB serial), its debugger's (a stopped processor's registers, call stack,
     *  memory or variables) (#8372 phase 4). */
    controls: () => v.controls(), panels: () => v.panels(), more: () => v.more(),   // (its ⋮ When hidden, #8476)
    /** Its run as a shared project's followers get it (#8478, core/collab-try.js's `bench`): running or paused, its rate,
     *  its boards' switches and buttons and its own parts' inputs as set, its boards' knobs' detents turned (by their
     *  parts' ids, #8496). */
    shared: () => ({ running: v.running(), speed: v.rate(), boards: { ...own.boards }, sets: { ...own.sets },
      knobs: Object.fromEntries(model().parts.filter((p) => knobs[p.label || p.id]).map((p) => [p.id, knobs[p.label || p.id]])) }),
    /** The owner's run `o` (shared()'s, as a follower takes it) put on this one: what differs set as a click sets it (an
     *  input the follower set on its own and the owner's has not, off). */
    follow(o) {
      const idOf = (node) => model().parts.find((p) => (p.label || p.id) === node)?.id, all = (theirs, mine) => ({ ...Object.fromEntries(Object.keys(mine).map((k) => [k, false])), ...theirs });
      for (const [key, on] of Object.entries(all(o.boards, own.boards))) {
        let k; try { k = JSON.parse(key); } catch { continue; }
        if (!Array.isArray(k) || k.length !== 3 || !idOf(k[0]) || (own.boards[key] ?? false) === on) continue;
        this.board(idOf(k[0]), k[1], k[2] ?? undefined, on);
      }
      for (const [key, on] of Object.entries(all(o.sets, own.sets))) {
        const i = key.lastIndexOf('|'), id = key.slice(0, i), index = Number(key.slice(i + 1));
        if (part(id) && Number.isSafeInteger(index) && (own.sets[key] ?? false) !== on) this.set(id, on, index);
      }
      // (its rate one of this bench's: a lone FPGA's clock's too)
      const rates = v.controls().map((el) => (el.matches?.('select.sysemu-speed') ? el : el.querySelector?.('select.sysemu-speed'))).find(Boolean);
      if ([...(rates?.options ?? [])].some((x) => x.value === o.speed) && v.rate() !== o.speed) v.rate(o.speed);
      // (its boards' knobs turned to the owner's detents, a detent at a time, at most 100 a follow)
      for (const [id, n] of Object.entries(o.knobs ?? {})) {
        const p = part(id), node = p?.label || id;
        if (!p || !Number.isSafeInteger(n)) continue;
        for (let d = n - (knobs[node] ?? 0), i = 0; d && i < 100; d -= Math.sign(d), i++) this.turn(id, Math.sign(d));
      }
      if (o.running !== v.running()) (o.running ? v.run() : v.pause());
    },
    run() {}, advance() {}, nextWake: () => null, servoWarnings: () => [],
    /** Its run started again (Power cycle, the design changed): its boards' switches, buttons and knobs drawn as the new
     *  run has them, off and at rest (#8508), as the bench's own parts' are; what its parts sense as saved (#9270). */
    reset() { sensed.clear(); for (const o of [ins, presses, knobs, nudged]) for (const k of Object.keys(o)) delete o[k]; render(); },
  };
}

// the devices a device's Try it asked for (#8372: { device, nodes, models, netlist }; a lone FPGA's `model`, #8118), read by the next run of the bench's Try it
let asked = null;

/** A device's Try it on the bench's drawing (#8372: the emulator's view of its own gone, Try it runs on the circuit): the
 *  bench opened, its Try it (re)started, its lines `device`'s (its label, #10766; null: the bench's), with `nodes` alone (the ids of the nodes that run; null: the Try it Properties')
 *  on `models` (their FPGAs' models; null: the Try it Properties'), `netlist` the model's name when it is a netlist's;
 *  `model` a lone FPGA's, #8118 (null: its Try it Properties'); `checked`: Try it's checks run already (the device's Try it's, not run again, #8455); `reopen` its key in the view kept
 *  for a reload (web/js/try-it.js reopenKey: a reload runs it again, #163, #8135).
 *  Whether it started. */
export async function tryOnBench({ device = null, nodes = null, models = null, netlist = null, model = null, checked = false, reopen = null } = {}) {
  await (await import('./drawings.js')).openCircuit(BENCH_PATH);
  const ed = findDoc(`circ:${BENCH_PATH}`)?.circuitEditor;
  if (!ed) return false;
  if (ed.simulating()) ed.toggleSim();
  asked = { device, nodes, models, netlist, model, checked, reopen };
  ed.toggleSim();
  return true;
}

/** The bench's Try it from its row's menu or its Processes (#7785): its drawing opened, its Try it on (a System document of
 *  before, not a bench: the System Emulator). */
export async function tryBench(file = null) {
  const { shownSystem } = await import('./design-bench.js');
  const s = shownSystem();
  // (a single device's bench, its Try it kept for a reload as `trybench:<file>`, #8597: its drawing, its editor running it)
  const path = s?.system ? s.file : file;
  if (!path) { logError(`${BENCH_RUN}: ${s ? `${s.file} is not read` : 'the project has no bench of devices'}`); return; }
  await (await import('./drawings.js')).openCircuit(path);
  const ed = findDoc(`circ:${path}`)?.circuitEditor;
  if (ed && !ed.simulating()) ed.toggleSim();
}

/** A device with no board's Try it (#8049: its own chip on the bench, `id` its node): the bench's, on its drawing, the chip
 *  running its top with the circuit around it, as the bench's own Try it; refused, said, when the bench holds no chip of
 *  it; on `model` when one is asked for (#8118), else its Try it Properties'. Whether it started. */
export async function tryChipBench(id, model = null) {
  await (await import('./drawing-check.js')).drawingsBeforeFlow();
  let m = null;
  try { m = JSON.parse(await api.readFile(S.project.name, BENCH_PATH)); } catch { /* no bench */ }
  if (!m || !singleBenchSystem(S.project, m, BENCH_PATH)) { logError(`Try it: ${bareChipRefusal(id)}`); return false; }
  uiLog(`Try it: ${id} on its bench`);
  await (await import('./drawings.js')).openCircuit(BENCH_PATH);
  const ed = findDoc(`circ:${BENCH_PATH}`)?.circuitEditor;
  if (ed && model != null && ed.simulating()) ed.toggleSim();
  if (ed && !ed.simulating()) { asked = { device: id, model }; ed.toggleSim(); }
  return true;
}

/** A bench with no device's Try it and Simulate (#8129, the toolbar's: a project started as a Circuit): its drawing
 *  opened, its circuit's simulation on. Whether it started (refused, said, when the project has no bench). */
export async function runCircuitBench() {
  if (!(filesState.fileTree || []).includes(BENCH_PATH)) { logError(`Try it: the project '${S.project.name}' has no bench (${BENCH_PATH})`); return false; }
  await (await import('./drawing-check.js')).drawingsBeforeFlow();
  uiLog('Try it: the bench');
  await (await import('./drawings.js')).openCircuit(BENCH_PATH);
  const ed = findDoc(`circ:${BENCH_PATH}`)?.circuitEditor;
  if (ed && !ed.simulating()) ed.toggleSim();
  return true;
}
