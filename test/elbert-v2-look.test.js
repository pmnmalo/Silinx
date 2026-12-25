// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Elbert V2 as Numato's schematic and dimensions' figure have it (#10721): its size, its headers' pins (pin 1 and which way
// they are numbered), its LEDs' order, its DIP switch's; a circuit saved before keeps its wires on their pins.
import '../scripts/web-import-hooks.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BOARD_ART } from '../core/circuit-boards.js';
import { PARTS } from '../core/circuit-parts.js';
import { normalizeCircuit } from '../core/circuit.js';
import { circuitNets } from '../core/circuit-net.js';
import { checkCircuit } from '../core/circuit-check.js';
import { boardIoPoints } from '../core/board-io-table.js';
import { findBoard } from '../server/devices.js';

const { elbertV2Places } = await import('../web/js/emulator-elbert-v2.js');
const B = findBoard('elbert-v2'), A = BOARD_ART['elbert-v2'], io = boardIoPoints('elbert-v2');
const loc = (res, k) => B.resources.find((r) => r.name === res).pins[k];

test('#10721 the Elbert V2 122 x 86 mm, its headers to its scale', () => {
  const mm = A.pitch / 2.54;   // (its 0.1 inch)
  assert.ok(Math.abs(A.w / mm - 122) < 0.1 && Math.abs(A.h / mm - 86) < 0.1, `${A.w / mm} x ${A.h / mm}`);
});

test('#10721 its headers: P1, P2, P4 and P6 with pin 1 upper right, 2 under it, 8 the last signal to the left; P5 with pin 1 lower left, 2 over it', () => {
  // (Numato's tables: each header's pins 1 to 8, the FPGA's; the figure's rows, left to right, from pins 7 and 8 on, P5's from 1 and 2)
  const TABLE = { io_p1: 'P31 P32 P28 P30 P27 P29 P24 P25', io_p6: 'P19 P21 P18 P20 P15 P16 P12 P13', io_p2: 'P10 P11 P7 P8 P3 P5 P4 P6', io_p4: 'P141 P143 P138 P139 P134 P135 P130 P132', io_p5: 'P125 P123 P127 P126 P131 P91 P142 P140' };
  const rows = (names) => {
    const at = names.flatMap((n) => B.resources.find((r) => r.name === n).pins.map((p, k) => [p, ...io[`${n} ${k}`]])), ys = [...new Set(at.map((p) => p[2]))].sort((a, b) => a - b);
    return ys.map((y) => at.filter((p) => p[2] === y).sort((a, b) => a[1] - b[1]).map(([p]) => p));
  };
  for (const [name, t] of Object.entries(TABLE)) {
    const pins = t.split(' '), odd = pins.filter((_, i) => i % 2 === 0), even = pins.filter((_, i) => i % 2);
    assert.deepEqual(rows(name === 'io_p5' ? ['io_p5', 'io_p5_in'] : [name]), name === 'io_p5' ? [even, odd] : [[...odd].reverse(), [...even].reverse()], name);
  }
});

test('#10721 its LEDs by the schematic: led<0> (P46) D8, the leftmost, led<7> (P55) D1; DPSwitch0 (P70) the DIP switch\'s top one', () => {
  const p = elbertV2Places(B), leds = p.filter((q) => q.kind === 'led').sort((a, b) => a.x - b.x), silk = (x) => p.find((q) => q.kind === 'silk' && /^D\d$/.test(q.text) && q.x === x).text;
  assert.deepEqual(leds.map((q) => [silk(q.x), loc('led', q.k)]), [['D8', 'P46'], ['D7', 'P47'], ['D6', 'P48'], ['D5', 'P49'], ['D4', 'P50'], ['D3', 'P51'], ['D2', 'P54'], ['D1', 'P55']]);
  assert.deepEqual(p.filter((q) => q.kind === 'sw').sort((a, b) => a.y - b.y).map((q) => loc('dip', q.k)), ['P70', 'P69', 'P68', 'P64', 'P63', 'P60', 'P59', 'P58']);
});

test('#10721 a circuit saved before: a wire on each of the board\'s I/O still on it, the board turned or not; read again, the same; no warnings but the wires\' loose ends', () => {
  const pins = PARTS['fpga-elbert-v2'].pins.filter((q) => q.onboard);
  assert.equal(pins.length, 86);
  // (some of the places before, by hand: the drawing's point by its 22 pixels a pitch)
  const before = (n) => pins.find((q) => q.name === n).moved;
  assert.deepEqual([before('LED0'), before('LED7')], [[764, 428], [547, 428]].map(([x, y]) => [x / 22, y / 22].map((v) => Math.round(v * 100) / 100)));
  for (const rot of [0, 1, 2, 3]) {
    const wires = pins.map((q, i) => {
      let [x, y] = q.moved;
      for (let k = 0; k < rot; k++) [x, y] = [-y, x];
      return { id: `w${i}`, points: [[100 + x, 100 + y].map((v) => Math.round(v * 100) / 100), [400 + i, 400]] };
    });
    const m = normalizeCircuit({ parts: [{ id: 'F1', type: 'fpga-elbert-v2', x: 100, y: 100, ...(rot ? { rot } : {}) }], wires }), nets = circuitNets(m).nets;
    assert.deepEqual(wires.map((w) => nets.find((n) => n.wires.includes(w.id)).pins.map((q) => q.name).join()), pins.map((q) => q.name), `turned ${rot}`);
    assert.deepEqual(normalizeCircuit(m), m);
    assert.deepEqual(checkCircuit(m).map((d) => d.message), wires.map((_, i) => `The wire w${i}'s end (${400 + i},400) joins nothing`));
  }
});
