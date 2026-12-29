// The Simulation tab's list with nothing simulated yet (#1376; Simulate's side panel's until #8545, the side panel's
// Simulation tab's page since, web/js/tasks-sim-tab.js; web/css/tasks.css):
// - the project's row (#9129, the maintainer's: the Design pane's and the Implementation tab's top row, its [Add] New Test
//   Bench…), its device's under it, as in the other tabs (#11282), the device's test benches under that, then the bench's own
//   and the Library's (web/js/bench-simulate-ui.js simulateProcesses; no design's hierarchy, #8875), each named with the
//   module it tests (`tb_clock : clock`, #9131); a test bench's row clicked is simulated (#1378); under it what it
//   instantiates, as SSim's Instances show it once simulated: its unit under test (`uut : module`), and their instances;
// - with none, the module to simulate and the model, each on its prompt, the simulation run once both are chosen (#1378);
//   the Test Bench Wizard is the empty space's menu's New Test Bench… (#1385); the page beside says what to do.
// A simulation open, the page shows SSim's tree.

import { h, popupMenu } from './ui.js';
import { icon } from './icons.js';
import { benchSelect, modelSelect, promptChoices, refreshBench, simChoices, simTarget } from './tasks-sim.js';
import { treeItems } from './tasks-sim-tree.js';
import { designState } from './state-design.js';
import { devicesApart } from '../../core/project-devices.js';   // (relative: tasks.js loads in Node too, #4843)

/** The panel, appended to the Simulation tab's page (`page`). */
// (a multi-device project's tree in place of the test benches, #5581: its System the top; its devices each in its folder by
// what its bench holds, #7925: core/project-devices.js devicesApart)
export const benchTree = pj => !!pj && devicesApart(pj) && !pj.top;

export function mountSimPanel(app, { page }) {
  const row = (cls, ico, ...kids) => h('li', {}, h('div', { class: `row ${cls}` }, h('span', { class: 'twisty' }), icon(ico), ...kids));
  const choices = h('ul', { class: 'tree task-sim-choices' },
    row('task-sim-choice', 'moduleTop', benchSelect(app)), row('task-sim-choice', 'wave', modelSelect(app)));
  const benches = h('div', { class: 'task-sim-benches' });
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

  const prompts = [...choices.children];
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
      // (drawn again when the project, its test benches or their objects change, or the test bench Simulate runs, the row
      // selected; the prompts, with no test bench, the list's: where the test benches would be)
      const defs = S.project && !sys ? app.simList.defs() : [], cur = S.project ? simTarget(S.project, designState.modules) : null;
      const key = JSON.stringify([S.project?.name ?? null, cur, defs]);
      if (benches.dataset.key === key) return;
      benches.dataset.key = key;
      choices.append(...prompts);
      app.simList.draw(benches, defs, cur);
      if (S.project && !sys && !names.length) (benches.querySelector('li[data-proc="sim-device"] > ul') || benches.querySelector('li.task-sim-top > ul') || benches).prepend(...prompts);
    },
  };
}
