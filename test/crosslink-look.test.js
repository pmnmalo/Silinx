// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The CrossLink-NX Evaluation Board as Lattice's guide FPGA-EB-02028 1.7 has it (#10762, Figures 1.1 and 1.3): its size, its parts'
// order along and across it; a circuit saved before keeps its wires on the board's own I/O, its part marked `pinout` or not.
import '../scripts/web-import-hooks.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BOARD_ART } from '../core/circuit-boards.js';
import { PARTS } from '../core/circuit-parts.js';
import { normalizeCircuit } from '../core/circuit.js';
import { circuitNets } from '../core/circuit-net.js';
import { checkCircuit } from '../core/circuit-check.js';
import { findBoard } from '../server/devices.js';

const { crosslinkNxEvnArt, crosslinkNxEvnPlaces } = await import('../web/js/emulator-crosslink-nx-evn.js');
const B = findBoard('crosslink-nx-evn'), A = BOARD_ART['crosslink-nx-evn'], art = crosslinkNxEvnArt(B), places = crosslinkNxEvnPlaces(B);
const at = (t) => { const m = [...art.matchAll(/<text x="([\d.]+)" y="([\d.]+)"[^>]*>([^<]+)</g)].filter((x) => x[3] === t); assert.equal(m.length, 1, t); return [+m[0][1], +m[0][2]]; };
const of = (kind) => places.filter((q) => q.kind === kind);

test('#10762 its PCB about 149 x 99 mm, by its header\'s 0.1 inch; no maker\'s name on it (#8956)', () => {
  const mm = A.pitch / 2.54, [, w, h] = /<rect x="2" y="2" width="(\d+)" height="(\d+)"/.exec(art);
  assert.ok(Math.abs((+w + 4) / mm - 149) < 1 && Math.abs((+h + 4) / mm - 99) < 1, `${w} x ${h}`);
  assert.doesNotMatch(art, />[^<]*lattice/i);
});

test('#10762 its parts where they are: the LEDs D16 to D3 left to right over the buttons, SW1 beside JP5\'s first half, the prototype area under it', () => {
  const leds = of('led').sort((a, b) => a.x - b.x), sws = of('sw').sort((a, b) => a.x - b.x), btns = of('btn').sort((a, b) => a.x - b.x);
  assert.deepEqual(leds.map((q) => q.k), [13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0]);
  assert.deepEqual(sws.map((q) => q.k), [0, 1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(btns.map((q) => q.k), [2, 0, 1], 'GSRN, PB0, PB1');
  assert.ok(btns.every((q) => q.look === 'blue' && q.y > leds[0].y + leds[0].h && q.y - leds[0].y < 4 * 7), 'right under the LEDs');
  const row = (y) => (y - A.pin1[1]) / A.pitch;   // (JP5's row at y)
  assert.ok(sws.every((q) => row(q.y) > 0 && row(q.y + q.h) < 10 && q.x < leds[0].x));
  // (the power LEDs a column, the status LEDs one right of it)
  const col = (ts) => { const p = ts.map(at); assert.ok(p.every(([x], i) => x === p[0][0] && (!i || p[i][1] > p[i - 1][1])), ts.join()); return p[0][0]; };
  assert.ok(col(['5V', '2.8V', '1.8VL', '1.2V', '1.0V', '1.0VL']) < col(['ACT', 'INITN', 'DONE']));
  assert.ok(at('PROTOTYPE AREA')[1] > at('DEMO SW')[1] && at('J26')[0] > at('J27')[0] && at('J27')[1] > at('J26')[1] && at('POT')[1] > at('J19')[1]);
});

test('#10762 a circuit saved before: a wire on the clock, each LED, switch and button still on it, its part marked `pinout` (its Pmods\' pins moved first) or not, turned or not', () => {
  const pins = PARTS['fpga-crosslink-nx-evn'].pins.filter((q) => q.onboard);
  assert.equal(pins.length, 26);
  assert.ok(pins.every((q) => q.moved && !q.marked));
  for (const more of [{}, { pinout: 2 }]) for (const rot of [0, 1, 2, 3]) {
    const wires = pins.map((q, i) => {
      let [x, y] = q.moved;
      for (let k = 0; k < rot; k++) [x, y] = [-y, x];
      return { id: `w${i}`, points: [[100 + x, 100 + y].map((v) => Math.round(v * 100) / 100), [400 + i, 400]] };
    });
    const m = normalizeCircuit({ parts: [{ id: 'F1', type: 'fpga-crosslink-nx-evn', x: 100, y: 100, ...(rot ? { rot } : {}), ...more }], wires }), nets = circuitNets(m).nets;
    assert.deepEqual(wires.map((w) => nets.find((n) => n.wires.includes(w.id)).pins.map((q) => q.name).join()), pins.map((q) => q.name), `turned ${rot}`);
    assert.deepEqual(normalizeCircuit(m), m);
    assert.deepEqual(checkCircuit(m).map((d) => d.message), wires.map((_, i) => `The wire w${i}'s end (${400 + i},400) joins nothing`));
  }
});
