// A circuit's chips in the Design pane (#8223, core/circuit-rows.js): on the bench's row and under a circuit module's row,
// each IC an instance, `U1 : SN74LS04` (a leaf, no badge: its chip is the library's, no module of the project), and each
// virtual chip `U5 : sch`, its module's row (its badges, its instances under it), in the natural order of the instances.
// An IC's row double-clicked, or its menu's Open, opens its circuit in the Circuit editor, the part selected and in view,
// its Properties panel shown, as a device's row does (web/js/device-menu.js deviceProperties, #7569).
import { popupMenu } from './ui.js';
import { findDoc } from './app.js';
import { designState } from './state-design.js';

/** The model of the circuit drawing `file` as the project holds it (its text read), or null. */
export function circuitModel(file) {
  try { return JSON.parse(designState.viewTexts?.[file] ?? ''); } catch { return null; }
}

/**
 * The rows of the chips `chips` (core/circuit-rows.js circuitChips's) of the circuit `file` under `ul`: an IC's its own, a
 * virtual chip's its module's (`add`, the tree's addModule, at `depth`, its path `pathOf(instance)`, `above` the modules
 * above it, `inLib` and `tags` as addModule takes them). `treeItem` the tree's, `select` its selection's.
 */
export function chipRows(ul, file, chips, { treeItem, select, add, depth, pathOf, above = [], inLib = false, tags = [] }) {
  for (const c of chips) {
    if (c.kind === 'chip') { add(ul, c.module, c.instance, depth, pathOf(c.instance), null, above, inLib, tags); continue; }
    const open = () => showPart(file, c.id);
    // (its title its tip: what the chip is, Hex inverter)
    const it = treeItem({ label: `${c.instance} : ${c.chip}`, title: c.title || null, ico: 'chip', key: `ic:${pathOf(c.instance)}`,
      onSelect: () => select({ type: 'circ', file }), onOpen: open, onContext: e => popupMenu([{ label: 'Open', action: open }], e.clientX, e.clientY) });
    it.setLeaf();
    ul.append(it.li);
  }
}

// the part `id` of the circuit `file` shown: its Circuit editor opened, the part selected and brought into view, its
// Properties panel shown (a device's row's deviceProperties alike, #7569)
async function showPart(file, id) {
  const { openCircuit } = await import('./drawings.js');
  await openCircuit(file);
  const ed = findDoc(`circ:${file}`)?.circuitEditor;
  if (!ed) return;
  const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
  await ed.ready; await frame(); await frame();
  ed.showProperties?.();
  await frame();
  if ((ed.getModel().parts ?? []).some((p) => p.id === id)) (ed.reveal ?? ed.select)({ id });
}
