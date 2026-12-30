// The viewers of the design (#405: out of app.js): the RTL and technology schematics, the simulation in SSim (the
// behavioural model or a netlist model, with its test bench and data files). (The Board Emulator retired, #8051.)
import { api } from './api.js';
import { h, confirmDlg, promptDlg, toast } from './ui.js';
import { compile, elaborate } from '/core/compile.js';
import { designSize } from '/core/design-size.js';
import { loadPrimitives } from '/core/unisim-lazy.js';
import { hierarchySources } from '/core/top-hierarchy.js';
import { Simulator } from '/core/simulator.js';
import { modulesFromLibrary } from '/core/schdoc.js';
import * as wiz from './wizards.js';
import { countEvent } from './analytics.js';
import { S, app, closeDoc, findDoc, moduleInfo, openDoc, openFile, withPrimitives } from './app.js';
import { asSsim, benchItems, treeItems } from './tasks-sim-tree.js';
import { docsState } from './state-docs.js';
import { appLog, appText, commandError, log, logError, setDiagnostics, showConsolePage, simDiagnostics, startRun, uiLog } from './console.js';
import { reloadProject } from './project.js';
import { SIM_MODEL_NAMES, checkSyntax, diagsFor, markId, openMode, saveAll, setStatus, withUvmSources } from './processes.js';
import { inView, moduleBadges, openModuleSource, saveProjectJson } from './design.js';
import { openWcfgFiles, wcfgFiles } from './sim-wcfg.js';
import { isName } from '/core/ident.js';
import { stimuliOf, stimuliWith } from '/core/stimuli-place.js';
import { isHdlBadge } from './design-only.js';
import { moduleAt, moduleKey, moduleOf, twinPlace } from './place-modules.js';
import { quietTwins, topSources } from './top-sources.js';
import { filesState } from './state-files.js';
import { designState } from './state-design.js';
import { schMessage } from './sch-messages.js';
import { drawnMessage } from './diaghelp.js';
import { VERSION } from '/core/version.js';

const isPrimitive = inst => /^<silinx>\//.test(inst?.mod?.file || inst?.file || '');

// View Technology Schematic: the post-synthesis netlist (LUTs, flip-flops, carry chain…)
export async function openTechSchematic(mod) {
  const nets = await import('./netlist-sources.js');   // (loaded on first use, #9683)
  if (openMode()) return nets.openSilinxTechSchematic(mod);
  const srcs = await nets.netlistSources('postsynth', { hier: true, action: 'Show', title: 'View Technology Schematic' });
  if (srcs) return openSchematic(mod, { netlist: srcs });
}

// (task: the Tasks interface's task it opens in, the one it is asked from (Design's menus: Design; Implement's
// Synthesize: Implement, #1063, #1483); null: its id's, Implement. The Technology Schematic's, Implement's always)
const taskNow = () => { const d = document.documentElement.dataset; return d.layout === 'tasks' && d.task || undefined; };
// (tryIt: its Try it started once it is drawn, the code editor's Try it, #9243: a refusal says why in the console)
export async function openSchematic(mod, { netlist = null, task = netlist ? null : taskNow(), tryIt = false, device = null } = {}) {
  await loadPrimitives();   // (the primitives' libraries, loaded on first use, #7107)
  if (!await saveAll()) return;
  const sim = designState.view === 'sim';
  // (a bench's device's: its own modules before others of their names, #10308)
  const srcs = netlist || topSources(designState.sources.filter(s => (s.lang === 'vhdl' || s.lang === 'verilog') && inView(s.role, sim)), mod, device);
  const all = withPrimitives(srcs);
  const lib = quietTwins(compile(all));
  const design = elaborate(lib, mod);
  const diags = diagsFor(lib, design);
  setDiagnostics(diags);
  if (!design.top) { uiLog(`ERROR: cannot elaborate '${mod}'`, 'err'); showConsolePage('errors'); return; }
  if (diags.some(d => d.severity === 'error')) uiLog(`Schematic of '${mod}' generated with errors (see Errors tab).`, 'err', { diag: false });   // (its errors listed: #4728)
  setStatus(sim && !netlist ? 'rtl-sim' : markId(netlist ? 'tech' : 'rtl', device), diags.some(d => d.severity === 'error') ? 'warn' : 'ok');
  const kindName = netlist ? 'Technology' : 'RTL';
  const { mountSchEditor } = await import('./sch-editor.js');
  const { schematicFromHdl, modulesFromLibrary } = await import('/core/schdoc.js');
  const { instanceGenerics } = await import('/core/schlive.js');
  const sources = Object.fromEntries(srcs.map(x => [x.path, x.text]));
  // the names as written in the sources (VHDL is lower-cased by the elaborator, #131), the primitives' too (LUT4, FDRE)
  const modules = modulesFromLibrary(lib, { sources: Object.fromEntries(all.map(x => [x.path, x.text])), asWritten: true });
  const layout = await (await import('./elk.js')).elkLayout();
  // (a tab for each place's of one name, #11301; a device's netlist its own build's, #11281)
  const at = netlist ? device : twinPlace(mod, moduleAt(mod, device)?.file);
  // (`device`, `named`: a renamed device's, web/js/device-follow.js; one named by its module alone keeps its name)
  const named = dev => { const p = at == null ? null : dev; return { id: `${netlist ? 'tech' : 'rtl'}:${moduleKey(mod, p)}`, title: `${mod}${p == null ? '' : ` (${p})`} (${kindName})` }; };
  const { id } = named(at), existing = findDoc(id);
  if (existing) await closeDoc(existing);
  openDoc({
    ...named(at), device: at ?? device, named, icon: 'schematic', task: task || undefined,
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
        const info = moduleAt(inst.module, docRef.device);
        try {
          const doc = await schematicFromHdl(inst, { sources, modules, layout, lang: info?.lang || 'vhdl' });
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
export async function runSimulation(mod, model, { stale, device = null } = {}) {
  countEvent('simulate');
  // (its row's mark in the Simulation tab, #11307: the behavioural model's)
  const mark = model ? null : (await import('./sim-status.js')).beginBench(mod, device);
  try { return await runSimulationInner(mod, model, stale, device, mark); }
  catch (e) { await mark?.failed(); setStatus(model ? `sim-${model}` : 'sim-run', 'err'); uiLog(`ERROR: simulation: ${e.message}`, 'err'); }
  finally { mark?.left(); }
}
async function runSimulationInner(mod, model, stale, device, mark) {
  await loadPrimitives();   // (the primitives' libraries, loaded on first use, #7107)
  if (!await saveAll()) return;
  if (!await checkSyntax(mod, true, { hierarchy: true, device })) { await mark?.failed(); return; }
  await mark?.read();
  const net = model ? await (await import('./netlist-sources.js')).netlistSources(model) : null;
  if (model && !net) return;
  const procId = model ? `sim-${model}` : 'sim-run';
  const title = model ? `Simulate ${SIM_MODEL_NAMES[model]} Model` : 'Simulate Behavioral Model';
  setStatus(procId, 'running');
  const R = startRun({ process: title, source: 'sim' });   // (its lines its own, #4749)
  R.log(`Building simulation model for top '${mod}'${model ? ` with the ${SIM_MODEL_NAMES[model].toLowerCase()} netlist of '${S.project.top}'` : ''}...`, 'hdr');
  // (no implementation-only files; the test bench's hierarchy only, #4421)
  // (Accellera's UVM library before them, when the test bench's hierarchy uses it, #8665, #9117)
  // (a bench's device's: its own modules before others of their names, #10308)
  const srcs = await withUvmSources([...hierarchySources(topSources(designState.sources.filter(s => (s.lang === 'vhdl' || s.lang === 'verilog') && inView(s.role, true)), mod, device), mod).sources, ...(net || [])], R, mod);
  const lib = quietTwins(compile(withPrimitives(srcs)));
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
  const sim = new Simulator(design, { ...(seed ? { seed } : {}), ...(plusargs ? { plusargs: BA.plusargList(plusargs) } : {}), files: mark?.files(files) ?? files, ...(dpi ? { dpi } : {}), toolVersion: VERSION });
  // (its place's own of its name, #11301: its waves' file, its sources, its test bench made there, itself run again)
  let own = moduleAt(mod, device)?.file ?? null;
  const at = twinPlace(mod, own);
  let key = moduleKey(mod, at);
  // (`device`, `named`: a renamed device's, web/js/device-follow.js; one named by its module alone keeps its name)
  const named = dev => { const p = at == null ? null : dev; return { id: `isim:${moduleKey(mod, p)}${model ? `@${model}` : ''}`, title: `SSim (${mod}${p == null ? '' : ` (${p})`}${model ? `, ${SIM_MODEL_NAMES[model]}` : ''})` }; };
  // (its coverage, the behavioural model's, #8661: counted from its start, its Coverage report web/js/coverage-ui.js's)
  const coverage = model ? null : await import('./coverage-ui.js');
  if (!design.top) {
    const line = `ERROR: cannot elaborate '${mod}'`, why = say => design.diags.map(say).join('; ');
    setStatus(procId, 'err');
    R.log(`${line}: ${why(d => d.message)}`, 'err', { draw: () => `${appText(line)}: ${why(drawnMessage)}` });
    await mark?.failed();
    return;
  }
  if (!await confirmElabErrors(title, lib, design)) { setStatus(procId, 'err'); await mark?.failed(); return; }
  coverage?.trackCoverage(key, sim, srcs.filter(s => s.role !== 'library'));   // (the design's files, not UVM's, #8665; one that is not run leaves the last one's)
  R.log(`Simulation model ready: ${designSize(design)}. Launching SSim view.`, 'ok');
  setStatus(procId, 'ok');
  const { mountISim } = await import('./isim.js');
  const { simTree } = await import('./sim-device-tree-ui.js');   // (the Simulation tab's, #11282)
  const { simulateSettingsOf } = await import('/core/bench-alone.js');   // (its breakpoints, #6650)
  // (the behavioural model's waves as they were left, saved at each change, #9136; a netlist's: its own, not saved)
  const wcfg = model ? wcfgFiles(mod, own) : await openWcfgFiles(mod, own);
  if (stale?.()) return;
  // (one document per module, its place's when another has one of its name (#11308), and model: several simulations open side by
  // side, #1161; this one's run again replaces it, also one opened when its name was, or was not yet, another place's too)
  const { id } = named(at), simOf = `${own}|${mod}@${model ?? ''}`;
  for (const old of docsState.docs.filter(d => d.id === id || d.simOf === simOf)) await closeDoc(old);
  sim.onLog = simDiagnostics(id);   // (its assertions' errors and warnings in the Errors / Warnings tabs, #4746)
  const marks = mark?.opened(sim);
  openDoc({
    ...named(at), device: at, named, simOf, icon: 'wave',
    create(el, doc) {
      // SSim runs 1000 ns at start-up, or the module's drawn stimuli (#336), saved in the project: of the module's
      // inputs, or (a test bench, no ports) of its unit under test's, forced over what the bench drives them with in
      // this simulation only: a test bench runs its own inputs, its stimuli neither kept nor applied again (#1380)
      const inst = (design.top.ports || []).some(p => p.dir === 'in') ? design.top
        : (design.top.children || []).find(c => (c.ports || []).some(p => p.dir === 'in')) || design.top;
      const bench = inst !== design.top;
      // (its place's module's own, #11308)
      const keep = m => {
        S.project.stimuli = stimuliWith(S.project, mod, own, m, { shared: doc.device != null });
        saveProjectJson().catch(e => logError(`Cannot save the stimuli: ${e.message}`));
      };
      if (bench && stimuliOf(S.project, mod, own)) keep(null);   // (kept before #1380: dropped)
      const stimuli = {
        model: bench ? null : stimuliOf(S.project, mod, own), inst,
        ports: (inst.ports || []).map(p => ({ name: p.name, dir: p.dir, width: p.sig.t.w || 1 })),
        onChange: m => { if (!bench) keep(m); },
        onSaveTestbench: m => saveStimTestbench(inst === design.top ? mod : inst.module, inst, m, own),
      };
      // (each row's types: [Waveform], the simulation's own view, marked, its waveform brought to the front; then the
      // module's HDL, opened here in Simulation; a drawing's badge Design's, not here: #1316, #1332)
      const badges = name => [{ text: 'Waveform', base: true, title: 'Show the waveform', open: () => openDoc({ id: doc.id }) },
        // (the HDL drawn solid, as [Waveform]: the module's own source, #1357)
        ...moduleBadges(name, own).filter(b => isHdlBadge(b.text)).map(b => ({ ...b, base: true, title: 'Open the HDL here, in Simulation',
          open: () => { const i = moduleOf(name, own); if (i) openFile(i.file, i.line); } }))];
      const view = mountISim(el, { design, sim, title: mod, initialRun: 1_000_000, stimuli, wcfg, onOpenSource: ref => ref?.file && openFile(ref.file, ref.line),
        // (the debugger, #6650: the project's breakpoints, the editors' margins'; the stop's line marked in its editor, if open;
        // Run to Cursor's line, its editor's cursor's)
        breakpoints: () => simulateSettingsOf(S.project, { nodes: [] }).breakpoints, onStop: s => markStopLine(s),
        cursor: file => cursorAt(file), onRunStart: () => marks?.onRunStart(), onRunEnd: (say, how) => { coverage?.afterRun(key, say); marks?.onRunEnd(how); },
        simTree: simTree({ name: mod, file: own, badges }),
        // (a test bench's menu, the tree's empty space's, and the commands above the tree, as Design's: #1385;
        // web/css/tasks.css shows the bar there only)
        benchMenu: name => (designState.modules.some(m => m.name === name && m.role === 'sim') ? asSsim(benchItems(app, name, { file: own, device: doc.device })) : []),
        treeMenu: () => asSsim(treeItems(app)), goToSource: () => name => openModuleSource(name, own) });
      // (no bar above its tree since #5939: New Test Bench… and Import Test Bench… the hierarchy's empty space's menu; no Files
      // page of its own since #8545: the side panel's Files tab, #1395 before)
      // (brought to the front, e.g. its bench clicked in another simulation's tree: its bench shown expanded, #1267)
      // (the project read again, a test bench added, removed or renamed: its tree drawn again, #1364)
      // (its processes' states as they change, #11282)
      const drawn = () => view.drawTree?.();
      addEventListener('silinx:processes-drawn', drawn);
      return { destroy: () => { removeEventListener('silinx:processes-drawn', drawn); view.destroy?.(); marks?.closed(); }, view,
        // (its device renamed: its file where it is now, its coverage under its new name)
        refresh: () => {
          own = moduleAt(mod, doc.device)?.file ?? own;
          doc.simOf = `${own}|${mod}@${model ?? ''}`;
          coverage?.renamedRun(sim, key = moduleKey(mod, doc.device));
        },
        onActivate: () => setTimeout(() => { view.openBench?.(); view.refresh?.(); }, 0), onProject: () => view.refresh?.() };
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
async function saveStimTestbench(mod, inst, m, of = null) {
  const { tbPorts, generateTestbench } = await import('/core/testbench.js');
  const { testbenchOptions } = await import('/core/stimuli.js');
  const title = 'Save as Test Bench';
  const info = moduleOf(mod, of);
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
  for (const d of errs.slice(0, 20)) {
    const line = message => `ERROR: ${d.file ? `${d.file}${d.line ? `:${d.line}` : ''}: ` : ''}${message}`;
    log(line(d.message), 'err', { diag: false, draw: () => line(drawnMessage(d)) });   // (in the interface's language, #9788)
  }
  if (errs.length > 20) uiLog(`… ${errs.length - 20} more error(s) in the Errors tab.`, 'err', { diag: false });
  const { runAnywayText } = await import('/core/model-errors.js');   // (lazily: the start-up's budget, #5093)
  return !!await confirmDlg(title, runAnywayText(errs));
}
