// Silinx HLS: a pipeline's iterations that may reach the same element of a memory (core/c-iter-apart.js, #9794): the read of
// one after the write of the one before, a write after the reads and writes before it, the II raised for it with its warning;
// an index that moves at every iteration keeps the II. Each co-simulated in VHDL and Verilog against its C's results.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cosimulate } from '../core/c-cosim.js';
import { iterationsApart } from '../core/c-iter-apart.js';
import { Graph } from '../core/c-graph.js';

const CHAIN = '(a[i] + 3) * (a[i] - i) * (a[i] + 7)';
const design = (body, { pragma = '', trip = 16, before = '' } = {}) => `#include <stdio.h>
int f(int a[64], int b[64], int n) {
  int s = 0;
  ${before}
  for (int i = 0; i < ${trip}; i++) {
#pragma HLS PIPELINE
${pragma}
    ${body}
  }
  return s;
}
int main(void) {
  int a[64], b[64];
  for (int i = 0; i < 64; i++) { a[i] = (i * 37) ^ 21; b[i] = 1000 - i * 3; }
  printf("%d", f(a, b, 3));
  for (int i = 0; i < 64; i++) printf(" %d", b[i]);
  return 0;
}
`;
/** Co-simulated in both languages, the results the C's; its warnings (the II made, why) and its II. */
function both(src, label) {
  let out;
  for (const lang of ['vhdl', 'verilog']) {
    const r = cosimulate(src, { file: 't.c', lang, top: 'f' });
    assert.deepEqual(r.errors, [], `${label} ${lang}`);
    assert.deepEqual([r.ok, r.pass, r.mismatches], [true, true, []], `${label} ${lang}`);
    const now = { ii: r.gen.report.loops[0].ii, warnings: r.gen.diagnostics.map((d) => d.message) };
    if (out) assert.deepEqual(now, out, `${label} ${lang}`);
    out = now;
  }
  return out;
}
const PORT = "#pragma HLS PIPELINE II=1: II=2 made (the memory 'b' has one port, accessed 2 times an iteration)";
const waits = (ii, later, first) => `#pragma HLS PIPELINE II=1: II=${ii} made (a dependence at this clock: another iteration's ${later} of the memory 'b' must come after this one's ${first})`;

test('#9794 an element the next iteration may read again: its read after the write, the II raised and said', () => {
  for (const [kind, body, opts] of [
    ['an index the loop does not change', `b[n] = b[n] * ${CHAIN};`],
    ['an index computed of what it does not change', `b[n * 2 + 1] = b[n * 2 + 1] * ${CHAIN};`],
    ['an index read from a memory', `int k = a[i] & 3; b[k] = b[k] * ${CHAIN};`],
    ['an index that comes back', `int k = i & 3; b[k] = b[k] * ${CHAIN};`],
    ['a narrow variable that wraps to one element', `unsigned char k = i * 64; b[k & 63] = b[k & 63] * ${CHAIN};`],
    ['a counter set back after two', `b[j] = b[j] * ${CHAIN}; if (j == 1) j = 0; else j++;`, { before: 'int j = 0;' }],
    ['a counter set back by another value', `b[j] = b[j] * ${CHAIN}; if (j == n) j = 0; else j++;`, { before: 'int j = 0;' }],
    ['a counter set back and another', `b[j + i] = b[j + i] * ${CHAIN}; if (j == 4) j = 0; else j++;`, { before: 'int j = 0;' }],
  ]) {
    const r = both(design(body, opts), kind);
    assert.ok(r.ii > 2, `${kind}: II=${r.ii}`);
    assert.deepEqual(r.warnings, [waits(r.ii, 'read', 'write')], kind);
  }
});

test('#9794 a later iteration\'s write after this one\'s late read, and after its late write', () => {
  const K = `int k = (a[i] * ${CHAIN}) & 31;`;
  const read = both(design(`b[i] = i; ${K} s += b[k];`), 'late read');
  assert.ok(read.ii > 2);
  assert.deepEqual(read.warnings, [waits(read.ii, 'write', 'read')]);
  const write = both(design(`b[i] = i; ${K} b[k] = k + 100;`), 'late write');
  assert.ok(write.ii > 2);
  assert.deepEqual(write.warnings, [waits(write.ii, 'write', 'write')]);
});

test('#9794 an index that moves at every iteration: the II of the port, as before', () => {
  for (const [kind, body, opts] of [
    ['the counter', `b[i] = b[i] * ${CHAIN};`],
    ['the counter and an offset', `b[i + n] = b[i + n] * ${CHAIN};`],
    ['two an iteration', `b[2 * i + 1] = b[2 * i + 1] * ${CHAIN};`],
    ['a variable of its own', `b[j] = b[j] * ${CHAIN}; j -= 3;`, { before: 'int j = 60;' }],
    ['a counter set back after eight', `b[j] = b[j] * ${CHAIN}; if (j == 7) j = 0; else j++;`, { before: 'int j = 0;' }],
    ['a counter set back after eight, times two and offset', `b[2 * j + n] = b[2 * j + n] * ${CHAIN}; if (++j >= 8) j = 0;`, { before: 'int j = 0;' }],
    ['a narrow counter that does not wrap in the loop', `b[j] = b[j] * ${CHAIN}; j++;`, { before: 'unsigned char j = 0;' }],
  ]) assert.deepEqual(both(design(body, opts), kind), { ii: 2, warnings: [PORT] }, kind);
});

test('#9794 DEPENDENCE inter false still frees the memory: the loop\'s author says the elements differ', () => {
  const src = design(`int k = (i * 5) & 15; b[k] = b[k] * ${CHAIN};`, { pragma: '#pragma HLS DEPENDENCE variable=b inter false' });
  assert.deepEqual(both(src, 'freed'), { ii: 2, warnings: [PORT] });
});

test('#9794 the iterations apart, of the graph alone', () => {
  const g = new Graph(), I = { w: 32, s: true }, reg = (name, t = I) => g.add('reg', [], t, { port: { key: name } });
  const i = reg('i'), n = reg('n'), k = reg('k', { w: 4, s: false }), m = reg('m'), q = reg('q'), c = (v, t = I) => g.const(v, t);
  const narrow = { w: 4, s: false }, one = (r, d, t = I) => [r, g.add('add', [r, c(d, t)], t)];
  const cut = g.add('ext', [g.add('ext', [g.add('add', [m, c(1)], I)], narrow)], I);
  const of = (trip = null) => iterationsApart({ g, updates: [one(i, 1), one(k, 4, narrow), [m, cut]], varying: new Set([q]), trip });
  const add = (a, b) => g.add('add', [a, b], I), mul = (a, b) => g.add('mul', [a, b], I);
  const addr = (x) => g.add('ext', [x], { w: 6, s: false });
  assert.equal(of()(addr(i)), Infinity);
  assert.equal(of()(addr(add(mul(i, c(16)), n))), Infinity);
  assert.equal(of()(addr(g.add('shl', [i, c(2)], I))), Infinity);
  assert.equal(of()(addr(g.add('sub', [n, i], I))), Infinity);
  assert.equal(of()(addr(n)), 1, 'not moved');
  assert.equal(of()(addr(g.add('sub', [i, i], I))), 1, 'moved by nothing');
  assert.equal(of()(addr(add(i, q))), 1, 'a value read');
  assert.equal(of()(q), 1);
  assert.equal(of()(addr(mul(i, i))), 1, 'not by a constant');
  assert.equal(of()(addr(mul(i, n))), 1, 'n may be 0');
  assert.equal(of()(addr(m)), 1, 'a variable cut on the way');
  assert.equal(of()(c(5)), 1);
  assert.equal(of()(g.add('ext', [k], I)), 4, '4 bits, 4 an iteration: back after 4');
  assert.equal(of(4)(g.add('ext', [k], I)), Infinity, 'a loop of 4: not in it');
  assert.equal(of(5)(g.add('ext', [k], I)), 4);
  // (t = t == 9 ? 0 : t + 1: ten; of its low 3 bits, eight values, not proved; with another that moves, neither)
  const t = reg('t'), back = g.add('mux', [g.add('eq', [t, c(9)], { w: 1, s: false }), c(0), add(t, c(1))], I);
  const cyc = iterationsApart({ g, updates: [one(i, 1), [t, back]] });
  assert.equal(cyc(addr(t)), 10);
  assert.equal(cyc(addr(add(mul(t, c(4)), n))), 10);
  assert.equal(cyc(g.add('ext', [g.add('ext', [t], { w: 3, s: false })], I)), 1);
  assert.equal(cyc(addr(add(t, i))), 1);
  assert.equal(iterationsApart({ g, updates: [[t, back]], trip: 6 })(addr(t)), Infinity);
});
