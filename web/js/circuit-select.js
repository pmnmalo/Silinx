// The circuit editor's selection of several items (#7518, as the Schematic editor's): web/js/drawing-select.js's (shared
// with the other drawing editors, #7707) on the circuit's grid, a box dragged on the empty canvas selecting every part and
// wire all within it (core/circuit-group.js itemsInBox), the selection dragged together (moveItems) by whole grid steps.
// Its edits: core/circuit-group.js's, the MCP server's edit_circuit's with `ids`.
import { itemsInBox, moveItems } from '/core/circuit-group.js';
import { P } from './circuit-draw.js';
import { mountDrawingSelect } from './drawing-select.js';

/** drawing-select.js's selection of mountCircuitEditor (sel(), setSel(s): its first item; world: the drawing's <g>; M():
 *  its circuit); groupTo(d, g, keep) its moves' `keep` (Keep connections). */
export function mountCircuitSelect({ sel, setSel, world, M }) {
  return mountDrawingSelect({ sel, setSel, world, scale: P, cls: 'circ-band', inBox: (box) => itemsInBox(M(), box), moveBy: (base, ids, by, keep) => moveItems(base, ids, by, { keep }) });
}
