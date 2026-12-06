// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Circuit editor's part menu (#7570): a right-click (a long press) on a part selects it and offers its Properties… (its
// Properties panel shown, #7568) and Delete (the editor's: a bench's device asked about first, web/js/device-remove-ui.js).
// Not in a read-only editor, nor while trying it out.
import { popupMenu } from './ui.js';

/** The part menu on the canvas `svg`: select(id) and render() the editor's selection, deleteSelection(), showProperties(). */
export function mountPartMenu({ svg, readOnly, trying, select, render, deleteSelection, showProperties }) {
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
