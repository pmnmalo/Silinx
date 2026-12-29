// A selection of several items of a circuit (#7518, as the Schematic editor's): its parts, wires and cables moved, turned,
// deleted and copied together, the Circuit editor's and the MCP server's edit_circuit's (ids: a list), one edit each, the
// checks and messages of core/circuit-edit.js's one-item edits. The wires between the parts moved, and the selected ones,
// move whole; a wire to a part not moved follows its end (`keep`, Keep connections). A cable follows its boards. Its box:
// the items all within a rectangle of grid points. Isomorphic module.
import { partPins, partHoles, partCorners } from './circuit-parts.js';
import { normalizeCircuit } from './circuit.js';
import { clone } from './util.js';
import { edit, partIn, carried, carry, landsOn, deleteItem, flipped, unmirrorable } from './circuit-edit.js';

const lc = (s) => String(s ?? '').toLowerCase();

// the selection's items in c: { parts, wires, cables } (the objects of c), or { error } (an id not in the circuit, none)
function itemsOf(c, ids) {
  if (!Array.isArray(ids) || !ids.length) return { error: 'ids: the items, a list of parts\', wires\' or cables\' ids' };
  const parts = [], wires = [], cables = [];
  for (const id of ids) {
    const p = partIn(c, id), w = c.wires.find((x) => lc(x.id) === lc(id)), k = c.cables?.find((x) => lc(x.id) === lc(id));
    if (!p && !w && !k) return { error: `no part, wire or cable ${id} in the circuit` };
    if (p && !parts.includes(p)) parts.push(p);
    if (w && !wires.includes(w)) wires.push(w);
    if (k && !cables.includes(k)) cables.push(k);
  }
  return { parts, wires, cables };
}
// the parts moved with the selection's parts: each with what it carries (a breadboard's parts, a board's shield)
const carriedAll = (c, parts) => [...new Set(parts.flatMap((p) => carried(c, p)))];

// the items moved by f (a grid point's new place), `rot` quarter turns more; refused when a part would land on the leads
// of a part not moved (#5162)
function carryItems(c, ids, f, rot, keep, what) {
  const it = itemsOf(c, ids);
  if (it.error) return it.error;
  const ps = carriedAll(c, it.parts), hit = landsOn(c, ps, f);
  if (hit.length) return `${it.parts.map((p) => p.id).join(', ')} cannot be ${what}: ${it.parts.length > 1 ? 'they' : 'it'} would land on the leads of ${hit.join(', ')}, joining them`;
  carry(c, ps, f, rot, keep, new Set(it.wires));
  return null;
}

/** The items `ids` moved by `by` [dx, dy] grid steps together; `keep` (default): the wires to the parts not moved follow
 *  their ends. Refused when a part would land on the leads of a part not moved. */
export const moveItems = (m, ids, by, { keep = true } = {}) => edit(m, (c) => {
  if (!Array.isArray(by) || by.length !== 2 || !by.every(Number.isInteger)) return 'by: a move [dx, dy] in grid steps';
  const [dx, dy] = by;
  return carryItems(c, ids, ([x, y]) => [x + dx, y + dy], 0, keep, 'moved there');
});

/** The first part of `ids` (else the first wire's first point): the point a selection turns about. */
export function groupAnchor(m, ids) {
  const c = normalizeCircuit(m), it = itemsOf(c, ids);
  if (it.error) return it;
  const p = it.parts[0];
  return p ? [p.x, p.y] : it.wires[0] ? [...it.wires[0].points[0]] : { error: 'a selection of cables alone does not turn' };
}

/** The items `ids` turned a quarter clockwise (`by` quarter turns) together, about the first part's pin 1 (groupAnchor);
 *  `keep` (default): the wires to the parts not turned follow their ends. Refused when a part would land on the leads of a
 *  part not turned. */
export const rotateItems = (m, ids, by = 1, { keep = true } = {}) => edit(m, (c) => {
  const o = groupAnchor(c, ids);
  if (o.error) return o.error;
  const k = ((Math.trunc(Number(by) || 0) % 4) + 4) % 4, [ox, oy] = o;
  const f = ([x, y]) => { let dx = x - ox, dy = y - oy; for (let i = 0; i < k; i++) [dx, dy] = [-dy, dx]; return [ox + dx, oy + dy]; };
  return carryItems(c, ids, f, k, keep, 'turned');
});

/** The items `ids` mirrored together (#8554), about the first part's pin 1 (groupAnchor), horizontally or `vertical`;
 *  refused when one is a board, a shield or a breadboard (they turn), or when a part would land on the leads of a part not
 *  mirrored; `keep` (default): the wires to the parts not mirrored follow their ends. */
export const mirrorItems = (m, ids, { vertical = false, keep = true } = {}) => edit(m, (c) => {
  const o = groupAnchor(c, ids);
  if (o.error) return o.error;
  const no = unmirrorable(carriedAll(c, itemsOf(c, ids).parts));
  if (no) return no;
  const [ox, oy] = o, f = vertical ? ([x, y]) => [x, 2 * oy - y] : ([x, y]) => [2 * ox - x, y];
  return carryItems(c, ids, f, flipped(vertical), keep, 'mirrored');
});

/** The items `ids` deleted (a part's wires not selected stay, as on the bench). */
export function deleteItems(m, ids) {
  const it = itemsOf(normalizeCircuit(m), ids);
  if (it.error) return it;
  let r = { model: m };
  // (the parts last: a part's cables go with it, #11685)
  const parts = new Set((m.parts ?? []).map((p) => lc(p.id))), all = [...new Set(ids.map(lc))];
  for (const id of [...all.filter((x) => !parts.has(x)), ...all.filter((x) => parts.has(x))]) { r = deleteItem(r.model, id); if (r.error) return r; }
  return r;
}

/** What a copy of the items `ids` holds: { parts, wires } (each part with what it carries; the selected wires and those
 *  between the parts copied), as copyParts' (pasteParts pastes it). */
export function copyItems(m, ids) {
  const c = clone(normalizeCircuit(m)), it = itemsOf(c, ids);
  if (it.error) return it;
  const ps = carriedAll(c, it.parts);
  const on = new Set(ps.flatMap((x) => [...partPins(x), ...partHoles(x)]).map((q) => `${q.x},${q.y}`));
  const wires = c.wires.filter((w) => it.wires.includes(w) || [w.points[0], w.points[w.points.length - 1]].every(([x, y]) => on.has(`${x},${y}`)));
  if (!ps.length && !wires.length) return { error: 'nothing to copy: a cable is copied with its boards' };
  return { parts: ps, wires };
}

/** The items all within the box { l, t, r, b } (grid points, inclusive): [{ kind: 'part' | 'wire', id }] (a part's pins,
 *  holes and body; a wire's points), the parts first. */
export function itemsInBox(m, { l, t, r, b }) {
  const inside = ([x, y]) => x >= l && x <= r && y >= t && y <= b;
  const pts = (p) => [...partPins(p), ...partHoles(p)].map((q) => [q.x, q.y]).concat(partCorners(p), [[p.x, p.y]]);
  return [...m.parts.filter((p) => pts(p).every(inside)).map((p) => ({ kind: 'part', id: p.id })),
    ...m.wires.filter((w) => w.points.every(inside)).map((w) => ({ kind: 'wire', id: w.id }))];
}
