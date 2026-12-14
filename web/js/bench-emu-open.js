// The System Emulator opened (#5212): a multi-device project's System emulated in a document of its own, `sysemu:<file>`
// (the Board Emulator's is its one 'emulator'), from Try it (web/js/try-it.js: a device's on its board, a single device's
// bench of one; an old System document's, its System as saved). One emulator runs every node, or the nodes chosen (#5581:
// the Try it Properties' ticked ones, a device alone), the System cut to them (core/bench-alone.js runningSystem), each
// link's open end said in the console; a second run of another choice restarts it with that one. Systems not in a release
// yet (#5202): said in the console, nothing opened.
import { api } from './api.js';
import { confirmDlg } from './ui.js';
import { S, activateDoc, findDoc, openDoc } from './app.js';
import { logError, uiLog } from './console.js';
import { designState } from './state-design.js';
import { filesState } from './state-files.js';
import { docsState } from './state-docs.js';
import { sysEmuPrintView } from './emulator-print.js';
import { tryEngine } from './bench-emu-side.js';
import { readBenchModel, isNodePart } from '/core/bench-doc.js';
import { withCableLinks } from '/core/circuit-cables.js';
import { partDef } from '/core/circuit-parts.js';
import { normalizeCircuit } from '/core/circuit.js';
import { flattenBench } from '/core/bench-flatten.js';
import { runningSystem } from '/core/bench-alone.js';
import { MODEL_NAMES, emulateModelsOf, modelSteps, nodeModelFile, nodeReportsPath } from '/core/bench-models.js';
import { systemsOn, SYSTEMS_OFF } from '/core/build-channel.js';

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

// (its tab: the System's name, the node alone's, its model when it runs on one: #5612)
const docTitle = (sys, nodes, models, as = 'Try it') => (nodes?.length === 1 ? `${as} (${sys.name}: ${nodes[0]}${models?.[nodes[0]] ? `, ${MODEL_NAMES[models[nodes[0]]]}` : ''})` : `${as} (${sys.name})`);

// the FPGA nodes' models that run (`models`: { id: model }), each read from its node's build ({ id: { path, lang, text } });
// one not made yet made first by its node's flow (#5612, as Generate and Emulate does), or null (one could not be)
async function modelNetlists(sys, models, name) {
  const out = {};
  for (const [id, m] of Object.entries(models || {})) {
    const n = sys.nodes.find(x => x.id === id);
    if (!n || m === 'rtl') continue;
    const reports = async () => { try { return JSON.parse(await api.readFile(S.project.name, nodeReportsPath(id))); } catch { return null; } };
    let file = nodeModelFile(await reports(), id, m);
    if (!file) {
      uiLog(`${name}: ${id}'s ${MODEL_NAMES[m].toLowerCase()} model is not made yet: its flow makes it first.`);
      const { runNodeImpl } = await import('./bench-implement-ui.js');
      if (!await runNodeImpl(id, modelSteps(m), `Generate ${MODEL_NAMES[m]} Simulation Model`)) { logError(`${name}: ${id}'s ${MODEL_NAMES[m].toLowerCase()} model could not be made`); return null; }
      file = nodeModelFile(await reports(), id, m);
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
 *  name; `reopen` false: the document `path` not opened again after its firmware is built first), or null, said in the console: { sys, nodes, mods, nets, said, system() (the System as it is now, cut to the
 *  nodes that run; `run()` what it reads), prepare(system), models() }. Opened by the System Emulator, and by the bench's
 *  Try it on its own drawing (#7785, web/js/circuit-try-bench.js). */
export async function prepareBenchRun(path, model = null, { nodes = null, models = null, as = 'Try it', reopen = true } = {}) {
  if (!systemsOn()) { logError(`cannot emulate ${path}: ${SYSTEMS_OFF}`); return null; }
  // (its microcontrollers' firmware built first when not built or out of date, #7787: the examples ship none; the bench's
  // Try it's drawing not opened again, `reopen` false: its editor is the one trying it)
  if (!await (await import('./firmware-first.js')).buildFirmwareFirst(path, nodes, { reopen })) return null;
  const pj = S.project.name;
  let sys = model?.();
  if (!sys) {
    let r;
    let text;
    try { text = await api.readFile(pj, path); r = readBenchModel(text, { path, project: pj, circuits: benchCircuits() }); } catch (e) { logError(`cannot emulate ${path}: ${e.message}`); return null; }
    if (r.error) { logError(`cannot emulate ${path}: ${r.error}`); return null; }
    sys = r.system;
    // (a bench-only project's, its bench not open: its cables its links, from the bench just read, #6654)
    sys = withCableLinks(sys, { [sys.nodes.find(n => n.circuit === path)?.id]: normalizeCircuit(flattenBench(normalizeCircuit(JSON.parse(text)), benchCircuits()).model) }, { isBoard: t => isNodePart(partDef(t)) });
  }
  const cut = runningSystem(sys, nodes, { circuits: circuitsOf(sys) });
  // (its messages' name: the bench's Try it's, its devices' (#7785; Emulate Bench's, Emulate Node's before #8051 phase 5)
  const said = `${as}: ${nodes?.join(', ') ?? 'bench'}`;
  if (cut.error) { logError(`${said}: ${cut.error}`); return null; }
  for (const w of cut.warnings) uiLog(`WARNING: ${said}: ${w}`, 'warn');
  // (its FPGA nodes' models: those asked for, else the Emulation Properties'; each read, made first if need be, #5612)
  const mods = Object.fromEntries(Object.entries(models ?? emulateModelsOf(S.project, sys)).filter(([id]) => cut.system.nodes.some(n => n.id === id)));
  const nets = await modelNetlists(sys, mods, said);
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

/** The System of `path` emulated (`model()`: the System to run; else as saved); `nodes`: the ids of the
 *  nodes that run (null: every node); `as`: its title's process ('Try it': a device's Try it, #7785), `title` its tab's
 *  title (else the System's and its nodes'); `again()`: its run again when the design changes (#8051 phase 4: Try it's,
 *  its settings kept; its `netlist` model's said instead, as the Board Emulator's), `quiet`: such a run, the document in
 *  front kept in front; `reopen`: its key in the view kept for a reload (web/js/view-state.js: Try it's `try:…`, #8135);
 *  `ran`: the design as it runs (designNow()), taken before the run reads it (its pins too), so that a change saved while it
 *  is prepared runs again (#8177). */
export async function openSystemEmulator(path, model = null, { nodes = null, models = null, as = 'Try it', title = null, again = null, netlist = null, quiet = false, reopen = null, ran = designNow() } = {}) {
  const id = `sysemu:${path}`;
  const pj = S.project.name;
  const R = await prepareBenchRun(path, model, { nodes, models, as });
  if (!R) return;
  const { sys, mods, nets } = R;
  const name = title ?? docTitle(sys, nodes, mods, as);
  const open = findDoc(id);
  if (open) {
    open.run = { model, sys, nodes, mods, nets };
    open.title = name;
    open.again = again;
    open.ran = ran;
    if (reopen) open.reopen = reopen;
    const label = open.tab?.querySelector('.tlabel');
    if (label) label.textContent = open.title;
    open.emulator?.restart();
    return quiet ? open : activateDoc(open);
  }
  if (quiet) return;   // (closed meanwhile)
  const { mountSystemEmulator } = await import('./bench-emu-view.js');
  if (S.project?.name !== pj) return;   // another project opened meanwhile (#1231)
  openDoc({
    id, title: name, icon: 'system', ...(reopen ? { reopen } : {}),
    create(el, d) {
      d.run = { model, sys, nodes, mods, nets };
      d.again = again;
      d.ran = ran;
      // (the System as it is now, cut to the nodes that run: the document's run, a second one's after a restart)
      const run = Object.assign(Object.create(R), { run: () => d.run });
      const v = mountSystemEmulator(el, { name: R.said, system: () => run.system(), prepare: (s, o) => run.prepare(s, o), onMessage: (text, level) => uiLog(text, level),   // (#6274; its messages' name the run's, #8051)
        models: () => run.models(),
        // (Run to Cursor's line, #6627: the cursor's of the file's editor, when it is open)
        cursor: file => { const c = findDoc(`file:${file}`)?.editor?.getCursor?.(); return c ? c.line + 1 : null; } });
      d.emulator = v;
      // (its print view: its boards as shown, its side panel, its time, #8135)
      d.printView = () => sysEmuPrintView(el.querySelector('.sys-emu'));
      // the design changed (a source saved, a drawing, its pins): Try it's run again, its checks first, quietly; a
      // netlist model's said instead (#8051 phase 4, as the Board Emulator's, #1401)
      let soon = null, said = false, closed = false;
      const changed = () => {
        clearTimeout(soon);
        soon = setTimeout(async () => {
          if (closed || !d.again) return;
          const { loadUcfText } = await import('./processes.js');
          await loadUcfText();
          if (closed || designNow() === d.ran) return;
          if (netlist) {
            if (!said) { said = true; uiLog(`WARNING: ${as}: the design changed — the ${netlist} model tried is the one before; try it again to update it.`, 'warn'); }
            return;
          }
          d.ran = designNow();
          uiLog(`${as}: the design changed: run again.`);
          const front = docsState.active;
          await d.again();
          // (only the run's own coming forward undone: a document the person put in front since stays there, #8175)
          if (front && docsState.active === d && docsState.docs.includes(front)) activateDoc(front, { background: true });
        }, 800);
      };
      addEventListener('silinx:design-changed', changed);
      return { destroy: () => { closed = true; clearTimeout(soon); removeEventListener('silinx:design-changed', changed); v.destroy(); } };
    },
  });
}
