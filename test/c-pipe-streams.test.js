// A pipelined loop that accesses a stream several times an iteration, in its inner loops too (#2455): a pipeline of stages, its accesses
// one a cycle in the C's order, co-simulated in VHDL and in Verilog; and the loops that stay as they were.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cosimulate } from '../core/c-cosim.js';
import { cToHdl } from '../core/c-hdl.js';
import { moduloSchedule } from '../core/c-pipe-sched.js';
import { Graph } from '../core/c-graph.js';

const AT = { file: 'a.cpp', top: 'f' };
/** f(a, o, n): a loop of n turns, its body; 5 turns, none, and 1, `each` elements a turn. */
const LOOP = (body, { pragma = '#pragma HLS PIPELINE II=4', each = 4, T = 'int', put = 'a.write(k * 37 + r);', show = 'printf("%d ", (int)o.read());', types = '' } = {}) => `#include <stdio.h>
#include "hls_stream.h"
#include "hls_vector.h"
${types}
void f(hls::stream<${T}> &a, hls::stream<${T}> &o, int n) {
  int m[4];
  for (int i = 0; i < n; i++) {
#pragma HLS LOOP_TRIPCOUNT max=5
${pragma}
    ${body}
  }
}
int main() {
  for (int r = 0; r < 3; r++) {
    hls::stream<${T}> a, o;
    int n = r == 0 ? 5 : r - 1;
    for (int k = 0; k < n * ${each}; k++) { ${put} }
    f(a, o, n);
    while (!o.empty()) { ${show} }
    printf("%d\\n", (int)a.size());
    while (!a.empty()) { ${T} z = a.read(); }
  }
  return 0;
}
`;
const text = (g) => g.diagnostics.map((d) => `${d.line} ${d.severity}: ${d.message}`);
/** Co-simulated in both languages: the longest call's cycles; the loops' IIs and the warnings. */
const run = (src) => {
  const cycles = ['vhdl', 'verilog'].map((lang) => { const c = cosimulate(src, { ...AT, lang }); assert.ok(c.ok, `${lang}: ${c.errors} ${c.mismatches.length}`); return c.latency.max; });
  assert.equal(cycles[0], cycles[1]);
  const g = cToHdl(src, AT);
  return { cycles: cycles[0], ii: g.report.loops.find((l) => l.line === 7)?.ii, said: text(g) };
};
const SAID = (ii, why) => `7 warning: #pragma HLS PIPELINE II=4: II=${ii} made (${why})`;

test('#2455 inner loops of a stream, one with a name: unrolled in the pipeline, at the II asked', () => {
  const body = 'IN: for (int j = 0; j < 4; j++) m[j] = a.read() * 3;\n    for (int j = 0; j < 4; j++) o.write(m[j] + i);';
  assert.deepEqual(run(LOOP(body)), { cycles: 43, ii: 4, said: [] });   // (77 with its loops one after another)
});
test('#2455 more accesses than the II asked: an access a cycle, said', () => {
  const body = 'int s = 0;\n    for (int j = 0; j < 6; j++) s += a.read();\n    o.write(s);';
  const r = run(LOOP(body, { each: 6 }));
  assert.deepEqual([r.ii, r.said], [6, [SAID(6, "the stream 'a' is accessed 6 times an iteration, once a cycle")]]);
});
test('#2455 a stream whose first write is ready long before its last: in the order of the iterations', () => {
  const body = 'o.write(i);\n    int x = a.read(), y = a.read();\n    o.write(x / (y + 5));';
  const r = run(LOOP(body, { pragma: '#pragma HLS PIPELINE II=2', each: 2 }));
  assert.deepEqual([r.ii, r.said], [2, []]);
});
test('#2455 accesses under conditions, two of a stream in a row: each made', () => {
  const body = 'int v = a.read(), w = 7;\n    if ((v & 3) == 1) o.write(i * 2);\n    if (v & 1) w = a.read();\n    if ((v & 3) == 1) o.write(w * w);\n    o.write(w);';
  const r = run(LOOP(body, { each: 2 }));
  assert.deepEqual([r.ii, r.said], [3, []]);
});
test('#2455 streams of vectors and of structs, read and written twice an iteration', () => {
  const vec = LOOP('V x = a.read();\n    V y = a.read();\n    V s; s = x + y;\n    o.write(s);\n    s = x * y;\n    o.write(s);', { pragma: '#pragma HLS PIPELINE II=2', each: 2, T: 'V', types: 'typedef hls::vector<int, 4> V;', put: 'V v; for (int j = 0; j < 4; j++) v[j] = k * 5 + j; a.write(v);', show: 'V v = o.read(); for (int j = 0; j < 4; j++) printf("%d ", v[j]);' });
  const st = LOOP('P x = a.read();\n    P y = a.read();\n    P q;\n    q.u = x.u + y.v;\n    q.v = y.u;\n    o.write(q);\n    q.u = x.u - y.u;\n    o.write(q);', { pragma: '#pragma HLS PIPELINE II=2', each: 2, T: 'P', types: 'struct P { int u; short v; };', put: 'P p; p.u = k * 9; p.v = k - 3; a.write(p);', show: 'P p = o.read(); printf("%d %d ", p.u, p.v);' });
  for (const src of [vec, st]) { const r = run(src); assert.deepEqual([r.ii, r.said], [2, []]); }
});
test('#2455 a break after a stream: no element of an iteration that does not run', () => {
  const r = run(LOOP('int x = a.read(), y = a.read();\n    o.write(x + y);\n    if (x > 100) break;\n    o.write(y);', { each: 2 }));
  assert.deepEqual([r.ii, r.said], [2, []]);
});
test('#2455 what stays as it was: no pragma, PIPELINE off, a loop of too many accesses', () => {
  const body = (k) => `int s = 0;\n    for (int j = 0; j < ${k}; j++) s += a.read();\n    o.write(s);`;
  for (const [pragma, k] of [['', 40], ['#pragma HLS PIPELINE off', 4]]) {
    const g = cToHdl(LOOP(body(k), { pragma, each: k }), AT);
    assert.equal(g.report.loops.some((l) => l.unroll === 'whole'), false, `${pragma} ${k}`);
  }
  // (40 reads an iteration: its states, fewer than the II a pipeline would have)
  const g = cToHdl(LOOP(body(40), { each: 40 }), AT);
  assert.deepEqual(text(g).filter((m) => m.startsWith('7 ')), [SAID(g.report.loops.find((l) => l.line === 7).ii, 'a loop that accesses a stream is in it')]);
});
test('#2455 the memories: an inner loop with a name is unrolled in a pipeline as one without', () => {
  const src = (name) => `void f(int a[32], int r[8]) {\n  for (int i = 0; i < 8; i++) {\n#pragma HLS PIPELINE II=4\n    int s = 0;\n    ${name}for (int j = 0; j < 4; j++) s += a[i * 4 + j];\n    r[i] = s;\n  }\n}\nint main() { int a[32], r[8]; for (int i = 0; i < 32; i++) a[i] = i * i; f(a, r); return r[7] != 3486; }\n`;
  const [x, y] = [src(''), src('SUM: ')].map((s) => { const c = cosimulate(s, { ...AT, lang: 'verilog' }); assert.ok(c.ok, String(c.errors)); assert.deepEqual(text(cToHdl(s, AT)), []); return c.latency.max; });
  assert.equal(x, y);
});
test('#2455 the schedule: a stream\'s first access waits for the last of the iteration before; an II too low refused', () => {
  const g = new Graph(), T = { w: 1, s: false }, one = g.const(1, T);
  const op = (k) => ({ mem: 'fifo:s', stream: true, write: false, roots: [one], q: g.add('in', [], { w: 8, s: false }, { port: { key: `q${k}`, name: 'q' } }) });
  const read = (mem, root) => ({ mem, write: false, roots: [root], q: g.add('in', [], T, { port: { key: `q${mem}`, name: mem } }) });
  // (the second read waits for a memory's value, three stages on; the first moves to it)
  const m1 = read('m1', one), m2 = read('m2', m1.q), m3 = read('m3', m2.q), late = [op(0), m1, m2, m3, { ...op(1), roots: [m3.q] }];
  const plan = moduloSchedule({ g, ops: late, updates: [], exit: null }, 2);
  assert.deepEqual([plan.fail, plan.opStage], [undefined, [2, 0, 1, 2, 3]]);
  // (it needs the first one's value: no such II)
  const x = op(2), n1 = read('n1', x.q), n2 = read('n2', n1.q), ops = [x, n1, n2, { ...op(3), roots: [n2.q] }];
  assert.deepEqual(moduloSchedule({ g, ops, updates: [], exit: null }, 2).fail, { kind: 'stream', mem: 'fifo:s' });
  assert.equal(moduloSchedule({ g, ops, updates: [], exit: null }, 3).fail, undefined);
});
