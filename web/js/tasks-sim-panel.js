// The Simulation tab's tree with nothing simulated yet (#1376; Simulate's side panel's until #8545, the side panel's
// Simulation tab's page since, web/js/tasks-sim-tab.js; web/css/tasks.css):
// - under the project and its device (none in a Circuit project), as the Design pane shows them (#5789,
//   web/js/task-hierarchy.js), the device's modules' hierarchy (#8650: its top and their instances, `inst : module`, as the
//   Design pane's; no source's badge) with each test bench under the module it tests, one whose unit under test is not
//   found under the device (web/js/tasks-sim-rows.js, core/sim-hierarchy.js); a test bench's row clicked is simulated
//   (#1378); under it what it instantiates but its unit under test (whose row is its parent);
// - with none, the hierarchy, and the module to simulate and the model, each on its prompt, under the device, the
//   simulation run once both are chosen (#1378); the Test Bench Wizard is the bar's New Test Bench… (#1385); the page beside says what to do.
// A simulation open, the page shows SSim's tree.

import { h, popupMenu } from './ui.js';
import { icon } from './icons.js';
import { benchSelect, modelSelect, promptChoices, refreshBench, simChoices, simTarget } from './tasks-sim.js';
import { benchItems, treeItems } from './tasks-sim-tree.js';
import { designState } from './state-design.js';
import { hierarchyDefs, hierarchyTree, objectsOf } from './task-hierarchy.js';
import { deviceRoots, simRows } from './tasks-sim-rows.js';
import { withMenus } from './device-menu-rows.js';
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

  // a test bench's row (simulated when clicked, its menu), its objects under it but its unit under test (`inst`, its parent)
  const bench = (name, inst = null) => ({ label: name, ico: 'sim', raw: true, li: 'task-sim-bench', data: { 'data-bench': name }, children: objectsOf(app, name, 0, inst), row: r => {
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
      // (drawn again when the project, its device, its test benches or their objects change; the prompts, with no test
      // bench, under the device)
      const rows = S.project && !sys ? simRows(app, { roots: deviceRoots(app, designState.lib, S.project.top), benches: names, bench, top: S.project.top }) : [];
      const defs = S.project && !sys ? withMenus(hierarchyDefs(S.project, rows, 'sim'), 'sim') : [];
      const key = JSON.stringify(defs, (k, v) => (k === 'row' ? undefined : v));
      if (benches.dataset.key !== key) {
        benches.dataset.key = key;
        choices.append(...prompts);
        benches.replaceChildren(...hierarchyTree(defs, folded));
        if (defs.length && !names.length) (benches.querySelector('[data-proc="sim-device"] > ul') || benches.querySelector('[data-proc="sim-project"] > ul'))?.append(...prompts);
      }
      const cur = S.project ? simTarget(S.project, designState.modules) : null;
      for (const li of benches.querySelectorAll('li.task-sim-bench')) li.firstChild.classList.toggle('sel', li.dataset.bench === cur);
    },
  };
}
