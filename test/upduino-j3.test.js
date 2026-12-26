// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The UPduino v3's J3 pins 7 and 8 (#10722): GND and the 12 MHz output as the maker's documentation and its board files v3.0
// and v3.01 have them, not as the first boards' silkscreen; a circuit saved before keeps its wires on that GND, on the pin
// and in its column of the breadboard
import '../scripts/web-import-hooks.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeCircuit } from '../core/circuit.js';
import { circuitNets } from '../core/circuit-net.js';
import { PARTS } from '../core/circuit-parts.js';
import { partInfo } from '../core/circuit-part-info.js';
import { BOARD_ART } from '../core/circuit-boards.js';

const { upduinoArt } = await import('../web/js/emulator-upduino.js');

const TYPE = 'fpga-upduino', X = 10, Y = 9;
const OLD = X + 16, NOW = X + 17;
const turned = ([x, y], rot) => { for (let k = 0; k < rot; k++) [x, y] = [-y, x]; return [x + 0, y + 0]; };
// the board on its own, or in a breadboard (J3 in row h, its GND in column 27 before, 28 now), and a wire from each of `ends`
const bench = (ends, { more = {}, parts = [], board = true } = {}) => normalizeCircuit({
  parts: [...(board ? [{ id: 'B1', type: 'breadboard-half', x: 0, y: 0 }] : []), { id: 'F1', type: TYPE, x: X, y: Y, ...more }, ...parts],
  wires: ends.map((at, i) => ({ id: `w${i}`, points: [at, [200 + i, 200]] })),
});
const pinsOf = (m, id) => (circuitNets(m).nets.find((n) => n.wires.includes(id))?.pins ?? []).map((p) => `${p.part}.${p.name}`);
const starts = (m) => m.wires.map((w) => w.points[0]);

test('#10722 J3\'s pin 7 GND, its pin 8 the 12 MHz output, drawn, not a pin; Part info says the silkscreen\'s error', () => {
  const at = (dx) => PARTS[TYPE].pins.find((p) => p.dx === dx && p.dy === 0);
  assert.deepEqual([at(17).name, at(17).dir, at(17).was, at(16)], ['GND', 'gnd', [16, 0], undefined]);
  assert.equal(PARTS[TYPE].pins.filter((p) => p.was).length, 1);
  assert.match(partInfo(TYPE).about, /J3's pin 7 is GND and its pin 8 the 12 MHz output: the first boards' silkscreen has the two names exchanged\.$/);
});

test('#10722 the drawing names GND at J3\'s pin 7 and 12M at its pin 8', () => {
  const art = upduinoArt(), { pitch, pin1 } = BOARD_ART.upduino;
  const names = [...art.matchAll(/<text x="([\d.]+)" y="([\d.]+)"[^>]*>([^<]+)</g)].filter((q) => Number(q[2]) === pin1[1] + 28)
    .map((q) => [24 - Math.round((Number(q[1]) - pin1[0]) / pitch), q[3]]);
  assert.deepEqual(names.filter(([n]) => n >= 6 && n <= 9), [[6, '10'], [7, 'GND'], [8, '12M'], [9, '12']]);
});

test('#10722 a circuit saved before: a wire on J3\'s GND follows it, the board turned or not; one saved now is left alone', () => {
  for (const rot of [0, 1, 2, 3]) {
    const on = (dx) => { const [x, y] = turned([dx, 0], rot); return [X + x, Y + y]; };
    const old = bench([on(16)], { board: false, more: rot ? { rot } : {} }), now = bench([on(17), on(16)], { board: false, more: { ...(rot ? { rot } : {}), pinout: 2 } });
    assert.deepEqual(starts(old), [on(17)], `turned ${rot}`);
    assert.ok(pinsOf(old, 'w0').includes('F1.GND'), `turned ${rot}`);
    assert.equal(old.parts[0].pinout, 2);
    assert.deepEqual(starts(now), [on(17), on(16)]);
    assert.deepEqual(pinsOf(now, 'w1'), []);
    assert.deepEqual(normalizeCircuit(old), old);
  }
});

test('#10722 in a breadboard: the wires in the other holes of that GND\'s column go with it, no other wire', () => {
  const ends = [[OLD, 10], [OLD, 11], [OLD, 4], [OLD - 1, 10], [X + 14, 1]];   // (its column; the one over the channel; two others')
  const m = bench(ends);
  assert.deepEqual(starts(m), [[NOW, 10], [NOW, 11], ...ends.slice(2)]);
  for (const w of ['w0', 'w1']) assert.ok(pinsOf(m, w).includes('F1.GND'), w);
  assert.deepEqual(normalizeCircuit(m), m);
  // (saved now: as it is)
  assert.deepEqual(starts(bench(ends, { more: { pinout: 2 } })), ends);
});

test('#10722 in a breadboard: the wires stay when another part has a pin in either column, or a wire ends in the new one', () => {
  const resistor = (x) => [{ id: 'R1', type: 'resistor', x, y: 11 }];
  for (const x of [OLD, NOW]) assert.deepEqual(starts(bench([[OLD, 10]], { parts: resistor(x) })), [[OLD, 10]], `a leg at ${x}`);
  assert.deepEqual(starts(bench([[OLD, 10], [NOW, 10]])), [[OLD, 10], [NOW, 10]]);
});
