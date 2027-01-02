// Silinx - the nodes of a System that run (#5581, docs/SPECIFICATION.md, Emulation): the System Emulator runs every node, or the ones
// the project's Emulation Properties tick, or one node alone (its Emulate Node). The System is cut to them, and each link
// to a node that does not run has its open end replaced: a UART's by a serial terminal (the user reads what the node sends
// and types what it receives, at the link's baud and frame), a GPIO input's held at 0 (the cut System's `held`, its ends:
// core/bench-build.js sets their pins at 0), a GPIO output's, an SPI's and an I²C's left open; the bench runs with the boards
// that run (#11285), one that does not run on it still, its pins driven by nothing; another circuit node whose boards do not
// all run is not run. Each replacement is said, one warning a link, and one a board not run that something is wired to.
// Isomorphic module.
import { triggersRefusal, triggerOf } from './bench-trigger-list.js';
import { partDef, partDefOf } from './circuit-parts.js';
import { boardNodeId } from './bench-circuit.js';
import { circuitNets } from './circuit-net.js';
import { withCableLinks, withoutBareBenches } from './circuit-cables.js';
import { isNodePart, mcuBoard, RUN_KINDS, runnableNodes } from './bench-doc.js';
import { DEVICE_CLASSES } from './device-classes.js';

// (moved: core/bench-doc.js, read by the page's tree at start-up, this module when a run or its properties need it, #9988)
export { RUN_KINDS, runnableNodes };

/** Why the nodes `ids` cannot run in `sys` (a name it has not, or none of them), or null. */
export function runRefusal(sys, ids) {
  if (ids == null) return null;
  const can = runnableNodes(sys);
  const bad = ids.filter(id => !can.includes(id));
  if (bad.length) return `${bad.join(', ')}: no such device to run in ${sys.name} (its devices: ${can.join(', ') || 'none'})`;
  return ids.length ? null : `no device of ${sys.name} is chosen to run`;
}

// a link's end: { node, iface }
const endOf = s => { const k = String(s).indexOf('.'); return { node: s.slice(0, k), iface: s.slice(k + 1) }; };
// a free id for a terminal in place of `link`'s far end
function freeId(taken, base) {
  let id = base;
  for (let k = 2; taken.has(id); k++) id = `${base}_${k}`;
  taken.add(id);
  return id;
}

// the nodes a circuit's boards are (core/bench-circuit.js: a board's label, else its id); none when it is not known
const boardsOf = m => (m?.parts || []).filter(p => partDefOf(p)?.kind === 'board').map(boardNodeId);
// (a bench's devices: its boards and its devices' own chips)
const devicePartsOf = m => (m?.parts || []).filter(p => ['board', 'chip'].includes(partDefOf(p)?.kind));
// (the devices of `parts` something of the circuit `m` is wired to, or plugged on)
function wiredOf(m, parts) {
  if (!parts.length) return [];
  const { nets } = circuitNets(m);
  return parts.filter(p => nets.some(n => n.pins.some(q => q.part === p.id) && (n.wires.length || n.pins.some(q => q.part !== p.id))));
}

/**
 * The System `sys` with only the nodes `ids` running (null: all, the System as it is): { system, warnings: [text] }; the
 * system's `held` ('<node>.<interface>') its GPIO inputs held at 0, its link cut; its bench's `off` its devices not run (#11285:
 * core/bench-circuit.js circuitNodePins, their pins driven by nothing).
 * `circuits`: { path: its circuit (normalized) } to know a circuit node's boards (a circuit not given is kept). Refused
 * (runRefusal): { error }.
 */
export function runningSystem(sys, ids = null, { circuits = {} } = {}) {
  // (its benches' cables its links, a bench of boards alone not run nor said, #6328: core/circuit-cables.js; every node
  // run, its cables its links too, #6654: Emulate Bench's terminal and its peer)
  const isBoard = t => partDef(t)?.kind === 'board';
  const byNode = Object.fromEntries(sys.nodes.filter(n => n.circuit && circuits[n.circuit]).map(n => [n.id, circuits[n.circuit]]));
  if (ids == null) return { system: withCableLinks(sys, byNode, { isBoard: t => isNodePart(partDef(t)) }), warnings: [] };   // (a Terminal's cable too, as core/bench-run.js's)
  const error = runRefusal(sys, ids);
  if (error) return { error };
  sys = withoutBareBenches(withCableLinks(sys, byNode, { isBoard }), byNode, { isBoard }).system;
  ids = ids.filter(id => sys.nodes.some(n => n.id === id));
  const warnings = [];
  const run = new Set(ids);
  // (a circuit whose boards do not all run: not run, said)
  // (a bench runs with its boards that run, #6328, #11285: what is wired to one is there whatever else is on the bench)
  const offOf = {};
  for (const n of sys.nodes.filter(x => x.bench)) {
    const m = circuits[n.circuit], parts = devicePartsOf(m), off = parts.filter(p => !run.has(boardNodeId(p)));
    if (off.length === parts.length) continue;
    run.add(n.id);
    if (off.length) offOf[n.id] = off.map(boardNodeId);
    for (const p of wiredOf(m, off)) warnings.push(`circuit ${n.id}: ${boardNodeId(p)} is not run, what is wired to it is left open`);
  }
  for (const n of sys.nodes.filter(x => x.kind === 'circuit' && !x.bench && run.has(x.id))) {
    const boards = boardsOf(circuits[n.circuit]);
    const off = boards.filter(b => !run.has(b));
    if (off.length) { run.delete(n.id); warnings.push(`circuit ${n.id} is not run: its board${off.length > 1 ? 's' : ''} ${off.join(', ')} ${off.length > 1 ? 'are' : 'is'} not run`); }
  }
  // (a terminal runs when a node it is linked to runs)
  for (const l of sys.links) {
    const a = endOf(l.a), b = endOf(l.b);
    const kind = id => sys.nodes.find(n => n.id === id)?.kind;
    if (kind(a.node) === 'terminal' && run.has(b.node)) run.add(a.node);
    if (kind(b.node) === 'terminal' && run.has(a.node)) run.add(b.node);
  }
  const taken = new Set(sys.nodes.map(n => n.id)), nodes = sys.nodes.filter(n => run.has(n.id)).map(n => (offOf[n.id] ? { ...n, off: offOf[n.id] } : n)), links = [], held = [];
  for (const l of sys.links) {
    const a = endOf(l.a), b = endOf(l.b);
    if (run.has(a.node) && run.has(b.node)) { links.push(l); continue; }
    if (!run.has(a.node) && !run.has(b.node)) continue;
    const [mine, far] = run.has(a.node) ? [a, b] : [b, a];
    const node = sys.nodes.find(n => n.id === mine.node), f = node?.interfaces?.find(x => x.name === mine.iface);
    const head = `link ${l.id}: ${far.node} is not run, its end ${mine.node}.${mine.iface}`;
    if (l.kind === 'uart' && f) {
      const id = freeId(taken, l.id), baud = f.baud ?? 9600, frame = f.frame ?? '8N1';
      nodes.push({ id, kind: 'terminal', interfaces: [{ name: 'uart', kind: 'uart', baud, frame }], x: 0, y: 0 });
      links.push({ ...l, a: `${mine.node}.${mine.iface}`, b: `${id}.uart` });
      warnings.push(`${head} is the terminal ${id} here (${baud} baud, ${frame})`);
    } else if (l.kind === 'gpio' && f?.dir === 'in') {
      held.push(`${mine.node}.${mine.iface}`);
      warnings.push(`${head} is held at 0: its input${f.pins.length > 1 ? 's' : ''} ${f.pins.join(', ')}`);
    }
    else warnings.push(`${head} is left open`);
  }
  return { system: { ...sys, nodes, links, ...(held.length ? { held } : {}) }, warnings };
}

/** The nodes the project `pj`'s Emulation Properties tick to run (silinx.json's `system.emulate.nodes`, #5581), those
 *  of `sys` it still has: their ids, or null (every node, none ticked off). */
export function emulateNodesOf(pj, sys) {
  const given = pj?.system?.emulate?.nodes;
  if (!Array.isArray(given)) return null;
  const can = runnableNodes(sys);
  const ids = can.filter(id => given.includes(id));
  return ids.length === can.length ? null : ids;
}

/** The project `pj` with the nodes `ids` ticked to run (null or every node of `sys`: the setting left out), or { error }. */
export function withEmulateNodes(pj, sys, ids) {
  const all = ids == null || runnableNodes(sys).every(id => ids.includes(id));
  const error = all ? null : runRefusal(sys, ids);
  if (error) return { error };
  const { emulate = {}, ...rest } = pj.system || {};
  // (its other Emulation Properties kept: the FPGA nodes' models, #5612)
  const { nodes: _was, ...others } = emulate;
  const em = all ? others : { ...others, nodes: runnableNodes(sys).filter(id => ids.includes(id)) };
  const system = Object.keys(em).length ? { ...rest, emulate: em } : rest;
  const out = { ...pj, system };
  if (!Object.keys(system).length) delete out.system;
  return out;
}

/** What a run of the nodes `ids` (null: every node) is called, as the console says it: `<verb> Bench`, or `<verb> Node
 *  <id>` for one node alone (`verb`: Simulate; Emulate's runs are Try it's since #8051: `Try it: bench`, `Try it: <ids>`). */
export const runName = (verb, ids) => (ids?.length === 1 ? `${verb} Device ${ids[0]}` : `${verb} Bench`);

/** A System's run time by default (ms): Simulate Bench's, the MCP simulate's. */
export const SIMULATE_MS = 100;
/** A System's longest run (ms). */
export const SIMULATE_MS_MAX = 10000;

/** Why `ms` cannot be a System's run time (ms), or null: Simulation Properties', the dialog's and the MCP simulate's one
 *  check (#6257). */
export const runTimeRefusal = ms => (Number(ms) > 0 && Number(ms) <= SIMULATE_MS_MAX ? null : `its run's time: more than 0 and at most ${SIMULATE_MS_MAX} ms (10 s)`);

/** The project `pj`'s Simulation Properties (silinx.json's `system.simulate`, #5581's part 3) for `sys`: { nodes (the ids
 *  Simulate Bench runs, null: every node), ms (its run's time), stimulus (its stimulus file, or null), breakpoints (its
 *  processors' programs', [{ file, line }], #6565), triggers (what stops it on a signal: core/bench-trigger-list.js, #5497), seed (a test bench's run's: $random's and $urandom's, or null, #8695),
 *  real (the ids of its devices that are real boards, #9248: core/bench-real.js), qemu ({ id: flash image }: its ESP32s that
 *  run their real firmware in a QEMU of the local server, #9773),
 *  plusargs (its plusargs, as a simulator's command line takes them: '+UVM_TESTNAME=t +V', or '', #9118) }. */
export function simulateSettingsOf(pj, sys) {
  const s = pj?.system?.simulate || {};
  const can = runnableNodes(sys);
  const ids = Array.isArray(s.nodes) ? can.filter(id => s.nodes.includes(id)) : null;
  return { nodes: ids && ids.length !== can.length ? ids : null, ms: Number.isFinite(s.ms) && s.ms > 0 ? s.ms : SIMULATE_MS, stimulus: s.stimulus || null,
    breakpoints: Array.isArray(s.breakpoints) ? s.breakpoints.filter(okBreakpoint) : [],
    triggers: Array.isArray(s.triggers) ? s.triggers.filter(x => !triggersRefusal([x])).map(triggerOf) : [], seed: okSeed(s.seed) ? s.seed : null,
    real: Array.isArray(s.real) ? realNodes(sys).filter(id => s.real.includes(id)) : [], qemu: Object.fromEntries(qemuNodes(sys).filter(id => okImage(s.qemu?.[id])).map(id => [id, s.qemu[id]])),
    plusargs: typeof s.plusargs === 'string' && !plusargsRefusal(s.plusargs) ? s.plusargs : '' };
}

// the devices that can be a real board: those of a device class (core/device-classes.js), on a board
const DEVICE_NODES = Object.values(DEVICE_CLASSES).map(c => c.node);
const realNodes = sys => (sys?.nodes || []).filter(n => DEVICE_NODES.includes(n.kind) && n.board).map(n => n.id);

// the devices QEMU can run: those whose board says its machine (core/bench-doc.js MCU_BOARDS' `qemu`)
const qemuNodes = sys => (sys?.nodes || []).filter(n => mcuBoard(n.board)?.qemu).map(n => n.id);
/** Whether the device `id` of `sys` can run its real firmware in QEMU (#9773). */
export const canQemu = (sys, id) => qemuNodes(sys).includes(id);
const okImage = p => typeof p === 'string' && !!p.trim();

/** Why the devices in a QEMU `qemu` ({ id: flash image }) cannot be, or null. */
function qemuRefusal(sys, qemu) {
  if (qemu == null) return null;
  if (typeof qemu !== 'object' || Array.isArray(qemu)) return 'qemu: { device: its flash image }';
  const odd = Object.keys(qemu).filter(id => !qemuNodes(sys).includes(id));
  if (odd.length) return `qemu: the ESP32s that run in QEMU: ${odd.join(', ')} is not one of ${qemuNodes(sys).join(', ') || 'none'}`;
  const none = Object.keys(qemu).find(id => !okImage(qemu[id]));
  return none ? `qemu: ${none}: its flash image's path` : null;
}

/** A run's plusargs ('+UVM_TESTNAME=t +V', as a simulator's command line takes them) as the simulator's option takes
 *  them: ['UVM_TESTNAME=t', 'V'] (#9118). */
export const plusargList = text => String(text ?? '').split(/\s+/).filter(Boolean).map(a => a.slice(1));
/** Why `text` cannot be a run's plusargs, or null: each word begins with + and names something. */
const plusargsRefusal = text => (typeof text !== 'string' ? 'plusargs: a text, as a simulator\'s command line takes them (+UVM_TESTNAME=my_test +UVM_VERBOSITY=UVM_HIGH)'
  : text.split(/\s+/).filter(Boolean).every(a => /^\+[^+\s]/.test(a)) ? null : `plusargs: each begins with + and a name (${text.split(/\s+/).find(a => a && !/^\+[^+\s]/.test(a))})`);

/** A simulation's seed: a whole number from 1 to 2^32 - 1 (#8695). */
export const SEED_MAX = 0xffffffff;
const okSeed = v => Number.isInteger(v) && v >= 1 && v <= SEED_MAX;

// a breakpoint as kept: { file, line } (#6565: core/bench-breaks.js)
const okBreakpoint = b => typeof b?.file === 'string' && !!b.file && Number.isInteger(b.line) && b.line >= 1;

/** Why the Simulation Properties `{ nodes, ms, stimulus }` cannot be (`files` the project's paths), or null. */
function simulateRefusal(sys, { nodes, ms, stimulus, breakpoints, triggers, real, qemu, seed, plusargs }, files) {
  if (qemuRefusal(sys, qemu)) return qemuRefusal(sys, qemu);
  const odd = real == null ? [] : Array.isArray(real) ? real.filter(id => !realNodes(sys).includes(id)) : ['real'];
  if (odd.length) return `real: the devices that are real boards: ${odd.join(', ')} is not one of ${realNodes(sys).join(', ') || 'none'}`;
  if (seed != null && !okSeed(seed)) return `seed: a whole number from 1 to ${SEED_MAX} (none: the simulator's own)`;
  if (plusargs != null && plusargsRefusal(plusargs)) return plusargsRefusal(plusargs);
  if (nodes != null && !runnableNodes(sys).every(id => nodes.includes(id))) { const why = runRefusal(sys, nodes); if (why) return why; }
  if (ms != null && runTimeRefusal(ms)) return runTimeRefusal(ms);
  if (stimulus && !/\.stim\.json$/i.test(stimulus)) return `${stimulus}: a stimulus file is a .stim.json`;
  if (stimulus && files && !files.includes(stimulus)) return `${stimulus}: no such file in the project`;
  if (breakpoints != null && !(Array.isArray(breakpoints) && breakpoints.every(okBreakpoint))) return 'breakpoints: [{ file, line }], a line from 1';
  if (triggers != null && triggersRefusal(triggers)) return triggersRefusal(triggers);
  const gone = files && breakpoints?.find(b => !files.includes(b.file));
  if (gone) return `${gone.file}: no such file in the project`;
  return null;
}

/** The project `pj` with the Simulation Properties `set` ({ nodes, ms, stimulus, breakpoints, triggers, real, qemu }: those given; nodes
 *  null or all, ms SIMULATE_MS, stimulus '' or null, breakpoints or triggers none: left out) for `sys` (`files` the project's paths), or
 *  { error }. */
export function withSimulateSettings(pj, sys, set, files = null) {
  const error = simulateRefusal(sys, set, files);
  if (error) return { error };
  const { simulate = {}, ...rest } = pj.system || {};
  const next = { ...simulate };
  if ('nodes' in set) { if (set.nodes == null || runnableNodes(sys).every(id => set.nodes.includes(id))) delete next.nodes; else next.nodes = runnableNodes(sys).filter(id => set.nodes.includes(id)); }
  if ('ms' in set) { if (set.ms == null || Number(set.ms) === SIMULATE_MS) delete next.ms; else next.ms = Number(set.ms); }
  if ('stimulus' in set) { if (!set.stimulus) delete next.stimulus; else next.stimulus = set.stimulus; }
  if ('seed' in set) { if (set.seed == null) delete next.seed; else next.seed = set.seed; }
  if ('plusargs' in set) { const t = plusargList(set.plusargs).map(a => `+${a}`).join(' '); if (!t) delete next.plusargs; else next.plusargs = t; }
  if ('breakpoints' in set) { if (!set.breakpoints?.length) delete next.breakpoints; else next.breakpoints = set.breakpoints.map(b => ({ file: b.file, line: b.line })); }
  if ('triggers' in set) { if (!set.triggers?.length) delete next.triggers; else next.triggers = set.triggers.map(triggerOf); }
  if ('real' in set) { if (!set.real?.length) delete next.real; else next.real = realNodes(sys).filter(id => set.real.includes(id)); }
  if ('qemu' in set) { if (!Object.keys(set.qemu ?? {}).length) delete next.qemu; else next.qemu = { ...set.qemu }; }
  const both = Object.keys(next.qemu ?? {}).filter(id => next.real?.includes(id));
  if (both.length) return { error: `${both.join(', ')}: a real board or in QEMU, not both` };
  const system = Object.keys(next).length ? { ...rest, simulate: next } : rest;
  const out = { ...pj, system };
  if (!Object.keys(system).length) delete out.system;
  return out;
}

/** What the device `id` is in the project `pj`'s Simulate runs of `sys`: 'real' (its board), 'qemu', or '' (simulated). */
export function deviceRun(pj, sys, id) {
  const { real, qemu } = simulateSettingsOf(pj, sys);
  return real.includes(id) ? 'real' : qemu[id] ? 'qemu' : '';
}
/** The project `pj` with its device `id` made `how`: 'real' (its board), { qemu: its flash image } (#9773) or '' (simulated), one
 *  of them alone; or { error }. */
export function withDeviceRun(pj, sys, id, how) {
  const now = simulateSettingsOf(pj, sys), { [id]: _, ...qemu } = now.qemu, others = now.real.filter(x => x !== id);
  return withSimulateSettings(pj, sys, { real: how === 'real' ? [...others, id] : others, qemu: how?.qemu !== undefined ? { ...qemu, [id]: how.qemu } : qemu });
}
