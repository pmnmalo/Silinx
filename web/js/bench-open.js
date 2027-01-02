// A multi-device project's System (its bench, bench.circ.json, #6633; docs/SPECIFICATION.md) checked and run: Check Bench
// (core/bench-check.js) with the project's modules (the FPGA nodes' modules elaborated: their ports' directions and
// widths) and files (the firmware), its problems in the console's Errors and Warnings, as the MCP server's check_drawing on the bench
// says them; its simulation (mountSimulation) and its run made ready (prepareHere). The System editor is gone (#6678).
import { api } from './api.js';
import { S, findDoc, openFile, withPrimitives } from './app.js';
import { logError, uiLog } from './console.js';
import { editorProblems } from './editor-problems.js';
import { saveAll } from './processes.js';
import { designState } from './state-design.js';
import { filesState } from './state-files.js';
import { compile, elaborate } from '/core/compile.js';
import { primitiveSources } from '/core/unisim.js';
import { hierarchySources } from '/core/top-hierarchy.js';
import { deviceSources, topAway, topElsewhere, topElsewhereText } from '/core/device-sources.js';
import { benchDevices } from './top-sources.js';
import { ucfPort } from '/core/board-constraints.js';
import { normalizeCircuit } from '/core/circuit.js';
import { readBenchModel } from '/core/bench-doc.js';
import { relInNode } from '/core/bench-layout.js';
import { checkSystem } from '/core/bench-check.js';
import { systemInputs } from '/core/bench-run.js';
import { writtenClocks, writtenHz } from '/core/bench-own-clock.js';
import { fidelityLines } from '/core/bench-fidelity.js';
import { simulateSettingsOf, withSimulateSettings, runningSystem, runName } from '/core/bench-alone.js';
import { readStimulus, setsControls } from '/core/bench-stimulus.js';
import { withRealDevices, controlsWithReal } from '/core/bench-real.js';
import { circuitsOf } from './bench-emu-open.js';
import { regmapFor, hierModules } from '/core/regmap.js';
import { mountSystemSim } from './bench-sim-view.js';
import { openSystemWaves } from './bench-waves-view.js';
import { nodePinsHere, constraintsHere } from './bench-constraints-ui.js';
import { benchLinks } from '/core/circuit-cables.js';

// the project's modules ({ name: ports, null when not elaborated }): every module, the FPGA nodes' elaborated;
// and their own ports ({ id: ports }), each from its device's sources (#10308): { modules, nodePorts, written (the clock, Hz, each is written for, #11163), elsewhere
// (the file of one's top that is not its own, #11645) }
function projectModules(sys) {
  const out = {}, nodePorts = {}, written = {}, elsewhere = {}, lib = designState.lib;
  if (!lib) return { modules: null };
  const hdl = hdlHere();
  for (const m of lib.modules.values()) out[m.name] = null;
  for (const n of sys.nodes.filter(x => x.kind === 'fpga' && x.module)) {
    const top = String(n.module), own = deviceSources(hdl, n.id);
    try { const its = own === hdl ? lib : compile(own), away = topAway(sys.nodes.map(x => x.id), n, its), d = elaborate(its, top); if (away) elsewhere[n.id] = away; if (d?.top) written[n.id] = writtenHz(d.top.params), out[top] = nodePorts[n.id] = d.top.ports.map(ucfPort).map(p => ({ name: p.name, dir: p.dir, width: p.width })); } catch { /* its errors: Check Syntax's */ }
  }
  return { modules: out, nodePorts, written, elsewhere };
}
// the project's HDL, its drawings' made in memory
const hdlHere = () => [...(designState.sources || []), ...(designState.viewSources || [])].filter(x => x.lang === 'vhdl' || x.lang === 'verilog');
// the System made ready to run (core/bench-run.js systemInputs): its FPGA nodes' modules compiled by Yosys (the Board
// Emulator's: the page's workers, the browser edition's own), its firmware read (a .hex's text, an .elf's bytes, #5198:
// as the MCP's simulate of a System); then run in its Web Worker (bench-remote.js), where the compiled engine may make its code
export async function prepareHere(sys, { emulate = false, stimulus = null, models = null, breakpoints = [], triggers = [], engines = {}, scales = {}, ports: serial = null, signal = null } = {}) {
  sys = nodePinsHere(sys).system;   // (each FPGA node's pins its constraints file's, #5581)
  const lib = designState.lib;
  if (!lib) return { error: 'the project does not compile: Check Syntax says why' };
  // (each FPGA's module elaborated with the device's primitives, as the Board Emulator's, #8167: Check Syntax's library
  // has none, its DCMs, block RAMs and buffers left out of the netlist; their libraries loaded first, #7107)
  await (await import('/core/unisim-lazy.js')).loadPrimitives();
  // (each from its device's own sources, #10308: by its id, two devices' modules of one name told apart)
  const hdl = hdlHere(), designs = {}, ports = {}, libs = {};
  for (const { id, module } of sys.nodes.filter(n => n.kind === 'fpga' && n.module)) {
    const m = String(module);
    try { libs[id] = compile(withPrimitives(hierarchySources(deviceSources(hdl, id), m).sources)); designs[id] = elaborate(libs[id], m); ports[id] = designs[id].top.ports.map(ucfPort).map(p => ({ name: p.name, dir: p.dir, width: p.width })); } catch { /* said below */ }
  }
  // (one whose top is not its own, #11645: refused, not run with another device's)
  const ids = (await import('./wizards.js')).deviceIds();
  for (const n of sys.nodes.filter(x => libs[x.id])) { const f = topElsewhere(ids, n, libs[n.id]); if (f) return { error: topElsewhereText(n, f) }; }
  // (each FPGA's engine and timing, #8051: core/bench-engines.js; `engines`, `scales`: Try it's, by node)
  const { nodeTiming } = await import('/core/bench-engines.js');
  const generics = {}, timing = {};   // (timing: each FPGA's timing generics and their scale, its side panel's, #8051 phase 3b)
  for (const n of sys.nodes.filter(x => x.module && designs[x.id])) {   // (its FPGAs: a node with a module)
    const t = nodeTiming(designs[n.id].top.params, { engine: engines[n.id] ?? 'compiled', scale: scales[n.id] ?? null });
    if (t.gens.length) timing[n.id] = { gens: t.gens.map(g => ({ name: g.name, value: g.value })), scale: t.scale, used: { ...t.generics } };
    if (t.scale > 1) { generics[n.id] = t.generics; uiLog(`${n.id}: its timing generics divided by ${t.scale.toLocaleString()} (${t.gens.map(g => g.name).join(', ')}), so that its counters advance at Try it's speed; the design is not changed.`); }
  }
  const { netlistOf } = await import('/core/compiled-sim.js');
  const { designLevels } = await import('/core/emulate-headers.js');
  const { emulatorYosys } = await import('./emulator-yosys.js');
  const run = await emulatorYosys(api.standalone);
  const inputs = await systemInputs(sys, {
    nodePorts: ports, written: writtenClocks(designs),
    // (an FPGA node's model, #5612: its netlist compiled with the device's primitives, in place of its module's RTL, at
    // its module's levels, a model having no generics, #10608)
    netlist: async (m, id, gen) => { if (models?.[id]) return { ...await netlistOf(modelDesign(models[id], m), { run }), levels: designLevels(designs[id]?.top?.params) }; if (!designs[id]) throw new Error(`no module '${m}' that elaborates (Check Syntax says why)`); return netlistOf(gen ? elaborate(libs[id], m, { generics: gen }) : designs[id], { run }); },
    // (an event-driven FPGA's sources, #8051: its model's netlist, else its top's hierarchy, with the primitives)
    engines, generics, fallback: emulate, yosys: run,
    rtl: (m, id) => ({ top: m, sources: models?.[id] ? [...primitiveSources([models[id]]), models[id]] : withPrimitives(hierarchySources(deviceSources(hdl, id), m).sources).map(x => ({ path: x.path, lang: x.lang, text: x.text })) }),
    firmware: async p => (/\.elf$/i.test(p) ? api.readFileBytes(S.project.name, p) : api.readFile(S.project.name, p)),   // (an .elf's bytes, #5198)
    circuit: p => designState.viewTexts?.[p] ?? api.readFile(S.project.name, p),   // (a circuit node's, #5215)
    nodeFiles: id => (filesState.fileTree || []).filter(f => relInNode(f, id) != null),   // (a CircuitPython node's drive's, #5697)
    projectFiles: () => filesState.fileTree || [],   // (the drawings a MicroPython node lists, #7388)
    regmap: (m, id) => regmapFor(designState.viewTexts, designs[id] ? hierModules(designs[id].top) : [m]),   // (a module made from a register map, or one instancing it: its accesses, #5288)
    breakpoints,   // (a Simulate run's: its processors' programs', #6565)
    debug: emulate,   // (Emulate's Pause: a Pico's MicroPython hooked, #6649)
    // (its bench's chips of the project's modules, #7194: the project's HDL, its drawings' HDL made in memory, its drawings)
    chips: () => ({ hdl: [...new Map([...(designState.sources || []), ...(designState.viewSources || [])].map(x => [x.path, { path: x.path, text: x.text, lang: x.lang }])).values()], drawings: { ...(designState.viewTexts || {}) }, ids: benchDevices() }),
  });
  if (inputs.error) return inputs;
  for (const n of inputs.notes) uiLog(`WARNING: ${n}`, 'warn');
  sys = inputs.system;   // (its benches' cables among its links, #6328)
  // (the System Emulator's: its boards too, and the inputs it draws them from, #5212)
  const r = await (await import('./bench-remote.js')).startSystemRun(sys, inputs, { emulate, stimulus, triggers, signal,
    joinReal: inputs.plan.real?.length ? async on => (await import('./bench-real-ports.js')).joinPorts(inputs.plan.real, serial ?? new Map(), { sys, project: S.project, qemuSocket: api.qemuSocket, ...on }) : null });   // (its stimulus file's, #5581)
  if (!r.error) sayFidelity(r.fidelity);
  // (each FPGA's design and its Watch and scope as the project keeps them, its side panel's, #8051 phase 3d)
  const looks = Object.fromEntries(sys.nodes.filter(n => n.module && designs[n.id]).map(n => [n.id, { design: designs[n.id],
    view: { module: String(n.module), project: () => S.project, setProject: pj => { S.project = pj; import('./design.js').then(m => m.saveProjectJson()); } } }]));
  return r.error ? r : Object.assign(r, { inputs, system: sys, timing, looks });   // (the System run: its nodes' pins read, #5581)
}

// what the run's devices do not simulate (#5499), in the console: each line once a project, not at every run
const fidelitySaid = new Set();
function sayFidelity(byNode) {
  for (const l of fidelityLines(byNode)) {
    const key = `${S.project.name} ${l.text}`;
    if (fidelitySaid.has(key)) continue;
    fidelitySaid.add(key);
    uiLog(l.text);
  }
}

/** A System's simulation view (Simulate Bench and Simulate Device's document, #5581:
 *  web/js/bench-sim-open.js): the System cut to the nodes that run (`o.nodes()`, else the Simulation Properties'), its
 *  links' open ends said; its run's time; its stimulus file applied; its real boards' serial ports `o.ports`, #9248; its
 *  devices in a QEMU, { id: flash image }, `o.qemu`, #9773. */
export function mountSimulation(host, o) {
  const settings = () => simulateSettingsOf(S.project, o.system());
  const ids = () => o.nodes?.() ?? settings().nodes;
  const real = [...o.ports?.keys() ?? []], qemu = o.qemu ?? {}, outside = [...real, ...Object.keys(qemu)];
  const cut = all => { const c = runningSystem(all, ids(), { circuits: circuitsOf(all) }); return c.system ? { ...c, system: withRealDevices(c.system, real, qemu) } : c; };
  const name = () => runName('Simulate', ids());
  // (Run to Cursor's line, #6609: the cursor's of the file's editor, when it is open)
  const cursor = file => { const c = findDoc(`file:${file}`)?.editor?.getCursor?.(); return c ? c.line + 1 : null; };
  // (the line a processor stopped at marked in its editor while it is stopped, #9165: as SSim's test benches', #6650)
  let marked = null;
  const onStop = s => {
    if (marked) findDoc(`file:${marked}`)?.editor?.markStop?.(null);
    marked = s?.file ?? null;
    if (marked) findDoc(`file:${marked}`)?.editor?.markStop?.(s.line);
  };
  return mountSystemSim(host, { ...o, system: () => cut(o.system()).system ?? o.system(), ms: () => settings().ms, name, cursor, onStop,
    async prepare(s, signal) {
      const c = cut(o.system());
      if (c.error) return c;
      for (const w of c.warnings) uiLog(`WARNING: ${name()}: ${w}`, 'warn');
      const st = await stimulusHere(settings().stimulus);
      if (st.error) return st;
      if (outside.length && setsControls(st.stimulus)) return { error: controlsWithReal(settings().stimulus, outside, outside.length > real.length) };
      return prepareHere(s, { stimulus: st.stimulus, breakpoints: settings().breakpoints, triggers: settings().triggers, ports: o.ports, signal });
    },
    // (its triggers, #5497: kept in the Simulation Properties, the MCP's set_process_properties's)
    async setTriggers(signals, apply) {
      const list = await (await import('./bench-triggers-ui.js')).triggersDialog(settings().triggers, signals);
      if (!list) return;
      const pj = withSimulateSettings(S.project, o.system(), { triggers: list });
      if (pj.error) { uiLog(`ERROR: Simulation Properties: ${pj.error}`, 'error'); return; }
      S.project = pj;
      await apply(list);
      await (await import('./design.js')).saveProjectJson();
    },
    onMessage: (text, level) => uiLog(text, level), openWaves: openSystemWaves });   // (in the interface's language, #6274)
}

// the stimulus file `path` read (#5581): { stimulus } (null: none), or { error }
async function stimulusHere(path) {
  if (!path) return { stimulus: null };
  let text;
  try { text = await api.readFile(S.project.name, path); } catch (e) { return { error: `${path}: ${e.message}` }; }
  const r = readStimulus(text);
  return r.error ? { error: `${path}: ${r.error}` } : r;
}

// a model's netlist ({ path, lang, text }, #5612) elaborated, its top the node's module
function modelDesign(net, mod) {
  const d = elaborate(compile([...primitiveSources([net]), net]), mod);
  if (!d.top) throw new Error(`its model ${net.path} does not elaborate: ${(d.diags || []).find(x => x.severity === 'error')?.message || 'it has errors'}`);
  return d;
}

/** A System's problems, as Check Bench says them (the MCP server's check_drawing's on the bench). */
const checkProjectSystem = sys => checkSystem(sys, { ...projectModules(sys), files: filesState.fileTree || [], circuits: projectCircuits(sys), constraints: constraintsHere(sys) });
// the circuit nodes' circuits, as the project has them (#5215: their boards and pins checked; one not read left out)
function projectCircuits(sys) {
  const out = {};
  for (const n of sys.nodes.filter(x => x.kind === 'circuit' && x.circuit)) {
    try { out[n.circuit] = normalizeCircuit(JSON.parse(designState.viewTexts?.[n.circuit] ?? '')); } catch { /* (not read: not checked) */ }
  }
  return out;
}

/** Check Bench (#6633): the project's System (a bench-only project's, its bench's, its cables its links) checked, its
 *  problems in the console's Errors and Warnings (#9260: listed until it runs again, beside the bench editor's own). The
 *  open documents saved first, #9259: what the editors show is checked, not the older files on disk. */
export async function checkBench(path) {
  const pj = S.project.name;
  if (!await saveAll() || S.project?.name !== pj) return;
  let r, parts = [];
  try {
    const text = await api.readFile(pj, path);
    r = readBenchModel(text, { path, project: pj });
    if (r.system) {
      const m = JSON.parse(text);
      parts = m.parts ?? [];
      r = { system: { ...r.system, links: [...benchLinks(r.system, m), ...r.system.links] } };
    }
  } catch (e) { logError(`cannot check ${path}: ${e.message}`); return; }
  if (r.error) { logError(`cannot check ${path}: ${r.error}`); return; }
  if (S.project?.name !== pj) return;
  // (a device that joins nothing: said of its part by the bench's editor too, listed once)
  const partOf = id => parts.find(p => String(p.label || p.id).toLowerCase() === String(id).toLowerCase())?.id;
  const diags = checkProjectSystem(r.system).map(d => (/ joins nothing: /.test(d.message) && partOf(d.ref?.id) ? { ...d, says: `alone:${partOf(d.ref.id)}` } : d));
  benchProblems(path).set(diags);
  benchProblems(path).log(diags);
}
// (Check Bench's problems, one list a file: a problem goes to the bench, #6633)
const benches = new Map();
const benchProblems = path => benches.get(path) ?? benches.set(path, editorProblems({ file: path, tool: 'Bench', what: 'Check Bench', yields: true, inLanguage: true,
  goto: () => openFile(path) })).get(path);
