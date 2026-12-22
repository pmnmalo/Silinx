// The chips of logic-controlled switches (#9237, core/circuit-model-switches.js) in Try it's engine: each against its
// datasheet's table, written here by pin number (TI SCHS051J, SCHS047O, SCDS061D; Motorola MC14529B REV 3), either way
// through each switch; all channels off; two driven nets joined; a control unknown; no power; two chips in series.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PARTS } from '../core/circuit-parts.js';
import { createCircuitSim } from '../core/circuit-sim.js';

// each chip: its supply, its controls (the lsb first), and the pairs of pins joined at each setting of them
const pairs = (com, ch, k) => [[ch[k], com]];
const X8 = [13, 14, 15, 12, 1, 5, 2, 4];
const quad = { vcc: [14], gnd: [7], ctl: [13, 5, 6, 12], on: (c) => [[1, 2], [3, 4], [8, 9], [10, 11]].filter((_, i) => c[i]) };
const SHEETS = {
  4016: quad, 4066: quad,
  4051: { vcc: [16], gnd: [7, 8], ctl: [11, 10, 9, 6], on: ([a, b, c, inh]) => (inh ? [] : pairs(3, X8, a + 2 * b + 4 * c)) },
  4052: { vcc: [16], gnd: [7, 8], ctl: [10, 9, 6], on: ([a, b, inh]) => (inh ? [] : [...pairs(13, [12, 14, 15, 11], a + 2 * b), ...pairs(3, [1, 5, 2, 4], a + 2 * b)]) },
  4053: { vcc: [16], gnd: [7, 8], ctl: [11, 10, 9, 6], on: ([a, b, c, inh]) => (inh ? [] : [...pairs(14, [12, 13], a), ...pairs(15, [2, 1], b), ...pairs(4, [5, 3], c)]) },
  14529: { vcc: [16], gnd: [8], ctl: [6, 7, 1, 15], on: ([a, b, stx, sty]) => [...(stx ? pairs(9, [2, 3, 4, 5], a + 2 * b) : []), ...(sty ? pairs(10, [14, 13, 12, 11], a + 2 * b) : [])] },
  743861: { vcc: [24], gnd: [12], ctl: [23], on: ([oe]) => (oe ? [] : Array.from({ length: 10 }, (_, k) => [2 + k, 22 - k])) },
};
const terminals = (t) => PARTS[t].pins.filter((p) => p.dir === 'sw').map((p) => p.n);
// chips alone, every pin driven from outside, powered; `wires` between pins ('U1.2')
function bench(types, wires = []) {
  const parts = types.map((type, i) => ({ id: `U${i + 1}`, type, x: 0, y: 40 * i, rot: 0 }));
  const at = (ref) => { const [id, n] = ref.split('.'), p = parts.find((x) => x.id === id), q = PARTS[p.type].pins.find((x) => String(x.n) === n); return [p.x + q.dx, p.y + q.dy]; };
  const m = { name: 'sw', parts, wires: wires.map(([a, b], i) => ({ id: `W${i + 1}`, points: [at(a), at(b)] })) };
  const sim = createCircuitSim(m, { external: parts.flatMap((p) => PARTS[p.type].pins.filter((q) => q.dir !== 'nc').map((q) => `${p.id}.${q.n}`)) });
  for (const p of parts) { for (const n of SHEETS[p.type].vcc) sim.drive(`${p.id}.${n}`, '1'); for (const n of SHEETS[p.type].gnd) sim.drive(`${p.id}.${n}`, '0'); }
  const settle = () => { const r = sim.run(); assert.ok(r.quiet, 'it settles'); };
  return { sim, settle, control: (id, type, c) => SHEETS[type].ctl.forEach((n, i) => sim.drive(`${id}.${n}`, String(c[i]))) };
}
const settings = (t) => Array.from({ length: 2 ** SHEETS[t].ctl.length }, (_, k) => SHEETS[t].ctl.map((_, i) => (k >> i) & 1));

test('#9237 each chip of switches: its datasheet\'s table, each switch either way, every other pin open', () => {
  for (const type of Object.keys(SHEETS)) {
    const { sim, settle, control } = bench([type]), pins = terminals(type);
    for (const c of settings(type)) {
      control('U1', type, c);
      settle();
      const on = SHEETS[type].on(c);
      for (const from of pins) {
        const joined = new Set([from, ...on.filter((p) => p.includes(from)).flat()]);
        for (const v of ['0', '1']) {
          sim.drive(`U1.${from}`, v);
          settle();
          for (const n of pins) assert.equal(sim.pin(`U1.${n}`), joined.has(n) ? v : 'Z', `${type} controls ${c}: pin ${from} at ${v}, pin ${n}`);
        }
        sim.drive(`U1.${from}`, 'Z');
      }
    }
  }
});

test('#9237 all channels off: the common pin floats, or keeps its pull\'s level', () => {
  const { sim, settle, control } = bench(['4051']);
  for (const n of X8) sim.drive(`U1.${n}`, '1');
  control('U1', '4051', [0, 0, 0, 1]);
  settle();
  assert.equal(sim.pin('U1.3'), 'Z');
  sim.drive('U1.3', '0', 'w');
  settle();
  assert.equal(sim.pin('U1.3'), '0', 'a pull-down');
  control('U1', '4051', [0, 0, 0, 0]);
  settle();
  assert.equal(sim.pin('U1.3'), '1', 'a channel on: its level over the pull');
});

test('#9237 a switch joining two driven nets: the same level no conflict; opposite ones X and a short, gone once it opens', () => {
  const { sim, settle, control } = bench(['4066']);
  const off = [0, 0, 0, 0], on = [1, 0, 0, 0];
  sim.drive('U1.1', '1'); sim.drive('U1.2', '1');
  control('U1', '4066', on); settle();
  assert.deepEqual([sim.pin('U1.1'), sim.pin('U1.2'), sim.shorts().length], ['1', '1', 0]);
  sim.drive('U1.2', '0'); settle();
  assert.deepEqual([sim.pin('U1.1'), sim.pin('U1.2'), sim.shorts().length], ['X', 'X', 2]);
  control('U1', '4066', off); settle();
  assert.deepEqual([sim.pin('U1.1'), sim.pin('U1.2'), sim.shorts().length], ['1', '0', 0]);
});

test('#9237 a control open (a CMOS input, X): the undriven side X, a driven one kept, no short', () => {
  const { sim, settle, control } = bench(['4066']);
  control('U1', '4066', [0, 0, 0, 0]);
  sim.drive('U1.13', 'Z'); sim.drive('U1.1', '1'); settle();
  assert.deepEqual([sim.pin('U1.1'), sim.pin('U1.2')], ['1', 'X']);
  sim.drive('U1.2', '1', 'w'); settle();
  assert.equal(sim.pin('U1.2'), '1', 'open or closed, the same level');
  sim.drive('U1.2', '0'); settle();
  assert.deepEqual([sim.pin('U1.1'), sim.pin('U1.2'), sim.shorts().length], ['1', '0', 0]);
});

test('#9237 a chip without its supply: its switches open', () => {
  for (const [type, set, a, b] of [['4066', [1, 1, 1, 1], 1, 2], ['4051', [0, 0, 0, 0], 13, 3], ['743861', [0], 2, 22]]) {
    for (const n of [...SHEETS[type].vcc, ...SHEETS[type].gnd]) {
      const { sim, settle, control } = bench([type]);
      control('U1', type, set); sim.drive(`U1.${a}`, '1'); settle();
      assert.equal(sim.pin(`U1.${b}`), '1', `${type} powered`);
      sim.drive(`U1.${n}`, 'Z'); settle();
      assert.equal(sim.pin(`U1.${b}`), 'Z', `${type} with its pin ${n} open`);
    }
  }
});

test('#9237 a switch closes after the chip\'s delay; two in series join once both are on', () => {
  const { sim, settle, control } = bench(['4066', '4051'], [['U1.2', 'U2.3']]);
  control('U1', '4066', [0, 0, 0, 0]); control('U2', '4051', [1, 0, 1, 0]); sim.drive('U1.1', '1'); settle();
  assert.equal(sim.pin('U2.5'), 'Z');
  sim.drive('U1.13', '1');
  sim.run({ maxNs: 34 });
  assert.equal(sim.pin('U2.5'), 'Z', 'not before 35 ns');
  settle();
  assert.equal(sim.pin('U2.5'), '1', 'through both');
  sim.drive('U1.1', 'Z'); sim.drive('U2.5', '0'); settle();
  assert.equal(sim.pin('U1.1'), '0', 'and back');
});
