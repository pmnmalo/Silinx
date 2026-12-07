// A drawing of nodes and edges, its group's edits (#7707, core/graph-group.js): a Petri net's and a state diagram's items
// within a box (a node all within it, an edge with both its ends), moved together, deleted with their edges; the drawing
// given unchanged.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { graphItemsInBox, moveGraphItems, deleteGraphItems } from '../core/graph-group.js';
import { PLACE_R, TRANS_H } from '../core/petri.js';
import { STATE_R } from '../core/fsm.js';

const net = () => ({ places: [{ id: 'p1', x: 100, y: 100 }, { id: 'p2', x: 300, y: 100 }], transitions: [{ id: 't1', x: 200, y: 100 }],
  arcs: [{ id: 'a1', from: 'p1', to: 't1' }, { id: 'a2', from: 't1', to: 'p2' }] });

test('#7707 a Petri net\'s items within a box: its nodes all within it, an arc with both its ends', () => {
  assert.deepEqual(graphItemsInBox('petri', net(), { l: 100 - PLACE_R, t: 100 - Math.max(PLACE_R, TRANS_H / 2), r: 210, b: 200 }), [{ kind: 'place', id: 'p1' }, { kind: 'transition', id: 't1' }, { kind: 'arc', id: 'a1' }]);
  // (a place half in it: not)
  assert.deepEqual(graphItemsInBox('petri', net(), { l: 100, t: 0, r: 400, b: 200 }), [{ kind: 'place', id: 'p2' }, { kind: 'transition', id: 't1' }, { kind: 'arc', id: 'a2' }]);
  assert.deepEqual(graphItemsInBox('petri', net(), { l: 0, t: 0, r: 10, b: 10 }), []);
});

test('#7707 a Petri net\'s group moved (its arcs drawn from its nodes) and deleted with its arcs; the net given unchanged', () => {
  const n0 = net();
  const m = moveGraphItems('petri', n0, ['p1', 't1', 'a1'], [20, -10]).model;
  assert.deepEqual([m.places[0], m.transitions[0], m.places[1]].map((x) => [x.x, x.y]), [[120, 90], [220, 90], [300, 100]]);
  assert.deepEqual(n0, net());
  const d = deleteGraphItems('petri', n0, ['t1']);
  assert.deepEqual([d.model.transitions, d.model.arcs, d.removed], [[], [], ['t1', 'a1', 'a2']]);
  const e = deleteGraphItems('petri', n0, ['a2', 'p1']);
  assert.deepEqual([e.model.places.map((x) => x.id), e.model.arcs, e.removed], [['p2'], [], ['p1', 'a1', 'a2']]);
});

test('#7707 a state diagram\'s states and transitions: within a box, moved, deleted', () => {
  const f = { states: [{ id: 's1', x: 100, y: 100 }, { id: 's2', x: 300, y: 100 }, { id: 's3', x: 500, y: 100, r: 50 }],
    transitions: [{ id: 'x1', from: 's1', to: 's2' }, { id: 'x2', from: 's2', to: 's1' }, { id: 'x3', from: 's2', to: 's3' }] };
  assert.deepEqual(graphItemsInBox('fsm', f, { l: 100 - STATE_R, t: 0, r: 300 + STATE_R, b: 200 }).map((i) => `${i.kind}:${i.id}`), ['state:s1', 'state:s2', 'trans:x1', 'trans:x2']);
  // (a state's own radius)
  assert.deepEqual(graphItemsInBox('fsm', f, { l: 460, t: 60, r: 540, b: 140 }), []);
  assert.deepEqual(moveGraphItems('fsm', f, ['s3'], [0, 40]).model.states[2], { id: 's3', x: 500, y: 140, r: 50 });
  assert.deepEqual(deleteGraphItems('fsm', f, ['s2']).model.transitions, []);
  assert.deepEqual(deleteGraphItems('fsm', f, ['x1']).removed, ['x1']);
});
