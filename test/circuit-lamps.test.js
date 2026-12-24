// What a circuit's lamps show over a time (core/circuit-lamps.js, #10483) and what they cost a bench's run (#10482): an LED
// at the share of the time it was lit; a multiplexed display's digits all seen, each until 25 ms after it was last lit,
// a segment not of a digit dark; no time gone by; the levels read again only when one changed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeCircuit } from '../core/circuit.js';
import { partDef } from '../core/circuit-parts.js';
import { CircuitNode } from '../core/bench-sim-circuit.js';
import { PERSIST_NS } from '../core/circuit-shields.js';

const MS = 1e9;
const SEGS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'DP'];
const pinNo = (type, name) => partDef(type).pins.find((q) => q.name === name).n;

// two common-anode digits and an LED alone, each pin driven from outside
function display() {
  const model = normalizeCircuit({ parts: [{ id: 'DS1', type: 'seg7-ca', x: 10, y: 10 }, { id: 'DS2', type: 'seg7-ca', x: 30, y: 10 }, { id: 'D1', type: 'led', x: 50, y: 10 }], wires: [] });
  const pins = [...['DS1', 'DS2'].flatMap((part) => ['COM', ...SEGS].map((s) => ({ name: `${part}:${s}`, part, n: pinNo('seg7-ca', s) }))),
    { name: 'D1:A', part: 'D1', n: 1 }, { name: 'D1:K', part: 'D1', n: 2 }];
  const node = new CircuitNode({ model, pins });
  const segments = (on) => { for (const part of ['DS1', 'DS2']) for (const s of SEGS) node.setPin(`${part}:${s}`, on.includes(s) ? 0 : 1); };
  const digit = (k) => { node.setPin('DS1:COM', k === 1 ? 1 : 0); node.setPin('DS2:COM', k === 2 ? 1 : 0); };
  digit(0); segments(''); node.setPin('D1:A', 0); node.setPin('D1:K', 0);
  return { node, segments, digit };
}
const text = (states) => SEGS.filter((_, i) => states[i] === 'on').join('');

test('#10483 a multiplexed display: both digits seen in every reading, whichever is lit then', () => {
  const { node, segments, digit } = display();
  let t = 0;
  for (let i = 0; i < 12; i++) {
    digit(0); segments(i % 2 ? 'bc' : 'abged'); digit(i % 2 ? 2 : 1);   // (1 on the second, 2 on the first)
    node.advanceTo(t += MS);
    if (i < 1) { node.shown(); continue; }
    const s = node.shown();
    assert.deepEqual([text(s.leds.DS1), text(s.leds.DS2)], ['abdeg', 'bc'], `reading ${i}`);
    assert.deepEqual([s.glow.DS1[0], s.glow.DS1[2], s.glow.DS2[1]], [1, 0, 1], 'as bright as one always on');
    assert.equal(s.lit.length, 7);
  }
  assert.equal(node.sim.leds().DS1.includes('on'), false, 'the first, dark at that moment');
  assert.deepEqual(node.messages(), []);
});

test('#10483 a digit no longer lit goes dark, 25 ms of the circuit\'s time after it last was', () => {
  const { node, segments, digit } = display();
  segments('bc'); digit(1);
  node.advanceTo(MS);
  assert.equal(text(node.shown().leds.DS1), 'bc');
  digit(0);
  node.advanceTo(MS + PERSIST_NS * 1000);
  assert.equal(text(node.shown().leds.DS1), 'bc');
  node.advanceTo(2 * MS + PERSIST_NS * 1000);
  assert.equal(text(node.shown().leds.DS1), '');
});

test('#10483 an LED: the share of the time it was lit; read again with no time gone by, as it is now', () => {
  const { node } = display();
  let t = 0;
  const pwm = (share) => { for (let i = 0; i < 10; i++) { node.setPin('D1:A', 1); node.advanceTo(t += share * MS); node.setPin('D1:A', 0); node.advanceTo(t += (1 - share) * MS); } return node.shown(); };
  for (const [share, state] of [[0.25, 'off'], [0.75, 'on']]) {
    const s = pwm(share);
    assert.ok(Math.abs(s.glow.D1 - share) < 1e-6, `${s.glow.D1}`);
    assert.equal(s.leds.D1, state);
  }
  assert.deepEqual([node.shown().glow.D1, node.shown().leds.D1], [0, 'off']);
  node.setPin('D1:A', 1);
  assert.deepEqual([node.shown().glow.D1, node.shown().leds.D1], [1, 'on']);
  node.setPin('D1:A', null);
  node.advanceTo(t += MS);
  assert.deepEqual([node.shown().glow.D1, node.shown().leds.D1], [0, node.sim.leds().D1], 'its anode open: dark');
});

test('#10482 a quiet circuit\'s windows read no lamp; a change of a level does, its lamps() still counted', () => {
  const { node } = display();
  node.advanceTo(1e6);
  let reads = 0;
  const { lampStates, outputs } = node.sim;
  node.sim.lampStates = () => { reads++; return lampStates(); };
  node.sim.outputs = () => { reads++; return outputs(); };
  for (let i = 2; i <= 1000; i++) node.advanceTo(i * 1e6);
  assert.equal(reads, 0, '999 windows with nothing changed');
  node.setPin('D1:A', 1); node.advanceTo(1001e6);
  assert.ok(reads > 0 && reads <= 3, `${reads}`);
  assert.deepEqual(node.lamps().D1, { on: true, times: 1 });
});
