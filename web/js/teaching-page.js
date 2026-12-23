// The Teaching page (#3533): a tab of the Design pane's row (Start, Design, Files, Collaboration,
// Teaching: #4577), in both interfaces, gathering the tools of a class: the guided labs (#3179) and the exercises (#3192), as the Project menu
// has them. The same functions as the menus'; the Start page's Teaching box (#3333) gave way to it. (Its Links and
// Sharing box, gone: the Start page's sharing and git entries, #3699.) The class's tools too, the exercise document's
// (#10119, web/js/teaching-class.js). The tab is the development build's alone (#10119, core/teaching-tab.js).
import { icon } from './icons.js';
import { h } from './ui.js';
import { S } from './app.js';
import { teachingOn } from '/core/teaching-tab.js';

/** The side panel's Teaching tab shown or hidden as core/teaching-tab.js's teachingOn() says (the development build's
 *  alone, #10119); hidden in web/index.html, so that a release never shows it as it starts. */
export function showTeachingTab() {
  const tab = document.querySelector('#left-tabs .tab[data-page="teaching"]');
  if (tab) tab.hidden = !teachingOn();
}

/** Draws the Teaching page (#teach-page); a project's commands disabled with none, by the host's data-project
 *  (web/css/app.css), as the Start page's exports. */
export function renderTeachingPage() {
  const host = document.getElementById('teach-page');
  if (!host) return;
  const command = ([l, ic, f, pj, cls]) => h('div', { class: `entry${pj ? ' start-export' : ''}${cls ? ` ${cls}` : ''}` }, icon(ic), h('a', { onclick: f }, l));
  const box = (cls, title, list) => h('div', { class: `start-box ${cls}` }, h('h3', {}, title), ...list.map(command));
  const tool = f => () => S.project && import('./teaching-class.js').then(m => m[f]());
  const page = h('div', { class: 'page' },
    box('teach-labs', 'Labs and Exercises', [
      ['Guided Labs…', 'help', () => S.project && import('./lab-view.js').then(m => m.guidedLabsDialog()), true],
      ['Exercise…', 'run', () => S.project && import('./exercise-view.js').then(m => m.exerciseDialog()), true]]),
    box('teach-class', 'Class', [
      ['Export Student Copy', 'exportProject', tool('studentCopy'), true],
      ['Classroom Template…', 'mCollab', tool('classroomTemplate'), true],
      ['Class Results…', 'report', tool('classResults'), true]]));
  if (S.project) host.dataset.project = ''; else delete host.dataset.project;
  // kept when it is the same (a click between a press and its release, as the Start page's, #494)
  if (host.firstElementChild?.outerHTML === page.outerHTML) return;
  host.replaceChildren(page);
}
