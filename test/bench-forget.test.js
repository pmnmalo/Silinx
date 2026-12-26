// Try it's run keeps a bounded number of each link's changes (#10577, core/bench-sim.js forget): the last ones, the others
// counted; a UART link's bytes the same whenever they are dropped between two reports; the links named kept whole; a
// Simulate run, which never asks it, keeps them all.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AdapterNode, ContractNode, NodeEngine } from '../core/bench-contract.js';
import { TerminalNode } from '../core/bench-sim-terminal.js';
import { SystemSim } from '../core/bench-sim.js';
import { decodeUart, linkTraffic } from '../core/bench-decode.js';
import { hostSystemRun } from '../core/bench-host.js';
import { systemPlan } from '../core/bench-build.js';
import { normalizeSystem } from '../core/bench-doc.js';
import { loadAvr8js } from '../core/bench-sim-avr.js';
import { avrAssemble, intelHex } from './avr-asm.mjs';

await loadAvr8js();

// a node whose output `pin` changes at the times of `changes` ([t, value, …], ps)
const source = (pin, changes) => {
  let k = 0;
  return { outputs: [pin], inputs: [], lookahead: 0, finished: null, nextEventTime: () => changes[k] ?? Infinity, messages: () => [], value: () => 1, setPin() {},
    advanceTo(end) { const out = []; for (; k < changes.length && changes[k] <= end; k += 2) out.push({ t: changes[k], pin, value: changes[k + 1] }); return out; } };
};
const sink = () => ({ outputs: [], inputs: ['x', 'y', 'rx'], lookahead: 0, finished: null, got: 0, nextEventTime: () => Infinity, messages: () => [], value: () => null, setPin() { this.got++; }, advanceTo: () => [] });
const toggles = (n) => Array.from({ length: n }, (_, i) => [(i + 1) * 1e6, i % 2]).flat();

test('#10577 a link that never rests: its last changes kept, at most twice as many as asked, all of them counted; one left out kept whole', () => {
  const sim = new SystemSim(), KEEP = 100, N = 5000;
  sim.addNode('a', source('p', toggles(N))); sim.addNode('b', source('p', toggles(N))); const to = sink(); sim.addNode('c', to);
  sim.link({ from: 'a.p', to: 'c.x', name: 'one' }); sim.link({ from: 'b.p', to: 'c.y', name: 'bus' });
  const one = sim.links.get('one'), bus = sim.links.get('bus');
  let most = 0;
  for (let t = 50e6; t <= N * 1e6 + 50e6; t += 50e6) { sim.run(t); sim.forget(KEEP, new Set(['bus'])); most = Math.max(most, one.sent.length, one.trace.length); }
  assert.ok(most <= 4 * KEEP, `${most / 2} changes kept at most`);
  assert.equal(bus.dropped, 0);
  assert.equal(bus.sent.length / 2, N + 1, 'the level at the start and every change');
  assert.deepEqual(one.sent, bus.sent.slice(-one.sent.length), 'the last ones');
  assert.deepEqual(one.trace, bus.trace.slice(-one.trace.length), 'at the other end too');
  assert.deepEqual(linkTraffic(sim).map((l) => l.changes), [N + 1, N + 1], 'counted all');
});

test('#10577 a UART link: its bytes the same with its changes dropped after each report, a frame under way across them', () => {
  const bit = Math.round(1e12 / 9600), text = Array.from({ length: 300 }, (_, i) => (i * 37) & 0xff), ch = [];
  let level = 1, t = bit;
  const at = (v) => { if (v !== level) { ch.push(t, v); level = v; } t += bit; };
  for (const b of text) { at(0); for (let i = 0; i < 8; i++) at((b >> i) & 1); at(1); }
  const runs = [5, null].map((keep) => {
    const sim = new SystemSim(), since = new Map(), got = [];
    let tail = [];
    sim.addNode('a', source('tx', ch)); sim.addNode('b', sink()); sim.link({ from: 'a.tx', to: 'b.rx', name: 'u', kind: 'uart', baud: 9600 });
    // (reports at times that fall inside the frames)
    for (let end = 3.3 * bit; end < t + 20 * bit; end += 7.7 * bit) {
      sim.run(Math.round(end));
      const [l] = linkTraffic(sim, { since });
      got.push(...l.bytes); tail = l.tail; assert.deepEqual(l.warnings, []);
      // (a decoder made after some were dropped: from the first one kept)
      const [late] = linkTraffic(sim, { since: new Map() });
      assert.deepEqual([...late.bytes, ...late.tail], decodeUart(sim.links.get('u').sent, { baud: 9600, end: sim.now }));
      if (keep) sim.forget(keep);
    }
    return { got: [...got, ...tail], dropped: sim.links.get('u').dropped };
  });
  assert.ok(runs[0].dropped > 0 && runs[1].dropped === 0);
  assert.deepEqual(runs[0].got.map((b) => b.byte), text);
  assert.deepEqual(runs[0].got, runs[1].got, 'their times too');
});

test('#10577 a node\'s inputs not kept once told: none in memory, its state said not to be saved', () => {
  const make = () => new TerminalNode({ baud: 9600 });
  for (const [node, given] of [[new AdapterNode({ make }), (n) => n.log], [new NodeEngine(new ContractNode({ make })), (n) => n.node.events]]) {
    const it = node.node ?? node;
    const type = () => { for (let i = 0; i < 4; i++) { node.setPin('rx', i % 2); node.advanceTo(node.now + 1e6); } };
    type();
    it.save();
    assert.equal(given(node).length, 4);
    it.unkept(); type();
    assert.deepEqual([given(node).length, it.unsaved], [0, 'the device\'s state cannot be saved: its inputs are not kept in this run']);
    assert.throws(() => it.save(), /its inputs are not kept in this run/);
  }
});

test('#10577 the page\'s run: asked after each run of Try it, never by Simulate', async () => {
  const system = normalizeSystem({ format: 'silinx-system', version: 2, name: 's', nodes: [{ id: 'uno', kind: 'mcu', board: 'arduino-uno', firmware: 'l.hex', interfaces: [] }], links: [] });
  const inputs = { plan: systemPlan(system, { ports: {} }), netlists: {}, firmware: { uno: { name: 'l.hex', data: intelHex(avrAssemble(['loop:', 'rjmp loop'])) } } };
  const asked = [], { forget } = SystemSim.prototype, told = [], { unkept } = AdapterNode.prototype;
  AdapterNode.prototype.unkept = function () { told.push(1); return unkept.call(this); };
  SystemSim.prototype.forget = function (...a) { asked.push(a); return forget.apply(this, a); };
  try {
    for (const emulate of [false, true]) {
      const { port1, port2 } = new MessageChannel(), got = [];
      let nodes = 0;
      hostSystemRun(port2);
      port1.onmessage = (e) => got.push(e.data);
      const next = async () => { while (!got.length) await new Promise((ok) => { setTimeout(ok, 5); }); return got.shift(); };
      try {
        port1.postMessage({ type: 'init', system, inputs, emulate });
        const ready = await next();
        assert.equal(ready.type, 'ready');
        nodes = ready.nodes.length;
        for (const id of [1, 2]) { port1.postMessage({ type: 'run', id, until: id * 1e6 }); assert.equal((await next()).type, 'state'); }
      } finally { port1.close(); }
      assert.equal(asked.length, emulate ? 2 : 0, emulate ? 'Try it' : 'Simulate');
      assert.equal(told.length, emulate ? nodes : 0, 'each node\'s inputs');
    }
    assert.ok(asked.every(([keep, except]) => keep === 50_000 && except instanceof Set));
  } finally { SystemSim.prototype.forget = forget; AdapterNode.prototype.unkept = unkept; }
});
