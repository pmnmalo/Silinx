// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A bench's run prepared (#5212; the System Emulator's document, `sysemu:<file>`, that opened it gone with #8372 phase 6):
// the bench's Try it on its own drawing (web/js/circuit-try-bench.js; web/js/try-it.js: a device's on its board, the whole
// bench). The nodes chosen run (#5581: the Try it Properties' ticked ones, a device alone), the bench cut to them
// (core/bench-alone.js runningSystem), each link's open end said in the console.
import { api } from './api.js';
import { confirmDlg } from './ui.js';
import { S } from './app.js';
import { logError, uiLog } from './console.js';
import { designState } from './state-design.js';
import { filesState } from './state-files.js';
import { tryEngine } from './bench-emu-side.js';
import { readBenchModel, isNodePart } from '/core/bench-doc.js';
import { withCableLinks } from '/core/circuit-cables.js';
import { partDef } from '/core/circuit-parts.js';
import { normalizeCircuit } from '/core/circuit.js';
import { flattenBench } from '/core/bench-flatten.js';
import { runningSystem } from '/core/bench-alone.js';
import { MODEL_NAMES, emulateModelsOf, modelSteps, nodeModelFile } from '/core/bench-models.js';
import { buildStale } from '/core/bench-plan.js';

// the project's circuits as last read, { path: text }: a bench's sub-circuits, their devices its own (#7716, #7852)
const benchCircuits = () => Object.fromEntries(Object.entries(designState.viewTexts || {}).filter(([f]) => /\.circ\.json$/i.test(f) && !/^build\//.test(f)));

/** The circuit nodes' circuits, as the project has them (their boards: which run). */
export function circuitsOf(sys) {
  const out = {};
  for (const n of sys.nodes.filter(x => x.kind === 'circuit' && x.circuit)) {
    // (a bench's sub-circuits' devices and cables on it, #7716, #7852: as its System is read, benchCircuits)
    try { out[n.circuit] = normalizeCircuit(flattenBench(normalizeCircuit(JSON.parse(designState.viewTexts?.[n.circuit] ?? '')), benchCircuits()).model); } catch { /* (not read: kept) */ }
  }
  return out;
}

// the bench's FPGA node `id`'s build of its model `m`: its netlist's path (null: not made), whether it is out of date (its
// build's record against its sources as they are saved, #9827: the build plan's), its flow run
const nodeBuild = (id, m) => ({
  // (its reports asked as the Design Summary asks them: the browser edition's are this session's, no file)
  async file() { try { return nodeModelFile(await api.reports(S.project.name, id), id, m); } catch { return null; } },
  async stale() { const e = (await api.buildPlan(S.project.name)).nodes.find(x => x.id === id); return !e || buildStale(e) !== null; },
  make: async () => (await import('./bench-implement-ui.js')).runNodeImpl(id, modelSteps(m), `Generate ${MODEL_NAMES[m]} Simulation Model`),
});

// the FPGA nodes' models that run (`models`: { id: model }), each read from its node's build ({ id: { path, lang, text } });
// one not made yet made first by its node's flow (#5612, as Generate and Emulate does), one out of date made again (#9827), or
// null (one could not be); `own`: a lone FPGA's, its build the project's (#8118: web/js/try-own-model.js)
async function modelNetlists(sys, models, name, own = false) {
  const out = {};
  for (const [id, m] of Object.entries(models || {})) {
    const n = sys.nodes.find(x => x.id === id);
    if (!n || m === 'rtl') continue;
    const build = own ? (await import('./try-own-model.js')).ownBuild(m) : nodeBuild(id, m);
    let file = await build.file();
    const stale = !!file && await build.stale();
    if (!file || stale) {
      if (stale) uiLog(`${name}: ${id}'s ${MODEL_NAMES[m].toLowerCase()} model is out of date: its flow makes it again.`);
      else uiLog(`${name}: ${id}'s ${MODEL_NAMES[m].toLowerCase()} model is not made yet: its flow makes it first.`);
      if (!await build.make()) { logError(`${name}: ${id}'s ${MODEL_NAMES[m].toLowerCase()} model could not be made`); return null; }
      file = await build.file();
      if (!file) { logError(`${name}: ${id}'s flow made no ${MODEL_NAMES[m].toLowerCase()} model`); return null; }
    }
    const raw = await api.readFile(S.project.name, file), verilog = /\.v$/i.test(file);
    // (single-bit nets: several times faster, as an FPGA project's model, web/js/viewers.js)
    const { scalarizeNetlist } = await import('/core/netlist-hier.js');
    out[id] = { path: file, lang: verilog ? 'verilog' : 'vhdl', text: verilog ? raw : scalarizeNetlist(raw), role: 'design', netlist: m };
    // (a cell with no model, an empty black box: said, and asked, as the Board Emulator's "Run anyway?", #8135)
    const { modelErrors, runAnywayText } = await import('/core/model-errors.js');
    const errs = modelErrors(out[id], n.module);
    if (errs.length) {
      for (const d of errs.slice(0, 20)) logError(`${name}: ${id}'s ${MODEL_NAMES[m].toLowerCase()} model: ${d.file ? `${d.file}${d.line ? `:${d.line}` : ''}: ` : ''}${d.message}`);
      if (!await confirmDlg(name, runAnywayText(errs))) { uiLog(`${name}: not run (${id}'s ${MODEL_NAMES[m].toLowerCase()} model has errors).`); return null; }
    }
  }
  return out;
}

/** What a run of the System of `path` needs (`model()`: the System to run; else as saved; `nodes`: the ids of the nodes
 *  that run, null: every node; `models`: their FPGA nodes' models, else the Emulation Properties'; `as`: its process's
 *  name; `name`: its lines' whole name, a device's Try it's (`Try it: fpga`, #10766), else `as` and its nodes; `own`: a lone FPGA's bench, its models its project's build's, #8118; `reopen` false: the document `path` not opened again after its firmware is built first), or null, said in the console: { sys, nodes, mods, nets, said, system() (the System as it is now, cut to the
 *  nodes that run; `run()` what it reads), prepare(system), models() }: the bench's Try it's on its own drawing (#7785,
 *  web/js/circuit-try-bench.js). */
export async function prepareBenchRun(path, model = null, { nodes = null, models = null, as = 'Try it', name = null, reopen = true, own = false } = {}) {
  // (its microcontrollers' firmware built first when not built or out of date, #7787: the examples ship none; the bench's
  // Try it's drawing not opened again, `reopen` false: its editor is the one trying it)
  if (!await (await import('./firmware-first.js')).buildFirmwareFirst(path, nodes, { reopen })) return null;
  const pj = S.project.name;
  let sys = model?.();
  if (!sys) {
    let r;
    let text;
    try { text = await api.readFile(pj, path); r = readBenchModel(text, { path, project: pj, circuits: benchCircuits() }); } catch (e) { logError(`Try it: cannot run ${path}: ${e.message}`); return null; }
    if (r.error) { logError(`Try it: cannot run ${path}: ${r.error}`); return null; }
    sys = r.system;
    // (a bench-only project's, its bench not open: its cables its links, from the bench just read, #6654)
    sys = withCableLinks(sys, { [sys.nodes.find(n => n.circuit === path)?.id]: normalizeCircuit(flattenBench(normalizeCircuit(JSON.parse(text)), benchCircuits()).model) }, { isBoard: t => isNodePart(partDef(t)) });
  }
  const cut = runningSystem(sys, nodes, { circuits: circuitsOf(sys) });
  // (its messages' name: the bench's Try it's, its devices' (#7785; Emulate Bench's, Emulate Node's before #8051 phase 5)
  const said = name ?? `${as}: ${nodes?.join(', ') ?? 'bench'}`;
  if (cut.error) { logError(`${said}: ${cut.error}`); return null; }
  for (const w of cut.warnings) uiLog(`WARNING: ${said}: ${w}`, 'warn');
  // (its FPGA nodes' models: those asked for, else the Emulation Properties'; each read, made first if need be, #5612)
  const mods = Object.fromEntries(Object.entries(models ?? emulateModelsOf(S.project, sys)).filter(([id]) => cut.system.nodes.some(n => n.id === id)));
  const nets = await modelNetlists(sys, mods, said, own);
  if (!nets) return null;
  const { prepareHere } = await import('./bench-open.js');
  const run = { model, sys, nodes, mods, nets };
  return { ...run, said, run: () => run,
    system() { const { model: m, sys: s, nodes: ns } = this.run(); const all = m?.() || s; return runningSystem(all, ns, { circuits: circuitsOf(all) }).system || all; },
    // (`engines`: each FPGA's engine its side panel chose, #8051 phase 3b)
    // (an FPGA, a node with a module, no one chose an engine for: the user's last choice, else the default one, tryEngine, #8135)
    // (`scales`: each FPGA's timing generics' divider its side panel chose, #8135; none chosen, core/bench-engines.js's)
    prepare(system, { engines = {}, scales = {} } = {}) {
      const d = tryEngine().engine;
      return prepareHere(system, { emulate: true, models: this.run().nets, engines: Object.fromEntries(system.nodes.filter(n => n.module).map(n => [n.id, engines[n.id] ?? d])), scales });
    },
    models() { return Object.fromEntries(Object.entries(this.run().mods).map(([id, m]) => [id, MODEL_NAMES[m]])); } };
}

// the design as a run reads it (#1401, as the Board Emulator's): its sources (HDL, drawings' code, firmware), its circuits
// and its constraints
export const designNow = () => JSON.stringify([designState.sources.map(s => [s.path, s.text]), Object.entries(designState.viewTexts || {}), filesState.ucfText || '']);
