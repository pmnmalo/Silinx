// Project lifecycle (open, close, reload a project, in call order), the recent projects, the Start page and
// where the browser edition keeps the projects (#405: out of app.js).
import { api } from './api.js';
import { icon } from './icons.js';
import { h, closeMenus, confirmDlg, toast, popupMenu } from './ui.js';
import { showPage } from './dom.js';
import * as wiz from './wizards.js';
import { PRODUCT, VERSION_LABEL } from '/core/version.js';
import { loadBoardIo } from '/core/circuit-boards.js';
import { VIEW_RE } from '/core/drawing-kinds.js';
import { OUTSIDE_SANDBOX, isTrusted, untrustedNotice } from '/core/trust.js';
import { retiredToolchainNote } from '/core/family-profile.js';
import { S, closeAllDocs, compileProject, renderFilesPage, showLeftPage, showOpenedPage, fixMissingTops,
  restoreViewState, history, circuitsReady } from './app.js';
import { appLog, commandError, commandInfo, log, logError, logWarning, renderDiagnostics, trustAction, uiLog } from './console.js';
import { newerProject } from '/core/doc-format.js';
import { setNewerProject, newerProjectOpen } from './newer-project.js';
import { drawingsAsBase, adoptDrawnHdl, drawnHdlClashes } from './drawings.js';
import { renderProcesses, restoreImplStatus, reservedNameDiags } from './processes.js';
import { projectSaved, projectSavesCount, renderHierarchy } from './design.js';
import { prefKey } from './prefs.js';
import { dropLateDocs, viewLeaving, viewOpening } from './view-state.js';
import { watchProject, stopWatching } from './project-watch.js';
import { gitAvailable } from './git.js';
import { refreshSteps } from './menus.js';
import { setDeviceFlag } from './project-device-flag.js';
import { systemOnBench, noDevice } from '/core/project-devices.js';
import { processorBoardOf } from '/core/processor-board.js';
import { BENCH_PATH, mcuBoard } from '/core/bench-doc.js';
import { reopenWaiting, forgetWaiting } from './storage-late.js';
import { afterOpening } from './prefetch-schedule.js';
import { resetSync } from './state-sync.js';
import { changing, closeGate, commandsEnded, projectLeft } from './project-gate.js';
import { cState, resetC } from './state-c.js';
import { runState } from './state-run.js';
import { panes } from './state-panes.js';
import { filesState } from './state-files.js';
import { docsState } from './state-docs.js';
import { designState } from './state-design.js';
import { procState } from './state-proc.js';
import { CONSTRAINTS_FILE } from '/core/flow-files.js';
import { loadInterfaces } from '/packages/silinx-hdl/src/verilog/sv-interfaces-lazy.js';

// (the background download of the last project opened, cancelled when another opens: #4628)
let cancelPrefetch = () => {};

const $ = id => document.getElementById(id);

// per-project UI state (cleared when another project is opened or the project is closed)
function resetProjectState() {
  setNewerProject(null);   // (#7190)
  procState.diagsCleared++;   // (the start-up checks' lines coming later: not in the tabs, #339)
  procState.status = {}; procState.sims = {}; panes.sel = null; panes.selKey = null; panes.selProc = null; procState.diags = []; filesState.ucfText = null;
  resetSync();   // (the drawings' HDL kept in step: state-sync.js)
  resetC();   // (the C sources': state-c.js)
  renderDiagnostics();
  renderProcesses();   // (not the last project's processes and states, until a state of this one is restored: #1162)
}
function blockedByRun(what) {
  if (!procState.busy && !runState.currentJob) return false;
  commandError(what, 'A process is running: stop it (or wait for it to finish) first.');
  return true;
}

// Nothing left on the page of the project before (#9934): its files' list, its sources and modules, its Design and Files
// panes' rows, a menu open on one of them; the one being opened fills them once it is read (reloadProjectNow)
function emptyDesign() {
  closeMenus();
  Object.assign(filesState, { diskTree: [], fileTree: [] });
  Object.assign(designState, { lib: null, sources: [], modules: [], schOwners: {}, hdlToSch: {}, viewModule: {}, viewTexts: {}, symbolFiles: {} });
  for (const id of ['hier', 'files-page']) $(id)?.replaceChildren();
}

// An opening that failed: said; the project before stays when the new one could not be read at all; when it had taken its
// place, its files not read (#9934: its design not compiled), none is open, the Start page rather than an empty Design pane
function openingFailed(name, e) {
  commandError('Open Project', e.message);
  if (S.project?.name === name && !designState.lib) { setNewerProject(null); leaveProject({ forget: false }); }
}

// Opening and closing projects run one after the other, in call order (#375): a project closed while it was
// still opening (its status and documents being restored) was closed, then the rest of the opening showed its
// Design page over the Start page and reopened its documents with no project open.
let lifecycle = Promise.resolve();
let watchedOpen = () => {};   // (the project being opened is open: what changed in it meanwhile shown, #10113)
function inOrder(fn) {
  const run = lifecycle.then(fn, fn);
  lifecycle = run.catch(() => {});
  return run;
}
/** Once the openings and closings asked for so far are done (#7074: a project opened by the wizard is S.project as its
 *  opening starts; its drawings' check, its documents and its status come after). */
export const projectSettled = () => inOrder(() => {});
/** Opens a project (startup: the last one reopened at start-up, where the user was, #1191; finish: what is left to write in
 *  a project just made, the page's commands waiting for it too, #10309). */
export function openProject(name, { startup = false, finish = null } = {}) {
  if (!startup) requested = true;
  // (the page's commands wait until it is read, #9934: its opening opens the gate, or its end when it was not opened; not
  // from now while a command still changes the project left, #9938: what it runs itself would wait for this opening, and
  // this opening for it)
  let read = changing(history) ? null : closeGate();
  return inOrder(async () => {
    try {
      if (!read) {
        if (blockedByRun('Open Project') || !await commandsDone()) return;
        read = closeGate();
      }
      return await openProjectNow(name, { startup, read, finish });
    } finally { viewOpening(false); read?.(); watchedOpen(); }
  });
}
// The commands that change the open project ended (#9938: web/js/project-gate.js), else said and false: it stays open.
async function commandsDone() {
  do {
    const name = await commandsEnded(history, { waits: n => commandInfo(n, `Project "${S.project?.name}" is left once this has ended.`) });
    if (name) { commandError(name, `Not finished: project "${S.project?.name}" stays open. Finish it, or wait for it, then try again; if it never ends, reload the page: what is saved is kept.`); return false; }
  } while (changing(history));
  return true;
}
// The open project ready to be left: its commands ended, its documents and its settings saved; false: it stays open. (One
// started while they were being saved: again.)
async function readyToLeave() {
  do {
    if (!await commandsDone()) return false;
    if (!await closeAllDocs()) return false;   // (the documents of the project left are kept as they were)
    viewLeaving();   // (and stay so until the next one is read, #11270)
    await projectSaved();   // (its settings' saves asked so far: each writes the open project's, #9934)
  } while (changing(history));
  projectLeft();
  return true;
}
// a project asked for (not the start-up's): the start-up does not reopen the last one over it (#2492)
let requested = false;
export const projectRequested = () => requested;
export function closeProject() { return inOrder(() => closeProjectNow().finally(() => viewOpening(false))); }

async function openProjectNow(name, { startup = false, read = () => {}, finish = null } = {}) {
  if (blockedByRun('Open Project')) return;
  // (a project followed whose following ended, #4198: its changes kept or not, as the user says, before it closes)
  if (api.following && !await (await import('./collab-leave.js')).leaveFollowed()) return;
  if (!await readyToLeave()) return;
  // (the reloads of the project left done first, #7677: one under way, an Undo's, would set it back over this one)
  await filesState.reloadChain?.catch(() => {});
  resetProjectState();
  let moved = null;
  try {
    // (the FPGA boards' own I/O pins, their table read before the project's bench is, #8992)
    await loadBoardIo();
    const pj = await api.project(name);
    // (from here on a tab of the side panel clicked is this project's: kept in front once it is open, showOpenedPage)
    panes.leftChosen = undefined;
    viewOpening(true);
    S.project = pj;
    emptyDesign();
    // (its tabs in the side panel from here on, all in one step, Design's in front: shown one after another, and Design's
    // name with the opening's end, they moved under the pointer and a click fell on the next one, #10093; the Processes
    // drawn, none of the project before's, the Simulation and Implementation tabs follow, web/js/tasks.js; at start-up the page is not seen yet)
    if (!startup) { setDeviceFlag(pj); showOpenedPage({ save: false }); renderProcesses(); }
    await dropLateDocs();   // (of the project left, #9391)
    // (its files moved into its device's folder as it opened, #7013: said once, never saved with it)
    moved = S.project.moved ?? null;
    delete S.project.moved;
    // (a project of a newer Silinx version: read-only, nothing of it written, #7190)
    setNewerProject(newerProject(S.project));
  } catch (e) { return openingFailed(name, e); }
  // (a project followed, #3181: not one of this workspace's, neither the last nor a recent one)
  if (!api.following) {
    try { localStorage.setItem(prefKey('silinx.lastProject'), name); } catch { /* ignore */ }
    try { sessionStorage.setItem(prefKey('silinx.lastProject'), name); } catch { /* ignore */ }   // (this tab's, reopened by its reload)
    rememberRecent(name);
    forgetWaiting();   // (this one is this tab's now, #9997)
  }
  // what another process (the MCP server) changes in it, shown as it changes (#2843): listened to before its files are
  // read, so that no change falls between the two (#10113), and shown once it is open
  await watchProject(name, new Promise(r => { watchedOpen = r; }));
  // (its drawings' HDL files checked first: a drawing replaced or an HDL file edited while it was closed, #5872)
  try {
    if (!newerProjectOpen()) await (await import('./drawing-check.js')).checkProjectDrawings();
    await reloadProject();
  } catch (e) { return openingFailed(name, e); }
  if (!newerProjectOpen()) await fixMissingTops();   // (a project saved with a top it no longer has, #253; none written in a newer one's, #7190)
  // (its processes, drawn empty as its opening began, #10093, now that it is read: with no module to select and no top, as
  // an Arduino's, nothing else drew them again, its Simulation tab empty, #10174)
  renderProcesses();
  if (!finish) read();
  // (a design project's: no device, #3891)
  // (a processor board's single device project, #5756: its board, not the internal device)
  const proc = mcuBoard(processorBoardOf(S.project));
  // (several devices on its bench: each, #7547 (what its bench holds, no kind of the project's, #7925); one device on its
  // bench, its board's or its device's line, core/bench-shape.js, #7627)
  const all = systemOnBench(S.project) ? (await import('./design-bench.js')).systemDevices() : null;
  const devices = all?.length === 1 ? null : all;
  appLog(devices ? (devices.length ? `Project "${name}" opened (on its bench: ${devices.join(', ')}).` : `Project "${name}" opened (no device on its bench).`)
    // (none known either: its bench missing or not read, a description of format 5 or later has no device of its own, #9355)
    : noDevice(S.project) || (!proc && !S.project.device) ? `Project "${name}" opened (no device on its bench).` : proc ? `Project "${name}" opened (the ${proc.name} board).` : `Project "${name}" opened (${S.project.device.part}${S.project.device.speed}-${S.project.device.package}).`, 'info');
  // (a project that synthesized with XST, which Silinx no longer runs, #6940: the Silinx toolchain's now, or none for its device)
  // (its lines: a device of a reserved name renamed, warned, #7426)
  if (moved) for (const l of String(moved).split('\n')) appLog(l, /^WARNING: /.test(l) ? 'warn' : /^ERROR: /.test(l) ? 'err' : 'info');
  const retired = retiredToolchainNote(S.project);
  if (retired) appLog(retired, 'info');
  // a project from outside (#2830): what waits for the user's trust, and the button that gives it
  if (!isTrusted(S.project)) appLog(untrustedNotice(name, S.project), 'info', { action: trustAction(name) });   // (shown under every filter and task, #4729)
  // (the browser edition: a project kept only in the browser's storage and not backed up for days, said once, #4971)
  if (api.standalone) import('./backup-reminder.js').then(m => m.remindBackup(name)).catch(() => {});
  warnReservedNames();
  // (a file its device does not take: said, left as it is, #7863)
  await (await import('./source-guard-ui.js')).warnMisplaced().catch(() => {});
  await offerMoves();
  // (a multi-device project whose System cannot be read, said: one made before its nodes were folders, #5488, or damaged)
  const sysError = (await import('./design-bench.js')).systemProblem();
  if (sysError) logError(sysError);
  // (saved by a newer Silinx: said, #4756, core/doc-format.js; read-only, #7190)
  const newer = newerProject(S.project);
  if (newer) logWarning(newer);
  // (its board's pins written, #10309, before any command that waits: a process built it with none)
  if (finish) { await finish(); read(); }
  // the processes' status of the last run, its synthesis up to date or not (#280), restored before the project is
  // used: not awaited, it drew the Processes panel again under a double-click on a process and Implement Design
  // then did not start, or synthesized again (#346)
  await restoreImplStatus();
  import('./sim-status.js').then(m => m.loadSimStatus()).catch(() => {});   // (its test benches' last runs, #11307: loaded once the project is open)
  watchedOpen();   // (what another process changed in it meanwhile, shown now)
  // the browser edition: what Implement needs, downloaded in the background once the page is idle, kept by the browser
  // (#967; never while the page and the project load, nor on a metered connection: the first Implement's then, #4628)
  cancelPrefetch();
  if (api.standalone) cancelPrefetch = afterOpening(() => S.project?.name === name && import('./open-flow-browser.js').then(m => m.prepareBrowserFlow(S.project.device)).catch(() => {}));
  // where the user was in this project (its documents reopened out of sight: the work area shown once they are in place,
  // at start-up once its task is back too, web/js/app.js, #1339); no Design Summary the first time (#8388, decided at
  // night 2026-12-14: Design's document since Implement is its tab, it opens with the Implementation tab, web/js/tasks-impl.js)
  // (the page starts on the Start page, #5284: the project's Design page, once it opens at start-up or before any page
  // was chosen, unless its kept view shows another)
  if (startup || panes.leftPage === undefined) showOpenedPage({ save: false });
  document.documentElement.dataset.restoring = '';
  viewOpening(false);
  try { await restoreViewState(name, { page: startup }); } finally { if (!startup) delete document.documentElement.dataset.restoring; }
  // (said once its documents are in place, the tasks they brought to the front followed (a tick later): the Tasks
  // layout opens it in Design, #1171; before the opening ends, not over what is opened right after it; not when it is
  // reopened at start-up, where the user was, #1191)
  if (startup) return;
  await new Promise(r => setTimeout(r, 0));
  if (S.project?.name === name) dispatchEvent(new CustomEvent('silinx:project-opened', { detail: name }));
}

// The user trusts the project from outside (#2830): the vendor tools and programming may run for it from now on (also the
// button of a shared project an editor changed, web/js/collab-share.js, #3355); asked first, and every Trust Project
// button of it disabled once done (the line said when it opened, the refusals', #4583). False: the user said No.
export async function trustProject(name) {
  if (!await confirmDlg('Trust Project', `Trust the project "${name}"? ${OUTSIDE_SANDBOX} will run for it: trust only a project whose files you know.`)) return false;
  await api.trustProject(name);
  if (S.project?.name === name) { delete S.project.trusted; delete S.project.madeBy; }
  for (const b of document.querySelectorAll('#console-log .ln-trust, #console-errors .ln-trust')) if (b.dataset.trust === name) b.disabled = true;
  uiLog(`Project "${name}" trusted: ${OUTSIDE_SANDBOX} may run for it.`, 'ok');
  if (S.project?.name === name) await offerMoves();
  return true;
}

// An FPGA's top on the bench, a project saved before it was refused: its move offered (#10770)
const offerMoves = () => import('./bench-top-offer.js').then((m) => m.offerBenchTops()).catch(() => {});

// The modules named with a reserved word of VHDL or Verilog (#679), said when the project is opened
function warnReservedNames() {
  for (const d of reservedNameDiags()) log(`WARNING:${d.tool} - "${d.file}" Line ${d.line}: ${d.message}`, 'warn');
}

// Reloads run one after the other, in call order: two reloads close together (e.g. Remove from
// Project then Undo) could otherwise finish out of order and leave the older state on screen.
// (asIs: a step of a command, the project read as it is, never migrated half done, #9369)
export function reloadProject(render = true, { asIs = false } = {}) {
  const run = () => reloadProjectNow(render, 0, asIs);
  filesState.reloadChain = (filesState.reloadChain || Promise.resolve()).then(run, run);
  return filesState.reloadChain;
}

// The project once the reloads asked so far are done: a dialog applies its choices to it, not to the project it read
// on opening, which a reload may have replaced meanwhile (#2281).
export async function currentProject() {
  let c;
  do { c = filesState.reloadChain; await c; } while (c !== filesState.reloadChain);
  return S.project;
}

async function reloadProjectNow(render = true, depth = 0, asIs = false) {
  if (!S.project) return null;
  // (the saves asked before it on the server first: read before, an older project would replace S.project, #2281; one
  // asked while it reads, read again, #7982: the Board Emulator's scope set back to what it was a moment before)
  const name = S.project?.name;
  let pj, asked;
  do { asked = projectSavesCount(); await projectSaved(); pj = name ? await api.project(name, { asIs }) : null; } while (pj && projectSavesCount() !== asked);
  // (another project opened meanwhile, #7677: this reload of the one left changes nothing)
  if (!pj || S.project?.name !== name) return null;
  // the files on disk; the project ignores the ones removed from it (project.excluded, unregistered HDL)
  filesState.diskTree = pj.fileTree || [];
  const out = new Set(pj.excluded || []);
  const hdlIn = new Set((pj.files || []).map(f => f.path));
  filesState.fileTree = filesState.diskTree.filter(f => !out.has(f) && (!/\.(vhdl?|v|sv)$/i.test(f) || hdlIn.has(f)));
  delete pj.fileTree;
  delete pj.moved;   // (the open's line, #7013: never part of the project)
  S.project = pj;
  // (SystemVerilog's classes and interfaces, loaded in the background from the start: a test bench that needs them listed, #9327)
  if ((pj.files || []).some(f => /\.svh?$/i.test(f.path))) await loadInterfaces();
  designState.sources = await api.sources(pj.name);
  // schematics (.sch.json) and ASM charts (.asm.json) linked to an HDL file ("views" kept in sync); the maps made first
  // and set together, never empty while the drawings are read (#1543)
  const schOwners = {}, hdlToSch = {}, viewModule = {}, viewTexts = {};
  for (const f of filesState.fileTree.filter(f => VIEW_RE.test(f) || /\.(sys\.json|c|cpp|cc|cxx)$/.test(f))) {   // (.c: Silinx HLS, its HDL made in memory, #1531; C++ too, #1590; a System, #4700: its Design row)
    try {
      const t = await api.readFile(pj.name, f);
      viewTexts[f] = t;
      const d = JSON.parse(t);
      if (d.generatedFile && filesState.fileTree.includes(d.generatedFile) && !hdlToSch[d.generatedFile]) { schOwners[f] = d.generatedFile; hdlToSch[d.generatedFile] = f; viewModule[f] = d.name; }
    } catch { /* unreadable */ }
  }
  // (a System's FPGA nodes' constraints files, #5581: each node's pins read from its own, web/js/bench-constraints-ui.js)
  // (every one in a node's folder: an editor's node not saved yet has its file read too)
  for (const f of systemOnBench(pj) ? filesState.fileTree.filter(f => f.includes('/') && CONSTRAINTS_RE.test(f)) : []) { try { viewTexts[f] = await api.readFile(pj.name, f); } catch { /* unreadable */ } }
  // (the modules' symbols of their own, <module>.sym.json, #3755: the schematics' module symbols drawn from them)
  const symbolFiles = {};
  for (const f of filesState.fileTree.filter(f => /\.sym\.json$/i.test(f))) { try { symbolFiles[f] = await api.readFile(pj.name, f); } catch { /* unreadable */ } }
  // (the RTL blackboxes of its C functions, as it opens, #1903)
  const hls = await readBlackboxes(pj.name);
  await circuitsReady(viewTexts);
  Object.assign(designState, { schOwners, hdlToSch, viewModule, viewTexts, symbolFiles });
  cState.hls = hls;
  compileProject();
  // a drawing whose base was its HDL (before #220) is made the base; a drawn source without its HDL
  // file gets it (#207): read the project again with them
  if (depth < 2 && (await drawingsAsBase() || await adoptDrawnHdl())) return reloadProjectNow(render, depth + 1, asIs);
  // (a System document of before: its FPGA nodes' pins moved into their constraints files, #5581)
  // (a device alone's too, #10178: the module loaded only for a bench with pins on a part)
  if (depth < 2 && (systemOnBench(S.project) || /"pins"\s*:/.test(designState.viewTexts?.[BENCH_PATH] ?? '')) && await (await import('./bench-constraints-ui.js')).movePinsOnOpen()) return reloadProjectNow(render, depth + 1, asIs);
  await drawnHdlClashes();
  // the open drawings show their links as they are now (one linked meanwhile, #245)
  for (const d of docsState.docs) (d.ttEditor || d.fsmEditor || d.petriEditor)?.refreshLink?.();
  // the open HDL editors: read-only when their file is generated from a drawing (#1176)
  for (const d of docsState.docs) d.applyReadOnly?.();
  // the open simulations: their trees list the project's test benches as they are now (#1364)
  for (const d of docsState.docs) d.onProject?.();
  updateTitle();
  renderHierarchy();
  renderFilesPage();
  setDeviceFlag(S.project);   // (the editors' flag, #3780)
  refreshSteps();   // (a design and simulation project's toolbar: no Implement, Emulate or Program, #3780)
  if (!render) return;
}

// a constraints file, in any family's format (#5581: a System's FPGA nodes')
const CONSTRAINTS_RE = CONSTRAINTS_FILE;   // (the formats' registry's, #6071)

// the project's RTL blackboxes (core/c-blackbox.js, #1903): its descriptions, with the files they name and its headers
async function readBlackboxes(name) {
  const { blackboxesIn } = await import('/core/c-blackbox.js');
  return blackboxesIn(filesState.diskTree, f => api.readFile(name, f)).catch(() => null);
}

/** A file saved in its editor that a blackbox reads (its description, its RTL module, its C model): the descriptions
 *  read again, so that the C sources' HDL and their C simulation are made with it (#2342). (A file added, removed or
 *  renamed, or changed outside, reloads the project, which reads them.) */
export async function refreshBlackboxes(path) {
  const h = cState.hls;
  if (!S.project || !h || !(path in (h.headers || {}) || h.blackboxes.some(b => b.file === path))) return false;
  cState.hls = await readBlackboxes(S.project.name);
  return true;
}

async function closeProjectNow() {
  if (blockedByRun('Close Project')) return;
  // (a project followed whose following ended, #4198: its changes kept or not, as the user says, before it closes)
  if (api.following && !await (await import('./collab-leave.js')).leaveFollowed()) return;
  if (!await readyToLeave()) return;
  leaveProject();
}

// No project open: the page of none, its Start page (Close Project's end, and a failed opening's, which does not forget the
// last project: a reload cuts the requests of an opening still under way, and the page it loads opens it, #11241)
function leaveProject({ forget = true } = {}) {
  stopWatching();
  S.project = null; emptyDesign();
  setDeviceFlag(null);
  resetProjectState();
  if (forget) {
    try { localStorage.removeItem(prefKey('silinx.lastProject')); } catch { /* ignore */ }
    try { sessionStorage.setItem(prefKey('silinx.lastProject'), ''); } catch { /* ignore */ }   // (this tab's: none)
  }
  updateTitle(); renderHierarchy(); renderProcesses(); renderFilesPage();
  showLeftPage('start');
  dispatchEvent(new Event('silinx:project-closed'));   // (the side panel shown again, the Start page in it, #2169)
}

export function updateTitle() {
  const pj = S.project;
  // (the header has the logo alone, no product and version: those are its tooltip, the window's title, Help ▸ About, #987)
  document.querySelector('#titlebar .app-logo').title = `${PRODUCT} ${VERSION_LABEL}`;
  // (the browser tab: the product and its version, no "Project Navigator", #3224)
  document.title = pj ? `${pj.name} — ${PRODUCT} ${VERSION_LABEL}` : `${PRODUCT} ${VERSION_LABEL}`;
}

function rememberRecent(name) {
  try {
    const r = JSON.parse(localStorage.getItem(prefKey('silinx.recent')) || '[]').filter(x => x !== name);
    r.unshift(name);
    localStorage.setItem(prefKey('silinx.recent'), JSON.stringify(r.slice(0, 8)));
    // (when each project was last opened, for Open Project's order, #1156)
    const o = opened();
    o[name] = Date.now();
    localStorage.setItem(prefKey('silinx.opened'), JSON.stringify(o));
  } catch { /* ignore */ }
}
/** When each project was last opened in this browser: { name: ms } (#1156). */
export function opened() { try { const o = JSON.parse(localStorage.getItem(prefKey('silinx.opened')) || '{}'); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch { return {}; } }
export function recent() { try { return JSON.parse(localStorage.getItem(prefKey('silinx.recent')) || '[]'); } catch { return []; } }
// File ▸ Recent Projects ▸ Clear Recent Projects, and the Start page link: forget the list (the projects stay)
export function clearRecent() {
  try { localStorage.removeItem(prefKey('silinx.recent')); } catch { /* ignore */ }
  if (!document.querySelector('.left-page[data-page=start]').hidden) renderStartPage();
  toast('Recent projects cleared (the projects themselves are kept)', 'ok');
}

// ------------------------------------------------------------------ the Start page
let startRenders = 0;
export async function renderStartPage() {
  const host = $('start-page');
  const n = ++startRenders;
  // (git's presence asked with the projects: its group drawn with the answer, a failed first ask asked again, #3968)
  const [projects] = await Promise.all([api.projects().catch(() => []), gitAvailable()]);
  const recentHere = recent().filter(r => projects.some(p => p.name === r));
  // (project-zip-dialogs.js loaded when used)
  const zipDialog = f => () => import('./project-zip-dialogs.js').then(m => m[f]());   // (the software chosen in the window, #3703)
  const command = ([l, ic, f]) => h('div', { class: 'entry' }, icon(ic), h('a', { onclick: f }, l));
  const page = h('div', { class: 'page' },
    // New Project and Open Project first (buttons above it before #5939), then the import, as the File menu has them
    // (#1216; the software chosen in its window, #3703); no Export Project nor Close Project: the Start page is shown with
    // no project open only (#8874, #8936, the maintainer's decision: the toolbar's and the File menu's); the GitHub
    // commands are the Collaboration tab's, shown with no project too (#4619)
    h('div', { class: 'start-box' }, h('h3', {}, 'Project Commands'),
      ...[['New Project…', 'newProject', () => wiz.newProjectWizard()], ['Open Project…', 'open', () => wiz.openProjectDialog()],
        ['Import Project…', 'importProject', zipDialog('importProjectDialog')]].map(command)),
    // (where the projects are kept above the recent ones, #2029; back from Open Project and New Project, #8918)
    api.standalone ? await storageBox() : await workspaceBox(),
    h('div', { class: 'start-box' }, h('h3', {}, 'Recent Projects'),
      // (its menu: Open Project, Rename Project…, #4641)
      ...(recentHere.map(r => h('div', { class: 'entry', 'data-recent': r, oncontextmenu: e => recentMenu(e, r) }, icon('project'), h('a', { 'data-no-i18n': '', onclick: () => openProject(r).then(() => showOpenedPage()) }, r)))),
      projects.length ? null : h('div', { class: 'entry', style: { color: 'var(--grey-6)' } }, 'No projects yet.'),
      recentHere.length ? h('div', { class: 'entry start-clear' }, icon('remove'), h('a', { onclick: () => clearRecent() }, 'Clear Recent Projects')) : null),
  );
  // the last render wins: an earlier one finishing later showed the list as it was (e.g. before a Clear)
  if (n !== startRenders) return;
  if (S.project) host.dataset.project = ''; else delete host.dataset.project;
  // kept when it is the same: a page rebuilt between a press and its release (another close's render
  // finishing late) lost the click on a recent project (#494)
  // replaced, not appended: two renders at once (the page shown again while a project closes) list it once
  showPage(host, page);
}
// a recent project's menu (#4641)
function recentMenu(e, name) {
  e.preventDefault();
  popupMenu([
    { label: 'Open Project', action: () => openProject(name).then(() => showOpenedPage()) },
    { label: 'Rename Project…', action: () => import('./project-rename.js').then(m => m.renameProjectDialog(name)) },
  ], e.clientX, e.clientY);
}
// the application's Start page: where the projects are kept, the server's workspace folder (#1297), and Change Folder…:
// a folder of the server's disk picked in the folder browser (#8876, web/js/server-folder-picker.js; none when
// SILINX_WORKSPACE sets it, #8918)
async function workspaceBox() {
  const ws = await api.workspace?.().catch(() => null), folder = ws?.folder;
  if (!folder) return null;
  const change = async () => {
    const picked = await (await import('./server-folder-picker.js')).pickServerFolder({ start: folder });
    if (picked) await changeServerWorkspace(picked);
  };
  return h('div', { class: 'start-box start-storage' }, h('h3', {}, 'Where Projects Are Kept'),
    h('div', { class: 'entry' }, 'In the workspace folder on the disk:'), h('div', { class: 'entry start-folder', 'data-no-i18n': '' }, folder),
    ws.changeable ? h('div', { class: 'entry start-change-folder' }, icon('open'), h('a', { onclick: change }, 'Change Folder…'))
      : h('div', { class: 'entry hint' }, 'Set by SILINX_WORKSPACE where Silinx is started.'));
}
// the browser edition's Start page: where the projects are kept, and the folder commands
async function storageBox() {
  const st = api.storage();
  const entry = (label, ic, fn, attrs = {}) => h('div', { class: 'entry', ...attrs }, icon(ic), fn ? h('a', { onclick: fn }, label) : h('span', { class: 'disabled' }, label));
  const inBrowser = st.kind === 'folder' ? (await api.browserProjects().catch(() => [])).length : 0;
  return h('div', { class: 'start-box start-storage' }, h('h3', {}, 'Where Projects Are Kept'),
    // (the browser's storage in red: clearing the browser's data loses the projects, #4957)
    h('div', { class: st.kind === 'folder' ? 'entry' : 'entry storage-browser' }, st.kind === 'folder' ? `In the folder ${st.folder} on the disk.` : 'In this browser\'s storage.'),
    st.kind !== 'folder' && st.remembered && st.supported ? entry(`Reopen ${st.remembered}`, 'open', () => reopenWorkspaceFolder()) : null,
    st.supported ? entry('Open Workspace Folder…', 'open', () => openWorkspaceFolder())
      : entry('Open Workspace Folder…', 'open', null, { title: st.unsupportedReason }),
    st.supported ? null : h('div', { class: 'entry hint' }, 'A folder on the disk needs Chrome or Edge.'),
    st.kind === 'folder' && inBrowser ? entry('Copy Browser Projects to the Folder', 'project', () => askCopyBrowserProjects()) : null,
    st.kind === 'folder' ? entry('Use Browser Storage', 'project', () => useBrowserStorage()) : null);
}

// ------------------------------------------------------------------ where the browser edition keeps the projects
// the browser's storage, or a workspace folder on the disk (Chrome / Edge: File System Access API)
export function storageMenuItems() {
  const st = api.storage();
  return [
    { label: 'Open Workspace Folder…', icon: icon('open'), action: () => openWorkspaceFolder(), disabled: !st.supported, title: st.supported ? null : st.unsupportedReason },
    st.kind !== 'folder' && st.remembered && st.supported ? { label: `Reopen ${st.remembered}`, action: () => reopenWorkspaceFolder() } : null,
    st.kind === 'folder' ? { label: 'Copy Browser Projects to the Folder', action: () => askCopyBrowserProjects() } : null,
    st.kind === 'folder' ? { label: 'Use Browser Storage', action: () => useBrowserStorage() } : null,
    '-',
  ].filter(Boolean);
}
const storageLine = st => (st.kind === 'folder'
  ? `Projects are now kept in the folder '${st.folder}' on the disk: each project is a folder in the format of the full Silinx application.`
  : 'Projects are now kept in this browser\'s storage.');
// the open project belongs to the storage left: closed first
async function switchStorage(what, fn, line = storageLine) {
  if (blockedByRun(what)) return;
  if (S.project) { await closeProject(); if (S.project) return; }
  let st;
  try { st = await fn(); } catch (e) { commandError(what, e.message); return; }
  if (!st) return false;   // the folder picker was cancelled
  appLog(line(st), 'ok');
  showLeftPage('start');
  return true;
}
// (true: the folder is the storage; false: the picker cancelled; undefined: refused, said; the first run's offer, #4962)
export const openWorkspaceFolder = async () => {
  const done = await switchStorage('Open Workspace Folder', () => api.openWorkspaceFolder());
  if (done) forgetWaiting();
  return done;
};
// (#4667: the project the start-up left closed for want of the folder's permission reopened where it was, unless the
// user opened another one meanwhile; nothing awaited before the browser's request: the click's activation)
export async function reopenWorkspaceFolder() {
  if (S.project) forgetWaiting();
  const done = await switchStorage('Open Workspace Folder', () => api.reopenWorkspaceFolder());
  if (done) await reopenWaiting();
  return done;
}
const useBrowserStorage = () => switchStorage('Use Browser Storage', () => api.useBrowserStorage());
// the application's (#8876): its workspace folder changed to a folder of the server's disk (checked there), the open
// project closed first
const changeServerWorkspace = folder => switchStorage('Change Workspace Folder', () => api.setWorkspace(folder),
  r => `Projects are now kept in the folder '${r.folder}' on the disk.`);
// the command's: asked first, how many into which folder (#6148; the first run's offer asks its own question)
async function askCopyBrowserProjects() {
  const n = (await api.browserProjects().catch(() => [])).length;
  const folder = api.storage().folder;
  if (!await confirmDlg('Copy Browser Projects to the Folder', `Copy the ${n} project(s) of this browser's storage into the folder '${folder}'? A project the folder already has is not replaced.`,
    { yes: 'Copy', no: 'Cancel' })) return null;
  return copyBrowserProjects();
}
// ({ copied, skipped }, null when it failed: the first run's offer moves the copied ones, #4962)
export async function copyBrowserProjects() {
  const what = 'Copy Browser Projects to the Folder';
  let r;
  try { r = await api.copyBrowserProjectsToFolder(); } catch (e) { commandError(what, e.message); return null; }
  const folder = api.storage().folder;
  appLog(r.copied.length ? `Copied ${r.copied.length} project(s) from the browser's storage into the folder '${folder}': ${r.copied.join(', ')}.`
    : `No project copied into the folder '${folder}'.`, r.copied.length ? 'ok' : 'info');
  for (const n of r.skipped) uiLog(`WARNING: project '${n}' was not copied: the folder '${folder}' already has a project of that name.`, 'warn');
  if (!document.querySelector('.left-page[data-page=start]').hidden) renderStartPage();
  return r;
}
