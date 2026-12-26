// The Simulate task of a multi-device project (#5581's part 3, docs/SPECIFICATION.md, Simulating everything together): its panel's
// tree (web/js/processes.js draws it, as Emulate's): the System's row, its Simulation Properties (silinx.json's
// system.simulate: the nodes Simulate Bench runs, its run's time, its stimulus file: core/bench-alone.js,
// core/bench-stimulus.js) and Simulate Bench; a row per node, its simulation's runs only (as Emulate's, #5597): an FPGA
// node's test benches (its folder's sim/, each simulated as an FPGA project's) and each node's Simulate Device (that node
// alone, in its Simulate document, its links' open ends as Emulate Node's; no Try it row, #8966). A run goes on for its time.
import { S, app } from './app.js';
import { h, dialog } from './ui.js';
import { logError, log, uiLog } from './console.js';
import { nodeNamed, shownSystem, systemTaskTree } from './design-bench.js';
import { saveProjectJson } from './design.js';
import { designState } from './state-design.js';
import { filesState } from './state-files.js';
import { api } from './api.js';
import { relInNode } from '/core/bench-layout.js';
import { runnableNodes } from '/core/bench-doc.js';
import { isStimulusFile, newStimulus } from '/core/bench-stimulus-file.js';
import { withShield } from '/core/processor-shield.js';
import { benchRows } from './tasks-sim-rows.js';

// (the Simulation Properties' module, loaded with a run or its dialog, not at start-up, #9988)
const benchAlone = () => import('/core/bench-alone.js');

// the System `file` simulated in a document of its own (web/js/bench-sim-open.js), for its time: the nodes `nodes`
// (undefined: the Simulation Properties')
async function simulate(file, nodes) {
  const view = await (await import('./bench-sim-open.js')).openSystemSimulation(file, { nodes, first: async () => (await import('./drawing-check.js')).drawingsBeforeFlow() });   // (its drawings' missing code made first, #7708)
  // (after the view is open, never before it: a real board's serial port is asked for on the user's click, #9248)
  const { simulateSettingsOf } = await benchAlone();
  const s = shownSystem();
  await view?.runFor(simulateSettingsOf(S.project, s?.system).ms * 1e9);
}

/** Simulate Device: the node `id` of the System `file`, for the Simulation Properties' time: alone, a processor board with its
 *  assembly (#6322, core/processor-shield.js withShield, as the Design pane's). */
const simulateNode = (file, id) => simulate(file, withShield(shownSystem()?.system ?? { nodes: [] }, id));
/** Simulate Device of a board with its shield (#5898: core/processor-shield.js withShield): those nodes. */
export const simulateNodes = (file, ids) => simulate(file, ids);

/** Simulate Bench: the nodes the Simulation Properties tick, for their time, their stimulus file applied. */
export function simulateSystem() {
  const s = shownSystem();
  if (!s?.system) { logError(`Simulate Bench: ${s ? `${s.file} is not read` : 'the project has no device on its bench'}`); return; }
  return simulate(s.file, undefined);
}

// a node's test benches: the simulation sources of its folder (their modules)
const benchesOf = id => (designState.modules || []).filter(m => m.role === 'sim' && relInNode(m.file, id) != null).map(m => m.name).sort();
// an FPGA node's test benches, one under the other (#8875, as a single device's Simulation tab: web/js/tasks-sim-rows.js; its
// modules' hierarchy with each test bench under the module it tests before, #8650): each named with the module it tests
// (`tb : module`, #9131), its
// instances under it (its unit under test's among them), its ids by its node and its path
function nodeRows(n) {
  const ids = (rows, at) => rows.map(r => ({ ...r, id: `${at}/${r.label}`, children: ids(r.children, `${at}/${r.label}`) }));
  return benchRows(app, benchesOf(n.id), ({ name, label, children }) => ({ id: `sim-tb-${n.id}-${name}`, label, ico: 'sim',
    children: ids(children, `sim-tb-${n.id}-${name}`), run: async () => { await app.setTop(name, true); return app.runSimulation(name, undefined, { device: n.id }); } }));
}

// a node's processes in Simulate: its simulation's runs
function nodeProcesses(file, n) {
  const kids = [
    ...(n.kind === 'fpga' ? nodeRows(n) : []),
    // (no Try it row: no process tree has one, #8444, #8966; the device's Try it its row's menu's and the bench's)
    { id: `sim-node-${n.id}`, label: 'Simulate Device', ico: 'sim', run: () => simulateNode(file, n.id) },
  ];
  // (its device's menu, an FPGA node's test benches its own: New Test Bench… and Import Test Bench… in its folder, #5939)
  return { id: `sim-n-${n.id}`, ...nodeNamed(n), ico: n.kind === 'fpga' ? 'chip' : n.kind === 'circuit' ? 'circuit' : 'board', children: kids,
    menu: e => import('./device-menu.js').then(m => m.deviceMenu(e, { node: n, extra: n.kind === 'fpga' ? m.taskItems('sim', { node: n }) : [] })) };
}

/** The Simulate panel's tree of the open multi-device project, or null (no System read): the Design pane's rows (#6537,
 *  web/js/system-task-tree.js), a single device project's Simulation Properties… under its top (its board's Simulate Device runs
 *  it with its bench). */
export function systemSimulateProcesses() {
  const s = shownSystem();
  if (!s?.system) return null;
  const run = runnableNodes(s.system);
  const props = { id: 'sim-props', label: 'Simulation Properties…', ico: 'process', run: () => simulationProperties() };
  // (a test bench a node's: New Test Bench… and Import Test Bench… its row's menu, #5939)
  return systemTaskTree('sim', { runs: [props, { id: 'sim-system-run', label: 'Simulate Bench', ico: 'sim', run: () => simulateSystem() }], boardRuns: [props],
    node: n => (run.includes(n.id) ? nodeProcesses(s.file, n) : n.kind === 'terminal' ? 'runs with the devices it is linked to' : 'has nothing to simulate') });
}

/** Simulation Properties…: the nodes Simulate Bench runs, its run's time, its stimulus file (one of the project's, none,
 *  or a new one); saved in the project (silinx.json). */
export async function simulationProperties() {
  const { simulateSettingsOf, withSimulateSettings, runRefusal, runTimeRefusal } = await benchAlone();
  const s = shownSystem();
  if (!s?.system) return;
  const sys = s.system, cur = simulateSettingsOf(S.project, sys);
  const boxes = runnableNodes(sys).map(id => h('input', { type: 'checkbox', value: id, checked: cur.nodes == null || cur.nodes.includes(id) }));
  const time = h('input', { type: 'number', min: '1', max: '10000', step: '1', value: String(cur.ms), class: 'sys-sim-ms' });
  const made = `${sys.name}.stim.json`;
  const files = (filesState.fileTree || []).filter(isStimulusFile).sort();
  const stim = h('select', { class: 'sys-sim-stimulus' }, h('option', { value: '' }, '(none)'),
    ...files.map(f => h('option', { value: f, selected: f === cur.stimulus, 'data-no-i18n': '' }, f)),
    ...(files.includes(made) ? [] : [h('option', { value: `new:${made}` }, `New: ${made}`)]));
  // (what is wrong, beside its fields, docs/UI-GUIDELINES.md)
  const why = h('div', { class: 'dlg-err', hidden: true });
  const body = h('div', { class: 'sys-sim-props' }, h('label', {}, 'The devices Simulate Bench runs:'),
    ...boxes.map(b => h('label', { class: 'check' }, b, h('span', { 'data-no-i18n': '' }, b.value))),
    h('label', {}, 'Run time (ms):'), time, h('label', {}, 'Stimulus file:'), stim, why);
  const check = () => {
    // (core's refusals, the MCP's too, #6257)
    why.textContent = runRefusal(sys, boxes.filter(b => b.checked).map(b => b.value)) ?? runTimeRefusal(time.value) ?? '';
    why.hidden = !why.textContent;
    return why.hidden;
  };
  const ok = await dialog({ title: 'Simulation Properties', body, buttons: [{ label: 'OK', primary: true, value: true, validate: check }, { label: 'Cancel', value: null }] });
  if (!ok) return;
  let stimulus = stim.value || null;
  if (stimulus?.startsWith('new:')) {
    stimulus = stimulus.slice(4);
    await api.writeFile(S.project.name, stimulus, newStimulus());
    await app.reloadProject();
    uiLog(`Simulation Properties: ${stimulus} made, the bench's stimulus file (its controls and the text typed, at their times).`);
  }
  const pj = withSimulateSettings(S.project, sys, { nodes: boxes.filter(b => b.checked).map(b => b.value), ms: Number(time.value), stimulus }, filesState.fileTree || []);
  if (pj.error) { logError(`Simulation Properties: ${pj.error}`); return; }
  S.project = pj;
  await saveProjectJson();
  const now = simulateSettingsOf(S.project, sys);
  log(`Simulation Properties: Simulate Bench runs ${now.nodes ? now.nodes.join(', ') : 'every device'} for ${now.ms} ms${now.stimulus ? `, its stimulus ${now.stimulus}` : ''}`);
  if (stimulus && stim.value.startsWith('new:')) app.openFile(stimulus);
}
