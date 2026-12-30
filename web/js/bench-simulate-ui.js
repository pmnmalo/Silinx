// The Simulate task of a multi-device project (#5581's part 3, docs/SPECIFICATION.md, Simulating everything together): its panel's
// tree (web/js/processes.js draws it, as Emulate's): the System's row, its Simulation Properties (silinx.json's
// system.simulate: the nodes Simulate Bench runs, its run's time, its stimulus file: core/bench-alone.js,
// core/bench-stimulus.js) and Simulate Bench; a row per node, its simulation's runs only (as Emulate's, #5597): an FPGA
// node's test benches (its folder's sim/, each simulated as an FPGA project's) and each node's Simulate Device (that node
// alone, in its Simulate document, its links' open ends as Emulate Node's; no Try it row, #8966). A run goes on for its time.
import { S, app } from './app.js';
import { h, dialog, popupMenu } from './ui.js';
import { logError, log, uiLog } from './console.js';
import { benchDrawingOf, newSourcePlace, nodeNamed, projectNodes, shownSystem, systemTaskTree, systemTop } from './design-bench.js';
import { moduleBadges, saveProjectJson } from './design.js';
import { isHdlBadge } from './design-only.js';
import { renderProcessTree, runProcess } from './processes.js';
import { panes } from './state-panes.js';
import { procState } from './state-proc.js';
import { filesState } from './state-files.js';
import { api } from './api.js';
import { BENCH, LIBRARY } from '/core/module-places.js';
import { noDevice } from '/core/project-devices.js';
import { deviceDir } from '/core/import-source.js';
import { naturalCompare } from '/core/hier-order.js';
import { isFpga } from '/core/bench-constraints.js';
import { BENCH_RUN, benchOwner, simKey } from '/core/sim-hierarchy.js';
import { BENCH_PATH, runnableNodes } from '/core/bench-doc.js';
import { isStimulusFile, newStimulus } from '/core/bench-stimulus-file.js';
import { withShield } from '/core/processor-shield.js';
import { benchRows } from './tasks-sim-rows.js';
import { benchItems, benchRowItems, treeItems } from './tasks-sim-tree.js';
import { newBench, simulate as simulateBench } from './tasks-sim.js';
import { deviceDef, projectDef } from './task-hierarchy.js';
import { withMenus } from './device-menu-rows.js';
import { everyModule, moduleAt, moduleKey, moduleOf, twinPlace } from './place-modules.js';
import { benchDevices } from './top-sources.js';
import { treeName } from './i18n.js';

// (the Simulation Properties' module, loaded with a run or its dialog, not at start-up, #9988)
const benchAlone = () => import('/core/bench-alone.js');

// the System `file` simulated in a document of its own (web/js/bench-sim-open.js), for its time: the nodes `nodes`
// (undefined: the Simulation Properties')
async function simulate(file, nodes) {
  const view = await (await import('./bench-sim-open.js')).openSystemSimulation(file, { nodes, mark: () => markOf(nodes), first: async () => (await import('./drawing-check.js')).drawingsBeforeFlow() });   // (its drawings' missing code made first, #7708)
  // (after the view is open, never before it: a real board's serial port is asked for on the user's click, #9248)
  const { simulateSettingsOf } = await benchAlone();
  const s = shownSystem();
  await view?.runFor(simulateSettingsOf(S.project, s?.system).ms * 1e9);
}

// its row's mark (#11307): Simulate Bench's, or the device's, the first of the nodes (a board's before its shield)
async function markOf(nodes) {
  const { simulateSettingsOf } = await benchAlone(), s = shownSystem();
  const ids = nodes ?? simulateSettingsOf(S.project, s?.system).nodes ?? runnableNodes(s?.system ?? { nodes: [] });
  return (await import('./sim-status.js')).beginSystem(nodes ? simKey(nodes[0]) : BENCH_RUN, ids);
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

// The test benches by whose they are (#11282, the maintainer's): a device's (its folder's sim/) under its row, the bench's own
// (the root's sim/) under the project's, at the devices' step, the Library's (lib/sim/) under a Library row, there when it has
// some; in the Design pane's order: the devices, the bench's own, the Library.
// (a single device's folder; a project of before its device had one, #7013: null, its files at the root the device's)
const loneId = () => (noDevice(S.project) ? null : benchDevices()[0] ?? deviceDir(S.project));
const ownerIds = () => (systemTop() ? projectNodes().map(n => n.id) : loneId() == null ? [] : [loneId()]);
const DEVICE = '';   // (the device of a project of before, its files at the root)
/** Whose the module of the file `file` is in the Simulation tab: a device's id, BENCH, LIBRARY (DEVICE: a project of before's). */
export const simOwner = file => benchOwner(file, ownerIds(), { alone: !systemTop() && !noDevice(S.project) && loneId() == null ? DEVICE : null });
/** The row's id under which the test benches of the owner `owner` are. */
export const simOwnerRow = owner => (owner === LIBRARY ? 'sim-library' : owner === BENCH ? null : systemTop() ? `sim-n-${owner}` : 'sim-device');
// a row's mark: its last run's (#11307, web/js/sim-status.js)
const marked = key => ({ status: procState.sims[key]?.state ?? null, statusTip: procState.sims[key]?.tip ?? null });
/** A test bench's row's id. */
export const simBenchId = (owner, name) => `sim-tb-${owner}-${name}`;

/** The badges of the row of the module `name` (`of` its file, or a file of its place's, #11308) in the Simulation tab, every test
 *  bench's (#11737): [Waveform], the simulation's own view (`waveform()` brings it), then the module's HDL, opened here in
 *  Simulation; both drawn solid (#1357); a drawing's badge is Design's, not here (#1316, #1332). */
export const benchBadges = (name, of, waveform) => [{ text: 'Waveform', base: true, title: 'Show the waveform', open: waveform },
  ...moduleBadges(name, of).filter(b => isHdlBadge(b.text)).map(b => ({ ...b, base: true, title: 'Open the HDL here, in Simulation',
    open: () => { const i = moduleOf(name, of); if (i) app.openFile(i.file, i.line); } }))];

// the test benches of the owner `owner`, one under the other (#8875; its modules' hierarchy with each test bench under the
// module it tests before, #8650: web/js/tasks-sim-rows.js): each named with the module it tests (`tb : module`, #9131), its
// instances under it (its unit under test's among them); its menu and its run its own place's, two places with one of its
// name each its own (#11308)
function ownBenches(owner) {
  const mine = new Map(everyModule().filter(m => m.role === 'sim' && simOwner(m.file) === owner).map(m => [m.name, m.file]));
  const ids = (rows, at) => rows.map(r => ({ ...r, id: `${at}/${r.label}`, children: ids(r.children, `${at}/${r.label}`) }));
  const from = { instancesOf: app.instancesOf, moduleInfo: n => moduleAt(n, owner || null) };
  return benchRows(from, [...mine.keys()].sort(naturalCompare), ({ name, uut, label, children }) => {
    const id = simBenchId(owner, name), file = mine.get(name), twin = twinPlace(name, file);
    // (its file and its place in its data: the list is drawn again when its rows' data change, a file renamed or moved, a
    // second one of its name, so that its menu's commands act on the file it has now)
    const def = { id, label, ico: 'sim', raw: true, title: `Simulate ${name}`, li: 'task-sim-bench', ...marked(simKey(owner, name)),
      data: { 'data-bench': name, 'data-file': file, ...(twin ? { 'data-place': twin } : {}), ...(uut ? { 'data-uut': uut } : {}) },
      children: ids(children, id), menu: e => popupMenu(benchItems(app, name, { file, device: twin }), e.clientX, e.clientY),
      badges: benchBadges(name, file, () => runProcess(def)),   // ([Waveform]: what its row's run does, #11737)
      // (a single device's or the circuit's: one click, #1378; several devices' as their other rows, a double-click)
      click: !systemTop(), run: async () => {
        await app.setTop(name, true);
        panes.procCollapsed.delete(id);   // (its row open, #1267)
        // (simulated already: its simulation brought to the front, #1161, #11282)
        const open = app.findDoc(`isim:${moduleKey(name, twin)}`);
        return open ? app.activateDoc(open) : simulateBench(app, { device: twin });
      } };
    return def;
  });
}
// the project's row's [Add]
const addTag = run => [{ id: 'add', text: 'Add', title: 'New Test Bench…', run }];
// New Test Bench… of a bench of several devices (#11282, the maintainer's): the bench's own, in the root's sim/, whatever is
// selected; its module, by default, the first of the bench's own, else of the Library's, else the wizard's
async function newOwnBench() {
  const drawn = await benchDrawingOf(), mods = everyModule().filter(m => m.role === 'design' && m.kind !== 'package' && !drawn(m.file));
  const m = [BENCH, LIBRARY].map(at => mods.find(x => simOwner(x.file) === at)).find(Boolean);
  return newBench(app, { module: m?.name ?? null, file: m?.file ?? null, location: newSourcePlace('sim', BENCH).location });
}
// the rows of the bench's own test benches and of the Library's, after the devices'
function sharedBenches() {
  const lib = ownBenches(LIBRARY);
  return [...ownBenches(BENCH), ...(lib.length ? [{ id: 'sim-library', label: treeName('Library'), meta: '(lib/)', ico: 'folder', hier: true, children: lib }] : [])];
}

// a node's processes in Simulate: its simulation's runs
function nodeProcesses(file, n) {
  const kids = [
    ...(n.kind === 'fpga' ? ownBenches(n.id) : []),
    // (no Try it row: no process tree has one, #8444, #8966; the device's Try it its row's menu's and the bench's)
    { id: `sim-node-${n.id}`, label: 'Simulate Device', ico: 'sim', ...marked(simKey(n.id)), run: () => simulateNode(file, n.id) },
  ];
  // (its device's menu, an FPGA node's test benches its own: New Test Bench… and Import Test Bench… in its folder, #5939)
  return { id: `sim-n-${n.id}`, ...nodeNamed(n), ico: n.kind === 'fpga' ? 'chip' : n.kind === 'circuit' ? 'circuit' : 'board', children: kids,
    menu: e => import('./device-menu.js').then(m => m.deviceMenu(e, { node: n, extra: n.kind === 'fpga' ? m.taskItems('sim', { node: n }) : [] })) };
}

/** The Simulation tab's tree of the open project, whatever its bench holds (#11282), before a run and with a simulation open
 *  (web/js/sim-device-tree-ui.js): several devices' (systemSimulateProcesses), else the project's row, its [Add] New Test
 *  Bench… (#9129), its device's row (#8875 had none), its menu and Simulate Device as several devices' have, and its test
 *  benches; none's directly under the project. */
export function simulateProcesses() {
  if (!S.project) return [];
  const sys = systemTop() ? systemSimulateProcesses() : null;
  if (sys) return sys;
  const n = noDevice(S.project) ? null : projectNodes()[0], onBench = (filesState.fileTree || []).includes(BENCH_PATH);
  const device = S.project.device?.part && !noDevice(S.project) ? withMenus([deviceDef(S.project, [...ownBenches(loneId() ?? DEVICE),
    ...(isFpga(n) && onBench ? [{ id: `sim-node-${n.id}`, label: 'Simulate Device', ico: 'sim', ...marked(simKey(n.id)), run: () => simulate(BENCH_PATH, [n.id]) }] : [])], 'sim')], 'sim') : [];
  return [{ ...projectDef(S.project, [...device, ...sharedBenches()], 'sim'), li: 'task-sim-top',
    tags: addTag(() => newBench(app)), menu: e => popupMenu(treeItems(app), e.clientX, e.clientY) }];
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
  const defs = systemTaskTree('sim', { runs: [props, { id: 'sim-system-run', label: 'Simulate Bench', ico: 'sim', ...marked(BENCH_RUN), run: () => simulateSystem() }], boardRuns: [props],
    node: n => (run.includes(n.id) ? nodeProcesses(s.file, n) : n.kind === 'terminal' ? 'runs with the devices it is linked to' : 'has nothing to simulate') });
  if (!defs || !systemTop()) return defs;
  // (its [Add] and its menu, as a single device's: a test bench of the bench's own, #11282)
  return [{ ...defs[0], children: [...defs[0].children, ...sharedBenches()], tags: addTag(newOwnBench),
    menu: e => popupMenu(benchRowItems(newOwnBench, [{ label: 'Simulate Bench', action: () => simulateSystem() }, { label: 'Simulation Properties…', action: () => simulationProperties() }]), e.clientX, e.clientY) }, ...defs.slice(1)];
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

/** The Simulation tab's list with nothing simulated (web/js/tasks-sim-panel.js, which loads in Node: by the app): its rows, and
 *  their drawing in `host`, the row of the test bench `cur`, the one Simulate runs, selected. */
export const simList = { defs: simulateProcesses,
  draw(host, defs, cur) {
    const find = list => { for (const d of list) { const f = d.data?.['data-bench'] === cur ? d : find(d.children || []); if (f) return f; } return null; };
    const at = cur && find(defs);
    // (another test bench's row clicked before, another one Simulate's since)
    if (at && /^sim-tb-[^/]*$/.test(panes.selProc?.id ?? '') && panes.selProc.data?.['data-bench'] !== cur) panes.selProc = null;
    renderProcessTree(host, defs, { selected: at?.id });
  } };
