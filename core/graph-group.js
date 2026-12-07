// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A drawing of nodes and the edges between them, its group's edits (#7707, the drawing editors' box selection, as the
// circuit's core/circuit-group.js): a Petri net (its places and transitions, its arcs), a state diagram (its states, its
// transitions). The items within a box (a node all within it; an edge with both its ends), several moved together (their
// edges following, drawn from their nodes), several deleted (a node with its edges). `kind` names the drawing: its node
// lists, its edge list, each node's size. Pure: a copy returned. Isomorphic module.
import { PLACE_R, TRANS_W, TRANS_H } from './petri.js';
import { STATE_R } from './fsm.js';

// each drawing's node lists ([list, its items' kind]), its edges' list and kind, and a node's half size
const GRAPHS = Object.freeze({
  petri: { nodes: [['places', 'place'], ['transitions', 'transition']], edges: ['arcs', 'arc'], half: (n, kind) => (kind === 'place' ? [PLACE_R, PLACE_R] : [TRANS_W / 2, TRANS_H / 2]) },
  fsm: { nodes: [['states', 'state']], edges: ['transitions', 'trans'], half: (n) => [n.r ?? STATE_R, n.r ?? STATE_R] },
});

const nodesOf = (g, m) => g.nodes.flatMap(([list, kind]) => (m[list] ?? []).map((n) => ({ n, kind })));

/** The items of the drawing `m` (of the kind `kind`) all within the box `{ l, t, r, b }`: [{ kind, id }], its nodes then
 *  its edges (an edge whose both ends are in it). */
export function graphItemsInBox(kind, m, { l, t, r, b }) {
  const g = GRAPHS[kind], inside = new Set();
  const out = [];
  for (const { n, kind: k } of nodesOf(g, m)) {
    const [hx, hy] = g.half(n, k);
    if (n.x - hx >= l && n.x + hx <= r && n.y - hy >= t && n.y + hy <= b) { inside.add(n.id); out.push({ kind: k, id: n.id }); }
  }
  for (const e of m[g.edges[0]] ?? []) if (inside.has(e.from) && inside.has(e.to)) out.push({ kind: g.edges[1], id: e.id });
  return out;
}

/** The drawing `m` with its nodes `ids` moved by `by` ([dx, dy]); its edges drawn from their nodes. { model }. */
export function moveGraphItems(kind, m, ids, [dx, dy]) {
  const g = GRAPHS[kind], set = new Set(ids), out = structuredClone(m);
  for (const [list] of g.nodes) for (const n of out[list] ?? []) if (set.has(n.id)) { n.x += dx; n.y += dy; }
  return { model: out };
}

/** The drawing `m` without its items `ids` (a node with every edge that reaches it). { model, removed: [ids] }. */
export function deleteGraphItems(kind, m, ids) {
  const g = GRAPHS[kind], set = new Set(ids), out = structuredClone(m), removed = [];
  for (const [list] of g.nodes) out[list] = (out[list] ?? []).filter((n) => (set.has(n.id) ? (removed.push(n.id), false) : true));
  const gone = new Set(removed);
  out[g.edges[0]] = (out[g.edges[0]] ?? []).filter((e) => (set.has(e.id) || gone.has(e.from) || gone.has(e.to) ? (removed.push(e.id), false) : true));
  return { model: out, removed };
}
