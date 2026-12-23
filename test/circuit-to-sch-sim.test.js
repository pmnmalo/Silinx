// Convert to Schematic of a circuit (#3901): what a proof does not settle, compared by simulation. Every IC with a memory (its
// flip-flops, latches, counters, shift registers): its schematic, in VHDL and in Verilog, against its circuit's own simulation
// in VHDL (core/circuit-hdl.js, the ICs' timing model), one input changed at a time by a seeded generator; a shift
// register's bits out at its end, its whole length; latches made of gates, which a proof does not cover.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { convert, schematicHdl } from './circuit-to-sch-helpers.mjs';
import { msiBench, wiredCircuit } from './circuit-helpers.mjs';
import { generateCircuit } from '../core/circuit-hdl.js';
import { circuitPorts } from '../core/circuit.js';
import { simulate } from '../core/compile.js';
import { PARTS } from '../core/circuit-parts.js';

/** The steps ({ input: value } each, the inputs it changes) run on the module `top` of `sources`: its outputs' bits after each. */
function run(sources, top, ins, outs, steps) {
  const L = ['`timescale 1ns / 1ps', 'module tb;', `  reg ${ins.join(', ')};`, `  wire ${outs.join(', ')};`, `  ${top} dut (${[...ins, ...outs].map((n) => `.${n}(${n})`).join(', ')});`, '  initial begin'];
  for (const s of steps) L.push(`    ${Object.entries(s).map(([n, v]) => `${n} = 1'b${v};`).join(' ')} #1000 $display("%b", {${outs.join(', ')}});`);
  const r = simulate([...sources, { path: 'tb.v', text: [...L, '    $finish;', '  end', 'endmodule'].join('\n') }], 'tb', { until: 1e12 });
  assert.deepEqual(r.errors, [], top);
  return r.sim.log.map((l) => String(l.text).trim()).filter((x) => /^[01xzXZ]+$/.test(x)).map((x) => x.toLowerCase());
}
/** The circuit's schematic in both languages against the circuit in VHDL on `steps`: each output's levels the circuit gave (known ones). */
async function compared(m0, steps, what, { from = 0, langs = ['vhdl', 'verilog'] } = {}) {
  const names = circuitPorts(m0), ins = names.inputs.map((x) => x.name), outs = names.outputs.map((x) => x.name);
  const want = run([{ path: 'circuit.vhd', text: generateCircuit({ ...m0, lang: 'vhdl' }, 'vhdl').code }], m0.name, ins, outs, steps);
  assert.equal(want.length, steps.length, what);
  const bad = [];
  for (const lang of langs) {
    const r = await convert({ ...m0, lang });
    assert.deepEqual([r.errors, r.warnings], [undefined, []], `${what} ${lang}`);
    const got = run(schematicHdl(r, lang).sources, r.doc.name, ins, outs, steps);
    // (where the circuit's level is known: a chip starts unknown, the schematic at 0)
    const k = want.findIndex((w, i) => i >= from && [...w].some((c, j) => /[01]/.test(c) && got[i]?.[j] !== c));
    if (k >= 0) bad.push(`${what} ${lang}: step ${k}, ${JSON.stringify(steps[k])}: the circuit ${want[k]}, the schematic ${got[k]} (${outs.join(', ')})`);
  }
  return { bad, want, outs, seen: Object.fromEntries(outs.map((n, j) => [n, [...new Set(want.slice(from).map((w) => w[j]))].filter((c) => /[01]/.test(c)).sort().join('')])) };
}
// a seeded generator (xorshift)
const random = (seed) => { let s = seed >>> 0 || 1; return (n) => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s % n; }; };

// an IC with a memory: a clock, a latch's enable or a set and reset among its inputs (the others are proved, test/circuit-to-sch-equiv.test.js)
const CLOCK = /^(clk[\dab]?|phii_n|ck[ab]\d?|cck|rck|srclk|rclk|up|down|le|ld|gl_n|c12|c34|gw_n|osc)$/;
const insOf = (d) => d.pins.filter((q) => q.dir === 'in').map((q) => q.port);
const withMemory = Object.values(PARTS).filter((d) => d.kind === 'ic' && !d.gates && !d.pulse && !insOf(d).includes('c10') && (insOf(d).some((n) => CLOCK.test(n)) || ['74279', '74256', '74259'].includes(d.type)));
// outputs that take more clocks than these steps give
const SLOW = { 4020: /q_q(8|9|1\d)$/, 4040: /q_q(8|9|1\d)$/, 74590: /q_q[gh]$|rco_n$/, 4060: /q_q(8|9|1\d)$/, 748154: /q_y7$|rcoa_n$/ };
// inputs at rest at a level of their own, for the outputs to move: an enable on, a bit in
const REST = { 4518: { en1: 1, en2: 1 }, 4520: { en1: 1, en2: 1 }, 74173: { g1_n: 0, g2_n: 0, d4: 1 }, 74590: { ccken_n: 0, g_n: 0 }, 74595: { oe_n: 0, ser: 1 }, 748154: { gal_n: 0, clkben_n: 0 }, 74923: { oe_n: 0, ...Object.fromEntries([1, 2, 3, 4, 5].map((k) => [`y${k}`, 1])) } };
// inputs of which at most one is low at a time: two are not in the chip's table (its outputs unknown)
const ONE_LOW = { 748154: ['gal_n', 'gau_n', 'gbl_n', 'gbu_n'] };
// steps of its own, for an output the others do not reach: the 74469 loaded with 255 and counting up through it (its CBO̅ low
// at 255, high at 0), then down through 0; a key of each row of the 74923, down and up for some periods of OSC, at a column of its own
const osc = (n) => Array.from({ length: 2 * n }, (_, k) => ({ osc: 1 - (k % 2) }));
const bits8 = (v) => Object.fromEntries(Array.from({ length: 8 }, (_, k) => [`d${k}`, v]));
const OWN = { 74469: [{ oe_n: 0, ud_n: 0, ld_n: 0, ...bits8(1) }, { clk: 1 }, { clk: 0 }, { ld_n: 1 }, { cbi_n: 0 }, { clk: 1 }, { clk: 0 }, { ud_n: 1 }, { clk: 1 }, { clk: 0 }, { cbi_n: 1 }, { oe_n: 1 }],
  74923: [{ oe_n: 0 }, ...osc(12), ...[1, 2, 3, 4, 5].flatMap((k) => [{ [`y${k}`]: 0 }, ...osc(6), { [`y${k}`]: 1 }, ...osc(5 + k)])] };
/** An IC's steps: WARM random ones that give its memory a known state, 700 more, its own (OWN), then 70 clocks with its other inputs at rest. */
const WARM = 300;
function stepsOf(d) {
  const ins = insOf(d), clocks = ins.filter((n) => CLOCK.test(n)), others = ins.filter((n) => !CLOCK.test(n)), rnd = random([...d.type].reduce((a, c) => a * 31 + c.charCodeAt(0), 7));
  const rest = { ...Object.fromEntries(ins.map((n) => [n, /_n$/.test(n) ? 1 : 0])), ...REST[d.type] }, level = { ...rest }, steps = [{ ...rest }];
  const put = (n, v) => { if (level[n] !== v) { level[n] = v; steps.push({ [n]: v }); } }, one = ONE_LOW[d.type] ?? [];
  const set = (n, v) => { if (v === 0 && one.includes(n)) for (const x of one) if (x !== n) put(x, 1); put(n, v); };
  for (let k = 1; k < WARM + 700; k++) { const from = rnd(3) && clocks.length ? clocks : others.length ? others : clocks, n = from[rnd(from.length)]; set(n, 1 - level[n]); }
  for (const n of ins) set(n, rest[n]);
  for (const s of OWN[d.type] ?? []) { steps.push(s); Object.assign(level, s); }
  for (const n of ins) set(n, rest[n]);
  for (let k = 0; k < 70; k++) for (const n of clocks) { set(n, 1 - level[n]); set(n, 1 - level[n]); }
  return steps;
}
async function every(types, langs) {
  const bad = [];
  for (const d of types) {
    const r = await compared(msiBench(d.type), stepsOf(d), d.type, { from: WARM, langs });
    bad.push(...r.bad);
    // (each output seen at both levels: a comparison of outputs that never move says nothing)
    for (const [n, v] of Object.entries(r.seen)) if (v !== '01' && !SLOW[d.type]?.test(n)) bad.push(`${d.type}: ${n} always ${v}`);
  }
  return bad;
}

for (const lang of ['vhdl', 'verilog']) test(`every IC with a memory: its schematic in ${lang} does what its circuit does in VHDL, step by step`, async () => {
  // (every IC whose model has a clock's edge is one of them: one with a clock of another name would be left out in silence; the monostables are refused, test/circuit-to-sch.test.js)
  const edge = Object.values(PARTS).filter((d) => d.kind === 'ic' && !d.gates && !d.pulse && !insOf(d).includes('c10') && /(rising|falling)_edge/.test(d.core?.vhdl ?? JSON.stringify(d.vhdl)));
  assert.deepEqual(edge.filter((d) => !withMemory.includes(d)).map((d) => d.type), []);
  assert.ok(withMemory.length >= 80, String(withMemory.length));
  assert.deepEqual(await every(withMemory, [lang]), []);
});

// the shift registers a proof only bounds: a serial pattern through their whole length, each bit out at the end LENGTH clocks
// later (written by hand here, not taken from a model); the inputs at rest given, `latch` the output register's clock
const SHIFT = {
  4021: { ser: 'ser', clk: 'clk', end: 'q_q8', n: 8 }, 7491: { ser: 'a', clk: 'clk', end: 'q_qh', n: 8, rest: { b: 1 } },
  74164: { ser: 'a', clk: 'clk', end: 'q_qh', n: 8, rest: { b: 1 } }, 74165: { ser: 'ser', clk: 'clk', end: 'q_qh', n: 8 },
  74166: { ser: 'ser', clk: 'clk', end: 'q_qh', n: 8 }, 74594: { ser: 'ser', clk: 'srclk', end: 'q_qh', n: 8, latch: 'rclk' },
  74595: { ser: 'ser', clk: 'srclk', end: 'q_qh', n: 8, latch: 'rclk', rest: { oe_n: 0 } }, 74596: { ser: 'ser', clk: 'srclk', end: 'q_qh', n: 8, latch: 'rclk', rest: { oe_n: 0 } },
};
test('the shift registers over their whole length: each serial bit out at the end, in VHDL and in Verilog as in the circuit', async () => {
  const rnd = random(3901), bits = Array.from({ length: 40 }, () => rnd(2));
  for (const [type, c] of Object.entries(SHIFT)) {
    const rest = { ...Object.fromEntries(insOf(PARTS[type]).map((n) => [n, /_n$/.test(n) ? 1 : 0])), ...c.rest }, steps = [rest], at = [];
    for (const b of bits) {
      steps.push({ [c.ser]: b }, { [c.clk]: 1 }, { [c.clk]: 0 });
      if (c.latch) steps.push({ [c.latch]: 1 }, { [c.latch]: 0 });
      at.push(steps.length - 1);
    }
    const r = await compared(msiBench(type), steps, type, { from: at[c.n - 1] }), j = r.outs.indexOf(c.end);
    assert.deepEqual(r.bad, []);
    assert.deepEqual(at.slice(c.n - 1).map((k) => r.want[k][j]).join(''), bits.slice(0, bits.length - c.n + 1).join(''), type);
  }
});

test('latches made of gates, a loop no proof covers: an SR latch of NANDs, one of NORs, a gated D latch', async () => {
  const sw = (label) => ({ id: label, type: 'logic-switch', label }), led = (label) => ({ id: label, type: 'led', label }), P = { id: 'P1', type: 'supply' };
  const rails = ['P1.1 U1.14', 'P1.2 U1.7 q.2 qn.2'];
  const nand = wiredCircuit([P, sw('sn'), sw('rn'), { id: 'U1', type: '7400' }, led('q'), led('qn')],
    [...rails, 'sn.1 U1.1', 'rn.1 U1.5', 'U1.3 U1.4 q.1', 'U1.6 U1.2 qn.1'], { name: 'sr_nand' });
  const walk = (a, b, off) => [{ [a]: 1 - off, [b]: off }, { [a]: off }, { [b]: 1 - off }, { [b]: off }, { [a]: 1 - off }, { [a]: off }, { [a]: 1 - off }, { [b]: 1 - off }, { [a]: off }, { [b]: off }];
  const nor = wiredCircuit([P, sw('s'), sw('r'), { id: 'U1', type: '7402' }, led('q'), led('qn')],
    [...rails, 'r.1 U1.2', 's.1 U1.6', 'U1.1 U1.5 q.1', 'U1.4 U1.3 qn.1'], { name: 'sr_nor' });
  const gated = wiredCircuit([P, sw('d'), sw('en'), { id: 'U1', type: '7400' }, { id: 'U2', type: '7404' }, led('q'), led('qn')],
    ['P1.1 U1.14 U2.14', 'P1.2 U1.7 U2.7 q.2 qn.2', 'd.1 U1.1 U2.1', 'en.1 U1.2 U1.5', 'U2.2 U1.4', 'U1.3 U1.9', 'U1.6 U1.13', 'U1.8 U1.12 q.1', 'U1.11 U1.10 qn.1'], { name: 'd_latch' });
  const a = await compared(nand, walk('sn', 'rn', 1), 'sr_nand');
  // (q qn: set, held, reset, held, set, held, both low, released one after the other)
  assert.deepEqual([a.bad, a.outs, a.want.join(' ')], [[], ['q', 'qn'], '10 10 01 01 10 10 10 11 01 01']);
  const b = await compared(nor, walk('s', 'r', 0), 'sr_nor');
  assert.deepEqual([b.bad, b.outs, b.want.join(' ')], [[], ['q', 'qn'], '10 10 01 01 10 10 10 00 01 01']);
  const c = await compared(gated, [{ d: 1, en: 1 }, { en: 0 }, { d: 0 }, { d: 1 }, { d: 0 }, { en: 1 }, { d: 1 }, { d: 0 }, { en: 0 }, { d: 1 }], 'd_latch');
  assert.deepEqual([c.bad, c.outs, c.want.join(' ')], [[], ['q', 'qn'], '10 10 10 10 10 01 10 01 01 01']);
});

test('#9237 a keypad on an MM74C923, its rows pulled up inside it: converted with no warning, each key read as in the circuit', async () => {
  const lamps = ['da', 'd', 'c', 'b', 'a'];
  const m = wiredCircuit([{ id: 'P1', type: 'supply' }, { id: 'U1', type: '74923' }, { id: 'K1', type: 'keypad-4x4' }, { id: 'S1', type: 'logic-switch', label: 'osc' }, ...lamps.map((label, k) => ({ id: `D${k + 1}`, type: 'led', label }))],
    ['P1.1 U1.20', `P1.2 U1.10 U1.14 ${lamps.map((_, k) => `D${k + 1}.2`).join(' ')}`, 'S1.1 U1.6', 'U1.13 D1.1', 'U1.16 D2.1', 'U1.17 D3.1', 'U1.18 D4.1', 'U1.19 D5.1',
      ...[1, 2, 3, 4].map((k) => `U1.${k} K1.${k}`), 'U1.12 K1.5', 'U1.11 K1.6', 'U1.9 K1.7', 'U1.8 K1.8']);
  const names = circuitPorts(m).inputs.map((x) => x.name), keys = names.filter((n) => n !== 'osc'), held = 24;
  const steps = [Object.fromEntries(names.map((n) => [n, 0])), ...osc(4), ...keys.flatMap((k) => [{ [k]: 1 }, ...osc(held / 2), { [k]: 0 }, ...osc(8)])];
  // (from the first key read on: before it the chip's code is unknown)
  const r = await compared(m, steps, 'keypad', { from: 1 + 8 + held });
  assert.deepEqual([keys.length, r.bad, r.seen], [16, [], Object.fromEntries(lamps.map((n) => [n, '01']))]);
  // (4 × row + column, as each key is held: DCBA)
  const at = (k) => r.want[1 + 8 + k * (2 + held + 16) + held], bit = (w, n) => w[r.outs.indexOf(n)];
  assert.deepEqual(keys.map((_, k) => lamps.map((n) => bit(at(k), n)).join('')), keys.map((_, k) => `1${k.toString(2).padStart(4, '0')}`));
});
