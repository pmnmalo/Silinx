// Where the user was (#160, #163; out of web/js/app.js, #2886, moved as it was): the open documents of a project, the
// one in front, the left pane and the Design view, kept in this browser (per project). app.js keeps exporting what moved.
import { api } from './api.js';
import { openCHdl } from './c-source.js';
import { openAsm, openCircuit, openFsm, openPetri, openSch, openTt, openTtSchematic, openView } from './drawings.js';
import { openSchematic, runSimulation } from './viewers.js';
import { prefKey } from './prefs.js';
import { restoreSplit, splitKeys } from './split-view.js';
import { S, activateDoc, closeDoc, flushDoc, moduleInfo, openFile, openImpact, openPinPlanner, openSummary, setView, showLeftPage } from './app.js';
import { keyModule } from './place-modules.js';
import { panes } from './state-panes.js';
import { filesState } from './state-files.js';
import { logError } from './console.js';
import { docsState, savesFollowed } from './state-docs.js';
import { designState } from './state-design.js';

// ---- where the user was (#160, #163): the open documents of a project, the one in front, the left pane
// and the Design view, kept in this browser (per project) so that a reload of the page, or opening
// the project again, comes back to them instead of the Design Summary. The documents that open as
// they were: the sources and their editors, the RTL schematic, the summary, the pin planner, iMPACT,
// and the simulation (SSim), run again for the same module and model (a netlist model only while it
// exists), and Try it's board (a view saved with the Board Emulator's, `emulator:`, retired in #8051, opens nothing); not a report or a technology schematic (a run's output).
const VIEW_KEY = name => prefKey(`silinx.view.${name}`);
const inProject = p => filesState.fileTree?.includes(p);
const REOPEN = [
  [/^file:(.+)$/, p => inProject(p) && openFile(p)], [/^sch:(.+)$/, p => inProject(p) && openSch(p)],
  [/^asm:(.+)$/, p => inProject(p) && openAsm(p)], [/^tt:(.+)$/, p => inProject(p) && openTt(p)], [/^ttsch:(.+)$/, p => inProject(p) && openTtSchematic(p)],
  [/^fsm:(.+)$/, p => inProject(p) && openFsm(p)], [/^pn:(.+)$/, p => inProject(p) && openPetri(p)], [/^circ:(.+)$/, p => inProject(p) && openCircuit(p)], [/^regs:(.+)$/, p => inProject(p) && openView(p)], [/^rtl:(.+)$/, k => reopenRtl(k)],
  [/^isim:([^@]+)(?:@(\w+))?$/, (k, model) => reopenSim(k, model)],
  // (Try it's board, #8135: the project's own device's, a bench's device's, on its model; web/js/try-it.js reopenKey: the
  // System Emulator's view's, reopened there (a followed owner's, #4002), #8372; on the bench's drawing, `bench-try:…`, and
  // the bench's own, web/js/circuit-try-bench.js BENCH_REOPEN: run again there, #8465)
  [/^(bench-)?try:([^@]+)?(?:@(\w+))?$/, async (bench, node, model) => await tryReopenable(node) && (await import('./try-it.js')).tryIt(node ? { node: { id: node }, model: model || null } : { model: model || null }, { emu: !bench })],
  [/^trybench:(.+)$/, async p => inProject(p) && (await import('./circuit-try-bench.js')).tryBench(p)],
  [/^chdl:(.+)$/, p => inProject(p) && openCHdl(p)],   // (a C source's HDL, beside it: #1619)
  [/^summary$/, () => openSummary()], [/^pins$/, () => S.project.top && openPinPlanner()], [/^impact$/, () => openImpact()],
];
// (a schematic's and a simulation's: `<device>/<module>` of several places' of one name, #11301)
function reopenRtl(k) {
  const { name, device } = keyModule(k);
  return moduleInfo(name) && openSchematic(name, { task: null, device });
}
async function reopenSim(k, model) {
  const { name, device } = keyModule(k);
  return await reopenable(name, model) && runSimulation(name, model || undefined, { device });
}
// a module of the project, and its netlist model when one is asked for (no message when it is gone)
async function reopenable(mod, model) {
  if (!moduleInfo(mod)) return false;
  if (!model) return true;
  const rep = await api.reports(S.project.name).catch(() => null);
  return !!(rep?.simModels?.[model] && rep.top === S.project.top);
}
// Try it's device still there: the project's top, a bench's node (no message when it is gone)
async function tryReopenable(node) {
  if (!node) return !!S.project.top;
  return !!(await import('./design-bench.js')).shownSystem()?.system?.nodes.some(n => n.id === node);
}
const reopenKey = d => d.reopen || d.id;
/** A document's key as a shared project's followers get it (#8478): the bench's drawing its own while its Try it runs
 *  (`trybench:…`, `bench-try:…` its view state's, run again at a reload), its run theirs through the `try` channel
 *  (web/js/collab-try.js), not started by opening it. */
export const liveKeyOf = d => (d ? (/^(?:trybench|bench-try):/.test(d.reopen ?? '') ? d.id : reopenKey(d)) : null);
/** Opens a document of a view state (#4002: one the followed owner has open): false when it is of no kind REOPEN
 *  opens, or does not open in this project. */
export async function reopenDoc(id) {
  const [re, open] = REOPEN.find(([r]) => r.test(id)) || [];
  if (!re) return false;
  try { return (await open(...re.exec(id).slice(1))) !== false; } catch { return false; }
}
let keepView = false;   // while documents are closed or reopened together (a project closed, restored)
// every document closed, the view state kept as it was (a project closed or another opened): false when one stays open
export async function closeAllDocs() {
  keepView = true;
  // (one that an Undo reopens while the others close: closed too, #9391)
  try {
    if (await savesFollowed() === 'late') return stillSaving();
    while (docsState.docs.length) {
      const d = docsState.docs[0], saved = await savedWhole(d);
      if (saved === 'late') return stillSaving();
      if (docsState.docs.includes(d) && !await closeDoc(d, { saved })) return false;
    }
  } finally { keepView = false; }
  dispatchEvent(new CustomEvent('silinx:project-left'));   // (the bench's steps kept, dropped: web/js/kept-steps.js, #11787)
  return true;
}
// (what follows a save not done in its time, web/js/state-docs.js: the project not left, its changes neither lost nor
// written in another)
function stillSaving() { logError(`Project "${S.project.name}" is still being saved: it stays open. Try again in a moment.`); return false; }
// a document of the project being left saved, and what follows its save ended (a device placed on the bench: the command
// that writes it, #7536, which may close the document and open it again; its sources back): the next project's opening
// would have it lost, or written there (#9934). Whether it was saved: a command that failed, said, leaves it to save, asked
// about as any document that cannot be. It waits for no command of the user's nor for an opening, only for its own writes.
async function savedWhole(d) {
  for (;;) {
    const edits = d._edits, saved = await flushDoc(d);
    const followed = await savesFollowed();
    if (followed === 'late') return followed;
    if (!followed) return saved;
    if (d.closed || !d.dirty) return true;
    if (d._edits === edits) return false;   // (edited meanwhile: saved again)
  }
}
/** The documents of the project left that an Undo reopened since closeAllDocs, while the next project was read: dropped once
 *  the next one is there, never shown nor saved in it (#9391). The view kept for it is left as it is. */
export async function dropLateDocs() {
  keepView = true;
  try { for (const d of docsState.docs.filter(x => x.project)) { d.dirty = false; await closeDoc(d); } } finally { keepView = false; }
}
/** The open project's view state now: { open, active, page, view, split } (kept per project; a design link's, #2886). */
/** Where the user is: the open documents (their keys: `key`, a view state's, or a follower's, liveKeyOf), the one in front,
 *  the left pane's page, the Design view, the split. */
export function currentViewState(key = reopenKey) {
  const open = docsState.docs.filter(d => d.project === S.project.name && REOPEN.some(([re]) => re.test(key(d)))).map(key);
  const active = docsState.active && key(docsState.active);
  return { open, active: open.includes(active) ? active : null, page: panes.leftPage || null, view: designState.view, split: splitKeys(key, open) };
}
// a project opening, its kept view not read yet: a tab clicked meanwhile saves none over it (its documents would be lost)
let viewHeld = false;
/** The documents of a project being left closed: its view held from now on, a tab clicked before the next one is read saves
 *  none over it either (#11270), until viewOpening(false), at the end of the opening or of the closing. */
export const viewLeaving = () => { viewHeld = true; };
export const viewOpening = (on) => { viewHeld = on; if (on) watchChosen(); };
// the document the user brought to the front since the project began to open (#9965), and the first documents Silinx opens
// itself (a new project's), never taken for the user's; held weakly, a closed document not kept in memory (#10101)
let usersDoc = null, firsts = [], watching = false;
function watchChosen() {
  usersDoc = null; firsts = [];
  if (watching) return;
  watching = true;
  addEventListener('silinx:doc-activated', ({ detail: { doc } }) => {
    if (!keepView && doc.project === S.project?.name && !firsts.some(p => doc.id.endsWith(`:${p}`))) usersDoc = new WeakRef(doc);
  });
}
/** The first document of a project just made (`path`: its bench, its program) opened: in front, but behind the one the user
 *  brought to the front meanwhile (#9965), with the tab of the side panel they clicked (#9915). */
export async function openFirstDocument(path) {
  firsts.push(path);
  await openFile(path);
  const theirs = usersDoc?.deref();
  if (!theirs || !docsState.docs.includes(theirs)) return;
  activateDoc(theirs);
  if (panes.leftChosen) showLeftPage(panes.leftChosen);
}
export function saveViewState() {
  if (keepView || viewHeld || !S.project) return;
  try { localStorage.setItem(VIEW_KEY(S.project.name), JSON.stringify(currentViewState())); } catch { /* storage unavailable */ }
}
function savedViewState(name) {
  try { const v = JSON.parse(localStorage.getItem(VIEW_KEY(name)) || 'null'); return v && Array.isArray(v.open) ? v : null; } catch { return null; }
}
/** Reopens the project's documents as they were; false when nothing was kept (a first opening). `page`: its kept left page
 *  too (at start-up; else the project opens in Design, #1171, the kept one not shown on the way, #10093). */
export async function restoreViewState(name, { page = true } = {}) {
  const v = savedViewState(name);
  if (!v) return false;
  await applyViewState(page ? v : { ...v, page: null }, { keepFront: true });
  return true;
}
/** A view state ({ open, active, page, view, split }: a kept one, or a design link's, #2886) put on the page: its
 *  documents reopened (those of REOPEN's kinds that open in this project), the split, the one in front. keepFront
 *  (a project's own view reopened as it opens): a document brought to the front meanwhile by another (the user, a
 *  followed owner) stays there, the kept one behind it (#5627: a follower's file covered by the Design Summary). */
export async function applyViewState(v, { keepFront = false } = {}) {
  keepView = true;
  let front = keepFront && docsState.docs.includes(docsState.active) ? docsState.active : null;
  const other = ({ detail: { doc } }) => { if (!v.open.includes(reopenKey(doc))) front = doc; };
  if (keepFront) addEventListener('silinx:doc-activated', other);
  try {
    if (v.view === 'sim' || v.view === 'impl') { if (v.view !== designState.view) setView(v.view); }
    if (['design', 'sim', 'impl', 'files', 'teaching', 'collab'].includes(v.page)) showLeftPage(keepFront && panes.leftChosen || v.page);   // (keepFront: the tab the user chose as it opens, over the kept one; impl, sim: the Implementation and Simulation tabs, #8388, #8545)
    for (const id of v.open) {
      const [re, open] = REOPEN.find(([r]) => r.test(id)) || [];
      if (!re) continue;
      try { await open(...re.exec(id).slice(1)); } catch { /* a document that cannot open any more */ }
    }
    restoreSplit(v.split, k => docsState.docs.find(d => reopenKey(d) === k), v.open);   // (in the kept order, #2887)
    removeEventListener('silinx:doc-activated', other);
    const active = front && docsState.docs.includes(front) ? front : v.active && docsState.docs.find(d => reopenKey(d) === v.active);
    if (active) activateDoc(active);
    if (keepFront && active && active === front) usersDoc = new WeakRef(front);   // (the user's, while the others were reopened, #9965)
  } finally { keepView = false; removeEventListener('silinx:doc-activated', other); }
  saveViewState();
}
