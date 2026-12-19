// The circuit editor's wire handles (#4930, #4931; core/circuit-wire-edit.js, edit_circuit's reconnect and reshape): the
// selected wire's end dragged to another hole, pin or grid point (it joins what is there), a bend dragged, a segment's
// middle dragged out into a new bend, a bend double-clicked away; shown as it will be while dragged, one edit (Undo) at
// the end. A bench's communication cable (#7818): the selected one's route dragged, its bend (core/circuit-cables.js
// setCableBend, edit_circuit's reshape), in the parts view (the component view's links have no route of their own).
import { dragWireHandle, removeWireBend } from '/core/circuit-wire-edit.js';
import { setCableBend } from '/core/circuit-cables.js';
import { partPins } from '/core/circuit-parts.js';
import { P } from './circuit-draw.js';

/** A drag of the selected wire's handle under the pointer event e: { kind: 'wire', id, handle, base, moved }; of the
 *  selected cable's route, pressed on the grid point g: { kind: 'wire', cable, from: g, bend, base, moved }; or null. */
export function wireDragStart(e, sel, M, g = null) {
  const k = sel?.kind === 'cable' && g ? e.target.closest?.('.circ-cable[data-kind=cable]') : null, c = k?.dataset.id === sel?.id ? M.cables?.find((x) => x.id === sel.id) : null;
  if (c) return { kind: 'wire', cable: c.id, from: g, bend: c.bend ?? [0, 0], base: M, at: null, moved: false };
  const el = e.target.closest?.('[data-handle]');
  if (!el || sel?.kind !== 'wire' || el.closest('[data-kind=wire]')?.dataset.id !== sel.id) return null;
  const [kind, index] = el.dataset.handle.split(':');
  return { kind: 'wire', id: sel.id, handle: { kind, index: Number(index) }, base: M, at: null, moved: false };
}

/** The circuit with the drag's handle on the grid point g (from the circuit it started on), or null (no move, or refused:
 *  the wire's two ends on one point). */
export function wireDragTo(d, g) {
  if (d.at && d.at[0] === g[0] && d.at[1] === g[1]) return null;
  d.at = g;
  const r = d.cable ? setCableBend(d.base, d.cable, [d.bend[0] + g[0] - d.from[0], d.bend[1] + g[1] - d.from[1]]) : dragWireHandle(d.base, d.id, d.handle, g);
  if (r.error) return null;
  d.moved = true;
  return r.model;
}

/** A double click on the grid point g: { model } with the selected wire's bend there removed, or null (by the point: the
 *  clicked handle drawn again since). */
export function bendRemoved(g, sel, M) {
  const w = sel?.kind === 'wire' ? M.wires.find((x) => x.id === sel.id) : null;
  const k = w ? w.points.slice(1, -1).findIndex(([x, y]) => x === g[0] && y === g[1]) : -1;
  if (k < 0) return null;
  const r = removeWireBend(M, sel.id, k);
  return r.error ? null : r;
}

/** A wire's end under the pointer at `w` (the drawing's point, its pixels): the board's own I/O pin (off the grid, #9079)
 *  nearest it within half a step, else the grid point nearest it: [x, y] in grid steps. */
export function wireEndAt(M, w) {
  const x = w.x / P, y = w.y / P;
  const q = M.parts.flatMap((p) => partPins(p).filter((o) => o.onboard)).map((o) => [o, Math.hypot(o.x - x, o.y - y)]).filter(([, d]) => d < 0.5).sort((a, b) => a[1] - b[1])[0]?.[0];
  return q ? [q.x, q.y] : [Math.round(x), Math.round(y)];
}
