// The bench's real-time boundary (#5501, #9248: core/bench-realtime.js), on a wall clock of the test's own (nothing waits):
// the bench waits for it when ahead; behind, its lag measured, what is over the limit lost and said; a stop not counted;
// an external device's bytes both ways through the scheduler at its baud, its source asked to stop, bytes lost said, its
// end said, the bench going on; its contract, its state not saved.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SystemSim } from '../core/bench-sim.js';
import { TerminalNode } from '../core/bench-sim-terminal.js';
import { contractProblems } from '../core/bench-contract.js';
import { EXTERNAL_FIDELITY, EXTERNAL_REFUSAL, ExternalNode, RealTimeClock, externalContract } from '../core/bench-realtime.js';

const MS = 1e9;
// a wall clock that goes on only when it is waited for, or by hand
function wall(o = {}) {
  const w = { ms: 1000, waits: [] };
  w.clock = new RealTimeClock({ now: () => w.ms, wait: async ms => { w.waits.push(ms); w.ms += ms; }, ...o });
  return w;
}
const near = (a, b, d = 1e-6) => assert.ok(Math.abs(a - b) <= d, `${a}, not ${b}`);
const bytes = s => new TextEncoder().encode(s);

// a bench of a terminal and an external device cabled both ways; outside: what its channel got
function bench({ baud = 9600, channel = {}, w = wall() } = {}) {
  const sim = new SystemSim(), outside = [], pc = new TerminalNode({ baud });
  const node = externalContract({ baud, clock: w.clock, volts: 3.3, channel: { write: b => { assert.ok(b instanceof Uint8Array); outside.push(...b); }, ...channel } });
  sim.addNode('pc', pc);
  sim.addNode('board', node);
  sim.link({ from: 'pc.tx', to: 'board.rx', kind: 'uart', baud });
  sim.link({ from: 'board.tx', to: 'pc.rx', kind: 'uart', baud });
  return { sim, pc, node, w, outside, text: () => String.fromCharCode(...pc.received.map(b => b.byte)) };
}

test('the clock: the bench waits when it is ahead, not for less than a timer\'s precision; its waiting counted', async () => {
  const w = wall(), { clock, waits } = w;
  await clock.reach(10 * MS);
  assert.deepEqual(waits, [10]);
  await clock.reach(11 * MS);   // (1 ms ahead: none)
  assert.deepEqual(waits, [10]);
  await clock.reach(20 * MS);
  assert.deepEqual(waits, [10, 10]);
  assert.equal(clock.waitedMs, 20);
  assert.deepEqual(clock.lag, { nowMs: 0, lostMs: 0, maxMs: 0 });
  assert.deepEqual(clock.messages(), []);
  assert.equal(w.ms, 1020);
});

test('the clock: a bench behind catches up on what is under the limit, loses what is over it, once', async () => {
  const w = wall();
  await w.clock.reach(0);
  w.ms += 60;
  await w.clock.reach(10 * MS);   // (50 ms behind: caught up on)
  near(w.clock.lag.nowMs, 50);
  await w.clock.reach(60 * MS);
  assert.deepEqual(w.clock.lag, { nowMs: 0, lostMs: 0, maxMs: 50 });
  w.ms += 5000;
  await w.clock.reach(60 * MS);
  assert.deepEqual(w.clock.lag, { nowMs: 100, lostMs: 4900, maxMs: 5000 });
  assert.deepEqual(w.clock.messages(), [{ kind: 'warning', time: 60 * MS, text: 'the bench is slower than real time: 4.9 s behind the device outside it so far' }]);
  // (then 100 ms to catch up on, and it waits again)
  await w.clock.reach(160 * MS);
  assert.deepEqual(w.clock.lag, { nowMs: 0, lostMs: 4900, maxMs: 5000 });
  const n = w.waits.length;
  await w.clock.reach(170 * MS);
  assert.deepEqual(w.waits.slice(n), [10]);
  assert.deepEqual(w.clock.messages(), []);
  assert.throws(() => new RealTimeClock({ maxLagMs: 0 }), { message: 'the most a bench catches up on: a time above 0 (ms)' });
});

test('the clock: a stop held is not counted, also one during a wait', async () => {
  const w = wall();
  await w.clock.reach(10 * MS);
  w.clock.hold();
  w.ms += 60000;
  await w.clock.reach(20 * MS);
  assert.equal(w.waits.at(-1), 10);
  assert.deepEqual(w.clock.lag, { nowMs: 0, lostMs: 0, maxMs: 0 });
  const h = wall({ wait: async ms => { h.clock.hold(); h.ms += ms + 60000; } });
  await h.clock.reach(10 * MS);
  assert.deepEqual(h.clock.lag, { nowMs: 0, lostMs: 0, maxMs: 0 });
});

test('a bench slower than real time: said once 0.1 s is lost, then each time the loss has doubled', async () => {
  const w = wall(), { sim } = bench({ w });
  // (a device whose engine takes three times its time)
  sim.addNode('slow', { now: 0, inputs: [], outputs: [], finished: null, advanceTo(t) { w.ms += 3 * (t - this.now) / MS; this.now = t; return []; }, value: () => null, nextEventTime: () => Infinity, messages: () => [] });
  await sim.runAsync(1000 * MS);
  near(w.clock.lag.lostMs, 1900, 5);
  near(w.clock.lag.nowMs, 100, 1);
  assert.deepEqual(sim.messages('warning'), ['0.1', '0.2', '0.4', '0.8', '1.6'].map(s => `board: the bench is slower than real time: ${s} s behind the device outside it so far`));
  assert.ok(w.waits.length > 100 && w.waits.every(ms => ms === 0));   // (the event loop's turns, for the outside's bytes)
});

test('its bytes both ways through the scheduler, in real time, no warning', async () => {
  const b = bench();
  b.pc.send(bytes('hi'));
  b.node.engine.receive(bytes('ok'));
  await b.sim.runAsync(5 * MS);
  assert.equal(String.fromCharCode(...b.outside), 'hi');
  assert.equal(b.text(), 'ok');
  b.node.engine.receive(bytes('\0\xff'));
  await b.sim.runAsync(20 * MS);
  assert.deepEqual(b.pc.received.slice(2).map(x => [x.byte, x.error]), [...bytes('\0\xff')].map(x => [x, null]));
  assert.ok(b.pc.received[2].t >= 5 * MS);   // (at the time they came, not before)
  near(b.w.ms, 1020, 2);
  assert.deepEqual(b.sim.log, []);
  assert.throws(() => b.sim.run(30 * MS), { message: 'this system has a node that runs asynchronously: runAsync' });
});

test('a source faster than its baud: asked to stop, then to go on, nothing lost; one that cannot stop: what is lost said once', async () => {
  const flow = [], b = bench({ baud: 1e6, channel: { flow: on => flow.push(on) } });
  const sent = Uint8Array.from({ length: 5000 }, (_, i) => i % 251);
  b.node.engine.receive(sent.subarray(0, 4000));
  assert.deepEqual(flow, []);
  b.node.engine.receive(sent.subarray(4000));
  assert.deepEqual(flow, [false]);
  await b.sim.runAsync(60 * MS);
  assert.deepEqual(flow, [false, true]);
  assert.deepEqual(b.pc.received.map(x => x.byte), [...sent]);
  assert.deepEqual(b.sim.log, []);
  const f = bench();
  f.node.engine.receive(new Uint8Array(300000));
  f.node.engine.receive(new Uint8Array(10));
  assert.equal(f.node.engine.lost, 300010 - 262144);
  await f.sim.runAsync(1 * MS);
  assert.deepEqual(f.sim.log, [{ node: 'board', kind: 'warning', time: 0, text: 'it sends faster than 9600 baud: bytes lost' }]);
});

test('an outside that reads nothing: its lost bytes said once; its own time held at a stop, on again with the bench', async () => {
  const calls = [], b = bench({ channel: { write: () => false, hold: on => calls.push(on) } });
  b.pc.send(bytes('hello'));
  await b.sim.runAsync(10 * MS);
  assert.equal(b.node.engine.unread, 5);
  assert.deepEqual(b.sim.log.map(m => [m.node, m.kind, m.text]), [['board', 'warning', 'it does not read what it is sent: bytes lost']]);
  assert.deepEqual(calls, []);
  b.node.engine.hold();
  b.node.engine.hold();
  assert.deepEqual(calls, [true]);
  b.w.ms += 60000;
  await b.sim.runAsync(20 * MS);
  assert.deepEqual(calls, [true, false]);
  assert.equal(b.node.engine.lag.lostMs, 0);
  near(b.node.engine.lag.maxMs, 0);   // (the minute's stop not counted)
});

test('its outside gone: an error once, nothing more to it or from it, the bench on; disposed: its channel closed', async () => {
  let closed = 0;
  const b = bench({ channel: { close: () => { closed++; } } });
  await b.sim.runAsync(1 * MS);
  b.node.engine.end('unplugged');
  b.node.engine.end('again');
  b.node.engine.receive(bytes('x'));
  b.pc.send(bytes('hi'));
  const r = await b.sim.runAsync(10 * MS);
  assert.equal(r.finished, null);
  assert.deepEqual([b.outside, b.pc.received], [[], []]);
  assert.deepEqual(b.sim.log, [{ node: 'board', kind: 'error', time: 1 * MS, text: 'no longer connected: unplugged' }]);
  b.node.dispose();
  assert.equal(closed, 1);
});

test('its contract: its ports at their level, its notes, its state refused; its channel and its clock needed', async () => {
  const { node } = bench();
  assert.deepEqual(contractProblems(node), []);
  assert.deepEqual(node.ports.map(p => [p.name, p.dir, p.volts]), [['tx', 'out', 3.3], ['rx', 'in', 3.3]]);
  assert.equal(node.fidelity, EXTERNAL_FIDELITY);   // (its own when none is given: a real board of the bench gives [], #5499)
  assert.deepEqual(EXTERNAL_FIDELITY.map(f => f.kind), ['models', 'approximates', 'omits']);
  assert.throws(() => node.save(), { message: EXTERNAL_REFUSAL });
  assert.throws(() => node.restore({ t: 0, log: [] }), { message: EXTERNAL_REFUSAL });
  assert.throws(() => new ExternalNode({ clock: new RealTimeClock() }), { message: 'an external device needs its channel: { write(bytes), close() }' });
  assert.throws(() => new ExternalNode({ channel: { write() {} } }), { message: 'an external device needs the bench\'s real-time clock' });
  await new RealTimeClock().wait(0);   // (the default clock's turn of the event loop)
});

test('#9248 the clock stopped: a wait under way over at once, the run ended with the reason; the next one too', async () => {
  const clock = new RealTimeClock({ now: () => 0, wait: () => new Promise(() => {}) }), why = new Error('cancelled');
  const { sim } = bench({ w: { clock } });
  const run = sim.runAsync(50 * MS);
  setImmediate(() => clock.stop(why));
  await assert.rejects(run, why);
  clock.stop(new Error('later'));
  await assert.rejects(clock.reach(60 * MS), why);
});
