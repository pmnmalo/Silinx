// The Basys 3's and the Nexys A7's Pmods' pins moved to where the boards have them (#9710, core/circuit-boards.js pmodPlace):
// a circuit saved before keeps its connections, its wires' ends following their pins as it is read, once; a circuit written
// since, or a board placed now on wires already there, is left as it is. A Pmod's own I/O pins named as its silkscreen (#9712),
// a W Pico's pins without its wireless chip's (#9711).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeCircuit } from '../core/circuit.js';
import { circuitNets } from '../core/circuit-net.js';
import { PARTS, partPins, withPinout, PINOUT } from '../core/circuit-parts.js';
import { addPart, addWire } from '../core/circuit-edit.js';
import { changedBenchPart } from '../core/device-change.js';
import { boardIo } from '../core/board-chip-wiring.js';
import { mcuBoard } from '../core/bench-doc.js';

// a board of before with an LED on each point, its wire ending there: `rot` its turn; the names on each wire's net, by its id
const saved = (type, points, rot = 0) => ({ format: 'silinx-circuit', version: 1, name: 'c', lang: 'vhdl',
  parts: [{ id: 'F1', type, x: 100, y: 50, ...(rot ? { rot } : {}) }],
  wires: points.map(([x, y], i) => ({ id: `w${i + 1}`, points: [[x, y], [200 + i, 200]], color: 'blue' })) });
const onWires = (m) => Object.fromEntries(m.wires.map((w) => [w.id, circuitNets(m).nets.find((n) => n.wires.includes(w.id)).pins.map((p) => p.name)]));

test('#9710 a circuit saved before: each wire on its pin still, where the pin is now; read again, unchanged', () => {
  // (the places of before, written here: JA1 the top of the left edge's outer column, JB1 the top of the right edge's)
  const old = saved('fpga-basys3', [[100, 50], [100, 53], [101, 50], [100, 61], [143, 50], [142, 50]]);
  const m = normalizeCircuit(old);
  assert.deepEqual(onWires(m), { w1: ['JA1'], w2: ['JA4'], w3: ['JA7'], w4: ['JXADC1'], w5: ['JB1'], w6: ['JB7'] });
  assert.deepEqual(m.wires.map((w) => w.points[0]), [[101, 55], [101, 52], [100, 55], [101, 66], [142, 50], [143, 50]]);
  assert.deepEqual(m.wires.map((w) => w.points[1]), old.wires.map((w) => w.points[1]), 'the other ends as they were');
  assert.equal(m.parts[0].pinout, PINOUT);
  assert.deepEqual(normalizeCircuit(JSON.parse(JSON.stringify(m))), m, 'moved once');
  const n = normalizeCircuit(saved('fpga-nexys-a7', [[57, 50], [57, 60], [100, 50]]));
  assert.deepEqual(onWires(n), { w1: ['JD1'], w2: ['JC1'], w3: ['JA1'] });
});

test('#9710 every pin of the two boards, at each turn: a saved wire on it stays on it', () => {
  for (const type of ['fpga-basys3', 'fpga-nexys-a7']) {
    const moved = PARTS[type].pins.filter((p) => p.was);
    assert.equal(moved.length, 48, type);
    for (const rot of [0, 1, 2, 3]) {
      const turn = ([x, y]) => { for (let k = 0; k < rot; k++) [x, y] = [-y, x]; return [100 + x, 50 + y]; };
      const m = normalizeCircuit(saved(type, moved.map((p) => turn(p.was)), rot));
      const at = new Map(partPins(m.parts[0]).map((p) => [`${p.x},${p.y}`, p.n]));
      assert.deepEqual(m.wires.map((w) => at.get(w.points[0].join())), moved.map((p) => p.n), `${type} turned ${rot}`);
    }
  }
});

test('#9710 not moved: a circuit written since, a wire\'s middle point, another board\'s wires', () => {
  const now = { ...saved('fpga-basys3', [[101, 55]]), parts: [withPinout({ id: 'F1', type: 'fpga-basys3', x: 100, y: 50 })] };
  assert.deepEqual(onWires(normalizeCircuit(now)), { w1: ['JA1'] });
  const mid = saved('fpga-basys3', [[90, 50]]);
  mid.wires[0].points.splice(1, 0, [100, 50]);
  assert.deepEqual(normalizeCircuit(mid).wires[0].points, [[90, 50], [100, 50], [200, 200]]);
  const other = normalizeCircuit(saved('fpga-arty-a7', [[100, 50]]));
  assert.deepEqual([onWires(other), other.parts[0].pinout], [{ w1: ['JA1'] }, undefined]);
});

test('#9710 a board placed now, on wires already there or in another\'s place: its wires where they are', () => {
  // (a wire drawn first, its end where JA1 is; then the board placed under it)
  const w = addWire(normalizeCircuit({ name: 'c', parts: [], wires: [] }), { from: [101, 55], to: [101, 90] });
  const r = addPart(w.model, { type: 'fpga-basys3', at: [100, 50] });
  assert.deepEqual([r.error, onWires(r.model)], [undefined, { w1: ['JA1'] }]);
  // (an Arty A7 changed for a Basys 3: its wire on JA1 on the new board's JA1)
  const c = changedBenchPart(normalizeCircuit(saved('fpga-arty-a7', [[100, 50]])), 'F1', { board: 'basys3' });
  assert.deepEqual(onWires(normalizeCircuit(c.model)), { w1: ['JA1'] });
});

test('#9712 a Cmod A7\'s Pmod JA: its pins named as its silkscreen, on the bench and inside', () => {
  const JA = { JA1: 'G17', JA2: 'G19', JA3: 'N18', JA4: 'L18', JA7: 'H17', JA8: 'H19', JA9: 'J19', JA10: 'K18' };   // (Digilent's Cmod-A7-Master.xdc)
  const d = PARTS['fpga-cmod-a7'], ja = (list) => Object.fromEntries(list.filter((p) => /^JA\d/.test(p.name)).map((p) => [p.name, p.loc]));
  assert.deepEqual([ja(d.pins), ja(boardIo(d))], [JA, JA]);
});

test('#9711 GP25 a pin of the Pico and the Pico 2, their LED\'s; not of a W\'s, its wireless chip\'s', () => {
  assert.deepEqual(['pico', 'pico2', 'pico-w', 'pico2-w'].map((id) => mcuBoard(id).pins.includes('GP25')), [true, true, false, false]);
  assert.deepEqual(['pico-w', 'pico2-w'].map((id) => mcuBoard(id).pins.length), [26, 26]);
});
