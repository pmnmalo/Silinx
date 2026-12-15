// A circuit's part mirrored (#8554), horizontally and vertically, about its pin 1, alone or a selection of several: its pins
// (core/circuit-parts.js partPins) against an independent reckoning of the flip and the turns, the wires' ends following,
// the saved format (`mirror: true`; an old file without it the same), Copy and Paste, and the refusals (a breadboard and a
// board turn but are not mirrored; a part landing on another's leads): core/circuit-edit.js, core/circuit-group.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { partPins, partDefOf, mirrorable } from '../core/circuit-parts.js';
import { normalizeCircuit } from '../core/circuit.js';
import { mirrorPart, rotatePart, copyParts, pasteParts } from '../core/circuit-edit.js';
import { mirrorItems, rotateItems } from '../core/circuit-group.js';
import { halfAdder } from './circuit-helpers.mjs';

const at = (m, id) => partPins(m.parts.find((p) => p.id === id)).map((q) => [q.n, q.x, q.y]);
// a chip alone at (10, 10), a wire on its pin 2 and one on its pin 14
const chip = (extra = {}) => normalizeCircuit({ parts: [{ id: 'U1', type: '7400', x: 10, y: 10, ...extra }],
  wires: [{ id: 'w2', points: [[11, 10], [11, 4]] }, { id: 'w14', points: [[10, 7], [6, 7]] }] });
// the reference: a pin's offset from pin 1 flipped along x when mirrored, then turned clockwise (y down) `rot` quarters
const ref = (m0, rot, mirror) => at(m0, 'U1').map(([n, x, y]) => {
  let dx = x - 10, dy = y - 10;
  if (mirror) dx = -dx;
  for (let k = 0; k < rot; k++) [dx, dy] = [-dy, dx];
  return [n, 10 + dx, 10 + dy];
});

test('a chip mirrored horizontally: its pins flipped about pin 1, its wires\' ends with them; again: as it was', () => {
  const m = chip(), r = mirrorPart(m, 'U1');
  assert.equal(r.error, undefined);
  assert.deepEqual(r.model.parts[0], { id: 'U1', type: '7400', x: 10, y: 10, mirror: true });
  assert.deepEqual(at(r.model, 'U1'), ref(m, 0, true));
  assert.deepEqual(r.model.wires.map((w) => w.points), [[[9, 10], [11, 4]], [[10, 7], [6, 7]]]);
  assert.deepEqual(mirrorPart(r.model, 'U1').model.parts, m.parts);
  // not kept (Keep connections off): the wires stay
  assert.deepEqual(mirrorPart(m, 'U1', { keep: false }).model.wires, m.wires);
});

test('mirrored vertically: top and bottom swapped (turned a half, mirrored); both mirrors a half turn; turns and mirrors compose', () => {
  const m = chip(), v = mirrorPart(m, 'U1', { vertical: true }).model;
  assert.deepEqual(v.parts[0], { id: 'U1', type: '7400', x: 10, y: 10, rot: 2, mirror: true });
  assert.deepEqual(at(v, 'U1'), at(m, 'U1').map(([n, x, y]) => [n, x, 20 - y]));
  assert.deepEqual(v.wires[1].points[0], [10, 13]);
  assert.deepEqual(at(mirrorPart(v, 'U1').model, 'U1'), at(rotatePart(m, 'U1', 2).model, 'U1'));
  // every orientation (four turns, mirrored or not) against the reference, each reached by the editor's edits
  let t = m;
  for (const mirror of [false, true]) {
    for (let rot = 0; rot < 4; rot++) {
      assert.deepEqual(at(t, 'U1'), ref(m, rot, mirror), `rot ${rot}, mirror ${mirror}`);
      t = rotatePart(t, 'U1', 1).model;
    }
    t = mirrorPart(t, 'U1').model;
  }
  // (mirrored as seen whatever its turn: a part turned a quarter, mirrored horizontally, has its pins' x flipped)
  const q = rotatePart(m, 'U1', 1).model;
  assert.deepEqual(at(mirrorPart(q, 'U1').model, 'U1'), at(q, 'U1').map(([n, x, y]) => [n, 20 - x, y]));
});

test('the saved format: mirror true kept, anything else dropped; an old file without it the same; a breadboard\'s dropped', () => {
  assert.equal(chip({ mirror: true }).parts[0].mirror, true);
  for (const v of [false, 'yes', 1, null]) assert.equal('mirror' in chip({ mirror: v }).parts[0], false, String(v));
  const old = halfAdder();
  assert.deepEqual(normalizeCircuit(JSON.parse(JSON.stringify(old))), old);
  assert.ok(old.parts.every((p) => !('mirror' in p)));
  const bb = normalizeCircuit({ parts: [{ id: 'BB1', type: 'breadboard-half', x: 0, y: 0, mirror: true }], wires: [] });
  assert.equal('mirror' in bb.parts[0], false);
  // through JSON as a file is: the same
  const r = mirrorPart(chip(), 'U1').model;
  assert.deepEqual(normalizeCircuit(JSON.parse(JSON.stringify(r))), r);
});

test('copied and pasted: the copy mirrored as its part', () => {
  const m = mirrorPart(chip({ rot: 1 }), 'U1').model, p = pasteParts(m, copyParts(m, 'U1'), [20, 0]);
  const u2 = p.model.parts.find((x) => x.id === p.ids[0]);
  assert.deepEqual([u2.rot, u2.mirror], [3, true]);
  assert.deepEqual(at(p.model, u2.id).map(([n, x, y]) => [n, x - 20, y]), at(m, 'U1'));
});

test('a selection mirrored together about its first part\'s pin 1; one part alone as mirrorPart; turned back by -1', () => {
  const m = halfAdder();
  for (const id of ['U1', 'S1', 'D1']) for (const vertical of [false, true]) assert.deepEqual(mirrorItems(m, [id], { vertical }), mirrorPart(m, id, { vertical }), `${id} ${vertical}`);
  const r = mirrorItems(m, ['S1', 'S2']);
  assert.equal(r.error, undefined);
  const s1 = m.parts.find((p) => p.id === 'S1');
  for (const id of ['S1', 'S2']) assert.deepEqual(at(r.model, id), at(m, id).map(([n, x, y]) => [n, 2 * s1.x - x, y]));
  assert.deepEqual(rotateItems(rotateItems(m, ['S1', 'S2'], 1).model, ['S1', 'S2'], -1).model, m);
});

test('refused: a breadboard, a board and a selection holding one (they turn); a part that would land on another\'s leads; an unknown part', () => {
  const m = halfAdder(), no = (ids) => `${ids} cannot be mirrored: a board, a shield or a breadboard turns but is never flipped over, as on a real bench`;
  assert.deepEqual(mirrorPart(m, 'BB1'), { error: no('BB1') });
  assert.deepEqual(mirrorItems(m, ['S1', 'BB1'], { vertical: true }), { error: no('BB1') });
  const board = { parts: [{ id: 'A1', type: 'arduino-uno', x: 0, y: 0 }], wires: [] };
  assert.equal(partDefOf(board.parts[0]).kind, 'board');
  assert.deepEqual(mirrorPart(board, 'A1'), { error: no('A1') });
  assert.equal(rotatePart(board, 'A1').error, undefined);
  for (const type of ['breadboard-half', 'arduino-uno', 'terminal']) assert.equal(mirrorable(partDefOf({ type })), false, type);
  for (const type of ['7400', 'led', 'logic-switch', 'resistor', 'lcd-1602']) assert.equal(mirrorable(partDefOf({ type })), true, type);
  // U1 just right of U2's pin 7: its pin 2 flipped onto it
  const two = normalizeCircuit({ parts: [{ id: 'U1', type: '7400', x: 10, y: 10 }, { id: 'U2', type: '7400', x: 3, y: 10 }], wires: [] });
  assert.deepEqual(mirrorPart(two, 'U1'), { error: 'U1 cannot be mirrored: it would land on the leads of U2, joining them' });
  assert.deepEqual(mirrorPart(two, 'U9'), { error: 'no part U9 in the circuit' });
});
