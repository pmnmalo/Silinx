// A KiCad part modelled by a module of the project, run live (#4284, #4283, docs/CIRCUITS.md): Try it's circuit
// simulation (core/circuit-sim.js) runs each such part's module in an event-driven HDL simulator of its own
// (core/simulator.js, as the schematic's Try it runs its modules, core/schlive.js): the levels of the part's input pins
// forced on its input ports, the module run a step, its output ports' levels driven on the part's output pins, after the
// part's delay. Each part has its own copy (its registers its own). A module that cannot run (its elaboration's errors,
// a failure as it starts) is said by Check Circuit: modelRunners' reason. Isomorphic module.
import { chipSources, declaredNames, placeSources } from './device-sources.js';
import { inLibrary, nodeOfPath } from './bench-layout.js';
import { compile, elaborate } from './compile.js';
import { Simulator } from './simulator.js';
import * as V from './values.js';
import { modulePart } from './circuit-modules.js';
import { normalizeFsm, fsmErrors, stepFsm, validateFsm } from './fsm.js';
import { prepareAsmSim, asmSimReset, asmSimEval, asmSimStep, asmResetActive } from './asm-sim.js';
import { normalizeTable, validateTable, madeColumns } from './logic.js';
import { normalizePetri, petriErrors, initialMarking, clockStep, outputsOf } from './petri.js';
import { schChipModel, schContext } from './sch-chip.js';
import { TABLE_RE } from './drawing-kinds.js';

/** A step of a module's simulation after its inputs change (ps): long enough for its own `after` delays to mature. */
const MODEL_STEP_PS = 50_000;
/** A modelled part's delay in the circuit (ns), from its inputs to its outputs. */
export const MODEL_TPD = 10;
const VAL = { 0: V.mk(1, 0n, 0n), 1: V.mk(1, 1n, 0n), X: V.mk(1, 0n, 1n), Z: V.mk(1, 1n, 1n) };
// a 1-bit value's level: 0, 1, X, Z (a std_logic's U, W, - as X; L, H as 0, 1)
function levelOf(v) {
  if (!v || Array.isArray(v) || typeof v.v !== 'bigint') return 'X';
  if (v.x & 1n) return v.v & 1n ? 'Z' : 'X';
  return v.v & 1n ? '1' : '0';
}

// a vector's index i's bit position (0 its rightmost), its type's range (7 downto 0: 7 its leftmost; 0 to 7: 0)
const posOf = (t, i) => (t.desc ? i - t.right : t.right - i);
// its indexes, left to right
const rangeOf = (t) => Array.from({ length: t.w }, (_, k) => (t.desc ? t.left - k : t.left + k));
// a level's value and unknown bits; a vector's bit's level
const BITS = { 0: [0n, 0n], 1: [1n, 0n], X: [0n, 1n], Z: [1n, 1n] };
const bitOf = (v, k) => (!v || typeof v.v !== 'bigint' ? 'X' : levelOf({ v: v.v >> BigInt(k), x: v.x >> BigInt(k) }));

/** A part package's module's budgets (#6394): each run's time (ms: the simulator's deadline, checked in a process
 *  that does not wait) and its events (a clock of its own, a process that never settles). */
export const PACKAGE_BUDGET = Object.freeze({ ms: 50, steps: 100_000 });

/**
 * The module `name` of the compiled library `lib` as a live model: { run(inputs) → outputs } ({ port: level }, the
 * ports in lower case), or { reason } when it cannot run (its elaboration's first error, a failure or a stop as it
 * starts). Each call makes a copy of its own. `budget` ({ ms, steps }: a part package's, #6394): each run bounded, one
 * past it stopped (its outputs X from then on, stopped() its reason).
 */
export function liveModel(lib, name, budget = null, generics = null) {
  let design;
  try { design = elaborate(lib, name, generics ? { generics } : {}); } catch (e) { return { reason: e.message }; }
  const bad = (design.diags || []).find((d) => (d.severity || 'error') === 'error');
  if (bad) return { reason: bad.message };
  if (!design.top) return { reason: `${name} cannot be elaborated` };
  const sim = new Simulator(design, { maxWaveEvents: 0 });
  const ports = new Map(design.top.ports.map((p) => [String(p.name).toLowerCase(), p]));
  const failed = () => {
    if (!sim.finished) return null;
    const err = sim.log.filter((l) => l.kind === 'error' || l.kind === 'failure').map((l) => l.text);
    return err.length ? err.join('; ') : `its simulation stopped (${sim.finished})`;
  };
  // (a run bounded by the budget: its deadline; past its events, the simulation stopped with the reason)
  let over = null;
  const step = (until) => {
    if (!budget) return sim.run(until);
    sim.deadline = Date.now() + budget.ms;
    const r = sim.run(until, { maxSteps: budget.steps });
    if (!sim.finished && sim.now < until) { over = `more than ${budget.steps} events in one step of ${MODEL_STEP_PS / 1000} ns`; sim.finished = 'budget'; }
    return r;
  };
  try { step(MODEL_STEP_PS); } catch (e) { return { reason: e.message }; }
  if (over) return { reason: over };
  if (failed()) return { reason: failed() };
  return {
    run(inputs) {
      // (a vector port's bits, port[i] each, a module part's, #6839: its value made of them)
      const vec = new Map();
      for (const [key, level] of Object.entries(inputs)) {
        const b = /^(.+)\[(\d+)\]$/.exec(key), p = ports.get(String(b ? b[1] : key).toLowerCase());   // (a port named in any case, #7052)
        if (p?.dir !== 'in') continue;
        if (!b) { sim.force(p.sig, VAL[level] ?? VAL.X); continue; }
        if (!vec.has(p)) vec.set(p, { v: 0n, x: 0n });
        const at = vec.get(p), k = BigInt(posOf(p.sig.t, Number(b[2]))), [v, x] = BITS[level] ?? BITS.X;
        at.v |= v << k; at.x |= x << k;
      }
      for (const [p, at] of vec) sim.force(p.sig, V.mk(p.sig.t.w, at.v, at.x));
      if (!sim.finished) { try { step(sim.now + MODEL_STEP_PS); } catch (e) { over = e.message; sim.finished = 'budget'; } }
      const out = {};
      for (const [port, p] of ports) {
        if (p.dir !== 'out') continue;
        if (p.sig.t.scalar || p.sig.t.w === 1) { out[port] = sim.finished ? 'X' : levelOf(p.sig.val); continue; }
        for (const i of rangeOf(p.sig.t)) out[`${port}[${i}]`] = sim.finished ? 'X' : bitOf(p.sig.val, posOf(p.sig.t, i));
      }
      return out;
    },
    stopped: () => over ?? failed(),
  };
}

/**
 * The runners of a project's modules for a circuit (`lib`: its compiled HDL sources): runner(name) → { make() (a part's
 * own copy) } or { reason } (it cannot run live), each module tried once.
 */
export function modelRunners(lib) {
  const tried = new Map();
  return (name) => {
    const k = String(name).toLowerCase();
    // (make(generics): an instance's parameters, #7194, its module elaborated with them)
    if (!tried.has(k)) { const r = liveModel(lib, name); tried.set(k, r.reason ? { reason: r.reason } : { make: (generics = null) => liveModel(lib, name, null, generics) }); }
    return tried.get(k);
  };
}

// (each IC's core compiled once, #4397: core/circuit-model-ics.js)
const cores = new Map();
/** An IC written once in VHDL (#4397), its core run live: a part's own copy, { run(inputs) → outputs } or { reason }. */
export function coreModel(d) {
  // (a part package's, #6394: its own type's text, compiled again when it changed; run within its budget)
  const key = d.pkg ? `${d.type}:${d.pkg.sha256 ?? d.core.vhdl}` : d.type;
  // (a package's core runs in its own language, #6394: d.core.live)
  if (!cores.has(key)) cores.set(key, compile([{ path: `${d.core.entity}.${d.core.live === 'verilog' ? 'v' : 'vhd'}`, text: d.core.live ? d.core[d.core.live] : d.core.vhdl }]));
  return liveModel(cores.get(key), d.core.entity, d.pkg ? PACKAGE_BUDGET : null);
}

// A state diagram on the bench as a virtual chip (#7194, the project model #7189's phase 6): its module's part run by the
// diagram's own engine (core/fsm.js stepFsm, the one try_it and Try it step), not by its generated HDL, with the
// behaviour of that HDL (core/fsm-hdl.js), as a live model of core/circuit-live-model.js's shape: run(inputs) → outputs
// ({ port: level }, a vector's bits port[i], the ports in lower case). Its state starts at its reset state (the HDL's
// state_reg's initial value); on its clock's rising edge (its pin wired on the bench like any chip's: nothing drives it
// implicitly, the maintainer's) it takes its next state, or its reset state while its reset is active (a synchronous
// reset); an asynchronous reset holds it there whenever active. Its outputs are the state's and the transition's taken
// (Moore and Mealy), their defaults otherwise; a don't care's bits, an input's unknown bit that changes them, a next state
// decided by unknown inputs: X, as the HDL gives X. Isomorphic module.
const lcName = (s) => String(s).toLowerCase();

/** The state diagram `model` (its JSON's object) as a live model, or { reason } (one with errors, or with generics,
 *  which its HDL runs). */
export function fsmChipModel(model) {
  let m;
  try { m = normalizeFsm(model); } catch (e) { return { reason: e.message }; }
  const errs = fsmErrors(m);
  if (errs.length) return { reason: errs[0].message };
  if (!m.states.length) return { reason: validateFsm(m).find((d) => /no states/.test(d.message)).message };   // (no states, a warning since #7839: its HDL runs it, as before)
  if ((model?.generics ?? []).length) return { reason: 'its generics: its HDL runs it' };
  let st = m.initial, unknown = false, clk0 = null;
  const active = m.reset.active === 'high' ? '1' : '0';
  // the inputs' values from the pins' levels: { env (unknown bits 0), hi (unknown bits 1), x (an unknown bit) }
  const valuesOf = (inputs) => {
    const env = {}, hi = {};
    let x = false;
    for (const p of m.inputs) {
      let v = 0n, h = 0n;
      for (let i = 0; i < p.width; i++) {
        const l = p.width === 1 ? inputs[lcName(p.name)] : inputs[`${lcName(p.name)}[${i}]`];
        if (l === '1') { v |= 1n << BigInt(i); h |= 1n << BigInt(i); } else if (l !== '0') { x = true; h |= 1n << BigInt(i); }
      }
      env[p.name] = v; hi[p.name] = h;
    }
    return { env, hi, x };
  };
  return {
    run(inputs) {
      const clk = inputs[lcName(m.clock)], rst = inputs[lcName(m.reset.name)] === active;
      const { env, hi, x } = valuesOf(inputs);
      if (!m.reset.sync && rst) { st = m.initial; unknown = false; }
      else if (clk0 === '0' && clk === '1') {
        if (m.reset.sync && rst) { st = m.initial; unknown = false; }
        else if (!unknown) {
          const a = stepFsm(m, st, env).next, b = x ? stepFsm(m, st, hi).next : a;
          if (a === b) st = a; else unknown = true;
        }
      }
      clk0 = clk;
      const out = {};
      const a = unknown ? null : stepFsm(m, st, env), b = unknown || !x ? a : stepFsm(m, st, hi);
      for (const o of m.outputs) {
        for (let i = 0; i < o.width; i++) {
          const bit = (r) => (r.outputs[o.name] >> BigInt(i)) & 1n, dc = a && ((a.xs[o.name] ?? 0n) >> BigInt(i)) & 1n;
          const level = !a || dc || bit(a) !== bit(b) ? 'X' : bit(a) ? '1' : '0';
          out[o.width === 1 ? lcName(o.name) : `${lcName(o.name)}[${i}]`] = level;
        }
      }
      return out;
    },
    stopped: () => null,
  };
}

/** An ASM chart (`model`, its JSON's object) as a live model, as fsmChipModel's (#7194: core/asm-sim.js, the engine its
 *  Simulate panel steps): its registers and its state from their reset values; on its clock pin's rising edge its next
 *  state and registers' values (its inputs' synchronisers too), or its reset's; an asynchronous reset holding them;
 *  its Moore and Mealy outputs and its registered ones' present values, a don't care's bits and an unknown input's
 *  effect X; or { reason } (errors, generics: its HDL runs it). */
export function asmChipModel(model) {
  let r;
  try { r = prepareAsmSim(model); } catch (e) { return { reason: e.message }; }
  if (r.errors) return { reason: r.errors[0]?.message ?? 'its errors' };
  const { sim } = r;
  if (sim.generics.size) return { reason: 'its generics: its HDL runs it' };
  const m = sim.m, active = m.reset.active === 'high' ? 1n : 0n;
  let st = asmSimReset(sim), unknown = false, clk0 = null;
  const same = (a, b) => JSON.stringify(a, (k, v) => (typeof v === 'bigint' ? v.toString() : v)) === JSON.stringify(b, (k, v) => (typeof v === 'bigint' ? v.toString() : v));
  return {
    run(inputs) {
      const { env, hi, x } = pinValues(m.inputs, inputs);
      const rst = inputs[lcName(m.reset.name)];
      const rv = rst === '1' ? 1n : rst === '0' ? 0n : (active ^ 1n);   // (an unknown reset: not active, as the HDL's test)
      env[m.reset.name] = rv; hi[m.reset.name] = rv;
      const clk = inputs[lcName(m.clock)];
      if (!m.reset.sync && asmResetActive(sim, env)) { st = asmSimReset(sim); unknown = false; }
      else if (clk0 === '0' && clk === '1') {
        if (m.reset.sync && asmResetActive(sim, env)) { st = asmSimReset(sim); unknown = false; }
        else if (!unknown) {
          const a = asmSimStep(sim, st, env).st, b = x ? asmSimStep(sim, st, hi).st : a;
          if (same(a, b)) st = a; else unknown = true;
        }
      }
      clk0 = clk;
      const a = unknown ? null : asmSimEval(sim, st, env), b = unknown || !x ? a : asmSimEval(sim, st, hi);
      return outputLevels(m.outputs, a && { outputs: a.outputs, xs: a.dontCares }, b && { outputs: b.outputs });
    },
    stopped: () => null,
  };
}

/** A truth table or a Boolean algebra (`model`, its JSON's object: .tt.json, .bool.json) as a live model (#7194): each
 *  output by the expression its HDL and schematic are made of (core/logic.js outputForm: its minimal SOP, or the form
 *  chosen; its don't cares resolved as there), its inputs' row; an input's unknown bit X where it changes the output;
 *  or { reason } (errors). Combinational: no clock. */
export function tableChipModel(model) {
  let doc;
  try { doc = normalizeTable(model); } catch (e) { return { reason: e.message }; }
  const err = validateTable(doc).find((x) => x.severity === 'error');
  if (err) return { reason: err.message };
  let cols;
  try { cols = madeColumns(doc); } catch (e) { return { reason: e.message }; }
  const n = doc.inputs.length;
  return {
    run(inputs) {
      let row = 0;
      const unknown = [];
      doc.inputs.forEach((name, j) => { const l = inputs[lcName(name)], bit = n - 1 - j; if (l === '1') row |= 1 << bit; else if (l !== '0') unknown.push(bit); });
      const rows = unknown.length > 8 ? null : Array.from({ length: 1 << unknown.length }, (_, k) => unknown.reduce((r, bit, u) => (k >> u & 1 ? r | 1 << bit : r), row));
      return Object.fromEntries(doc.outputs.map((o) => {
        const vals = rows ? new Set(rows.map((r) => cols[o][r])) : new Set(['X']);
        return [lcName(o), vals.size === 1 ? [...vals][0] : 'X'];
      }));
    },
    stopped: () => null,
  };
}

/** A Petri net (`model`, its JSON's object: .pn.json) as a live model (#7194, core/petri.js, its Simulate panel's clock
 *  step: the net's synchronous controller): its marking from its initial one; on its clock pin's rising edge its
 *  enabled transitions whose guard is true fire in priority order, or its reset (at the edge; at once when the net's is
 *  asynchronous, #10794) restores the initial marking; its outputs those of its marked places and of the transitions
 *  fired at the last edge (registered pulses); unknown inputs that change what fires: X until a reset. Or { reason } (errors). */
export function petriChipModel(model) {
  let m;
  try { m = normalizePetri(model); } catch (e) { return { reason: e.message }; }
  const err = petriErrors(m)[0];
  if (err) return { reason: err.message };
  const active = m.reset.active === 'low' ? '0' : '1', key = (r) => JSON.stringify([r.marking, r.fired]);
  let marking = initialMarking(m), fired = [], unknown = false, clk0 = null;
  return {
    run(inputs) {
      const { env, hi, x } = pinValues(m.inputs, inputs);
      const clk = inputs[lcName(m.clock)], rst = inputs[lcName(m.reset.name)] === active, edge = clk0 === '0' && clk === '1';
      if (rst && (edge || !m.reset.sync)) { marking = initialMarking(m); fired = []; unknown = false; }
      else if (edge && !unknown) {
        const a = clockStep(m, marking, env), b = x ? clockStep(m, marking, hi) : a;
        if (key(a) === key(b)) ({ marking, fired } = a); else unknown = true;
      }
      clk0 = clk;
      return outputLevels(m.outputs, unknown ? null : { outputs: outputsOf(m, marking, fired) }, unknown ? null : { outputs: outputsOf(m, marking, fired) });
    },
    stopped: () => null,
  };
}

// the inputs' values from the pins' levels (`ports` [{ name, width }]): { env (an unknown bit 0), hi (1), x (one unknown) }
function pinValues(ports, inputs) {
  const env = {}, hi = {};
  let x = false;
  for (const p of ports) {
    let v = 0n, h = 0n;
    for (let i = 0; i < p.width; i++) {
      const l = p.width === 1 ? inputs[lcName(p.name)] : inputs[`${lcName(p.name)}[${i}]`];
      if (l === '1') { v |= 1n << BigInt(i); h |= 1n << BigInt(i); } else if (l !== '0') { x = true; h |= 1n << BigInt(i); }
    }
    env[p.name] = v; hi[p.name] = h;
  }
  return { env, hi, x };
}

// the outputs' levels (`ports` [{ name, width }]) from an evaluation `a` ({ outputs, xs: don't-care bits }) and the
// same with the unknown input bits 1 (`b`): a bit they differ in, a don't care's, or none (`a` null: unknown) X
function outputLevels(ports, a, b) {
  const out = {};
  for (const o of ports) {
    for (let i = 0; i < o.width; i++) {
      const k = BigInt(i), bit = (r) => (BigInt(r.outputs[o.name] ?? 0n) >> k) & 1n, dc = a && (BigInt(a.xs?.[o.name] ?? 0n) >> k) & 1n;
      out[o.width === 1 ? lcName(o.name) : `${lcName(o.name)}[${i}]`] = !a || dc || bit(a) !== bit(b) ? 'X' : bit(a) ? '1' : '0';
    }
  }
  return out;
}

/**
 * The runners `runner` (core/circuit-live-model.js modelRunners') with the project's state diagrams, ASM charts, truth
 * tables and Petri nets run by their own engine (#7194): `drawings` ({ path: text } of the project's drawings), each
 * .fsm.json's, .asm.json's, .tt.json's, .bool.json's, .pn.json's and .circ.json's (#7195: core/circuit-chip.js) module (its name) made a chip of its own when it can
 * run so (fsmChipModel, asmChipModel, tableChipModel, petriChipModel), its HDL's runner otherwise; every other module
 * its HDL's.
 */
export function withDrawingModels(runner, drawings = {}, { sources = null } = {}) {
  const models = new Map();
  // (a schematic's chip, #8219: run by its Try it's engine, core/sch-chip.js, its module symbols the project's `sources`,
  // its HDL and its drawings' made in memory; read once, when a schematic's chip is first made)
  let ctx = null;
  const schCtx = () => (ctx ??= schContext(sources ?? []));
  for (const [p, text] of Object.entries(drawings)) {
    const kind = Object.keys(CHIP_MODELS).find((k) => CHIP_MODELS[k].re.test(p));
    if (!kind) continue;
    try { const m = JSON.parse(text); if (m?.name) models.set(lcName(m.name), { kind, m }); } catch { /* not read */ }
  }
  if (!models.size) return runner;
  const tried = new Map();
  // (a drawing of the bench has no HDL file (#8219, no generatedFile): its engine's refusal is its chip's, no HDL to run
  // it instead; an instance of it with parameters its engine does not take refused too; a device's or the Library's
  // drawing, its HDL's)
  const refused = (name, d, reason) => (d.m.generatedFile ? runner(name) : { reason: benchReason(reason) });
  // (a circuit's chip, #7195: run by the circuit simulation, its own chips by these runners, `holding` the circuits
  // whose chips are being made; one that cannot run so, its HDL's)
  const self = (name, holding = []) => {
    const k = lcName(name), d = models.get(k);
    if (!d) return runner(name);
    if (CHIP_MODELS[d.kind].nested) return { make: () => { const c = circuitChips?.(d.m, self, holding) ?? { reason: 'no circuit simulation' }; return c.reason ? (d.m.generatedFile ? runner(name)?.make?.() ?? c : { reason: benchReason(c.reason) }) : c; }, engine: d.kind };
    if (d.kind === 'sch') {
      // (its instance's parameters, #7194: the schematic elaborated with them)
      const make = (generics = null) => schChipModel(d.m, schCtx(), generics);
      if (!tried.has(k)) { const r = make(); tried.set(k, r.reason ? { reason: r.reason } : { make, engine: d.kind }); }
      const t = tried.get(k);
      return t.reason ? refused(name, d, t.reason) : t;
    }
    const make = () => CHIP_MODELS[d.kind].make(d.m);
    if (!tried.has(k)) { const r = make(); tried.set(k, r.reason ? { reason: r.reason } : { make, engine: d.kind }); }
    // (an instance with parameters, #7194: its HDL's, elaborated with them; the drawings' engines run their defaults; a
    // drawing of the bench's refused, #8219: `params` its reason, said by Check Circuit)
    const own = tried.get(k);
    if (own.reason) return refused(name, d, own.reason);
    const bench = !d.m.generatedFile;
    const withParams = (g) => g && Object.keys(g).length;
    return { ...own, ...(bench ? { params: PARAMS_REASON } : {}),
      make: (generics = null) => (withParams(generics) ? (bench ? { reason: PARAMS_REASON } : runner(name)?.make?.(generics) ?? make()) : make()) };
  };
  return self;
}
// a drawing of the bench's chip refused (#8219): its engine's reason, the one that sent it to its HDL said as the bench's
const benchReason = (reason) => (/: its HDL runs it$/.test(reason) ? `${reason.replace(/: its HDL runs it$/, '')}: a drawing of the bench runs by its own engine, which takes none, and has no HDL (#8219)` : reason);
const PARAMS_REASON = 'its parameters: a drawing of the bench runs by its own engine, which takes none, and has no HDL (#8219)';
// the drawings run by their own engine on the bench (#7194): their files, their models
/** The runners of a run's chips of the project's modules (#7194, Emulate Bench's: the System's run, in a Web Worker or on
 *  the server): `chips` { hdl: [{ path, text, lang }] (the project's HDL sources, its drawings' made in memory: their
 *  lang said, #8219), drawings: { path: text } }, their HDL compiled,
 *  their drawings run by their engines (withDrawingModels); `ids` the bench's devices, whose modules may have one name (#11308);
 *  `lib` the sources compiled already, read when no name is in two places. */
export function chipRunner({ hdl = [], drawings = {}, ids = [], lib = null } = {}) {
  // (a drawing's HDL made in memory, #8219: its language said, its path the drawing's)
  const srcs = hdl.filter((s) => s.lang === 'vhdl' || s.lang === 'verilog' || /\.(vhdl?|v|sv)$/i.test(s.path)), view = chipSources(srcs, ids);
  if (view !== srcs) return withDrawingModels(placedRunners(srcs, view, ids), chipDrawings(drawings, view, ids), { sources: view });
  return withDrawingModels(compiledRunners(srcs, lib), drawings, { sources: srcs });
}
const compiledRunners = (srcs, lib = null) => {
  try { return modelRunners(lib ?? compile(srcs)); } catch { return () => ({ reason: 'the project\'s HDL does not compile' }); }
};
const placeOf = (path, ids) => nodeOfPath(path, ids) ?? (inLibrary(path) ? 'lib' : 'bench');
// the runners where places have modules of one name (#11308): each module's of the sources of the place it is in (`view`: chipSources'),
// so that what it instantiates is that place's too
function placedRunners(srcs, view, ids) {
  const at = new Map(view.flatMap((s) => [...declaredNames(s)].map((n) => [n, placeOf(s.path, ids)]))), made = new Map();
  return (name) => {
    const place = at.get(lcName(name)) ?? 'bench';
    if (!made.has(place)) made.set(place, compiledRunners(placeSources(srcs, place, ids)));
    return made.get(place)(name);
  };
}
/** The drawings { path: text } the bench's chips run (#11308): not one whose module is another place's in `view` (chipSources'). */
export function chipDrawings(drawings, view, ids) {
  const at = new Map(view.flatMap((s) => [...declaredNames(s)].map((n) => [n, placeOf(s.path, ids)])));
  return Object.fromEntries(Object.entries(drawings).filter(([p, text]) => {
    let name = null;
    try { name = JSON.parse(text)?.name; } catch { /* not read */ }
    const its = name && at.get(lcName(name));
    return !its || its === placeOf(p, ids);
  }));
}
/** The definitions of the module parts' instances with parameters (#7194, core/circuit-parts.js setInstanceDefs'
 *  resolver): its module (`lib`: the project's compiled HDL) elaborated with its `generics`, its pins its ports' bits then
 *  (core/circuit-modules.js modulePart), its file `files[module]`; null when it does not elaborate (its type's then).
 *  Cached by module and values. */
export function instanceDefs(lib, files = {}) {
  const cache = new Map();
  return (p) => {
    if (!/^module:/i.test(String(p?.type ?? '')) || !lib) return null;
    const key = `${String(p.type).toLowerCase()}|${JSON.stringify(p.generics)}`;
    if (!cache.has(key)) {
      let def = null;
      try {
        const name = String(p.type).slice(7), d = elaborate(lib, name, { generics: p.generics });
        const tOf = (x) => x.t ?? x.sig.t;
        const ports = d.top.ports.map((x) => ({ name: x.name, dir: x.dir, width: tOf(x).w, ...(tOf(x).w > 1 ? { type: `(${tOf(x).left} ${tOf(x).desc ? 'downto' : 'to'} ${tOf(x).right})` } : {}) }));
        const r = modulePart({ name: d.top.name ?? name, ports }, files[name.toLowerCase()] ?? '');
        def = r.def ? { ...r.def, type: p.type, instance: p.generics } : null;
      } catch { def = null; }
      cache.set(key, def);
    }
    return cache.get(key);
  };
}
const CHIP_MODELS = { fsm: { re: /\.fsm\.json$/i, make: (m) => fsmChipModel(m) }, asm: { re: /\.asm\.json$/i, make: (m) => asmChipModel(m) },
  table: { re: TABLE_RE, make: (m) => tableChipModel(m) }, petri: { re: /\.pn\.json$/i, make: (m) => petriChipModel(m) },
  circuit: { re: /\.circ\.json$/i, nested: true }, sch: { re: /\.sch\.json$/i } };
// (a circuit's chip's model, #7195: core/circuit-chip.js circuitChipModel, set when it loads, with the circuit simulation
// that runs it, core/circuit-sim.js: not at the page's start-up)
let circuitChips = null;
export const setCircuitChips = (f) => { circuitChips = f; };
