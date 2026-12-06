// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Circuit editor's part menu (#7570): a right-click (a long press) on a part selects it and offers its Properties… (its
// Properties panel shown, #7568) and Delete (the editor's: a bench's device asked about first, web/js/device-remove-ui.js).
// Not in a read-only editor, nor while trying it out. A double click on a chip that is a project module's instance (a
// virtual chip, U2 : bool) opens its module (#7621: `openModule(name)`, its drawing, else its HDL file); a catalogue IC's
// (74xx) none, nor while trying it out (its inputs').
import { popupMenu } from './ui.js';
import { partDef } from '/core/circuit-parts.js';

/** The part menu on the canvas `svg`: select(id) and render() the editor's selection, deleteSelection(), showProperties();
 *  a module's chip opened by `openModule(name)` (`part(id)`: the model's part). */
export function mountPartMenu({ svg, readOnly, trying, select, render, deleteSelection, showProperties, part = null, openModule = null }) {
  // (its second press, as the bend's removal: the editor draws the part again on its first, so no dblclick reaches it)
  svg.addEventListener('mousedown', (e) => {
    if (e.detail !== 2 || e.button !== 0) return;
    const g = (document.elementFromPoint(e.clientX, e.clientY) ?? e.target).closest?.('[data-kind=part]');
    const p = g && openModule && !trying() ? part?.(g.dataset.id) : null, d = p ? partDef(p.type) : null;
    if (typeof d?.fromModule !== 'string' || !d.module) return;   // (a project module's chip: its file named)
    e.preventDefault();
    openModule(d.module);
  });
  svg.addEventListener('contextmenu', (e) => {
    // (the element under the pointer: the canvas holds the pointer since its press, its event's target the canvas)
    const g = (document.elementFromPoint(e.clientX, e.clientY) ?? e.target).closest?.('[data-kind=part]');
    if (!g || readOnly || trying()) return;
    e.preventDefault();
    select(g.dataset.id);
    render();
    popupMenu([{ label: 'Properties…', action: () => showProperties() }, { label: 'Delete', action: () => deleteSelection() }], e.clientX, e.clientY);
  });
}
