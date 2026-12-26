// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The DE10-Nano as Terasic's mechanical drawing and top view have it (#10731): its size, its connectors' places, its reset
// buttons' order; a circuit saved before keeps its wires on JP7 and on the board's own I/O
import '../scripts/web-import-hooks.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { BOARD_ART } from '../core/circuit-boards.js';
import { PARTS } from '../core/circuit-parts.js';
import { normalizeCircuit } from '../core/circuit.js';
import { circuitNets } from '../core/circuit-net.js';
import { resolveBoard } from '../core/devices.js';

const { de10NanoArt, de10NanoPlaces } = await import('../web/js/emulator-de10-nano.js');
const A = BOARD_ART['de10-nano'], MM = A.pitch / 2.54, art = de10NanoArt(resolveBoard('de10-nano').board), places = de10NanoPlaces();
const TYPE = 'fpga-de10-nano', PINS = PARTS[TYPE].pins;
const at = (t) => { const m = [...art.matchAll(/<text x="([\d.]+)" y="([\d.]+)"[^>]*>([^<]+)</g)].filter((x) => x[3] === t); assert.equal(m.length, 1, t); return [+m[0][1], +m[0][2]]; };
// a place of the mechanical drawing (mm from the lower left hole, up) on ours
const mech = (x, y) => [(x + 3.18) * MM, (65.41 - y) * MM];
const near = (p, q, mm, what) => assert.ok(Math.hypot(p[0] - q[0], p[1] - q[1]) < mm * MM, `${what}: ${p} by ${q}`);

test('#10731 its PCB 106.9 x 68.6 mm, its four holes 100.44 x 62.23 mm apart', () => {
  assert.ok(Math.abs(A.w / MM - 106.92) < 0.1 && Math.abs(A.h / MM - 68.59) < 0.1, `${A.w / MM} x ${A.h / MM}`);
  const holes = [...art.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)" r="14"/g)].map((m) => [+m[1], +m[2]]);
  assert.equal(holes.length, 4);
  [[0, 62.23], [100.44, 62.23], [0, 0], [100.44, 0]].forEach((h, i) => near(holes[i], mech(...h), 0.2, `hole ${i}`));
});

test('#10731 its headers\' pins within a pitch\'s half of the board\'s: JP1, JP7 24 rows under, the Arduino rows 19 apart', () => {
  const pin = (name) => { const p = PINS.find((q) => q.name === name); return [A.pin1[0] + p.dx * A.pitch, A.pin1[1] + p.dy * A.pitch]; };
  near(pin('JP1_1'), mech(20.05, 61.34), 0.1, 'JP1_1');
  near(pin('JP7_39'), mech(20.05, 0.89), 0.6, 'JP7_39');   // (its left end, its inner row: pin 1 at its right end)
  near(pin('JP7_1'), mech(20.05 + 19 * 2.54, 0.89), 0.6, 'JP7_1');
  near(pin('IO15'), mech(21.45, 55.25), 1.8, 'SCL');       // (0.55 of a pitch along, 0.4 across)
  near(pin('IO7'), mech(48.37, 55.25), 1.3, 'D7');
  near(pin('RESET'), mech(30.59 + 2 * 2.54, 6.99), 1.3, 'RESET');
  assert.equal(PINS.find((q) => q.name === 'RESET').dy - PINS.find((q) => q.name === 'IO0').dy, 19);
});

test('#10731 HPS_RST, WARM_RST and the user button left to right, right of SW0; the name on the left; no maker\'s name', () => {
  const x = ['SW0', 'HPS_RST', 'WARM_RST', 'HPS_KEY', 'KEY1', 'KEY0'].map((t) => at(t)[0]);
  assert.deepEqual(x, [...x].sort((a, b) => a - b));
  const [nx, ny] = at('DE10-Nano');
  assert.ok(nx < A.w * 0.25 && ny > at('HDMI TX')[1] && ny < at('USB BLASTER')[1], `${nx},${ny}`);
  assert.ok(at('J14')[0] < A.pin1[0] && at('SW10')[0] < A.w * 0.4);
  assert.doesNotMatch(art, />[^<]*(terasic|altera|intel)/i);
  assert.ok(places.filter((q) => q.kind === 'btn').every((q) => q.look === 'white'));
});

test('#10731 a circuit saved before: a wire on each pin of JP7 and each LED, switch, button and clock still on it, turned or not; one saved now left alone', () => {
  const moved = PINS.filter((p) => p.was || p.moved);
  assert.deepEqual([moved.filter((p) => p.was).length, moved.filter((p) => p.moved).length], [40, 17]);
  assert.ok(moved.filter((p) => p.was).every((p) => p.conn === 'JP7' && p.dy === p.was[1] + 2 && p.dx === p.was[0]));
  for (const rot of [0, 1, 2, 3]) for (const [what, place, more] of [['before', (p) => p.was ?? p.moved, {}], ['now', (p) => [p.dx, p.dy], { pinout: 2 }]]) {
    const wires = moved.map((p, i) => {
      let [x, y] = place(p);
      for (let k = 0; k < rot; k++) [x, y] = [-y, x];
      return { id: `w${i}`, points: [[100 + x, 100 + y].map((v) => Math.round(v * 100) / 100), [400 + i, 400]] };
    });
    const m = normalizeCircuit({ parts: [{ id: 'F1', type: TYPE, x: 100, y: 100, ...(rot ? { rot } : {}), ...more }], wires }), nets = circuitNets(m).nets;
    moved.forEach((p, i) => assert.ok(nets.find((n) => n.wires.includes(`w${i}`)).pins.some((q) => q.name === p.name && q.n === p.n), `${what}, turned ${rot}: ${p.name}`));
    assert.deepEqual(normalizeCircuit(m), m);
  }
});
