// The copies of a loop unrolled by a factor and pipelined, on both ports of the memories (#2247): the cycles co-simulated in
// VHDL and in Verilog, the II and its warning; what keeps an II kept, the C's results.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cosimulate } from '../core/c-cosim.js';
import { cToHdl } from '../core/c-hdl.js';
import { Graph } from '../core/c-graph.js';
import { indexParts, neverSame, sharedPorts } from '../core/c-ports.js';
import { iterationsApart } from '../core/c-iter-apart.js';

const U = (n) => `\n#pragma HLS UNROLL factor=${n}\n`;
const SRC = (body, pre = '') => `${pre}void f(int a[32], int c[32], int k) {
  ${body}
}
int main() {
  int a[32], c[32];
  for (int i = 0; i < 32; i++) { a[i] = i * 7 + 1; c[i] = i; }
  f(a, c, 3);
  f(c, a, 5);
  return 0;
}
`;
const loop = (n, body, head = 'int i = 0; i < 32; i++') => `for (${head}) {${U(n)} ${body} }`;
const TWO = (mem, n) => `the memory '${mem}' has two ports, accessed ${n} times an iteration`, ONE = (mem, n) => `the memory '${mem}' has one port, accessed ${n} times an iteration`;
const DEP = (mem, x, y) => `a dependence: another iteration's ${x} of the memory '${mem}' must come after this one's ${y}`;

// (the body -> the II, the cycles of a call co-simulated, why the II is over 1)
const CASES = {
  'two copies: an iteration a cycle': [loop(2, 'c[i] = a[i] + k;'), 1, 19],
  'four': [loop(4, 'c[i] = a[i] + k;'), 2, 19, TWO('a', 4)],
  'eight': [loop(8, 'c[i] = a[i] + k;'), 4, 19, TWO('a', 8)],
  'a sum': [`int s = 0; ${loop(2, 's += a[i];')} c[k] = s;`, 1, 19],
  'counted down': [loop(4, 'c[i] = a[i] + k;', 'int i = 31; i >= 0; i--'), 2, 19, TWO('a', 4)],
  'counted by two': [loop(4, 'c[i] = a[i + 1] + k;', 'int i = 0; i < 32; i += 2'), 2, 11, TWO('a', 4)],
  'written under a condition': [loop(2, '{ int v = a[i]; if (v & k) c[i] = v; }'), 1, 19],
  'a count not a multiple: the copies past it do nothing': [loop(4, 'c[i] = a[i] + k;', 'int i = 0; i < 10; i++'), 2, 9, TWO('a', 4)],
  'a count not a multiple, a counter of the function: an exit between the copies': [`int i; ${loop(4, 'c[i] = a[i] + k;', 'i = 0; i < 10; i++')}`, 3, 12, DEP('c', 'write', 'write')],
};
const said = (g) => g.diagnostics.map((d) => `${d.severity}: ${d.message}`);
const auto = (ii, why) => (why ? [`warning: this loop is pipelined automatically, as Vitis HLS does (II=1): II=${ii} made (${why}); #pragma HLS PIPELINE off in it turns that off`] : []);
const measured = (src) => ['vhdl', 'verilog'].map((lang) => {
  const r = cosimulate(src, { file: 'a.cpp', top: 'f', lang });
  assert.deepEqual([r.errors, r.mismatches, r.pass], [[], [], true], lang);
  return [r.gen.report.loops.at(-1).ii, r.latency.max, said(r.gen)];
});
for (const [name, [body, ii, cycles, why]] of Object.entries(CASES)) test(`#2247 an unrolled loop on both ports: ${name}`, () => {
  for (const r of measured(SRC(body))) assert.deepEqual(r, [ii, cycles, auto(ii, why)]);
});

// (the C's results where the copies do depend on one another, or are not proved not to)
const KEPT = {
  'each element of the one before': [loop(4, 'c[i + 1] = c[i] + a[i];', 'int i = 0; i < 28; i++'), 8, 58, DEP('c', 'read', 'write')],
  'an index read from a memory': [loop(4, 'c[a[i] & 31] += i;'), 8, 67, DEP('c', 'read', 'write')],
  'writes of an index not proved apart': [loop(4, 'c[(i * k) & 15] = a[i];'), 4, 35, DEP('c', 'write', 'write')],
  'left by a break': [loop(4, 'if (a[i] > 70) break; c[i] = a[i] + 1;'), 5, 42, "a dependence: the next iteration reads 'i' before this one has written it"],
};
for (const [name, [body, ii, cycles, why]] of Object.entries(KEPT)) test(`#2247 an unrolled loop, its II kept: ${name}`, () => {
  for (const r of measured(SRC(body))) assert.deepEqual(r, [ii, cycles, auto(ii, why)]);
});

test('#2247 the memories of one port, and what is not unrolled: as before', () => {
  const pragma = (type) => `#pragma HLS INTERFACE ap_memory port=a storage_type=${type}\n#pragma HLS INTERFACE ap_memory port=c storage_type=${type}\n  `;
  const g = cToHdl(SRC(pragma('ram_1p') + loop(4, 'c[i] = a[i] + k;')), { file: 'a.cpp', top: 'f' });
  assert.deepEqual([g.report.loops[0].ii, said(g)], [4, auto(4, ONE('a', 4))]);
  assert.ok(!g.ports.some((p) => /1$/.test(p.name)));
  const plain = cToHdl(SRC(`${pragma('ram_t2p')}for (int i = 0; i < 32; i++) c[i] = a[i] + k;`), { file: 'a.cpp', top: 'f' });
  assert.deepEqual([plain.report.loops[0].ii, said(plain)], [1, []]);
});

test('#2247 a function\'s loop of two counts, a template\'s: each its own', () => {
  const src = SRC('g<8>(a, c); g<11>(c, a);', `template <int N> void g(int a[32], int c[32]) {\n  ${loop(2, 'c[i] = a[i] + N;', 'int i = 0; i < N; i++')}\n}\n`);
  for (const lang of ['vhdl', 'verilog']) {
    const r = cosimulate(src, { file: 'a.cpp', top: 'f', lang });
    assert.deepEqual([r.errors, r.mismatches, r.gen.report.loops.map((l) => l.trip)], [[], [], [8, 11]], lang);
  }
});

test('#2247 the ports shared: one, then the other; none where it is no gain', () => {
  const ops = (...mems) => mems.map((mem) => ({ mem })), two = (m) => m !== 'x';
  assert.deepEqual(sharedPorts(ops('a', 'a', 'x', 'a', 'x'), two), ['a', 'a#1', 'x', 'a', 'x']);
  assert.equal(sharedPorts(ops('a', 'a#1'), two), null);
  assert.equal(sharedPorts(ops('a', 'a#1', 'a'), two), null);
  assert.equal(sharedPorts(ops('x', 'x'), two), null);
  assert.equal(sharedPorts(ops('a'), two), null);
  assert.equal(sharedPorts([{ mem: 'fifo:s', stream: true }, { mem: 'fifo:s', stream: true }], two), null);
});

test('#2247 two indexes never the same: of one variable, right modulo the narrowest width', () => {
  const g = new Graph(), T = { w: 32, s: true }, A = { w: 5, s: false };
  const i = g.add('reg', [], T, { port: { key: 'i', name: 'i' } }), j = g.add('reg', [], T, { port: { key: 'j', name: 'j' } });
  const plus = (x, k, t = T) => g.add('add', [x, g.const(k, t)], t), at = (x) => g.add('ext', [x], A), same = neverSame(g);
  assert.deepEqual([same(at(i), at(plus(i, 1))), same(at(i), at(i)), same(at(plus(i, 32)), at(i)), same(at(i), at(j))], [true, false, false, false]);
  assert.deepEqual([same(g.const(3, A), g.const(4, A)), same(g.const(3, A), g.const(3, A)), same(g.const(3, A), at(i))], [true, false, false]);
  assert.deepEqual(indexParts(g, at(g.add('sub', [i, g.const(3, T)], T))), { base: i, k: -3n, w: 5 });
  // (in a machine one adder: i + 1 + 1 is i + 2; a subtraction after it kept, a float's exponent, its two results both read)
  assert.notEqual(plus(plus(i, 1), 1), plus(i, 2));
  g.steps = true;
  assert.equal(plus(plus(i, 2), 1), plus(i, 3));
  assert.notEqual(g.add('sub', [plus(i, 5), g.const(3, T)], T), plus(i, 2));
});

test('#2247 the iterations apart of two indexes', () => {
  const g = new Graph(), T = { w: 32, s: true }, A = { w: 5, s: false };
  const i = g.add('reg', [], T, { port: { key: 'i', name: 'i' } }), n = g.add('reg', [], T, { port: { key: 'n', name: 'n' } }), v = g.add('reg', [], T, { port: { key: 'v', name: 'v' } });
  const plus = (x, k) => (k ? g.add('add', [x, g.const(k, T)], T) : x), at = (x) => g.add('ext', [x], A);
  const by = (step, trip) => iterationsApart({ g, updates: [[i, plus(i, step)], [v, g.add('mul', [v, v], T)]], varying: new Set(), trip }).between;
  // (by two: i now is the next iteration's i - 2, never its i + 1)
  assert.deepEqual([by(2, 16)(at(plus(i, 2)), at(i)), by(2, 16)(at(plus(i, 1)), at(i)), by(2, 16)(at(plus(i, 4)), at(i))], [1, Infinity, 2]);
  assert.equal(by(2, 16)(at(i), at(plus(i, 2))), 15);   // (round the 5 bits of the address)
  assert.equal(by(1, 4)(at(plus(i, 4)), at(i)), Infinity);
  assert.equal(by(1, 5)(at(plus(i, 4)), at(i)), 4);
  assert.deepEqual([by(2, null)(at(n), at(plus(n, 1))), by(2, null)(at(n), at(i)), by(2, null)(at(v), at(plus(v, 1)))], [Infinity, 1, 1]);
  assert.equal(by(2, null)(g.const(1, A), g.const(2, A)), Infinity);
});

test('#2247 #9882 more multiplier blocks than the device has: on one port again, said; none said where it takes no fewer', () => {
  const MUL = SRC(loop(2, 'c[i] = a[i] * k;')), most = (mults) => {
    const out = ['vhdl', 'verilog'].map((lang) => {
      const r = cosimulate(MUL, { file: 'a.cpp', top: 'f', lang, family: 'spartan3e', mults, luts: 1920 });
      assert.deepEqual([r.errors, r.mismatches, r.pass], [[], [], true], lang);
      return [r.gen.made, r.gen.report.loops[0].ii, r.latency.max, said(r.gen)];
    });
    assert.deepEqual(out[0], out[1]);
    return out[0];
  };
  assert.deepEqual(most(20), [6, 1, 19, []]);
  assert.deepEqual(most(4), [3, 2, 35, [...auto(2, "the memory 'a' is accessed 2 times an iteration on one of its two ports"), "warning: this loop's accesses are not shared between its memories' two ports: about 6 multiplier blocks, 4 at most"]]);
});

// (not pipelined: the copies of an iteration together, the next iteration once it has ended; the cycles an iteration, a call's)
const OFF = '\n#pragma HLS PIPELINE off\n';
const APART = {
  'four copies': [loop(4, `${OFF}c[i] = a[i] + k;`), 3, 26],
  'each element of the one before': [loop(4, `${OFF}c[i + 1] = c[i] + a[i];`, 'int i = 0; i < 28; i++'), 8, 58],
  'an index read from a memory': [loop(4, `${OFF}c[a[i] & 31] += i;`), 9, 74],
  'a sum': [`int s = 0; ${loop(4, `${OFF}s += a[i];`)} c[k] = s;`, 3, 26],
};
for (const [name, [body, ii, cycles]] of Object.entries(APART)) test(`#2247 an unrolled loop not pipelined, its copies together: ${name}`, () => {
  for (const lang of ['vhdl', 'verilog']) {
    const r = cosimulate(SRC(body), { file: 'a.cpp', top: 'f', lang }), l = r.gen.report.loops.at(-1);
    assert.deepEqual([r.errors, r.mismatches, r.pass, said(r.gen)], [[], [], true, []], lang);
    // (no iteration beside another; the report's cycles those co-simulated)
    assert.deepEqual([l.pipeline, l.ii, l.depth <= l.ii, r.gen.report.latency.max, r.latency.max], [null, ii, true, cycles, cycles], lang);
  }
});

test('#2247 an unrolled loop not pipelined, as before: a branch, an exit between its copies, PIPELINE off alone, few multiplier blocks', () => {
  const made = (body, o = {}) => { const g = cToHdl(SRC(body), { file: 'a.cpp', top: 'f', ...o }); return [g.report.loops[0].depth, said(g)]; };
  assert.deepEqual(made(loop(4, `${OFF}if (a[i] > k) c[i] = a[i];`)), [undefined, []]);
  assert.deepEqual(made(loop(4, `${OFF}c[i] = a[i] + k;`, 'int i = 0; i < 10; i++')), [3, []]);   // (a count not a multiple)
  assert.deepEqual(made(`int i; ${loop(4, `${OFF}c[i] = a[i] + k;`, 'i = 0; i < 10; i++')}`), [undefined, []]);
  assert.deepEqual(made(`for (int i = 0; i < 32; i++) {${OFF}c[i] = a[i] + k; }`), [undefined, []]);
  const mul = loop(4, `${OFF}c[i] = a[i] * k;`), how = { family: 'spartan3e', luts: 1920 };
  assert.deepEqual(made(mul, { ...how, mults: 20 })[1], []);
  assert.deepEqual(made(mul, { ...how, mults: 4 }), [undefined, ["warning: this loop's copies are made one after another: about 6 multiplier blocks, 4 at most"]]);
});
