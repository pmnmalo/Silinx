// Silinx HLS (#2455, core/c-array-fifo.js): a DATAFLOW region's local array written by one process and read by another an
// element an iteration, in order, made a FIFO, so that both run at once; any other array a buffer, as before. Co-simulated in
// VHDL and in Verilog against the C simulation, the cycles and the exact warnings asserted; the depth its FIFO needs where
// processes are joined by several ways, so that none waits for ever.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cToHdl } from '../core/c-hdl.js';
import { cosimulate } from '../core/c-cosim.js';
import { arrayFifos, fifoDepths, waiting, behind } from '../core/c-array-fifo.js';
import { checkC } from '../core/c-check.js';

const FILE = 't.cpp';
const each = (body, n = 'N') => `for (int i = 0; i < ${n}; i++) { ${body} }`;
const add = (name, body = each('o[i] = p[i] + 7;'), T = 'int') => `static void ${name}(${T} p[N], ${T} o[N]) {\n${body}\n}\n`;
/** A region over x and y, its processes' functions, locals and calls; main calls it three times. */
const design = (n, fns, locals, calls, { T = 'int', pragmas = '' } = {}) => `#include <stdio.h>
#define N ${n}
${fns}
void top(${T} x[N], ${T} y[N]) {
#pragma HLS DATAFLOW
${pragmas}
  ${locals}
  ${calls}
}
int main() {
  ${T} x[N], y[N];
  for (int t = 0; t < 3; t++) {
    for (int i = 0; i < N; i++) x[i] = i * i - 50 * t;
    top(x, y);
    for (int i = 0; i < N; i++) printf("%d ", (int)y[i]);
  }
  return 0;
}
`;
/** Both languages' run: the co-simulation right, the two the same; { cycles, fifos, buffers, messages }. */
function run(src) {
  const [a, b] = ['vhdl', 'verilog'].map((lang) => {
    const c = cosimulate(src, { file: FILE, lang, top: 'top' });
    assert.ok(c.ok, `${lang}: ${c.error?.message ?? c.message ?? JSON.stringify(c.diagnostics?.slice(0, 2))}`);
    const g = cToHdl(src, { file: FILE, lang, top: 'top' });
    assert.ok(g.ok);
    return {
      cycles: c.latency.max, fifos: Object.fromEntries(g.report.fifos.map((f) => [f.name, f.depth])),
      buffers: g.report.memories.filter((m) => m.kind !== 'ap_memory').map((m) => m.name),
      messages: g.diagnostics.map((d) => d.message),
    };
  });
  assert.deepEqual(a, b);
  return a;
}
const only = (src, want) => assert.deepEqual(run(src), { messages: [], ...want });

const B = add('B'), C = add('C', each('o[i] = (p[i] * p[i]) / (i + 3);'));
const A = `static void A(int p[N], int o[N], int q[N]) {\n${each('int t = p[i] * 3; o[i] = t; q[i] = t + 1;')}\n}\n`;
const D = `static void D(int a[N], int b[N], int o[N]) {\n${each('o[i] = a[i] - b[i] * 2;')}\n}\n`;
const DIAMOND = ['int c1[N], c2[N], c3[N], c4[N];', 'A(x, c1, c2); B(c1, c3); C(c2, c4); D(c3, c4, y);'];

test('#2455 processes one after the other: their arrays FIFOs of 2 words, all at once (135 cycles before)', () => {
  only(design(40, B, 'int c[N], d[N];', 'B(x, c); B(c, d); B(d, y);'), { cycles: 47, fifos: { c: 2, d: 2 }, buffers: [] });
});
test('#2455 an element read twice, or only sometimes: read once in the iteration', () => {
  only(design(40, B + C, 'int c[N];', 'B(x, c); C(c, y);'), { cycles: 63, fifos: { c: 2 }, buffers: [] });
  const some = add('S', each('int s = i; if (i & 1) { for (int k = 0; k < 3; k++) s += p[i] * k; } o[i] = s;'));
  const r = run(design(24, B + some, 'int c[N];', 'B(x, c); S(c, y);'));
  assert.deepEqual([r.fifos, r.buffers, r.messages], [{ c: 2 }, [], []]);
});
test('#2455 processes joined by two ways, one much longer: as many words as their iterations under way, none waiting for ever', () => {
  only(design(40, A + B + C + D, ...DIAMOND), { cycles: 65, fifos: { c1: 28, c2: 28, c3: 28, c4: 28 }, buffers: [] });
  only(design(200, A + B + C + D, ...DIAMOND), { cycles: 225, fifos: { c1: 28, c2: 28, c3: 28, c4: 28 }, buffers: [] });
});
test('#2455 a process that takes one array whole, then the other: every word a call writes, or buffers when that is long', () => {
  const D2 = `static void D(int a[N], int b[N], int o[N]) {\n  int t[N];\n${each('t[i] = a[i];')}\n${each('o[i] = t[i] - b[i] * 2;')}\n}\n`;
  const small = run(design(24, A + B + C + D2, ...DIAMOND));
  assert.deepEqual([small.fifos, small.buffers, small.messages], [{ c1: 24, c2: 24, c3: 24, c4: 24 }, [], []]);
  const long = run(design(100, A + B + C + D2, ...DIAMOND));
  assert.deepEqual([long.fifos, long.buffers, long.messages], [{}, ['c1', 'c2', 'c3', 'c4'], []]);
});
test('#2455 a reader that waits for the writer all the same, by another array a buffer: a buffer too', () => {
  const back = `static void D(int a[N], int b[N], int o[N]) {\n${each('o[i] = a[i] - b[N - 1 - i];')}\n}\n`;
  const r = run(design(16, A + back, 'int c1[N], c2[N];', 'A(x, c1, c2); D(c1, c2, y);'));
  assert.deepEqual([r.fifos, r.buffers, r.messages], [{}, ['c1', 'c2'], []]);
  const e = (name, from, to) => ({ name, from, to }), es = [e('a', 0, 1), e('b', 1, 2), e('c', 0, 2), e('d', 2, 3)];
  const is = (...ns) => (n) => ns.includes(n);
  assert.deepEqual(waiting(es, is('c', 'd'), is('a', 'b')), ['c']);
  assert.deepEqual(waiting(es, is('b', 'c', 'd'), is()), []);
  // (one buffer in the way is enough, before or after the others; a way of streams alone keeps nobody waiting)
  assert.deepEqual(waiting(es, is('b', 'c', 'd'), is('a')), ['c']);
  assert.deepEqual(waiting(es, is('a', 'c', 'd'), is('b')), ['c']);
  // (one made a buffer: another waits through it)
  assert.deepEqual(waiting([...es, e('f', 0, 3)], is('b', 'c', 'd', 'f'), is('a')), ['c', 'f']);
  assert.deepEqual([...behind(es, is('b'), 0)], [2, 3]);
});
test('#2455 other types: an array of ap_int, of bool and of float', () => {
  for (const T of ['short', 'unsigned char', 'float']) {
    const r = run(design(16, add('B', each('o[i] = p[i] + 7;'), T), `${T} c[N];`, 'B(x, c); B(c, y);', { T }));
    assert.deepEqual([r.fifos, r.buffers, r.messages], [{ c: 2 }, [], []], T);
  }
});
test('#2455 the STREAM pragma: its depth; type=pipo a buffer; with an array not taken in order, its warning', () => {
  const two = (pragmas, fns = B, last = 'B') => run(design(40, fns, 'int c[N];', `B(x, c); ${last}(c, y);`, { pragmas }));
  assert.deepEqual(two('#pragma HLS STREAM variable=c depth=5'), { cycles: 46, fifos: { c: 5 }, buffers: [], messages: [] });
  assert.deepEqual(two('#pragma HLS STREAM variable=c type=fifo'), { cycles: 46, fifos: { c: 2 }, buffers: [], messages: [] });
  assert.deepEqual(two('#pragma HLS STREAM variable=c type=pipo'), { cycles: 90, fifos: {}, buffers: ['c'], messages: [] });
  const back = add('R', each('o[i] = p[N - 1 - i];'));
  assert.deepEqual(two('#pragma HLS STREAM variable=c depth=5', B + back, 'R'), { cycles: 90, fifos: {}, buffers: ['c'],
    messages: ['#pragma HLS STREAM variable=c: not made: a local array not written and read once an element, in order, stays a buffer (PIPO): its readers start once its writer is done'] });
});

const kept = (fns, last = 'R', locals = 'int c[N];', opts) => arrayFifos(...((c) => [c.funcs.get('top'), c.funcs, c.consts])(checkC(design(16, B + fns, locals, `B(x, c); ${last}(c, y);`, opts), FILE, { top: 'top', synthesis: true })));
test('#2455 any other array stays a buffer: not in order, not all of it, left before the end, or with a memory asked for', () => {
  assert.equal(kept('', 'B').size, 1);
  for (const [why, body] of Object.entries({
    'backwards': each('o[i] = p[15 - i];'),
    'two elements': each('o[i] = p[i] + p[i ? i - 1 : 0];'),
    'not all of it': each('o[i] = p[i];', 8),
    'by two': 'for (int i = 0; i < N; i += 2) { o[i] = p[i]; o[i + 1] = 0; }',
    'from 1': 'for (int i = 1; i < N; i++) o[i] = p[i];',
    'down': 'for (int i = N - 1; i >= 0; i--) o[i] = p[i];',
    'left before its end': each('if (i == 9) break; o[i] = p[i];'),
    'a return in it': each('if (i == 9) return; o[i] = p[i];'),
    'a return before it': `if (p == 0) return;\n${each('o[i] = p[i];')}`,
    'its variable changed': each('o[i] = p[i]; if (i == 3) i++;'),
    'in two loops': `${each('o[i] = p[i];')}\n${each('o[i] += p[i];')}`,
    'in a loop of a loop': `for (int k = 0; k < 2; k++) ${each('o[i] = p[i];')}`,
    'under a condition': `if (o[0]) { ${each('o[i] = p[i];')} }`,
    'read in the loop\'s test': 'for (int i = 0; i < N && p[i]; i++) o[i] = i;',
    'unrolled': each('\n#pragma HLS UNROLL factor=2\n o[i] = p[i];'),
    'the function a pipeline': `\n#pragma HLS PIPELINE\n${each('o[i] = p[i];')}`,
    'in several memories': `\n#pragma HLS ARRAY_PARTITION variable=p complete\n${each('o[i] = p[i];')}`,
  })) assert.equal(kept(add('R', body)).size, 0, why);
  // (written sometimes; twice; the reader reading it too; an initial value; a memory asked for in the region)
  const wrote = (body) => arrayFifos(...((c) => [c.funcs.get('top'), c.funcs, c.consts])(checkC(design(16, B + add('W', body), 'int c[N];', 'W(x, c); B(c, y);'), FILE, { top: 'top', synthesis: true })));
  assert.equal(wrote(each('o[i] = p[i];')).size, 1);
  for (const body of [each('if (p[i]) o[i] = 1;'), each('o[i] = 1; o[i] = p[i];'), each('o[i] = p[i]; o[i] += 1;'), each('for (int k = 0; k < 2; k++) o[i] = k;')]) assert.equal(wrote(body).size, 0, body);
  assert.equal(kept('', 'B', 'static int c[N];').size, 0);
  assert.equal(kept('', 'B', 'int c[N];', { pragmas: '#pragma HLS BIND_STORAGE variable=c type=ram_2p' }).size, 0);
});
test('#2455 a loop with a label, its count a constant of the file, a pointer argument: in order too', () => {
  const src = design(16, `const int M = N;\nstatic void P(int *p, int *o) {\nL0:\n  for (int i = 0; i < M; ++i) {\n#pragma HLS PIPELINE\n    o[i] = p[i] + 1;\n  }\n}\n`, 'int c[N];', 'P(x, c); P(c, y);');
  const r = run(src);
  assert.deepEqual([r.fifos, r.buffers, r.messages], [{ c: 2 }, [], []]);
});

test('#2455 fifoDepths: 2 words where a channel is the only way; every process\'s iterations under way where there are more; every word with another channel among them', () => {
  const l = [{}, {}, {}], q = (n, from, to, depth = null) => ({ n, depth, from: { loop: l[from] }, to: { loop: l[to] } });
  const e = (name, from, to) => ({ name, from, to }), flight = (k) => [3, 5, 9][k];
  const go = (found, edges, f = flight) => Object.fromEntries(fifoDepths(new Map(Object.entries(found)), edges, f));
  assert.deepEqual(go({ a: q(100, 0, 1), b: q(1, 1, 2) }, [e('a', 0, 1), e('b', 1, 2)]), { a: 2, b: 1 });
  const three = { a: q(100, 0, 1), b: q(100, 1, 2), c: q(100, 0, 2) }, es = [e('a', 0, 1), e('b', 1, 2), e('c', 0, 2)];
  assert.deepEqual(go(three, es), { a: 18, b: 18, c: 18 });
  assert.deepEqual(go({ ...three, c: q(100, 0, 2, 4) }, es), { a: 18, b: 18, c: 4 });
  assert.deepEqual(go({ a: three.a, b: three.b }, es), { a: 100, b: 100 });
  assert.deepEqual(go(three, es, (k) => (k === 1 ? null : 1)), { a: 100, b: 100, c: 100 });
  assert.deepEqual(go({ ...three, c: { ...q(100, 0, 2), to: { loop: {} } } }, es), { a: 100, b: 100, c: 100 });
  assert.deepEqual(go({ ...three, a: q(10, 0, 1) }, es), { a: 10, b: 100, c: 100 });
});
