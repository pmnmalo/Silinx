// Silinx — the main application shell of an open digital and embedded systems lab in the browser.
import { convertedLine } from '/core/file-bytes.js';
import { api, followJob } from './api.js';
import { icons, icon } from './icons.js';
import { h, dialog, confirmDlg, popupMenu, splitter, setMessageSink, LEFT_SPLIT } from './ui.js';
import { instTemplate, snippetsFor } from './editor-templates.js';
import { typeText } from '/core/type-text.js';
import { cRunButtons, cpuDiagnostics, cpuOf, cpuOfFile, debuggable, functionMoves, hlsClock, hlsFamily, hlsLuts, hlsMults, isC, mcuOfFile, noteFailedC } from './c-source.js';
import { compile, implRoots, topCandidates } from '/core/compile.js';
import { compileForList } from '/core/uvm-outline.js';
import { addToProject as addEntry, declares, drawnHdlOf, missingTops } from '/core/project-entries.js';
import { primitiveSources, loadPrimitives } from '/core/unisim-lazy.js';
import * as wiz from './wizards.js';
import { PRODUCT, VERSION_LABEL } from '/core/version.js';
import { startI18n, t } from './i18n.js';
import { applyPrefs, retiredInterface } from './silinx.js';
import { initLeftTabs } from './narrow.js';
import { initPhone } from './phone.js';
import { mountPhoneToolbar, fitPhoneMenus } from './phone-toolbar.js';
import { phoneNotice } from './phone-readonly.js';
import { initTasks, restoreStartTask } from './tasks.js';
import { registerServiceWorker } from './pwa.js';
import { createHistory, notRemovedLine } from './history.js';
import { sharedUndo } from './history-shared.js';
import { riskyReason } from './versions-risky.js';
import { roleIn, viewHdl, whyNotMade } from '/core/view-hdl.js';
import { hdlReady } from '/core/c-hdl-lazy.js';   // (#9987, #5093)
import { simBench } from '/core/circuit.js';
import { BENCH_PATH } from '/core/bench-doc.js';
import { deviceScopes, inCpuNode, modulesOfSources } from '/core/drawing-code.js';
import { isConstraintsFile } from '/core/file-kinds.js';
import { modulesFromLibrary } from '/core/schdoc.js';
import { circuitPartModules, moduleParts } from '/core/circuit-modules.js';
import { setModuleParts } from '/core/circuit-parts.js';
import { drawingRounds } from '/core/drawing-rounds.js';
import { isLabFile } from '/core/labs.js';
import { primitiveTemplates } from '/core/prim-templates.js';
import { deviceFamily } from '/packages/silinx-fpga/src/parts.js';
import { projectBoardOf } from '/core/devices.js';
import { setActionRunner, longPressMenu } from './ui.js';
import { appLog, clearConsole, commandError, log, logError, logInfo, logLine, logWarning, renderDiagnostics, setDiagnostics, showConsolePage, uiLog } from './console.js';
import { watchStale } from './stale-page.js';
import { isOwnFailure } from './own-error.js';
import { renderTeachingPage, showTeachingTab } from './teaching-page.js';
import { teachingOn } from '/core/teaching-tab.js';
import { persistBrowserStorage } from './storage-persist.js';
import { openProject, closeProject, projectRequested, reloadProject, updateTitle, renderStartPage, refreshBlackboxes } from './project.js';
import { boardUcf, checkUcfFile, constraintsData, constraintsTargetOf, regenerateUcf, stepTracker, ucfDiagnostics } from './implement.js';
import { adoptDrawnHdl, drawnHdlClashes, freshHdl, openAsm, openFsm, openPetri, openSch,
  openTt, openTtSchematic, openView, projectPart, refreshSyncBanner, schModules, staleHdl, syncBanner, viewTitle } from './drawings.js';
import { checkFileSyntax, ownChecker, hdlDiagnostics, liveHdlDiagnostics, markStale, openMode, renderProcesses, saveAll, projectTool } from './processes.js';
import { ownBench as isOwnBench } from '/core/project-devices.js';
import { inView, renderHierarchy, saveProjectJson, select, serialOp, setTop } from './design.js';
import { printActive, printable, refreshSteps, settingsItems, setupMenus, setupToolbar, showPalette } from './menus.js';
import { runSimulation } from './viewers.js';
import { renameSymbolIn } from './rename.js';
import { writeClip, readClip, noteCopy, canPasteText } from './clipboard.js';
import { prefKey } from './prefs.js';
import { keepCursor, keptCursor } from './doc-cursor.js';
import { docEditorItems } from './open-editor.js';
import { mountSplit, placeSplit, splitClosed, splitItems, tabInSight, tabTip } from './split-view.js';
import { closeAllDocs, restoreViewState, saveViewState } from './view-state.js';
import { following, followNotice, editsHere } from './collab-state.js';
import { openFpgaView, openImpact, openPinPlanner, openSummary, refreshSummary, syncFpgaView } from './impl-views.js';
import { syncState } from './state-sync.js';
import { cState } from './state-c.js';
import { runState } from './state-run.js';
import { panes } from './state-panes.js';
import { startState } from './state-start.js';
import { filesState } from './state-files.js';
import { gateHooks, projectsLeft, throughGate } from './project-gate.js';
import { docsState } from './state-docs.js';
import { designState } from './state-design.js';
import { procState } from './state-proc.js';
import { instancesOf } from '/core/hier-order.js';

// ------------------------------------------------------------------ state
// Every field of the page's state, by concern (#4767). The fields first written later start undefined, as they did before
// they were declared here: code reads them with ?., ||, ??, never by their presence.
export const S = {
  // the project and its files
  project: null, devices: null, toolchain: null,
  // its files: web/js/state-files.js's slice (#4767), its fields here as getters and setters onto it
  get diskTree() { return filesState.diskTree; }, set diskTree(v) { filesState.diskTree = v; },
  get fileTree() { return filesState.fileTree; }, set fileTree(v) { filesState.fileTree = v; },
  get ucfText() { return filesState.ucfText; }, set ucfText(v) { filesState.ucfText = v; },
  get git() { return filesState.git; }, set git(v) { filesState.git = v; },
  get reloadChain() { return filesState.reloadChain; }, set reloadChain(v) { filesState.reloadChain = v; },
  get opChain() { return filesState.opChain; }, set opChain(v) { filesState.opChain = v; },
  // the compiled design: web/js/state-design.js's slice (#4767), its fields here as getters and setters onto it
  get view() { return designState.view; }, set view(v) { designState.view = v; },
  get sources() { return designState.sources; }, set sources(v) { designState.sources = v; },
  get lib() { return designState.lib; }, set lib(v) { designState.lib = v; },
  get modules() { return designState.modules; }, set modules(v) { designState.modules = v; },
  get viewSources() { return designState.viewSources; }, set viewSources(v) { designState.viewSources = v; },
  get viewTexts() { return designState.viewTexts; }, set viewTexts(v) { designState.viewTexts = v; },
  get viewElsewhere() { return designState.viewElsewhere; }, set viewElsewhere(v) { designState.viewElsewhere = v; },
  get viewModule() { return designState.viewModule; }, set viewModule(v) { designState.viewModule = v; },
  get schOwners() { return designState.schOwners; }, set schOwners(v) { designState.schOwners = v; },
  get hdlToSch() { return designState.hdlToSch; }, set hdlToSch(v) { designState.hdlToSch = v; },
  get symbolFiles() { return designState.symbolFiles; }, set symbolFiles(v) { designState.symbolFiles = v; },
  get partModules() { return designState.partModules; }, set partModules(v) { designState.partModules = v; },
  get failedDrawings() { return designState.failedDrawings; }, set failedDrawings(v) { designState.failedDrawings = v; },
  // the C sources': web/js/state-c.js's slice (#4767), its fields here as getters and setters onto it
  get hls() { return cState.hls; }, set hls(v) { cState.hls = v; },
  get bbUndeclared() { return cState.bbUndeclared; }, set bbUndeclared(v) { cState.bbUndeclared = v; },
  get cFailed() { return cState.cFailed; }, set cFailed(v) { cState.cFailed = v; },
  get cFailedSaid() { return cState.cFailedSaid; }, set cFailedSaid(v) { cState.cFailedSaid = v; },
  // the drawings' HDL kept in step: web/js/state-sync.js's slice (#4767), its fields here as getters and setters onto it
  get outOfSync() { return syncState.outOfSync; }, set outOfSync(v) { syncState.outOfSync = v; },
  get staleHdl() { return syncState.staleHdl; }, set staleHdl(v) { syncState.staleHdl = v; },
  get staleSeen() { return syncState.staleSeen; }, set staleSeen(v) { syncState.staleSeen = v; },
  get hdlClash() { return syncState.hdlClash; }, set hdlClash(v) { syncState.hdlClash = v; },
  get hdlClashWarned() { return syncState.hdlClashWarned; }, set hdlClashWarned(v) { syncState.hdlClashWarned = v; },
  // the selection and the panes: web/js/state-panes.js's slice (#4767), its fields here as getters and setters onto it
  get sel() { return panes.sel; }, set sel(v) { panes.sel = v; },
  get selKey() { return panes.selKey; }, set selKey(v) { panes.selKey = v; },
  get selProc() { return panes.selProc; }, set selProc(v) { panes.selProc = v; },
  get leftPage() { return panes.leftPage; }, set leftPage(v) { panes.leftPage = v; },
  get leftChosen() { return panes.leftChosen; }, set leftChosen(v) { panes.leftChosen = v; },
  get fpgaSyncing() { return panes.fpgaSyncing; }, set fpgaSyncing(v) { panes.fpgaSyncing = v; },
  get menus() { return panes.menus; }, set menus(v) { panes.menus = v; },
  get procCollapsed() { return panes.procCollapsed; }, set procCollapsed(v) { panes.procCollapsed = v; },
  get treeOpen() { return panes.treeOpen; }, set treeOpen(v) { panes.treeOpen = v; },
  // the documents: web/js/state-docs.js's slice (#4767), its fields here as getters and setters onto it
  get docs() { return docsState.docs; }, set docs(v) { docsState.docs = v; },
  get active() { return docsState.active; }, set active(v) { docsState.active = v; },
  // the processes and their results: web/js/state-proc.js's slice (#4767), its fields here as getters and setters onto it
  get status() { return procState.status; }, set status(v) { procState.status = v; },
  get diags() { return procState.diags; }, set diags(v) { procState.diags = v; },
  get busy() { return procState.busy; }, set busy(v) { procState.busy = v; },
  get diagsCleared() { return procState.diagsCleared; }, set diagsCleared(v) { procState.diagsCleared = v; },
  get actions() { return procState.actions; }, set actions(v) { procState.actions = v; },
  // the implementation's run: web/js/state-run.js's slice (#4767), its fields here as getters and setters onto it
  get currentJob() { return runState.currentJob; }, set currentJob(v) { runState.currentJob = v; },
  get stopRequested() { return runState.stopRequested; }, set stopRequested(v) { runState.stopRequested = v; },
  get synthDone() { return runState.synthDone; }, set synthDone(v) { runState.synthDone = v; },
  // the page's start: web/js/state-start.js's slice (#4767), its fields here as getters and setters onto it
  get linkOpened() { return startState.linkOpened; }, set linkOpened(v) { startState.linkOpened = v; },
  get linksWatched() { return startState.linksWatched; }, set linksWatched(v) { startState.linksWatched = v; },
  get startupChecked() { return startState.startupChecked; }, set startupChecked(v) { startState.startupChecked = v; },
};
window.Silinx = S; // handy for debugging from the console

const $ = id => document.getElementById(id);

// the messages of one file checked again (after a quick fix), when the tabs list some of them
async function recheckFile(path) {
  if (!S.project || !procState.diags.some(x => x.file === path)) return;
  await loadPrimitives();   // (the primitives' libraries, #7107)
  const doc = docsState.docs.find(o => o.path === path && o.editor);
  let fresh;
  try { fresh = hdlDiagnostics(path, doc ? doc.editor.getValue() : null).filter(x => x.file === path); } catch { return; }
  procState.diags = [...procState.diags.filter(x => x.file !== path), ...fresh];
  renderDiagnostics();
  doc?.editor.setDiagnostics(fresh);
}


// ------------------------------------------------------------------ compile
// Sources plus Silinx's UNISIM models when they instantiate Xilinx primitives (VHDL `library
// UNISIM`, a Verilog BUFG / FDCE … instance, #17), for elaborating a design. The project's module
// list (compileProject) is compiled without them: the primitives are not project modules. The libraries
// loaded on first use: its callers await core/unisim-lazy.js loadPrimitives() first (#7107).
export const withPrimitives = srcs => [...primitiveSources(srcs), ...srcs];
// whether a drawing's HDL file (generatedFile) is there, in the project (#231: else it has none)
export const hdlInProject = f => (filesState.fileTree || []).includes(f);
// the circuits whose HDL cannot be made, its generator or its translator not loaded: why, once until it changes
let notLoadedSaid = '', notLoadedModules = [];   // (their modules, still the project's: fixMissingTops, #9987)
function sayNotLoaded(circuits) {
  const lines = [...circuits].map(([f, r]) => `WARNING: ${f}: ${whyNotMade(r, f)}`), text = lines.join('\n');
  if (text !== notLoadedSaid) for (const l of lines) appLog(l, 'warn');
  notLoadedSaid = text;
  notLoadedModules = [...circuits.values()].map(r => String(r.module).toLowerCase());
}
/** The circuits' HDL generator and the C to HDL compiler loaded (core/c-hdl-lazy.js), when a project of the sources `texts` has
 *  a circuit or a C source whose HDL compileProject() makes: awaited just before it, with the texts it compiles (#9987). */
export async function circuitsReady(texts = designState.viewTexts) { await hdlReady(S.project, texts); }
// (its callers await circuitsReady() too)
export function compileProject() {
  if (!S.project) return;
  const srcs = designState.sources.filter(s => !s.view && (s.lang === 'vhdl' || s.lang === 'verilog'));
  // the drawn sources without an HDL file (#177): their HDL, made here, compiled with the rest (a module
  // of the project, which can be the top, be simulated and implemented, with no file)
  designState.viewSources = [];
  designState.viewElsewhere = {};
  const at = { files: filesState.fileTree || [], texts: designState.viewTexts || {} }, cpu = inCpuNode(S.project, at), scopes = deviceScopes(S.project, at), views = Object.entries(designState.viewTexts || {}).filter(([f]) => !designState.schOwners?.[f] && !cpu(f) && !isOwnBench(S.project, f));   // (not a System's CPU node's C nor drawings: its board's, #5486; nor a project's bench, #6834; scopes: each device its own, #10308)
  // the modules of the HDL files, compiled once for the drawings below (#402)
  let hdlModules = null;
  const notLoaded = new Map();   // (the circuits whose HDL waits for what could not be loaded, #10009, #9987)
  const failedC = [];   // (a C source whose HDL cannot be made: its row and its errors, #2995)
  designState.failedDrawings = [];   // (a drawing whose module cannot be made: Check Syntax says its errors, #3934)
  if (views.length) {
    let mods = {}, lib0 = null;
    try { lib0 = compile(srcs); mods = modulesFromLibrary(lib0, { sources: Object.fromEntries(srcs.map(s => [s.path, s.text])) }); } catch { /* none */ }
    hdlModules = mods;
    // (every module a part of the circuits, #6839, known before a circuit's HDL is made: not a circuit's ICs' entities)
    if (lib0) { const ics = circuitPartModules(lib0, srcs); setModuleParts(moduleParts(Object.fromEntries(Object.entries(mods).filter(([n]) => !ics.has(n.toLowerCase()))), { sources: Object.fromEntries(srcs.map(s => [s.path, s.text])), circuits: designState.viewTexts }).defs); }   // (a schematic's palette blocks by their symbols, #7052)
    // (a drawn source whose module an HDL file of the project already defines: that file, not a second
    // one; the drawing then has no HDL file, said, #230)
    const hdlFile = scopes.hdlFile(srcs, mods);
    // (a drawing whose HDL file is gone, deleted or removed from the project, is one without it: #231)
    // (a circuit or a schematic holding a drawing of the bench, which has no HDL file, #8219: made again with the drawings'
    // modules as parts, a round each, till nothing new appears, as core/drawn-sources.js does: core/drawing-rounds.js, #9695)
    let mods0 = scopes.modulesAt(srcs, mods);
    const more = drawingRounds(views.length);
    for (;;) {
      designState.viewSources = []; designState.viewElsewhere = {}; designState.failedDrawings = []; failedC.length = 0;
      for (const [f, t] of views) {
        const r = viewHdl(f, t, { modules: mods0(f), linked: hdlInProject, lang: S.project.preferredLanguage, clock: hlsClock(), family: hlsFamily(), hls: cState.hls, mults: hlsMults(), luts: hlsLuts(), role: roleIn(S.project, f) });
        if (r?.notLoaded) notLoaded.set(f, r);
        if (!r?.text) { if (isC(f)) failedC.push([f, r]); else if (r?.errors?.length) designState.failedDrawings.push({ path: f, module: r.module, errors: r.errors, ...(r.notLoaded ? { notLoaded: true } : {}) }); continue; }
        // (one with errors whose HDL is still made: Check Syntax says them, its HDL not compiled there, #5799)
        if (hdlFile(r.module, f) == null && r.errors.length && !isC(f)) designState.failedDrawings.push({ path: f, module: r.module, errors: r.errors });
        if (hdlFile(r.module, f) == null) { designState.viewSources.push({ path: f, lang: r.lang, text: r.text, role: 'design', view: true, module: r.module, errors: r.errors.length, lost: r.lost || null, ...(r.sequential ? { sequential: true } : {}) }); continue; }
        const m = !r.errors.length && [...(lib0?.modules.values() || [])].find(x => x.name.toLowerCase() === String(r.module).toLowerCase());
        if (m) designState.viewElsewhere[f] = { module: r.module, lang: r.language || r.lang, file: hdlFile(r.module, f) || m.archFile || m.file, lost: r.lost || null };
      }
      if (!lib0 || !more(designState.viewSources.map(v => v.text)) || !views.some(([f]) => /\.(circ|sch)\.json$/i.test(f))) break;
      try {
        const all = [...srcs, ...designState.viewSources], lib1 = compile(all), texts = Object.fromEntries(all.map(s => [s.path, s.text]));
        const mods1 = { ...modulesFromLibrary(lib1, { sources: texts }), ...mods };
        mods0 = scopes.modulesAt(all, mods1);
        const ics = circuitPartModules(lib1, all);
        setModuleParts(moduleParts(Object.fromEntries(Object.entries(mods1).filter(([n]) => !ics.has(n.toLowerCase()))), { sources: texts, circuits: designState.viewTexts }).defs);
      } catch { break; }
    }
  }
  // (the bench holding a circuit, a design module of the simulation, #9135: its HDL made in memory as its drawings', not a
  // part of the circuits; a bench of several devices' is one of the drawings above)
  const benchText = designState.viewTexts?.[BENCH_PATH];
  if (simBench(S.project, BENCH_PATH, benchText)) {
    let r = null;
    try { r = viewHdl(BENCH_PATH, benchText, { modules: hdlModules || {}, linked: hdlInProject, lang: S.project.preferredLanguage, role: 'design' }); } catch { /* none */ }
    if (r?.notLoaded) notLoaded.set(BENCH_PATH, r);
    let hdlNames = Object.keys(hdlModules || {});
    if (!hdlModules) { try { hdlNames = [...compile(srcs).modules.keys()]; } catch { /* none */ } }
    const taken = new Set([...hdlNames, ...designState.viewSources.map(v => v.module)].map(n => String(n).toLowerCase()));
    if (r?.text && !r.errors.length && !taken.has(String(r.module).toLowerCase())) designState.viewSources.push({ path: BENCH_PATH, lang: r.lang, text: r.text, role: 'design', view: true, module: r.module, errors: 0, bench: true });
  }
  noteFailedC(failedC, Object.fromEntries(views.filter(([f]) => isC(f))));
  // the linked drawings that cannot generate their HDL file (errors: a project opened with one, #303), each
  // text once (an edit in its editor says it as it syncs)
  let lazyMods = null;
  for (const [f, t] of Object.entries(designState.viewTexts || {})) {
    if (syncState.staleSeen?.get(f) === t) continue;
    let m;
    try { m = JSON.parse(t); } catch { continue; }
    if (!m.generatedFile || !hdlInProject(m.generatedFile)) continue;
    (syncState.staleSeen ||= new Map()).set(f, t);
    lazyMods ||= scopes.modulesAt(srcs, hdlModules ?? modulesOfSources(srcs));
    let r = null;
    try { r = viewHdl(f, t, { modules: lazyMods(f), linked: () => false }); } catch { /* not a drawing */ }
    if (r?.notLoaded) { syncState.staleSeen.delete(f); notLoaded.set(f, r); continue; }   // (its HDL file as it is: not known to be out of date)
    if (r?.errors?.length) staleHdl(m.generatedFile, f, `it has errors: ${r.errors.map(e => e.replace(`${f}: `, '')).join('; ')}`);
    else if (r) freshHdl(m.generatedFile);
  }
  sayNotLoaded(notLoaded);
  // (in designState.sources too, so that every compile of the project (simulation, checks, RTL views) has them)
  designState.sources = [...designState.sources.filter(s => !s.view), ...designState.viewSources];
  // (a UVM test bench listed without Accellera's library, not read for it, #9327)
  designState.lib = compileForList([...srcs, ...designState.viewSources]);
  // (a project with no drawing, its HDL and its bench alone, #6834: its modules' parts from its HDL, #6839)
  if (!views.length) { try { const ics = circuitPartModules(designState.lib, srcs); setModuleParts(moduleParts(Object.fromEntries(Object.entries(modulesFromLibrary(designState.lib, { sources: Object.fromEntries(srcs.map(s => [s.path, s.text])) })).filter(([n]) => !ics.has(n.toLowerCase()))), { sources: Object.fromEntries(srcs.map(s => [s.path, s.text])), circuits: designState.viewTexts }).defs); } catch { setModuleParts([]); } }
  // open schematics: their palette (Project modules) and module symbols follow the sources
  // (and their Device Primitives the project's part's, #791)
  if (docsState.docs.some(d => d.schEditor)) for (const d of docsState.docs.filter(x => x.schEditor)) schModules(d.path).then(mods => { d.schEditor?.setModules(mods); d.schEditor?.setDevice?.(projectPart()); }).catch(() => {});
  // (open circuits: their Parts panel's modules follow the sources, #6839)
  if (docsState.docs.some(d => d.circuitEditor)) import('./drawings.js').then(m => m.refreshModuleParts()).catch(() => {});
  // module info for editor completion / templates
  const fileOf = new Map();
  for (const p of designState.lib.parsed) for (const u of p.units) if (u.kind === 'module' || u.kind === 'package') fileOf.set(u.name, p);
  // (a circuit's ICs' modules, in its generated HDL, are the circuit's, not the project's: no row, no picker's, #4216)
  designState.partModules = circuitPartModules(designState.lib, designState.sources);
  designState.modules = [...designState.lib.modules.values()].filter(m => !designState.partModules.has(m.name.toLowerCase())).map(m => ({
    name: m.name, lang: m.lang, file: m.archFile || m.file, line: m.loc?.line || 1, kind: m.lang === 'vhdl' ? 'entity' : 'module',
    role: S.project.files.find(f => f.path === m.file)?.role || 'design',
    portList: m.ports.map(p => ({ name: p.name, dir: p.dir, type: typeText(p.type, m.lang) })),
    paramList: m.params.filter(p => !p.local).map(p => p.name),
    ports: m.ports.map(p => `${p.dir.padEnd(5)} ${p.name} : ${typeText(p.type, m.lang)}`).join('\n'),
    mod: m,
  }));
  return designState.lib;
}

// The project's board with the variant (pin overrides) that matches the selected part (core/devices.js, #5092).
export function projectBoard(pj = S.project) {
  return S.devices?.boards ? projectBoardOf(pj, S.devices.boards) : null;
}

export function moduleInfo(name) { return designState.modules.find(m => m.name === name) || designState.modules.find(m => m.name.toLowerCase() === String(name).toLowerCase()); }

// The modules at the root of a view's hierarchy: those of its role no module of it instantiates; in the
// Implementation view the top first, a root even when instantiated (#2877; core/elaborate.js implRoots)
export function viewRoots(sim) {
  const lib = designState.lib;
  if (!lib) return [];
  const visible = name => inView(moduleInfo(name)?.role || 'design', sim);
  return sim ? topCandidates(lib).filter(visible) : implRoots(lib, { top: S.project?.top, visible });
}

// A top-level module the project no longer has (its source removed from the project, #253): the
// top becomes the one root of its view left, else none (core/project-entries.js missingTops, as the MCP's, #4733); true
// when it changed. (Not while a source of the project still declares it, nor a C source's module not made, #2995.)
export async function fixMissingTops() {
  const cMade = name => Object.values(cState.cFailed || {}).some(c => String(c.module || '').toLowerCase() === String(name).toLowerCase());
  const has = name => !!moduleInfo(name) || (designState.sources || []).some(f => declares(f.text, name)) || cMade(name) || notLoadedModules.includes(String(name).toLowerCase());
  const { set, messages } = missingTops(S.project, { has, roots: viewRoots });
  Object.assign(S.project, set);
  for (const m of messages) log(m.text, m.level);
  if (messages.length) { await saveProjectJson(); markStale(); renderHierarchy(); }
  return messages.length > 0;
}

// Static hierarchy (from instances in the source, like ISE's Design view): core/hier-order.js (#7198, for the MCP too)
export { instancesOf };

// ------------------------------------------------------------------ the Design pane: hierarchy panel (web/js/design.js)

// ---- Undo / Redo of the project's commands (web/js/history.js): every menu, context menu and
// command palette command is recorded (what it changes in the project folder and settings); the
// processes (runs, simulations) are not commands that change the project
const NOT_RECORDED = /^(Implement|Generate Programming File|Synthesize|Simulate|Run|Rerun|Re-run|Emulate|Configure Target|Program|Initialize Chain|Check Syntax|View RTL|Analyze|Undo|Redo|Open|Find|Replace(?! in Project)|Go to|Print|Download|Export|Help|About|Check for Updates|Language|Theme|Interface|Zoom|Close|New Project|Open Project|Recent|(?:Cut|Copy|Paste|Delete)$|(?:Rename (?:Input|Output)…|Duplicate Output|Insert (?:Input|Output) (?:Before|After)|Delete (?:Input|Output)|Move (?:Left|Right))$)/;   // (a truth table column's menu: the document's own edits, its Undo's, #5869; Find in Project's Replace in Project a command of the project's, #8602)
const docPath = d => d.path || (/^(file|sch|asm|tt|fsm):/.test(String(d.id || '')) ? String(d.id).replace(/^[a-z]+:/, '') : null);
export const history = createHistory(api, {
  project: () => S.project?.name,
  files: () => filesState.diskTree || filesState.fileTree || [],
  settings: () => { if (!S.project) return null; const pj = { ...S.project }; delete pj.fileTree; return JSON.stringify(pj); },
  flush: () => saveAll({ quiet: true }),
  place: projectsLeft, refused: name => notDone(name),   // (#9938)
  ...sharedUndo(() => S.project?.name),   // (a project shared live with editors: each one's own commands, #5739)
  before: (changed) => confirmDlg('Undo / Redo', `Changed since:\n${changed.slice(0, 12).join('\n')}${changed.length > 12 ? '\n…' : ''}\n\nUndo / Redo anyway (those changes are lost)?`),
  restored: (e, paths) => reopenFiles(paths, reloadProject, e.project),
  // (the toolbar's Undo / Redo follow the stacks as they change: a step moved to the redo stack enables Redo while its
  // Undo still writes and reloads, as Ctrl+Y and Edit ▸ Redo, which queue after it, #9202)
  changed: () => refreshSteps(),
  // (a command's files: their open documents shown what it wrote, #7541)
  converted: (path, char) => uiLog(convertedLine(path, char), 'warn'),   // (a Latin-1 source that a character made UTF-8, #9321)
  notRemoved: (label, path, why) => uiLog(notRemovedLine(label, path, why), 'warn'),   // (by an Undo or a Redo, #10854)
  written: (paths) => import('./docs-written.js').then(m => m.followWritten(paths)),
});
// the open documents of the files `paths` a command wrote: closed (without saving), `between` run (the project read
// again), opened again from the files, the active one in front (Undo / Redo; Design Properties' bench, #6896)
async function reopenFiles(paths, between = async () => {}, of = S.project?.name) {
  const reopen = [], left = () => S.project?.name !== of;   // (another project opened meanwhile: its documents not touched, #9391)
  if (left()) return;
  for (const d of [...docsState.docs]) {
    const p = docPath(d);
    if (p && paths.includes(p)) { if (docsState.active === d) reopen.unshift(p); else reopen.push(p); d.dirty = false; clearTimeout(d._autosave); await closeDoc(d); }
  }
  await between();
  for (const p of reopen.reverse()) if (!left() && (filesState.diskTree || []).includes(p)) await openFile(p).catch(() => {});
}
// the messages of ui.js's menus and of the editors (#3591): lines of the console
setMessageSink((text, level) => (level === 'error' ? logError : level === 'warning' ? logWarning : logInfo)(text));
// (the toolbar's buttons refreshed when a command ends: Undo / Redo follow the project's history at once, #1199)
// (the commands not finished yet counted, a dialog they open on its way: the UI tests wait for it, #5230)
const notDone = name => commandError(String(name).replace(/…$/, ''), 'Not done: another project was opened meanwhile.');
gateHooks({ project: () => S.project?.name ?? null, refused: notDone });
setActionRunner((label, fn, opts) => {
  procState.actions++;
  let r;
  // (a command that replaces or removes files: a version of the project kept first, #5740: web/js/versions.js)
  // (while a project opens: once it is open, web/js/project-gate.js, #9934)
  // (`own`: a save's own command, which the opening waits for: never held by it, nor refused)
  const run = () => (NOT_RECORDED.test(String(label || '')) ? fn() : history.run(label, riskyReason(label) ? async () => { await (await import('./versions.js')).versionBefore(label); return fn(); } : fn, opts));
  try { r = opts?.own ? run() : throughGate(label, run); } catch (e) { procState.actions--; throw e; }
  Promise.resolve(r).finally(() => { procState.actions--; refreshSteps(); }).catch(() => {});
  return r;
});

// Undo / Redo (Edit menu, toolbar, Ctrl+Z / Ctrl+Y outside an editor): the project's last command
// when it is newer than the last edit of the active document, else the document's own undo
// the Language Templates' Device Primitives (#792): an instantiation template of each primitive of the project's family,
// its count on the part in its comment; none for a family without them
function primTemplatesMenu(d, lang) {
  const part = projectPart(), list = primitiveTemplates(part?.family || deviceFamily(S.project?.device), lang, part);
  return { label: 'Device Primitives', disabled: !list.length, submenu: list.map(t => ({ label: t.name, action: () => d.editor.insertText(t.text) })) };
}
// (a read-only document, the HDL generated from a drawing (#1176): none, its Undo / Redo greyed out, #1192)
export const docEditor = d => d && (d.editor ? (d.editor.readOnly?.() ? null : { undo: () => d.editor.exec('undo'), redo: () => d.editor.exec('redo') }) : d.schEditor || d.asmEditor || d.fsmEditor || d.ttEditor || d.petriEditor || d.circuitEditor || d.regsEditor || d.partEditor || d.symEditor || d.pinPlanner || null);
export const undoesProject = () => history.canUndo() && !(docsState.active?._editedAt > history.lastAt() && docEditor(docsState.active));
export const redoesProject = () => history.canRedo() && !(docsState.active?._editedAt > history.redoAt() && docEditor(docsState.active));
export async function projectUndo() {
  const e = await history.undo();
  if (e) appLog(`Undo: ${e.label}.`, 'ok');   // (in the interface's language, #5254)
  refreshSteps();
}
export async function projectRedo() {
  const e = await history.redo();
  if (e) appLog(`Redo: ${e.label}.`, 'ok');
  refreshSteps();
}
export const undoAny = () => (undoesProject() ? projectUndo() : docEditor(docsState.active)?.undo());
export const redoAny = () => (redoesProject() ? projectRedo() : docEditor(docsState.active)?.redo());

// Cut / Copy / Paste / Delete (Edit menu, toolbar, #677): the active editor's. A text editor's selection through
// the app's clipboard (web/js/clipboard.js); a drawing editor's by its own copy / paste (its selection, pasted
// with fresh names)
const textClip = ed => {
  const ro = () => !!ed.view?.state.readOnly;
  const done = () => ed.focus();
  return {
    canCopy: () => ed.somethingSelected(), canDelete: () => !ro() && ed.somethingSelected(), canPaste: () => !ro() && canPasteText(),
    copy() { if (ed.somethingSelected()) writeClip('text', ed.getSelection()); done(); },
    cut() { if (!ed.somethingSelected() || ro()) return; writeClip('text', ed.getSelection()); ed.replaceSelection(''); done(); },
    async paste() { const t = await readClip('text'); if (t != null && !ro()) ed.replaceSelection(t); done(); },
    deleteSelection() { if (!ro()) ed.replaceSelection(''); done(); },
  };
};
// a text field in focus (a drawing's name, an expression, a property): its own selection
const fieldClip = el => {
  const ro = () => el.readOnly || el.disabled;
  const any = () => el.selectionEnd > el.selectionStart;
  const put = t => { el.setRangeText(t, el.selectionStart, el.selectionEnd, 'end'); el.dispatchEvent(new Event('input', { bubbles: true })); el.focus(); };
  return {
    canCopy: any, canDelete: () => !ro() && any(), canPaste: () => !ro() && canPasteText(),
    copy() { if (any()) writeClip('text', el.value.slice(el.selectionStart, el.selectionEnd)); el.focus(); },
    cut() { if (!any() || ro()) return; writeClip('text', el.value.slice(el.selectionStart, el.selectionEnd)); put(''); },
    async paste() { const t = await readClip('text'); if (t != null && !ro()) put(el.tagName === 'INPUT' ? t.replace(/\r?\n/g, ' ') : t); },
    deleteSelection() { if (!ro()) put(''); },
  };
};
const focusedField = () => {
  const el = document.activeElement;
  return el && !el.closest('.cm-editor, .dlg-overlay') && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && /^(text|search|url|)$/i.test(el.getAttribute('type') || ''))) ? el : null;
};
const clipEditor = d => {
  const f = focusedField();
  if (f) return fieldClip(f);
  if (!d) return null;
  if (d.editor) return textClip(d.editor);
  const x = d.schEditor || d.asmEditor || d.fsmEditor || d.ttEditor || d.petriEditor || d.circuitEditor;
  return x?.copy ? x : null;
};
export const canCopyAny = () => !!clipEditor(docsState.active)?.canCopy();
export const canPasteAny = () => !!clipEditor(docsState.active)?.canPaste();
export const canDeleteAny = () => { const c = clipEditor(docsState.active); return !!c && !!(c.canDelete ? c.canDelete() : c.canCopy()); };
export const cutAny = () => clipEditor(docsState.active)?.cut();
export const copyAny = () => clipEditor(docsState.active)?.copy();
export const pasteAny = () => clipEditor(docsState.active)?.paste();
export const deleteAny = () => clipEditor(docsState.active)?.deleteSelection();

// put a file of the project folder (back) into the project
/** Add to Project of `file`: false when refused, else the HDL file of a drawing added back with it (#7530), or null. */
export function addToProject(file) { return serialOp(() => addNow(file)); }
async function addNow(file) {
  // (a kind its place does not take, #7863)
  if (await (await import('./source-guard-ui.js')).refusedAt('Add to Project', file)) return false;
  // (a drawing: its HDL file with it, as Remove from Project took them both, #7530)
  const text = /\.json$/i.test(file) ? await api.readFile(S.project.name, file).catch(() => null) : null;
  const hdl = text == null ? null : drawnHdlOf(S.project, file, text, filesState.diskTree || []);
  addEntry(S.project, file, { hdl });   // (core/project-entries.js, as the MCP's add_to_project, #4733)
  await saveProjectJson();
  await reloadProject();
  return hdl;
}

// ------------------------------------------------------------------ processes panel, Check Syntax, process status (web/js/processes.js)

// ------------------------------------------------------------------ implementation (web/js/implement.js)

// ------------------------------------------------------------------ documents
function docTab(doc) {
  const tab = h('div', { class: 'tab', role: 'tab', 'aria-selected': 'false', title: tabTip(doc), tabindex: '0' }, icon(doc.icon || 'file'), h('span', { class: 'tlabel', ...(doc.path && { 'data-no-i18n': '' }) }, doc.title),   // a file's name: not translated (#4705)
    h('span', { class: 'tclose', title: 'Close', 'aria-hidden': 'true' }, '✕'));
  tab.addEventListener('mousedown', e => { if (e.button === 0 && !e.target.closest('.tclose')) activateDoc(doc); });
  tab.querySelector('.tclose').addEventListener('click', e => { e.stopPropagation(); closeDoc(doc); });
  tab.addEventListener('auxclick', e => { if (e.button === 1) closeDoc(doc); });
  tab.addEventListener('contextmenu', e => {
    e.preventDefault();
    popupMenu([
      { label: 'Close', action: () => closeDoc(doc) },
      { label: 'Close Others', action: () => docsState.docs.filter(d => d !== doc).forEach(closeDoc) },
      { label: 'Close All', action: () => [...docsState.docs].forEach(closeDoc) },
      ...splitItems(doc),   // (two documents side by side, #1619)
      // (a text file in the user's editor, at the cursor's line, #4017)
      ...docEditorItems(doc),
    ], e.clientX, e.clientY);
  });
  longPressMenu(tab);
  return tab;
}

export function findDoc(id) { return docsState.docs.find(d => d.id === id); }

// doc: { id, title, icon, create(el) -> controller }, controller: { onActivate, save, destroy, editor }
// (a diagram editor fits its view once, when its canvas first has a size, never on activation: the
// view is the user's, and a late fit moved the drawing under the pointer, #233, #244)
export function openDoc(spec) {
  let doc = findDoc(spec.id);
  if (doc) { activateDoc(doc, spec); return doc; }
  doc = { ...spec, el: h('div', { class: 'doc' }), project: S.project?.name };
  // the user's own actions in the document (Edit ▸ Undo: was the last change an edit of theirs?)
  for (const ev of ['keydown', 'pointerdown', 'input', 'paste', 'drop']) doc.el.addEventListener(ev, () => { doc._userAt = Date.now(); }, true);
  $('workspace').append(doc.el);
  doc.tab = docTab(doc);
  $('doc-tabs').append(doc.tab);
  docsState.docs.push(doc);
  activateDoc(doc, spec);
  Object.assign(doc, spec.create(doc.el, doc) || {});
  doc.onActivate?.();
  refreshSteps();   // (its editor made: the toolbar's Undo / Redo follow it at once, not at the next click or second, #2589)
  saveViewState();
  dispatchEvent(new CustomEvent('silinx:doc-opened', { detail: doc }));   // (its file changed while it was opening: web/js/project-watch.js, #10113)
  return doc;
}

// background: opened with the project, not by the user
export function activateDoc(doc, { background = false } = {}) {
  docsState.active = doc;
  for (const d of docsState.docs) { d.el.hidden = d !== doc; d.tab.classList.toggle('active', d === doc); d.tab.setAttribute('aria-selected', String(d === doc)); }
  placeSplit(doc);   // (on its side, the other side's document shown beside it, #1619, #1652)
  // (its tab in sight in a full strip, once the Tasks layout and the split have placed it: web/js/tab-sight.js, #3304)
  tabInSight();
  doc.onActivate?.();
  saveViewState();
  refreshSteps();   // (the toolbar's buttons follow the document in front, #2589)
  // (said, for the Tasks layout to bring its task forward, also when it was in front already behind another task: #1191)
  dispatchEvent(new CustomEvent('silinx:doc-activated', { detail: { doc, background } }));
}

// Editing always saves: a document with changes is written ~0.8 s after the last edit.
// user (the text editor says it, #534): true, the change is the user's own in the editor; false, written
// by the application; undefined (the other editors), judged by the timing below.
export function setDirty(doc, dirty, { user } = {}) {
  if (following()) dirty = false;   // (a project followed, #3181: read only, nothing of it saved)
  doc.dirty = dirty;
  // (an edit of the user: a change right after their action in the document, while no command,
  // Undo or Redo writes; a document opened or updated by a command is not edited by the user. The text
  // editor knows: typing while a command's tail still runs after its Rename is the user's edit, #534)
  if (dirty) { if (user === true || (user === undefined && !history.busy() && Date.now() - (doc._userAt || 0) < 2000)) doc._editedAt = Date.now(); doc._edits = (doc._edits || 0) + 1; }   // (Edit ▸ Undo: the last action was an edit or a removal?)
  doc.tab.classList.toggle('dirty', dirty);
  clearTimeout(doc._autosave);
  if (dirty && doc.save) doc._autosave = setTimeout(() => flushDoc(doc, { auto: true }), 800);
}
// opts: auto, the autosave's; user, Ctrl+S; keep, the editor's version chosen over the disk's (a bench's save, #9296)
export async function flushDoc(doc, opts) {
  clearTimeout(doc._autosave);
  // one save at a time per document: two at once could reach the server in the wrong order (its whole flush awaited, its
  // work after the save too: its save's promise, already resolved, awaited again and again starved the page, #6686)
  while (doc._flush) await doc._flush;
  if (!doc.dirty || !doc.save) return true;
  // never write a document into another project (e.g. a retry after the project was switched)
  if (doc.project && S.project?.name !== doc.project) return false;
  if (doc._diskHeld) return false;   // (its file changed outside, told and not shown or asked yet: web/js/project-watch.js, #9301)
  const edits = doc._edits;
  let flushed;
  doc._flush = new Promise((r) => { flushed = r; });
  try {
    doc._saving = history.unrecorded(() => doc.save(opts));
    // (a save refused, said already: nothing written, nothing after it, #6686: a bench changed meanwhile, its If-Match; still
    // to save: closing asks, a process does not start, #9296; not tried again by itself)
    if ((await doc._saving)?.refused) return false;
    if (doc._saveFailed) { doc._saveFailed = false; uiLog(`${doc.path || doc.title} saved.`, 'ok'); }
    // edited while it was being saved (the save marked it clean): those edits are saved next
    if (doc._edits !== edits) setDirty(doc, true);
    dispatchEvent(new CustomEvent('silinx:doc-saved', { detail: { doc } }));   // (I/O Pin Planning follows its file's editor, #5788)
    // a drawn source without an HDL file: its module follows (#177), and it gets its HDL file as soon
    // as it has no errors (#207)
    const vp = docPath(doc);
    if (isLabFile(vp) && S.project) import('./lab-view.js').then(m => m.labFileSaved(vp)).catch(() => {});   // (a guided lab checked as it is edited, #3179)
    if (vp && /\.(sch|asm|tt|bool|fsm|pn|circ|regs)\.json$/.test(vp) && !designState.schOwners?.[vp] && S.project) {
      try {
        designState.viewTexts = { ...(designState.viewTexts || {}), [vp]: await api.readFile(S.project.name, vp) };
        await circuitsReady();   // (the text saved: a bench's first chip, #9987)
        compileProject();
        if (await adoptDrawnHdl()) { await reloadProject(false); markStale(); } else { await drawnHdlClashes(); renderHierarchy(); }
      } catch { /* read later */ }
    }
  } catch (e) {
    // keep the changes and retry; report once until it works again
    // (its file changed outside, #9301: told at the same time, the question which to keep coming)
    if (!doc._saveFailed && !doc._diskHeld) uiLog(`ERROR: cannot save ${doc.path || doc.title}: ${e.message}. Your changes are kept and saved as soon as it is possible again.`, 'err');
    doc._saveFailed = true;
    doc.dirty = true; doc.tab.classList.add('dirty');
    clearTimeout(doc._autosave);
    doc._autosave = setTimeout(() => flushDoc(doc, opts), 3000);
    return false;
  } finally { doc._saving = null; doc._flush = null; flushed(); }
  return true;
}

export async function closeDoc(doc, { saved = null } = {}) {   // (`saved`: whether it was, when it was saved just now)
  if (!(saved ?? await flushDoc(doc)) && doc.dirty && !await confirmDlg('Close', `${doc.path || doc.title} could not be saved. Close it and lose the unsaved changes?`)) return false;
  clearTimeout(doc._autosave);
  doc.closed = true;
  doc.destroy?.();
  doc.el.remove(); doc.tab.remove();
  docsState.docs = docsState.docs.filter(d => d !== doc);
  const other = splitClosed(doc);   // (its side's next document in front, #1619, #1652)
  if (docsState.active === doc) { const last = other || docsState.docs[docsState.docs.length - 1]; if (last) activateDoc(last); else docsState.active = null; }
  saveViewState();
  return true;
}

// ---- where the user was (#160, #163): web/js/view-state.js (#2886: moved as it was)
export { closeAllDocs, restoreViewState, saveViewState } from './view-state.js';
export function closeDocByPath(path) { for (const d of [...docsState.docs]) if (d.path === path) { d.dirty = false; closeDoc(d); } }

// ---- HDL / text editor
// (no task of its own since #8545: one task, Design, its documents every one; Simulate's from the Simulation tree before,
// #1332)
export async function openFile(path, line, col) {
  if (!S.project) return;
  if (path.endsWith('.asm.json')) return openAsm(path);
  if (path.endsWith('.sch.json')) return openSch(path);
  if (/\.(tt|bool)\.json$/.test(path)) return openTt(path);
  if (path.endsWith('.fsm.json')) return openFsm(path);
  if (path.endsWith('.pn.json')) return openPetri(path);
  if (path.endsWith('.circ.json')) return (await import('./drawings.js')).openCircuit(path);   // (a digital circuit, #3897)
  // (a System document of before, not migrated onto a bench, #6678: a text file, the console saying why)
  if (path.endsWith('.sys.json') && !findDoc(`file:${path}`)) import('./bench-doc-note.js').then(m => m.noteSystemDoc(path));
  if (path.endsWith('.regs.json')) return (await import('./drawings-regs.js')).openRegs(path);   // (a System's register map, #5288)
  if (/\.sym\.json$/i.test(path)) return (await import('./symbol-doc.js')).openSymbol(path);   // (a module's symbol, #3755)
  if (/\.silinx-part\.json$/i.test(path)) return (await import('./part-doc.js')).openPart(path);   // (a part package, the Part editor, #6394)
  if (path.endsWith('.exercise.json')) return (await import('./exercise-view.js')).openExercise(path);   // (#3192)
  if (/(^|\/)([^/]+\.)?grades\.json$/i.test(path)) return (await import('./grade-results-view.js')).openResultsFile(path);   // (a class's results, #3864)
  const id = `file:${path}`;
  let doc = findDoc(id);
  const fresh = !doc;
  if (!doc) {
    const pj = S.project.name;
    let text;
    try { text = await api.readFile(pj, path); }
    catch (e) { logError(`cannot open ${path}: ${e.message}`); return; }
    // (the editor, CodeMirror, loaded when a text file is first opened, not at the page's start: #5093; Rename Symbol with it, #10526)
    const [{ createEditor, viewMenu, tryButton, tryHdlButton }] = await Promise.all([import('./editor.js'), import('./refactor.js')]);
    if (S.project?.name !== pj) return;   // another project opened during the read (or the editor's load): not its file (#1231)
    // (an assembly program, a JSON or TOML file: checked as it is typed, by its own checker, #6465, #6475)
    const own = await ownChecker(path);
    let consTarget = null;   // (a System's FPGA node's constraints file's target, #6476: liveUcf's)
    // (its Language Templates: an HDL's and Silinx HLS's, else its own: a processor's C and assembly, Python, constraints…,
    // core/source-templates.js, #6532)
    const cpuNow = cpuOf(path), hdlTemplates = !/\.ucf$/i.test(path) && !cpuNow ? snippetsFor(/\.(vhd|vhdl)$/i.test(path) ? 'vhdl' : /\.(v|vh|sv)$/i.test(path) ? 'verilog' : isC(path) ? 'c' : '', path) : null;
    const templates = hdlTemplates ?? (await import('/core/source-templates.js')).templatesOf(path, cpuOfFile(path), mcuOfFile(path));
    const cpu = cpuOf(path), lang = /\.(vhd|vhdl)$/i.test(path) ? 'vhdl' : /\.(v|vh|sv)$/i.test(path) ? 'verilog' : isConstraintsFile(path) ? 'ucf' : isC(path) || cpu ? 'c' : 'text';   // (ucf: every family's constraints file, its check, #6475; c: Silinx HLS, #1524; C++ too, #1590; a processor's C, its own checks, #6127)
    doc = openDoc({
      id, path, title: path.split('/').pop(), tooltip: path, icon: /\.ucf$/i.test(path) ? 'ucf' : (await import('./file-kind-icons.js')).fileKind(path).icon,   // (its kind's, #6126)
      create(el, d) {
        // the HDL generated from a drawing is read-only: the drawing is the base, edited instead (#1176)
        // (on a phone, #5121: read only, the phone's notice; a generated or followed file's own notice instead)
        const phone = designState.hdlToSch?.[path] || following() ? null : phoneNotice();
        const generated = () => !!designState.hdlToSch?.[path] || (following() && !editsHere(path)) || !!phone;   // (a project followed, #3181: read only too, but an editor's text files, #3182)
        const tplBtn = h('button', { class: 'btn', style: { minWidth: '0' }, title: 'Language Templates' }, 'Templates ▾');
        // (no Undo / Redo, the main toolbar's; no path, the tab's tip: #2514)
        const editing = [];
        const bar = h('div', { class: 'editor-bar' },
          h('button', { class: 'tb-btn', title: 'Find (Ctrl+F)', html: icons.find, onclick: () => d.editor.exec('findToggle') }),   // (again: closed, #1328)
          templates ? tplBtn : null,   // (C / C++ too, #1855; HLS's: not a processor's; every language's own, #6532)
          ...(lang === 'c' && !cpu ? cRunButtons(path) : []),   // (C Simulation, C/RTL Co-simulation: #1528; HLS's)
          cpuOfFile(path) ? tryButton(d, el, path, cpuOfFile(path)) : lang === 'vhdl' || lang === 'verilog' ? tryHdlButton(path, () => d.editor.getCursor().line + 1) : null,   // (a processor's assembly routine tried, #6577; a sketch's C function, #6592; an MSP430's .S, #7432; an HDL module, #9243)
          (lang === 'vhdl' || lang === 'verilog' || lang === 'ucf' || lang === 'c' || own || isLabFile(path)) ? h('button', { class: 'btn', style: { minWidth: '0' }, title: 'Check Syntax of this file',   // (a guided lab's: #3179)
            onclick: () => (lang === 'ucf' ? constraintsTargetOf(path).then(t => checkUcfFile(path, t ? { target: t } : {})) : isLabFile(path) ? import('./lab-view.js').then(m => m.checkLabFile(path)) : checkFileSyntax(path)) }, h('span', { class: 'ico-inline', html: icons.ok }), ' Check Syntax') : null,
          syncBanner(path), followNotice(path), phone);
        editing.push(tplBtn);
        const hdlLang = lang === 'vhdl' || lang === 'verilog';
        tplBtn.addEventListener('click', e => {
          const r = tplBtn.getBoundingClientRect();
          popupMenu([
            ...templates.map(s => ({ label: s.name, action: () => d.editor.insertText(s.text) })),
            hdlLang ? '-' : null,
            hdlLang ? primTemplatesMenu(d, lang) : null,
            hdlLang ? { label: 'Instantiate module', submenu: designState.modules.filter(m => m.file !== path).map(m => ({ label: m.name, action: () => d.editor.insertText(instTemplate(m, lang) + '$0') })) } : null,
          ], r.left, r.bottom);
        });
        const host = h('div', { class: 'editor-host' });
        el.append(bar, host);
        d.editor = createEditor(host, {
          text, lang, path, cpu: cpuOfFile(path), mcu: mcuOfFile(path), readOnly: generated(), breakpoints: debuggable(path), check: cpu ? (t) => cpuDiagnostics(path, t, cpu) : own && !own.async ? (t) => own.check(t) : null,   // (cpu: its processor's, its assembly's language, #6407)
          project: () => ({ modules: designState.modules, constraints: lang === 'ucf' ? constraintsData(consTarget) : null, files: filesState.fileTree || [], read: (f) => api.readFile(S.project.name, f) }),   // (a constraints file's words, #6512; files, read: Go to Definition's, #6518)
          onChange: (info) => { setDirty(d, !d.editor.isClean(), info); if (lang === 'ucf') liveUcf(); else if (lang === 'vhdl' || lang === 'verilog') liveHdl(); else if (own?.async) liveOwn(); },
          onSave: () => flushDoc(d),
          onGotoDefinition: ({ file, line: ln }) => openFile(file, ln),
          onCursor: (l, c) => { clearTimeout(d.cursorTimer); d.cursorTimer = setTimeout(() => keepCursor(S.project?.name, path, { line: l - 1, ch: c - 1 }), 300); },
          onRename: () => renameSymbolIn(d, lang, path),
          onFix: () => recheckFile(path),
        });
        el.append(d.editor.status);   // (its status line: the line and column, the language, #2763)
        // (its ⋮ menu: indentation, whitespace, guides, wrapping, #6426; after its tools, before its notices, the read-only
        // notice its bar's last element as in every toolbar, the ⋮ drawn at its right end by the CSS, #6524)
        const tools = [...bar.children].filter(e => e.tagName === 'BUTTON'), more = viewMenu(d.editor).el;
        editing.push(more.querySelector('[data-format]'));   // (Format Document: hidden on a read-only file, #6536)
        if (tools.length) tools.at(-1).after(more); else bar.prepend(more);
        if (path === 'build/open/timing.txt' || path === `build/${S.project?.top}.twr` || path === `build/${S.project?.top}_timing.rpt`) d.paths = import('./timing-paths.js').then(m => m.mountTimingPaths(d, el, host));   // (its Paths panel, #3178: ISE's and Vivado's too)
        d.editor.setDiagnostics(procState.diags.filter(x => x.file === path));
        let ucfTimer = null;
        // (a System's FPGA node's file: its node's top, board and device, as Check Constraints checks it, #6476)
        const liveUcf = () => { clearTimeout(ucfTimer); ucfTimer = setTimeout(async () => { consTarget = await constraintsTargetOf(path); if (d.editor) d.editor.setDiagnostics(await ucfDiagnostics(d.editor.getValue(), path, consTarget)); }, 400); };
        if (lang === 'ucf') liveUcf();
        // (a Python program's: its checker asynchronous, MicroPython's compiler, #6479; none where it cannot be loaded)
        let ownTimer = null;
        const liveOwn = () => { clearTimeout(ownTimer); ownTimer = setTimeout(async () => { const ds = d.editor && await own.check(d.editor.getValue()); if (ds && d.editor) d.editor.setDiagnostics(ds); }, 400); };
        if (own?.async) liveOwn();
        // HDL: full check (parse + elaboration against the rest of the project) as you type
        let hdlTimer = null;
        const liveHdl = () => {
          clearTimeout(hdlTimer);
          hdlTimer = setTimeout(async () => {   // (in a Web Worker, #4773: null, a newer check asked meanwhile)
            if (!d.editor || !S.project) return;
            try { const ds = await liveHdlDiagnostics(path, d.editor.getValue()); if (ds && d.editor) d.editor.setDiagnostics(ds.filter(x => x.file === path)); } catch { /* keep the parser markers */ }
          }, 600);
        };
        if (lang === 'vhdl' || lang === 'verilog') liveHdl();
        d.liveCheck = lang === 'ucf' ? liveUcf : (lang === 'vhdl' || lang === 'verilog') ? liveHdl : own?.async ? liveOwn : null;
        // (a file linked to a drawing, or no longer, while open: read-only or editable again, after a reload)
        d.applyReadOnly = () => {
          const ro = generated();
          d.editor.setReadOnly(ro);
          for (const b of editing) b.hidden = ro;
          refreshSyncBanner(path);
        };
        d.applyReadOnly();
        const ed = d.editor;
        ed.view.dom.addEventListener('contextmenu', e => {
          e.preventDefault();
          const hdl = lang === 'vhdl' || lang === 'verilog';
          const hasSel = ed.somethingSelected(), clip = textClip(ed);
          const sch = designState.hdlToSch?.[path];
          const at = ed.posAt(e.clientX, e.clientY);
          const edit = hdl && !sch;   // (the HDL generated from a drawing: read-only, #1176)
          popupMenu([
            sch ? null : { label: 'Undo', action: () => ed.exec('undo'), disabled: !ed.historySize().undo },
            sch ? null : { label: 'Redo', action: () => ed.exec('redo'), disabled: !ed.historySize().redo },
            sch ? null : '-',
            // (through the app's clipboard, as Edit ▸ Cut / Copy / Paste: a read-only file's copy pasted elsewhere, #5732)
            sch ? null : { label: 'Cut', action: () => clip.cut(), disabled: !clip.canDelete() },
            { label: 'Copy', action: () => clip.copy(), disabled: !hasSel },
            sch ? null : { label: 'Paste', action: () => clip.paste(), disabled: !clip.canPaste() },
            { label: 'Select All', action: () => ed.exec('selectAll') },
            '-',
            edit || (!sch && ed.view.state.languageDataAt('commentTokens', 0).length) ? { label: 'Toggle Comment', action: () => ed.exec('toggleComment') } : null,   // (every language with comments, #6407)
            { label: 'Find…', action: () => ed.exec('findPersistent') },
            sch || ed.readOnly() ? null : { label: 'Format Document', shortcut: 'Shift+Alt+F', action: () => ed.exec('formatDocument') },   // (#6536)
            // (C's, an assembly's, Python's, #6518)
            ed.symbols ? { label: 'Go to Definition', shortcut: 'F12', action: () => { ed.setCursor(at); ed.exec('gotoDefinition'); } } : null,
            ed.symbols ? { label: 'Go to Symbol…', shortcut: 'Ctrl+Shift+O', action: () => ed.exec('goToSymbol') } : null,
            edit ? { label: 'Rename Symbol…', shortcut: 'F2', action: () => { if (!hasSel) ed.setCursor(at); renameSymbolIn(d, lang, path); } } : null,
            edit ? { label: 'Quick Fix…', shortcut: 'Ctrl+.', action: () => { ed.setCursor(at); d.editor.showFixMenu(at.line); }, disabled: !d.editor.fixesOnLine(at.line).length } : null,
            edit ? '-' : null,
            templates && !sch ? { label: 'Language Templates', submenu: templates.map(sn => ({ label: sn.name, action: () => d.editor.insertText(sn.text) })) } : null,   // (every language's own, #6532)
            edit ? primTemplatesMenu(d, lang) : null,
            edit ? { label: 'Instantiate module', submenu: designState.modules.filter(m => m.file !== path).map(m => ({ label: m.name, action: () => d.editor.insertText(instTemplate(m, lang) + '$0') })) } : null,
            hdl ? '-' : null,
            hdl ? { label: 'Check Syntax', action: () => checkFileSyntax(path) } : null,
            lang === 'c' ? { label: 'Check Syntax', action: () => checkFileSyntax(path) } : null,   // (Silinx HLS, #1524)
            ...(ed.readOnly() ? [] : functionMoves(path, ed.getValue(), at.line + 1)),   // (a Zynq's PS program's function, #9246)
            lang === 'ucf' ? '-' : null,
            lang === 'ucf' ? { label: 'Check Syntax', action: () => constraintsTargetOf(path).then(t => checkUcfFile(path, t ? { target: t } : {})) } : null,
            lang === 'ucf' ? { label: 'I/O Pin Planning', action: () => openPinPlanner() } : null,
            sch ? { label: `Open ${viewTitle(sch)}`, action: () => openView(sch) } : null,
          ].filter(Boolean), e.clientX, e.clientY);
        });
        longPressMenu(ed.view.dom, { select: true });
        return {
          lang,
          onActivate: () => setTimeout(() => d.editor?.refresh(), 0),
          save: async (opts) => {
            // (the HDL generated from a drawing is written by the drawing only, #1176)
            if (generated()) { setDirty(d, false); return; }
            const text = d.editor.getValue();
            // (over the text the editor had only, #9328; else the question which to keep comes)
            if (!await (await import('./docs-written.js')).saveText(d, path, text, opts)) return { refused: true };
            // (only the text written is clean: an edit made meanwhile is saved next, see flushDoc)
            if (d.editor.getValue() === text) d.editor.markClean();
            setDirty(d, false);
            const src = designState.sources.find(s => s.path === path && !s.view);
            if (isC(path)) designState.viewTexts[path] = text; else if (src) src.text = text;   // (a C source: its HDL made again, #1531)
            else await reloadProject(false);
            await refreshBlackboxes(path);   // (an RTL blackbox's module or C model: the C sources' HDL made with it, #2342)
            await circuitsReady();
            compileProject(); renderHierarchy(); markStale();
            // the other open editors depend on this file (ports, instances): check them again
            for (const od of docsState.docs) if (od !== d) od.liveCheck?.();
          },
          destroy: () => d.editor.destroy(),
        };
      },
    });
  } else activateDoc(doc);
  // (opened again, no line asked for: where its cursor was, #1299)
  const kept = fresh && !line && doc?.editor && keptCursor(S.project.name, path);
  if (kept) setTimeout(() => { try { doc.editor?.setCursor(kept); } catch { /* the file is shorter now */ } }, 30);
  if (line) {
    // jump once the editor is laid out, unless the user has already moved the cursor (a delayed
    // timer, e.g. in a background tab, must not pull the cursor away from where they type)
    const ed = doc.editor, at = ed && JSON.stringify(ed.getCursor());
    setTimeout(() => { if (!ed || JSON.stringify(ed.getCursor()) === at) doc.editor?.gotoLine(line, col); }, 30);
  }
  return doc;
}

// ------------------------------------------------------------------ viewers: schematics, SSim, Board Emulator (web/js/viewers.js)

// ------------------------------------------------------------------ drawings and their HDL (web/js/drawings.js)

// ------------------------------------------------------------------ renaming: Rename Symbol, rename a source (web/js/rename.js)

// ---- summary, pin planner, impact, View Implemented Design (FPGA) (web/js/impl-views.js)
export { openFpgaView, openImpact, openPinPlanner, openSummary, refreshSummary, syncFpgaView };

// ------------------------------------------------------------------ left pages
export function showLeftPage(page, { save = true } = {}) {
  if (page === 'teaching' && !teachingOn()) page = S.project ? 'design' : 'start';   // (a release: no Teaching tab, #10119)
  if (page === 'start' && S.project) page = 'design';   // (no Start page with a project open, #8874, #8936)
  const was = panes.leftPage;
  panes.leftPage = page;
  if (save) saveViewState();   // (not while a project opens: its kept view not yet read, #5284)
  document.querySelectorAll('#left-tabs .tab').forEach(t => t.classList.toggle('active', t.dataset.page === page));
  // (the Implementation tab, #8388: the Design page's Processes, the top's, web/js/tasks-impl.js)
  const shown = page === 'impl' ? 'design' : page;
  document.querySelectorAll('.left-page').forEach(p => { p.hidden = p.dataset.page !== shown; });
  $('left').dataset.page = page;
  if ((was === 'impl') !== (page === 'impl')) renderProcesses();
  if (page === 'start') renderStartPage();
  if (page === 'teaching') renderTeachingPage();
  if (page === 'collab') collabPage();
}
// a project just opened, its left page: the tab the user clicked meanwhile (#9915), else the Design page
// (its opening failed and none is open: the Start page, #9934)
export const showOpenedPage = (opts) => showLeftPage(!S.project ? 'start' : panes.leftChosen || 'design', opts);

// the Collaboration tab's module (#7728: 18 modules, git's and live sharing's, not the first screen's): loaded as the
// app starts, its tab shown or hidden and its page drawn once it is in, then as before (its own events)
let collabTab = null;
const collabPage = () => (collabTab ??= import('./collab-tab.js')).then(m => m.renderCollabPage());

import { renderFilesPage, moveFolder, dropFolder } from './files-page.js';
import { trustedHtml } from '../../core/trusted-types.js';
export { renderFilesPage, moveFolder, dropFolder };   // (moved, #6281)

// ------------------------------------------------------------------ menus & toolbar (web/js/menus.js)

// ------------------------------------------------------------------ browser edition: where projects are kept
// the Simulation view with module `mod` selected (e.g. a test bench just created): Simulate runs it
function showInSim(mod) {
  setView('sim');
  // (the test bench Simulate's, the one it runs, #1161)
  const m = designState.modules.find(x => x.name === mod);
  if (m) select({ type: 'module', module: mod, file: m.file });   // (its processes: the Simulation view's)
  return setTop(mod, true);
}

export function setView(v) {
  designState.view = v;
  panes.selKey = null;
  renderHierarchy();
  renderProcesses();
  saveViewState();
}

// ------------------------------------------------------------------ boot
async function boot() {
  applyPrefs();
  startI18n();
  // the site's page: installable as an app, kept for offline use (#1051)
  if (globalThis.SILINX_STANDALONE) registerServiceWorker();
  document.querySelectorAll('.ico-inline[data-icon]').forEach(e => { const ico = e.dataset.icon; e.innerHTML = trustedHtml(icons[ico] || ''); });
  // (a class followed, #9238: a page of its own, with no project: nothing else of the start-up)
  if (location.hash === '#class') { (await import('./collab-class-page.js')).startClass(); return; }
  setupMenus();
  setupToolbar();
  mountPhoneToolbar();   // (a phone: the tools it is for, the others in a menu, #5121)
  fitPhoneMenus();
  mountSplit();   // (the Split button, #1652)
  // (its width the narrow screen's CSS reads too, --left-w: the one side panel's, #1463, #8545)
  const leftW = (w) => { if (w) document.documentElement.style.setProperty('--left-w', typeof w === 'number' ? `${w}px` : w); };
  splitter($('v-split'), $('left'), { ...LEFT_SPLIT, onSize: leftW, step: 10, title: 'Drag to resize the panel (← → with the keyboard)' });
  leftW($('left').style.width);
  splitter($('h-split'), $('console-wrap'), { dir: 'v', min: 60, max: 700, invert: true, storageKey: 'xl.consoleH', step: 10, title: 'Drag to resize the panel (↑ ↓ with the keyboard)' });
  showTeachingTab();   // (the development build's alone, #10119)
  initLeftTabs();
  initPhone();   // (a phone: one pane at a time, #5121)
  document.querySelectorAll('#left-tabs .tab').forEach(t => t.addEventListener('click', () => { panes.leftChosen = t.dataset.page; showLeftPage(t.dataset.page); }));
  // (no project, the Start tab alone: its page only; a project opened brings the others back on the one last chosen, #4257,
  // #4322, the Design page by default: no Start tab with a project, #8874, #8936)
  addEventListener('silinx:project-opened', () => { if (panes.leftPage === 'start') showLeftPage(panes.leftChosen && panes.leftChosen !== 'start' ? panes.leftChosen : 'design'); });
  // (the Teaching page's commands of a project enabled or disabled with it, #3533)
  for (const ev of ['silinx:project-opened', 'silinx:project-closed']) addEventListener(ev, () => renderTeachingPage());
  document.querySelectorAll('#console-tabs .tab').forEach(t => t.addEventListener('click', () => showConsolePage(t.dataset.page)));
  // Clear: the console and the Warnings and Errors tabs, their counts too (#302; the editors' marks stay,
  // checked again at the next edit)
  $('console-clear').addEventListener('click', clearConsole);
  // Silinx interface: header search / settings / project, keyboard access to the activity bar
  const mac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  for (const k of [$('palette-kbd'), ...document.querySelectorAll('.pal-key')]) k.textContent = mac ? '⌘ K' : 'Ctrl K';
  $('palette-btn').addEventListener('click', () => showPalette());
  $('settings-btn').addEventListener('click', e => { const r = e.currentTarget.getBoundingClientRect(); popupMenu(settingsItems(), r.right, r.bottom + 4); });   // (#1314)
  document.querySelectorAll('#left-tabs .tab, #console-tabs .tab').forEach(t => t.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); t.click(); } }));
  initTasks(app);   // the Tasks interface's switchers and bar (built in every interface, shown in that one: #804)
  // (the toolbar's steps follow what changes them: a click, a key, the focus, a document, a project, a process's state;
  // no polling, which wrote their labels again every second, #4764)
  for (const ev of ['click', 'keyup', 'focusin']) addEventListener(ev, () => setTimeout(refreshSteps), true);
  for (const ev of ['silinx:doc-activated', 'silinx:project-opened', 'silinx:project-closed', 'silinx:processes-drawn']) addEventListener(ev, () => setTimeout(refreshSteps));
  addEventListener('keydown', e => {
    // Ctrl/Cmd+K, Ctrl/Cmd+Shift+P: the command palette (not while a dialog is open)
    if ((e.metaKey || e.ctrlKey) && !e.altKey && ((e.key === 'k' || e.key === 'K') && !e.shiftKey || (e.shiftKey && (e.key === 'p' || e.key === 'P')))
      && !document.querySelector('.dlg-overlay')) { e.preventDefault(); showPalette(); return; }
    // Ctrl/Cmd+Shift+F: Find in Project (#1430)
    if ((e.metaKey || e.ctrlKey) && e.shiftKey && !e.altKey && (e.key === 'f' || e.key === 'F') && S.project && !document.querySelector('.dlg-overlay')) { e.preventDefault(); import('./find-project.js').then(f => f.openFindInProject()); return; }
    if (!e.defaultPrevented && (e.metaKey || e.ctrlKey) && (e.key === 'p' || e.key === 'P') && printable()) { e.preventDefault(); printActive(); return; }
    if ((e.metaKey || e.ctrlKey) && e.key === 's') { e.preventDefault(); if (docsState.active) flushDoc(docsState.active, { user: true }); }  // nothing to do: edits are saved automatically
    // Ctrl/Cmd+Z outside an editor or text field (the diagram editors handle their own keys): undo the
    // project's last command when it is newer than the active document's last edit (a lab's or an exercise's page, editors'
    // look but no keys of their own, #8348, outside)
    const outside = !e.defaultPrevented && !e.target.closest?.('.cm-editor, input, textarea, select, [contenteditable], .sch-editor, .asm-editor:not(.lab, .ex), .fsm-editor, .tt-editor, .petri-editor, .pin-planner') && !document.querySelector('.dlg-overlay');
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && (e.key === 'z' || e.key === 'Z') && outside && undoesProject()) { e.preventDefault(); projectUndo(); }
    // Ctrl+Y / Ctrl+Shift+Z / Cmd+Shift+Z outside an editor: redo it
    if ((e.metaKey || e.ctrlKey) && (e.key === 'y' || e.key === 'Y' || (e.shiftKey && (e.key === 'z' || e.key === 'Z'))) && outside && redoesProject()) { e.preventDefault(); projectRedo(); }
  });
  // a copy made by the browser in a text editor (Ctrl+C, its context menu): the app's clipboard follows it, for
  // Edit ▸ Paste where the system clipboard cannot be read (#677)
  for (const ev of ['copy', 'cut']) addEventListener(ev, e => { const ed = docsState.active?.editor; if (ed && e.target.closest?.('.cm-editor') && ed.somethingSelected()) noteCopy(ed.getSelection()); }, true);
  addEventListener('beforeunload', e => { if (docsState.docs.some(d => d.dirty)) { e.preventDefault(); e.returnValue = ''; } });
  watchStale({ logWarning, confirmDlg });   // (a server of another version: a reload offered, #4754)

  updateTitle();
  // (the hash the start-up reads: a link given while it starts, after that, opened once the links are watched, #4234)
  const seen = location.hash;
  // a shared project's link (#3181): followed, read only, instead of the workspace's projects
  // (#4850: a share or a follow this tab had before its reload, resumed: a link given wins)
  let resumed = null;
  try { if (sessionStorage.getItem(prefKey('silinx.collab.resume'))) resumed = (await import('./collab-resume.js')).takeRecord(); } catch { /* none */ }
  const followed = /^#((view|follow|edit)=|student$)/.test(location.hash) ? await (await import('./collab-follow.js')).startFollowing()
    : resumed?.role === 'follower' && await (await import('./collab-follow.js')).resumeFollowing(resumed);
  // (one pasted into this tab's address bar later: only the fragment changes, the page is not loaded again, #3318)
  uiLog(`${PRODUCT} ${VERSION_LABEL} Project Navigator — a digital and embedded systems lab: circuits, HDL and drawings, simulation, FPGA and processor boards.`, 'info');
  if (retiredInterface()) appLog('The ISE style interface is retired: Silinx opens in the Silinx interface.', 'info');   // (once: the preference migrated, #6331; in the interface's language)
  if (api.standalone) {
    const st = await api.initStorage().catch(() => api.storage());
    const where = st.kind === 'folder' ? `in the folder '${st.folder}' on the disk (File > Use Browser Storage to keep them in this browser)`
      : `in this browser (File > Export Project (.zip)… to keep a copy${st.supported ? '; File > Open Workspace Folder… keeps them in a folder on the disk' : ''})`;
    uiLog(`Browser edition: projects are stored ${where}. Implement Design and Generate Programming File run the Silinx toolchain here (the Spartan-3E, the Spartan-6 of the Nexys3 and the Atlys, and the Artix-7 of the Basys 3 and the Nexys A7); Configure Target Device programs the FPGA of the board and its Platform Flash over USB (Chrome / Edge).`, 'info');
    if (st.needsPermission) appLog(st.permissionPending ? `Waiting for the browser's permission to the workspace folder '${st.remembered}'…` : `The workspace folder '${st.remembered}' needs the browser's permission again: Start page > Reopen ${st.remembered}.`, st.permissionPending ? 'info' : 'warn');   // (late: web/js/storage-late.js, #4656)
    if (api.devSite) uiLog(`Development edition (built from main, not a release): its projects are kept apart from the stable edition's, ${new URL('../', location).href} (a workspace folder on the disk can be opened by both).`, 'warn');
    persistBrowserStorage(st, appLog);   // (the browser's storage kept when the disk runs short, #4960: not waited for)
  }
  try { S.devices = await api.devices(); } catch (e) { uiLog(`ERROR: cannot reach the Silinx server: ${e.message}`, 'err'); }
  // the start-up checks' warnings are in the Warnings tab until a project opens, as the lines written before
  // them: when their answer comes after a project was opened (the last one, reopened while the checks run),
  // they are in the console only; they were in the tabs or not by which came first (#339)
  const cleared = procState.diagsCleared;
  const collab0 = collabPage();   // (#7728)
  api.toolchain().then(tc => {
    S.toolchain = tc;
    const opts = { diag: procState.diagsCleared === cleared };
    // (the Silinx toolchain's, whatever how ISE runs: XST no more, #6940; ISE's own status is Toolchain Settings')
    uiLog(`Toolchain: ${(tc.silinx || tc.ise).reason}.`, 'ok', opts);
    renderProcesses();
    // (the browser edition reaches no programmer: it says so in its own startup line)
    if (api.standalone || api.following) return;
    const progs = Object.entries(tc.programmers).filter(([, v]) => v.found).map(([k]) => k);
    uiLog(`Programmers found: ${progs.length ? progs.join(', ') : 'none (install openFPGALoader, xc3sprog, Digilent Adept or ISE iMPACT)'}`, progs.length ? 'ok' : 'warn', opts);
  }).catch(() => {}).finally(() => collab0.catch(e => console.error(e)).finally(() => { startState.startupChecked = true; }));   // (the start-up lines all written, the Collaboration tab's module in: the UI tests wait for it)
  import('./skins.js').then(m => m.startSkins()).catch(e => console.error(e));   // (the window's skin, after start-up: #6347)
  renderHierarchy();
  renderProcesses();
  let last = null;
  // this tab's project (sessionStorage: a reload reopens it, not another tab's), else the last one used (a new tab)
  try { last = sessionStorage.getItem(prefKey('silinx.lastProject')) ?? localStorage.getItem(prefKey('silinx.lastProject')); } catch { /* ignore */ }
  const projects = await api.projects().catch(e => { uiLog(`ERROR: The projects cannot be listed: ${e.message}`, 'err'); return []; });   // (said, not an empty Start page alone, #9997)
  // (a project opened meanwhile, e.g. from the Start page: kept, not replaced by the last one, #2492)
  const asked = projectRequested();
  // a design's link: its project, not the last (#2826); a shared project's, given meanwhile, not one (#4234: at the end)
  // (a part's link, #6394: its part offered once the project is open, not a project of its own)
  const partHash = /^#part=/.test(location.hash) ? location.hash : null;
  const link = location.hash.length > 1 && !/^#(view|follow|edit|part)=/.test(location.hash) && (await import('./link-open.js')).linkOptions();
  // (a workspace folder waiting for its permission: its last project is not the browser's one of that name)
  if (followed) { await openProject(followed); await (await import('./collab-follow.js')).openFollowedTop(); }   // (a module's link: on it, #3631)
  else if (!asked && !link && last && projects.some(p => p.name === last) && !(api.standalone && api.storage().needsPermission)) {
    try {
      await openProject(last, { startup: true });   // (where the user was: its tasks too, #1191)
      await new Promise(r => setTimeout(r, 0));   // (the reopened documents' tasks followed first)
      restoreStartTask();   // (and the task that was in front, #1337)
    } finally { delete document.documentElement.dataset.restoring; delete document.documentElement.dataset.starting; }   // (the work area shown, where the user was: #1339; the whole app, #1403)
  }
  else if (!asked) showLeftPage('start');
  if (resumed?.role === 'owner' && !followed) await (await import('./collab-share.js')).resumeSharing(resumed);
  if (api.standalone && !followed && !asked && !link) import('./storage-late.js').then(m => m.reopenWhenGranted(last)).catch(() => {});   // (#4656)
  // (a workspace folder on the disk offered at the first run, where the browser can give one, #4962: one console line)
  if (api.standalone && !followed && !link) import('./storage-offer.js').then(m => m.offerFolder()).catch(() => {});
  delete document.documentElement.dataset.starting;   // (no project reopened: the app shown at once, #1403)
  if (partHash) import('./part-link-open.js').then(m => m.openPartLink(partHash)).catch(e => app.log(`ERROR: Open a part's link: ${e.message}.`, 'err'));   // (its dialog, not the start-up's wait)
  if (link) await (await import('./link-open.js')).openFromLink(link).finally(() => { startState.linkOpened = true; });   // (the UI tests wait for it)
  (await import('./link-hash.js')).watchLinks(window, seen);   // a link given to the running app: opened as at start-up (#3316)
  startState.linksWatched = true;   // (the UI tests wait for it before they change the hash, #3331)
  // check for updates at start-up (a newer release opens the update dialog) unless the setting is off; not awaited
  if (!window.SILINX_NO_UPDATE_CHECK) wiz.checkUpdatesOnStart().catch(() => {});
}

export const app = { history, projectTool, showInSim, saveAll, openTt, openTtSchematic, openFsm, openPetri, openSch, stepTracker, projectBoard, regenerateUcf, boardUcf, openFile, openAsm, openProject, reloadProject, closeProject, renderStartPage, openDoc, activateDoc, log, setDiagnostics, compileProject, renderHierarchy, renderProcesses, saveProjectJson, setTop, openSummary, showLeftPage, showOpenedPage, setDirty, findDoc, closeDoc, reopenFiles, runSimulation, openPinPlanner, openImpact, followJob, logLine, openMode, setView, select, moduleInfo, instancesOf, following, S };
window.SilinxApp = app;
// a promise nobody waits for that fails (a menu's action, the start-up's project): said in the
// Console and the Errors tab, not lost (#408); the browser's console keeps its stack. Only Silinx's own:
// another script's (an extension's, a host application's) is left to the browser's console (#997)
window.addEventListener('unhandledrejection', e => {
  if (isOwnFailure(e.reason)) uiLog(`ERROR: ${e.reason?.message || e.reason}`, 'err');
});
boot();
