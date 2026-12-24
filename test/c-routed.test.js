// Silinx HLS: a pipelined loop's period once placed and routed, estimated from its graph, and the warning of one that will
// not reach the clock (#10292), held to designs routed by the open flow: on the XC7A35T, speed grade -1, by nextpnr's
// estimate; on the XC3S1200E -4 (and XC3S250E -4), by the delays of Silinx's timing analysis. No schedule is made by it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Graph } from '../core/c-graph.js';
import { routedPeriod, isRouted, loadsOf, missesClock } from '../core/c-routed.js';
import { cToHdl } from '../core/c-hdl.js';
import { cReportLines } from '../core/c-report-text.js';

const U = (w) => ({ w, s: false });
// a graph of inputs: f(g, input(name, width), node(op, args, width)) -> its result
const period = (f, family) => {
  const g = new Graph();
  const y = f((k, w) => g.add('in', [], U(w), { port: { key: k } }), (op, a, w) => g.add(op, a, U(w)), (k, w) => g.const(k, U(w)));
  return routedPeriod(g, [y], family);
};
const two = (op, w, out = w) => (i, n) => n(op, [i('a', w), i('b', w)], out);
// (a product and a level after it: one alone between registers is not counted, its registers in the blocks)
const product = (w) => (i, n) => n('xor', [two('mul', w, 2 * w)(i, n), i('c', 2 * w)], 2 * w);
const chain = (w, k) => (i, n) => { let x = i('a', w); for (let j = 0; j < k; j++) x = n('add', [x, i('b', w)], w); return x; };

test('#10292 the routed periods of single operations and short chains, on the Artix-7 and the Spartan-3E', () => {
  // [name, operation, routed (ns), the test bench's own level after it (a multiplexer that loads the output's register), in ns]
  const ARTIX7 = [
    ['add8', two('add', 8), 3.2, 1], ['add16', two('add', 16), 4.0, 1], ['add32', two('add', 32), 5.0, 1], ['add64', two('add', 64), 6.5, 1],
    ['lt32', two('lt', 32, 1), 4.0, 1], ['eq32', two('eq', 32, 1), 5.0, 1], ['eq64', two('eq', 64, 1), 5.1, 1], ['any32', (i, n, k) => n('ne', [i('a', 32), k(0, 32)], 1), 3.7, 1],
    ['shl32', (i, n) => n('shl', [i('a', 32), i('b', 5)], 32), 5.8, 1], ['shr64', (i, n) => n('shr', [i('a', 64), i('b', 6)], 64), 7.2, 1],
    ['two additions', (i, n) => n('add', [n('add', [i('a', 32), i('b', 32)], 32), i('c', 32)], 32), 6.5, 1],
    ['compare, choose, add', (i, n) => n('add', [n('mux', [n('lt', [i('a', 32), i('b', 32)], 1), i('a', 32), i('c', 32)], 32), i('b', 32)], 32), 9.1, 1],
    ['17 x 17', product(17), 6.9, null], ['18 x 18', product(18), 8.7, null], ['24 x 24', product(24), 8.6, null], ['33 x 33', product(33), 12.0, null],
  ];
  const SPARTAN3E = [
    ['add8', two('add', 8), 3.97, 0], ['add16', two('add', 16), 4.89, 0], ['add32', two('add', 32), 5.42, 0], ['xor32', two('xor', 32), 2.67, 0],
    ['mux32', (i, n) => n('mux', [i('c', 1), i('a', 32), i('b', 32)], 32), 2.59, 0], ['two additions', chain(32, 2), 7.13, 0],
    ['16 x 16', product(16), 8.2, null], ['18 x 18', product(18), 11.8, null], ['24 x 24', product(24), 13.9, null], ['32 x 32', product(32), 16.76, null],
  ];
  for (const [family, table] of [['artix7', ARTIX7], ['spartan3e', SPARTAN3E]]) {
    for (const [name, f, routed, bench] of table) {
      const est = period(f, family) + (bench ?? -period(two('xor', 32), family) + (family === 'artix7' ? 0.5 : 0.8));
      assert.ok(Math.abs(est - routed) / routed < 0.3, `${family} ${name}: ${est.toFixed(2)} against ${routed}`);
    }
  }
});

test('#10292 what takes no logic takes no time: constants, slices, a mask, one bit tested, a product by a power of 2', () => {
  for (const family of ['artix7', 'spartan3e']) {
    assert.equal(period((i) => i('a', 32), family), 0);
    assert.equal(period((i, n, k) => n('and', [i('a', 32), k(255, 32)], 32), family), 0);
    assert.equal(period((i, n, k) => n('ne', [n('and', [i('a', 32), k(1 << 20, 32)], 32), k(0, 32)], 1), family), 0);
    assert.equal(period((i, n, k) => n('mul', [i('a', 32), k(8, 32)], 64), family), 0);
    assert.equal(period((i, n, k) => n('shr', [i('a', 32), k(5, 32)], 32), family), 0);
    // a mask leaves 8 bits to add, in fewer carries; a chain of gates packed in LUTs, a wide one a tree of them
    const m = (i, n, k, x) => n('and', [i(x, 32), k(255, 32)], 32);
    assert.ok(period((i, n, k) => n('add', [m(i, n, k, 'a'), m(i, n, k, 'b')], 32), family) < period(two('add', 32), family));
    const ors = (count) => (i, n) => { let x = i('a0', 1); for (let j = 1; j < count; j++) x = n('or', [x, i(`a${j}`, 1)], 1); return x; };
    assert.equal(period(ors(4), family), period(two('or', 1), family));
    assert.ok(period(ors(60), family) <= 5 * period(two('or', 1), family), `${family}: ${period(ors(60), family)}`);
  }
  assert.deepEqual(['artix7', 'spartan3e', 'lut4', 'constructor'].map(isRouted), [true, true, false, false]);
});

const loop = (args, body) => `void f(${args}) {\n  for (int i = 0; i < 16; i++) {\n    ${body}\n  }\n}\n`;
const LOOPS = {
  'float product': loop('float a[16], float b[16], float c', 'b[i] = a[i] * c;'),
  'float sum': loop('float a[16], float b[16], float c', 'b[i] = a[i] + c;'),
  'int sum': loop('int a[16], int b[16], int c', 'b[i] = a[i] + c;'),
  clip: loop('int a[16], int b[16], int c, int d', 'int x = a[i] * 3 + c;\n    b[i] = x > d ? d : x;'),
  shift: loop('int a[16], int b[16], int c', 'b[i] = (a[i] >> c) + (a[i] ^ i);'),
};

test('#10292 a pipelined loop that misses its clock once routed is said to; one that reaches it is not', () => {
  // [the loop, the family, the clock, the period routed]
  const ROUTED = [
    ['float product', 'artix7', 10, 12.4], ['float sum', 'artix7', 10, 18.0], ['int sum', 'artix7', 10, 6.7], ['clip', 'artix7', 10, 7.7],
    ['float product', 'spartan3e', 20, 17.7], ['float sum', 'spartan3e', 20, 24.6], ['int sum', 'spartan3e', 20, 8.1], ['clip', 'spartan3e', 20, 11.1], ['shift', 'spartan3e', 20, 13.2],
  ];
  const PATH = { 'artix7 float product': '12.2', 'artix7 float sum': '11.9', 'spartan3e float sum': '20.1' };   // (as it is said)
  for (const [name, family, clock, routed] of ROUTED) {
    for (const lang of ['vhdl', 'verilog']) {
      const r = cToHdl(LOOPS[name], { file: 'f.c', lang, clock, family });
      assert.deepEqual([r.ok, r.diagnostics], [true, []], name);
      const slow = r.report.slowLoops;
      assert.equal(slow.length > 0, routed > clock, `${family} ${name} at ${clock} ns: routed ${routed}, ${JSON.stringify(slow)}`);
      const { warnings } = cReportLines(r, { path: 'f.c', clock });
      assert.deepEqual(warnings, slow.map((l) => `WARNING:SilinxC - "f.c" line 2: this pipelined loop may not reach the ${clock} ns clock: a path of about ${PATH[`${family} ${name}`]} ns in one cycle once placed and routed; an ap_clk of that period, or longer, makes it fit`));
    }
  }
});

test('#10292 a clock it fits in one of its few stages, or a family not measured: the loop is not said to miss it by this count', () => {
  const at = (o) => cToHdl(LOOPS['float sum'], { file: 'f.c', lang: 'verilog', ...o }).report.slowLoops;
  assert.deepEqual(at({ clock: 60, family: 'artix7' }), []);
  assert.deepEqual(at({ clock: 10, family: 'lut4' }), []);
  // (the lut4 families keep the schedule's own rule: the same hardware on both, one warned)
  const hdl = (family) => cToHdl(LOOPS['float sum'], { file: 'f.c', lang: 'verilog', clock: 10, family }).hdl;
  assert.equal(hdl('lut4'), hdl('artix7'));
});

test('#10292 an element of an array of registers: its multiplexers a tree, not a level each; a loop that reads one so and meets its clock is not said to miss it', () => {
  // (x == 0 ? a0 : x == 1 ? a1 : ...; eight elements)
  const pick = (count) => (i, n, k) => { let y = i('z', 32); for (let j = 0; j < count; j++) y = n('mux', [n('eq', [i('x', 32), k(j, 32)], 1), i(`a${j}`, 32), y], 32); return y; };
  for (const family of ['artix7', 'spartan3e']) {
    assert.ok(period(pick(8), family) < period(pick(1), family) + 6 * (family === 'artix7' ? 1 : 1.5), `${family}: ${period(pick(8), family)}`);
    assert.ok(period(pick(8), family) > period(pick(1), family), family);
  }
});

test('#10292 a multiplexer that keeps a register\'s own value is its enable, not a level of logic', () => {
  const g = new Graph(), reg = (k, w) => g.add('reg', [], U(w), { port: { key: `reg:${k}` } });
  const r = reg('r', 32), other = reg('q', 32), stall = reg('stall', 1), d = g.add('in', [], U(32), { port: { key: 'd' } });
  const hold = g.add('mux', [stall, r, d], U(32)), held = g.add('mux', [stall, d, r], U(32)), moves = g.add('mux', [stall, other, d], U(32));
  assert.deepEqual(loadsOf(g, 'r', hold), [stall, d]);
  assert.deepEqual(loadsOf(g, 'r', held), [stall, d]);
  assert.deepEqual(loadsOf(g, 'r', moves), [moves]);
  assert.deepEqual(loadsOf(g, 'r', d), [d]);
});

test('#10292 a product alone between registers is not said to miss the clock; the margin over it, by family', () => {
  const alone = loop('int a[16], int b[16], int c', 'b[i] = a[i] * c;');
  assert.deepEqual(cToHdl(alone, { file: 'f.c', lang: 'verilog', clock: 8, family: 'artix7' }).report.slowLoops, []);
  assert.equal(period(two('mul', 32, 64), 'artix7'), 0);
  assert.ok(period(product(32), 'artix7') > 9);
  assert.deepEqual([[10.9, 'artix7'], [11.1, 'artix7'], [10, 'spartan3e'], [10.1, 'spartan3e']].map(([ns, family]) => missesClock(ns, 10, family)), [false, true, false, true]);
});

test('#10350 an AXI master whose own path misses the clock is said to, as an estimate; within a quarter of the clock, or in a family not measured, nothing', () => {
  // (routed on the Artix-7 for 10 ns: masters of single elements 16.0 ns, estimated 17.4; of arrays 25 to 36.6, estimated 23.4; on
  // the Spartan-3E for 20 ns: 26.8, 27.1, 41.1, 42.9 and 55.0 ns, estimated 25.5, 30.8, 40.0, 40.0 and 40.0)
  const src = (n) => `void f(int *a, int *b) {\n#pragma HLS INTERFACE m_axi port=a depth=${n} bundle=g\n#pragma HLS INTERFACE m_axi port=b depth=${n} bundle=g\n  for (int i = 0; i < ${n}; i++) b[i] = a[i] + 1;\n}\n`;
  const said = (text, o, lang = 'verilog') => {
    const g = cToHdl(text, { file: 'a.cpp', top: 'f', lang, ...o });
    assert.deepEqual(g.diagnostics, []);
    return [g.hdl, cReportLines(g, { path: 'a.cpp', lang, clock: o.clock ?? 10, clockFrom: 'the default' }).warnings];
  };
  const text = (ns, clock) => `WARNING:SilinxC - "a.cpp": the function's AXI master (m_axi) may not reach the ${clock} ns clock: a path of about ${ns} ns in one cycle once placed and routed (an estimate, often too low); the implementation's timing report gives the ap_clk it needs`;
  for (const lang of ['vhdl', 'verilog']) {
    assert.deepEqual(said(src(40), { family: 'artix7', clock: 10 }, lang)[1], [text(23, 10)], lang);
    assert.deepEqual(said(src(1), { family: 'artix7', clock: 10 }, lang)[1], [text(17, 10)], lang);
  }
  assert.deepEqual(said(src(40), {})[1], [text(23, 10)]);   // (no clock given: the default's)
  assert.deepEqual([20, 40].map((clock) => said(src(40), { family: 'spartan3e', clock })[1].filter((l) => /AXI master/.test(l))), [[text(40, 20)], []]);
  // (18.7 ns, and a quarter more, are 23.4: said just under it, not just over)
  assert.deepEqual([18, 19, 40].map((clock) => said(src(40), { family: 'artix7', clock })[1]), [[text(23, 18)], [], []]);
  assert.deepEqual(said(src(40), { family: 'lut4', clock: 10 })[1].filter((l) => /AXI master/.test(l)), []);
  // (registers over s_axilite alone: no master, nothing of it)
  const lite = 'int f(int a) {\n#pragma HLS INTERFACE s_axilite port=a\n#pragma HLS INTERFACE s_axilite port=return\n  return a + 1;\n}\n';
  assert.deepEqual(said(lite, { family: 'artix7', clock: 5 })[1], []);
});
