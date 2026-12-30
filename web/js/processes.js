// The Processes panel (#405: out of app.js): the processes of the selected source and what runs them, Check Syntax
// and the elaboration's diagnostics, and the processes' status kept in the project's build folder.
import { treeRow } from './tree-badges.js';
import { treeMove } from './tree-keys.js';
import { openFocused } from './doc-focus.js';
import { openFlowDevice, openOnlyDevice, quartusDevice, vivadoDevice } from '/packages/silinx-fpga/src/parts.js';
import { api } from './api.js';
import { icon } from './icons.js';
import { h, dialog, popupMenu, longPressMenu } from './ui.js';
import { compile, elaborate } from '/core/compile.js';
import { reservedModuleDiags } from '/core/reserved.js';
import { naturalCompare } from '/core/hier-order.js';
import { roleIn } from '/core/view-hdl.js';
import { iseOnlyDevice, projectToolchain } from '/core/family-profile.js';
import * as wiz from './wizards.js';
import { designDiags, drawnMessage, hdlCheck, lintEnabled, loadDesignChecks, sevWord } from './diaghelp.js';
import { designSize, svInVerilogFiles } from '/core/design-size.js';
import { checkLive } from './hdl-check-client.js';
import { S, flushDoc, openFile, openFpgaView, openImpact, openPinPlanner, openSummary,
  viewRoots, withPrimitives } from './app.js';
import { loadPrimitives } from '/core/unisim-lazy.js';
import { logError, logInfo, showProblems, setDiagnostics, startRun, uiLog } from './console.js';
import { diagLocation } from '/core/message.js';
import { backAnnotatePins, checkUcfFile, postParTiming, runImpl, stopProcesses,
  textPowerReport } from './implement.js';
import { isAsm, isFsm, isPn, isTt, openAsm, openFsm, openPetri, openSch, openTt } from './drawings.js';
import { inView, setTop, testBench } from './design.js';
import { openWizardModule, wizardProcessOf } from './wizard-modules.js';
import { openSchematic, openTechSchematic, runSimulation } from './viewers.js';
import { cProcesses, cpuDiagnostics, cpuName, cpuOf, cpuOfFile, failedCDiags, mcuOfFile, hlsAt, isC } from './c-source.js';
import { EXTRA_STEPS, FLOW_PROCS, IMPL_IDS, fpgaRows, reportMarks, rowId, simModelsOf, toolOf } from './tool-descriptors.js';
import { builtTop, flowTop, noDevice, psTopped } from '/core/project-devices.js';
import { noFlowReason, withBadgeStandards } from './design-only.js';
import { failedModule, withDrawingErrors } from '/core/drawing-diags.js';
import { hierarchyDiags } from '/core/top-hierarchy.js';
import { syncState } from './state-sync.js';
import { cState } from './state-c.js';
import { runState } from './state-run.js';
import { systemProcesses } from './bench-processes.js';
import { psProcesses, psTreeRows } from './zynq-ps-ui.js';
import { systemSimulateProcesses } from './bench-simulate-ui.js';
import { followNames, isDeviceMark, systemImplementProcesses } from './bench-implement-tree.js';
import { isFpga } from '/core/bench-constraints.js';
import { openToolReport } from './bench-device-reports.js';
import { systemTop, shownSystem } from './design-bench.js';
import { everyModule, moduleKey, placeOf, placeRoots, twinPlace } from './place-modules.js';
import { inLibrary, relInNode } from '/core/bench-layout.js';
import { inBuildOf, topElsewhereDiag } from '/core/device-sources.js';
import { benchDevices, quietTwins, topSources } from './top-sources.js';
import { panes } from './state-panes.js';
import { filesState } from './state-files.js';
import { throughGate } from './project-gate.js';
import { docsState } from './state-docs.js';
import { designState } from './state-design.js';
import { procState } from './state-proc.js';
import { hierarchyDefs, topDef } from './task-hierarchy.js';
import { withMenus } from './device-menu-rows.js';
import { CONSTRAINTS_FILE } from '/core/flow-files.js';

// View C Model, loaded on its first use (#5093)
const viewCModel = async (mod, device) => (await import('./c-model.js')).openCModel(mod, device);

export { EXTRA_STEPS, IMPL_IDS } from './tool-descriptors.js';

const $ = id => document.getElementById(id);

// The Design Summary can always be (re)opened from the Processes panel: whatever is selected, in both views
const SUMMARY_PROC = { id: 'summary', label: 'Design Summary/Reports', ico: 'summary', run: () => openSummary() };
// The Silinx toolchain: Synthesize,
// Implement Design and Generate Programming File run Silinx's own flow on the server.
// the project's toolchain, its device's (#6800): the Silinx toolchain's but a Vivado or Quartus device's on the local server
// (XST no more, #6940: a project that chose it, the Silinx toolchain's)
// (a device of Vivado's, on the local server: AMD Vivado's, #1649, unless the project's synthesis tool is Silinx: the Silinx
// toolchain's 7-series back end, on trial: the 7-series an experimental family, #3146; a Vivado-only family's, #3895, whatever it says)
export const vivadoMode = () => !api.standalone && vivadoDevice(S.project?.device) && !psTopped(S.project) && (S.project?.synthTool !== 'silinx' || !openFlowDevice(S.project?.device));
/** An Intel device's on the local server: Intel Quartus Prime's (#5378); the browser edition has none. */
// (an Intel device: Quartus's on the local server, #5378; a Cyclone V part of nextpnr-mistral's the Silinx toolchain's when it is the
// project's synthesis tool, and in the browser edition, #5377)
const openIntel = () => quartusDevice(S.project?.device) && openFlowDevice(S.project?.device) && (api.standalone || S.project?.synthTool === 'silinx');
export const quartusMode = () => !api.standalone && quartusDevice(S.project?.device) && !openIntel();
export const openMode = () => !vivadoMode() && !quartusMode() && (openOnlyDevice(S.project?.device) || openIntel() || projectToolchain(S.project, { standalone: api.standalone }) === 'silinx');
/** The project's tool (its descriptor, web/js/tool-descriptors.js): what the process tree and the tasks are built from. */
export const projectTool = () => toolOf(S.project?.device, openMode(), { standalone: api.standalone, noDevice: noDevice(S.project), iseOnly: iseOnlyDevice(S.project?.device) });
// Design's Implementation tab (Tasks ▸ Implement's before #8388): the top module's processes, whatever the Design pane has
// selected (#1208)
const implTop = () => { const d = document.documentElement.dataset; return d.layout === 'tasks' && d.task === 'edit' && panes.leftPage === 'impl'; };
/** The item whose processes are shown and the view: the selection's, or on the Implementation tab the top module's. */
function procsShown() {
  if (!implTop()) return { sel: panes.sel || {}, view: designState.view };
  const top = flowTop(S.project);
  return { sel: top ? { type: 'module', module: top, file: designState.modules.find(m => m.name === top)?.file } : {}, view: 'impl' };
}
function processDefs(sel, view) {
  if (!S.project) return [];
  const defs = selectionProcesses(sel, view);
  // (a design and simulation project: no Design Summary, its reports the flow's, #3780)
  if (noDevice(S.project)) return defs.filter(p => p.id !== 'summary');
  return defs.some(p => p.id === 'summary') ? defs : [SUMMARY_PROC, ...defs.filter(p => p.id !== 'none')];
}
// a row's processes that no task's tree shows (#6423): the Silinx interface offers them in the row's menu (a board's
// Add Bench, a Zynq's PS program's, the System's Implement Bench and
// its Try it Properties…, #8051: Emulate's tree's before; the Design Summary of a System with no FPGA node, whose Implement
// shows none)
const MENU_PROCS = new Set(['node-shield', 'ps-compile', 'ps-run', 'ps-boot', 'ps-pynq', 'sys-impl', 'sys-emu-props']);
// (no node with a module to implement: its Implement shows no Design Summary)
const noFpgaSummary = sel => (sel.type === 'node' || sel.system) && !shownSystem()?.system?.nodes.some(n => n.module);
/** The menu items of the row selected as `sel` (the Processes pane's selection) for its processes no task's tree shows,
 *  each run as the pane runs it. */
export const rowMenuProcesses = sel => (S.project ? processDefs(sel, 'design') : [])
  .filter(p => MENU_PROCS.has(p.id) || (p.id === 'summary' && noFpgaSummary(sel)))
  .map(p => ({ label: p.label, disabled: !!p.disabled, title: p.title, action: p.run }));
function selectionProcesses(sel, view) {
  // (a System's row and its nodes', #5414; a module of a System whose System is its top: its node's, no flow on the
  // project's device, #5443)
  const sys = systemProcesses(sel, view, { check: (mod, device = null) => checkSyntax(mod, false, { device }), rtl: (mod, device = null) => openSchematic(mod, { device }) });
  if (sys) return sys;
  // a drawing without its HDL file (it has errors, #207): it gets it as soon as it has none (#220)
  if (sel.type === 'asm') return [{ id: 'asm-open', label: 'View/Edit State Diagram (ASM)', ico: 'asm', run: () => openAsm(sel.file) }];
  if (sel.type === 'pn') return [{ id: 'pn-open', label: 'View/Edit Petri Net', ico: 'petri', run: () => openPetri(sel.file) }];
  if (sel.type === 'fsm') return [{ id: 'fsm-open', label: 'View/Edit State Diagram (FSM)', ico: 'fsm', run: () => openFsm(sel.file) }];
  if (sel.type === 'tt') return [{ id: 'tt-open', label: 'View/Edit Boolean Algebra', ico: 'algebra', run: () => openTt(sel.file) }];
  if (sel.type === 'sch') return [{ id: 'sch-open', label: 'View/Edit Schematic', ico: 'schematic', run: () => openSch(sel.file) }];
  if (sel.type === 'ucf') return [
    { id: 'ucf-edit', label: 'Edit Constraints (Text)', ico: 'ucf', run: () => openFile(sel.file) },
    { id: 'ucf-check', label: 'Check Constraints', ico: 'process', run: () => checkUcfFile(sel.file) },
    { id: 'pins', label: 'I/O Pin Planning', ico: 'pins', run: () => openPinPlanner() },
  ];
  // (a Zynq board's PS program: its PS row, a single device project's ps/ file, #4687)
  const ps = psProcesses(sel);
  if (ps.length) return ps;
  if (sel.type !== 'module') return [{ id: 'none', label: 'No processes for the selected item', ico: 'process', disabled: true }];
  const mod = sel.module;
  const device = twinPlace(mod, sel.file);   // (its row's place, another having one of its name, #11301)
  // a C module: its C simulation, co-simulation and report first (#1531)
  const cp = isC(sel.file) ? cProcesses(sel.file) : [];
  if (view === 'sim') return [
    ...cp,
    { id: 'isim', label: 'SSim Simulator', ico: 'sim', children: [
      { id: 'sim-check', label: 'Behavioral Check Syntax', ico: 'process', run: () => checkSyntax(mod, true, { device }) },
      { id: 'sim-run', label: 'Simulate Behavioral Model', ico: 'wave', run: () => runSimulation(mod, undefined, { device }) },
      // (the models the project's tool generates: none in the flows with no netgen, #3707)
      ...Object.entries(SIM_MODEL_NAMES).filter(([step]) => simModelsOf(projectTool()).includes(step)).map(([step, name]) => ({ id: `sim-${step}`, label: `Simulate ${name} Model`, ico: 'wave', run: () => runSimulation(mod, step, { device }) })),
      // (the behavioural simulation's coverage, #8661: its report, the simulation run first when none is open)
      { id: 'sim-coverage', label: 'Coverage Report', ico: 'process', run: async () => (await import('./coverage-ui.js')).openCoverage(moduleKey(mod, device), () => runSimulation(mod, undefined, { device })) },
    ] },
    { id: 'verify', label: 'Verify Equivalence…', ico: 'process', run: async () => (await import('./verify.js')).verifyProcess(mod, { device }) },   // (#3177)
    { id: 'verify-assert', label: 'Verify Assertions…', ico: 'process', run: async () => (await import('./verify.js')).assertProcess(mod, { device }) },
    { id: 'rtl-sim', label: 'View RTL Schematic', ico: 'schematic', run: () => openSchematic(mod, { device }) },
    { id: 'tb-wiz', label: 'Create Test Bench (Wizard)…', ico: 'template', run: () => testBench(mod, sel.file) },
    ...(cp.length ? [] : [{ id: 'cmodel-sim', label: 'View C Model', ico: 'process', run: () => viewCModel(mod, device) }]),   // (#1530)
  ];
  // synthesis, implementation and emulation work on the project's top module (the selected one's no question since
  // #8467: the Implementation tab's tree and the device's menu run the top, its row naming it; #223 asked before)
  const top = S.project.top || mod;
  return [
    ...cp,
    ...(sel.sch ? [
      isAsm(sel.sch) ? { id: 'sch-open', label: 'View/Edit State Diagram (ASM)', ico: 'asm', run: () => openAsm(sel.sch) }
        : isTt(sel.sch) ? { id: 'sch-open', label: 'View/Edit Boolean Algebra', ico: 'algebra', run: () => openTt(sel.sch) }
        : isFsm(sel.sch) ? { id: 'sch-open', label: 'View/Edit State Diagram (FSM)', ico: 'fsm', run: () => openFsm(sel.sch) }
        : isPn(sel.sch) ? { id: 'sch-open', label: 'View/Edit Petri Net', ico: 'petri', run: () => openPetri(sel.sch) }
                     : { id: 'sch-open', label: 'View/Edit Schematic', ico: 'schematic', run: () => openSch(sel.sch) },
    ] : []),
    ...(sel.wizard ? [{ id: 'wiz-open', label: wizardProcessOf(sel.file), ico: 'template', run: () => openWizardModule(sel.file) }] : []),
    // (the same function as a bench's device's, #11281: web/js/bench-device-reports.js; a lone Zynq's with no module of its own, #9657)
    ...fpgaRows(projectTool(), {
      module: !!S.project.top || mod !== flowTop(S.project),
      report: (label, r) => openToolReport(null, label, r),
      parts: { summary: SUMMARY_PROC, constraints: constraintsProcs(mod) },
      runFlow: steps => runImpl(top, steps),
      actions: {
        rtl: () => openSchematic(mod, { device }), tech: () => openTechSchematic(top), check: () => checkSyntax(mod, false, { device }),
        ...(cp.length ? {} : { cmodel: () => viewCModel(mod, device) }),   // (#1530)
        trce: () => postParTiming(top), xpwr: () => textPowerReport(top),
        pin2ucf: () => backAnnotatePins(top), fpgaview: () => openFpgaView(top), config: () => openImpact(), impact: () => openImpact(),
        // (the logic analyzer, #3176: web/js/capture-ui.js)
        // (the browser edition: the board's USB asked for at the click, before any await: Chrome shows its chooser only then, #4593)
        capture: async () => { if (S.project?.capture) api.usbPick?.({ op: 'capture' }); return (await import('./capture-ui.js')).runCaptureOnBoard(); },
        'capture-settings': async () => (await import('./capture-ui.js')).captureSettings(),
        'capture-view': async () => (await import('./capture-ui.js')).openCaptureView(),
      },
    }),
  ];
}

// the constraints of module `mod` (Implement's, #1204): I/O Pin Planning alone, its views the table, the
// board and the text (Edit Constraints (Text) of before), its Check Check Constraints (#5642); opened on the Design page
// from either tree (#8085)
const constraintsProcs = mod => ({ id: 'pins', label: 'I/O Pin Planning', ico: 'pins', run: () => openPinPlanner(mod) });
// (no Try it row, #8444: the device's menu's and the toolbar's, a process of the tree before, Emulate's before #8051)
// (drawn again whenever a process's state changes: said, for the toolbar's steps to follow it, #4764)
export function renderProcesses() {
  drawProcesses();
  dispatchEvent(new Event('silinx:processes-drawn'));
}
function drawProcesses() {
  const host = $('procs');
  const { sel, view } = procsShown();
  $('proc-caption').textContent = `Processes: ${sel.module || (sel.file ? sel.file.split('/').pop() : '')}`;
  // Implement with no top module: no processes, not even the Design Summary (#1287); why the list is empty, and a button to
  // set one (#1224)
  // (a multi-device project's: its System's and its nodes' tree, #5581's part 4: web/js/bench-implement-tree.js)
  const implSys = implTop() && systemTop() ? systemImplementProcesses() : null;
  const noTop = !implSys && implTop() && S.project && !flowTop(S.project);
  // (the Tasks interface's Implement: under the project, its device and its top module, #5789)
  // (its note under the device's row, as beside other devices, #11281; with no device to implement, its reason alone, #9162)
  // (a Zynq's PS's processes after its logic's, as beside other devices, #11281; with no top module too)
  const noFlow = noTop && !!noFlowReason(), defs = noTop ? [] : processDefs(sel, view), ps = implTop() && !implSys && S.project ? psTreeRows() : [];
  const under = [...(noTop ? (noFlow ? [] : [{ id: 'no-top', noTop: true }]) : defs.length ? [topDef(flowTop(S.project), defs, 'impl')] : []), ...ps];
  renderProcessTree(host, implSys || (implTop() && under.length ? withMenus(hierarchyDefs(S.project, under, 'impl'), 'impl') : defs));
  if (noFlow) host.append(noTopNote());
  // (Build All and Program All, the System's, #5581's part 4: its row's menu, a bar above the tree before #5939)
  // (Emulate's list, the Tasks interface's, #1204, #5581: gone with the task, #8051)
  // (Simulate's, a multi-device project's, #5581: web/js/bench-simulate-ui.js)
  const simSys = systemTop() ? systemSimulateProcesses() : null;
  for (const el of document.querySelectorAll('.task-sim-system')) { if (simSys) renderProcessTree(el, simSys); else el.replaceChildren(); }
}

// (`device`: under a bench's device's row, #11281, its own top asked for)
function noTopNote(device = null) {
  // (a project with no device on its bench has no flow, whatever its top: the reason, as the menus' items say it, and no
  // Set Top Module…, #9162)
  const reason = noFlowReason();
  if (reason) return h('div', { class: 'task-no-top' }, h('p', {}, reason));
  return h('div', { class: 'task-no-top' },
    h('p', {}, 'No top module is set: the design is implemented from its top module, so set one to see its processes.'),
    h('button', { class: 'btn', type: 'button', onclick: () => chooseTop(device) }, 'Set Top Module…'));
}
/** Set Top Module…: the top chosen among the design's modules, the hierarchy's roots first (#1224); of the bench's device `device`
 *  (#11281), among its own and the Library's. */
async function chooseTop(device = null) {
  const can = m => m.kind !== 'package' && m.role !== 'sim';
  const all = device == null ? designState.modules : everyModule().filter(m => relInNode(m.file, device) != null || inLibrary(m.file));
  const roots = (device == null ? viewRoots(false) : placeRoots(device, can)).sort(naturalCompare);   // (in their names' order, not the files'; natural: x_2 before x_10, #3819)
  const names = [...new Set([...roots, ...all.filter(can).map(m => m.name).sort(naturalCompare)])];
  if (!names.length) return logInfo(device == null ? 'The project has no module that can be the top yet' : `${device}: it has no module that can be the top yet`);
  const sel = h('select', { style: { width: '100%' } }, ...names.map(n => h('option', { value: n, 'data-no-i18n': true }, n)));
  const r = await dialog({
    title: device == null ? 'Set Top Module' : `Set Top Module (${device})`, width: 420,
    body: h('div', {}, h('label', {}, 'The module the design is implemented from:'), sel),
    buttons: [{ label: 'OK', primary: true, value: true }, { label: 'Cancel', value: null }],
  });
  if (!r) return;
  await setTop(sel.value, false, device);
}

/** The tree of the processes `defs` drawn in `host`: each with its state, run by a double-click, its menu. */
// (from the keyboard, #9398, as the Design tree: web/js/tree-keys.js; Enter runs the process, as a double-click, the
// document it opens taking the keyboard (#5300) but at the end of a flow's run, minutes later; Tab reaches the selected
// row's badges and tags. Drawn again at each change of state, the tree keeps the focus.)
let procIds = 0;
function processKeys(e, host) {
  if (e.target.closest('button') || e.altKey || e.ctrlKey || e.metaKey) return;
  treeMove(e, e.currentTarget, row => (FLOW_PROCS.includes(row.proc.id) ? row.runIt() : openFocused(row.runIt, host)));
}
function markProcess(tree, row) {
  for (const r of tree.querySelectorAll('.row')) {
    const on = r === row;
    r.classList.toggle('sel', on);
    r.parentElement.setAttribute('aria-selected', String(on));
    for (const b of r.querySelectorAll('button')) b.tabIndex = on ? 0 : -1;
  }
  tree.setAttribute('aria-activedescendant', row.parentElement.id);
}
// (`selected`: the id of the row selected when the one last clicked is not in this tree; a def's `select`: what its row
// selected shows, `deco(row)`: the row drawn, SSim's instances', #11282, web/js/sim-device-tree.js; `click`: run by one click,
// a single device's test benches, #1378; `li`, `data`: its item's class and attributes)
// (`reveal`: the selected row scrolled into view, or the row of the id it is at the top, the Simulation tab's, #11872, #11888; drawn again, the tree keeps its place)
export function renderProcessTree(host, defs, { selected: fallback = null, reveal = false } = {}) {
  const had = host.contains(document.activeElement), kept = scrolledAbove(host);
  host.replaceChildren();
  const tree = h('ul', { class: 'tree', role: 'tree', tabindex: '0', 'aria-label': 'Processes', onkeydown: e => processKeys(e, host) });
  const add = (ul, p) => {
    if (p.noTop) { ul.append(h('li', { role: 'none', 'data-proc': p.id }, noTopNote(p.noTop === true ? null : p.noTop))); return; }   // (a device with no top module, #11281; true: alone on the bench)
    const li = h('li', { role: 'treeitem', id: `proc-item-${++procIds}`, 'aria-selected': 'false', ...(p.disabled ? { 'aria-disabled': 'true' } : {}), class: p.li || null, 'data-proc': p.id || null, ...(p.data || {}) });   // (the Tasks interface leaves other tasks' groups out of Implement: #923)
    const st = p.status !== undefined ? p.status : procState.status[p.id];   // (a System node's: its build plan's state, #5581)
    // collapsed groups are remembered: the panel is redrawn on every status change
    const key = p.id || p.label;
    const collapsed = panes.procCollapsed.has(key);
    const group = !!p.children?.length;
    const tw = h('span', { class: 'twisty', 'aria-hidden': 'true' }, group ? (collapsed ? '▸' : '▾') : '');
    const isSel = panes.selProc?.id === p.id && panes.selProc?.label === p.label;
    // (a hierarchy's row, the project's bench, a device, a top module, #7660: as the Design pane's, its badges and meta too,
    // web/js/tree-badges.js; every row's state, if it has one, after its name: each level one step whatever the row's kind, #11282)
    const hier = !!(p.raw || p.hier);
    const pick = () => { markProcess(tree, row); panes.selProc = p; p.select?.(); };
    const row = treeRow({ twisty: tw, ico: p.ico || 'process', label: p.label, raw: p.raw, state: st, stateTip: p.statusTip, badges: p.badges, meta: p.meta, tags: p.tags, pick,   // (raw: a name, not translated)
      cls: `${p.disabled ? 'disabled ' : ''}${hier ? 'proc-hier ' : ''}${p.cls ?? ''}`.trim(), attrs: p.title ? { title: p.title } : {} });
    const sub = h('ul', { role: 'group' });
    if (collapsed) sub.hidden = true;
    if (group) li.setAttribute('aria-expanded', String(!collapsed));
    li.append(row, sub);
    const toggle = () => {
      if (!p.children?.length) return;
      if (panes.procCollapsed.has(key)) panes.procCollapsed.delete(key); else panes.procCollapsed.add(key);
      const c = panes.procCollapsed.has(key);
      sub.hidden = c;
      li.setAttribute('aria-expanded', String(!c));
      tw.textContent = c ? '▸' : '▾';
    };
    tw.addEventListener('click', e => { e.stopPropagation(); toggle(); });
    tw.addEventListener('dblclick', e => e.stopPropagation());
    // the icon of a group also expands / collapses it (single click; double-click on the name runs it)
    const ico = row.querySelector('.ico');
    if (group && ico) { ico.style.cursor = 'pointer'; ico.addEventListener('click', e => { e.stopPropagation(); toggle(); }); ico.addEventListener('dblclick', e => e.stopPropagation()); }
    row.addEventListener('click', () => { pick(); if (p.click) row.runIt(); });
    row.proc = p;
    row.pick = pick;   // (selected, not run: the keyboard's arrows, its menu)
    row.runIt = () => { if (p.disabled && p.title) logInfo(p.title); else if (p.run && !p.disabled) return runProcess(p); };
    row.addEventListener('dblclick', () => { if (!p.click) row.runIt(); });
    if (isSel) selected = row; else if (fallback != null && p.id === fallback) other = row;
    p.deco?.(row);
    // (the hierarchy's rows, #5789: names, no process's menu; the project's and the device's their own, #5878: p.menu)
    if (p.menu) { row.addEventListener('contextmenu', e => { e.preventDefault(); pick(); p.menu(e); }); longPressMenu(row); } else if (!p.raw) row.addEventListener('contextmenu', e => {
      e.preventDefault(); pick();
      popupMenu([
        { label: 'Run', action: () => runProcess(p), disabled: !p.run || p.disabled || (procState.busy && ISE_PROCS.includes(p.id)) },
        { label: 'Rerun', action: () => runProcess(p), disabled: !p.run || p.disabled || (procState.busy && ISE_PROCS.includes(p.id)) },
        { label: 'Stop', icon: icon('stop'), action: () => stopProcesses(), disabled: !runState.currentJob },
        '-',
        { label: 'Process Properties…', action: () => wiz.implProperties(), disabled: !['synth', 'impl', 'bitgen', 'map', 'par', 'translate'].includes(p.id) },
      ], e.clientX, e.clientY);
    });
    if (!p.raw && !p.menu) longPressMenu(row);
    ul.append(li);
    for (const c of p.children || []) add(sub, c);
  };
  let selected = null, other = null;
  for (const p of defs) add(tree, p);
  if (selected || other) markProcess(tree, selected || other);
  host.append(tree);
  for (const [el, top] of kept) el.scrollTop = top;
  // (an id: that row scrolled to the top, the most of what is under it shown, #11888; else the selected row into view)
  const top = typeof reveal === 'string' ? tree.querySelector(`[data-proc="${CSS.escape(reveal)}"] > .row`) : null;
  if (top) top.scrollIntoView({ block: 'start' });
  else if (reveal && (selected || other)) (selected || other).scrollIntoView({ block: 'nearest' });
  if (had) tree.focus({ preventScroll: true });
}
// (the scrolled boxes holding `el`, each with its scroll: emptied, a box goes back to its top)
const scrolledAbove = el => { const out = []; for (let e = el; e; e = e.parentElement) if (e.scrollTop) out.push([e, e.scrollTop]); return out; };

// Only the ISE implementation runs are exclusive (one build directory); simulation, check syntax,
// schematics, editors and programming run in the browser or independently and stay available.
const ISE_PROCS = FLOW_PROCS;
// (while a project opens: once it is read, its board's pins written, #10309; the gate as the page's commands, #9934)
export const runProcess = p => throughGate(p.label, () => runProcessNow(p));
async function runProcessNow(p) {
  if (procState.busy && ISE_PROCS.includes(p.id)) { logError('An implementation is already running (use Stop to cancel it)'); return; }
  try { await p.run(); }
  catch (e) { uiLog(`ERROR: ${e.message}`, 'err'); console.error(e); }
}

/** The id of the mark of the process `id` run on the device `device`: its row's on a bench of several (#11281), else its own. */
export const markId = (id, device) => (device != null && shownSystem()?.system?.nodes.some(n => n.id === device && isFpga(n)) && systemTop() ? rowId(id, device) : id);
export function setStatus(id, st) { procState.status[id] = st; renderProcesses(); }
export function markStale() {
  // (a bench's device's own, each by its own sources, #11281: web/js/bench-implement-tree.js)
  for (const k of Object.keys(procState.status)) if (procState.status[k] && procState.status[k] !== 'running' && !isDeviceMark(k)) procState.status[k] = 'stale';
  renderProcesses();
  dispatchEvent(new Event('silinx:design-changed'));   // (the Board Emulator refreshed, #1401)
}

// ------------------------------------------------------------------ check syntax / elaboration
// The modules named with a reserved word of VHDL or Verilog (a project made before #679, or imported): a
// warning each, the drawing first (the HDL generated from it follows its name)
export function reservedNameDiags() {
  const drawn = Object.entries(designState.viewTexts || {}).map(([file, t]) => { try { return { name: JSON.parse(t).name, file }; } catch { return null; } });
  return reservedModuleDiags([...drawn.filter(m => m?.name), ...designState.modules.map(m => ({ name: m.name, file: m.file, line: m.line }))]);
}

export function diagsFor(lib, design, extra = []) {
  const all = [...lib.errors, ...(design ? design.diags : []), ...extra];
  const seen = new Set();
  return all.filter(d => { const k = `${d.file}:${d.line}:${d.message}`; if (seen.has(k)) return false; seen.add(k); return true; })
    .map(d => ({ ...d, tool: d.tool || 'HDLCompiler' }));
}

// the open documents saved: false when one of the project's could not be (flushDoc said why, and retries), said in an
// ERROR line naming them (quiet: not said), and what saved them first stops: a process run, a commit, an export… on the
// older file on disk is not what the editor shows (#4722)
export async function saveAll({ quiet = false } = {}) {
  const unsaved = [];
  for (const d of docsState.docs) if (!await flushDoc(d) && !(d.project && d.project !== S.project?.name)) unsaved.push(d.path || d.title);
  if (unsaved.length && !quiet) uiLog(`ERROR: ${unsaved.join(', ')} could not be saved: stopped, so as not to use the older ${unsaved.length > 1 ? 'files' : 'file'} on disk`, 'err');
  followNames();   // (a device this renamed: the process asked for it goes on with its new name, before the design is read again, #11511)
  return !unsaved.length;
}

// hierarchy: the Check Syntax a run of `mod` starts with (Implement Design, its processes, the Board Emulator, a
// simulation, #4421): only its hierarchy's errors, as ISE's; a file with errors outside it a warning, left out of the run
/** srcs with Accellera's UVM library's sources when one of them uses it (#8665), a line of the run R saying so; top: a run
 *  of that top's (#9117), the library only when its hierarchy uses it (core/uvm-lib.js withUvm). */
export async function withUvmSources(srcs, R, top = null) {
  const { usesUvm, withUvm, UVM_TARBALL } = await import('/core/uvm-lib.js');
  if (!srcs.some(s => usesUvm(s.text))) return srcs;
  const { uvmLibrary } = await import('./uvm-load.js');
  return withUvm(srcs, () => { R?.log(`Using ${UVM_TARBALL.what}`); return uvmLibrary(); }, { top });
}
// (own: before the build of the bench's device `device`, #11281: what that build may read alone, its folder's files and the Library's)
export async function checkSyntax(mod, sim = false, { hierarchy = false, device = null, own = false } = {}) {
  const id = sim ? 'sim-check' : markId('check', device);
  try { return await checkSyntaxInner(mod, sim, id, hierarchy, device, own); }
  catch (e) { setStatus(id, 'err'); uiLog(`ERROR: ${e.message}`, 'err'); return false; }
}
async function checkSyntaxInner(mod, sim, id, hierarchy, device, own) {
  const its = own ? f => inBuildOf(f, device) : () => true;
  await Promise.all([loadPrimitives(), loadDesignChecks()]);   // (the primitives' libraries, #7107, and the design checks, #9697, loaded on first use)
  if (!await saveAll()) { setStatus(id, 'err'); return false; }
  // (the drawings' HDL files checked against their drawings first, #5872: never a stale or hand-edited one)
  // (a drawing's missing target made first, #7708)
  await (await import('./drawing-check.js')).drawingsBeforeFlow();
  setStatus(id, 'running');
  const R = startRun({ process: sim ? 'Behavioral Check Syntax' : 'Check Syntax', source: 'check' });   // (its lines its own, #4749)
  // (not the HDL of a drawing with errors: its errors said instead, #5799)
  // (a bench's device's: its own modules before others of their names, #10308)
  const srcs = topSources(designState.sources.filter(s => (s.lang === 'vhdl' || s.lang === 'verilog') && inView(s.role, sim) && !(s.view && s.errors && !/\.(c|cpp|cc|cxx)$/i.test(s.path))), mod, device).filter(s => its(s.path));
  for (const s of srcs) {
    R.log(`${s.lang === 'vhdl' ? 'Parsing VHDL' : 'Analyzing Verilog'} file "${s.path}" into library work`);
  }
  // (Accellera's UVM library, when a source uses it, #8665: compiled before them, one line said; a run of the top's, when
  // its hierarchy uses it, #9117)
  const uvm = await withUvmSources(srcs, R, hierarchy ? mod : null);
  const lib = quietTwins(compile(withPrimitives(uvm)));
  // (a C source whose HDL cannot be made, #2995: its errors; its module, the top, then not elaborated)
  const cErrs = failedCDiags().filter(d => its(d.file)), cFailed = Object.entries(cState.cFailed || {}).filter(([f]) => its(f)), drawn = (designState.failedDrawings || []).filter(f => its(f.path));
  // (a drawing whose module cannot be made, #3934: its errors on it, the design needing it; its module, the top, then not
  // elaborated either)
  const cTop = cFailed.some(([, c]) => String(c.module || '').toLowerCase() === String(mod).toLowerCase()) || failedModule(drawn, mod);
  // (another device's module, the device's own gone, #11684: said, not elaborated)
  const away = topElsewhereDiag(benchDevices(), device, mod, lib);
  const design = cTop || away ? null : elaborate(lib, mod);
  // (an HDL file its drawing could not generate again, #303: an error of the file, the drawing's errors in it)
  const stale = srcs.filter(s => syncState.staleHdl?.[s.path]).map(s => {
    const { from, why, notLoaded } = syncState.staleHdl[s.path];
    return { severity: 'error', file: s.path, line: 1, col: 1, tool: 'Silinx', message: `${s.path} is not up to date: ${from} cannot generate it, ${why}.${notLoaded ? '' : ` Fix ${from} (its HDL is then generated again).`}` };
  });
  // (+ the modules named with a reserved word, #679)
  // (a design project's: its drawings named, #3891)
  const all = withDrawingErrors(diagsFor(lib, design, [...(design ? designDiags(lib, design, withBadgeStandards(srcs)) : []), ...stale, ...(away ? [away] : []), ...cErrs, ...reservedNameDiags().filter(d => its(d.file)), ...svInVerilogFiles(lib)]), drawn, { top: mod });   // + design checks (core/lint.js)
  const owners = cFailed.map(([file, c]) => ({ file, module: c.module }));
  const diags = (hierarchy ? hierarchyDiags(all, lib, mod, owners) : all);
  const { ne, nw } = checkedLines(R, diags, 'Check Syntax', () => [`Elaborating top module <${mod}>: ${designSize(design)}.`]);
  setStatus(id, ne ? 'err' : nw ? 'warn' : 'ok');
  return !ne;
}

// the lines a Check Syntax ends with, run from the Process menu (the processes' tree) or from the editor's toolbar
// (#5332): its diagnostics, then, with no error, its elaboration's lines (as XST's: a design with a syntax error is not
// elaborated) and its result. -> its counts of errors and warnings
function checkedLines(R, diags, label, elaborated) {
  setDiagnostics(diags);
  const ne = diags.filter(d => d.severity === 'error').length, nw = diags.length - ne;
  for (const d of diags) {
    const line = message => `${sevWord(d)}:${d.tool || 'HDLCompiler'} - ${d.drawn ? `"${d.file}"` : `"${d.file}" Line ${d.line}`}: ${message}`;
    R.log(line(d.message), d.severity === 'error' ? 'err' : 'warn', { diag: false, location: diagLocation(d), draw: d.message.includes('\n') ? null : () => line(drawnMessage(d)) });   // (in the interface's language, #9788)
  }
  showProblems(diags);   // (the Errors tab, else the Warnings tab, in front: run again too, #2803)
  if (ne) R.log(`\nProcess "${label}" failed (${ne} error(s), ${nw} warning(s))`, 'err', { diag: false });
  else {
    for (const l of elaborated()) R.log(l);
    R.log(`\nProcess "${label}" completed successfully${nw ? ` with ${nw} warning(s)` : ''}`, 'ok');
  }
  return { ne, nw };
}

// Check Syntax of one HDL file (editor toolbar / right-click): parses the project, elaborates every
// module the file defines and reports the diagnostics (core/hdl-check.js).
// Diagnostics of one HDL file in the context of the project (text: the editor's current text); its callers await
// loadPrimitives() and loadDesignChecks() first.
export function hdlDiagnostics(path, text, info = []) {
  const r = hdlCheck(hdlJob(path, text));
  info.push(...r.info);
  return diagsFor({ errors: r.diags }, null);
}
/** The same as one types (#4773): in a Web Worker (web/js/hdl-check-client.js), the file's modules elaborated once it
 *  reads without an error; null when a newer check of the file was asked meanwhile. */
export async function liveHdlDiagnostics(path, text) {
  await loadPrimitives();   // (the primitives' libraries, loaded on first use, #7107)
  const r = await checkLive({ ...hdlJob(path, text), clean: true });
  return r && diagsFor({ errors: r.diags }, null);
}
// the check's data (plain, for the worker): the sources in the file's view, the primitives' models with them
function hdlJob(path, text) {
  const sim = S.project.files.find(f => f.path === path)?.role === 'sim';
  const srcs = designState.sources.filter(s => (s.lang === 'vhdl' || s.lang === 'verilog') && (inView(s.role, sim) || s.path === path))
    .map(s => (s.path === path && text != null ? { ...s, text } : s));
  const at = placeOf(path), its = at == null ? srcs : topSources(srcs, null, at);   // (its place's modules before others of their names, #11301)
  return { path, sources: withPrimitives(withBadgeStandards(its)).map(plainSource), lint: lintEnabled() };
}
const plainSource = ({ path, lang, role, text, vhdl2008 }) => ({ path, lang, role, text, vhdl2008 });

/** A file's own checker, its Check Syntax's and its editor's (loaded on first use): an AVR's or a PIC24's assembly
 *  program's (core/asm-check.js, #6465), a JSON or TOML file's (core/data-check.js, #6475): { name (Check Syntax's
 *  "Analyzing … file"), tool, async (check's a promise: a Python program's, #6479), check(text) (its diagnostics) }, or
 *  null (none of those). */
export async function ownChecker(path) {
  // (a Python program: MicroPython's compiler, asynchronous; its check null where MicroPython cannot be loaded, #6479)
  if (/\.py$/i.test(path)) {
    const P = await import('/core/py-check.js');
    return { name: 'Python', tool: 'MicroPython', async: true, check: (t) => P.checkPython(t, path) };
  }
  if (/\.(json|toml)$/i.test(path)) {
    const D = await import('/core/data-check.js'), kind = D.dataOf(path);
    return { name: D.dataName(kind), tool: 'SilinxData', check: (t) => D.checkData(t, path, kind) };
  }
  const cpu = /\.(asm|s)$/i.test(path) ? cpuOfFile(path) : null, A = cpu ? await import('/core/asm-check.js') : null, kind = A?.asmOf(path, cpu);
  return kind ? { name: A.asmName(kind), tool: 'SilinxAsm', check: (t) => A.checkAsm(t, path, kind, mcuOfFile(path)) } : null;
}

export async function checkFileSyntax(path) {
  if (!await saveAll()) return false;
  const R = startRun({ process: 'Check Syntax', source: 'check', of: ` of ${path}` });   // (its lines its own, #4749)
  // (an assembly program, a JSON or TOML file, a Python program: its own checker's, #6465, #6475, #6479; no status, #6508)
  const own = await ownChecker(path);
  if (own) {
    R.log(`Analyzing ${own.name} file "${path}"`);
    const diags = await own.check(await api.readFile(S.project.name, path));
    if (!diags) R.log('WARNING: a Python program is checked by MicroPython\'s compiler, which the local server serves: not checked here', 'warn');
    const { ne } = checkedLines(R, (diags ?? []).map(d => ({ ...d, tool: own.tool })), 'Check Syntax', () => []);
    return !ne;
  }
  // (a processor's C: its own checks, not Silinx HLS's, core/cpu-c.js, #6127)
  const cpu = cpuOf(path), cFile = isC(path) || !!cpu;
  // (an FPGA's C: Silinx HLS's, or the simulation's, the DPI's, core/c-syntax.js, #8865)
  const C = cFile && !cpu ? await import('/core/c-syntax.js') : null, text = cFile ? await api.readFile(S.project.name, path) : null;
  R.log(cpu ? `Analyzing ${cpuName(cpu)} file "${path}"` : cFile ? `Analyzing ${C.cCheckerName(path, text, roleIn(S.project, path))} file "${path}"` : `${/\.vhdl?$/i.test(path) ? 'Parsing VHDL' : 'Analyzing Verilog'} file "${path}" into library work`);
  const info = [];
  const diags = cpu ? cpuDiagnostics(path, text, cpu).map(d => ({ ...d, tool: 'SilinxC' }))
    : cFile ? cDiagnostics(C, path, text, info) : (await Promise.all([loadPrimitives(), loadDesignChecks()]), hdlDiagnostics(path, null, info));
  if (cFile) for (const l of info) R.log(l);   // (a C source's top function, its analysis's; an HDL file's modules elaborated: with no error only, #5332)
  const { ne, nw } = checkedLines(R, diags, 'Check Syntax', () => (cFile ? [] : info));
  return !ne;
}

// Silinx HLS (#1524): the checks of a C source (core/c-syntax.js), its top function said: HLS's, the RTL blackboxes it calls
// (#2995: in their own files), the errors of its HDL (#8865); the simulation's C, the DPI's, its own (#8865)
function cDiagnostics(C, path, text, info) {
  const r = C.checkCFile(path, text, { role: roleIn(S.project, path), hls: cState.hls, lang: S.project.preferredLanguage, ...hlsAt(path).options });
  if (r.top) info.push(`Top function: ${r.top}`);
  return r.diagnostics.map(d => ({ ...d, tool: 'SilinxC' }));
}

// ------------------------------------------------------------------ process status persistence
// The implementation process marks (synth / translate / map / par / impl / bitgen) are saved in
// build/silinx-status.json with a fingerprint of the sources + constraints, and restored when the
// project is opened (marked out of date if the sources changed since). Older builds without that
// file get their marks from ISE's reports and output files.
export const SIM_MODEL_NAMES = { postsynth: 'Post-Synthesis', posttrans: 'Post-Translate', postmap: 'Post-Map', postpar: 'Post-Place & Route' };
const STATUS_FILE = 'build/silinx-status.json';

function sourcesFingerprint() {
  const parts = designState.sources.filter(f => f.role !== 'sim').map(f => `${f.path}\n${f.text}`).sort();
  parts.push(`ucf\n${S.project.constraints}\n${filesState.ucfText ?? ''}`, `top\n${S.project.top}`, `dev\n${JSON.stringify(S.project.device)}`, ...psInputs());
  let h = 2166136261;                                    // FNV-1a, enough to detect changes
  for (const c of parts.join('\0')) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
  return h.toString(16);
}

// the synthesis's own inputs (#280): the design sources (not the test benches, not the constraints), the
// top, the device, the synthesis tool and its effort (#282); the run that synthesized them ok is kept
// (runState.synthDone: { fingerprint, status }), so that Implement Design with the Silinx toolchain starts at
// Translate while they are the same
export function synthFingerprint(sources) {
  const ucf = S.project.constraints;
  const parts = sources.filter(f => f.role !== 'sim' && f.path !== ucf && !CONSTRAINTS_FILE.test(f.path)).map(f => `${f.path}\n${f.text}`).sort();
  parts.push(`top\n${S.project.top}`, `dev\n${JSON.stringify(S.project.device)}`, `tool\n${S.project.synthTool || ''}\n${openMode()}`, `effort\n${S.project.impl?.optLevel ?? ''}\n${S.project.impl?.optMode ?? ''}`, ...psInputs());
  let h = 2166136261;
  for (const c of parts.join('\0')) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
  return h.toString(16);
}

// (a lone Zynq's register map and its PL function's source, their texts, and its EMIO lines, its PL top's inputs, #9683; nothing for any other)
const psInputs = () => (psTopped(S.project) ? [`ps\n${S.project.psMap ?? ''}\n${designState.viewTexts?.[S.project.psMap] ?? ''}\n${S.project.psFn ?? ''}\n${designState.viewTexts?.[S.project.psFn] ?? ''}\n${JSON.stringify(S.project.psEmio ?? {})}`] : []);

export async function loadUcfText() {
  let text = null;
  if (S.project?.constraints && filesState.fileTree?.includes(S.project.constraints)) {
    try { text = await api.readFile(S.project.name, S.project.constraints); } catch { /* none */ }
  }
  filesState.ucfText = text;
  return text;
}

export async function saveImplStatus() {
  try {
    await loadUcfText();
    const status = Object.fromEntries(IMPL_IDS.filter(id => procState.status[id] && procState.status[id] !== 'running').map(id => [id, procState.status[id]]));
    await api.writeFile(S.project.name, STATUS_FILE, JSON.stringify({ top: flowTop(S.project), fingerprint: sourcesFingerprint(), time: new Date().toISOString(), status, ...(runState.synthDone && { synth: runState.synthDone }) }, null, 2));
  } catch { /* best effort */ }
}

// fromReports: a run made outside the page (the MCP server, #2843): its marks from its reports, not the page's
// saved ones (of an earlier run)
export async function restoreImplStatus({ fromReports = false } = {}) {
  runState.synthDone = null;
  await loadUcfText();
  const top = flowTop(S.project);
  if (!top) return;
  let saved = null;
  if (fromReports) for (const id of IMPL_IDS) delete procState.status[id];
  else try { saved = JSON.parse(await api.readFile(S.project.name, STATUS_FILE, { ifAny: true })); } catch { /* none */ }
  await loadUcfText();
  let status = {};
  runState.synthDone = saved?.top === top && saved.synth?.fingerprint ? saved.synth : null;
  if (saved && saved.top === top) status = saved.status || {};
  else {
    // derive from ISE's reports (builds made before status saving, or by run.sh elsewhere)
    let rep = null;
    try { rep = await api.reports(S.project.name); } catch { /* none */ }
    const sum = rep?.summary;
    if (!sum || rep.top !== builtTop(S.project)) { if (fromReports) renderProcesses(); return; }
    status = reportMarks(rep);
  }
  const fresh = !saved || saved.fingerprint === sourcesFingerprint();
  for (const id of IMPL_IDS) if (status[id]) procState.status[id] = fresh || status[id] === 'err' ? status[id] : 'stale';
  if (!fresh) uiLog('Sources changed since the last implementation run: processes marked out of date.', 'info');
  renderProcesses();
}
