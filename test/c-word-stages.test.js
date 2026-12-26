// A pipelined loop on a memory of structs or of hls::vector words, cut in stages where its path does not fit the clock (#10953):
// co-simulated in VHDL and in Verilog, its cycles, II, stages and warnings; one that fits made as it was.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cosimulate } from '../core/c-cosim.js';

const P = 'struct P { int x, y; short c[2]; };\n';
const MAIN = `int main() {
  static P a[17], b[17];
  for (int i = 0; i < 17; i++) { a[i].x = i * 7; a[i].y = 200 * i + 1; a[i].c[0] = 3 - i; a[i].c[1] = i; b[i] = a[16 - i]; }
  top(a, b, 5);
  top(b, a, -3);
  return 0;
}
`;
const SRC = (body) => `${P}void top(P a[17], P b[17], int k) {
  for (int i = 0; i < 16; i++) {
#pragma HLS PIPELINE
    ${body}
  }
}
${MAIN}`;

/** Co-simulated in both languages: [cycles, [II, stages] of each loop, paths over the clock, messages]. */
const measured = (src) => ['vhdl', 'verilog'].map((lang) => {
  const r = cosimulate(src, { file: 'top.cpp', lang, top: 'top' });
  assert.deepEqual([r.errors, r.pass], [[], true], `${lang} ${JSON.stringify(r.mismatches, (k, v) => (typeof v === 'bigint' ? `${v}` : v))}`);
  return [r.latency.max, r.gen.report.loops.map((l) => [l.ii, l.depth ?? null]), r.gen.report.slowLoops.length, r.gen.diagnostics.map((d) => `${d.severity}: ${d.message}`)];
});
const both = (src, want) => assert.deepEqual(measured(src), [want, want]);

const II = (ii, mem, n) => [`warning: #pragma HLS PIPELINE II=1: II=${ii} made (the memory '${mem}' has one port, accessed ${n} times an iteration)`];

// (the body, its cycles, its II and stages, its messages)
const CASES = {
  'a division: an element a cycle, its path in stages': ['b[i].x = a[i].x * k + a[i].y / (i + 3); b[i].y = a[i].c[0] - a[i].c[1]; b[i].c[0] = a[i].x; b[i].c[1] = k;', 35, [1, 18], []],
  'a struct read, changed in part and written back': ['a[i].x = a[i].y / (k + 7);', 50, [2, 18], II(2, 'a', 2)],
  'the element after this one read': ['a[i].x = a[i + 1].x * k + a[i].y;', 50, [3, 3], II(3, 'a', 3)],
  'the element the iteration before wrote read': ['a[i + 1].x = a[i].x * k + a[i].y;', 50, [3, 3], II(3, 'a', 3)],
  'a member array by a variable index': ['b[i].c[i & 1] = a[i].c[(i + k) & 1] * k / (i + 1);', 52, [2, 20], II(2, 'b', 2)],
};
for (const [name, [body, cycles, loop, messages]] of Object.entries(CASES)) test(`#10953 ${name}`, () => both(SRC(body), [cycles, [loop], 0, messages]));

test('#10953 one whose path fits the clock keeps its states', () => {
  both(SRC('b[i].x = a[i].x;'), [35, [[2, null]], 0, ["warning: #pragma HLS PIPELINE II=1: II=2 made (it accesses a memory, an access a state)"]]);
});

// The multipliers of a device with few, by the estimate, and what the loops become: [cycles, blocks, [II, stages] of each loop].
const few = (src, o = { family: 'spartan3e', luts: 1920, mults: 4 }) => {
  const [r, v] = ['vhdl', 'verilog'].map((lang) => cosimulate(src, { file: 'top.cpp', lang, top: 'top', ...o }));
  for (const x of [r, v]) assert.deepEqual([x.errors, x.pass], [[], true]);
  assert.equal(r.latency.max, v.latency.max);
  return { was: [r.latency.max, r.gen.made, r.gen.report.loops.map((l) => [l.ii, l.depth ?? null])], late: r.gen.report.slowLoops.length, said: r.gen.diagnostics.map((d) => `${d.severity}: ${d.message}`) };
};
const DOT = (index) => `struct Q { int x[4]; };
void top(Q a[17], Q b[17], int s[17]) {
  for (int i = 0; i < 16; i++) {
#pragma HLS PIPELINE
    int t = 0;
    for (int j = 0; j < 4; j++) t += a[i].x[${index}] * b[i].x[j];
    s[i] = t;
  }
}
int main() {
  static Q a[17], b[17];
  int s[17];
  for (int i = 0; i < 17; i++) for (int j = 0; j < 4; j++) { a[i].x[j] = i * j + 1; b[i].x[j] = 3 * i - j; }
  s[16] = 0;
  top(a, b, s);
  return 0;
}
`;

test('#10953 more multipliers than the device has: the inner loop not unrolled over the words, its warning', () => {
  const kept = "warning: this loop's inner loops are not unrolled over its arrays' memories: about 12 multiplier blocks, 4 at most";
  const r = few(DOT('j'));
  assert.deepEqual(r.was, [179, 3, [[5, null], [1, 4]]]);
  assert.deepEqual([r.late, r.said], [0, ['warning: #pragma HLS PIPELINE II=1: II=5 made (a loop that accesses a memory is in it)', kept]]);
  assert.deepEqual(few(DOT('j'), {}).was.slice(1), [12, [[1, 3], [0, null]]]);
  // (an element no proof finds, core/c-bank-proof.js)
  const v = few(DOT('(j * i + s[16]) % 4'));
  assert.deepEqual(v.was, [275, 3, [[8, null], [3, null]]]);
  assert.ok(v.said.includes(kept.replace('12', '14')), v.said.join('\n'));
});

const FEW = (body) => `${P}int top(P a[17], P b[17], int k) {
  int s = 0;
  for (int i = 0; i < 9; i++) {
#pragma HLS PIPELINE
    ${body}
  }
  return s;
}
int main() {
  static P a[17], b[17];
  for (int i = 0; i < 17; i++) { a[i].x = i * 7; a[i].y = 200 * i + 1; a[i].c[0] = 3 - i; a[i].c[1] = i; b[i] = a[16 - i]; }
  return top(a, b, 5) == 12345;
}
`;

test('#10953 one that fits the clock is not cut for a lower II when its stages would not fit it', () => {
  const r = few(FEW('{ int t = a[8 - i].c[1] ^ b[8 - i].c[1]; b[i].c[1] = t; s += t; } b[8 - i].x = b[i].c[1] ^ a[i].y;'));
  assert.deepEqual([r.was, r.late], [[66, 0, [[7, null]]], 0]);
});

test('#10953 one that fits the device is not cut when its stages take more multipliers than the device has', () => {
  const r = few(FEW('b[i].x = a[i].x * k; a[i + 1].y = b[i + 1].y * k;'));
  assert.deepEqual([r.was, r.late], [[56, 3, [[6, null]]], 1]);
});

test('#10953 nor one whose accesses are all of a known element of the word, made in stages at once: its states where only they fit the clock', () => {
  const r = few(`#include <hls_vector.h>
typedef hls::vector<short, 8> V;
short top(V a[11], V b[11], short k) {
#pragma HLS INTERFACE m_axi port=a depth=11 bundle=g0
#pragma HLS INTERFACE m_axi port=b depth=11 bundle=g1
  for (int i = 0; i < 9; i++) {
#pragma HLS PIPELINE
    V t = a[i];
    t[1] = a[i][2] - a[i + 1][1];
    b[i] = t;
  }
  return k;
}
int main() {
  static V a[11], b[11];
  for (int i = 0; i < 11; i++) for (int j = 0; j < 8; j++) { a[i][j] = i * 7 + j; b[i][j] = 3 * j - i; }
  return top(a, b, 3) != 3;
}
`);
  assert.deepEqual([r.was, r.late], [[48, 0, [[2, null]]], 0]);
});
