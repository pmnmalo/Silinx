// The Simulation tab's list with nothing simulated yet (#1376; Simulate's side panel's until #8545, the side panel's
// Simulation tab's page since, web/js/tasks-sim-tab.js; web/css/tasks.css):
// - the project's row (#9129, the maintainer's: the Design pane's and the Implementation tab's top row, its [Add] New Test
//   Bench…), its test benches under it, one under the other (#8875: no device's row, #5789, #7660, nor the design's
//   hierarchy, #8650, #8840), each named with the module it tests (`tb_clock : clock`, #9131, web/js/tasks-sim-rows.js); a
//   test bench's row clicked is simulated (#1378); under it what it instantiates, as SSim's Instances show it once
//   simulated: its unit under test (`uut : module`), and their instances;
// - with none, the module to simulate and the model, each on its prompt, the simulation run once both are chosen (#1378);
//   the Test Bench Wizard is the empty space's menu's New Test Bench… (#1385); the page beside says what to do.
// A simulation open, the page shows SSim's tree.

import { h, popupMenu } from './ui.js';
import { icon } from './icons.js';
import { benchSelect, modelSelect, newBench, promptChoices, refreshBench, simChoices, simTarget } from './tasks-sim.js';
import { benchItems, treeItems } from './tasks-sim-tree.js';
import { benchRows } from './tasks-sim-rows.js';
import { designState } from './state-design.js';
import { hierarchyTree, projectDef } from './task-hierarchy.js';
import { devicesApart } from '../../core/project-devices.js';   // (relative: tasks.js loads in Node too, #4843)
import { systemsOn } from '../../core/build-channel.js';

/** The panel, appended to the Simulation tab's page (`page`): `simulate` runs the test bench chosen. */
// (a multi-device project's tree in place of the test benches, #5581: its System the top; its devices each in its folder by
// what its bench holds, #7925: core/project-devices.js devicesApart)
export const benchTree = pj => !!pj && devicesApart(pj) && systemsOn() && !pj.top;

export function mountSimPanel(app, { simulate, page }) {
  const row = (cls, ico, ...kids) => h('li', {}, h('div', { class: `row ${cls}` }, h('span', { class: 'twisty' }), icon(ico), ...kids));
  const clickable = (r, run) => {
    r.tabIndex = 0;
    r.setAttribute('role', 'button');
    r.addEventListener('click', run);
    r.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); run(); } });
  };
  const choices = h('ul', { class: 'tree task-sim-choices' },
    row('task-sim-choice', 'moduleTop', benchSelect(app)), row('task-sim-choice', 'wave', modelSelect(app)));
  const benches = h('ul', { class: 'tree task-sim-benches' });
  // (a multi-device project's: its System's and its nodes' tree, #5581: web/js/bench-simulate-ui.js, drawn by processes.js)
  const system = h('div', { class: 'task-sim-system', hidden: true });
  // (a test bench's menu and the empty space's, as Design's: #1385; New Test Bench… and Import Test Bench…: the project's
  // and the device's menus, a bar above the tree before #5939; no tabs of its own: the side panel's, #8545, its Files page
  // the side panel's Files tab, #1395 before)
  const panel = h('div', { id: 'task-sim-panel', hidden: true }, h('div', { class: 'task-sim-trees' }, choices, benches, system));
  panel.addEventListener('contextmenu', e => {
    if (e.defaultPrevented || !e.target.closest('.task-sim-trees') || e.target.closest('.row')) return;
    e.preventDefault();
    popupMenu(treeItems(app), e.clientX, e.clientY);
  });
  page.append(panel);

  // a test bench's row (simulated when clicked, its menu), named with the module it tests, its instances under it: its unit
  // under test's among them
  const bench = ({ name, uut, label, children }) => ({ label, ico: 'sim', raw: true, li: 'task-sim-bench', data: { 'data-bench': name, ...(uut ? { 'data-uut': uut } : {}) }, children, row: r => {
    r.title = `Simulate ${name}`;
    clickable(r, () => app.setTop(name, true).then(() => simulate()));   // (its twisty folds it: not a click of the row)
    r.addEventListener('contextmenu', e => { e.preventDefault(); popupMenu(benchItems(app, name), e.clientX, e.clientY); });
  } });
  const prompts = [...choices.children], folded = new Set();
  return {
    /** Its rows as the project is now (`shown`: the panel shown, else as it is). */
    refresh(shown = !panel.hidden) {
      const S = app.S, sys = benchTree(S.project), names = S.project && !sys ? simChoices(S.project, designState.modules).benches : [];
      promptChoices(shown && !names.length && !sys);
      panel.hidden = !shown;
      choices.hidden = true;
      benches.hidden = !S.project || sys;
      system.hidden = !sys;
      refreshBench(app);
      // (drawn again when the project, its test benches or their objects change; the prompts, with no test bench, the list's)
      // (under the project's row, its [Add] the Test Bench Wizard and its menu the empty space's, #9129)
      const defs = S.project && !sys ? [{ ...projectDef(S.project, benchRows(app, names, bench), 'sim'), li: 'task-sim-top',
        tags: [{ id: 'add', text: 'Add', title: 'New Test Bench…', run: () => newBench(app) }],
        row: r => r.addEventListener('contextmenu', e => { e.preventDefault(); popupMenu(treeItems(app), e.clientX, e.clientY); }) }] : [];
      const key = JSON.stringify([S.project?.name ?? null, defs], (k, v) => (k === 'row' ? undefined : v));
      if (benches.dataset.key !== key) {
        benches.dataset.key = key;
        choices.append(...prompts);
        benches.replaceChildren(...hierarchyTree(defs, folded));
        // (under the project's row, as the test benches would be)
        if (S.project && !sys && !names.length) (benches.querySelector('li.task-sim-top > ul') || benches).append(...prompts);
      }
      const cur = S.project ? simTarget(S.project, designState.modules) : null;
      for (const li of benches.querySelectorAll('li.task-sim-bench')) li.firstChild.classList.toggle('sel', li.dataset.bench === cur);
    },
  };
}
