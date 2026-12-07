// The Processes panel (#405: out of app.js): the processes of the selected source and what runs them, Check Syntax
// and the elaboration's diagnostics, and the processes' status kept in the project's build folder.
import { rowBadges, rowMeta } from './tree-badges.js';
import { openFlowDevice, openOnlyDevice, quartusDevice, vivadoDevice } from '/packages/silinx-fpga/src/parts.js';
import { api } from './api.js';
import { icons, icon } from './icons.js';
import { h, dialog, popupMenu, longPressMenu } from './ui.js';
import { compile, elaborate } from '/core/compile.js';
import { reservedModuleDiags } from '/core/reserved.js';
import { naturalCompare } from '/core/hier-order.js';
import { checkC } from '/core/c-check.js';
import { iseOnlyDevice, projectToolchain } from '/core/family-profile.js';
import { blackboxChecks } from '/core/c-blackbox.js';
import * as wiz from './wizards.js';
import { designDiags, lintEnabled, sevWord } from './diaghelp.js';
import { designSize, hdlCheck } from '/core/hdl-check.js';
import { checkLive } from './hdl-check-client.js';
import { S, flushDoc, openFile, openFpgaView, openImpact, openPinPlanner, openSummary,
  viewRoots, withPrimitives } from './app.js';
import { loadPrimitives } from '/core/unisim-lazy.js';
import { logError, logInfo, showProblems, setDiagnostics, startRun, uiLog } from './console.js';
import { diagLocation } from '/core/message.js';
import { backAnnotatePins, checkUcfFile, postParTiming, runImpl, stopProcesses,
  textPowerReport, worst } from './implement.js';
import { isAsm, isFsm, isPn, isTt, openAsm, openFsm, openPetri, openSch, openTt } from './drawings.js';
import { inView, setTop, testBench } from './design.js';
import { openWizardModule, wizardProcessOf } from './wizard-modules.js';
import { openEmulator, openSchematic, openTechSchematic, runSimulation } from './viewers.js';
import { cProcesses, cpuDiagnostics, cpuName, cpuOf, cpuOfFile, failedCDiags, isC } from './c-source.js';
import { openCModel } from './c-model.js';
import { EXTRA_STEPS, FLOW_PROCS, IMPL_IDS, buildProcesses, simModelsOf, toolOf } from './tool-descriptors.js';
import { checkLabel, designOnly, shownDiag } from './design-only.js';
import { failedModule, withDrawingErrors } from '/core/drawing-diags.js';
import { hierarchyDiags } from '/core/top-hierarchy.js';
import { syncState } from './state-sync.js';
import { cState } from './state-c.js';
import { runState } from './state-run.js';
import { systemProcesses } from './system-processes.js';
import { psProcesses } from './zynq-ps-ui.js';
import { systemEmulateProcesses } from './system-emulate-ui.js';
import { systemSimulateProcesses } from './system-simulate-ui.js';
import { systemImplementProcesses } from './system-implement-tree.js';
import { systemTop, shownSystem } from './design-system.js';
import { panes } from './state-panes.js';
import { filesState } from './state-files.js';
import { docsState } from './state-docs.js';
import { designState } from './state-design.js';
import { procState } from './state-proc.js';
import { hierarchyDefs, topDef } from './task-hierarchy.js';
import { withMenus } from './device-menu-rows.js';
import { pinsTags } from './device-menu.js';
import { CONSTRAINTS_FILE } from '/core/flow-files.js';

export { EXTRA_STEPS, IMPL_IDS } from './tool-descriptors.js';

const $ = id => document.getElementById(id);

const STATUS_ICON = { ok: 'ok', warn: 'warn', err: 'err', running: 'running', stale: 'stale' };

// The Design Summary can always be (re)opened from the Processes panel: whatever is selected, in both views
const SUMMARY_PROC = { id: 'summary', label: 'Design Summary/Reports', ico: 'summary', run: () => openSummary() };
// The Silinx toolchain: Synthesize,
// Implement Design and Generate Programming File run Silinx's own flow on the server.
// the project's toolchain, its device's (#6800): the Silinx toolchain's but a Vivado or Quartus device's on the local server
// (XST no more, #6940: a project that chose it, the Silinx toolchain's)
// (a device of Vivado's, on the local server: AMD Vivado's, #1649, unless the project's synthesis tool is Silinx: the Silinx
// toolchain's 7-series back end, on trial: the 7-series an experimental family, #3146; a Vivado-only family's, #3895, whatever it says)
export const vivadoMode = () => !api.standalone && vivadoDevice(S.project?.device) && (S.project?.synthTool !== 'silinx' || !openFlowDevice(S.project?.device));
/** An Intel device's on the local server: Intel Quartus Prime's (#5378); the browser edition has none. */
// (an Intel device: Quartus's on the local server, #5378; a Cyclone V part of nextpnr-mistral's the Silinx toolchain's when it is the
// project's synthesis tool, and in the browser edition, #5377)
const openIntel = () => quartusDevice(S.project?.device) && openFlowDevice(S.project?.device) && (api.standalone || S.project?.synthTool === 'silinx');
export const quartusMode = () => !api.standalone && quartusDevice(S.project?.device) && !openIntel();
export const openMode = () => !vivadoMode() && !quartusMode() && (openOnlyDevice(S.project?.device) || openIntel() || projectToolchain(S.project, { standalone: api.standalone }) === 'silinx');
/** The project's tool (its descriptor, web/js/tool-descriptors.js): what the process tree and the tasks are built from. */
export const projectTool = () => toolOf(S.project?.device, openMode(), { standalone: api.standalone, designOnly: designOnly(), iseOnly: iseOnlyDevice(S.project?.device) });
// Tasks ▸ Implement: the top module's processes, whatever the Design pane has selected since (#1208)
const implTop = () => { const d = document.documentElement.dataset; return d.layout === 'tasks' && d.task === 'impl'; };
/** The item whose processes are shown and the view: the selection's, or in Implement the top module's. */
function procsShown() {
  if (!implTop()) return { sel: panes.sel || {}, view: designState.view };
  const top = S.project?.top;
  return { sel: top ? { type: 'module', module: top, file: designState.modules.find(m => m.name === top)?.file } : {}, view: 'impl' };
}
function processDefs(sel, view) {
  if (!S.project) return [];
  const defs = selectionProcesses(sel, view);
  // (a design and simulation project: no Design Summary, its reports the flow's, #3780)
  if (designOnly()) return defs.filter(p => p.id !== 'summary');
  return defs.some(p => p.id === 'summary') ? defs : [SUMMARY_PROC, ...defs.filter(p => p.id !== 'none')];
}
// a row's processes that no task's tree shows (#6423): the Silinx interface offers them in the row's menu (a board's
// Add Bench, a Zynq's PS program's, an FPGA node's Check Syntax and View RTL Schematic, the System's Implement Bench;
// the Design Summary of a System with no FPGA node, whose Implement shows none)
const MENU_PROCS = new Set(['node-shield', 'check', 'rtl', 'ps-compile', 'ps-run', 'sys-impl']);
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
  const sys = systemProcesses(sel, view, { check: mod => checkSyntax(mod), rtl: mod => openSchematic(mod) });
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
  // a C module: its C simulation, co-simulation and report first (#1531)
  const cp = isC(sel.file) ? cProcesses(sel.file) : [];
  if (view === 'sim') return [
    ...cp,
    { id: 'isim', label: 'SSim Simulator', ico: 'sim', children: [
      { id: 'sim-check', label: checkLabel('Behavioral Check Syntax'), ico: 'process', run: () => checkSyntax(mod, true) },
      { id: 'sim-run', label: 'Simulate Behavioral Model', ico: 'wave', run: () => runSimulation(mod) },
      // (the models the project's tool generates: none in the flows with no netgen, #3707)
      ...Object.entries(SIM_MODEL_NAMES).filter(([step]) => simModelsOf(projectTool()).includes(step)).map(([step, name]) => ({ id: `sim-${step}`, label: `Simulate ${name} Model`, ico: 'wave', run: () => runSimulation(mod, step) })),
    ] },
    { id: 'verify', label: 'Verify Equivalence…', ico: 'process', run: async () => (await import('./verify.js')).verifyProcess(mod) },   // (#3177)
    { id: 'verify-assert', label: 'Verify Assertions…', ico: 'process', run: async () => (await import('./verify.js')).assertProcess(mod) },
    ...(designOnly() ? [] : [{ id: 'rtl-sim', label: 'View RTL Schematic', ico: 'schematic', run: () => openSchematic(mod) }]),   // (#3891)
    { id: 'tb-wiz', label: 'Create Test Bench (Wizard)…', ico: 'template', run: () => testBench(mod) },
    ...(cp.length || designOnly() ? [] : [{ id: 'cmodel-sim', label: 'View C Model', ico: 'process', run: () => openCModel(mod) }]),   // (#1530; none in a design project, #3780)
  ];
  // synthesis, implementation and emulation work on the project's top module (onTop: what they do to
  // it, said before running when another module is selected, #223)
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
    ...buildProcesses(projectTool(), {
      parts: { summary: SUMMARY_PROC, constraints: constraintsProcs(mod), emulate: emulateProcs(top, 'emulates') },
      runFlow: steps => runImpl(top, steps),
      actions: {
        rtl: () => openSchematic(mod), tech: () => openTechSchematic(top), check: () => checkSyntax(mod),
        ...(cp.length ? {} : { cmodel: () => openCModel(mod) }),   // (#1530)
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

// the constraints of module `mod` (Implement's, and Emulate's, #1204): I/O Pin Planning alone, its views the table, the
// board and the text (Edit Constraints (Text) of before), its Check Check Constraints (#5642); opened in the task it is
// run from (`task`: Emulate's, else Implement's)
const constraintsProcs = (mod, task) => ({ id: 'pins', label: 'I/O Pin Planning', ico: 'pins', run: () => openPinPlanner(mod, { task }) });
// Emulate (Emulate on Board before #5789) and its models, of the top module `top` (onTop: what it does to the top, said
// when another module is selected; none in Emulate's own list, which is the top's); the models the project's tool
// generates (#3704)
const emulateProcs = (top, onTop) => ({ id: 'emulate', label: 'Emulate', ico: 'board', onTop, run: () => openEmulator(top), children: [
  { id: 'emulate-rtl', label: 'Emulate Behavioral Model (RTL)', ico: 'board', onTop, run: () => openEmulator(top) },
  ...Object.entries(SIM_MODEL_NAMES).filter(([step]) => simModelsOf(projectTool()).includes(step)).map(([step, name]) => ({ id: `emulate-${step}`, label: `Emulate ${name} Model`, ico: 'board', onTop, run: () => openEmulator(top, { model: step }) })),
] });
/** The processes of the Tasks interface's Emulate (#1204): the top module's I/O Pin Planning and Emulate; under the
 *  design's hierarchy as the Design pane shows it (#5789, web/js/task-hierarchy.js): the project, its device, its top
 *  module (no source's badge). */
function emulateProcesses() {
  const pj = S.project, top = pj?.top;
  return top ? withMenus(hierarchyDefs(pj, [topDef(top, [constraintsProcs(top, 'emu'), emulateProcs(top)], 'emu')], 'emu'), 'emu', { tags: pinsTags({ task: 'emu' }) }) : [];
}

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
  // (a multi-device project's: its System's and its nodes' tree, #5581's part 4: web/js/system-implement-tree.js)
  const implSys = implTop() && systemTop() ? systemImplementProcesses() : null;
  const noTop = !implSys && implTop() && S.project && !S.project.top;
  // (the Tasks interface's Implement: under the project, its device and its top module, #5789)
  const defs = noTop ? [] : processDefs(sel, view);
  renderProcessTree(host, implSys || (implTop() && defs.length ? withMenus(hierarchyDefs(S.project, [topDef(S.project.top, defs, 'impl')], 'impl'), 'impl') : defs));
  if (noTop) host.append(noTopNote());
  // (Build All and Program All, the System's, #5581's part 4: its row's menu, a bar above the tree before #5939)
  // (Emulate's list in the Tasks interface: the states and the selection the same, #1204)
  // (with no top module, why the list is empty and Set Top Module…, as Implement's, #1422)
  // (a multi-device project's: its System's and its nodes' tree, #5581: web/js/system-emulate-ui.js)
  const sys = systemTop() ? systemEmulateProcesses() : null;
  for (const el of document.querySelectorAll('.task-emu-tree')) { renderProcessTree(el, sys || emulateProcesses()); if (!sys && S.project && !S.project.top) el.append(noTopNote()); }
  // (Simulate's, a multi-device project's, #5581: web/js/system-simulate-ui.js)
  const simSys = systemTop() ? systemSimulateProcesses() : null;
  for (const el of document.querySelectorAll('.task-sim-system')) { if (simSys) renderProcessTree(el, simSys); else el.replaceChildren(); }
  // (Emulate Bench: its row's menu; I/O Pin Planning a node's, in its row of the tree, #5581's part 2, #5642; a bar above
  // the tree before #5939)
}

function noTopNote() {
  return h('div', { class: 'task-no-top' },
    h('p', {}, 'No top module is set: the design is implemented from its top module, so set one to see its processes.'),
    h('button', { class: 'btn', type: 'button', onclick: () => chooseTop() }, 'Set Top Module…'));
}
/** Set Top Module…: the top chosen among the design's modules, the hierarchy's roots first (#1224). */
async function chooseTop() {
  const roots = viewRoots(false).sort(naturalCompare);   // (in their names' order, not the files'; natural: x_2 before x_10, #3819)
  const names = [...new Set([...roots, ...designState.modules.filter(m => m.kind !== 'package' && m.role !== 'sim').map(m => m.name).sort(naturalCompare)])];
  if (!names.length) return logInfo('The project has no module that can be the top yet');
  const sel = h('select', { style: { width: '100%' } }, ...names.map(n => h('option', { value: n, 'data-no-i18n': true }, n)));
  const r = await dialog({
    title: 'Set Top Module', width: 420,
    body: h('div', {}, h('label', {}, 'The module the design is implemented from:'), sel),
    buttons: [{ label: 'OK', primary: true, value: true }, { label: 'Cancel', value: null }],
  });
  if (!r) return;
  await setTop(sel.value, false);
  // (Implement in front: its Design Summary opened at once, as when Implement is chosen with a top, #1372)
  if (implTop()) await openSummary();
}

/** The tree of the processes `defs` drawn in `host`: each with its state, run by a double-click, its menu. */
// a row's tags ([I/O Pins], #5878: { id, text, title, run }), after its name, or nothing
function rowTags(tags) {
  if (!tags?.length) return null;
  return h('span', { class: 'row-tags' }, ...tags.map(t => {
    const b = h('button', { type: 'button', class: 'row-tag', tabindex: '-1', title: t.title, 'data-tag': t.id }, t.text);
    b.addEventListener('click', e => { e.stopPropagation(); t.run(); });
    b.addEventListener('dblclick', e => e.stopPropagation());
    return b;
  }));
}
function renderProcessTree(host, defs) {
  host.innerHTML = '';
  const tree = h('ul', { class: 'tree' });
  const add = (ul, p) => {
    const li = h('li', { 'data-proc': p.id || null });   // (the Tasks interface leaves other tasks' groups out of Implement: #923)
    const st = p.status !== undefined ? p.status : procState.status[p.id];   // (a System node's: its build plan's state, #5581)
    // collapsed groups are remembered: the panel is redrawn on every status change
    const key = p.id || p.label;
    const collapsed = panes.procCollapsed.has(key);
    const group = !!p.children?.length;
    const tw = h('span', { class: 'twisty' }, group ? (collapsed ? '▸' : '▾') : '');
    const isSel = panes.selProc?.id === p.id && panes.selProc?.label === p.label;
    // (a hierarchy's row, the project's bench, a device, a top module, #7660: as the Design pane's, no status before its
    // icon, its state, if it has one, after its name; its badges and meta as the Design pane's, web/js/tree-badges.js)
    const hier = !!(p.raw || p.hier);
    const status = h('span', { class: 'status', 'data-status': st || null, html: st ? icons[STATUS_ICON[st]] : '' });
    const row = h('div', { class: `row${p.disabled ? ' disabled' : ''}${isSel ? ' sel' : ''}${hier ? ' proc-hier' : ''}`, ...(p.title ? { title: p.title } : {}) }, tw, hier ? null : status, icon(p.ico || 'process'),
      h('span', { class: 'lbl', ...(p.raw ? { 'data-no-i18n': '' } : {}) }, p.label), rowBadges(p.badges, { pick: () => row.click() }), rowMeta(p.meta), hier && st ? status : null, rowTags(p.tags));   // (raw: a name, not translated)
    const sub = h('ul');
    if (collapsed) sub.style.display = 'none';
    li.append(row, sub);
    const toggle = () => {
      if (!p.children?.length) return;
      if (panes.procCollapsed.has(key)) panes.procCollapsed.delete(key); else panes.procCollapsed.add(key);
      const c = panes.procCollapsed.has(key);
      sub.style.display = c ? 'none' : '';
      tw.textContent = c ? '▸' : '▾';
    };
    tw.addEventListener('click', e => { e.stopPropagation(); toggle(); });
    tw.addEventListener('dblclick', e => e.stopPropagation());
    // the icon of a group also expands / collapses it (single click; double-click on the name runs it)
    const ico = row.querySelector('.ico');
    if (group && ico) { ico.style.cursor = 'pointer'; ico.addEventListener('click', e => { e.stopPropagation(); toggle(); }); ico.addEventListener('dblclick', e => e.stopPropagation()); }
    row.addEventListener('click', () => { host.querySelectorAll('.row.sel').forEach(r => r.classList.remove('sel')); row.classList.add('sel'); panes.selProc = p; });
    row.addEventListener('dblclick', () => { if (p.disabled && p.title) logInfo(p.title); else if (p.run && !p.disabled) runProcess(p); });
    // (the hierarchy's rows, #5789: names, no process's menu; the project's and the device's their own, #5878: p.menu)
    if (p.menu) { row.addEventListener('contextmenu', e => { e.preventDefault(); row.click(); p.menu(e); }); longPressMenu(row); } else if (!p.raw) row.addEventListener('contextmenu', e => {
      e.preventDefault(); row.click();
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
  for (const p of defs) add(tree, p);
  host.append(tree);
}

// Only the ISE implementation runs are exclusive (one build directory); simulation, check syntax,
// schematics, editors and programming run in the browser or independently and stay available.
const ISE_PROCS = FLOW_PROCS;
export async function runProcess(p) {
  if (procState.busy && ISE_PROCS.includes(p.id)) { logError('An implementation is already running (use Stop to cancel it)'); return; }
  if (p.onTop && !await topConfirmed(p.label, p.onTop)) return;
  try { await p.run(); }
  catch (e) { uiLog(`ERROR: ${e.message}`, 'err'); console.error(e); }
}

// Synthesis, implementation and emulation work on the project's top module (#223): when the module
// selected in the Design pane is another one, the user is told first (OK runs it on the top, Cancel
// does nothing). title: the process; verb: what it does to the top ('implements', 'synthesizes', 'emulates').
export async function topConfirmed(title, verb) {
  const top = S.project?.top, sel = panes.sel?.module;
  if (implTop()) return true;   // (Implement's processes are the top's, #1208)
  if (!top || !sel || sel.toLowerCase() === top.toLowerCase()) return true;
  return !!await dialog({
    title, width: 460,
    body: h('div', { class: 'msg msg-warn' }, h('div', { class: 'msg-icon' }, '!'), h('div', { class: 'msg-text' },
      h('div', {}, `${title} ${verb} the top module '${top}', not the selected module '${sel}'.`),
      h('div', { class: 'hint' }, 'Another module becomes the top with Set as Top Module (its right-click menu).'))),
    buttons: [{ label: 'OK', value: true, primary: true }, { label: 'Cancel', value: null }],
  });
}

export function setStatus(id, st) { procState.status[id] = st; renderProcesses(); }
export function markStale() {
  for (const k of Object.keys(procState.status)) if (procState.status[k] && procState.status[k] !== 'running') procState.status[k] = 'stale';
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
  return !unsaved.length;
}

// hierarchy: the Check Syntax a run of `mod` starts with (Implement Design, its processes, the Board Emulator, a
// simulation, #4421): only its hierarchy's errors, as ISE's; a file with errors outside it a warning, left out of the run
export async function checkSyntax(mod, sim = false, { hierarchy = false } = {}) {
  const id = sim ? 'sim-check' : 'check';
  try { return await checkSyntaxInner(mod, sim, id, hierarchy); }
  catch (e) { setStatus(id, 'err'); uiLog(`ERROR: ${e.message}`, 'err'); return false; }
}
async function checkSyntaxInner(mod, sim, id, hierarchy) {
  await loadPrimitives();   // (the primitives' libraries, loaded on first use, #7107)
  if (!await saveAll()) { setStatus(id, 'err'); return false; }
  // (the drawings' HDL files checked against their drawings first, #5872: never a stale or hand-edited one)
  if ((await (await import('./drawing-check.js')).checkProjectDrawings())?.written.length) await (await import('./project.js')).reloadProject(false);
  setStatus(id, 'running');
  const R = startRun({ process: checkLabel(sim ? 'Behavioral Check Syntax' : 'Check Syntax'), source: 'check' });   // (its lines its own, #4749)
  // (not the HDL of a drawing with errors: its errors said instead, #5799)
  const srcs = designState.sources.filter(s => (s.lang === 'vhdl' || s.lang === 'verilog') && inView(s.role, sim) && !(s.view && s.errors && !/\.(c|cpp|cc|cxx)$/i.test(s.path)));
  // (a design and simulation project, #3780: its drawings named, not their HDL files)
  for (const s of srcs) {
    if (!designOnly()) R.log(`${s.lang === 'vhdl' ? 'Parsing VHDL' : 'Analyzing Verilog'} file "${s.path}" into library work`);
    else if (designState.hdlToSch?.[s.path]) R.log(`Checking drawing "${designState.hdlToSch[s.path]}"`);
  }
  const lib = compile(withPrimitives(srcs));
  // (a C source whose HDL cannot be made, #2995: its errors; its module, the top, then not elaborated)
  const cErrs = failedCDiags();
  // (a drawing whose module cannot be made, #3934: its errors on it, the design needing it; its module, the top, then not
  // elaborated either)
  const cTop = Object.values(cState.cFailed || {}).some(c => String(c.module || '').toLowerCase() === String(mod).toLowerCase()) || failedModule(designState.failedDrawings, mod);
  const design = cTop ? null : elaborate(lib, mod);
  // (an HDL file its drawing could not generate again, #303: an error of the file, the drawing's errors in it)
  const stale = srcs.filter(s => syncState.staleHdl?.[s.path]).map(s => {
    const { from, why } = syncState.staleHdl[s.path];
    return { severity: 'error', file: s.path, line: 1, col: 1, tool: 'Silinx', message: designOnly() ? `${from}: its module is not up to date: ${why}. Fix ${from}.`   // (#3891)
      : `${s.path} is not up to date: ${from} cannot generate it, ${why}. Fix ${from} (its HDL is then generated again).` };
  });
  // (+ the modules named with a reserved word, #679)
  // (a design project's: its drawings named, #3891)
  const all = withDrawingErrors(diagsFor(lib, design, [...(design ? designDiags(lib, design) : []), ...stale, ...cErrs, ...reservedNameDiags()]), designState.failedDrawings, { top: mod, design: designOnly() });   // + design checks (core/lint.js)
  const owners = Object.entries(cState.cFailed || {}).map(([file, c]) => ({ file, module: c.module }));
  const diags = (hierarchy ? hierarchyDiags(all, lib, mod, owners) : all).map(shownDiag);
  const { ne, nw } = checkedLines(R, diags, checkLabel(), () => [`${designOnly() ? 'Checking' : 'Elaborating'} top module <${mod}>: ${designSize(design)}.`]);
  setStatus(id, ne ? 'err' : nw ? 'warn' : 'ok');
  return !ne;
}

// the lines a Check Syntax ends with, run from the Process menu (the processes' tree) or from the editor's toolbar
// (#5332): its diagnostics, then, with no error, its elaboration's lines (as XST's: a design with a syntax error is not
// elaborated) and its result. -> its counts of errors and warnings
function checkedLines(R, diags, label, elaborated) {
  setDiagnostics(diags);
  const ne = diags.filter(d => d.severity === 'error').length, nw = diags.length - ne;
  for (const d of diags) R.log(`${sevWord(d)}:${d.tool || 'HDLCompiler'} - ${d.drawn || (!d.line && designOnly()) ? `"${d.file}"` : `"${d.file}" Line ${d.line}`}: ${d.message}`, d.severity === 'error' ? 'err' : 'warn', { diag: false, location: diagLocation(d) });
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
// Diagnostics of one HDL file in the context of the project (text: the editor's current text).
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
  return { path, sources: withPrimitives(srcs).map(plainSource), lint: lintEnabled() };
}
const plainSource = ({ path, lang, role, text }) => ({ path, lang, role, text });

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
  return kind ? { name: A.asmName(kind), tool: 'SilinxAsm', check: (t) => A.checkAsm(t, path, kind) } : null;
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
  R.log(cpu ? `Analyzing ${cpuName(cpu)} file "${path}"` : cFile ? `Analyzing Silinx HLS file "${path}"` : `${/\.vhdl?$/i.test(path) ? 'Parsing VHDL' : 'Analyzing Verilog'} file "${path}" into library work`);
  const info = [];
  const diags = cpu ? cpuDiagnostics(path, await api.readFile(S.project.name, path), cpu).map(d => ({ ...d, tool: 'SilinxC' }))
    : cFile ? await cDiagnostics(path, info) : (await loadPrimitives(), hdlDiagnostics(path, null, info));
  if (cFile) for (const l of info) R.log(l);   // (a C source's top function, its analysis's; an HDL file's modules elaborated: with no error only, #5332)
  const { ne, nw } = checkedLines(R, diags, 'Check Syntax', () => (cFile ? [] : info));
  return !ne;
}

// Silinx HLS (#1524): the checks of a C source (core/c-check.js), its top function said
async function cDiagnostics(path, info) {
  const text = await api.readFile(S.project.name, path);
  const r = checkC(text, path);
  if (r.top) info.push(`Top function: ${r.top}`);
  // (the descriptions of the RTL blackboxes it calls too, as its synthesis checks them, #2995: in their own files)
  const bb = r.ok && cState.hls ? blackboxChecks(r, cState.hls) : [];
  return [...r.diagnostics.map(d => ({ ...d, file: path, tool: 'SilinxC' })), ...bb.map(d => ({ ...d, tool: 'SilinxC' }))];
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
  parts.push(`ucf\n${S.project.constraints}\n${filesState.ucfText ?? ''}`, `top\n${S.project.top}`, `dev\n${JSON.stringify(S.project.device)}`);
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
  parts.push(`top\n${S.project.top}`, `dev\n${JSON.stringify(S.project.device)}`, `tool\n${S.project.synthTool || ''}\n${openMode()}`, `effort\n${S.project.impl?.optLevel ?? ''}\n${S.project.impl?.optMode ?? ''}`);
  let h = 2166136261;
  for (const c of parts.join('\0')) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
  return h.toString(16);
}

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
    await api.writeFile(S.project.name, STATUS_FILE, JSON.stringify({ top: S.project.top, fingerprint: sourcesFingerprint(), time: new Date().toISOString(), status, ...(runState.synthDone && { synth: runState.synthDone }) }, null, 2));
  } catch { /* best effort */ }
}

// fromReports: a run made outside the page (the MCP server, #2843): its marks from its reports, not the page's
// saved ones (of an earlier run)
export async function restoreImplStatus({ fromReports = false } = {}) {
  runState.synthDone = null;
  await loadUcfText();
  if (!S.project?.top) return;
  let saved = null;
  if (fromReports) for (const id of IMPL_IDS) delete procState.status[id];
  else try { saved = JSON.parse(await api.readFile(S.project.name, STATUS_FILE)); } catch { /* none */ }
  await loadUcfText();
  let status = {};
  runState.synthDone = saved?.top === S.project.top && saved.synth?.fingerprint ? saved.synth : null;
  if (saved && saved.top === S.project.top) status = saved.status || {};
  else {
    // derive from ISE's reports (builds made before status saving, or by run.sh elsewhere)
    let rep = null;
    try { rep = await api.reports(S.project.name); } catch { /* none */ }
    const sum = rep?.summary;
    if (!sum || rep.top !== S.project.top) { if (fromReports) renderProcesses(); return; }
    const w = (n) => (n ? 'warn' : 'ok');
    const mapWarn = (rep.map?.utilization || []).find(u => /warnings/i.test(u.name))?.used;
    if (sum.synthesized) status.synth = w(rep.synthesis?.warnings);
    if (sum.mapped) { status.translate = 'ok'; status.map = w(mapWarn); }
    if (sum.routed) { status.par = sum.timingMet === false ? 'warn' : 'ok'; status.impl = worst(status.translate, status.map, status.par); }
    if (sum.bitstream) status.bitgen = 'ok';
  }
  const fresh = !saved || saved.fingerprint === sourcesFingerprint();
  for (const id of IMPL_IDS) if (status[id]) procState.status[id] = fresh || status[id] === 'err' ? status[id] : 'stale';
  if (!fresh) uiLog('Sources changed since the last implementation run: processes marked out of date.', 'info');
  renderProcesses();
}
