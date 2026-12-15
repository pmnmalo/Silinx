// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Circuit editor's part menu (#7570): a right-click (a long press) on a part selects it and offers its Properties… (its
// Properties panel shown, #7568), a bench's device's Change… (another board, #7604: web/js/device-change-ui.js) and Delete
// (the editor's: a bench's device asked about first, web/js/device-remove-ui.js), Rotate, Rotate Left, Mirror Horizontal and
// Mirror Vertical (#8554, the toolbar's and the keys': `turn`; a board, a shield, a breadboard not mirrored), and a bench's FPGA or microcontroller board's
// Identify… (#8232: which connected board is which, web/js/board-identify-ui.js; in the browser edition, among the boards
// this browser may use), and Part Info… (#8289: its datasheet, web/js/part-info.js), in a read-only editor too.
// Not in a read-only editor, nor while trying it out. A double click on a chip that is a project module's instance (a
// virtual chip, U2 : bool) opens its module (#7621: `openModule(name)`, its drawing, else its HDL file); a catalogue IC's
// (74xx) none, nor while trying it out (its inputs'). A double click on a board's chip under Show inside opens its device's
// I/O Pin Planning (#8225: `openPins(part)`), in a read-only editor and while trying it out too: its wires are its
// constraints'; a microcontroller board's chip, its program (`openProgram(part)`).
import { popupMenu } from './ui.js';
import { partDef } from '/core/circuit-parts.js';
import { partNodeKind } from '/core/bench-doc.js';
import { api } from './api.js';

// the node of a bench's part whose boards Identify tells apart (an FPGA's, a microcontroller's), or null
/** The part `type`'s Part Info over `host` (the editor's element; #8289: web/js/part-info.js, loaded only then). */
export async function showPartInfo(host, type) {
  const { openPartInfo } = await import('./part-info.js');
  return openPartInfo({ container: host, type });
}

const identifiable = (p) => (p && ['fpga', 'mcu'].includes(partNodeKind(p, partDef(p.type))) ? String(p.label || p.id) : null);

/** The part menu on the canvas `svg`: select(id) and render() the editor's selection, deleteSelection(), showProperties();
 *  a module's chip opened by `openModule(name)` (`part(id)`: the model's part); `change` the bench's: { can(id) (its
 *  command's name, or null: no Change…), run(id) } (a device's Change…, #7604), or null; `openPins(part)` a board's chip's
 *  (#8225), or null; `openProgram(part)` a microcontroller board's chip's, or null; `turn` the editor's { rotate(by),
 *  mirror(vertical), mirrorable(id) } (#8554), or null. */
export function mountPartMenu({ svg, readOnly, trying, select, render, deleteSelection, showProperties, turn = null, part = null, openModule = null, change = null, openPins = null, openProgram = null }) {
  // (its second press, as the bend's removal: the editor draws the part again on its first, so no dblclick reaches it)
  svg.addEventListener('mousedown', (e) => {
    if (e.detail !== 2 || e.button !== 0) return;
    const el = document.elementFromPoint(e.clientX, e.clientY) ?? e.target, g = el.closest?.('[data-kind=part]');
    // (a board's chip, #8225: its I/O Pin Planning; a microcontroller's, its program)
    if (g && openProgram && el.closest?.('.circ-board-chip[data-mcu]')) { e.preventDefault(); openProgram(part?.(g.dataset.id)); return; }
    if (g && openPins && el.closest?.('.circ-board-chip')) { e.preventDefault(); openPins(part?.(g.dataset.id)); return; }
    const p = g && openModule && !trying() ? part?.(g.dataset.id) : null, d = p ? partDef(p.type) : null;
    if (typeof d?.fromModule !== 'string' || !d.module) return;   // (a project module's chip: its file named)
    e.preventDefault();
    openModule(d.module);
  });
  svg.addEventListener('contextmenu', (e) => {
    // (the element under the pointer: the canvas holds the pointer since its press, its event's target the canvas)
    const g = (document.elementFromPoint(e.clientX, e.clientY) ?? e.target).closest?.('[data-kind=part]');
    if (!g) return;
    e.preventDefault();
    // (while trying it, no menu: the browser's neither, a finger's long press on a board's button holding it, #8506)
    if (trying()) return;
    select(g.dataset.id);
    render();
    const info = { label: 'Part Info…', action: () => showPartInfo(svg.closest('.circuit-editor') ?? svg.parentElement, part?.(g.dataset.id)?.type) };
    if (readOnly) { popupMenu([info], e.clientX, e.clientY); return; }
    // (a device's Change…: its command's name, `can`'s, its Undo's and its version's, #7604)
    const id = g.dataset.id, command = change?.can(id);
    // (a bench's board: Identify…, #8232)
    const node = change ? identifiable(part?.(id)) : null;
    popupMenu([info, { label: 'Properties…', action: () => showProperties() }, command ? { label: 'Change…', command, action: () => change.run(id) } : null,
      node ? { label: 'Identify…', action: async () => (await import('./board-identify-ui.js')).identifyBoard(node) } : null,
      ...(turn ? [{ label: 'Rotate', shortcut: 'R', action: () => turn.rotate(1) }, { label: 'Rotate Left', shortcut: 'Shift+R', action: () => turn.rotate(-1) },
        ...(turn.mirrorable(id) ? [{ label: 'Mirror Horizontal', shortcut: 'Ctrl+M', action: () => turn.mirror(false) }, { label: 'Mirror Vertical', action: () => turn.mirror(true) }] : [])] : []),
      { label: 'Delete', action: () => deleteSelection() }].filter(Boolean), e.clientX, e.clientY);
  });
}
