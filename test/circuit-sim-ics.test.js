// An IC's evaluation in a circuit's live simulation (core/circuit-sim-ics.js, moved from createCircuitSim as it was,
// #9237), alone: a gate, an open collector's, a three-state buffer, a table's IC, a flip-flop, a core's three-state
// outputs and a chip's switches, each powered or not, from its inputs' levels to the values it drives.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluateIc } from '../core/circuit-sim-ics.js';
import { PARTS } from '../core/circuit-parts.js';
import { coreModel } from '../core/circuit-live-model.js';

// an IC with each pin's net its number: set({ pin: level }, on) → { pin: value driven }
function ic(type) {
  const d = PARTS[type], levels = [], out = (n) => ({ pin: n }), gates = new Map();
  const x = { part: { id: 'U1', type }, def: d, switches: [], gates: (d.gates || []).map((g) => ({ g, ins: g.ins, en: g.en || [], out: out(g.out) })) };
  if (d.core) x.core = coreModel(d);
  if (d.model || d.seq || d.core) {
    x.ins = d.pins.filter((q) => q.dir === 'in').map((q) => ({ port: q.port, net: q.n }));
    x.outs = d.pins.filter((q) => q.dir === 'out' || q.dir === 'oc').map((q) => ({ port: q.port, oc: q.dir === 'oc', d: out(q.n) }));
  }
  if (d.contacts) { const c = { a: 1, b: 2, on: [[13, '1']] }; x.switches = [c]; gates.set(c, { pin: 'gate' }); }
  return (set, on = true) => {
    for (const [n, v] of Object.entries(set)) levels[n] = v;
    const r = {};
    evaluateIc(x, { on, levels, gates, drive: (o, v) => { r[o.pin] = v; } });
    return r;
  };
}
const all = (type, v) => Object.fromEntries(PARTS[type].pins.filter((q) => q.dir === 'in').map((q) => [q.n, v]));

test('#9237 gates: a NAND, an open collector\'s, a three-state buffer with its enable unknown; Z without power', () => {
  const nand = ic('7400');
  assert.equal(nand({ ...all('7400', '1') })[3], '0');
  assert.equal(nand({ 1: '0' })[3], '1');
  assert.equal(nand({}, false)[3], 'Z');
  const oc = ic('7401');
  assert.equal(oc(all('7401', '1'))[1], '0');
  assert.equal(oc({ 2: '0' })[1], 'Z', 'a 1 of an open collector: nothing');
  const buf = ic('74125');
  assert.equal(buf({ ...all('74125', '0'), 2: '1' })[3], '1');
  assert.equal(buf({ 1: '1' })[3], 'Z');
  assert.equal(buf({ 1: 'X' })[3], 'X');
});

test('#9237 a table\'s IC, a flip-flop\'s state kept, a core\'s three-state outputs; Z without power', () => {
  const pin = (type, port) => PARTS[type].pins.find((q) => q.port === port).n;
  const [table] = Object.keys(PARTS).filter((t) => PARTS[t].model), t = ic(table), outs = PARTS[table].pins.filter((q) => q.dir === 'out' || q.dir === 'oc');
  assert.ok(outs.every((q) => '01Z'.includes(t(all(table, '0'))[q.n])));
  assert.ok(outs.every((q) => t(all(table, '0'), false)[q.n] === 'Z'));
  // (a 7474: D1 2, CLK1 3, PRE1 4, CLR1 1, Q1 5)
  const ff = ic('7474');
  ff({ ...all('7474', '1'), 3: '0' });
  assert.equal(ff({ 3: '1' })[5], '1');
  assert.equal(ff({ 2: '0' })[5], '1', 'no edge');
  ff({ 3: '0' });
  assert.equal(ff({ 3: '1' })[5], '0');
  assert.equal(ff({ 3: '0' }, false)[5], 'Z');
  const latch = ic('74373'), oe = PARTS['74373'].threeState.enable[0], q = pin('74373', PARTS['74373'].threeState.outs[0]);
  assert.equal(latch({ ...all('74373', '1'), [pin('74373', oe[0])]: oe[1] })[q], '1');
  assert.equal(latch({ [pin('74373', oe[0])]: oe[1] === '0' ? '1' : '0' })[q], 'Z');
});

test('#9237 a chip\'s switch: its gate closed, open, unknown; open without power', () => {
  const sw = ic('4066');
  assert.deepEqual([sw({ 13: '1' }), sw({ 13: '0' }), sw({ 13: 'Z' }), sw({ 13: '1' }, false)].map((r) => r.gate), ['1', '0', 'X', '0']);
});
