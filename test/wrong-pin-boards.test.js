// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Three boards whose header pins were not where the board has them, so a wire placed by the drawing reached another pin of the
// real one: the Papilio One's wings (#10720), the CrossLink-NX Evaluation Board's Pmods (#10762), the Tang Primer 20K Dock's
// Pmods and DIP switch (#10727). Each pin's place by its maker's document, written here; a circuit saved before keeps its
// connections, turned or not, and is the same read again.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeCircuit } from '../core/circuit.js';
import { circuitNets } from '../core/circuit-net.js';
import { PARTS, partPins, PINOUT } from '../core/circuit-parts.js';
import { checkCircuit } from '../core/circuit-check.js';
import { BOARD_ART } from '../core/circuit-boards.js';
import { boardIoPoints } from '../core/board-io-table.js';
import { findBoard } from '../server/devices.js';

// the board `type`'s header pins as rows of text, from its column `x0` to `x1` and its row `y0` to `y1`: each the FPGA's pin or its supply
const seen = (type, x0, x1, y0, y1) => {
  const at = new Map(PARTS[type].pins.filter((p) => !p.onboard).map((p) => [`${p.dx},${p.dy}`, p.loc ?? p.name]));
  return Array.from({ length: y1 - y0 + 1 }, (_, r) => Array.from({ length: x1 - x0 + 1 }, (_, c) => at.get(`${x0 + c},${y0 + r}`) ?? '-').join(' '));
};
const turned = ([x, y], rot) => { for (let k = 0; k < rot; k++) [x, y] = [-y, x]; return [x, y]; };
const near = ([x, y]) => [x, y].map((v) => Math.round(v * 100) / 100 || 0);
// a circuit saved before, `type` at (100, 50) turned `rot`, a wire's end on each point: the pins its wires are on, once read
const saved = (type, points, rot = 0) => ({ parts: [{ id: 'F1', type, x: 100, y: 50, ...(rot ? { rot } : {}) }],
  wires: points.map((p, i) => { const [x, y] = turned(p, rot); return { id: `w${i}`, points: [near([100 + x, 50 + y]), [300 + i, 300]] }; }) });
const names = (m) => m.wires.map((w) => circuitNets(m).nets.find((n) => n.wires.includes(w.id)).pins.map((p) => p.name).join());

test('#10720 the Papilio One\'s wings as its MegaWings plug into them: 16 signals in a row, the supplies beside them, A up and B down', () => {
  const wing = (r) => findBoard('papilio-one').resources.find((x) => x.name === r).pins, sup = ['GND', '2V5', '3V3', '5V'];
  // (rows 1–4 and 9–12 by C and B, 5–8 and 13–16 by A in the opposite order; B0 beside A15, B15 beside A0)
  const down = Array.from({ length: 16 }, (_, r) => (r % 8 < 4 ? sup[r % 4] : '-')), up = [...down].reverse();
  const [a, b, c] = ['wing_a', 'wing_b', 'wing_c'].map(wing);
  assert.deepEqual(seen('fpga-papilio-one', -23, -22, 0, 15), down.map((s, r) => `${s} ${c[r]}`));
  assert.deepEqual(seen('fpga-papilio-one', -2, 1, 0, 15), down.map((s, r) => `${s} ${b[r]} ${a[15 - r]} ${up[r]}`));
  assert.deepEqual([[b[0], a[15]], [b[15], a[0]]], [['P85', 'P86'], ['P22', 'P18']]);
});

test('#10762 the CrossLink-NX Evaluation Board\'s Pmods: pins 1–6 the inner column from the top, 9 pitches from one to the next', () => {
  const pmod = (y) => seen('fpga-crosslink-nx-evn', 53, 54, y, y + 5);
  assert.deepEqual(pmod(-7), ['D10 D6', 'D9 D5', 'D7 D4', 'D8 D3', 'GND GND', '3V3 3V3']);
  assert.deepEqual(pmod(2), ['E10 E4', 'E9 E3', 'E7 E2', 'E8 F1', 'GND GND', '3V3 3V3']);
  assert.deepEqual(pmod(11), ['J2 K3', 'J1 K4', 'K2 D17', 'K1 E18', 'GND GND', '3V3 3V3']);
});

test('#10727 the Tang Primer 20K Dock\'s Pmods by its schematic: PMOD3 to PMOD0 from the left, each its 3V3 and GND at its left end; its DIP switch SW5 at the top', () => {
  const pmod = (x) => seen('fpga-tangprimer20k', x, x + 5, 0, 1);
  assert.deepEqual(pmod(0), ['3V3 GND N8 N7 D11 B11', '3V3 GND L9 N9 N6 A11']);
  assert.deepEqual(pmod(8), ['3V3 GND C12 A14 A15 E15', '3V3 GND B12 B13 B14 D14']);
  assert.deepEqual(pmod(15), ['3V3 GND J16 M15 R11 P11', '3V3 GND J14 M14 T12 T11']);
  assert.deepEqual(pmod(23), ['3V3 GND T9 P8 T7 P6', '3V3 GND P9 T8 R8 T6']);
  const y = (k) => boardIoPoints('tangprimer20k')[`dip_n ${k}`][1], dip = findBoard('tangprimer20k').resources.find((r) => r.name === 'dip_n').pins;
  assert.deepEqual([0, 1, 2, 3].sort((i, j) => y(i) - y(j)).map((k) => dip[k]), ['T5', 'T4', 'E8', 'E9']);
});

// the places before, by hand: [the board, each pin's name and place]
const range = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const BEFORE = {
  'fpga-papilio-one': [['A', 0], ['B', -3], ['C', -37]].flatMap(([w, x]) => [...range(16, (k) => [`${w}${k}`, x, k < 8 ? 4 + k : 8 + k]),
    ...['GND', '2V5', '3V3', '5V'].flatMap((s, i) => [[s, x, i], [s, x, 15 - i]])]),
  'fpga-crosslink-nx-evn': [['J17', -8], ['J18', 0], ['J19', 8]].flatMap(([J, y]) => range(12, (i) => [i % 6 < 4 ? `${J}_${i + 1}` : i % 6 === 4 ? 'GND' : '3V3', i < 6 ? 56 : 55, y + (i % 6)])),
  'fpga-tangprimer20k': [0, 7, 14, 23].flatMap((x, g) => range(12, (i) => [i % 6 < 4 ? `PMOD${g}_${i + 1}` : i % 6 === 4 ? 'GND' : '3V3', x + (i % 6), i < 6 ? 0 : 1])),
};

test('#10720 #10762 #10727 a circuit saved before: each wire on its pin still, the board turned or not; read again, the same; one written since as it is', () => {
  for (const [type, before] of Object.entries(BEFORE)) for (const rot of [0, 1, 2, 3]) {
    const m = normalizeCircuit(saved(type, before.map(([, x, y]) => [x, y]), rot));
    const at = new Map(partPins(m.parts[0]).map((p) => [`${p.x},${p.y}`, p.name]));
    assert.deepEqual(m.wires.map((w) => at.get(w.points[0].join())), before.map(([n]) => n), `${type} turned ${rot}`);
    assert.equal(new Set(m.wires.map((w) => w.points[0].join())).size, before.length, `${type}: a pin each`);
    assert.equal(m.parts[0].pinout, PINOUT);
    assert.deepEqual(normalizeCircuit(JSON.parse(JSON.stringify(m))), m, `${type} turned ${rot}: moved once`);
  }
  // (a circuit of now: a wire where another pin was before stays)
  const now = saved('fpga-tangprimer20k', [[0, 0]]);
  now.parts[0].pinout = PINOUT;
  assert.deepEqual(names(normalizeCircuit(now)).map((n) => /3V3/.test(n)), [true]);
});

test('#10727 #10720 the boards\' own I/O saved before: the Dock\'s DIP switch\'s wires on the same switches, though each is now where another was; the Papilio One\'s clock and UART; read again, the same', () => {
  // (in grid steps from the drawing's pin 1 then: the Dock's (160, 114), 26 a pitch; the Papilio One's (757.8, 283), 19.4)
  for (const [type, x0, y0, pitch, at] of [['fpga-tangprimer20k', 160, 114, 26, range(4, (k) => [`DIP_N${k}`, boardIoPoints('tangprimer20k')['dip_n 0'][0], boardIoPoints('tangprimer20k')['dip_n 3'][1] + 24 * (k + 1)])],
    ['fpga-papilio-one', 757.8, 283, 19.4, ['clk', 'uart_rx', 'uart_tx'].map((n) => [n.toUpperCase(), ...boardIoPoints('papilio-one')[`${n} 0`]])],
  ]) {
    for (const rot of [0, 1, 2, 3]) {
      const m = normalizeCircuit(saved(type, at.map(([, x, y]) => near([(x - x0) / pitch, (y - y0) / pitch])), rot));
      assert.deepEqual(names(m), at.map(([n]) => n), `${type} turned ${rot}`);
      assert.deepEqual(normalizeCircuit(JSON.parse(JSON.stringify(m))), m, `${type} turned ${rot}: moved once`);
    }
  }
  assert.deepEqual(BOARD_ART.tangprimer20k.pin1, [160, 114]);
});

test('#10720 #10762 #10727 an LED wired by the corrected places checks with no warning', () => {
  for (const [type, led, gnd] of [
    ['fpga-papilio-one', 'A0', 'GND'],
    ['fpga-crosslink-nx-evn', 'J17_1', 'GND'],
    ['fpga-tangprimer20k', 'PMOD0_1', 'GND'],
  ]) {
    const q = (n) => { const p = PARTS[type].pins.find((x) => x.name === n); return [p.dx, p.dy]; };
    const pinsOf = (t) => PARTS[t].pins.map((p) => [p.dx, p.dy]);
    const [r1, r2] = pinsOf('resistor'), [l1, l2] = pinsOf('led');
    const m = normalizeCircuit({ name: 'c', parts: [{ id: 'F1', type, x: 0, y: 0, pinout: PINOUT }, { id: 'R1', type: 'resistor', x: 100, y: 100 }, { id: 'L1', type: 'led', x: 100, y: 120 }],
      wires: [[q(led), [100 + r1[0], 100 + r1[1]]], [[100 + r2[0], 100 + r2[1]], [100 + l1[0], 120 + l1[1]]], [[100 + l2[0], 120 + l2[1]], q(gnd)]].map((points, i) => ({ id: `w${i}`, points })) });
    assert.deepEqual(checkCircuit(m).map((d) => `${d.severity}: ${d.message}`), [], type);
  }
});
