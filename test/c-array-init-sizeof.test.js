// Silinx HLS: a local array with fewer values than elements, 0 in the others at every call (core/c-fsmd.js, #9389); sizeof
// a size_t, 64 bits and unsigned (core/c-dataflow-expr.js, #9390). Each function called by a test bench whose output is the
// compiled C's (the host's cc), then co-simulated in VHDL and Verilog, at a slow clock and at 10 ns, with its exact messages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cosimulate } from '../core/c-cosim.js';
import { noCC, compiledRun, COMB } from './c-helpers.js';

const big = (k, v) => (typeof v === 'bigint' ? `${v}` : v);
/** fn's calls for a of 0 to 15 and b of -3 to 3 against the compiled C; [sequential at 10 ns, its messages], these the
 *  same in both languages and at both clocks. */
function check(fn) {
  const src = `#include <stdio.h>\n${fn}\nint main(void) {\n  for (int a = 0; a < 16; a++) for (int b = -3; b < 4; b++) printf("%d ", f(a, b));\n  return 0;\n}\n`;
  const reference = compiledRun(src).output;
  const made = [COMB, 10].flatMap((clock) => ['vhdl', 'verilog'].map((lang) => {
    const r = cosimulate(src, { lang, file: 'f.c', top: 'f', clock });
    assert.deepEqual(r.errors, [], `${lang}: ${fn}`);
    assert.equal(r.output, reference, `the C simulation, as the compiled C: ${fn}`);
    assert.equal(r.pass, true, `${lang}, clock ${clock}: ${fn}: ${JSON.stringify(r.mismatches[0], big)}`);
    return [r.gen.sequential, r.gen.diagnostics.map((d) => `${d.line} ${d.severity}: ${d.message}`)];
  }));
  for (const [, messages] of made) assert.deepEqual(messages, made[0][1], fn);
  assert.equal(made[2][0], made[3][0], 'the same in both languages');
  return made[2];
}
const SUM = (decl, n) => `int f(int a, int b) {\n  ${decl}\n  int s = 0;\n  for (int i = 0; i < ${n}; i++) {\n#pragma HLS PIPELINE off\n    t[i] += i * b + a;\n    s += t[i];\n  }\n  return s;\n}`;

test('#9389 a local array partly initialized in a state machine: 0 in the other elements, at every call', { skip: noCC }, () => {
  for (const [decl, n] of [['int t[4] = {5};', 4], ['int t[4] = {0};', 4], ['int t[4] = {5, a};', 4], ['int t[4] = {[2] = 7};', 4], ['short t[40] = {5, -6};', 40], ['int t[4] = {5, 6, 7, 8};', 4]]) {
    assert.deepEqual(check(SUM(decl, n)), [true, []], decl);
  }
  // (in a loop's body: at every iteration; a static's: its values kept)
  assert.deepEqual(check('int f(int a, int b) {\n  int s = 0;\n  for (int i = 0; i < 3; i++) {\n#pragma HLS PIPELINE off\n    int t[3] = {a};\n    t[i] += b;\n    t[(i + 1) % 3] += i;\n    s += t[0] + 2 * t[1] + 3 * t[2];\n  }\n  return s;\n}'), [true, []]);
  assert.deepEqual(check(SUM('static int t[4] = {5};', 4)), [true, []]);
});

test('#9390 sizeof is 64 bits and unsigned: a negative operand converted to it', { skip: noCC }, () => {
  for (const e of ['b / sizeof(int) >> 40', '(b > sizeof(int)) + 2 * (b < sizeof a)', '(b - sizeof(short)) >> 60', '-1 > (int)sizeof(char)', '(b * sizeof(int[3])) >> 33']) {
    const [, messages] = check(`int f(int a, int b) { return (int)(${e}) + a; }`);
    assert.deepEqual(messages, [], e);
  }
  assert.deepEqual(check('int f(int a, int b) { int t[5] = {1, 2, 3, 4, 5}, s = 0; for (int i = 0; i < sizeof t / sizeof t[0]; i++) s += t[i] * b; return s + a; }')[1], []);
});
