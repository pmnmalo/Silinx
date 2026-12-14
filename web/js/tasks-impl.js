// Design's Implementation tab (#8388: the Implement task of the Tasks interface before, #802, #782), between its Design
// and Files tabs.
// - Its page is the Processes list of the top module, with ISE's names (Synthesize, Implement Design ▸ Translate, Map,
//   Place & Route, Generate Programming File), each with its state, run by a double-click, its other processes
//   (simulation models, timing, power, the FPGA view) in its menu, under the project, its device and its top
//   (web/js/processes.js implTop: the top's whatever the Design page has selected); a multi-device project's its bench's
//   Implement tree (web/js/bench-implement-tree.js); nothing above them (the flow's files, the constraints and the memory
//   images, a list there before #8444: the Files view's). It shows the Design page's Processes panel alone
//   (web/css/tasks.css: #left[data-page]).
// - Its documents are Design's: the Design Summary as cards, its Programming File linking to Program (web/js/summary.js),
//   the reports, iMPACT.
// - The tab carries Implement's state dot; a tool with no implementation (an experimental family's) has no such tab, nor
//   has a closed project.
// - The Design Summary comes to the front when an implementation ends while the tab is in front (implementationEnded,
//   web/js/tasks.js), and when the tab is chosen (#1372's, as choosing Implement did); not with the project (#8388).
// implementationEnded has no DOM and is unit tested (test/tasks.test.js).
import { h } from './ui.js';
import { icons } from './icons.js';
import { hasTask } from './tool-descriptors.js';
import { panes } from './state-panes.js';

/** The left page of the Implementation tab (panes.leftPage, #left's data-page). */
export const IMPL_PAGE = 'impl';
/** Whether the Implementation tab is in front of Design's side panel. */
export const implFront = () => panes.leftPage === IMPL_PAGE;

/** The Implementation tab, after the Design tab of `tabs` (#left-tabs); chosen, its page in front. */
export function mountImplTab(app, tabs) {
  const tab = h('div', { id: 'task-procs-tab', class: 'tab', 'data-page': IMPL_PAGE, role: 'tab', tabindex: '0' },
    h('span', { class: 'ico-inline tab-ico', html: icons.mBolt }), h('span', { class: 'tab-lbl' }, 'Implementation'), h('span', { class: 'task-dot' }));
  const design = tabs.querySelector('.tab[data-page="design"]');
  if (design) design.after(tab); else tabs.append(tab);
  tab.addEventListener('click', () => {
    panes.leftChosen = IMPL_PAGE;
    app.showLeftPage(IMPL_PAGE);
    // (its Design Summary brought forward, as choosing the Implement task did (#1372; #8388, decided at night 2026-12-14:
    // not opened with the project any more): none with no top module, #1287; still wanted once summary.js is loaded,
    // #4021: the tab in front, in Design)
    if (app.S.project?.top) app.openSummary({ wanted: () => implFront() && document.documentElement.dataset.task === 'edit' });
  });
}

/** The Implementation tab as the project and its tool have it (`tool`: projectTool(); `none`: no project): there only when
 *  the tool implements, its dot `dot` (web/js/tasks.js taskDot) and `title` its tooltip; its page left for the Design page when it goes. */
export function refreshImplTab(app, { tool, dot, title, none }) {
  const tab = document.getElementById('task-procs-tab');
  if (!tab) return;
  const absent = none || !hasTask(tool, 'impl');
  if (tab.hidden !== absent) tab.hidden = absent;
  const el = tab.querySelector('.task-dot');
  if (el.dataset.state !== (dot || '')) el.dataset.state = dot || '';
  if (tab.dataset.title !== title) { tab.dataset.title = title; tab.title = title; }   // (once per change: translated in Portuguese)
  if (absent && implFront()) app.showLeftPage(none ? 'start' : 'design');
}

/** An implementation ended: Implement's state dot went from running to done (with or without warnings). */
export const implementationEnded = (prev, now) => prev === 'running' && (now === 'ok' || now === 'warn');
