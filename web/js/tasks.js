// The Tasks interface (#782, #804), which became the Silinx one (#1149): the Silinx interface's layout, organised
// around the tasks of a lab session: Design alone now (Emulate retired, #8051; Implement the side panel's Implementation tab, #8388;
// Simulate its Simulation tab, #8545: one side panel, the maintainer's decision). It has the Silinx
// look (<html data-ui="silinx">) and a layout of its own (data-layout="tasks", web/css/tasks.css):
// - a task switcher in the header (a tab bar at the bottom of a narrow screen, NARROW_QUERY), each task
//   with a state dot from its processes' status; its labels give way when the header is short of room
//   (fitHeader: the other tasks' first, then all; #839);
// - each task with its own arrangement, kept per viewer (localStorage TASKS_KEY): the side panel open or
//   folded into the activity bar (on a narrow screen too: docked, not a drawer, #1463), the messages open or folded to
//   their tabs, a document maximized or not, and its documents (the tabs of the other tasks are hidden),
//   the last one in front; a document brought to the front makes its task the current one;
// - the messages: the bottom panel's message centre (web/js/messages.js, #798; every interface's: #925), its filter
//   following the task;
// - the side panel's Simulation tab (web/js/tasks-sim-tab.js; the Simulate task's own side panel until #8545, #800): the
//   test benches, or SSim's Instances and Objects; the waves are documents as any other (web/js/tasks-sim.js);
// - Try it's board: on the bench's drawing, the circuit editor's zoom (#8372; its own view, web/js/tasks-emu.js's fit, #801,
//   #1021, gone with its phase 6);
// - Design's Implementation tab (web/js/tasks-impl.js; the Implement task's until #8388, #802): the top's Processes, the
//   Design Summary as cards; it programs the board too (#1172: no Program task): iMPACT, arranged by web/js/tasks-prog.js
//   (#803), its Processes' Configure Target Device and the Design Summary's Program the board… open it;
// - a task whose document is single by nature (Simulate: SSim; Program: iMPACT, one each,
//   web/js/viewers.js) shows no tab bar: what the tab said (the module, the model) and its close are in the task's
//   bar (#854);
// - the task's bar (the toolbar's right end): the fold and maximize buttons and the task's main action
//   (the Silinx toolbar's design-flow buttons, [data-step]), also offered when the task has no document.
// A document is maximized by double-clicking its tab, Ctrl/Cmd+Shift+Enter or the bar's button.
// The task of a document, the arrangements and the kept state (taskOfDoc, arrangement, readState,
// taskDot) have no DOM and are unit tested (test/tasks.test.js).

import { h } from './ui.js';
import { api } from './api.js';
import { icons } from './icons.js';
import { layoutToggled } from './layout-fit.js';
import { messagesTask, initMessages } from './messages.js';
import { mountSimPanel, benchTree } from './tasks-sim-panel.js';
import { placeSimToolbar, refreshBench, simChoices, simTarget, simulate } from './tasks-sim.js';
import { SIM_PAGE, isSimDoc, mountSimTab, placeSimLeft, refreshSimTab, simFront } from './tasks-sim-tab.js';
import { IMPL_PAGE, implFront, implementationEnded, mountImplTab, refreshImplTab } from './tasks-impl.js';
import { arrangeProgram, initProgram } from './tasks-prog.js';
import { initCheckMessages } from './tasks-check.js';
import { initTreeMenus } from './tasks-menus.js';
import { prefKey } from './prefs.js';
import { isNarrow } from './narrow.js';
import { SILINX, allTasks, barTasks, hasTask } from './tool-descriptors.js';
import { panes } from './state-panes.js';
import { docsState } from './state-docs.js';
import { designState } from './state-design.js';
import { procState } from './state-proc.js';
import { trustedHtml } from './trusted-html.js';

// the tasks, from the tools' descriptors (#2311; a tool shows its own: refreshDots): the task bar's, not Implement's nor
// Simulate's, pages of the side panel since #8388 and #8545: Design's alone
const TASK_DEFS = barTasks();
const taskField = f => Object.fromEntries(TASK_DEFS.map(t => [t.id, t[f]]));
export const TASKS = TASK_DEFS.map(t => t.id);
export const TASK_LABEL = taskField('label');
const TASKS_KEY = prefKey('silinx.tasks');
// (Simulate's too, the Simulation tab in front: its empty page's text, #8545)
const SIM_DEF = allTasks().find(t => t.id === 'sim');
const STEP = { ...taskField('step'), sim: SIM_DEF?.step };
const ACTION = { ...taskField('action'), sim: SIM_DEF?.action };
const NO_BENCH = 'The project has no test bench yet: create one with the wizard, or choose a module to simulate with stimuli drawn in SSim.';
// (a multi-device project's, #5581: its tree's Simulate Bench and Simulate Node)
const SYSTEM_SIM = 'Simulate the bench: Simulate Bench runs its nodes together, a node\'s Simulate Node that node alone; the run opens here.';
// (the Implementation and Collaboration tabs in front: their own pages, as Start's, Design's and Simulate's, #8872)
const HINT = { ...taskField('hint'), sim: SIM_DEF?.hint, impl: 'Run the implementation\'s processes from the Implementation panel.',
  collab: 'Share the project, live or as a copy, or keep it in a Git repository, from the Collaboration panel.' };
const NO_PROJECT = 'Open or create a project.';
const L = body => `<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const ICON = {
  edit: L('<path d="M4 20l1.2-4.8L15.5 4.9a2.1 2.1 0 0 1 3 3L8.2 18.2z"/><path d="M14 6.5l3.5 3.5"/>'),
  sim: icons.mWave,
  impl: icons.mBolt,   // (the task bar's Implement and Collaborate, the side panel's tabs, #8388)
  collab: icons.mCollab,
  home: icons.mHome,   // (no project: the Start page's, #8388)
  max: L('<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>'),
  side: icons.mPanel,
  msgs: L('<path d="M4 4h16v12H9l-5 4z"/>'),
  close: L('<path d="M6 6l12 12M18 6L6 18"/>'),
};
/** The Design task's icon, a pen (its page's, the split view's empty side, #1720): an SVG's markup. */
export const DESIGN_ICON = ICON.edit;

// the side panel and the messages of a task the first time (the task in front gets the space)
const DEFAULTS = {
  edit: { side: true, console: true },
};

/** The task of a document: its id's (an HDL file from the Simulation tree Simulate's too, doc.task, before #8545, #1332). */
const taskOf = d => taskOfDoc(d.id);

/** Whether a document shows a board running: a drawing running the bench's Try it (`boardRun`, web/js/circuit-try-bench.js,
 *  #8503: its board the room it takes, as Try it's own view's did, #5299, gone with #8372 phase 6). */
export const isBoardRun = d => !!d?.boardRun;

/** The task a document belongs to, by its id (web/js/app.js openDoc and its callers): Design's, every one. */
// (the simulations, #1161, #5337, #5581, Design's since Simulate became the side panel's Simulation tab, #8545; a build file, a
// report, the RTL and Technology schematics, iMPACT, the capture, the Design Summary since the Implement task became its
// Implementation tab, #8388; I/O Pin Planning and the constraints files since #8085)
export function taskOfDoc() { return 'edit'; }

/** The kept state (TASKS_KEY's JSON) checked: { task, tasks: { <task>: { side?, console?, max?, doc? } } }. */
export const STATE_V = 2;   // (the kept state's version, #1415)
export function readState(raw) {
  let v = null;
  try { v = JSON.parse(raw); } catch { /* none kept, or not ours */ }
  // (the Program task of before, #1172, and the Implement task, #8388: Design with its Implementation tab in front; the Simulate
  // task, #8545: its Simulation tab)
  const page = v?.task === 'prog' || v?.task === 'impl' ? IMPL_PAGE : v?.task === 'sim' ? SIM_PAGE : null;
  const out = { task: TASKS.includes(v?.task) ? v.task : 'edit', tasks: {}, ...(page ? { page } : {}) };
  // (Simulate's side's state, kept before its side panel changed, dropped once, #1415: gone with the Simulate task, #8545)
  for (const t of TASKS) {
    const k = v?.tasks?.[t] || {}, a = {};
    for (const f of ['side', 'narrowSide', 'console', 'max']) if (typeof k[f] === 'boolean') a[f] = k[f];
    if (typeof k.doc === 'string') a.doc = k.doc;
    out.tasks[t] = a;
  }
  return out;
}

/** A task's arrangement: what the viewer left, else its defaults; on a narrow screen too the side panel docked beside
 *  the document, not a drawer (#1463); Design's folded there at first when a board is open (`board`, #5299: the Emulate
 *  task's before #8051), the board its room, the viewer's choice there kept apart (narrowSide). */
export function arrangement(task, kept = {}, narrow = false, board = false) {
  const a = { ...DEFAULTS[task], max: false, ...kept };
  if (narrow && board && task === 'edit') a.side = kept.narrowSide ?? false;
  return a;
}
/** The kept state once a project is opened (#1557): every task's side panel and messages open, no document maximized,
 *  whatever the viewer left; Design's side panel on a narrow screen with a board back to its default (folded, the board
 *  its room, #1463); the task in front and each task's document kept. */
export function openedState(st) {
  const tasks = {};
  for (const t of TASKS) {
    const { narrowSide, ...k } = st.tasks[t] || {};
    tasks[t] = { ...k, side: true, console: true, max: false };
  }
  return { ...st, tasks };
}
/** The kept state once the project is closed (#2169): Design's side panel shown (the Start page in it), no document
 *  maximized, whatever the viewer left; the other tasks as they were. */
export function closedState(st) {
  return { ...st, tasks: { ...st.tasks, edit: { ...(st.tasks.edit || {}), side: true, max: false } } };
}

// the tasks whose document is single by nature: a new one replaces the old one
export const SINGLE = [];   // (none: Simulate its tabs, several simulations open, #1161; Emulate's board its tab, #1426, Design's since #8051)
/** What a document's title says of it: "SSim (top, Post-Synthesis)" → { module: 'top', model: 'Post-Synthesis' }
 *  (a behavioural model: null); a title with no module (iMPACT): { module: null, model: null }. */
export function docDetail(title) {
  const m = /\(([^,()]+)(?:, ([^()]+))?\)$/.exec(String(title || ''));
  return { module: m ? m[1].trim() : null, model: m?.[2]?.trim() || null };
}

const RANK = { err: 4, running: 3, stale: 2, warn: 1, ok: 0 };
/** A task's state dot from the processes' status (procState.status), with the tool's list of them: 'err' | 'running' | 'stale' | 'warn' | 'ok' | null. */
export function taskDot(task, status = {}, tool = SILINX) {
  const ids = tool.tasks.find(t => t.id === task)?.dots || [];
  let worst = null;
  for (const id of ids) { const s = status[id]; if (s in RANK && (worst === null || RANK[s] > RANK[worst])) worst = s; }
  return worst;
}
// a dot's meaning: the task button's tooltip (#991)
export const DOT_TEXT = { ok: 'done, no warnings', warn: 'done with warnings', err: 'errors', stale: 'out of date (a source changed)', running: 'running…' };
// the task bar's buttons (#8388, #8545): Design, the task, its Design tab forward; Simulate, Implement and Collaborate, the side
// panel brought forward on its Simulation, Implementation and Collaboration tabs
const BAR_LABEL = { ...TASK_LABEL, sim: 'Simulate', impl: 'Implement', collab: 'Collaborate' };
const BUTTONS = [{ id: 'edit', task: 'edit', page: 'design' }, { id: 'sim', task: 'edit', page: SIM_PAGE }, { id: 'impl', task: 'edit', page: 'impl' }, { id: 'collab', task: 'edit', page: 'collab' }];
/** The tooltip of the task bar's button `t` (edit, sim, impl, collab) with its dot `dot` (taskDot; null: no dot, its name only). */
export const taskTitle = (t, dot) => dot ? `${BAR_LABEL[t]} — ${DOT_TEXT[dot]}` : BAR_LABEL[t];

// ------------------------------------------------------------------ the page
const root = () => document.documentElement;
const on = () => root().dataset.layout === 'tasks';
let app = null, state = readState(null), lastActive = null, shownTask = null, shownMsgs = null, simPanel = null;
let docsShown = { t: null, n: 0, b: 0 };   // (the current task's documents when tagDocs last ran, b: its boards)

function keep() { try { localStorage.setItem(TASKS_KEY, JSON.stringify({ ...state, v: STATE_V })); } catch { /* storage unavailable */ } }
function load() { try { state = readState(localStorage.getItem(TASKS_KEY)); } catch { state = readState(null); } }
const current = () => state.task;
// a design link's layout (#2886): over the kept arrangement, in this page only, until the viewer changes it
let linkLayout = {};
const boardOpen = () => docsState.docs.some(d => isBoardRun(d) && taskOf(d) === 'edit');
const arr = (t = current()) => ({ ...arrangement(t, state.tasks[t], isNarrow(), boardOpen()), ...(linkLayout[t] || {}) });
// the field the side button sets: the narrow screen's own while a board is open in Design (#5299)
const sideKey = () => (isNarrow() && current() === 'edit' && boardOpen() ? 'narrowSide' : 'side');
/** Changes the current task's arrangement (`patch`: side, console, max), kept. */
function arrange(patch) {
  // (a link's layout shown: the viewer's change keeps it with theirs, #2886)
  const t = current(), a = linkLayout[t] ? arr() : null;
  if (a) { Object.assign(state.tasks[t], { side: a.side, console: a.console, max: a.max }); delete linkLayout[t]; }
  Object.assign(state.tasks[t], patch); keep(); apply();
}
// by the user: the side panel, the messages or the document maximized toggled (a drawing in front: Full View, #1203)
function toggle(patch) { arrange(patch); layoutToggled(); }

/** The task in front (`t`), its arrangement and its document; `fromDoc`: its document is already in front. */
function setTask(t, { fromDoc = false } = {}) {
  if (!TASKS.includes(t) || (t !== 'edit' && app && !app.S.project)) return;   // (no project: Design only, #1260)
  if (app && !hasTask(app.projectTool(), t)) return;   // (a task the tool does not have, #2311)
  state.task = t;
  keep();
  // (the task's document already in front stays there: a project's opening, its kept view's or the user's own document
  // in front, not Design's last opened, the Design Summary reopened behind it, #5627, #8388)
  if (!fromDoc && app && !(docsState.active && docsState.docs.includes(docsState.active) && taskOf(docsState.active) === t)) {
    const docs = docsState.docs.filter(d => taskOf(d) === t);
    const want = docs.find(d => d.id === state.tasks[t].doc) || docs.at(-1);
    if (want && want !== docsState.active) app.openDoc({ id: want.id });
  }
  apply();
}

/** The layout now (#2886: a design link's): { task, side, console, max }; null outside the Silinx interface. */
export function layoutNow() {
  if (!on()) return null;
  const a = arr();
  return { task: current(), side: !!a.side, console: !!a.console, max: !!a.max };
}
/** A design link's layout on the page (#2886): the task and its arrangement, for this page only, not kept as the
 *  viewer's (what the viewer then changes is). */
export function applyLayout({ task, side, console, max } = {}) {
  if (!on() || !app?.S.project) return;
  const t = TASKS.includes(task) && hasTask(app.projectTool(), task) ? task : current();
  linkLayout = { [t]: { side: !!side, console: !!console, max: !!max } };
  if (t !== current()) setTask(t); else apply();
  // (a link of the Simulate or Implement task, before #8545 and #8388: its tab)
  const page = task === 'sim' ? SIM_PAGE : task === 'impl' || task === 'prog' ? IMPL_PAGE : null;
  if (page && hasTask(app.projectTool(), page)) app.showLeftPage(page);
}

/** Puts the current task and its arrangement on the page. */
function apply() {
  const r = root();
  if (!on()) { if (document.getElementById('task-bar')) { unbuild(); placeSimLeft(false); placeSimToolbar(false); arrangeProgram(false); dispatchEvent(new Event('resize')); } return; }
  build();
  const t = current(), a = arr(t);
  const changed = t !== shownTask;
  shownTask = t;
  // (the messages' filter the tab's: the Implementation tab in front, Implementation's, as Implement's was, #8388; the
  // Simulation tab, Simulation's, as Simulate's was, #8545; Design's otherwise)
  const msgs = implFront() ? 'impl' : simFront() ? 'sim' : t;
  if (msgs !== shownMsgs) { shownMsgs = msgs; messagesTask(msgs); }
  if (simFront()) refreshBench(app);
  r.dataset.task = t;
  // (the Processes drawn again once the task is set, #1208: the Implementation tab's the top's, web/js/processes.js)
  if (changed && app) app.renderProcesses();
  r.dataset.side = a.side ? 'open' : 'folded';
  r.dataset.console = a.console ? 'open' : 'folded';
  r.dataset.max = a.max ? 'on' : 'off';
  const pressed = barButton(t, panes.leftPage);
  for (const b of document.querySelectorAll('.task-btn')) b.setAttribute('aria-current', String(b.dataset.task === pressed));
  fitHeader();
  const bar = document.getElementById('task-bar'), view = document.getElementById('task-view');
  if (bar) {
    // (maximized: the side panel and the messages hidden, their buttons not pressed, #1484)
    view.querySelector('[data-act=side]').setAttribute('aria-pressed', String(a.side && !a.max));
    view.querySelector('[data-act=console]').setAttribute('aria-pressed', String(a.console && !a.max));
    view.querySelector('[data-act=max]').setAttribute('aria-pressed', String(a.max));
  }
  tagDocs();
  // (the editors, the waves and the board measure their space again)
  dispatchEvent(new Event('resize'));
  arrangeProgram(true);
}

// each document and its tab say their task (the CSS shows the current task's only)
function tagDocs() {
  const S = app?.S;
  if (!S) return;
  placeSimToolbar(on(), S, app.projectTool?.());   // (SSim's toolbar in its wave window's line: #1026; its model, #1353)
  let mine = 0, only = null, boards = 0;
  for (const d of docsState.docs) {
    const t = taskOf(d);
    if (d.el.dataset.task !== t) d.el.dataset.task = t;
    if (d.tab.dataset.task !== t) d.tab.dataset.task = t;
    if (t === current()) { mine++; only = d; if (isBoardRun(d)) boards++; }
  }
  // (the task's last document closed while maximized: maximize left, the side panel and the messages shown again, kept,
  // #1564)
  const was = docsShown;
  docsShown = { t: current(), n: mine, b: boards };
  if (on() && !mine && was.t === current() && was.n > 0 && arr().max) { arrange({ max: false }); return; }
  // (a board on a narrow screen, #5299: Design's side panel folded once one opens, shown again once the last is closed)
  if (on() && isNarrow() && current() === 'edit' && was.t === 'edit' && !was.b !== !boards) {
    if (!boards) { delete state.tasks.edit.narrowSide; keep(); }
    apply(); return;
  }
  // (the Simulation tab's page: a simulation's Instances and Objects, else the test benches, #8545)
  const simLeft = placeSimLeft(on());
  // a task whose document is single by nature: no tab bar (none open: its page); the document's module and model,
  // and its close, in the task's bar (#854)
  const single = on() && SINGLE.includes(current()) && mine <= 1;
  const r = root();
  if (single) r.dataset.single = 'on'; else delete r.dataset.single;
  // (no document of the task open: no tab bar either, its page alone, #1289)
  if (on() && !mine) r.dataset.nodocs = 'on'; else delete r.dataset.nodocs;
  const info = document.getElementById('task-doc');
  if (info) {
    const doc = single && mine === 1 ? only : null;
    info.hidden = !doc;
    const { module, model } = docDetail(doc?.title);
    info.querySelector('.task-doc-mod').textContent = doc ? module || doc.title : '';
    info.querySelector('.task-doc-model').textContent = !doc || !module ? '' : model || (isSimDoc(doc) ? 'Behavioral' : 'Behavioral (RTL)');
    info._doc = doc;
  }
  const empty = document.getElementById('task-empty');
  if (empty) {
    empty.hidden = !on() || mine > 0;
    // (no project: Start, the Start page's icon and what to do, #8388; Simulate's with the Simulation tab in front, as the
    // Simulate task's page was, #8545; Implement's and Collaborate's with theirs, #8872; Design's otherwise)
    const start = !app?.S.project, sim = !start && simFront();
    const page = sim ? 'sim' : !start && implFront() ? 'impl' : !start && panes.leftPage === 'collab' ? 'collab' : current();
    empty.querySelector('h2').textContent = start ? 'Start' : BAR_LABEL[page];
    if (start) delete empty.querySelector('h2').dataset.i18nTask;
    else empty.querySelector('h2').dataset.i18nTask = 'Design';   // ("Projetar", not "Projeto": the Design pane's, #1046, #4953)
    empty.dataset.start = start ? 'on' : 'off';
    // (Simulate with no test bench yet: one to create, or a module simulated with stimuli drawn in SSim: #917, #1291)
    const sysSim = sim && benchTree(app.S.project);
    const noBench = sim && !sysSim && !simChoices(app.S.project, app.S.modules).benches.length;
    empty.querySelector('p').textContent = start ? NO_PROJECT : sysSim ? SYSTEM_SIM : noBench ? NO_BENCH : HINT[page];
    empty.querySelector('.ico').innerHTML = trustedHtml(start ? ICON.home : ICON[page]);
    const go = empty.querySelector('button');
    go.textContent = ACTION[page] || '';
    go.disabled = !mainEnabled();
    go.hidden = true;   // (no task's page has a button: their side panels' processes, #1349, #1376, #1367, #1420)
  }
  // (the Simulation tab's test benches whenever it shows no simulation: the wizard's row whenever there is a design module to
  // test, a bench or not, #1312, #1376; a test bench's HDL open beside, #1396)
  simPanel?.refresh(on() && !!app?.S.project && !simLeft);
}

const stepButton = (t = current()) => document.querySelector(`#toolbar .m-step[data-step="${STEP[t]}"]`);
// (Simulate runs the test bench, whatever is selected: #800; the Simulation tab in front, #8545)
const simPage = () => !!app?.S.project && simFront();
const mainEnabled = () => (simPage() ? !!simTarget(app.S.project, app.S.modules) : !!stepButton(current())?._enabled?.());
/** The current task's main action: the design-flow button of the Silinx toolbar; Edit's Check checks the selected
 *  module, a test bench with the simulation's sources (one tree, no views: #799). */
async function runMain() {
  if (!mainEnabled()) return;
  if (simPage()) { simulate(app); return; }
  const b = stepButton(), mod = panes.sel?.module;
  if (current() === 'edit' && mod && designState.modules.find(m => m.name === mod)?.role === 'sim') {
    const { checkSyntax } = await import('./processes.js');   // (not at load: processes.js loads the app)
    checkSyntax(mod, true);
    return;
  }
  b.click();
}

// a document brought to the front: its task comes to the front; the task remembers it
function followActive() {
  const d = app?.S.active;
  if (!on()) return;
  // (none left in front: the last one forgotten, the next one opened not taken for one in its place, #6710)
  if (!d) lastActive = null;
  if (!d || d === lastActive) { tagDocs(); return; }
  // (the document in front was closed and another came forward in its place: the task stays, its page shown, #854)
  const closed = lastActive && !app.S.docs.includes(lastActive);
  lastActive = d;
  // (and the task's own last document in its place, when it has one: not another task's, hidden, #2492)
  const own = closed && taskOf(d) !== current() && app.S.docs.findLast(x => taskOf(x) === current());
  if (own) { app.activateDoc(own); return; }
  if (closed && taskOf(d) !== current()) { tagDocs(); return; }
  // (a document opened behind, with the project (its Design Summary): the task stays the viewer's, until it is brought to the front)
  if (d.background && !d._taskSeen) { d._taskSeen = true; tagDocs(); return; }
  // (a project's documents reopened as it opens: each stays its task's, none brings its task forward, #8359; the project
  // opens in Design, #1171, or at start-up in the task that was in front, #1337)
  if (document.documentElement.hasAttribute('data-restoring')) { d._taskSeen = true; tagDocs(); return; }
  d._taskSeen = true;
  const t = taskOf(d);
  state.tasks[t].doc = d.id;
  keep();
  followPage(d);
  if (t !== current()) setTask(t, { fromDoc: true }); else tagDocs();
}
// The side panel's hierarchy page a document brings forward when it comes to the front (#8840, followPage below): a
// simulation, a test bench's source or its coverage the Simulation tab; a drawing or a design source (HDL, C) the Design
// tab; the Design Summary and iMPACT the Implementation tab; any other none, the page stays as it is: I/O Pin Planning (the
// design's, opened from the Design pane and from the Implementation tab alike, #8085), the RTL and Technology schematics (a
// module's menu's too), the FPGA View, the flow's reports, a constraints file, a merge, a diff, a lab's documents. No DOM:
// unit tested (test/doc-page.test.js).
const SIM_IDS = /^(isim|syswaves|syssim|coverage)(:|$)/;
const IMPL_IDS = /^(summary|impact)(:|$)/;
// (the drawings and what is made of them, the related views of a source: web/js/drawings*.js, related-docs.js, c-source.js…)
const DESIGN_IDS = /^(sch|asm|fsm|pn|circ|tt|regs|sym|part|circsch|fsmsch|ttsch|comp|comphdl|chdl|casm|cmodel|tr|asmfsm|fsmasm|pnfsm|crep):/;
// a design source's file: an HDL, a C or C++ one, a processor's program
const SOURCE = /\.(vhd|vhdl|v|vh|sv|svh|c|h|cpp|hpp|cc|s|asm|py|ino)$/i;

/** The page ('sim', 'impl', 'design') the document `d` brings forward, or null: none. `modules` the project's
 *  ({ name, file, role }: role 'sim', a test bench's; its files' { file, role } too, a test bench not compiled yet). */
export function pageOfDoc(d, modules = []) {
  const id = String(d?.id || '');
  if (!id) return null;
  if (SIM_IDS.test(id)) return 'sim';
  if (IMPL_IDS.test(id)) return 'impl';
  if (DESIGN_IDS.test(id)) return 'design';
  const path = d.path || (/^file:(.+)$/.exec(id)?.[1] ?? '');
  if (!path) return null;
  const mods = modules.filter(m => m.file === path);
  if (mods.some(m => m.role === 'sim')) return 'sim';
  if (mods.length || SOURCE.test(path)) return 'design';
  return null;
}
// the side panel's hierarchy tabs, which a document brought to the front chooses among (#8840), and the pages it chooses
// from: those and the Start page (#8871: the Start tab in front, a document's tab chosen brings its tab forward)
const HIERARCHY_PAGES = ['design', SIM_PAGE, IMPL_PAGE];
const FOLLOW_FROM = ['start', ...HIERARCHY_PAGES];
/** The side panel's tab of the document `d` brought to the front (#8840, pageOfDoc above): a test bench or a simulation
 *  the Simulation tab, a drawing or a design source the Design tab, the Design Summary or iMPACT the Implementation
 *  tab; only while one of them or the Start page is in front (#8871; not the Files, Collaboration or Teaching page the
 *  viewer is on), but a simulation from any page, its Instances and Objects there (#8545, as the Simulate task came
 *  forward before); the others never on a follower's page (a shared project followed: its tab the owner's, web/js/collab-activity.js). */
function followPage(d) {
  if (!app.S.project) return;
  // (the project's files' roles too: a test bench's source the library does not hold yet)
  const page = pageOfDoc(d, [...(app.S.modules || []), ...(app.S.project.files || []).map(f => ({ file: f.path, role: f.role }))]);
  if (!page || page === panes.leftPage) return;
  // (a simulation from any page, #8545; the others only from a hierarchy tab or the Start page, #8871, and never on a
  // follower's page, whose tab is the owner's, #4002: the owner's documents arrive there, the Design Summary in front with
  // the owner on Design)
  if (!(page === SIM_PAGE && isSimDoc(d)) && (!FOLLOW_FROM.includes(panes.leftPage) || app.following?.())) return;
  const tab = document.querySelector(`#left-tabs .tab[data-page="${page}"]`);
  if (!tab || tab.hidden) return;   // (a tool with no simulation or no implementation: no such tab)
  showPage(page);
}
// a tab of the side panel in front, the panel shown if it was folded (#8545)
function showPage(page) {
  if (!arr().side) arrange({ [sideKey()]: true });
  app.showLeftPage(page);
}

let implDot = null;
function refreshDots() {
  const st = app?.S.status || {};
  // an implementation ended while Design's Implementation tab is in front (Implement's before #8388): its Design Summary
  // comes forward (#802); not on a follower's page, whose marks are the owner's run's and whose document in front is the
  // owner's (#4862: brought forward there, it was taken for the follower's own choice, browsing alone)
  const now = taskDot('impl', st);
  const front = () => on() && current() === 'edit' && implFront();
  if (implementationEnded(implDot, now) && front() && app.S.project && !api.following) app.openSummary({ wanted: front });
  implDot = now;
  if (on()) arrangeProgram(true);   // (Program's iMPACT, also once its document has its task: #803)
  // no top module: no Design Summary, whether opened behind with the project or restored with its documents (#1295)
  const summary = on() && app?.S.project && !app.S.project.top && app.findDoc('summary');
  if (summary) app.closeDoc(summary);
  // no project: Design (its Start page) only, the other tasks off; a project closed brings Design back (#1260)
  const none = !!app && !app.S.project;
  const tool = app?.projectTool() || SILINX;
  if (none && on() && current() !== 'edit') { setTask('edit'); app.showLeftPage('start'); }   // (its Start page, #1272)
  // (the Implementation and Simulation tabs: there or not, #8388, #8545; no state dot, the Implement and Simulate buttons' alone,
  // #8444)
  if (on()) { refreshImplTab(app, { tool, none }); refreshSimTab(app, { tool, none }); }
  // (no project: every button off, the Start page in front, #8388; Design on before, #1260)
  const collabOff = !!document.querySelector('#left-tabs .tab[data-page="collab"]')?.hidden;
  for (const b of document.querySelectorAll('.task-btn')) {
    const id = b.dataset.task;
    // (Collaborate with no Collaboration tab, no git and no live sharing (#4215): off, the bar's four buttons kept, #8388)
    const off = none || (id === 'collab' && collabOff);
    if (b.disabled !== off) b.disabled = off;
    const absent = id !== 'collab' && !hasTask(tool, id);   // (a task the tool does not have: not there, #2311)
    if (b.hidden !== absent) b.hidden = absent;
    const dot = id === 'collab' ? null : taskDot(id, st, tool);
    const el = b.querySelector('.task-dot');
    if (el.dataset.state !== (dot || '')) el.dataset.state = dot || '';
    const title = taskTitle(id, dot);
    if (b.dataset.title !== title) { b.dataset.title = title; b.title = title; }   // (once per change: translated in Portuguese)
  }
}

/** The task bar's button pressed: the task's, Design's that of the tab in front (Simulation, #8545; Implementation,
 *  Collaboration, #8388). */
export const barButton = (task, page) => task !== 'edit' ? task : page === SIM_PAGE ? 'sim' : page === IMPL_PAGE ? 'impl' : page === 'collab' ? 'collab' : 'edit';

// a button of the task bar pressed: its task in front, and its tab of Design's side panel, the panel shown if it was
// folded (#8388)
function press({ task, page }) {
  setTask(task);
  if (!page || current() !== task || !app?.S.project) return;
  if (!arr().side || arr().max) arrange({ [sideKey()]: true, max: false });   // (folded or maximized: shown, #8545)
  document.querySelector(`#left-tabs .tab[data-page="${page}"]`)?.click();
  // (a phone: the side panel shown on it, web/js/phone.js; Design's keeps the pane, as before)
  if (page !== 'design') dispatchEvent(new CustomEvent('silinx:task-pressed', { detail: { page } }));
}

function taskButton(b) {
  return h('button', { class: 'task-btn', type: 'button', 'data-task': b.id, title: BAR_LABEL[b.id], 'data-i18n-task': 'Design', onclick: () => press(b) },
    h('span', { class: 'ico-inline', html: ICON[b.id] }), h('span', { class: 'lbl' }, BAR_LABEL[b.id]), h('span', { class: 'task-dot' }));
}

// the task switchers, the task's bar and the page of a task with no document: there in the Tasks interface
// only (the other interfaces' pages, their tests and their translations do not have them)
const PARTS = ['task-switch', 'task-tabs', 'task-bar', 'task-empty', 'task-sim-tab', 'task-sim-page', 'task-procs-tab', 'task-view'];   // (their ids)
const PAGE_NAME = { start: 'Start', design: 'Design', test: 'Test', files: 'Files', teaching: 'Teaching', collab: 'Collaboration', [SIM_PAGE]: 'Simulation', [IMPL_PAGE]: 'Implementation' };
function build() {
  const $ = id => document.getElementById(id);
  if ($('task-bar')) return;
  // the toolbar in the header, then the task switch, before its search and Settings (no menu bar: #1321, #6411)
  $('top-actions').before($('toolbar'), h('nav', { id: 'task-switch', class: 'task-switch', 'aria-label': 'Tasks' }, ...BUTTONS.map(taskButton)));
  $('app').append(h('nav', { id: 'task-tabs', class: 'task-switch', 'aria-label': 'Tasks' }, ...BUTTONS.map(taskButton)));   // (below the console: no status bar, #6413)
  const tb = (act, title, ico) => h('button', { class: 'tb-btn', type: 'button', 'data-act': act, title, 'aria-label': title, html: ICON[ico] });
  // the side panel, the messages and the document maximized: at the header's right end, after Settings (#1218, #1314)
  $('settings-btn').after(h('div', { id: 'task-view', role: 'group', 'aria-label': 'Layout' },
    tb('side', 'Show or hide the side panel', 'side'),
    tb('console', 'Show or hide the messages', 'msgs'),
    tb('max', 'Maximize the document (double-click its tab)', 'max')));
  $('toolbar').append(h('div', { id: 'task-bar', role: 'group', 'aria-label': 'Task' },
    h('span', { id: 'task-doc', hidden: true },
      h('span', { class: 'task-doc-mod', 'data-no-i18n': true }), h('span', { class: 'task-doc-model' }),
      h('button', { class: 'tb-btn', type: 'button', 'data-act': 'close', title: 'Close', 'aria-label': 'Close', html: ICON.close }))));
  // (no action button in it: each task's page has it, #1292)
  const onAct = e => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    // (maximized, the side panel's or the messages' button shows them: the document restored, #1484)
    if (act === 'side') toggle(arr().max ? { max: false, [sideKey()]: true } : { [sideKey()]: !arr().side });
    else if (act === 'console') toggle(arr().max ? { max: false, console: true } : { console: !arr().console });
    else if (act === 'max') toggle({ max: !arr().max });
    else if (act === 'close') { const d = document.getElementById('task-doc')._doc; if (d) app.closeDoc(d); }
  };
  $('task-bar').addEventListener('click', onAct);
  $('task-view').addEventListener('click', onAct);
  // (Simulate's page: its title and text, what to simulate in its side panel beside it, #1376)
  $('workspace').append(h('div', { id: 'task-empty', hidden: true },
    h('span', { class: 'ico' }), h('h2'), h('p'), h('button', { class: 'm-step', type: 'button', onclick: runMain })));
  // the side panel's tabs above its pages, the closed pages' name their tooltip (web/css/tasks.css, #984): its Implementation
  // tab after Design (#8388: the Implement task's side panel before, #1160, #1207), then its Simulation tab between them
  // (#8545: the Simulate task's own side panel before, #800, #1376; its width the side panel's, #4627 before)
  mountImplTab(app, $('left-tabs'));
  simPanel = mountSimPanel(app, { simulate: () => simulate(app), page: mountSimTab(app, $('left-tabs')) });
  // (Emulate's Processes and Files, under a tab of their own, #1399, #4609: gone with the task, #8051)
  for (const t of $('left-tabs').querySelectorAll('.tab')) t.title = PAGE_NAME[t.dataset.page];
  // (the Implementation tab holds the project's tree and its processes alone: no list of the flow's files above them, the
  // constraints and the memory images under the top, #4609, #8388, gone with #8444; the Files view lists them)
  // (the Design page's Add Source (New Source and Import Source, #6417): each device's row's [Add Source], #5873, web/js/design-bench.js;
  // above the tree before, #1210, #1501; its Check Design and Close Project: the project's and the device's menus, under the
  // tree before, #1309, #5939)
  // the Implementation tab's Processes (I/O Pin Planning and Program FPGA: the project's and the device's menus,
  // web/js/device-menu.js, a bar above them before #5939, #1398)
  // (the Files page's Add to Project and Add Copy to Project, #1214: its files' and folders' menus, a bar above it before #5939)
  app.renderHierarchy();   // (one tree, no views: #799)
  app.renderProcesses();
  refreshDots();
}
// The header's room (#839): every label of the switcher if they fit, else the current task's only, else none,
// else a shorter project name too (#topbar data-fit; the window's width, the language and a development
// build's Development menu decide it, not a fixed width).
const FIT_STEPS = ['', 'current', 'icons', 'tight'];
function fitHeader() {
  const sw = document.getElementById('task-switch'), top = document.getElementById('topbar');
  if (!sw || !on()) return;
  for (const fit of FIT_STEPS) {
    if (top.dataset.fit !== fit) top.dataset.fit = fit;
    if (!sw.getClientRects().length || top.scrollWidth <= top.clientWidth) return;   // (hidden on a narrow screen: the tab bar)
  }
}

function unbuild() {
  for (const id of PARTS) document.getElementById(id)?.remove();
  simPanel = null;
  document.getElementById('topbar').after(document.getElementById('toolbar'));   // (under the header again, #1321)
  delete document.getElementById('topbar').dataset.fit;
  for (const t of document.querySelectorAll('#left-tabs .tab')) t.removeAttribute('title');
  messagesTask(null);   // (the other interfaces: every source, #925)
  shownTask = shownMsgs = null;
  app.renderHierarchy();
  const r = root();
  for (const k of ['task', 'side', 'console', 'max', 'single', 'nodocs']) delete r.dataset[k];
}

// a reload: the task in front when the page was left, brought back once the last project is reopened at start-up, whatever
// task its reopened documents brought forward (a simulation, Simulate's) — Implement with no top has none of its own (#1337)
let startTask = null, startPage = null;
export function restoreStartTask() {
  const t = startTask, page = startPage;
  startTask = startPage = null;
  if (on() && t) setTask(t);   // (in it already, its own document brought to the front: the reopened ones switched none, #8359)
  // (a page kept by Implement's task, #8388, or Simulate's, #8545: the side panel's Implementation or Simulation tab in front)
  if (on() && page && app.S.project) app.showLeftPage(page);
}

/** The Tasks interface's behaviour; its parts are built while it is the interface. `a` is the app (web/js/app.js). */
export function initTasks(a) {
  app = a;
  load();
  startTask = state.task;   // (the task in front when the page was left: back to it once the project reopens, #1337)
  startPage = state.page || null;   // (Implement's of before, #8388: its tab; kept as Design's from now on)
  if (startPage) { delete state.page; keep(); }
  initMessages(app);   // (the message centre: every interface's, #925)
  initProgram(() => arrangeProgram(on()));
  // (its Errors, else Warnings tab in front, #2803: console.js, imported when used, as tasks.js is in node's tests)
  initCheckMessages((diags) => { import('./console.js').then((c) => c.showProblems(diags)); if (on() && !arr().console) arrange({ console: true }); }, (...a) => app.log(...a));
  initTreeMenus(app, { on, task: () => current() });
  const $ = id => document.getElementById(id);
  // a folded side panel or messages open again when one of their tabs is clicked
  $('left-tabs').addEventListener('click', () => { if (on() && !arr().side) toggle({ [sideKey()]: true }); });
  $('console-tabs').addEventListener('click', () => { if (on() && !arr().console) toggle({ console: true }); });
  // a new error or warning opens the messages (their Errors or Warnings tab in front, web/js/console.js, #2733)
  document.addEventListener('silinx:console-problems', () => { if (on() && !arr().console) arrange({ console: true }); });
  // the bench's Try it started or stopped on a drawing: a board shown or gone (#5299, #8503)
  addEventListener('silinx:board-run', () => { if (on()) tagDocs(); });
  // maximize: a document's tab double-clicked, or Ctrl/Cmd+Shift+Enter
  $('doc-tabs').addEventListener('dblclick', e => { if (on() && e.target.closest('.tab') && !e.target.closest('.tclose')) toggle({ max: !arr().max }); });
  addEventListener('keydown', e => {
    if (on() && (e.metaKey || e.ctrlKey) && e.shiftKey && e.key === 'Enter' && !document.querySelector('.dlg-overlay')) { e.preventDefault(); toggle({ max: !arr().max }); }
  });
  // a document brought to the front that was already in front, behind another task (Design, after the project opened):
  // its task forward (the tabs' observer sees no change then, #1191)
  addEventListener('silinx:doc-activated', e => {
    const { doc, background } = e.detail;
    if (!on() || background || doc !== lastActive || taskOf(doc) === current()) return;
    if (document.documentElement.hasAttribute('data-restoring')) return;   // (a project's documents reopened: #8359)
    state.tasks[taskOf(doc)].doc = doc.id;
    keep();
    setTask(taskOf(doc), { fromDoc: true });
  });
  // a project opened: in Design, its Design page, whatever its documents brought to the front (#1171); every task's side
  // panel and messages shown, whatever was left folded or maximized (#1557)
  addEventListener('silinx:project-opened', () => {
    if (!on()) return;
    state = openedState(state); linkLayout = {};
    setTask('edit');
    app.showLeftPage('design');
  });
  // a project closed: in Design, its side panel shown with the Start page, whatever was left folded or maximized (#2169)
  addEventListener('silinx:project-closed', () => {
    if (!on()) return;
    state = closedState(state); linkLayout = {};
    setTask('edit');
  });
  // the documents: opened, closed, brought to the front
  new MutationObserver(followActive).observe($('doc-tabs'), { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  new MutationObserver(refreshDots).observe($('procs'), { childList: true, subtree: true });
  // Design's page changed: the Implementation tab's messages (#8388)
  new MutationObserver(apply).observe($('left'), { attributes: true, attributeFilter: ['data-page'] });
  // the interface switched (View ▸ Interface), or a narrow screen turned wide
  new MutationObserver(apply).observe(root(), { attributes: true, attributeFilter: ['data-layout'] });
  globalThis.matchMedia?.('(max-width: 1023px)').addEventListener?.('change', apply);
  // the header's room: its width, and what is in it (the menus' labels in another language, the Development
  // menu, the project's name)
  new ResizeObserver(() => fitHeader()).observe($('topbar'));
  new MutationObserver(() => fitHeader()).observe($('topbar'), { childList: true, subtree: true, characterData: true });
  // (no bars' buttons to follow the project since #5939: the rows' menus, #1423 before)
  setInterval(() => { if (on()) { refreshDots(); if (simFront()) { refreshBench(app); tagDocs(); } const g = document.querySelector('#task-empty button'); if (g) g.disabled = !mainEnabled(); } }, 1000);
  apply();
}
