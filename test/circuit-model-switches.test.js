// The chips of logic-controlled switches (#9237, core/circuit-model-switches.js) in Try it's engine: each against its
// datasheet's table, written here by pin number (TI SCHS051J, SCHS047O, SCDS061D; Motorola MC14529B REV 3), either way
// through each switch; all channels off; two driven nets joined; a control unknown; no power; two chips in series.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PARTS, partPins } from '../core/circuit-parts.js';
import { newCircuit, normalizeCircuit } from '../core/circuit.js';
import { checkCircuit } from '../core/circuit-check.js';
import { generateCircuit } from '../core/circuit-hdl.js';
import { compile, elaborate, simulate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';
import { circuitBench } from './circuit-helpers.mjs';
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

test('#10062 a net\'s stamp, by which a board\'s ADC pin reads its voltage again (#10021): another once a chip\'s switch changes', () => {
  const { sim, settle, control } = bench(['4066']);
  control('U1', '4066', [0, 0, 0, 0]); sim.drive('U1.1', '1'); settle();
  const net = sim.nets.pinNet.get('U1.2');
  let last = sim.voltsStamp(net);
  settle();
  assert.equal(sim.voltsStamp(net), last, 'nothing changed: the same');
  for (const [on, level] of [[1, '1'], [0, 'Z']]) {
    sim.drive('U1.13', String(on));
    assert.equal(sim.voltsStamp(net), last, 'its control alone, the switch not yet');
    settle();
    assert.equal(sim.level(net), level);
    assert.notEqual(sim.voltsStamp(net), last, `the switch ${on ? 'closed' : 'open'}`);
    last = sim.voltsStamp(net);
  }
});

// ------------------------------------------------------------------ Check Circuit and the HDL, on circuits with a supply
const messages = (m) => checkCircuit(m).map((e) => `${e.severity}: ${e.message}`);
/** Chips powered; `ins` { label: pin } each a switch, `outs` { label: pin } each an LED to −; `pulls` { pin: 'up' | 'down' },
 *  `ties` { pin: '+' | '-' }, `wires` between pins, `buttons` { label: [pin, pin] }. */
function circuit(name, types, { ins = {}, outs = {}, pulls = {}, ties = {}, wires = [], buttons = {} }) {
  const m = newCircuit(name, 'vhdl', { breadboard: false }), pin = new Map();
  types.forEach((type, i) => { const p = { id: `U${i + 1}`, type, x: 0, y: 40 * i }; m.parts.push(p); for (const q of partPins(p)) pin.set(`${p.id}.${q.n}`, [q.x, q.y]); });
  m.parts.push({ id: 'P1', type: 'supply', x: -20, y: -20 });
  const W = (...points) => m.wires.push({ id: `w${m.wires.length + 1}`, points, color: 'blue' }), rail = { '+': [-20, -20], '-': [-20, -19] };
  types.forEach((type, i) => { for (const q of PARTS[type].pins) if (q.dir === 'vcc' || q.dir === 'gnd') W(rail[q.dir === 'vcc' ? '+' : '-'], pin.get(`U${i + 1}.${q.n}`)); });
  Object.entries(ins).forEach(([label, to], k) => { m.parts.push({ id: `S${k + 1}`, type: 'logic-switch', x: -40, y: 2 * k, label }); W([-40, 2 * k], pin.get(to)); });
  Object.entries(outs).forEach(([label, from], k) => { m.parts.push({ id: `D${k + 1}`, type: 'led', x: 40 + 3 * k, y: 0, label }); W(pin.get(from), [40 + 3 * k, 0]); W([41 + 3 * k, 0], rail['-']); });
  Object.entries(pulls).forEach(([to, way], k) => { m.parts.push({ id: `R${k + 1}`, type: `pull-${way}`, x: 40 + 3 * k, y: 30 }); W([40 + 3 * k, 30], pin.get(to)); });
  Object.entries(buttons).forEach(([label, [a, b]], k) => { const p = { id: `B${k + 1}`, type: 'button', x: -60, y: 10 * k, label }; m.parts.push(p); const q = partPins(p); W([q[0].x, q[0].y], pin.get(a)); W([q[1].x, q[1].y], pin.get(b)); });
  for (const [to, r] of Object.entries(ties)) W(rail[r], pin.get(to));
  for (const [a, b] of wires) W(pin.get(a), pin.get(b));
  return normalizeCircuit(m);
}
const vectorsOf = (ins) => Array.from({ length: 2 ** ins.length }, (_, k) => Object.fromEntries(ins.map((n, i) => [n, (k >> i) & 1])));
// the engine's outputs for each vector, as the HDL's ports
function engineLines(m, vectors, ins, outs) {
  const sim = createCircuitSim(m), id = new Map(m.parts.filter((p) => p.label).map((p) => [p.label, p.id]));
  return vectors.map((v) => { for (const n of ins) sim.set(id.get(n), !!v[n]); assert.ok(sim.run().quiet); assert.deepEqual(sim.shorts(), []); return outs.map((n) => sim.outputs()[n]).join(''); });
}
// both models of both languages against `want`, no warnings
function hdlLines(m, vectors, ins, outs, want) {
  for (const lang of ['vhdl', 'verilog']) {
    const code = generateCircuit(m, lang).code, file = lang === 'vhdl' ? 'dut.vhd' : 'dut.v';
    for (const digital of [false, true]) {
      const text = !digital ? code : lang === 'vhdl' ? code.replace(/-- synthesis translate_off[\s\S]*?-- synthesis translate_on/g, '') : code.replace(/\/\/ synthesis translate_off[\s\S]*?\/\/ synthesis translate_on/g, '');
      const files = [{ path: file, text }, { path: 'tb.v', text: circuitBench(m, vectors, { ins, outs, ns: 2000 }) }], what = `${m.name} ${lang} ${digital ? 'digital' : 'simulation'}`;
      const lib = compile(files.slice(0, 1)), d = elaborate(lib, m.name);
      assert.deepEqual([...lib.errors, ...d.diags, ...designChecks(lib, d, { lint: true })].map((e) => e.message), [], what);
      const r = simulate(files, 'tb', { until: 1e9 });
      assert.deepEqual(r.errors, [], what);
      assert.deepEqual(r.sim.log.map((e) => String(e.text).trim()).filter((x) => /^[01xz]+$/.test(x)), want, what);
    }
  }
}
function same(m, ins, outs, want = null) {
  assert.deepEqual(messages(m), [], m.name);
  const vectors = vectorsOf(ins), lines = engineLines(m, vectors, ins, outs);
  if (want) assert.deepEqual(lines, vectors.map(want), `${m.name}: the engine`);
  hdlLines(m, vectors, ins, outs, lines);
}

test('#9237 a 4051 as a multiplexer and as a demultiplexer: Check clean, the engine, both models of the HDL', () => {
  const sel = { a: 'U1.11', b: 'U1.10', c: 'U1.9', inh: 'U1.6' }, tie = Object.fromEntries(X8.map((n, k) => [`U1.${n}`, [1, 2, 4, 7].includes(k) ? '+' : '-']));   // (odd parity)
  same(circuit('mux', ['4051'], { ins: sel, outs: { y: 'U1.3' }, ties: tie, pulls: { 'U1.3': 'down' } }), Object.keys(sel), ['y'], (v) => String(v.inh ? 0 : (v.a + v.b + v.c) % 2));
  const outs = Object.fromEntries(X8.map((n, k) => [`y${k}`, `U1.${n}`])), pulls = Object.fromEntries(X8.map((n) => [`U1.${n}`, 'down']));
  same(circuit('demux', ['4051'], { ins: { ...sel, d: 'U1.3' }, outs, pulls }), [...Object.keys(sel), 'd'], Object.keys(outs), (v) => X8.map((_, k) => String(!v.inh && v.d && k === v.a + 2 * v.b + 4 * v.c ? 1 : 0)).join(''));
});

test('#9237 switches in series, one a button; a bus joined either way between two three-state buffers', () => {
  same(circuit('series', ['4066'], { ins: { x: 'U1.13', y: 'U1.5' }, ties: { 'U1.1': '+', 'U1.6': '-', 'U1.12': '-' }, wires: [['U1.2', 'U1.4']], buttons: { go: ['U1.3', 'U1.8'] }, outs: { q: 'U1.8' }, pulls: { 'U1.8': 'down' } }),
    ['x', 'y', 'go'], ['q'], (v) => String(v.x && v.y && v.go ? 1 : 0));
  // (a drives the A side while dir is 0, b the B side while it is 1: 74125s, their enables active low; p the A side, q the B)
  const m = circuit('two_way', ['743861', '74125', '7404'], { ins: { oe: 'U1.23', dir: 'U2.1', a: 'U2.2', b: 'U2.5' }, wires: [['U2.1', 'U3.1'], ['U3.2', 'U2.4'], ['U2.3', 'U1.2'], ['U2.6', 'U1.22']],
    outs: { p: 'U1.2', q: 'U1.22' }, pulls: { 'U1.2': 'down', 'U1.22': 'down' } });
  same(m, ['oe', 'dir', 'a', 'b'], ['p', 'q'], (v) => { const A = v.dir ? 0 : v.a, B = v.dir ? v.b : 0; return v.oe ? `${A}${B}` : `${v.dir ? v.b : v.a}`.repeat(2); });
});

test('#9237 Check Circuit: a control open; a switch between two driven nets; one across the supply', () => {
  assert.deepEqual(messages(circuit('ctl_open', ['4066'], { ins: { d: 'U1.1' }, outs: { q: 'U1.2' }, pulls: { 'U1.2': 'down' } })), ['warning: U1 pin 13 (CA) is floating: a CMOS input reads X']);
  const two = messages(circuit('two', ['4066'], { ins: { c: 'U1.13', d: 'U1.1', e: 'U1.2' } }));
  assert.deepEqual(two, ['warning: A switch of U1 joins two driven nets while it is on (U1 A, S2 out; U1 A′, S3 out): a short whenever they differ']);
  assert.deepEqual(messages(circuit('rails', ['4066'], { ins: { c: 'U1.13' }, ties: { 'U1.1': '+', 'U1.2': '-' } })), ['error: Short circuit while a switch of U1 is on: it joins the supply\'s + and −']);
});

test('#9237 a transceiver\'s pin on a chip\'s switch: no HDL, its reason said', () => {
  const m = circuit('tr', ['4066', '74243'], { ins: { c: 'U1.13' }, wires: [['U1.2', `U2.${PARTS['74243'].pins.find((q) => q.io).n}`]] });
  assert.throws(() => generateCircuit(m, 'vhdl'), /A transceiver's pin is on a chip's switch .*Try it runs it/);
});
