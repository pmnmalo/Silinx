// What a processor board on the bench costs at each window of the scheduler (#10560): a window ends every microsecond with a
// GPIO wired, and most change nothing. Counts, not times: a circuit's pins are driven again only when their strength changed;
// a Pico's UART TX pin is looked for only with a bit due; an AVR's output is no pulled pin without its level worked out.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { normalizeCircuit } from '../core/circuit.js';
import { PARTS } from '../core/circuit-parts.js';
import { CircuitNode } from '../core/bench-sim-circuit.js';
import { AvrNode, loadAvr8js } from '../core/bench-sim-avr.js';
import { Rp2040Node, loadRp2040 } from '../core/bench-sim-rp2040.js';
import { avrAssemble } from './avr-asm.mjs';

process.env.SILINX_RP2040_CACHE ??= path.join(os.tmpdir(), 'silinx-rp2040');
before(async () => { await loadAvr8js(); await import('../server/rp2040-firmware.js'); await loadRp2040(['micropython']); });

const WINDOW = 1e6, WINDOWS = 1000;   // (ps: the bench's with a GPIO)
// o[name] counted from now on: a function giving the calls so far
function counted(o, name) {
  const f = o[name];
  let n = 0;
  o[name] = function (...a) { n++; return f.apply(this, a); };
  return () => n;
}
const windows = (node, n = WINDOWS) => { const out = [], t0 = node.now; for (let i = 1; i <= n; i++) out.push(...node.advanceTo(t0 + i * WINDOW)); return out; };

test('a circuit drives a pulled pin again when its strength changes, not at every window', () => {
  const at = (name) => { const q = PARTS['arduino-uno'].pins.find((x) => x.name === name); return { n: q.n, xy: [q.dx, q.dy] }; };
  // the Uno's D2 and a logic switch at 0 on one net, a 7404 to its D3: the level is the stronger one's
  const m = normalizeCircuit({ name: 'c', parts: [{ id: 'A1', type: 'arduino-uno', x: 0, y: 0 }, { id: 'S1', type: 'logic-switch', x: 25, y: -8 }],
    wires: [{ id: 'a', points: [at('D2').xy, [25, -8]] }] });
  const c = new CircuitNode({ model: m, pins: [{ name: 'A1:D2', part: 'A1', n: at('D2').n }] });
  let weak = true;
  c.weakWhile('A1:D2', () => weak);
  c.setPin('A1:D2', 1);
  assert.equal(c.value('A1:D2'), 0, 'the switch\'s 0 wins over a weak 1');
  c.advanceTo(WINDOW);
  const drives = counted(c.sim, 'drive');
  assert.deepEqual(windows(c), []);
  assert.equal(drives(), 0, 'nothing changed: driven at no window');
  weak = false;
  windows(c, 3);
  assert.equal(drives(), 1, 'an input turned an output: driven once');
  assert.match(c.messages().map((x) => x.text).join(), /short circuit/, 'and seen: strong 1 against the switch\'s 0');
  weak = true;
  windows(c, 3);
  assert.equal(drives(), 2);
  assert.equal(c.value('A1:D2'), 0);
});

test('a pin set before its strength is known is weak from the next window on', () => {
  const q = PARTS['arduino-uno'].pins.find((x) => x.name === 'D2');
  const m = normalizeCircuit({ name: 'c', parts: [{ id: 'A1', type: 'arduino-uno', x: 0, y: 0 }, { id: 'S1', type: 'logic-switch', x: 25, y: -8 }], wires: [{ id: 'a', points: [[q.dx, q.dy], [25, -8]] }] });
  const c = new CircuitNode({ model: m, pins: [{ name: 'A1:D2', part: 'A1', n: q.n }] });
  c.setPin('A1:D2', 1);
  c.weakWhile('A1:D2', () => true);
  c.advanceTo(WINDOW);
  assert.equal(c.value('A1:D2'), 0);
});

test('a Pico\'s windows with no UART bit due look for no TX pin', () => {
  const node = new Rp2040Node({ program: { name: 'main.py', data: 'import time\nwhile True:\n    time.sleep_ms(1)\n' } });
  node.advanceTo(WINDOW);
  const asked = counted(node, 'uartOf');
  windows(node);
  // (a few at the pins' own changes while MicroPython starts; it was 30 pins for each UART at every window: 60 000)
  assert.ok(asked() < WINDOWS / 10, `${asked()} times in ${WINDOWS} windows`);
  assert.deepEqual(node.messages(), []);
});

test('an Arduino\'s output is no pulled pin, its level not worked out; an input with its pull-up is one', () => {
  // sbi DDRD, 3: D3 an output; sbi PORTD, 2: D2 an input with its pull-up; then rjmp to itself
  const node = new AvrNode({ firmware: { program: avrAssemble(['sbi 0x0a, 3', 'sbi 0x0b, 2', 'end:', 'rjmp end']) }, bootloader: false });
  node.advanceTo(100e9);   // (past its reset's delay)
  const levels = counted(node, 'driven');
  assert.equal(node.pulled('D3'), false);
  assert.equal(levels(), 0);
  assert.equal(node.pulled('D2'), true);
});
