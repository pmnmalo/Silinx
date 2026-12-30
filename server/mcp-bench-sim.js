// Simulate Bench on the MCP server (#4701, #2674, docs/SPECIFICATION.md): `simulate` of a multi-device project, or of a System
// document (server/mcp-hdl.js; `<file>#a,b` its nodes a and b alone, #5581: core/bench-alone.js), runs the System as Simulate Bench does (core/bench-run.js): each FPGA node's module elaborated and compiled (Yosys, the compiled engine), each
// microcontroller's firmware read, the terminals' text typed at the start, run for a time; each wire's decoded bytes, the
// terminals' text, the warnings, and the System's waves written as a VCD (build/<name>.vcd).
import fsp from 'node:fs/promises';
import * as P from './projects.js';
import { topElsewhere, topElsewhereText } from '../core/device-sources.js';
import { toolError, projectText, elaborateView, benchIds, systemFileArg, viewSourcesOf } from './mcp-util.js';
import { readBenchModel, isSystemSource, mcuBoard } from '../core/bench-doc.js';
import { prepareSystem, systemReport, runTimeText, systemInputs, systemFromInputs, loadEngines, disposeSystem } from '../core/bench-run.js';
import './rp2040-firmware.js';   // (a Pico's firmware read from the local server's copy, #5494)
import './esp32-spawn.js';   // (an ESP32's MicroPython in a Node Worker, #5495)
import './zynq-ps-spawn.js';   // (a Zynq PS's program in a Node Worker, #4689)
import { emulationBoards, withBoards, watchBoards, boardStates } from '../core/bench-emu.js';
import { matrixText } from '../core/uno-r4-matrix.js';
import { recordNodes, systemVcd } from '../core/bench-waves.js';
import { wireFrames } from '../core/bench-build.js';
import { ucfPort } from '../core/board-constraints.js';
import { normalizeCircuit } from '../core/circuit.js';
import { flattenBench } from '../core/bench-flatten.js';
import { benchTexts } from './bench-texts.js';

const CIRCUIT = /\.circ\.json$/i;
import { writtenClocks } from '../core/bench-own-clock.js';
import { runningSystem, emulateNodesOf, runName, simulateSettingsOf, runTimeRefusal, SIMULATE_MS } from '../core/bench-alone.js';
import { readStimulus, setsControls, stimulusSteps, runSteps } from '../core/bench-stimulus.js';
import { debugRun, memoryText, codeLines } from './mcp-bench-debug.js';
import { setTriggers } from '../core/bench-trigger.js';
import { nsText } from '../core/bench-expect.js';
import { MODEL_NAMES, emulateModelsOf } from '../core/bench-models.js';
import { compile, elaborate } from '../core/compile.js';
import { primitiveSources } from '../core/unisim.js';
import { scalarizeNetlist } from '../core/netlist-hier.js';
import { withNodePins } from '../core/bench-constraints.js';
import { constraintsTexts } from './bench-constraints.js';
import { isRegmapFile, regmapFor, hierModules } from '../core/regmap.js';
import { controlSteps } from '../core/bench-controls.js';
import { applyControl } from '../core/bench-emu-fpga-io.js';
import { fpgaNotes } from '../core/fpga-note.js';
import { fidelityLines } from '../core/bench-fidelity.js';
import { watchValues } from '../core/bench-emu-watch.js';
import { fpgaScopes, startFpgaScopes, fpgaScopeResults } from './mcp-bench-scope.js';
import { engineOf } from '../core/bench-contract.js';
import { withRealDevices, realWord, realText, qemuText, qemuOldText, realLagText, controlsWithReal } from '../core/bench-real.js';
import { RealTimeClock } from '../core/bench-realtime.js';
import { isTrusted, untrustedMessage } from '../core/trust.js';
import { SCOPE_PROPS, scopeSettingError, scopeValue } from '../core/circuit-scope.js';
import { measureText } from '../core/scope.js';
import { watchChoices, watchText } from '../core/emulator-view.js';
import { vgaSummary, vgaPng } from './mcp-vga.js';
import { sourcesWithDrawn } from '../core/drawn-sources.js';

// the circuit nodes' circuits ({ path: circuit }: their boards, which run); one not read left out
async function circuitsOf(name, sys, texts = null) {
  const out = {};
  for (const n of sys.nodes.filter(x => x.kind === 'circuit' && x.circuit)) {
    try { out[n.circuit] = normalizeCircuit(JSON.parse(await P.readFile(name, n.circuit))); } catch { /* (kept) */ }
    // (the bench's, its sub-circuits' devices and cables on it, #7852: as its System was read)
    if (texts?.[n.circuit] != null && out[n.circuit]) out[n.circuit] = normalizeCircuit(flattenBench(out[n.circuit], texts).model);
  }
  return out;
}

// the FPGA nodes' models (`models`: { id: model }) read from their builds ({ id: { path, lang, text } }), each made when it is
// not made yet or out of date, as the interface's (#8118, #9827: server/own-model.js), its line in `said`; or the tool's error;
// `own`: a lone FPGA's, its project's build's
async function modelNetlists(name, sys, models, { own = false, said = [], run = '' } = {}) {
  const out = {};
  for (const [id, m] of Object.entries(models)) {
    if (!sys.nodes.some(n => n.id === id)) continue;
    const { nodeNetlist, ownNetlist } = await import('./own-model.js');
    const file = await (own ? ownNetlist : nodeNetlist)(name, id, m, { said, run });
    const raw = await P.readFile(name, file), verilog = /\.v$/i.test(file);
    out[id] = { path: file, lang: verilog ? 'verilog' : 'vhdl', text: verilog ? raw : scalarizeNetlist(raw), role: 'design', netlist: m };
  }
  return out;
}

// the stimulus file `path` read (#5581), or the tool's error
async function stimulusOf(name, path) {
  const r = readStimulus(await projectText(name, path, `no stimulus file '${path}' in the project '${name}' (its Simulation Properties name it)`));
  if (r.error) throw toolError(`${path}: ${r.error}`);
  return r.stimulus;
}

// the System's FPGA nodes' modules elaborated, each from its device's own sources (#10308): their ports ({ id: [{ name,
// dir, width }] }) and designs ({ id: design })
async function modulesOf(name, sys) {
  const ports = {}, designs = {}, ids = await benchIds(name, await P.readProject(name));
  for (const n of sys.nodes.filter(x => x.kind === 'fpga' && x.module)) {
    const v = await elaborateView(name, { top: String(n.module), device: n.id }).catch(e => ({ error: e.message }));
    if (!v.design) continue;
    // (one whose top is not its own, #11645: refused, not run with another device's)
    const away = topElsewhere(ids, n, v.lib);
    if (away) throw toolError(topElsewhereText(n, away));
    designs[n.id] = v.design;
    ports[n.id] = v.design.top.ports.map(ucfPort).map(p => ({ name: p.name, dir: p.dir, width: p.width }));
  }
  return { ports, designs };
}

/**
 * Simulate Bench (the MCP server's `simulate` of a System document, #4701): the System of `file` in the project `name`
 * run for `ms`, the terminals' text `type` ({ terminal: text }) typed at the start; the tool's result. controls: the
 * System's boards emulated (Emulate Bench, #5212: core/bench-emu.js): [{ node, control: 'btn0' | 'sw3', on, at_ns }],
 * each set at its time as its click does; then what each board shows over the run's last 10 ms.
 */
// the project's register maps' texts ({ path: text })
async function mapTexts(name) {
  const out = {};
  for (const f of (await P.fileTree(name)).filter(isRegmapFile)) out[f] = await P.readFile(name, f);
  return out;
}

export async function simulateSystem(name, top, { ms, type = {}, ports = null, signal = null, controls = null, pause = false, debug = [], models = null, as = null, system = null, vgaImage = null, engines = {}, timing = {}, watch = {}, scopes = null, check = false } = {}) {
  const r = await systemRun(name, top, { ms, ports, signal, controls, debug: pause || debug.length > 0, models, as, system, engines, timing, check });   // (a Pico's program hooked to be paused, #6649)
  const { file, sys, ready } = r;
  // (its last run's state, as the interface marks it, #11307: Simulate Device's and Simulate Bench's, no Try it's)
  const only = String(top).includes('#'), mine = !controls && !as;
  const note = async run => { if (mine) await (await import('./mcp-sim-status.js')).noteSystemRun(name, { only, ids: r.ids, sys, alone: !!system, ...run }).catch(() => {}); };
  if (ready.error) { await note({ failed: true }); throw toolError(`${file}: ${ready.error}`); }
  try {
    const looks = watchedSignals(sys, r.designs, watch);   // (each FPGA's Watch, #8051 phase 3d)
    // (each FPGA's oscilloscope, #5383: try_it's `scopes` on an FPGA's id, the project's channels and settings under them)
    const fs = fpgaScopes(sys, r.designs, scopes, await P.readProject(name));
    return await runReady(name, file, sys, { ...r, type, controls, pause, debug, vgaImage, looks, scopes: fs.rest, fpgaScopes: fs.fpga, fpgaIds: fs.ids, note });
  } finally { disposeSystem(ready); }   // (an ESP32's Worker ended, #5495; a real board's port closed, #9248)
}

// each FPGA of the System `sys` that runs through its Check Syntax (its hierarchy's errors, as the interface's Try it,
// #8051 phase 4: web/js/try-it.js tryChecks): its errors refused, `run` the run's name
async function checkFpgas(name, sys, run) {
  const { elaborateView } = await import('./mcp-util.js');
  for (const { id, module: mod } of sys.nodes.filter(n => n.module)) {
    const v = await elaborateView(name, { top: mod, hierarchy: true, lint: false, device: id });
    const errs = v.diags.filter(d => d.severity === 'error');
    if (errs.length || !v.design?.top) throw toolError(`${run}: ${mod} has ${errs.length || 1} error(s) (check_syntax): ${errs.slice(0, 3).map(e => `${e.file}:${e.line} ${e.message}`).join('; ') || `'${mod}' does not elaborate`}`);
  }
}

/**
 * A System document of the project built to run, as Simulate Bench and Emulate Bench build it (its nodes, pins,
 * modules, firmware, stimulus; the boards emulated with controls): { file, sys, ready (prepareSystem's: { sim,
 * terminals… } or { error }), emu, stimulus, set, ms, said, ids, run }. The caller runs it, then disposeSystem(ready).
 * A single device project's own (`system`): its models its project's build's (#8118).
 * try_it's (#7785): `models` its FPGA nodes' models ({ id: model }, the Emulation Properties' else), `as` its messages'
 * name (Try it: uno), `system` a single device project's own System ({ file, system }: its project file's, no bench),
 * `engines` its FPGAs' engines ({ id: 'compiled' | 'event' }, #8051: the event-driven one's timing generics divided, as
 * the page's Try it divides them), `check` each FPGA that runs through its Check Syntax first (#8051 phase 4: Try it's, as
 * the interface's), its errors the tool's.
 */
export async function systemRun(name, top, { ms, ports: serial = null, signal = null, controls = null, debug = false, models: chosen = null, as = null, system = null, engines = {}, timing = {}, check = false } = {}) {
  // (`<file>#a,b`: its nodes a and b alone, #5581; else with controls, Emulate Bench's: the Emulation Properties' nodes;
  // with none, Simulate Bench's: the Simulation Properties' nodes, time and stimulus file)
  const [file, only] = String(top).split('#');
  const at = system ? system.file : await systemFileArg(name, file);   // (a multi-device project of before migrated onto its bench first: its bench's, #6477)
  if (!system && !isSystemSource(at)) throw toolError(`'${file}' is not the project's bench (bench.circ.json)`);
  // (a bench's sub-circuits' devices its own, #7716, #7852: read with the project's circuits, its circuit node's the bench
  // flattened, their devices and cables in it)
  const texts = system || !CIRCUIT.test(at) ? null : await benchTexts(name, await P.fileTree(name), at);
  const r = system ?? readBenchModel(texts?.[at] ?? await projectText(name, at, `no bench '${file}' in the project '${name}'`), { path: at, project: name, circuits: texts });
  if (r.error) throw toolError(`${at}: ${r.error}`);
  const pj = await P.readProject(name), set = controls ? null : simulateSettingsOf(pj, r.system);
  // (its circuit nodes' own parts, #6559: its part packages and KiCad parts, as try_it reads them)
  await (await import('../core/circuit-kicad.js')).useProjectParts(P, name);
  ms ??= set?.ms ?? SIMULATE_MS;
  if (runTimeRefusal(ms)) throw toolError(`time_ns: ${runTimeRefusal(ms)}`);   // (Simulation Properties' check, #6257)
  const ids = only != null ? only.split(',').map(x => x.trim()).filter(Boolean) : controls ? emulateNodesOf(pj, r.system) : set.nodes;
  const stimulus = set?.stimulus ? await stimulusOf(name, set.stimulus) : null;
  // (each FPGA node's pins its constraints file's, #5581; its problems the run's warnings)
  const pinned = withNodePins(r.system, await constraintsTexts(name, r.system, await P.fileTree(name)));
  const cut = runningSystem(pinned.system, ids, { circuits: await circuitsOf(name, r.system, texts) });
  if (cut.error) throw toolError(`top: ${cut.error}`);
  cut.system = withRealDevices(cut.system, set?.real, set?.qemu);   // (its real boards, #9248; its ESP32s in QEMU, #9773)
  // (a project from outside does not open a serial port of this computer, nor starts a QEMU, until the user trusts it, as Program)
  const outside = cut.system.nodes.find(n => n.real);
  if (outside && !isTrusted(pj)) throw toolError(untrustedMessage(name, `${realWord(outside)} on the bench`, pj));
  // (its name: try_it's, `as`; Try it's with controls, Emulate gone, #8051 phase 5; else Simulate Bench's, Simulate Device's)
  const run = as ?? (controls ? `Try it: ${only != null ? ids.join(', ') : 'bench'}` : runName('Simulate', ids));
  if (check) await checkFpgas(name, cut.system, run);
  // (the pins' problems of the devices that run, as the page's: #11285)
  const said = [...pinned.problems.filter(p => cut.system.nodes.some(n => n.id === p.node)).map(p => p.message), ...cut.warnings].map(w => `WARNING: ${run}: ${w}`);
  // (its microcontrollers' firmware built first when not built or out of date, #7787: the examples ship none)
  const first = await (await import('./firmware-first.js')).buildFirmwareFirst(name, { ...cut.system, nodes: cut.system.nodes.filter(n => !n.real) }, ids);
  if (first.error) throw toolError(`${[...first.lines, ''].join('\n')}${run}: ${first.error}`);
  said.unshift(...first.lines);
  const sys = { ...cut.system, nodes: cut.system.nodes.map(n => (first.firmware[n.id] && !n.firmware ? { ...n, firmware: first.firmware[n.id] } : n)) };
  const { ports, designs } = await modulesOf(name, sys);
  const generics = await engineGenerics(sys, designs, engines, run, said, timing);
  // (Emulate Bench's: each FPGA node's model, its Emulation Properties', #5612; read from its node's build)
  const models = controls ? await modelNetlists(name, sys, chosen ?? emulateModelsOf(pj, sys), { own: !!system, said, run }) : {};
  // (a model's cell with no model, an empty black box: the page's "Run anyway?" a warning here, #8135)
  const { modelErrors, elabErrorsText } = await import('../core/model-errors.js');
  for (const [id, net] of Object.entries(models)) {
    const errs = modelErrors(net, sys.nodes.find(n => n.id === id).module);
    if (errs.length) said.push(`WARNING: ${run}: ${id}'s ${MODEL_NAMES[net.netlist].toLowerCase()} model has ${elabErrorsText(errs)} (${errs.slice(0, 3).map(d => d.message).join('; ')}${errs.length > 3 ? '; …' : ''}): the results will not match the hardware`);
  }
  const { netlistOf } = await import('../core/compiled-sim.js');
  const { designLevels } = await import('../core/emulate-headers.js');
  const { yosysNode } = await import('../packages/silinx-fpga/src/node.js');
  const { deviceSources } = await import('../core/device-sources.js');
  const how = {
    nodePorts: ports, written: writtenClocks(designs),
    netlist: async (m, id) => {
      if (models[id]) { const d = elaborate(compile([...primitiveSources([models[id]]), models[id]]), m); if (!d.top) throw new Error(`its model ${models[id].path} does not elaborate`); return { ...await netlistOf(d, { run: yosysNode }), levels: designLevels(designs[id]?.top?.params) }; }   // (a model has no generics: its module's levels, #10608)
      if (!designs[id]) throw new Error(`no module '${m}' that elaborates in the project`); return netlistOf(designs[id], { run: yosysNode });
    },
    firmware: async p => (/\.elf$/i.test(p) ? P.readFileBytes(name, p) : P.readFile(name, p)),   // (the page's reads, #5198)
    circuit: p => P.readFile(name, p),   // (a circuit node's, #5215)
    nodeFiles: async () => P.fileTree(name),   // (a CircuitPython node's drive's: its folder's, #5697)
    regmap: async (m, id) => regmapFor(await mapTexts(name), designs[id] ? hierModules(designs[id].top) : [m]),   // (a module made from a register map, or one instancing it: its accesses, #5288)
    breakpoints: set?.breakpoints ?? [],   // (its processors' programs', #6565: the run stops at the first reached)
    debug,   // (a run paused with no breakpoint: a Pico's MicroPython hooked, #6649)
    // (Try it's, #8051: an FPGA whose module the compiled engine cannot compile run on the event-driven one, from its
    // sources, its warning saying why, as the page's Try it)
    fallback: !!controls, engines, generics, yosys: yosysNode,
    rtl: async (m, id) => {
      if (models[id]) return { top: m, sources: [...primitiveSources([models[id]]), models[id]] };
      const srcs = deviceSources(await viewSourcesOf(name, pj, false), id);
      return { top: m, sources: [...primitiveSources(srcs), ...srcs] };
    },
    // (its bench's chips of the project's modules, #7194: the project's HDL and drawings)
    chips: async () => {
      const files = await P.fileTree(name);
      // (its drawings with no HDL file theirs made in memory, #8219, as the page's: core/drawn-sources.js)
      const hdl = (await sourcesWithDrawn(P, name)).map(x => ({ path: x.path, text: x.text, lang: x.lang }));
      const drawings = {};
      // (a schematic too, run by Try it's engine, #8219)
      for (const f of files.filter(x => /\.(fsm|asm|tt|bool|pn|circ|sch)\.json$/i.test(x))) drawings[f] = await P.readFile(name, f).catch(() => '');
      return { hdl, drawings, ids: await benchIds(name, pj) };
    },
  };
  // (a stimulus that sets a board's controls: the boards emulated, their steps set as the run goes, #5581)
  const stray = Object.keys(serial ?? {}).find(id => !sys.nodes.some(n => n.id === id && n.real && !n.qemu));
  if (stray) throw toolError(`ports: '${stray}' is not a real device of the run (set_process_properties' simulation: { real })`);
  if (setsControls(stimulus) && sys.nodes.some(n => n.real)) throw toolError(controlsWithReal(set.stimulus, sys.nodes.filter(n => n.real).map(n => n.id), sys.nodes.some(n => n.qemu)));
  const emu = controls || setsControls(stimulus) ? await emulated(sys, how) : null;
  // (the real boards' and the QEMUs' wall clock: a cancelled call, or a port that never opened, ends the run)
  const clock = new RealTimeClock();
  signal?.addEventListener('abort', () => clock.stop(toolError('cancelled')), { once: true });
  const ready = emu ? emu.ready : await prepareSystem(sys, { ...how, record: true, clock, real: b => realBoard(name, sys, b, { port: serial?.[b.id], said, run, clock, signal }) });   // (its FPGA nodes' every output, #6651)
  said.push(...(emu?.notes ?? ready.notes ?? []).map(n => `WARNING: ${run}: ${n}`));
  return { file: at, sys, ready, emu, stimulus, set, ms, said, ids, run, designs };
}

// a real board of the run (#9248), or its firmware in a QEMU (#9773): its serial port given (simulate's `ports`), or matched by its USB id as Program's, opened; said
async function realBoard(name, sys, b, { port, said, run, clock, signal }) {
  if (signal?.aborted) throw new Error('cancelled');
  if (b.qemu) {
    const channel = await (await import('./qemu-device.js')).qemuChannel({ project: name, machine: mcuBoard(sys.nodes.find(n => n.id === b.id).board).qemu, files: { flash: b.qemu } });
    said.push(`${run}: ${qemuText(b, channel.version)}.`);
    if (channel.old) said.push(`WARNING: ${run}: ${qemuOldText(b.id, channel.old)}`);
    return channel;
  }
  const { serialPortOf, serialChannel } = await import('./serial-monitor.js');
  const at = await serialPortOf({ project: name, node: b.id, port, baud: b.baud, frame: b.frame });
  const channel = await serialChannel({ port: at.port, link: at.link, boot: !!mcuBoard(sys.nodes.find(n => n.id === b.id).board)?.portResets,
    failed: e => clock.stop(toolError(`${run}: ${b.id}: ${e.message}`)) });
  said.push(`${run}: ${realText(b, at.port)}.`);
  return channel;
}

// try_it's `watch` ({ id: [name] }, #8051 phase 3d) against the run's FPGAs' designs: { id: [{ name, w, sig }] } (sig:
// as the worker names it, core/bench-emu-watch.js), each signal by its name from the top (core/emulator-view.js)
function watchedSignals(sys, designs, watch) {
  if (watch == null || typeof watch !== 'object' || Array.isArray(watch)) throw toolError('watch: { id: [signal by its name from the top] }');
  const fpgas = sys.nodes.filter(n => n.module && designs[n.id]);   // (its FPGAs: a node with a module)
  return Object.fromEntries(Object.entries(watch).map(([id, names]) => {
    const n = fpgas.find(x => x.id === id);
    if (!n) throw toolError(`watch: '${id}' is not an FPGA of the run (${fpgas.map(x => x.id).join(', ') || 'none'})`);
    if (!Array.isArray(names)) throw toolError(`watch: ${id}: a list of its signals' names`);
    const d = designs[n.id], all = watchChoices(d), pre = `${d.top.path || d.top.name}.`;
    return [id, names.map((name) => {
      const c = all.find(x => x.name === String(name));
      if (!c) throw toolError(`watch: ${id}'s design has no signal '${name}' (by its name from the top: ${all.slice(0, 8).map(x => x.name).join(', ')}${all.length > 8 ? '…' : ''})`);
      const path = c.s.path || c.s.name;
      return { name: c.name, w: c.s.t?.w ?? 1, sig: { path, net: path.startsWith(pre) ? path.slice(pre.length) : c.s.name, w: c.s.t?.w ?? 1 } };
    })];
  }));
}

// each FPGA's timing generics for its engine (`engines`: try_it's, #8051 phase 3b; `timing`: their divider chosen, #8135): divided on the event-driven one, its
// line said as the page's Try it says it; an engine of no FPGA of the run refused
async function engineGenerics(sys, designs, engines, run, said, timing = {}) {
  const { nodeTiming } = await import('../core/bench-engines.js');
  const fpgas = sys.nodes.filter(n => n.module);   // (its FPGAs: a node with a module)
  for (const [arg, o] of [['engines', engines], ['timing', timing]]) for (const id of Object.keys(o)) if (!fpgas.some(n => n.id === id)) throw toolError(`${arg}: '${id}' is not an FPGA of the run (${fpgas.map(n => n.id).join(', ') || 'none'})`);
  const generics = {};
  for (const n of fpgas.filter(x => designs[x.id])) {
    const t = nodeTiming(designs[n.id].top.params, { engine: engines[n.id] ?? 'compiled', scale: timing[n.id] ?? null });   // (its divider chosen, #8135)
    if (t.scale > 1) { generics[n.id] = t.generics; said.push(`${run}: ${n.id}: its timing generics divided by ${t.scale.toLocaleString()} (${t.gens.map(g => g.name).join(', ')}), so that its counters advance at Try it's speed; the design is not changed.`); }
  }
  return generics;
}

// a trigger's stop as the data has it (#5497): the trigger, what it saw, its time
const triggerStop = s => ({ trigger: s.trigger, saw: s.saw, time: nsText(s.t / 1e3) });

// the System built, run and said
async function runReady(name, file, sys, { ready, emu, stimulus, set, type, controls, ms, said, ids, run, pause = false, debug = [], vgaImage = null, looks = {}, scopes = null, fpgaScopes: fsc = {}, fpgaIds = [], note = async () => {} }) {
  let steps = [];   // (a step after the run's end: not reached)
  try { steps = stimulus ? stimulusSteps(stimulus, { boards: emu?.boards ?? [], terminals: [...ready.terminals.keys()], nodes: ready.sim.nodes }) : []; }
  catch (e) { throw toolError(`${set.stimulus}: ${e.message}`); }
  for (const [id, text] of Object.entries(type || {})) {
    const t = ready.terminals.get(id);
    if (!t) throw toolError(`type: no terminal '${id}' on the bench`);
    t.send([...new TextEncoder().encode(String(text))]);
  }
  // (a run that ends: its processors' and its FPGA nodes' pins recorded, each once in its waves, #6550, #6651)
  recordNodes(ready.sim, sys);
  // (its triggers, #5497: a Simulate run's, as its breakpoints; a Try it's none)
  if (!controls) setTriggers(ready, set?.triggers);
  // (its oscilloscopes' views, #8799: those of the circuits run)
  const views = !emu ? {} : scopeViews(scopes, [...emu.boards.flatMap(b => engineOf(ready.sim.nodes.get(b.id))?.rec?.scopes.map(x => x.id) ?? []), ...fpgaIds]);
  startFpgaScopes(ready.sim, fsc);   // (each FPGA's oscilloscope recorded from the start, #5383)
  const shown = controls ? await saidShown(await runControls(ready.sim, emu.boards, controls, ms * 1e9, views), vgaImage) : null;
  let end = controls ? null : await runSteps(ready, steps, ms * 1e9);
  // (a processor stopped at a breakpoint, #6565: the run ends there, said; paused at its end, then its steps, each stop
  // said with its call stack, #6609)
  // (an Emulate run's too, with controls, #6627: paused at its end, its steps then)
  const dbg = await debugRun(ready, controls ? [] : steps, end, { pause, debug, ps: ms * 1e9, name: run, tried: !!controls });
  end = dbg.end ?? end;
  said.push(...dbg.said);
  const stopped = end?.stopped ?? null;
  // (an assertion after the run's end: not checked, said, #6555)
  for (const s of steps.filter(x => x.expect)) said.push(`WARNING: ${run}: stimulus: expect[${s.expect.i}] at ${nsText(s.expect.ns)}, after the run's end: not checked`);
  // (each FPGA's Watch at the end, as its side panel's, #8051 phase 3d)
  const watched = Object.fromEntries(Object.entries(looks).map(([id, l]) => {
    const v = watchValues(ready.sim, id, l.map(x => x.sig));
    return [id, Object.fromEntries(l.map((x, k) => [x.name, watchText(v[k], x.w)]))];
  }));
  const scoped = fpgaScopeResults(ready.sim, fsc, ready.sim.now);
  const rep = systemReport(ready), done = !!ready.sim.finished || ready.sim.now >= ms * 1e9;
  if (done || rep.errors.length) await note({ errors: rep.errors.length, at: rep.now, finished: !!ready.sim.finished });   // (stopped at a breakpoint: the mark there was before)
  const lag = realLagText(ready.sim.nodes);
  if (lag) said.push(`${run}: ${lag}.`);
  // (a Try it's run its own name: Try it: fpga, #7785)
  if (/^Try it/.test(run)) rep.lines[0] = rep.lines[0].replace(/^Simulate Bench:/, `${run}:`);
  const omitted = fidelityLines(Object.fromEntries([...ready.sim.nodes].map(([id, a]) => [id, a.fidelity])));   // (what the devices' engines leave out, #5499)
  const vcd = `build/${sys.name}.vcd`;
  await P.writeFile(name, vcd, systemVcd(ready.sim, { name: sys.name, frames: wireFrames(ready.wires) }));
  const bytes = t => t.bytes.map(b => ({ t: b.t, byte: b.byte, ...(b.error ? { error: b.error } : {}) }));
  return { text: [...said, ...rep.lines, ...omitted.map(l => l.text), ...(shown ? boardLines(shown, emu.boards) : []), ...Object.entries(watched).map(([id, w]) => `${id}'s Watch: ${Object.entries(w).map(([k, v]) => `${k} = ${v}`).join('; ')}.`), ...scoped.lines, `The waves: ${vcd}.`].join('\n'), isError: false,
    data: { project: name, file, ...(stimulus ? { stimulus: set.stimulus } : {}), time: runTimeText(rep.now), notSimulated: omitted.map(({ ids, omits }) => ({ ids, omits })), traffic: rep.traffic.map(t => ({ wire: t.wire, link: t.link, from: t.from, to: t.to, bytes: bytes(t) })), spi: rep.spi.map(x => ({ link: x.link, from: x.from, to: x.to, hz: x.hz, mode: x.mode, transfers: x.transfers })), i2c: rep.i2c.map(x => ({ link: x.link, from: x.from, to: x.to, hz: x.hz, transfers: x.transfers })), regs: rep.regs.map(x => ({ link: x.link, map: x.map, accesses: x.accesses.map(({ text, ...y }) => y) })), terminals: rep.terminals, ...(rep.mqtt ? { mqtt: rep.mqtt } : {}), ...(Object.keys(rep.circuits).length ? { circuits: rep.circuits } : {}), ...(Object.keys(watched).length ? { watch: watched } : {}), ...(scoped.lines.length ? { scope: scoped.data } : {}), ...(rep.starting.length ? { starting: rep.starting.map(({ text, ...x }) => x) } : {}), warnings: [...said.filter(l => /^WARNING/.test(l)), ...rep.warnings, ...rep.waiting], errors: rep.errors, ...(stopped?.trigger ? { stopped: triggerStop(stopped) } : stopped ? { stopped: { node: stopped.node, file: stopped.file ?? null, line: stopped.line ?? null, time: nsText(stopped.t / 1e3), pc: stopped.pc, ...(rep.debug ? { stack: rep.debug.stack, ...(rep.debug.code?.length ? { code: codeLines(rep.debug.code) } : {}), memory: memoryText(rep.debug.memory), ...(rep.debug.vars ? { vars: rep.debug.vars } : {}) } : {}) } } : {}), ...(dbg.stops.length > 1 ? { stops: dbg.stops.map(s => (s.trigger ? triggerStop(s) : { node: s.node, file: s.file ?? null, line: s.line ?? null, time: nsText(s.t / 1e3), stack: s.stack })) } : {}), ...(Object.keys(rep.registers).length ? { registers: rep.registers } : {}), ...(stimulus?.expect?.length ? { assertions: { passed: rep.asserts.filter(a => a.ok).map(a => a.text), failed: rep.asserts.filter(a => !a.ok).map(a => a.text) } } : {}), vcd, ...(ids ? { nodes: sys.nodes.map(n => n.id) } : {}), ...(shown ? { boards: shown } : {}), ...(emu?.fpga?.length ? { notes: emu.fpga } : {}) },
    untrusted: 'the bench\'s names and the bytes its devices sent' };
}

// the System built with its boards emulated (core/bench-emu.js): { ready, boards }
async function emulated(sys, how) {
  const inputs = await systemInputs(sys, how);
  if (inputs.error) return { ready: inputs, notes: [] };
  sys = inputs.system;   // (its benches' cables among its links, #6328)
  try { await loadEngines(sys); } catch (e) { return { ready: { error: e.message }, notes: [] }; }
  const boards = emulationBoards(sys, inputs);
  const ready = systemFromInputs(sys, withBoards(inputs, boards));
  if (!ready.error) watchBoards(ready.sim, boards);
  // (each FPGA's clock and what a run does not show, as the bench's Try it says it, #8496: core/fpga-note.js)
  return { ready, boards, notes: inputs.notes ?? [], fpga: ready.error ? [] : fpgaNotes(sys, inputs) };
}

// the controls set at their times (as the System Emulator's clicks), the run to `end` (ps); what each board shows over
// its last 10 ms: { node: { leds, digits, lcd, serial, vga } (an FPGA's, every peripheral its board has, #8051) | { pins,
// led } | { leds, inputs, lit } (a circuit's, #5322; `glow` too, lampsDim) }, an FPGA's serial bytes those of the whole run; the run awaited (an
// ESP32's JSPI back end, #5658)
async function runControls(sim, boards, controls, end, views = {}) {
  let list;
  // (core/bench-controls.js, #5602: its error the tool's)
  try { list = controlSteps(boards, controls, end); } catch (e) { throw toolError(e.message); }
  const go = t => (sim.async ? sim.runAsync(t) : sim.run(t));
  for (const c of list) { await go(c.t); try { applyControl(sim, c); } catch (e) { throw toolError(`controls: ${e.message}`); } }   // (an FPGA board's encoder, RX and power too, #8051 phase 3c)
  const from = Math.max(sim.now, end - 10e9);
  await go(from);
  const before = boardStates(sim, boards, 0, from, {}, { more: true });
  await go(end);
  const shown = boardStates(sim, boards, from, end, {}, { more: true, vga: true });
  for (const [id, s] of Object.entries(shown)) if (s.serial) s.serial = [...(before[id]?.serial ?? []), ...s.serial];
  for (const s of Object.values(shown)) lampsDim(s);
  // (a circuit's oscilloscopes, #8799: their screens' measurements at the end, on their settings and try_it's `scopes`
  // over them, as the bench's Try it draws them; not their samples)
  // (the boards whose engine records oscilloscopes: a circuit's)
  for (const b of boards) {
    const s = shown[b.id], eng = engineOf(sim.nodes.get(b.id));
    if (!s || !eng?.scopeScreens) continue;
    delete s.scopes;
    const sc = eng.scopeScreens(views);
    if (sc && Object.keys(sc).length) s.scopes = sc;
  }
  return shown;
}

// a circuit's `glow` in the report (#10511): how bright its lamps are (0..1, two decimals), of the parts with one lit part of
// the time alone, which `leds` says on or off; none, no `glow` (the drawing's own, core/bench-emu.js boardStates, has them all)
function lampsDim(s) {
  if (!s.glow) return;
  const two = (v) => (Array.isArray(v) ? v.map(two) : Math.round(v * 100) / 100);
  const dim = Object.entries(s.glow).map(([id, v]) => [id, two(v)]).filter(([, v]) => [v].flat().some((x) => x > 0 && x < 1));
  if (dim.length) s.glow = Object.fromEntries(dim); else delete s.glow;
}

// try_it's `scopes` (#8799: { id: { setting: value } }, the bench's oscilloscopes' views for the run, as their keys while
// trying it) checked against the bench's oscilloscopes (`ids`)
function scopeViews(scopes, ids) {
  if (scopes == null) return {};
  if (typeof scopes !== 'object' || Array.isArray(scopes)) throw toolError('scopes: { id: { setting: value } } (an oscilloscope\'s or an FPGA\'s: tdiv, vdiv, vdiv2, on1, on2, pos1, pos2, source, level, edge, mode; an FPGA\'s ch1, ch2)');
  return Object.fromEntries(Object.entries(scopes).map(([id, v]) => {
    if (!ids.includes(id)) throw toolError(`scopes: no oscilloscope or FPGA '${id}' on the bench (${ids.join(', ') || 'none'})`);
    if (v == null || typeof v !== 'object' || Array.isArray(v)) throw toolError(`scopes: ${id}: { setting: value }`);
    for (const [k, x] of Object.entries(v)) {
      if (!SCOPE_PROPS.includes(k)) throw toolError(`scopes: ${id}.${k}: not a setting of the oscilloscope (${SCOPE_PROPS.join(', ')})`);
      const e = scopeSettingError(k, x);
      if (e) throw toolError(`scopes: ${id}.${e}`);
    }
    return [id, Object.fromEntries(Object.entries(v).map(([k, x]) => [k, scopeValue(k, x)]))];
  }));
}

// an FPGA board's LCD and VGA monitor as said (#8051): its LCD's rows as text (a character code that is not ASCII's: ?), its
// VGA frame as its summary, its colours and its checksum; the first frame drawn written to the exchange folder as a PNG
// with `image` (a new file, as an export: never one replaced)
async function saidShown(shown, image = null) {
  let written = !image;
  for (const [id, s] of Object.entries(shown)) {
    if (s.lcd) s.lcd = s.lcd.map(row => (typeof row === 'string' ? row : String.fromCharCode(...row.map(c => (c >= 0x20 && c < 0x7f ? c : 0x3f)))));
    if (!s.vga) continue;
    const v = vgaSummary(s.vga);
    if (v.signal && !written) {
      const { exchangePath } = await import('./mcp-transfer.js');
      const file = await exchangePath(image, 'vga_image');
      try { await fsp.writeFile(file, vgaPng(s.vga), { flag: 'wx' }); } catch (e) { throw toolError(e.code === 'EEXIST' ? `vga_image: '${file}' exists: a frame does not replace a file (give another path)` : e.message); }
      v.image = file; written = true;
    }
    s.vga = v;
  }
  if (!written) throw toolError(`vga_image: no FPGA board drew a VGA frame`);
  return shown;
}

// a microcontroller's LED of its program's by its pin (an Arduino's L, a Pro Mini's with no name, a Pro Micro's RX LED, #10121, a Pico's on GP25); an ESP32 DevKitC has none (#5882)
const LED_NAMES = { D13: 'LED L', D17: 'RX LED (D17)', GP25: 'LED (GP25)' };
const ledText = (b, s) => (s.lights ? `LEDs ${Object.entries(s.lights).filter(([, v]) => v > 0.5).map(([n]) => n).join(', ') || 'off'}; `   // (a board of several, by their names: an MSP430 LaunchPad's, #6648)
  : b?.led && s.led != null ? `${(!/^arduino-pro-mini/.test(b.board?.id) && LED_NAMES[b.led]) || `LED (${b.led})`} ${s.led > 0.5 ? 'on' : 'off'}; ` : '');
// (an Arduino Uno R4 WiFi's LED matrix, #10124: its LEDs' brightness in digits, 0 to 9, row after row)
const matrixLine = s => (s.matrix ? `matrix ${s.matrix.some(Boolean) ? matrixText(s.matrix) : 'off'}; ` : '');
// what the boards show, a line each (boards: emulationBoards')
const boardLines = (shown, boards = []) => Object.entries(shown).map(([id, s]) => (s.off ? `${id}'s board: power off.` : s.held ? ownPartsLine(id, s, boards.find(b => b.id === id)?.board?.name ?? 'Explorer 16/32') : s.brightness ? microbitLine(id, s) : s.inputs && s.lit ? `${id}'s circuit: lit ${s.lit.join(' ') || 'none'}${Object.entries(s.sensors || {}).map(([k, x]) => `; ${k} ${x.temp.toFixed(1)} °C`).join('')}${Object.entries(s.servos || {}).map(([k, x]) => `; ${k} at ${Math.round(x.angle)}°`).join('')}${Object.entries(s.buzzers || {}).map(([k, x]) => `; ${k} ${x.sounding ? `${x.hz} Hz` : 'silent'}`).join('')}${Object.entries(s.steppers || {}).map(([k, x]) => `; ${k} at ${x.angle}°`).join('')}${Object.entries(s.sds || {}).map(([k, x]) => `; ${k} ${x.stage}, ${x.written.length} block(s) written`).join('')}${Object.entries(s.sonars || {}).map(([k, x]) => `; ${k} ${x.cm} cm`).join('')}${Object.entries(s.pirs || {}).map(([k, x]) => `; ${k} OUT ${x.out ? 1 : 0}`).join('')}${Object.entries(s.dhts || {}).map(([k, x]) => `; ${k} ${x.temp} °C ${x.hum} %`).join('')}${scopeLine(s.scopes)}.` : s.leds
  ? `${id}'s board: LEDs ${s.leds.map((v, k) => [v, k]).filter(([v]) => v > 0.5).map(([, k]) => `LD${k}`).join(' ') || 'off'}${s.digits?.some(Boolean) ? `; display ${s.digits.map(d => (d ? digitText(d) : ' ')).reverse().join('')}` : ''}${fpgaMore(s)}.`
  : `${id}'s board: ${ledText(boards.find(b => b.id === id), s)}${matrixLine(s)}pins high ${Object.entries(s.pins).filter(([, v]) => v === 1).map(([p]) => p).join(' ') || 'none'}${pinsInText(s)}.`));
// an FPGA board's other peripherals (#8051): its LCD's rows, the bytes its serial port sent, its VGA monitor's frame
const fpgaMore = s => (s.lcd !== undefined ? `; LCD ${s.lcd ? s.lcd.map(r => `"${r.trimEnd()}"`).join(' / ') : 'off'}` : '')
  + (s.serial ? `; serial ${s.serial.length ? JSON.stringify(s.serial.map(b => String.fromCharCode(b.byte)).join('')) : 'nothing sent'}` : '')
  + (s.vga ? `; VGA ${s.vga.signal ? `${s.vga.summary}, ${s.vga.colours} colour${s.vga.colours === 1 ? '' : 's'}, frame ${s.vga.checksum}${s.vga.image ? ` (${s.vga.image})` : ''}` : 'no signal'}${s.vga.warnings?.length ? ` (${s.vga.warnings.join('; ')})` : ''}` : '');
// a processor board's header pins held from outside (#5885): `; D2 held at 0`
const pinsInText = s => (s.pinsIn ? `; ${Object.entries(s.pinsIn).map(([p, v]) => `${p} held at ${v}`).join(', ')}` : '');
// a circuit's oscilloscopes as its line says them (#8799): each channel's measurements on its screen, as try_it's circuit's
// (one with nothing measured, its lead free: none), a channel off said
const scopeLine = (scopes = {}) => Object.entries(scopes).map(([id, x]) => x.m.map((m, k) => { if (!m) return x.settings[`on${k + 1}`] ? '' : `; ${id} CH${k + 1} off`; const t = measureText(m); return `; ${id} CH${k + 1} f ${t.frequency}, T ${t.period}, D ${t.duty}, Vpp ${t.vpp}, Vavg ${t.mean}`; }).join('')).join('');
// an Explorer 16/32's (#5484): its LEDs lit, its buttons held, R6, the temperature, the LCD's rows; a PICDEM 2 Plus's
// (#5506), R16 and its buzzer; a PICDEM 4's (#10068), its four potentiometers, no temperature and no LCD
const TEMPS = ['TC1047A', 'TC74'];
const ownPartsLine = (id, s, name) => `${id}'s ${name}: LEDs ${Object.entries(s.leds).filter(([, v]) => v > 0.5).map(([d]) => d).join(' ') || 'off'}`
  + `; held ${Object.entries(s.held).filter(([, v]) => v).map(([b]) => b).join(' ') || 'none'}; ${Object.entries(s.analog).map(([k, v]) => (TEMPS.includes(k) ? `${v} °C` : `${k} at ${Math.round(v * 100)} %`)).join(', ')}`
  + (s.buzzer ? `; buzzer ${s.buzzer.sounding ? `${s.buzzer.hz} Hz` : 'silent'}` : '')
  + `${s.lcd ? `; LCD "${s.lcd[0].trimEnd()}" / "${s.lcd[1].trimEnd()}"` : ''}${pinsInText(s)}.`;
// a micro:bit's (#6646): its display's brightness, row after row, its pins high, its sensors and their gesture, its compass
// and its heading (#7097), its speaker (the audio's sound playing and those played, #7098), its radio
const microbitLine = (id, s) => `${id}'s micro:bit: display ${[0, 1, 2, 3, 4].map(r => s.brightness.slice(r * 5, r * 5 + 5).join('')).join(':')}`
  + `; pins high ${Object.entries(s.pins).filter(([p, v]) => v === 1 && !p.startsWith('LED')).map(([p]) => p).join(' ') || 'none'}`
  + `; accelerometer ${s.senses.ACCEL_X}, ${s.senses.ACCEL_Y}, ${s.senses.ACCEL_Z} mg (${s.gesture || 'no gesture'})${s.senses.SHAKE ? ', shaken' : ''}`
  + `; compass ${s.senses.MAG_X}, ${s.senses.MAG_Y}, ${s.senses.MAG_Z} nT (heading ${s.heading}°)`
  + `; light ${s.senses.LIGHT}; sound ${s.senses.SOUND}; ${s.senses.TEMP} °C${s.senses.LOGO ? '; logo touched' : ''}`
  + `; speaker ${s.speaker ? `${s.speaker} Hz` : 'silent'}${s.sound ? `, playing ${s.sound}` : ''}${s.played ? `, ${s.played} sound${s.played > 1 ? 's' : ''} played` : ''}; radio ${s.radio.on ? `on, channel ${s.radio.channel}, group ${s.radio.group}, ${s.radio.sent} sent, ${s.radio.received} received` : 'off'}${pinsInText(s)}.`;
// a digit's segments as the hexadecimal digit they draw, or ? (other patterns)
const HEX = ['1111110', '0110000', '1101101', '1111001', '0110011', '1011011', '1011111', '1110000', '1111111', '1111011', '1110111', '0011111', '1001110', '0111101', '1001111', '1000111'];
const digitText = d => { const i = HEX.indexOf(d.seg.map(x => (x > 0.5 ? 1 : 0)).join('')); return i < 0 ? '?' : i.toString(16).toUpperCase(); };
