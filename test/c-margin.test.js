// Silinx HLS (#10292): a design with half the clock's period left for its wires, kept only where it costs almost nothing.
// The designs that take it, co-simulated with the C in VHDL and in Verilog against the one without; and those that must
// not: a cycle more in a short one, registers, LUTs, ports, warnings, an II, a latency not known, no device, a family not
// measured both ways.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cToHdl } from '../core/c-hdl.js';
import { cosimulate } from '../core/c-cosim.js';
import { UNCERTAINTY } from '../core/c-timing.js';
import { hasMargin, withMargin, worthIt } from '../core/c-margin.js';

const LOOP = (args, body, decl = '') => `${args} {\n  ${decl}for (int i = 0; i < 64; i++) {\n#pragma HLS PIPELINE\n    ${body}\n  }\n`;
const TB = (top, call) => `int main(void) {\n  int a[64], b[64], r[64], s = 0;\n  for (int i = 0; i < 64; i++) { a[i] = i * 7919 - 100000; b[i] = 65537 * i ^ 0x5a5a; r[i] = 0; }\n`
  + `  for (int k = -2; k < 3; k++) { ${call} for (int i = 0; i < 64; i++) s ^= r[i]; }\n  return s == 0x7fffffff;\n}\n`;
const SQRT = `int f(int a) {\n  unsigned x = a, r = 0, b = 1u << 30;\n  for (int i = 0; i < 16; i++) {\n    unsigned t = r + b;\n    if (x >= t) { x -= t; r = (r >> 1) + b; } else r >>= 1;\n    b >>= 2;\n  }\n  return r;\n}\n`;
const SUM = `${LOOP('void f(const int a[64], int c, int r[64])', 'r[i] = ((a[i] + c) ^ i) + (a[i] - i) + c;')}}\n`;
const WIDE = `${LOOP('void f(const int a[64], const int b[64], int c, int r[64])', 'int t = a[i] - (b[i] - c), u = b[i] - (c - a[i]), v = c - (a[i] - b[i]);\n    r[i] = (t - (u - v)) ^ (u - (v - t)) ^ (v - (t - u));')}}\n`;
const ACC = `${LOOP('int f(const int a[64], int c)', 'int t = c - (a[i] - (i - s)); s = 5 - t;', 'int s = 0;\n  ')}  return s;\n}\n`;
const ACC_WARNING = /^#pragma HLS PIPELINE II=1: II=2 made/;
// [source, its test bench's call, its warnings]
const KEPT = {
  'a square root by its bits': [SQRT, 'r[0] = f(k * 1234567);', []],
  'a pipelined sum': [SUM, 'f(a, k, r);', []],
  'three paths crossed': [WIDE, 'f(a, b, k, r);', []],
  'a sum carried from an iteration to the next, its II kept': [ACC, 'r[0] = f(a, k);', [ACC_WARNING]],
};
const DEVICE = { luts: 20800, mults: 90, clock: 10 };
const made = (src, o = {}) => cToHdl(src, { file: 't.c', lang: 'vhdl', ...DEVICE, ...o });
const exactly = (diagnostics, expected, what) => {
  assert.equal(diagnostics.length, expected.length, `${what}: ${diagnostics.map((d) => d.message).join('; ')}`);
  expected.forEach((re, k) => { assert.match(diagnostics[k].message, re); assert.equal(diagnostics[k].severity, 'warning'); });
};

for (const [name, [src, call, warnings]] of Object.entries(KEPT)) {
  test(`#10292 ${name}: half the period left for the wires, for at most 3 % more cycles, co-simulated`, () => {
    for (const lang of ['vhdl', 'verilog']) {
      const g = made(src, { lang }), was = made(src, { lang, uncertainty: UNCERTAINTY }), now = made(src, { lang, uncertainty: 0.5 });
      assert.notEqual(now.hdl, was.hdl);
      assert.equal(g.hdl, now.hdl, 'the design with more room');
      exactly(g.diagnostics, warnings, lang);
      assert.deepEqual(g.ports, was.ports);
      assert.deepEqual(g.report.loops.map((l) => l.ii), was.report.loops.map((l) => l.ii));
      const r = cosimulate(`${src}${TB('f', call)}`, { file: 't.c', lang, top: 'f', ...DEVICE });
      assert.deepEqual([r.ok, r.pass, r.calls, r.mismatches, r.errors], [true, true, 5, [], []], lang);
      assert.equal(r.gen.hdl.length > 0 && r.gen.report.latency.max, g.report.latency.max);
      assert.ok(g.report.latency.max <= was.report.latency.max * 1.03, `${was.report.latency.max} -> ${g.report.latency.max}`);
    }
  });
}

test('#10292 not where it costs: a short function a cycle longer, a loop whose iterations are not known; as it was', () => {
  const short = 'int f(int a, int b, int c, int d) {\n  static int s = 0;\n  int t = 3 - (a - (b - s)); s = t;\n  return 7 - (c - (d - t));\n}\n';
  const unknown = 'int f(const int a[64], int n, int c) {\n  int s = 0;\n  for (int i = 0; i < n; i++) {\n#pragma HLS PIPELINE\n    int t = a[i & 63] - (c - (i - a[i & 63])); s ^= t - (5 - t);\n  }\n  return s;\n}\n';
  for (const [src, warnings] of [[short, []], [unknown, [/^the number of iterations of this loop is not known: its latency is unknown/]]]) for (const lang of ['vhdl', 'verilog']) {
    const g = made(src, { lang }), was = made(src, { lang, uncertainty: UNCERTAINTY });
    assert.notEqual(made(src, { lang, uncertainty: 0.5 }).hdl, was.hdl, 'the other one is another design');
    assert.equal(g.hdl, was.hdl);
    exactly(g.diagnostics, warnings, lang);
  }
});

test('#10292 only for a device of a family routed both ways: none given, or a Spartan-3E, as it was', () => {
  assert.deepEqual(['artix7', 'spartan3e', 'lut4', 'toString'].map(hasMargin), [true, false, false, false]);
  for (const o of [{ luts: null }, { luts: undefined }, { family: 'spartan3e' }, { family: 'lut4' }]) {
    assert.equal(made(SUM, o).hdl, made(SUM, { ...o, uncertainty: UNCERTAINTY }).hdl, JSON.stringify(o));
  }
});

test('#10292 observed: the design kept is the last made, and the same', () => {
  const seen = [];
  assert.equal(made(SUM, { observe: (x) => seen.push(x.kind) }).hdl, made(SUM).hdl);
  const alone = [];
  made(SUM, { uncertainty: 0.5, observe: (x) => alone.push(x.kind) });
  assert.deepEqual(seen, alone);
});

test('#10292 the sub-modules and a region\'s processes follow the choice of the whole design', () => {
  const sub = `static void g(const int a[64], int c, int r[64]) {\n#pragma HLS INLINE off\n  for (int i = 0; i < 64; i++) r[i] = 7 - (a[i] - (c - (i - (a[i] - c))));\n}\nvoid f(const int a[64], int c, int r[64]) {\n  g(a, c, r);\n}\n`;
  const flow = 'static void p(const int a[64], int c, int t[64]) {\n  for (int i = 0; i < 64; i++) t[i] = 7 - (a[i] - (c - (i - a[i])));\n}\nstatic void q(const int t[64], int r[64]) {\n  for (int i = 0; i < 64; i++) r[i] = 3 - (t[i] - (i - (9 - t[i])));\n}\n'
    + 'void f(const int a[64], int c, int r[64]) {\n#pragma HLS DATAFLOW\n  int t[64];\n  p(a, c, t);\n  q(t, r);\n}\n';
  for (const src of [sub, flow]) for (const lang of ['vhdl', 'verilog']) {
    const all = [UNCERTAINTY, 0.5].map((uncertainty) => made(src, { lang, uncertainty }).hdl);
    assert.notEqual(all[0], all[1]);
    assert.ok(all.includes(made(src, { lang }).hdl), 'one of the two, whole');
    const r = cosimulate(`${src}${TB('f', 'f(a, k, r);')}`, { file: 't.c', lang, top: 'f', ...DEVICE });
    assert.deepEqual([r.ok, r.pass, r.calls, r.mismatches, r.errors], [true, true, 5, [], []], lang);
  }
});

// (a design as worthIt reads it)
const design = ({ min = 10, max = 100, regs = 1000, luts = 1000, ports = [{ name: 'a', dir: 'in', w: 32 }], diagnostics = [], report = {}, ...o } = {}) =>
  ({ ok: true, ports, diagnostics, logic: { regs, luts }, report: { sequential: true, latency: { min, max }, loops: [{ pipeline: true, ii: 1 }], ...report }, ...o });
const warning = (line) => ({ file: 't.c', line, col: 1, severity: 'warning', message: 'w' });

test('#10292 worthIt: the limits, each at its edge and past it', () => {
  const was = design();
  for (const o of [{}, { max: 103 }, { max: 90, min: 9 }, { regs: 1250 }, { luts: 1100 }, { regs: 10, luts: 10 }]) assert.equal(worthIt(design(o), was), true, JSON.stringify(o));
  for (const o of [{ max: 104 }, { min: 11 }, { regs: 1251 }, { luts: 1101 }, { ok: false }, { logic: null }, { ports: [{ name: 'a', dir: 'in', w: 33 }] }, { ports: [] },
    { report: { loops: [{ pipeline: true, ii: 2 }] } }, { report: { pipeline: { ii: 2 } } }]) assert.equal(worthIt(design(o), was), false, JSON.stringify(o));
  // (a small design: 128 bits more, though over a quarter)
  assert.equal(worthIt(design({ regs: 228 }), design({ regs: 100 })), true);
  assert.equal(worthIt(design({ regs: 229 }), design({ regs: 100 })), false);
  // (a loop not pipelined: its cycles are the latency's)
  const plain = (ii) => design({ report: { loops: [{ ii }] } });
  assert.equal(worthIt(plain(5), plain(4)), true);
});

test('#10292 worthIt: a warning more, no; one less, yes; a latency not known on either side, no', () => {
  const w = design({ diagnostics: [warning(3)] });
  assert.equal(worthIt(w, design()), false);
  assert.equal(worthIt(design({ diagnostics: [warning(4)] }), w), false);
  assert.equal(worthIt(design(), w), true);
  assert.equal(worthIt(w, w), true);
  for (const [now, was] of [[{ max: null }, {}], [{}, { max: null }], [{ max: null }, { max: null }], [{ report: { latency: undefined } }, {}]]) assert.equal(worthIt(design(now), design(was)), false, JSON.stringify([now, was]));
});

test('#10292 worthIt: a warning\'s estimate of the LUTs or of the blocks may differ, no other figure', () => {
  const says = (message) => design({ diagnostics: [{ ...warning(3), message }] });
  const same = (a, b) => worthIt(says(a), says(b));
  assert.equal(same('not unrolled: about 1380 LUTs, 606 without', 'not unrolled: about 1380 LUTs, 629 without'), true);
  assert.equal(same('takes about 12 multiplier blocks; the device has 4', 'takes about 11 multiplier blocks; the device has 4'), true);
  // (a loop not unrolled is so whatever the reason)
  const not = "this loop's inner loops are not unrolled over its arrays' memories: ";
  assert.equal(same(`${not}about 1380 LUTs, 606 without`, `${not}about 1290 LUTs, over half the device's 2000`), true);
  assert.equal(same('II=3 made', 'II=2 made'), false);
  assert.equal(same('the least is 3 cycles', 'the least is 2 cycles'), false);
});

test('#10292 worthIt: a region\'s interval, and each task\'s latency, which no region counts', () => {
  const region = (max, task) => design({ report: { loops: [], interval: { min: 10, max }, processes: [{ latency: { min: 1, max: 500 } }, { task: true, latency: { min: 10, max: task } }] } });
  assert.equal(worthIt(region(51, 103), region(50, 100)), true);
  assert.equal(worthIt(region(52, 100), region(50, 100)), false);
  assert.equal(worthIt(region(50, 104), region(50, 100)), false);
  assert.equal(worthIt(region(50, null), region(50, 100)), false);
});

test('#10292 worthIt: a warning of the C Synthesis Report more (a slow loop, the multipliers, the AXI master), no', () => {
  const slow = (...lines) => ({ slowLoops: lines.map((line) => ({ line, ns: 11 })) });
  const said = (now, was) => worthIt(design({ report: now }), design({ report: was }), 10);
  assert.deepEqual([said(slow(3), {}), said(slow(4), slow(3)), said({ unitsNs: 10.1 }, { unitsNs: 9 }), said({ busNs: 13 }, {})], [false, false, false, false]);
  assert.deepEqual([said(slow(3), slow(3)), said({}, slow(3)), said({ unitsNs: 10 }, { unitsNs: 9 }), said({ unitsNs: 12 }, { unitsNs: 11 }), said({ busNs: 13 }, { busNs: 14 })], [true, true, true, true, true]);
});

test('#10292 what the report says is proved the least: only where the schedule that fills the clock proves it', () => {
  const loop = (depth, least) => ({ pipeline: true, ii: 1, depth, ...(least ? { least } : {}) });
  const kept = (now, was) => withMargin(design({ report: was }), { family: 'artix7', clock: 10 }, () => design({ report: now, hdl: 'room' })).report;
  const own = { ii: 1, depth: true }, why = { ii: 1, depth: true, why: 'x' };
  assert.deepEqual(kept({ loops: [loop(4, own), loop(3, own), loop(3, own)] }, { loops: [loop(3, why), loop(3, own), loop(3)] }).loops,
    [loop(4, { ...why, depth: false }), loop(3, own), loop(3)]);
  const chain = (cycles, least) => ({ state: 2, cycles, least });
  assert.deepEqual(kept({ chains: [chain(3, true)] }, { chains: [chain(2, true)] }).chains, [chain(3, false)]);
  assert.deepEqual(kept({ chains: [chain(2, true)] }, { chains: [chain(2, false)] }).chains, [chain(2, false)]);
});

test('#10292 withMargin: made once more only when it may be kept', () => {
  let n = 0;
  const make = (o) => (u) => { n++; assert.equal(u, 0.5); return design({ hdl: 'room', ...o }); };
  const plain = design();
  assert.equal(withMargin(plain, { family: 'artix7', clock: 10 }, make({ max: 200 })), plain);
  assert.equal(withMargin(plain, { family: 'artix7', clock: 10 }, make({ max: 101 })).report.latency.max, 101);
  assert.equal(n, 2);
  for (const [p, family] of [[plain, 'spartan3e'], [{ ok: false }, 'artix7'], [{ ok: true, report: { sequential: false } }, 'artix7']]) assert.equal(withMargin(p, { family, clock: 10 }, make({})), p);
  assert.equal(n, 2);
});

test('#10292 withMargin: the same HDL is the first design; the one with more room says the warnings as the first does', () => {
  const says = (message, o) => design({ diagnostics: [{ ...warning(3), message }, warning(5)], ...o });
  const plain = says('about 20 LUTs, 9 without', { hdl: 'a' }), kept = (now) => withMargin(plain, { family: 'artix7', clock: 10 }, () => now);
  assert.equal(kept(says('about 30 LUTs, 9 without', { hdl: 'a' })), plain);
  const g = kept(says('about 30 LUTs, 8 without', { hdl: 'b' }));
  assert.deepEqual([g.hdl, g.diagnostics], ['b', plain.diagnostics]);
  assert.deepEqual(kept(design({ hdl: 'b', diagnostics: [warning(5)] })).diagnostics, [warning(5)]);
});
