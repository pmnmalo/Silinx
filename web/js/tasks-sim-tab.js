// The side panel's Simulation tab (#8545, the maintainer's decision: one side panel; the Simulate task's own side panel
// before, #800, #1376), between its Design and Implementation tabs; the task bar's Simulate brings it forward.
// - Its page (#left-pages' [data-page="sim"]) holds what Simulate's side panel held: with no simulation open, the
//   project's test benches, the prompts with none, a multi-device bench's Simulate tree (web/js/tasks-sim-panel.js); with
//   one, a simulation's Instances and Objects (SSim's .isim-left, taken from its document while it is shown here and put
//   back when another one is, or the interface changes): the simulation in front's, else the last one in front while it is
//   open (a source in front then, the simulation's tree beside it, #1343).
// - Its documents are the document area's, as every other (the waves among the sources); a simulation brought to the front
//   brings the tab forward (web/js/tasks.js followActive); the tab chosen (or Simulate) brings the simulation it shows to
//   the front, as the Implementation tab its Design Summary (#8388).
// - A tool with no simulation has no such tab, nor has a closed project.
// simLeftDoc has no DOM and is unit tested (test/tasks.test.js).
import { h } from './ui.js';
import { icons } from './icons.js';
import { hasTask } from './tool-descriptors.js';
import { panes } from './state-panes.js';
import { docsState } from './state-docs.js';

/** The left page of the Simulation tab (panes.leftPage, #left's data-page). */
export const SIM_PAGE = 'sim';
/** Whether the Simulation tab is in front of the side panel. */
export const simFront = () => panes.leftPage === SIM_PAGE;
/** Whether a document is a simulation (SSim's waves: a module's, a bench's; #1161, #5337, #5581). */
export const isSimDoc = d => /^(isim|syswaves|syssim)(:|$)/.test(String(d?.id || ''));

/** The Simulation tab, after the Design tab of `tabs` (#left-tabs), and its page, in #left-pages; chosen, its page in
 *  front. Returns the page (its tree, web/js/tasks-sim-panel.js, goes in it). */
export function mountSimTab(app, tabs) {
  const tab = h('div', { id: 'task-sim-tab', class: 'tab', 'data-page': SIM_PAGE, role: 'tab', tabindex: '0' },
    h('span', { class: 'ico-inline tab-ico', html: icons.mWave }), h('span', { class: 'tab-lbl' }, 'Simulation'));
  const design = tabs.querySelector('.tab[data-page="design"]');
  if (design) design.after(tab); else tabs.append(tab);
  tab.addEventListener('click', () => { panes.leftChosen = SIM_PAGE; app.showLeftPage(SIM_PAGE); simToFront(app); });
  // (SSim's Instances and Objects there, as SSim's own styles have them: .isim)
  const page = h('div', { id: 'task-sim-page', class: 'left-page', 'data-page': SIM_PAGE, hidden: !simFront() },
    h('div', { id: 'task-sim-host', class: 'isim' }));
  document.getElementById('left-pages').append(page);
  return page;
}

/** The simulation the tab shows brought to the front, a source in front (none open: nothing). */
function simToFront(app) {
  const d = simLeftDoc(docsState.docs, docsState.active, shown);
  if (d && d !== docsState.active) app.activateDoc(d);
}

/** The Simulation tab as the project and its tool have it (`tool`: projectTool(); `none`: no project): there only when
 *  the tool simulates; its page left for the Design page when it goes. */
export function refreshSimTab(app, { tool, none }) {
  const tab = document.getElementById('task-sim-tab');
  if (!tab) return;
  const absent = none || !hasTask(tool, 'sim');
  if (tab.hidden !== absent) tab.hidden = absent;
  if (absent && simFront()) app.showLeftPage(none ? 'start' : 'design');
}

/** The simulation whose Instances and Objects the page shows: the one in front (`active`), else the one it showed
 *  (`shown`) while it is still open, else the last one opened (`docs`); null: none open, the test benches' tree. */
export function simLeftDoc(docs, active, shown) {
  if (isSimDoc(active) && docs.includes(active)) return active;
  if (shown && docs.includes(shown)) return shown;
  return docs.filter(isSimDoc).at(-1) || null;
}

// the document whose .isim-left is in the page, and each one's, kept once taken out of its document
let shown = null;
const leftOf = d => (d._simLeft ||= d.el?.querySelector('.isim .isim-left') || null);
/** Puts the simulation's Instances and Objects in the page (`on`: the Silinx interface; else every one back in its
 *  document); returns whether the page shows one. */
export function placeSimLeft(on) {
  const host = document.getElementById('task-sim-host');
  const want = on && host ? simLeftDoc(docsState.docs.filter(d => leftOf(d)), docsState.active, shown) : null;
  if (want === shown && (!want || leftOf(want).parentElement === host)) return !!want;
  if (shown) {
    const left = leftOf(shown);
    // (back in its document, before its splitter; a closed one's gone with it)
    if (docsState.docs.includes(shown)) shown.el.querySelector('.isim-main')?.prepend(left); else left.remove();
  }
  shown = want;
  if (want) host.append(leftOf(want));
  return !!want;
}
