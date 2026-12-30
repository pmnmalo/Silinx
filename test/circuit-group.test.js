// A selection of several items of a circuit (#7518): core/circuit-group.js, the Circuit editor's and the MCP server's
// edit_circuit's. One item's group edits checked against core/circuit-edit.js's one-item edits (movePart, rotatePart,
// copyParts: the reference), several items' against the circuit's nets before the edit (core/circuit-net.js) and the
// points reckoned here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { circuitNets } from '../core/circuit-net.js';
import { checkCircuit } from '../core/circuit-check.js';
import { movePart, rotatePart, copyParts, pasteParts, deleteItem, cablesGoneText } from '../core/circuit-edit.js';
import { cutItems, cablesBack, cablesBackLines } from '../core/circuit-cut.js';
import { strayCables } from '../core/circuit-cables.js';
import { moveItems, rotateItems, deleteItems, copyItems, itemsInBox, groupAnchor } from '../core/circuit-group.js';
import { halfAdder } from './circuit-helpers.mjs';

const joins = (m) => circuitNets(m).nets.map((n) => n.pins.map((q) => `${q.part}.${q.n}`).sort().join(' ')).filter(Boolean).sort();
const part = (m, id) => m.parts.find((p) => p.id === id);
const wire = (m, id) => m.wires.find((w) => w.id === id).points;
const ids = (m) => [...m.parts, ...m.wires].map((x) => x.id);

test('one part moved or turned as a group: the same as movePart and rotatePart, its errors too', () => {
  const m = halfAdder();
  for (const id of ['BB1', 'U1', 'S1', 'D2', 'P1']) {
    const p = part(m, id);
    for (const by of [[3, 5], [-2, 0], [0, 7]]) for (const keep of [true, false]) {
      assert.deepEqual(moveItems(m, [id], by, { keep }), movePart(m, id, [p.x + by[0], p.y + by[1]], { keep }), `${id} by ${by}`);
    }
    for (const by of [1, 2, 3, -1]) assert.deepEqual(rotateItems(m, [id], by), rotatePart(m, id, by), `${id} turned ${by}`);
  }
  // (refused: a part landing on another's leads, the message the one-item edit's)
  assert.deepEqual(moveItems(m, ['U1'], [9, 0]), { error: 'U1 cannot be moved there: it would land on the leads of U2, joining them' });
  assert.deepEqual(moveItems(m, ['U1'], [9, 0]), movePart(m, 'U1', [13, 7]));
});

test('the switches and the wire between them moved together: the wire whole, the wires to the board following their ends', () => {
  const m = halfAdder();
  const r = moveItems(m, ['S1', 'S2'], [-3, 2]);
  assert.equal(r.error, undefined);
  assert.deepEqual([part(r.model, 'S1'), part(r.model, 'S2')].map((p) => [p.x, p.y]), [[-9, 11], [-9, 12]]);
  // (Keep connections: the end on the switch followed, the one on the board stayed, the bends stayed)
  assert.deepEqual(wire(r.model, 'wa1'), [[-9, 11], [4, 9]]);
  assert.deepEqual(wire(r.model, 'wb1'), [[-9, 12], [-5, 10], [-5, 11], [5, 11]]);
  assert.deepEqual(joins(r.model), joins(m));
  assert.deepEqual(checkCircuit(r.model), checkCircuit(m));
  // not kept: the wires stay where they were, the switches left unwired
  const off = moveItems(m, ['S1', 'S2'], [-3, 2], { keep: false });
  assert.deepEqual(wire(off.model, 'wa1'), wire(m, 'wa1'));
  assert.deepEqual(wire(off.model, 'wb1'), wire(m, 'wb1'));
  // a selected wire moves whole, its bends too, its far end leaving the board's hole
  const w = moveItems(m, ['S2', 'wb1'], [-3, 0]);
  assert.deepEqual(wire(w.model, 'wb1'), [[-9, 10], [-8, 10], [-8, 11], [2, 11]]);
  assert.deepEqual(wire(w.model, 'wa1'), wire(m, 'wa1'));
  // a wire alone moved
  assert.deepEqual(wire(moveItems(m, ['wc'], [1, 1]).model, 'wc'), [[16, 11], [27, 4]]);
});

test('every item moved together: the circuit shifted whole, its nets and its check the same', () => {
  const m = halfAdder();
  const r = moveItems(m, ids(m), [5, -2]);
  assert.equal(r.error, undefined);
  for (const p of m.parts) assert.deepEqual([part(r.model, p.id).x, part(r.model, p.id).y], [p.x + 5, p.y - 2], p.id);
  for (const w of m.wires) assert.deepEqual(wire(r.model, w.id), w.points.map(([x, y]) => [x + 5, y - 2]), w.id);
  assert.deepEqual(joins(r.model), joins(m));
  assert.deepEqual(checkCircuit(r.model), checkCircuit(m));
  // (a breadboard selected with the parts on it: each moved once)
  assert.deepEqual(moveItems(m, ['BB1', 'U1', 'D1'], [1, 0]), movePart(m, 'BB1', [1, 0]));
});

test('a group turned about its first part\'s pin 1: four quarter turns back where it was; refused onto other leads', () => {
  const m = halfAdder();
  assert.deepEqual(groupAnchor(m, ['D2', 'D1']), [26, 2]);
  const r = rotateItems(m, ['D1', 'D2'], 1);
  assert.equal(r.error, undefined);
  // (D1 about D1's pin 1: in place, turned; D2, 2 steps right of it, now 2 steps below)
  assert.deepEqual([part(r.model, 'D1'), part(r.model, 'D2')].map((p) => [p.x, p.y, p.rot]), [[24, 2, 1], [24, 4, 1]]);
  let t = m;
  // (Keep connections off: a wire's end the turned LEDs pass over is not taken along on the way)
  for (let i = 0; i < 4; i++) t = rotateItems(t, ['D1', 'D2', 'wk1'], 1, { keep: false }).model;
  assert.deepEqual(t, m);
  assert.deepEqual(rotateItems(m, ['D1', 'D2'], 4).model, m);
  // (turned over the + rail's other parts: refused, nothing done)
  assert.deepEqual(rotateItems(m, ['U1', 'U2'], 2), { error: 'U1, U2 cannot be turned: they would land on the leads of S2, joining them' });
});

test('a group deleted in one edit: the wires not selected stay; an unknown id refused, nothing done', () => {
  const m = halfAdder();
  const r = deleteItems(m, ['S1', 'wa1', 'S1']);
  let ref = deleteItem(m, 'S1').model;
  ref = deleteItem(ref, 'wa1').model;
  assert.deepEqual(r, { model: ref });
  assert.ok(r.model.wires.some((w) => w.id === 'wb1'));
  assert.deepEqual(deleteItems(m, ['S1', 'X9']), { error: 'no part, wire or cable X9 in the circuit' });
  assert.deepEqual(deleteItems(m, []), { error: 'ids: the items, a list of parts\', wires\' or cables\' ids' });
});

test('a group copied: each part with what it carries, the selected wires and those between; pasted, new ids', () => {
  const m = halfAdder();
  assert.deepEqual(copyItems(m, ['BB1']), copyParts(m, 'BB1'));
  const c = copyItems(m, ['S1', 'S2', 'wa1']);
  assert.deepEqual([c.parts.map((p) => p.id), c.wires.map((w) => w.id)], [['S1', 'S2'], ['wa1']]);
  const p = pasteParts(m, c, [0, 4]);
  assert.equal(p.ids.length, 2);
  assert.equal(p.model.parts.length, m.parts.length + 2);
  assert.equal(p.model.wires.length, m.wires.length + 1);
  assert.deepEqual(p.model.wires.at(-1).points, [[-6, 13], [4, 13]]);
  assert.deepEqual(copyItems(m, ['X1']), { error: 'no part, wire or cable X1 in the circuit' });
});

test('the items within a box: all of a part (its pins, holes, body), all of a wire\'s points', () => {
  const m = halfAdder();
  assert.deepEqual(itemsInBox(m, { l: -7, t: 8, r: -5, b: 11 }), [{ kind: 'part', id: 'S1' }, { kind: 'part', id: 'S2' }]);
  // (the LEDs and their wires to the − rail; the board itself only partly in it)
  assert.deepEqual(itemsInBox(m, { l: 23, t: -4, r: 28, b: 5 }), [{ kind: 'part', id: 'D1' }, { kind: 'part', id: 'D2' }, { kind: 'wire', id: 'wk1' }, { kind: 'wire', id: 'wk2' }]);
  assert.deepEqual(itemsInBox(m, { l: 100, t: 100, r: 120, b: 120 }), []);
  // (everything: the whole circuit's box)
  assert.equal(itemsInBox(m, { l: -50, t: -50, r: 80, b: 50 }).length, m.parts.length + m.wires.length);
});

test('errors: no items, a move that is not [dx, dy], cables alone turned', () => {
  const m = halfAdder();
  assert.deepEqual(moveItems(m, ['S1'], [1]), { error: 'by: a move [dx, dy] in grid steps' });
  assert.deepEqual(moveItems(m, ['S1'], [0.5, 1]), { error: 'by: a move [dx, dy] in grid steps' });
  assert.deepEqual(moveItems(m, null, [1, 1]), { error: 'ids: the items, a list of parts\', wires\' or cables\' ids' });
  assert.deepEqual(rotateItems(m, ['Q7']), { error: 'no part, wire or cable Q7 in the circuit' });
  assert.deepEqual(groupAnchor({ ...m, cables: [{ id: 'c1', a: 'a.x', b: 'b.y' }] }, ['c1']), { error: 'a selection of cables alone does not turn' });
});

test('#11685 a part deleted takes the cables and the MQTT links that name it, and no other; what went said', () => {
  const m = { parts: [{ id: 'A', type: 'arduino-uno', x: 0, y: 0, label: 'uno' }, { id: 'B', type: 'fpga-basys2', x: 40, y: 0, label: 'fpga' }, { id: 'C', type: 'fpga-basys2', x: 80, y: 0, label: 'fpga2' },
    { id: 'K', type: 'mqtt-broker', x: 0, y: 40, label: 'broker', links: [{ id: 'm1', a: 'uno.mqtt', b: 'broker.mqtt' }, { id: 'm2', a: 'fpga2.mqtt', b: 'broker.mqtt' }] }], wires: [],
    cables: [{ id: 'c1', a: 'uno.Serial', b: 'fpga.uart' }, { id: 'c2', a: 'fpga2.u', b: 'fpga.v' }] };
  const left = (r) => [(r.cables ?? []).map((c) => c.id), r.parts.flatMap((p) => p.links ?? []).map((l) => l.id)];
  const r = deleteItem(m, 'a').model;
  assert.deepEqual(left(r), [['c2'], ['m2']]);
  assert.equal(cablesGoneText(m, r, ['a']), 'uno: its cables deleted with it: c1, m1');
  // (`fpga` is not `fpga2`'s name)
  assert.deepEqual(left(deleteItem(m, 'C').model), [['c1'], ['m1']]);
  const two = deleteItems(m, ['A', 'B', 'c1']).model;
  assert.deepEqual(left(two), [[], ['m2']]);
  assert.equal(cablesGoneText(m, two, ['A', 'B', 'c1']), 'uno, fpga: its cables deleted with it: c2, m1');
  // (none of its own: nothing said)
  const none = { ...m, cables: [], parts: m.parts.slice(0, 3) };
  assert.equal(cablesGoneText(none, deleteItem(none, 'A').model, ['A']), null);
});

test('#11685 the cables of a bench that name a device it has not', () => {
  const parts = [{ id: 'A', type: 'arduino-uno', x: 0, y: 0, label: 'Uno' }, { id: 'B', type: 'fpga-basys2', x: 40, y: 0 }];
  assert.deepEqual(strayCables({ parts, cables: [{ id: 'c1', a: 'uno.Serial', b: 'fpga.uart' }, { id: 'c2', a: 'uno.spi', b: 'b.spi' }] }), [{ id: 'c1', device: 'fpga' }]);
  assert.deepEqual(strayCables({ parts }), []);
});

test('#11685 a device cut has its cables and MQTT links again when it is pasted back; not on a taken end, nor under another name', () => {
  const m = { name: 'bench', parts: [{ id: 'A', type: 'arduino-uno', x: 0, y: 0, label: 'uno' }, { id: 'B', type: 'fpga-basys2', x: 200, y: 0, label: 'fpga' }, { id: 'C', type: 'fpga-basys2', x: 600, y: 0, label: 'fpga2' },
    { id: 'K', type: 'mqtt-broker', x: 0, y: 400, label: 'broker', links: [{ id: 'm1', a: 'uno.mqtt', b: 'broker.mqtt' }, { id: 'm2', a: 'fpga2.mqtt', b: 'broker.mqtt' }] }], wires: [],
    cables: [{ id: 'c1', a: 'uno.Serial', b: 'fpga.uart', shifter: true }, { id: 'c2', a: 'fpga2.u', b: 'fpga.v' }] };
  const cut = (id, from = m) => cutItems(from, copyParts(from, id));
  const ends = (r) => [(r.cables ?? []).map((c) => `${c.id} ${c.a} ${c.b}${c.shifter ? ' shifter' : ''}`), r.parts.flatMap((p) => p.links ?? []).map((l) => `${l.id} ${l.a} ${l.b}`)];
  const paste = (at, clip) => { const r = pasteParts(at, clip); assert.equal(r.error, undefined); return cablesBack(r.model, clip, r.ids); };
  const c = cut('A');
  assert.deepEqual([ends(c.model), c.text], [[['c2 fpga2.u fpga.v'], ['m2 fpga2.mqtt broker.mqtt']], 'uno: its cables deleted with it: c1, m1']);
  const r = paste(c.model, c.clip);
  assert.deepEqual([ends(r.model), r.back, r.left], [[['c2 fpga2.u fpga.v', 'c1 uno.Serial fpga.uart shifter'], ['m2 fpga2.mqtt broker.mqtt', 'm1 uno.mqtt broker.mqtt']], ['c1', 'm1'], []]);
  assert.deepEqual(cablesBackLines(r), [{ text: 'Paste: its cables put back with it: c1, m1', warn: false }]);
  // (pasted once more: another device, no cable of its own)
  const again = paste(r.model, c.clip);
  assert.deepEqual([ends(again.model), cablesBackLines(again)], [ends(r.model), []]);
  // (its other end on a cable made since, whose id is c1; the broker gone)
  const since = { ...c.model, parts: c.model.parts.filter((p) => p.id !== 'K'), cables: [...c.model.cables, { id: 'c1', a: 'fpga2.x', b: 'fpga.uart' }] }, l = paste(since, c.clip);
  assert.deepEqual([l.back, l.left, cablesBackLines(l)], [[], ['c1', 'm1'], [{ text: 'Paste: its cables not put back, an end gone or on another cable: c1, m1', warn: true }]]);
  // (its id taken, its ends free: a new one)
  assert.deepEqual(paste({ ...c.model, cables: [{ id: 'c1', a: 'fpga2.x', b: 'fpga.y' }] }, c.clip).model.cables.map((x) => [x.id, x.b]), [['c1', 'fpga.y'], ['c2', 'fpga.uart']]);
  // (a broker, its links its part's; two devices cut together, the cable between them)
  const k = cut('K');
  assert.deepEqual([ends(k.model)[1], paste(k.model, k.clip).back], [[], ['m1', 'm2']]);
  const both = cutItems(m, copyItems(m, ['A', 'B']));
  assert.deepEqual([both.model.cables ?? [], paste(both.model, both.clip).back], [[], ['c1', 'c2', 'm1']]);
  // (no cable: nothing kept nor said)
  const none = cut('A', { ...m, cables: [], parts: m.parts.slice(0, 3) });
  assert.deepEqual([none.clip.cables, none.clip.links, none.text], [undefined, undefined, null]);
});
