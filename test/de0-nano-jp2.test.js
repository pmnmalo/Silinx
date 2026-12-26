// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The DE0-Nano's header JP2, GPIO 1 (#10730): its pin 1 at the right end of its inner row, by Terasic's user manual V2.3, Figure
// 3-9, in the part and in the drawing; a circuit saved before keeps its wires on its pins
import '../scripts/web-import-hooks.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeCircuit } from '../core/circuit.js';
import { circuitNets } from '../core/circuit-net.js';
import { PARTS } from '../core/circuit-parts.js';
import { BOARD_ART } from '../core/circuit-boards.js';

const { de0NanoArt } = await import('../web/js/emulator-de0-nano.js');

const TYPE = 'fpga-de0-nano', X = 40, Y = 40;
const byName = (conn, no) => PARTS[TYPE].pins.find((p) => p.conn === conn && p.no === no);
const turned = ([x, y], rot) => { for (let k = 0; k < rot; k++) [x, y] = [-y, x]; return [x + 0, y + 0]; };
const RIGHT = 19, INNER = 16, OUTER = 17;
// pin n's hole on the real board, and the one it had before
const now = (n) => [RIGHT - ((n - 1) >> 1), n % 2 ? INNER : OUTER], before = (n) => [(n - 1) >> 1, n % 2 ? INNER : OUTER];

test('#10730 JP2\'s 40 pins from the right end, the odd ones on the inner row; its supplies; JP1 as it was', () => {
  const jp2 = PARTS[TYPE].pins.filter((p) => p.conn === 'JP2');
  assert.deepEqual(jp2.map((p) => p.no), Array.from({ length: 40 }, (_, i) => i + 1));
  for (const p of jp2) assert.deepEqual([p.dx, p.dy, p.was], [...now(p.no), before(p.no)], `JP2_${p.no}`);
  // (Figure 3-8: GPIO_1_IN0 at 1, GPIO_10 at 2; 5V at 11, 3V3 at 29, GND at 12 and 30)
  assert.deepEqual([1, 2, 11, 12, 29, 30, 40].map((n) => byName('JP2', n)).map((p) => p.loc ?? p.name), ['PIN_T9', 'PIN_F13', '5V', 'GND', '3V3', 'GND', 'PIN_J14']);
  assert.deepEqual([1, 2, 39, 40].map((n) => byName('JP1', n)).map((p) => [p.dx, p.dy, p.was]), [[0, 0, undefined], [0, -1, undefined], [19, 0, undefined], [19, -1, undefined]]);
});

test('#10730 the drawing\'s "1" at JP2\'s right end, at JP1\'s left one', () => {
  const { pitch, pin1 } = BOARD_ART['de0-nano'];
  const ones = [...de0NanoArt().matchAll(/<text x="([\d.]+)" y="([\d.]+)"[^>]*>1</g)].map((m) => [(Number(m[1]) - pin1[0]) / pitch, Number(m[2])]);
  assert.ok(ones.some(([x, y]) => Math.abs(x - RIGHT) < 0.01 && y > 500), `JP2: ${JSON.stringify(ones)}`);
  assert.ok(!ones.some(([x, y]) => Math.abs(x) < 0.01 && y > 500), 'none at its left end');
  assert.ok(ones.some(([x, y]) => Math.abs(x) < 0.01 && y < 100), 'JP1');
});

test('#10730 a circuit saved before: a wire on each pin of JP2 stays on that pin, the board turned or not; one saved now is left alone', () => {
  const pins = Array.from({ length: 40 }, (_, i) => i + 1);
  for (const rot of [0, 1, 2, 3]) {
    const bench = (place, more) => normalizeCircuit({ parts: [{ id: 'F1', type: TYPE, x: X, y: Y, ...(rot ? { rot } : {}), ...more }],
      wires: pins.map((n) => { const [x, y] = turned(place(n), rot); return { id: `w${n}`, points: [[X + x, Y + y], [200 + n, 200]] }; }) });
    const nowAt = pins.map((n) => { const [x, y] = turned(now(n), rot); return [X + x, Y + y]; });
    for (const [what, m] of [['before', bench(before, {})], ['now', bench(now, { pinout: 2 })]]) {
      assert.deepEqual(m.wires.map((w) => w.points[0]), nowAt, `${what}, turned ${rot}`);
      const nets = circuitNets(m).nets;
      for (const n of [1, 2, 20, 39, 40]) {
        const net = nets.find((q) => q.wires.includes(`w${n}`));
        assert.ok(net.pins.some((p) => p.name === `JP2_${n}`), `${what}, turned ${rot}: JP2_${n}`);
      }
    }
    // (read again, nothing moves)
    const once = bench(before, {});
    assert.deepEqual(normalizeCircuit(JSON.parse(JSON.stringify(once))).wires, once.wires);
  }
});
