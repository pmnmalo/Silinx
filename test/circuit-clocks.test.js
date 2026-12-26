// The clock sources of a circuit that keeps time (#11090, core/circuit-clocks.js): flipped at their own instants of the
// simulated time, so that an oscilloscope reads their frequency whatever the page's pace; two clocks together; none; a
// run's messages; a circuit run by hand (its clock set) as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeCircuit } from '../core/circuit.js';
import { createCircuitSim, runMessages } from '../core/circuit-sim.js';
import { createScopeRecorder } from '../core/circuit-scope.js';
import { measureText } from '../core/scope.js';
import { advanceClocked, clocksOf } from '../core/circuit-clocks.js';

// a clock on an oscilloscope's CH1, another on its CH2
const bench = (hz1, hz2, tdiv) => normalizeCircuit({ format: 'silinx-circuit', version: 1, name: 'clk', lang: 'vhdl',
  parts: [{ id: 'CK1', type: 'clock', x: 0, y: 0, hz: hz1 }, { id: 'CK2', type: 'clock', x: 0, y: 10, hz: hz2 }, { id: 'OSC1', type: 'oscilloscope', x: 20, y: 30, tdiv, level: 2.5 }],
  wires: [{ id: 'w1', points: [[20, 30], [0, 0]] }, { id: 'w2', points: [[21, 30], [0, 10]] }] });

// `seconds` of it, moved on as a page does: `pace()` ms of real time from one timer's call to the next, a tenth of a
// second at a time at most
function paced(m, seconds, pace) {
  const rec = createScopeRecorder(m), said = [];
  let sim = null;
  sim = createCircuitSim(m, { onUpdate: (t) => sim && rec.sample(sim, t) });
  rec.sample(sim, sim.time);
  sim.run();
  const clocks = clocksOf(m.parts, 0);
  while (sim.time < seconds * 1e9) advanceClocked(sim, clocks, Math.min(1e8, pace() * 1e6), (r) => said.push(...runMessages(sim, r)));
  const osc = m.parts.find((p) => p.type === 'oscilloscope'), s = rec.screen(osc.id, osc, sim.time * 1e-9);
  return { said, sim, trace: rec.scopes[0].ch.map((c) => c.t.filter((t) => t <= seconds)), read: s.m.map((x) => { const t = measureText(x); return `f ${t.frequency} T ${t.period} D ${t.duty} Vpp ${t.vpp}`; }) };
}

test('#11090 a 50 Hz clock reads 50 Hz on the oscilloscope whatever the page\'s pace, from 1 ms to 300 ms a call; no warnings', () => {
  const m = bench(50, 10, 0.05), want = ['f 50 Hz T 20 ms D 50 % Vpp 5 V', 'f 10 Hz T 100 ms D 50 % Vpp 5 V'];
  const first = paced(m, 2, () => 10);
  assert.deepEqual(first.read, want);
  assert.deepEqual(first.said, []);
  assert.equal(first.trace[0].length, 201, '2 s: its level at the start, then a flip each 10 ms');
  let k = 0;
  for (const [what, pace] of [['1 ms', () => 1], ['11 ms', () => 11], ['15 ms', () => 15], ['33 ms', () => 33], ['300 ms, a tenth of a second at a time', () => 300], ['uneven', () => [3, 47, 10.7, 180, 0.4][k++ % 5]]]) {
    const r = paced(m, 2, pace);
    assert.deepEqual(r.read, want, what);
    assert.deepEqual(r.said, [], what);
    for (const c of [0, 1]) { assert.equal(r.trace[c].length, first.trace[c].length, what); r.trace[c].forEach((t, i) => assert.ok(Math.abs(t - first.trace[c][i]) < 1e-9, `${what}: CH${c + 1}'s flip ${i} at ${t} s`)); }
  }
});

test('#11090 the clocks of the same instant flip together, the circuit run once; none: the time alone moved on', () => {
  const log = [];
  const sim = { time: 0, at: { A: false, B: false }, inputs() { return this.at; }, set(id, v) { this.at = { ...this.at, [id]: v }; log.push(`${id} ${v} ${this.time / 1e6}`); }, advance(ns) { this.time += ns; }, run() { log.push('run'); return { time: this.time }; } };
  const clocks = clocksOf([{ id: 'A', type: 'clock', hz: 50 }, { id: 'R1', type: 'resistor' }, { id: 'B', type: 'clock', hz: 25 }, { id: 'C', type: 'clock' }]);
  assert.deepEqual(clocks, [{ id: 'A', half: 1e7, at: 1e7 }, { id: 'B', half: 2e7, at: 2e7 }, { id: 'C', half: 5e8, at: 5e8 }], 'a clock with no frequency saved: 1 Hz');
  const ran = [];
  advanceClocked(sim, clocks, 25e6, (r) => ran.push(r.time));
  assert.deepEqual(log, ['A true 10', 'run', 'A false 20', 'B true 20', 'run']);
  assert.deepEqual([ran, sim.time], [[1e7, 2e7], 25e6]);
  advanceClocked(sim, clocks, 5e6);
  assert.deepEqual([log.slice(5), sim.time], [['A true 30', 'run'], 3e7], 'an instant at the end of a call is of that call');
  advanceClocked(sim, [], 7e6, () => assert.fail('no clock, no run'));
  assert.equal(sim.time, 37e6);
  assert.deepEqual(clocksOf([{ id: 'A', type: 'clock', hz: 0.1 }], 3e9), [{ id: 'A', half: 5e9, at: 8e9 }], 'from the time it starts at');
});
