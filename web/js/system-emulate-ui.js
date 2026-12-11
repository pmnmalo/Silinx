// The bench's Try it Properties (#5581, #8051: the Emulation Properties before; docs/SYSTEMS.md, Emulation): the nodes the
// bench's Try it runs (silinx.json's system.emulate.nodes, core/system-alone.js, the key kept, #8051's D5) and each FPGA's
// model (#5612); an old System document's Try it. The Emulate task's tree of a multi-device project, Emulate Bench and
// Emulate Node are gone (#8051 phase 5: the bench's and the devices' Try it, in the Design pane and their Processes).
import { S } from './app.js';
import { h, dialog } from './ui.js';
import { logError, log } from './console.js';
import { shownSystem } from './design-system.js';
import { saveProjectJson } from './design.js';
import { runnableNodes, emulateNodesOf, withEmulateNodes, runRefusal } from '/core/system-alone.js';
import { MODEL_NAMES, nodeModels, emulateModelsOf, withEmulateModels } from '/core/system-models.js';

/** An old System document's Try it (not a bench, #6678): the System Emulator on the nodes its Try it Properties tick (every
 *  node when none is ticked off), its drawings' missing code made first (#7708). */
export async function trySystemDocument(s) {
  await (await import('./drawing-check.js')).drawingsBeforeFlow();
  return (await import('./system-emu-open.js')).openSystemEmulator(s.file, null, { nodes: emulateNodesOf(S.project, s.system) });
}

/** Try it Properties…: the nodes the bench's Try it runs, a check box each, and each FPGA's model; saved in the project
 *  (silinx.json). */
export async function tryProperties() {
  const s = shownSystem();
  if (!s?.system) return;
  const sys = s.system, on = emulateNodesOf(S.project, sys);
  const boxes = runnableNodes(sys).map(id => h('input', { type: 'checkbox', value: id, checked: on == null || on.includes(id) }));
  // (each FPGA node's model, #5612: its RTL or one its board's toolchain makes)
  const chosen = emulateModelsOf(S.project, sys);
  const selects = sys.nodes.filter(n => n.kind === 'fpga').map(n => h('select', { class: 'sys-emu-model', 'data-node': n.id },
    ...['rtl', ...nodeModels(n)].map(m => h('option', { value: m, selected: (chosen[n.id] ?? 'rtl') === m }, MODEL_NAMES[m]))));
  const why = h('div', { class: 'dlg-err', hidden: true });   // (beside its fields, docs/UI-GUIDELINES.md)
  const body = h('div', { class: 'sys-emu-props' }, h('label', {}, 'The devices Try it runs:'),
    ...boxes.map(b => h('label', { class: 'check' }, b, h('span', { 'data-no-i18n': '' }, b.value))),
    ...(selects.length ? [h('label', {}, 'Each FPGA node\'s model:'), ...selects.map(x => h('label', { class: 'sys-emu-model-row' }, h('span', { 'data-no-i18n': '' }, x.dataset.node), x))] : []), why);
  const ok = await dialog({ title: 'Try it Properties', body, buttons: [
    // (core's refusal, the MCP's too, #6257)
    { label: 'OK', primary: true, value: true, validate: () => { why.textContent = runRefusal(sys, boxes.filter(b => b.checked).map(b => b.value)) ?? ''; why.hidden = !why.textContent; return why.hidden; } },
    { label: 'Cancel', value: null }] });
  if (!ok) return;
  let pj = withEmulateNodes(S.project, sys, boxes.filter(b => b.checked).map(b => b.value));
  if (!pj.error) pj = withEmulateModels(pj, sys, Object.fromEntries(selects.map(x => [x.dataset.node, x.value])));
  if (pj.error) { logError(`Try it Properties: ${pj.error}`); return; }
  S.project = pj;
  await saveProjectJson();
  const ids = emulateNodesOf(S.project, sys), mods = emulateModelsOf(S.project, sys);
  log(`Try it Properties: Try it runs ${ids ? ids.join(', ') : 'every device'}${Object.keys(mods).length ? `; ${Object.entries(mods).map(([id, m]) => `${id} on its ${MODEL_NAMES[m]} model`).join(', ')}` : ''}`);
}
