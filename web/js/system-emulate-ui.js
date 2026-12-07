// The Emulate task of a multi-device project (#5581, docs/SYSTEMS.md, Emulation): its panel's tree (web/js/processes.js draws
// it, as an FPGA project's I/O Pin Planning and Emulate): the System's row, its Emulation Properties (the nodes
// that run: silinx.json's system.emulate.nodes, core/system-alone.js) and Emulate Bench (the ticked nodes); then a row
// per node, its emulation's options and runs only (#5597: no source file, no compiling, the Design's and Implement's):
// each node's Emulate Node (that node alone, in the same System Emulator; a processor board with its assembly, #6322); a
// terminal runs with what it is linked to.
import { S } from './app.js';
import { h, dialog } from './ui.js';
import { logError, log } from './console.js';
import { nodeNamed, shownSystem, systemTaskTree } from './design-system.js';
import { saveProjectJson } from './design.js';
import { nodeConstraintsProcs } from './system-constraints-ui.js';
import { deviceMenu, pinsTags } from './device-menu.js';
import { runnableNodes, emulateNodesOf, withEmulateNodes, runRefusal } from '/core/system-alone.js';
import { MODEL_NAMES, nodeModels, emulateModelsOf, withEmulateModels } from '/core/system-models.js';
import { withShield } from '/core/processor-shield.js';

// (its drawings' missing code made first, #7708)
const emulate = async (file, nodes, models) => { await (await import('./drawing-check.js')).drawingsBeforeFlow(); return (await import('./system-emu-open.js')).openSystemEmulator(file, null, { nodes, models }); };

/** Emulate Bench: the nodes the Emulation Properties tick (every node when none is ticked off). */
export function emulateSystem() {
  const s = shownSystem();
  if (!s?.system) { logError(`Emulate Bench: ${s ? `${s.file} is not read` : 'the project has no System'}`); return; }
  return emulate(s.file, emulateNodesOf(S.project, s.system));
}

/** An FPGA node's Emulate on each of its models (#5612): its RTL, those its board's toolchain makes; the node alone. */
export const nodeModelProcs = (file, n) => ['rtl', ...nodeModels(n)].map(m => ({ id: `emu-node-${n.id}-${m}`, label: m === 'rtl' ? 'Emulate Behavioral Model (RTL)' : `Emulate ${MODEL_NAMES[m]} Model`, ico: 'emulate',
  run: () => emulate(file, [n.id], { [n.id]: m }) }));

// a node's processes in Emulate: its emulation's options and its run only (#5597: its sources, its firmware, and their
// compiling are the Design's and Implement's)
function nodeProcesses(file, n) {
  // (an FPGA node's I/O Pin Planning (#5642: opened in Emulate), its emulation's options: its board's pins, its constraints file, #5581)
  // (an FPGA node's models under its Emulate Node, as an FPGA project's under Emulate, #5612: the node run on
  // that one; Emulate Node, on the Emulation Properties')
  const models = n.kind === 'fpga' ? nodeModelProcs(file, n) : [];
  const kids = [...(n.kind === 'fpga' ? [nodeConstraintsProcs(n, 'emu')] : []), { id: `emu-node-${n.id}`, label: 'Emulate Node', ico: 'emulate', run: () => emulate(file, withShield(shownSystem()?.system ?? { nodes: [] }, n.id)), ...(models.length ? { children: models } : {}) }];
  // (its device's menu and its [I/O Pins], as an FPGA project's device's row, #5878)
  return { id: `emu-n-${n.id}`, ...nodeNamed(n), ico: n.kind === 'fpga' ? 'chip' : n.kind === 'circuit' ? 'circuit' : 'board', children: kids,
    menu: e => deviceMenu(e, { node: n, task: 'emu' }), tags: pinsTags({ node: n, task: 'emu' }) };
}

/** The Emulate panel's tree of the open multi-device project, or null (no System read): the Design pane's rows (#6537,
 *  web/js/system-task-tree.js); a single device project's none of the System's (its board's Emulate Node runs it with its bench). */
export function systemEmulateProcesses() {
  const s = shownSystem();
  if (!s?.system) return null;
  const run = runnableNodes(s.system);
  // (its menu: Emulate Bench, the bar's above the tree before #5939)
  return systemTaskTree('emu', { menu: e => import('./device-menu.js').then(m => m.systemTaskMenu(e, 'emu')), runs: [
    { id: 'emu-props', label: 'Emulation Properties…', ico: 'process', run: () => emulationProperties() },
    { id: 'emu-system-run', label: 'Emulate Bench', ico: 'emulate', run: () => emulateSystem() },
  ], node: n => (run.includes(n.id) ? nodeProcesses(s.file, n) : n.kind === 'terminal' ? 'runs with the nodes it is linked to' : 'has nothing to emulate') });
}

/** Emulation Properties…: the nodes Emulate Bench runs, a check box each; saved in the project (silinx.json). */
export async function emulationProperties() {
  const s = shownSystem();
  if (!s?.system) return;
  const sys = s.system, on = emulateNodesOf(S.project, sys);
  const boxes = runnableNodes(sys).map(id => h('input', { type: 'checkbox', value: id, checked: on == null || on.includes(id) }));
  // (each FPGA node's model, #5612: its RTL or one its board's toolchain makes)
  const chosen = emulateModelsOf(S.project, sys);
  const selects = sys.nodes.filter(n => n.kind === 'fpga').map(n => h('select', { class: 'sys-emu-model', 'data-node': n.id },
    ...['rtl', ...nodeModels(n)].map(m => h('option', { value: m, selected: (chosen[n.id] ?? 'rtl') === m }, MODEL_NAMES[m]))));
  const why = h('div', { class: 'dlg-err', hidden: true });   // (beside its fields, docs/UI-GUIDELINES.md)
  const body = h('div', { class: 'sys-emu-props' }, h('label', {}, 'The nodes Emulate Bench runs:'),
    ...boxes.map(b => h('label', { class: 'check' }, b, h('span', { 'data-no-i18n': '' }, b.value))),
    ...(selects.length ? [h('label', {}, 'Each FPGA node\'s model:'), ...selects.map(x => h('label', { class: 'sys-emu-model-row' }, h('span', { 'data-no-i18n': '' }, x.dataset.node), x))] : []), why);
  const ok = await dialog({ title: 'Emulation Properties', body, buttons: [
    // (core's refusal, the MCP's too, #6257)
    { label: 'OK', primary: true, value: true, validate: () => { why.textContent = runRefusal(sys, boxes.filter(b => b.checked).map(b => b.value)) ?? ''; why.hidden = !why.textContent; return why.hidden; } },
    { label: 'Cancel', value: null }] });
  if (!ok) return;
  let pj = withEmulateNodes(S.project, sys, boxes.filter(b => b.checked).map(b => b.value));
  if (!pj.error) pj = withEmulateModels(pj, sys, Object.fromEntries(selects.map(x => [x.dataset.node, x.value])));
  if (pj.error) { logError(`Emulation Properties: ${pj.error}`); return; }
  S.project = pj;
  await saveProjectJson();
  const ids = emulateNodesOf(S.project, sys), mods = emulateModelsOf(S.project, sys);
  log(`Emulation Properties: Emulate Bench runs ${ids ? ids.join(', ') : 'every node'}${Object.keys(mods).length ? `; ${Object.entries(mods).map(([id, m]) => `${id} on its ${MODEL_NAMES[m]} model`).join(', ')}` : ''}`);
}
