// Silinx HLS, what runs after a break or a continue (core/c-dataflow.js's guard, core/c-fsmd.js): a switch, a while or a
// do after the continue of the loop they are in, a switch in a switch, the jumps of an inner loop unrolled in a pipelined
// one. Each function called by a test bench whose output is the compiled C's (the host's cc), then co-simulated in VHDL
// and Verilog, combinational where it fits the clock and as a state machine, with its exact warnings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cosimulate } from '../core/c-cosim.js';
import { noCC, compiledRun, COMB } from './c-helpers.js';

const big = (k, v) => (typeof v === 'bigint' ? `${v}` : v);
/** fn's calls for a of 0 to 15 and b of -3 to 3: the C simulation's output the compiled C's, the HDL's results the same in
 *  both languages, compiled with no message; at each clock [sequential, its messages]. */
function check(fn, { pre = '', call = 'f(a, b)' } = {}) {
  const src = `#include <stdio.h>\n${fn}\nint main(void) {\n  ${pre}\n  for (int a = 0; a < 16; a++) for (int b = -3; b < 4; b++) printf("%d ", ${call});\n  return 0;\n}\n`;
  const reference = compiledRun(src).output;
  return [COMB, 10].map((clock) => {
    const [v, w] = ['vhdl', 'verilog'].map((lang) => {
      const r = cosimulate(src, { lang, file: 'f.c', top: 'f', clock });
      assert.deepEqual(r.errors, [], lang);
      assert.equal(r.output, reference, 'the C simulation, as the compiled C');
      assert.equal(r.pass, true, `${lang}, clock ${clock}: ${JSON.stringify(r.mismatches[0], big)}`);
      return [r.gen.sequential, r.gen.diagnostics.map((d) => `${d.line} ${d.severity}: ${d.message}`)];
    });
    assert.deepEqual(v, w);
    return v;
  });
}
const NOT_KNOWN = 'the number of iterations of this loop is not known: its latency is unknown (#pragma HLS LOOP_TRIPCOUNT max=N in it gives the report a bound)';
const AUTO = (made) => `this loop is pipelined automatically, as Vitis HLS does (II=1): ${made}; #pragma HLS PIPELINE off in it turns that off`;
const S_II2 = `4 warning: ${AUTO("II=2 made (a dependence at this clock: the next iteration reads 's' before this one has written it)")}`;
const SWITCH = 'switch (b & 3) { case 0: s += 1; break; case 1: s += 10; break; default: s += 100; }';

test('#9381 a switch after a continue or a break of its loop runs only when the iteration goes on', { skip: noCC }, () => {
  for (const jump of ['continue', 'break']) {
    const r = check(`int f(int a, int b) {\n  int s = 0;\n  for (int i = 0; i < 4; i++) {\n    if ((a >> i) & 1) ${jump};\n    ${SWITCH}\n  }\n  return s;\n}`);
    assert.deepEqual(r, [[false, []], [true, [S_II2]]], `${jump}: combinational, then a state machine at 10 ns`);
  }
  // (with a memory read: a state machine at any clock)
  const m = check(`int f(int m[8], int a, int b) {\n  int s = 0;\n  for (int i = 0; i < 8; i++) {\n#pragma HLS PIPELINE off\n    int x = m[i];\n    if ((a >> (i & 3)) & 1) continue;\n    switch (b & 3) { case 0: s += x; break; default: s += 100; }\n  }\n  return s;\n}`,
    { pre: 'int m[8] = {3, -1, 4, 1, -5, 9, 2, 6};', call: 'f(m, a, b)' });
  assert.deepEqual(m, [[true, []], [true, []]]);
});

test('#9381 a while and a do after a continue; a pointer written in a switch after one', { skip: noCC }, () => {
  for (const [loop, more] of [['while (j < 3) { s += j + b; j++; }', []], ['do { s += j + b; j++; } while (j < 3);', [`8 warning: ${AUTO('II=2 made (a do-while)')}`]]]) {
    const r = check(`int f(int a, int b) {\n  int s = 0;\n  for (int i = 0; i < 4; i++) {\n#pragma HLS PIPELINE off\n    if ((a >> i) & 1) continue;\n    int j = 0;\n    ${loop}\n  }\n  return s;\n}`);
    const made = [true, [`8 warning: ${NOT_KNOWN}`, ...more]];
    assert.deepEqual(r, [made, made]);
  }
  assert.deepEqual(check('void g(int a, int b, int *o) {\n  for (int i = 0; i < 3; i++) {\n    if ((a >> i) & 1) continue;\n    switch (b & 1) { case 0: *o = i; break; default: *o = -i; }\n  }\n}\nint f(int a, int b) { int o = 77; g(a, b, &o); return o; }'), [[false, []], [false, []]]);
});

test('#9381 a switch in a switch: not after the outer one\'s break; a continue in both, their loop\'s', { skip: noCC }, () => {
  assert.deepEqual(check(`int f(int a, int b) {\n  int s = 0;\n  switch (a & 3) {\n    case 0: if (b & 1) break; ${SWITCH} s += 1000; break;\n    default: s = 5;\n  }\n  return s;\n}`), [[false, []], [true, []]]);
  assert.deepEqual(check('int f(int a, int b) {\n  int s = 0;\n  for (int i = 0; i < 4; i++) {\n    switch ((a >> i) & 3) {\n      case 0: switch (b & 3) { case 0: continue; case 1: s += 3; break; default: s += 5; } s += 100; break;\n      default: s += 7;\n    }\n    s += 1000;\n  }\n  return s;\n}'), [[false, []], [true, [S_II2]]]);
});

const MEM = { pre: 'int m[8] = {3, -1, 4, 1, -5, 9, 2, 6};', call: 'f(m, a, b)' };
const WHY = "a loop that accesses a memory, with a 'break' or a 'continue', is in it";

test('#9382 a break or a continue of an inner loop that reads a memory, in a pipelined loop or function: the inner loop\'s; not pipelined, said', { skip: noCC }, () => {
  for (const jump of ['break', 'continue']) {
    const loop = check(`int f(int m[8], int a, int b) {\n  int s = 0;\n  for (int i = 0; i < 4; i++) {\n#pragma HLS PIPELINE\n    for (int j = 0; j < 2; j++) { int x = m[i + j]; if (x > b) ${jump}; s += x; }\n    s += 100;\n  }\n  return s + a;\n}`, MEM);
    const said = [true, [`4 warning: #pragma HLS PIPELINE II=1: II=5 made (${WHY})`]];
    assert.deepEqual(loop, [said, said]);
    const fn = check(`int f(int m[8], int a, int b) {\n#pragma HLS PIPELINE\n  int s = 0;\n  for (int j = 0; j < 3; j++) { int x = m[j]; if (x > b) ${jump}; s += x; }\n  return s + a;\n}`, MEM);
    const fnSaid = [true, [`2 warning: #pragma HLS PIPELINE of this function: not made (${WHY}): its calls one after the other`]];
    assert.deepEqual(fn, [fnSaid, fnSaid]);
  }
  // (a switch's own break in it: no jump of the loop, pipelined as before)
  const own = check('int f(int m[8], int a, int b) {\n  int s = 0;\n  for (int i = 0; i < 4; i++) {\n#pragma HLS PIPELINE\n    for (int j = 0; j < 2; j++) { int x = m[i + j]; switch (b & 1) { case 0: s += x; break; default: s -= x; } }\n  }\n  return s + a;\n}', MEM);
  const port = [true, ["4 warning: #pragma HLS PIPELINE II=1: II=2 made (the memory 'm' has one port, accessed 2 times an iteration)"]];
  assert.deepEqual(own, [port, port]);
});
