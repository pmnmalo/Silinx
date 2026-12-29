// The menu of a device's row (#5878, #5939): the same in the Design pane and in the Tasks interface's Implement
// and Simulate trees, each action where it applies: Try it (#7785: the device on its board, web/js/device-try.js), New Source… and Import Source… for the device (core/source-types.js,
// a System node's in its folder, #5873), its I/O Pin Planning (an FPGA's: the project's top on its board, a System's FPGA
// node's), an FPGA's Check Syntax and View RTL Schematic (its top module's, its whole hierarchy: Check Design a lone FPGA's
// before #11304; Check Design the project's row's, a multi-device project's its Check Bench),
// Design Properties… (its [I/O Pins] tag, Emulate's, gone with the task, #8051).
import { popupMenu } from './ui.js';
import { S, app, findDoc } from './app.js';
import { deviceKind, sourceTypesOf, importsOf } from '/core/source-types.js';
import { projectDeviceInfo } from '/core/project-device-info.js';
import { noDevice, psAlone, severalDevices } from '/core/project-devices.js';
import { boardNodeId } from '/core/bench-circuit.js';
import { noFlowReason } from './design-only.js';
import { isFpga } from '/core/bench-constraints.js';
import { BENCH_PATH, mcuBoard } from '/core/bench-doc.js';
import { projectBenchModel } from '/core/project-bench-model.js';
import { designState } from './state-design.js';
import { deviceTryItem, deviceTryPropsItem } from './device-try.js';
import { filesState } from './state-files.js';
import { loadedFor } from './project-gate.js';

// the open project's one node when it is no multi-device System (an FPGA's, a design project's), or null
const implicitNode = () => {
  const at = { files: filesState.fileTree || [], texts: designState.viewTexts || {} };
  // (a project's System derived, not a multi-device one: its one node, a System's with a module as its top too, #5440, #7200's step 3)
  return projectBenchModel(S.project, at).implicit ? projectDeviceInfo(S.project, at).nodes[0] ?? null : null;
};
// a device Change… changes (#7604): an FPGA's, on a board or on its own chip, a processor board (by its fields, #6051)
const changeable = (n) => !!n && (!!n.board || !!n.device || !!n.chip);   // (a device's own chip's too, #7657)
const wizard = (f, o) => () => import('./wizards.js').then(w => w[f](o));

/** Check Design: the top module's Check Syntax (disabled with no top); `system` a multi-device project's: Check Bench. */
export function checkItem({ system = null } = {}) {
  if (system) return { label: 'Check Bench', action: () => loadedFor('Check Bench', import('./bench-open.js'), m => m.checkBench(system)) };
  return { label: 'Check Design', disabled: !S.project?.top, action: () => S.project?.top && import('./processes.js').then(p => p.checkSyntax(S.project.top)) };
}

/** I/O Pin Planning of a device (`node`: a System's node, { id, kind, module }; else the project's), opened on the Design
 *  page from any task's tree (#8085): its menu item, or null when the device has no pins to plan (no FPGA, no top module,
 *  a node with no module). */
export function pinsItem({ node = null } = {}) {
  if (node) return node.kind === 'fpga' && node.module ? { label: 'I/O Pin Planning', action: () => import('./bench-constraints-ui.js').then(m => m.openNodePins(node.id)) } : null;
  if (deviceKind(implicitNode()) !== 'fpga' || !S.project?.top) return null;
  return { label: 'I/O Pin Planning', action: () => app.openPinPlanner() };
}

/** The I/O Pin Planning of a bench's board part `p` (a double click on its chip under Show inside, #8225): its node's in a
 *  multi-device project, else the project's, as pinsItem opens it; nothing when its device has no pins to plan. */
export async function openPartPins(p) {
  const node = p && severalDevices(S.project) ? (await import('./design-bench.js')).shownSystem()?.system?.nodes.find((n) => n.id === boardNodeId(p)) ?? null : null;
  if (p && severalDevices(S.project) && !node) return;
  pinsItem({ node })?.action();
}

/** The program of a bench's microcontroller board part `p` opened in its editor (#8225: its chip double-clicked under Show
 *  inside): its node's (its sketch, main.py, main.c…, core/device-try.js), in a single device project as in a multi-device one. */
export async function openPartProgram(p) {
  const nodes = p ? (await import('./design-bench.js')).shownSystem()?.system?.nodes ?? [] : [];
  const mcus = nodes.filter((n) => mcuBoard(n.board));
  const node = nodes.find((n) => n.id === boardNodeId(p)) ?? (!severalDevices(S.project) && mcus.length === 1 ? mcus[0] : null);
  if (!node || !mcuBoard(node.board)) return;
  const t = (await import('/core/device-try.js')).nodeTry(node, filesState.diskTree || filesState.fileTree || []);
  if (t.error) { (await import('./console.js')).logError(t.error); return; }
  await app.openFile(t.file);
}

// menu groups, the empty ones left out, a separator between two
const groups = (...gs) => gs.map((g) => g.filter(Boolean)).filter((g) => g.length).flatMap((g, i) => (i ? ['-', ...g] : g));

// an FPGA's Check Syntax and View RTL Schematic, its top module's (#11304: Check Design a lone one's before), the project's
// own device's (no `node`) or a bench's; disabled with no top; a Zynq's with its processor's program alone (`n`), none (#9657)
function topChecks(node, n) {
  if (psAlone(n)) return [];
  const mod = node ? node.module : S.project?.top, device = node?.id ?? null, disabled = !mod;
  const title = disabled ? 'The device has no top module' : null;
  return [
    { label: 'Check Syntax', disabled, title: title ?? 'The device\'s top module and its whole hierarchy', action: () => import('./processes.js').then((p) => p.checkSyntax(mod, false, { device })) },
    { label: 'View RTL Schematic', disabled, title, action: () => import('./viewers.js').then((v) => v.openSchematic(mod, { device })) },
  ];
}

/** The items of a device's menu, an FPGA's the same alone and beside other devices (#11304), but Design Properties…: `node`
 *  a System's node ({ id, kind, board }), else the project's own device; `extra` a task's own first (taskItems); `open` the
 *  Design pane's Open first, `processes` its processes last, after an FPGA's checks (#7606); `pins` false: no I/O Pin
 *  Planning (the Design pane's rows, #6808: the Processes pane's User Constraints and the Tasks' trees have it); `remove`
 *  the Design pane's row: Change…, Delete and an FPGA's checks, which the Implementation tab has as rows. */
export async function deviceItems({ node = null, extra = [], open = null, processes = [], pins = true, remove = false } = {}) {
  const n = node ?? implicitNode(), kind = deviceKind(n), at = node ? node.id : null;
  const bench = !noDevice(S.project) && (filesState.fileTree || []).includes(BENCH_PATH);
  // (its Try it, #7785: the device on its board, right after its Open)
  // (a bench with no device's: its circuit run, #8129)
  // (an FPGA's Try it Properties…, its model: a lone one's, #8118; a bench's, all its devices', #11304; an FPGA with a top
  // module, as its pins' item)
  // (the Design pane's Open, the bench: a lone device's as one's beside other devices, an FPGA's, #11304, a microcontroller's, #11682)
  const opened = open ?? (remove && bench ? { label: 'Open', action: async () => (await import('./drawings.js')).openCircuit(BENCH_PATH) } : null);
  return groups(extra, [opened], [noDevice(S.project) ? (node ? null : benchTryItem()) : deviceTryItem(node), isFpga(n) && pinsItem({ node }) ? await deviceTryPropsItem(node) : null], [
    // (New Source… and Import Source… in one, #6417: its New Source tab first, else its Import Files')
    sourceTypesOf(kind).length || importsOf(kind).length ? { label: 'Add Source…', action: wizard('newSourceWizard', { node: at }) } : null,
    pins ? pinsItem({ node }) : null,
    // (its Properties, #7522: its name and its language, its bench part's in the Circuit editor's side panel; a project with
    // a bench, not a processor board's before its Add Bench)
    bench ? { label: 'Properties…', action: () => deviceProperties(node) } : null,
    // (another board for it, #7604: an FPGA's, any family's; right after its Properties…; the Design pane's, as Delete)
    remove && bench && changeable(n) ? { label: 'Change…', command: `Change Device ${n.id}`, action: () => import('./device-change-ui.js').then((m) => m.changeDevice(node)) } : null,
    // (a device deleted from the bench: its sources asked about, #7570, a single device's too, #7588; the Design pane's
    // (`remove`), not a task's tree's)
    remove && bench ? { label: 'Delete', action: () => import('./device-remove-ui.js').then((m) => m.deleteDeviceRow(node)) } : null,
  ],
  // (an FPGA's: Design Properties are the device's, #6808; a Circuit project's its Project Properties, the project's row's; a
  // lone FPGA's alone, #11304: they hold the project's toolchain, which is that FPGA's only while it is the one device)
  [node || noDevice(S.project) ? null : { label: 'Design Properties…', action: wizard('projectProperties') }],
  // (its checks last, #7606; a project with no device's, its circuit's)
  [...(remove && isFpga(n) ? topChecks(node, n) : []), ...processes, noDevice(S.project) && !node ? checkItem() : null]);
}

// a device's Properties (#7522): the bench opened in the Circuit editor, its part selected: its side panel's language (an
// FPGA's VHDL-93, VHDL-2008 or Verilog; a microcontroller's base language, #7192) and, a multi-device project's device, its
// Id (its name, its folder's: core/bench-node.js renameNode, the reserved names refused; a single device's folder follows
// its board, #7410). `node`: a System's node, else the single device's
/** A device's part on the bench shown (#7569: its row double-clicked; its Properties…, #7568): the bench's Circuit editor
 *  opened, the part selected and brought into view, its Properties panel shown. */
export async function deviceProperties(node) {
  const [{ partNodeKind }, { partDef }, { deviceDir }, { openCircuit }] = await Promise.all([import('/core/bench-doc.js'),
    import('/core/circuit-parts.js'), import('/core/import-source.js'), import('./drawings.js')]);
  await openCircuit(BENCH_PATH);
  const ed = findDoc(`circ:${BENCH_PATH}`)?.circuitEditor;
  if (!ed) return;
  const parts = ed.getModel().parts ?? [], id = node?.id ?? deviceDir(S.project);
  const isDevice = (p) => !!partNodeKind(p, partDef(p.type)) && partNodeKind(p, partDef(p.type)) !== 'circuit';
  const p = parts.find((x) => String(x.label || x.id) === id) ?? parts.find(isDevice);
  // (its Properties panel shown first, folded or on a narrow screen, #7568: the canvas as wide as it will be, the part
  // brought to its middle, #7569; a bench just opened, once its editor has laid out and fitted its view, #7623)
  const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
  await ed.ready; await frame(); await frame();
  ed.showProperties?.();
  await frame();
  if (p) (ed.reveal ?? ed.select)({ id: p.id });
}

// Implement's Program FPGA (its bar's before #5939: iMPACT's, opened beside; one opened before without its Program FPGA to
// run from here opened again, #1421)
async function programFpga() {
  if (!S.project) return;
  const old = findDoc('impact');
  if (old && !old.program) await app.closeDoc(old);
  await app.openImpact();
  findDoc('impact')?.program?.();
}
// Simulate's New Test Bench… (`node` a System's: in its folder, of its module)
async function newBench(node) {
  if (!node) return (await import('./tasks-sim.js')).newBench(app);
  const at = (await import('./design-bench.js')).newSourcePlace('sim', node.id);
  return (await import('./tbwizard.js')).testBenchWizard({ module: node.module, location: at?.location });
}

// a bench with no device's items of Implement (#8129: the task there, as any project's): an FPGA's, disabled with the reason
function noDeviceTaskItems(task) {
  const off = label => ({ label, disabled: true, title: noFlowReason() });
  return task === 'impl' ? [off('I/O Pin Planning'), off('Program FPGA')] : null;
}
// a bench with no device's Try it (#8129): its circuit run on its drawing
const benchTryItem = () => ({ label: 'Try it', action: () => import('./circuit-try-bench.js').then(m => m.runCircuitBench()) });
/** A task's own items of its hierarchy's project and device rows (#5939: its bar's above the tree before): Implement's I/O
 *  Pin Planning and Program FPGA (a System's Build All and Program All), Simulate's New Test Bench… and Import Test Bench… (a System's node's in its folder; a bench
 *  with no device's too, #8129, its Implement's items disabled with the reason; Emulate's gone with its task, #8051). `pins` false: no I/O Pin Planning (a device's row has its own); `system` a System's row's. */
export function taskItems(task, { node = null, pins = true, system = false } = {}) {
  if (noDevice(S.project) && !system) { const r = noDeviceTaskItems(task); if (r) return r; }
  if (task === 'impl') return system
    ? [{ label: 'Build All', action: () => import('./bench-implement-tree.js').then(m => m.buildAll()) }, { label: 'Program All', action: () => import('./bench-implement-tree.js').then(m => m.programAll()) }]
    : [pins ? pinsItem() : null, { label: 'Program FPGA', action: programFpga }].filter(Boolean);
  if (task === 'sim') return [{ label: 'New Test Bench…', action: () => newBench(node) },
    { label: 'Import Test Bench…', action: wizard('addSourceDialog', { role: 'sim', title: 'Import Test Bench', node: node?.id ?? null }) }];   // (any project's, #8129)
  return [];
}

/** A System's row's menu in a task's tree (`task`): the task's own items. */
export function systemTaskMenu(e, task) {
  e.preventDefault?.();
  popupMenu(taskItems(task, { system: true }), e.clientX, e.clientY);
}

/** A device's menu (`e` its row's contextmenu event). */
export async function deviceMenu(e, opts) {
  e.preventDefault?.();
  popupMenu(await deviceItems(opts), e.clientX, e.clientY);
}

