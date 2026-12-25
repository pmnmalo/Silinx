// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The MachXO3LF Starter Kit as Lattice's guide FPGA-EB-02036 1.4 has it (#10763): its headers' rows and the balls printed by their
// pins, its LEDs', its DIP switch's and its button's places; a circuit saved before keeps its wires on their pins.
import '../scripts/web-import-hooks.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BOARD_ART, MACHXO3_J6, MACHXO3_J8 } from '../core/circuit-boards.js';
import { PARTS } from '../core/circuit-parts.js';
import { normalizeCircuit } from '../core/circuit.js';
import { circuitNets } from '../core/circuit-net.js';
import { checkCircuit } from '../core/circuit-check.js';
import { findBoard } from '../server/devices.js';

const { machxo3SkArt, machxo3SkPlaces } = await import('../web/js/emulator-machxo3-sk.js');
const B = findBoard('machxo3-sk'), A = BOARD_ART['machxo3-sk'];
const at = (kind) => machxo3SkPlaces(B).filter((q) => q.kind === kind);

test('#10763 each header\'s balls printed in its pins\' columns, the odd pins\' line over the even pins\'; J6\'s and J8\'s as their pins', () => {
  const texts = [...machxo3SkArt(B).matchAll(/<text x="([\d.]+)" y="([\d.]+)"[^>]*>([^<]+)</g)].map((m) => [+m[1], +m[2], m[3]]);
  for (const [J, balls] of [['J6', MACHXO3_J6], ['J8', MACHXO3_J8]]) for (const [i, ball] of balls.entries()) {
    if (!ball) continue;
    const pin = PARTS['fpga-machxo3-sk'].pins.find((q) => q.name === `${J}_${i + 1}`), x = A.pin1[0] + pin.dx * A.pitch, y = A.pin1[1] + (pin.dy - (i % 2)) * A.pitch;
    const over = texts.filter(([tx, ty]) => Math.abs(tx - x) < 1 && ty < y && ty > y - 40).sort((a, b) => a[1] - b[1]).map((t) => t[2]);
    assert.equal(over.length, 2, `${J}_${i + 1}`);
    assert.equal(over[i % 2], ball, `${J}_${i + 1}`);
  }
});

test('#10763 J8 four rows under J6, both on the board; the board with its VGA has the pins it does not cover', () => {
  const pins = PARTS['fpga-machxo3-sk'].pins, p = (n) => pins.find((q) => q.name === n);
  assert.deepEqual(['J6_3', 'J6_4', 'J8_3', 'J8_4', 'J8_16'].map((n) => [p(n).dx, p(n).dy]), [[-1, 0], [-1, 1], [-1, 4], [-1, 5], [-7, 5]]);
  assert.ok(pins.filter((q) => !q.onboard).every((q) => A.pin1[1] + q.dy * A.pitch < A.h - 8));
  const vga = PARTS['fpga-machxo3-sk-vga'].pins.filter((q) => !q.onboard).map((q) => q.name);
  assert.deepEqual(pins.filter((q) => !q.onboard && !vga.includes(q.name)).map((q) => q.name), [3, 4, 5, 6, 7, 8, 9, 10, 13, 14].map((n) => `J8_${n}`));
});

test('#10763 J8\'s 3V3 and GND (#10771) moved with it: a circuit saved before keeps its wires on them, each on its own pin\'s place', () => {
  const pins = PARTS['fpga-machxo3-sk'].pins.filter((q) => q.supply && q.was);
  assert.deepEqual(pins.map((q) => [q.name, q.dx, q.dy, q.was]), [['3V3', 0, 4, [0, 2]], ['3V3', 0, 5, [0, 3]], ['GND', -5, 4, [-5, 2]], ['GND', -5, 5, [-5, 3]]]);
  const m = normalizeCircuit({ parts: [{ id: 'F1', type: 'fpga-machxo3-sk', x: 100, y: 100 }], wires: pins.map((q, i) => ({ id: `w${i}`, points: [[100 + q.was[0], 100 + q.was[1]], [400 + i, 400]] })) });
  assert.deepEqual(m.wires.map((w) => w.points[0]), pins.map((q) => [100 + q.dx, 100 + q.dy]));
  const nets = circuitNets(m).nets;
  assert.deepEqual(m.wires.map((w) => [...new Set(nets.find((n) => n.wires.includes(w.id)).pins.map((q) => q.name))]), [['3V3'], ['3V3'], ['GND'], ['GND']]);
});

test('#10763 its LEDs D9 to D2 8 to 19 mm from the top; its DIP switch\'s position 4 at the top, 1 at the bottom, SW1 under it', () => {
  const leds = at('led').sort((a, b) => a.y - b.y), dips = at('sw').sort((a, b) => a.y - b.y);
  assert.deepEqual(leds.map((q) => q.k), [0, 1, 2, 3, 4, 5, 6, 7]);
  assert.ok(leds[0].y > 75 && leds[7].y + leds[7].h < 195, 'at 10 pixels a millimetre');
  assert.deepEqual(dips.map((q) => q.k), [3, 2, 1, 0]);
  assert.ok(leds[7].y < dips[0].y && dips[3].y < at('btn')[0].y);
});

test('#10763 a circuit saved before: a wire on each of J8\'s pins and of the board\'s I/O still on it, the board turned or not; one saved now left alone', () => {
  for (const type of ['fpga-machxo3-sk', 'fpga-machxo3-sk-vga']) {
    const pins = PARTS[type].pins.filter((q) => q.was || q.moved);
    assert.equal(pins.length, type.endsWith('vga') ? 18 : 30, type);
    for (const rot of [0, 1, 2, 3]) {
      const saved = (place, more) => normalizeCircuit({ parts: [{ id: 'F1', type, x: 100, y: 100, ...(rot ? { rot } : {}), ...more }], wires: pins.map((q, i) => {
        let [x, y] = place(q);
        for (let k = 0; k < rot; k++) [x, y] = [-y, x];
        return { id: `w${i}`, points: [[100 + x, 100 + y].map((v) => Math.round(v * 100) / 100), [400 + i, 400]] };
      }) });
      for (const m of [saved((q) => q.was ?? q.moved, {}), saved((q) => [q.dx, q.dy], { pinout: 2 })]) {
        const nets = circuitNets(m).nets;
        assert.deepEqual(pins.map((_, i) => nets.find((n) => n.wires.includes(`w${i}`)).pins).map((ps) => [...new Set(ps.map((q) => q.name))].join()), pins.map((q) => q.name), `${type} turned ${rot}`);
        assert.deepEqual(normalizeCircuit(m), m);
        assert.deepEqual(checkCircuit(m).map((d) => d.message), pins.map((_, i) => `The wire w${i}'s end (${400 + i},400) joins nothing`));
      }
    }
  }
});
