// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Try it's one front door (#8051 phase 4): every Try it of a device or of the bench goes through tryIt, the Board
// Emulator's checks first (the open documents saved, the drawings' code made, each FPGA that runs its Check Syntax; a
// single device's own FPGA its pins set and its constraints its board's), then the bench's Try it on its own drawing (a
// single device's bench of one, a bench's device with what it needs, the whole bench: web/js/circuit-try-bench.js,
// #8372), run again when the design changes (its settings kept). The MCP's try_it runs the same
// System (server/mcp-try-it.js). Loaded when it runs (the menus' and the Processes rows' actions).
import { S, app, projectBoard } from './app.js';
import { uiLog, logError } from './console.js';
import { MODEL_NAMES, emulateModelsOf, modelRefusal } from '/core/bench-models.js';
import { withShield } from '/core/processor-shield.js';
import { deviceDir } from '/core/import-source.js';
import { BENCH_PATH } from '/core/bench-doc.js';
import { flowTop } from '/core/project-devices.js';

/** Its name, in its titles and its messages. */
const AS = 'Try it';

/** The checks before a run (the Board Emulator's, #8051 phase 4): savedFirst, then checkedModules. Whether it runs. */
const tryChecks = async (nodes) => await savedFirst() && checkedModules(nodes);

/** The open documents saved, what another program changed read (#10378), the drawings' missing code made: what a run
 *  changes of the design itself, before it takes the design as run (#10135). Whether they were saved. */
export async function savedFirst() {
  const { saveAll } = await import('./processes.js');
  if (!await saveAll()) return false;
  // (at once, both of the disk: a slow link's round trips not one after the other; code written, the project read again by it)
  const [r, changed] = await Promise.all([(await import('./drawing-check.js')).drawingsBeforeFlow(), changedOnDisk()]);
  if (!r?.written.length && changed()) await (await import('./project.js')).reloadProject();
  return true;
}

// the project's sources and drawings read from the disk (#10378) -> whether one is not as the page has it: saved by
// another program and Try it pressed before the page is told (web/js/project-watch.js), the source of before ran, and the
// change, told later, was one of the design. The open documents and the console's line are the notice's, as it comes. A
// project followed: its files are its owner's
async function changedOnDisk() {
  const { api } = await import('./api.js');
  const { designState } = await import('./state-design.js');
  await (await import('./project.js')).currentProject().catch(() => {});
  const name = S.project?.name;
  if (!name || api.following) return () => false;
  const [sources, drawings] = await Promise.all([api.sources(name).catch(() => null),
    Promise.all(Object.keys(designState.viewTexts || {}).map(async (f) => [f, await api.readFile(name, f).catch(() => null)]))]);
  const list = (l) => JSON.stringify(l.filter((s) => !s.view).map((s) => [s.path, s.text]));
  return () => !!sources && S.project?.name === name && (list(sources) !== list(designState.sources) || drawings.some(([f, t]) => t !== null && t !== designState.viewTexts?.[f]));
}

/** Each FPGA that runs (`nodes`: { id, module }) through its module's Check Syntax (its errors said there), its device's own
 *  sources (#10308; no id: the project's own device). Whether they pass. */
export async function checkedModules(nodes) {
  const { checkSyntax } = await import('./processes.js');
  for (const { id = null, module } of nodes) if (module && !await checkSyntax(module, false, { hierarchy: true, device: id })) return false;
  return true;
}

// a single FPGA project's bench's System with its board's pins, its constraints file's (not among the texts a System's
// nodes' pins are read from: core/bench-constraints.js withNodePins), each node then its pins alone (as a document of
// before's, read again as they are)
export async function withOwnPins(sys) {
  const { api } = await import('./api.js');
  const { withNodePins, constraintsPaths } = await import('/core/bench-constraints.js');
  const texts = {};
  for (const p of constraintsPaths(sys)) { try { texts[p] = await api.readFile(S.project.name, p); } catch { /* none yet: said by the run */ } }
  const r = withNodePins(sys, texts).system;
  return { ...r, nodes: r.nodes.map((n) => (n.constraints ? { ...n, constraints: null } : n)) };
}

/**
 * Try it on `target`: { node, model } a bench's device on its board (an FPGA's on `model`: 'rtl', null, or one its
 * toolchain makes; a processor board's with its bench), { bench: true } the whole bench on its drawing, else the project's
 * own device (a single device project's, on `model` too, #8118; none: its Try it Properties'). A device's runs on the bench's drawing (#8372: Try it runs on the circuit, the
 * emulator's view of its own retired, and gone since its phase 6). `quiet`: no dialog, nothing said before it runs.
 * Whether it opened.
 */
export async function tryIt(target = {}, { quiet = false } = {}) {
  if (target.bench) { await (await import('./circuit-try-bench.js')).tryBench(); return true; }
  if (target.node) return tryNode(target.node, target.model ?? null, quiet);
  return tryOwn(target.model ?? null, quiet);
}

/** The project's Try it (the toolbar's and the flow's, #8051 phase 5b: Emulate's before): a bench of several devices' the
 *  whole bench's, else its own device's. Whether it opened. */
export async function tryProject() {
  const { systemTop } = await import('./design-bench.js');
  return tryIt(systemTop() ? { bench: true } : {});
}

// whether a bench's node (`n`: { kind }) is tried on its board: a device (an FPGA, a microcontroller); a circuit's is its
// circuit's (its Try it the bench's)
const TRIED = ['fpga', 'mcu'];
const triesDevice = (n) => !!n && TRIED.includes(n.kind);

/** Try it's key in the view kept for a reload (web/js/view-state.js, #8135, as the Board Emulator's `emulator:<top>`):
 *  `try:` the project's own device, `try:<node>` a bench's device, `try:<node>@<model>` on a netlist model (`try:@<model>`
 *  the project's own device's, asked for: #8118). */
export const reopenKey = (node = null, model = null) => `try:${node ?? ''}${model && model !== 'rtl' ? `@${model}` : ''}`;

// a bench's device on its board, with what it needs (its processor board's bench)
async function tryNode(n, model, quiet) {
  const { shownSystem } = await import('./design-bench.js');
  const s = shownSystem();
  if (!s?.system) { logError(`Try it: ${n?.id ?? 'the device'}: ${s ? `${s.file} is not read` : 'the project has no bench'}`); return false; }
  const node = s.system.nodes.find((x) => x.id === n.id) ?? n;
  if (!triesDevice(node)) { logError(`Try it: ${node.id}: a ${node.kind} has no Try it of its own (its circuit's)`); return false; }
  // (a device's own chip, no board, #8049: its Try it the bench's, its pins wired there)
  if (!node.board && node.chip) return (await import('./circuit-try-bench.js')).tryOnBench({ device: node.id });
  const nodes = withShield(s.system, node.id);
  if (!await tryChecks(s.system.nodes.filter((x) => nodes.includes(x.id)))) return false;
  // (no model asked (its row's menu's Try it, #8444: a model row of its Processes before): the Try it Properties' one, named)
  model = model ?? emulateModelsOf(S.project, s.system)[node.id] ?? null;
  if (!quiet) uiLog(`Try it: ${node.id} on its board${model && model !== 'rtl' ? `, its ${MODEL_NAMES[model]} model` : ''}`);
  const models = model ? { [node.id]: model } : null, netlist = model && model !== 'rtl' ? MODEL_NAMES[model] : null;
  // (on the bench's drawing, #8372: its nodes alone run there)
  return (await import('./circuit-try-bench.js')).tryOnBench({ device: node.id, nodes, models, netlist, checked: true, reopen: reopenKey(node.id, model) });
}

// the project's own device on its board (a single FPGA project's: its top), its bench of one (#8051 phase 4: the System
// Emulator's, as a bench's device; the Board Emulator's before); on `asked` (#8118), else its Try it Properties' model
async function tryOwn(asked, quiet) {
  const top = flowTop(S.project), alone = !!top && !S.project.top;   // (a Zynq with no module of its own, #9657: its program on its EMIO lines, no syntax, pins nor constraints of a module's)
  if (!top) { logError(`Try it: the device has no top module (its Top module, in its Properties)`); return false; }
  const { ownModelHere, ownSystemHere } = await import('./try-own-model.js');
  const why = asked ? modelRefusal(ownSystemHere()?.nodes[0], asked) : null;
  if (why) { logError(`Try it: ${why}`); return false; }
  // (a device with no board, #8049: its own chip on the bench, tried there with the circuit around it, as the bench's Try it)
  if (!S.project.board) return (await import('./circuit-try-bench.js')).tryChipBench(deviceDir(S.project) ?? 'fpga', asked);
  if (!await tryChecks(alone ? [] : [{ module: top }])) return false;
  const { loadUcfText } = await import('./processes.js');
  const ucf = await loadUcfText();
  // (no pins set: said first, I/O Pin Planning one click away; a run again on a change says nothing, as the Board
  // Emulator's, #1508)
  if (!alone && !quiet && !await (await import('./pins-check.js')).pinsReady(ucf, 'try', () => app.openPinPlanner(top), S.project.device)) return false;
  // (constraints made for another board: said, their regeneration offered, #3742)
  if (!alone && !await (await import('./implement.js')).boardConstraints(projectBoard(), { emulate: true, quiet, name: AS })) return false;
  const sys = await ownSystem();
  if (!sys) { logError(`Try it: ${top}: its board is not on its bench (View/Edit Bench)`); return false; }
  const model = asked ?? ownModelHere();
  if (!quiet) uiLog(`Try it: ${top} on its board${model !== 'rtl' ? `, its ${MODEL_NAMES[model]} model` : ''}`);
  // (on the bench's drawing, #8372: the bench's own Try it, its board's node the project's device, its pins its constraints')
  return (await import('./circuit-try-bench.js')).tryOnBench({ device: sys.nodes.find(triesDevice)?.id ?? null, model, checked: true, reopen: reopenKey(null, asked) });
}

// a single FPGA project's bench as its System, its board's node the project's device, its pins its constraints file's;
// null: its board is not on it
async function ownSystem() {
  const { api } = await import('./api.js');
  const { singleBenchSystem } = await import('/core/project-bench-model.js');
  let m = null;
  try { m = JSON.parse(await api.readFile(S.project.name, BENCH_PATH)); } catch { return null; }
  const sys = singleBenchSystem(S.project, m, BENCH_PATH);
  return sys ? withOwnPins(sys) : null;
}
