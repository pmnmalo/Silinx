// The viewers of the design (#405: out of app.js): the RTL and technology schematics, the simulation in SSim (the
// behavioural model or a netlist model, with its test bench and data files). (The Board Emulator retired, #8051.)
import { api } from './api.js';
import { h, dialog, confirmDlg, promptDlg, toast } from './ui.js';
import { compile, elaborate } from '/core/compile.js';
import { designSize } from '/core/hdl-check.js';
import { primitiveSources, loadPrimitives } from '/core/unisim-lazy.js';
import { naturalCompare } from '/core/hier-order.js';
import { hierarchySources } from '/core/top-hierarchy.js';
import { Simulator } from '/core/simulator.js';
import { modulesFromLibrary } from '/core/schdoc.js';
import * as wiz from './wizards.js';
import { countEvent } from './analytics.js';
import { S, app, closeDoc, findDoc, moduleInfo, openDoc, openFile, withPrimitives } from './app.js';
import { asSsim, benchItems, treeItems } from './tasks-sim-tree.js';
import { benchLabel, benchUuts } from './tasks-sim-rows.js';
import { projectDef } from './task-hierarchy.js';
import { newBench } from './tasks-sim.js';
import { appLog, commandError, log, logError, setDiagnostics, showConsolePage, simDiagnostics, startRun, uiLog } from './console.js';
import { reloadProject } from './project.js';
import { generateSimModel, readBuildFile, runImpl } from './implement.js';
import { EXTRA_STEPS, SIM_MODEL_NAMES, checkSyntax, diagsFor, openMode, saveAll, setStatus, withUvmSources } from './processes.js';
import { inView, moduleBadges, openModuleSource, saveProjectJson } from './design.js';
import { openWcfgFiles, wcfgFiles } from './sim-wcfg.js';
import { isName } from '/core/ident.js';
import { isHdlBadge } from './design-only.js';
import { filesState } from './state-files.js';
import { designState } from './state-design.js';
import { procState } from './state-proc.js';
import { schMessage } from './sch-messages.js';
import { VERSION } from '/core/version.js';

// ---- schematic
// Netlist written by netgen for `step` (postsynth / posttrans / postmap / postpar) with the
// Silinx primitive models, ready to compile. When it is not generated yet, the user is offered to
// generate it (the process of the Processes pane, with the steps before it) and the caller goes on
// with it (#490); null when it is not generated (cancelled, failed, or it cannot run here).
// `action`: what the caller does with it ('Simulate', 'Show'), `title` its dialog's title.
async function netlistSources(step, { hier = false, action = 'Simulate', title = `${action} ${SIM_MODEL_NAMES[step]} Model` } = {}) {
  await loadPrimitives();   // (the primitives' libraries, loaded on first use, #7107)
  const name = SIM_MODEL_NAMES[step];
  const modelOf = async () => {
    const rep = await api.reports(S.project.name).catch(() => null);
    return rep?.simModels?.[step] && rep.top === S.project.top ? rep.simModels[step] : null;
  };
  let m = await modelOf();
  if (!m) {
    if (!await offerSimModel(step, action, title)) return null;
    m = await modelOf();
    if (!m) return null;
  }
  const stage = { postsynth: 'synth', posttrans: 'translate', postmap: 'map', postpar: 'par' }[step];
  if (procState.status[stage] === 'stale' || procState.status[step] === 'stale') uiLog(`WARNING: the ${name.toLowerCase()} model is older than the sources (run "${EXTRA_STEPS[step]}" again to update it).`, 'warn');
  let raw = await api.readFile(S.project.name, m.path);
  // the post-place & route model simulated with its timing (#122; ISE's, with netgen's SDF: #558): the delays and
  // setup checks of its SDF built in (core/sdf.js); the emulator runs it without
  if (m.sdf && action === 'Simulate') {
    try {
      const { parseSdf, annotateSdf } = await import('/core/sdf.js');
      const a = annotateSdf(raw, 'vhdl', parseSdf(await api.readFile(S.project.name, m.sdf)));
      raw = a.text;
      uiLog(`Timing: ${m.sdf} (${a.annotated} instances with their delays).`);
    } catch (e) { uiLog(`WARNING: the model is simulated without its timing (${m.sdf}: ${e.message}).`, 'warn'); }
  }
  const { scalarizeNetlist, regroupNetlist } = await import('/core/netlist-hier.js');
  // single-bit nets simulate several times faster than netgen's vector signals (same behaviour);
  // the technology schematic regroups the flat netlist by the design's own instances; a Verilog model (the iCE40's, ECP5's,
  // Gowin's: Yosys's netlists, #2299) as it is
  const verilog = /\.v$/i.test(m.path);
  let text = verilog ? raw : scalarizeNetlist(raw);
  if (hier && !verilog) {
    try {
      const design = elaborate(compile(designState.sources.filter(x => inView(x.role, false) && (x.lang === 'vhdl' || x.lang === 'verilog'))), S.project.top);
      text = regroupNetlist(raw, (design.top?.children || []).map(c => c.name)).text;
    } catch (e) { uiLog(`WARNING: technology schematic shown flat (${e.message})`, 'warn'); }
  }
  const net = { path: m.path, lang: verilog ? 'verilog' : 'vhdl', text, role: 'design', netlist: step };
  return [...primitiveSources([net]), net];
}
// The dialog of a model not generated yet (#490): "Generate and <action>" runs its process (the Silinx toolchain's, or
// AMD Vivado's or Intel Quartus Prime's, which says itself when its tool is not available; the ISE mode with no ISE, which
// said why here, is gone with XST, #6940). true when the process ran and ended without errors.
const SIM_MODEL_THEN = { Simulate: 'the simulation starts', Show: 'the technology schematic opens' };
async function offerSimModel(step, action, title) {
  const proc = EXTRA_STEPS[step];
  const p = (text, first) => h('div', { style: first ? {} : { marginTop: '8px' } }, text);
  const text = h('div', { class: 'msg-text' }, p(`There is no ${SIM_MODEL_NAMES[step].toLowerCase()} simulation model of '${S.project.top}' yet.`, true),
    p(`Generate it now with "${proc}"? When it ends without errors, ${SIM_MODEL_THEN[action]}.`));
  const go = await dialog({
    title, width: 440, className: 'sim-model-dlg',
    body: h('div', { class: 'msg msg-question' }, h('div', { class: 'msg-icon' }, '?'), text),
    buttons: [{ label: `Generate and ${action}`, value: true, primary: true }, { label: 'Cancel', value: null }],
  });
  if (!go) return false;
  return !!await generateSimModel(S.project.top, step);
}
const isPrimitive = inst => /^<silinx>\//.test(inst?.mod?.file || inst?.file || '');

// View Technology Schematic: the post-synthesis netlist (LUTs, flip-flops, carry chain…)
export async function openTechSchematic(mod) {
  if (openMode()) return openSilinxTechSchematic(mod);
  const srcs = await netlistSources('postsynth', { hier: true, action: 'Show', title: 'View Technology Schematic' });
  if (srcs) return openSchematic(mod, { netlist: srcs });
}

// …in the Silinx toolchain: the netlist of its synthesis (Yosys's JSON, build/open/<top>.json; Synthesize
// runs first when there is none or the sources changed since), drawn by core/fpga/techview.js
async function openSilinxTechSchematic(mod) {
  await loadPrimitives();   // (the primitives' libraries, loaded on first use, #7107)
  let top = S.project.top;
  const netlistOf = async () => {
    const rep = await api.reports(S.project.name).catch(() => null);
    return rep && rep.top === top && rep.files?.netlist ? rep.files.netlist : null;
  };
  let file = ['ok', 'warn'].includes(procState.status.synth) && mod === top ? await netlistOf() : null;
  if (!file) {
    if (!await runImpl(mod, ['synth'])) return;
    top = S.project.top;
    file = await netlistOf();
  }
  let json;
  try { json = await readBuildFile(file || `build/open/${top}.json`); } catch (e) { uiLog(`ERROR: Technology Schematic: no netlist of '${top}' (${e.message}): run Synthesize.`, 'err'); return; }
  setStatus('tech', 'running');
  let groups;
  try {
    const design = elaborate(compile(designState.sources.filter(x => inView(x.role, false) && (x.lang === 'vhdl' || x.lang === 'verilog'))), top);
    groups = (design.top?.children || []).map(c => c.name);
  } catch { /* the instances from the netlist's names */ }
  const { technologyNetlist } = await import('/core/fpga/techview.js');
  let r;
  try { r = technologyNetlist(json, { groups }); } catch (e) { setStatus('tech', 'err'); uiLog(`ERROR: Technology Schematic: ${e.message}`, 'err'); return; }
  const blocks = Object.entries(r.groups);
  log(`Technology Schematic of '${top}': the netlist of the Silinx toolchain's synthesis (${file || `build/open/${top}.json`}), ${r.cells} cells${blocks.length ? ` in ${blocks.length} block(s): ${blocks.map(([g, n]) => `${g} (${n})`).join(', ')}` : ''}.`, 'info');
  const net = { path: (file || `build/open/${top}.json`).replace(/\.json$/, '_tech.vhd'), lang: 'vhdl', text: r.text, role: 'design', netlist: 'open' };
  return openSchematic(r.name, { netlist: [...primitiveSources([net]), net] });
}

// (task: the Tasks interface's task it opens in, the one it is asked from (Design's menus: Design; Implement's
// Synthesize: Implement, #1063, #1483); null: its id's, Implement. The Technology Schematic's, Implement's always)
const taskNow = () => { const d = document.documentElement.dataset; return d.layout === 'tasks' && d.task || undefined; };
// (tryIt: its Try it started once it is drawn, the code editor's Try it, #9243: a refusal says why in the console)
export async function openSchematic(mod, { netlist = null, task = netlist ? null : taskNow(), tryIt = false } = {}) {
  await loadPrimitives();   // (the primitives' libraries, loaded on first use, #7107)
  if (!await saveAll()) return;
  const sim = designState.view === 'sim';
  const srcs = netlist || designState.sources.filter(s => (s.lang === 'vhdl' || s.lang === 'verilog') && inView(s.role, sim));
  const all = withPrimitives(srcs);
  const lib = compile(all);
  const design = elaborate(lib, mod);
  const diags = diagsFor(lib, design);
  setDiagnostics(diags);
  if (!design.top) { uiLog(`ERROR: cannot elaborate '${mod}'`, 'err'); showConsolePage('errors'); return; }
  if (diags.some(d => d.severity === 'error')) uiLog(`Schematic of '${mod}' generated with errors (see Errors tab).`, 'err', { diag: false });   // (its errors listed: #4728)
  setStatus(netlist ? 'tech' : sim ? 'rtl-sim' : 'rtl', diags.some(d => d.severity === 'error') ? 'warn' : 'ok');
  const kindName = netlist ? 'Technology' : 'RTL';
  const { mountSchEditor } = await import('./sch-editor.js');
  const { schematicFromHdl, modulesFromLibrary } = await import('/core/schdoc.js');
  const { instanceGenerics } = await import('/core/schlive.js');
  const sources = Object.fromEntries(srcs.map(x => [x.path, x.text]));
  // the names as written in the sources (VHDL is lower-cased by the elaborator, #131), the primitives' too (LUT4, FDRE)
  const modules = modulesFromLibrary(lib, { sources: Object.fromEntries(all.map(x => [x.path, x.text])), asWritten: true });
  const elk = window.ELK ? new window.ELK() : null;
  const id = `${netlist ? 'tech' : 'rtl'}:${mod}`;
  const existing = findDoc(id);
  if (existing) await closeDoc(existing);
  openDoc({
    id, title: `${mod} (${kindName})`, icon: 'schematic', task: task || undefined,
    create(el, docRef) {
      const host = h('div', { class: 'doc-body' });
      el.append(host);
      let ed = null, cur = null;
      // an instance or a module by its name in the schematic (as written: VHDL names match in any case)
      const sameName = (a, b, vhdl) => a === b || (vhdl && String(a).toLowerCase() === String(b).toLowerCase());
      // ISE-style hierarchy navigation, in the schematic's toolbar (#2667): up to the parent, push into the selected
      // instance
      const navBtn = (nav, title, text, onclick) => h('button', { type: 'button', class: 'se-btn wide rtl-nav', 'data-nav': nav, title, onclick }, text);
      const upBtn = navBtn('up', 'Up to the parent module (Backspace)', '⬆ Up', () => cur?.parent && show(cur.parent));
      const intoBtn = navBtn('into', 'Push into the selected instance (Enter, or double-click it)', '⬇ Push into', () => ed?.openSelected());
      const canEnter = s => !!(s && cur?.children.some(c => (sameName(c.name, s.name, cur.mod?.lang === 'vhdl') || sameName(c.module, s.params.module, c.mod?.lang === 'vhdl')) && !c.blackbox && !isPrimitive(c)));
      // the buttons follow the instance drawn: they change with the drawing, once that is laid out, not before (a
      // click meanwhile went to the drawing left, its properties then replaced, #346)
      const drawBar = inst => { upBtn.disabled = !inst.parent; intoBtn.disabled = true; };
      let want = null;   // the instance asked for last (its drawing being laid out)
      const show = async inst => {
        want = inst;
        const info = moduleInfo(inst.module);
        try {
          const doc = await schematicFromHdl(inst, { sources, modules, layout: elk ? g => elk.layout(g) : undefined, lang: info?.lang || 'vhdl' });
          if (want !== inst || docRef.closed) return;
          cur = inst;
          if (!ed) {
            ed = mountSchEditor(host, {
              doc, modules, readOnly: true, onMessage: (...a) => schMessage(`${cur?.module ?? inst.module} (Schematic)`)(...a),   // (Try it's notes, #8599)
              // Try it (#1064): the instance drawn simulated with the design's sources (the RTL's, the netlist's
              // device primitives) and its generics' values
              simulate: true, simSources: () => all, simGenerics: () => instanceGenerics(cur),
              onSelect: s => { intoBtn.disabled = !canEnter(s); },
              onUp: () => cur?.parent && show(cur.parent),
              onOpenModule: (name, { instance } = {}) => {
                const child = cur.children.find(c => sameName(c.name, instance, cur.mod?.lang === 'vhdl')) || cur.children.find(c => sameName(c.module, name, c.mod?.lang === 'vhdl'));
                if (child && !child.blackbox && !isPrimitive(child)) show(child);
              },
            });
            docRef.viewer = ed;   // (the read-only editor of the view: tests)
            host.querySelector('.se-toolbar')?.prepend(upBtn, intoBtn, h('span', { class: 'se-sep' }));
          } else ed.setDoc(doc);
          drawBar(inst);
          // (tried: the drawing fitted to the room its panel leaves it, opened with it)
          setTimeout(async () => { if (tryIt && !docRef.closed) { tryIt = false; await ed.simulate(); } ed.fit?.(); }, 50);
        } catch (e) { uiLog(`ERROR: ${kindName} schematic of ${inst.module}: ${e.message}`, 'err'); }
      };
      show(design.top);
      return { destroy: () => ed?.destroy?.() };
    },
  });
}

// ---- simulation (SSim)
async function readDataFiles() {
  const map = new Map(designState.sources.map(s => [s.path, s.text]));
  // (and the C a test bench's DPI calls, #8852)
  for (const f of filesState.fileTree.filter(f => /\.(mem|hex|txt|dat|coe|bin|c|h|hh|hpp)$/i.test(f) && !/^build\//.test(f))) {
    try { map.set(f, await api.readFile(S.project.name, f)); } catch { /* ignore */ }
  }
  return map;
}

// model: undefined = behavioural (the HDL sources); postsynth / posttrans / postmap / postpar =
// the testbench against that netgen netlist (compiled after the sources: its entity replaces the RTL one).
// stale(): true when another simulation was asked for meanwhile (the Tasks interface's choices, #1018): this one
// opens no window, so that the last choice's is the one shown.
export async function runSimulation(mod, model, { stale } = {}) {
  countEvent('simulate');
  try { return await runSimulationInner(mod, model, stale); }
  catch (e) { setStatus(model ? `sim-${model}` : 'sim-run', 'err'); uiLog(`ERROR: simulation: ${e.message}`, 'err'); }
}
async function runSimulationInner(mod, model, stale) {
  await loadPrimitives();   // (the primitives' libraries, loaded on first use, #7107)
  if (!await saveAll()) return;
  if (!await checkSyntax(mod, true, { hierarchy: true })) return;
  const net = model ? await netlistSources(model) : null;
  if (model && !net) return;
  const procId = model ? `sim-${model}` : 'sim-run';
  const title = model ? `Simulate ${SIM_MODEL_NAMES[model]} Model` : 'Simulate Behavioral Model';
  setStatus(procId, 'running');
  const R = startRun({ process: title, source: 'sim' });   // (its lines its own, #4749)
  R.log(`Building simulation model for top '${mod}'${model ? ` with the ${SIM_MODEL_NAMES[model].toLowerCase()} netlist of '${S.project.top}'` : ''}...`, 'hdr');
  // (no implementation-only files; the test bench's hierarchy only, #4421)
  // (Accellera's UVM library before them, when the test bench's hierarchy uses it, #8665, #9117)
  const srcs = await withUvmSources([...hierarchySources(designState.sources.filter(s => (s.lang === 'vhdl' || s.lang === 'verilog') && inView(s.role, true)), mod).sources, ...(net || [])], R, mod);
  const lib = compile(withPrimitives(srcs));
  if (model) lib.errors = lib.errors.filter(e => !/redefined/.test(e.message));
  const design = elaborate(lib, mod);
  const files = await readDataFiles();
  // (the run's seed and plusargs, Simulate Behavioral Model's Process Properties, #8695, #9118)
  const BA = await import('/core/bench-alone.js');
  const { seed, plusargs } = BA.simulateSettingsOf(S.project, { nodes: [] });
  if (seed) R.log(`Random seed: ${seed}`);
  if (plusargs) R.log(`Plusargs: ${plusargs}`);
  // (the DPI's C, when the project has some: its engine loaded then, #8852)
  const dpi = [...files.keys()].some(p => /\.c$/i.test(p)) ? (await import('/core/sv-dpi-c.js')).dpiEngine(files) : null;
  // (Silinx's version: the tool's, as UVM's command line reads it, #9140)
  const sim = new Simulator(design, { ...(seed ? { seed } : {}), ...(plusargs ? { plusargs: BA.plusargList(plusargs) } : {}), files, ...(dpi ? { dpi } : {}), toolVersion: VERSION });
  // (its coverage, the behavioural model's, #8661: counted from its start, its Coverage report web/js/coverage-ui.js's)
  const coverage = model ? null : await import('./coverage-ui.js');
  coverage?.trackCoverage(mod, sim, srcs.filter(s => s.role !== 'library'));   // (the design's files, not UVM's, #8665)
  if (!design.top) { setStatus(procId, 'err'); R.log(`ERROR: cannot elaborate '${mod}': ${design.diags.map(d => d.message).join('; ')}`, 'err'); return; }
  if (!await confirmElabErrors(title, lib, design)) { setStatus(procId, 'err'); return; }
  R.log(`Simulation model ready: ${designSize(design)}. Launching SSim view.`, 'ok');
  setStatus(procId, 'ok');
  const { mountISim } = await import('./isim.js');
  const { simulateSettingsOf } = await import('/core/bench-alone.js');   // (its breakpoints, #6650)
  // (the behavioural model's waves as they were left, saved at each change, #9136; a netlist's: its own, not saved)
  const wcfg = model ? wcfgFiles(mod) : await openWcfgFiles(mod);
  if (stale?.()) return;
  // (one document per module and model: several simulations open side by side, #1161; this one's run again replaces it)
  const id = `isim:${mod}${model ? `@${model}` : ''}`;
  const old = findDoc(id);
  if (old) await closeDoc(old);
  sim.onLog = simDiagnostics(id);   // (its assertions' errors and warnings in the Errors / Warnings tabs, #4746)
  openDoc({
    id, title: `SSim (${mod}${model ? `, ${SIM_MODEL_NAMES[model]}` : ''})`, icon: 'wave', reopen: id,
    create(el, doc) {
      // SSim runs 1000 ns at start-up, or the module's drawn stimuli (#336), saved in the project: of the module's
      // inputs, or (a test bench, no ports) of its unit under test's, forced over what the bench drives them with in
      // this simulation only: a test bench runs its own inputs, its stimuli neither kept nor applied again (#1380)
      const inst = (design.top.ports || []).some(p => p.dir === 'in') ? design.top
        : (design.top.children || []).find(c => (c.ports || []).some(p => p.dir === 'in')) || design.top;
      const bench = inst !== design.top;
      if (bench && S.project.stimuli?.[mod]) {   // (kept before #1380: dropped)
        const { [mod]: _, ...rest } = S.project.stimuli;
        S.project.stimuli = rest;
        saveProjectJson().catch(e => logError(`Cannot save the stimuli: ${e.message}`));
      }
      const stimuli = {
        model: bench ? null : S.project.stimuli?.[mod] || null, inst,
        ports: (inst.ports || []).map(p => ({ name: p.name, dir: p.dir, width: p.sig.t.w || 1 })),
        onChange: m => { if (bench) return; S.project.stimuli = { ...(S.project.stimuli || {}), [mod]: m }; saveProjectJson().catch(e => logError(`Cannot save the stimuli: ${e.message}`)); },
        onSaveTestbench: m => saveStimTestbench(inst === design.top ? mod : inst.module, inst, m),
      };
      // (the project's test benches in its tree, another one simulated in a document of its own: #1161)
      const benches = () => designState.modules.filter(m => m.role === 'sim').map(m => m.name).sort(naturalCompare);
      // (above them the project's row, as the Simulation tab's list, its [Add] New Test Bench…, #9129; each named with the
      // module it tests, #9131: web/js/tasks-sim-rows.js)
      const benchTop = () => (S.project ? { ...projectDef(S.project, [], 'isim'), name: S.project.name, add: () => newBench(app), menu: () => asSsim(treeItems(app)) } : null);
      const benchLabels = () => { const names = benches(); const uuts = benchUuts(app, names); return new Map(names.map(n => [n, benchLabel(n, uuts.get(n))])); };
      const view = mountISim(el, { design, sim, title: mod, initialRun: 1_000_000, stimuli, wcfg, onOpenSource: ref => ref?.file && openFile(ref.file, ref.line),
        // (the debugger, #6650: the project's breakpoints, the editors' margins'; the stop's line marked in its editor, if open;
        // Run to Cursor's line, its editor's cursor's)
        breakpoints: () => simulateSettingsOf(S.project, { nodes: [] }).breakpoints, onStop: s => markStopLine(s),
        cursor: file => cursorAt(file), onRunEnd: say => coverage?.afterRun(mod, say),
        benches, benchTop, benchLabels, onBench: name => { const d = findDoc(`isim:${name}`); if (d) openDoc({ id: d.id }); else runSimulation(name); },
        // (each row's types: [Waveform], the simulation's own view, marked, its waveform brought to the front; then the
        // module's HDL, opened here in Simulation; a drawing's badge Design's, not here: #1316, #1332)
        badges: name => [{ text: 'Waveform', base: true, title: 'Show the waveform', open: () => openDoc({ id }) },
          // (the HDL drawn solid, as [Waveform]: the module's own source, #1357)
          ...moduleBadges(name).filter(b => isHdlBadge(b.text)).map(b => ({ ...b, base: true, title: 'Open the HDL here, in Simulation',
            open: () => { const i = moduleInfo(name); if (i) openFile(i.file, i.line); } }))],
        // (a test bench's menu, the tree's empty space's, and the commands above the tree, as Design's: #1385;
        // web/css/tasks.css shows the bar there only)
        benchMenu: name => (designState.modules.some(m => m.name === name && m.role === 'sim') ? asSsim(benchItems(app, name)) : []),
        treeMenu: () => asSsim(treeItems(app)), goToSource: () => openModuleSource });
      // (no bar above its tree since #5939: New Test Bench… and Import Test Bench… the hierarchy's empty space's menu; no Files
      // page of its own since #8545: the side panel's Files tab, #1395 before)
      // (brought to the front, e.g. its bench clicked in another simulation's tree: its bench shown expanded, #1267)
      // (the project read again, a test bench added, removed or renamed: its tree drawn again, #1364)
      return { destroy: () => view.destroy?.(), view, onActivate: () => setTimeout(() => { view.openBench?.(); view.refresh?.(); }, 0), onProject: () => view.refresh?.() };
    },
  });
}

// the line a test bench's simulation stopped at (#6650), marked in its editor when it is open (the stop's console line a link
// to it: SSim stays in front); the last one's mark taken off
let stopMarked = null, lastEditor = null;
addEventListener('silinx:doc-activated', e => { if (/^file:/.test(e.detail.doc?.id ?? '')) lastEditor = e.detail.doc.id; });
// Run to Cursor's line (#6650): the cursor of the editor the user was in last, else of the stopped file's ({ file, line }, or null)
function cursorAt(file) {
  for (const id of [lastEditor, `file:${file}`]) {
    const c = id && findDoc(id)?.editor?.getCursor?.();
    if (c) return { file: id.slice('file:'.length), line: c.line + 1 };
  }
  return null;
}
function markStopLine(s) {
  findDoc(`file:${stopMarked}`)?.editor?.markStop?.(null);
  stopMarked = s?.file ?? null;
  if (s) findDoc(`file:${s.file}`)?.editor?.markStop?.(s.line);
}


// The stimuli drawn in SSim saved as a self-checking test bench (#336, core/stimuli.js -> core/testbench.js): next
// to the module's file, in the project's language, a simulation source
async function saveStimTestbench(mod, inst, m) {
  const { tbPorts, generateTestbench } = await import('/core/testbench.js');
  const { testbenchOptions } = await import('/core/stimuli.js');
  const title = 'Save as Test Bench';
  const info = moduleInfo(mod);
  // (tb_<module>, or tb_<module>_2… when the project has that test bench already)
  let dft = `tb_${mod}`;
  for (let k = 2; moduleInfo(dft); k++) dft = `tb_${mod}_${k}`;
  const name = String(await promptDlg(title, 'Test bench name:', dft) ?? '').trim();
  if (!name) return;
  if (!isName(name)) return commandError(title, `'${name}' is not a valid name (a letter, then letters, digits or _).`);
  const lang = (S.project.preferredLanguage || info?.lang) === 'verilog' ? 'verilog' : 'vhdl';
  const dir = String(info?.file || 'src/x').replace(/\/[^/]*$/, '');
  const path = `${dir}/${name}.${lang === 'verilog' ? 'v' : 'vhd'}`;
  const other = wiz.moduleElsewhere(name, path);
  if (other) return commandError(title, `The project already has a module '${other.name}' (${other.file}).`);
  if (filesState.fileTree?.includes(path) && !await confirmDlg(title, `${path} exists. Replace it?`)) return;
  let text;
  try {
    const types = Object.fromEntries((info?.portList || []).map(p => [p.name, p.type]));
    text = generateTestbench(testbenchOptions(m, { name, lang, uut: { name: mod }, ports: tbPorts({ top: inst }, types) }));
  } catch (e) { return commandError(title, e.message); }
  await wiz.closeBeforeReplace(path);
  await api.writeFile(S.project.name, path, text);
  await reloadProject();
  // (a simulation source, whatever its name)
  const f = S.project.files?.find(x => x.path === path);
  if (f && f.role !== 'sim') { f.role = 'sim'; await saveProjectJson(); await reloadProject(); }
  appLog(`Save as Test Bench: created ${path} from the stimuli of '${mod}' (${m.cycles} cycle(s)); click ${name} in the Simulation tab (or Simulate in its menu) to simulate it and check the design.`, 'ok');
  toast(`Test bench ${path} created`, 'ok');
}

// Elaboration errors of a design about to be simulated (e.g. a netlist cell without a model, which
// would run as an empty black box): listed in the console and the Errors tab; true = run anyway.
async function confirmElabErrors(title, lib, design) {
  const errs = diagsFor(lib, design).filter(d => (d.severity || 'error') === 'error');
  if (!errs.length) return true;
  setDiagnostics(diagsFor(lib, design));
  // (listed in the Errors tab by setDiagnostics: not again, #4728)
  for (const d of errs.slice(0, 20)) log(`ERROR: ${d.file ? `${d.file}${d.line ? `:${d.line}` : ''}: ` : ''}${d.message}`, 'err', { diag: false });
  if (errs.length > 20) uiLog(`… ${errs.length - 20} more error(s) in the Errors tab.`, 'err', { diag: false });
  const { runAnywayText } = await import('/core/model-errors.js');   // (lazily: the start-up's budget, #5093)
  return !!await confirmDlg(title, runAnywayText(errs));
}
