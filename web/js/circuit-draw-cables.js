// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The circuit editor's drawing of a bench's communication cables (#6328, core/circuit-cables.js): each cable a bundle of
// its wires, each from one board's pin to the other's, bowed together as a ribbon, its label at its middle (`c1 · UART ·
// 9600 8N1`); selected, outlined. A group with data-kind cable and data-id its id (a click selects it, Del deletes it).
// Its look: web/css/circuit-editor.css.
import { sv } from './dom.js';

const P = 20;

/** The cables `list` (circuit-cables-ui.js's: { cable, label, wires: [{ signal, from, to }] }) drawn, appended to g;
 *  `sel` the selection. */
export function drawCables(g, list, sel, many = null) {
  for (const c of list ?? []) {
    if (!c.wires.length) continue;
    const e = sv('g', { class: `circ-cable${(sel?.kind === 'cable' && sel.id === c.cable) || many?.has(c.cable) ? ' circ-sel' : ''}`, 'data-kind': 'cable', 'data-id': c.cable });
    // (the bundle's bow: its wires' middles, pulled a little off the straight line, the same way for all)
    const pts = c.wires.map((w) => [[w.from.x * P, w.from.y * P], [w.to.x * P, w.to.y * P]]);
    const mid = pts.reduce(([x, y], [[ax, ay], [bx, by]]) => [x + (ax + bx) / 2 / pts.length, y + (ay + by) / 2 / pts.length], [0, 0]);
    const [[ax, ay], [bx, by]] = pts[0], len = Math.hypot(bx - ax, by - ay) || 1, bow = Math.min(4 * P, len / 4);
    const off = [-(by - ay) / len * bow, (bx - ax) / len * bow];
    pts.forEach(([[x0, y0], [x1, y1]], k) => {
      const cx = (x0 + x1) / 2 + off[0], cy = (y0 + y1) / 2 + off[1], d = `M${x0},${y0}Q${cx},${cy} ${x1},${y1}`;
      e.append(sv('path', { d, class: 'circ-cable-hit' }), sv('path', { d, class: `circ-cable-wire circ-cable-${k % 4}` }));
    });
    const [lx, ly] = [mid[0] + off[0] / 2, mid[1] + off[1] / 2];
    e.append(sv('text', { x: lx, y: ly - 6, 'text-anchor': 'middle', class: 'circ-cable-label', 'data-no-i18n': 'true' }, `${c.cable} · ${c.label}`));
    g.append(e);
  }
}
