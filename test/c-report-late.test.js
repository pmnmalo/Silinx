// The report's latency at a clock the loop's test does not fit with the rest (#10752), against the co-simulation's: a pipeline whose
// end is known in its last stage is left a cycle later, and the last test of a loop whose test's state is cut in several takes
// them all. Each loop's cycles too, times the turns of the loop round it. The hardware is as it was.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cosimulate } from '../core/c-cosim.js';
import { cToHdl } from '../core/c-hdl.js';
import { loopCycles } from './c-loop-cycles.mjs';

const SRC = (body, pre = '') => `${pre}void f(int a[16], int b[16], int c[16], int k, int *r) {
  int s = 0;
  ${body}
  *r = s;
}
int main() {
  int a[16], b[16], c[16], r;
  for (int i = 0; i < 16; i++) { a[i] = i * 7; b[i] = i + 3; c[i] = 0; }
  for (int k = 0; k < 3; k++) f(a, b, c, k, &r);
  return 0;
}
`;
const P = '\n#pragma HLS PIPELINE\n', OFF = '\n#pragma HLS PIPELINE off\n';
const G = 'static int g(int x, int y) {\n#pragma HLS INLINE off\n  return x * y + 3;\n}\n';
// (the latency at 10 ns on an Artix-7, as it was, and at 3 ns on a Spartan-3E, with each loop's cycles there; it was `was`)
const CASES = {
  'a pipeline': { body: `for (int i = 0; i < 16; i++) {${P}c[i] = a[i] + k; }`, at10: 19, at3: 20, was: 19, loops: [18] },
  'a loop of one turn': { body: `for (int i = 0; i < 1; i++) {${P}c[i] = a[i] + k; }`, at10: 4, at3: 5, was: 4, loops: [3] },
  'two pipelines': { body: `for (int i = 0; i < 16; i++) {${P}c[i] = a[i] + k; }\n  for (int i = 0; i < 16; i++) {${P}s += c[i]; }`, at10: 37, at3: 39, was: 37, loops: [18, 18] },
  'a pipeline in a loop: a cycle a turn': { body: `for (int j = 0; j < 4; j++) { for (int i = 0; i < 4; i++) {${P}s += a[j * 4 + i]; } c[j] = s; }`, at10: 39, at3: 48, was: 43, loops: [46, 6] },
  'a loop not pipelined': { body: `for (int i = 0; i < 16; i++) {${OFF}s += a[i] * b[i]; }`, at10: 83, at3: 132, was: 131, loops: [130] },
  'one in another, neither pipelined': { body: `for (int j = 0; j < 4; j++) {${OFF}for (int i = 0; i < 4; i++) {${OFF}s += a[j * 4 + i]; } }`, at10: 83, at3: 108, was: 103, loops: [106, 22] },
  'a loop of calls': { body: 'for (int i = 0; i < 16; i++) c[i] = g(a[i], k);', pre: G, at10: 99, at3: 116, was: 115, loops: [114] },
};
for (const [name, { body, pre, at10, at3, was, loops }] of Object.entries(CASES)) test(`#10752 the report's latency is the co-simulation's at a fast clock: ${name}`, () => {
  for (const [family, clock, want] of [['artix7', 10, at10], ['spartan3e', 3, at3]]) for (const lang of ['vhdl', 'verilog']) {
    const c = cosimulate(SRC(body, pre), { file: 'a.cpp', top: 'f', lang, family, clock }), where = `${family} ${clock} ns ${lang}`;
    assert.deepEqual([c.errors, c.pass], [[], true], where);
    const { min, max } = c.latency, r = c.gen.report;
    assert.deepEqual(r.latency, { min, max }, where);
    assert.equal(max, want, where);
    if (clock === 3) assert.deepEqual([r.loops.map((l) => l.cycles), max > was], [loops, true], where);
  }
});

test('#10752 an iteration that starts before the loop is known to end by a break, still in the pipeline: a cycle more, too', () => {
  const src = SRC(`for (int i = 0; i < 5; i++) {${P}if (a[(i + 2) & 15] & 1) s += a[(i + 2) & 15] * k; else c[i] = s;\n    if (s == 31) break; }`);
  for (const lang of ['vhdl', 'verilog']) for (const [family, clock] of [['lut4', 7], ['lut4', 5], ['artix7', 3]]) {
    const c = cosimulate(src, { file: 'a.cpp', top: 'f', lang, family, clock }), r = c.gen.report.latency;
    assert.deepEqual([c.errors, c.pass, r.max], [[], true, c.latency.max], `${family} ${clock} ns ${lang}`);
    assert.ok(r.min <= c.latency.min);
  }
});

// (body, pipeline, clock) -> the loop's cycles, 8 turns: measured in the hardware, not taken from the report
for (const [name, body, pragma, clock, loop] of [
  ['one state', 's += i * 3;', 'PIPELINE', 40, 9], ['stages', 's += a[i];', 'PIPELINE', 10, 9], ['a recurrence of two cycles', 's = s * 5 + i;', 'PIPELINE', 10, 16],
  ['a memory read and written', 'a[i] = a[i] + 1;', 'PIPELINE', 10, 16], ['a break known a stage late', 'if (a[i] > 900) break; s += a[i];', 'PIPELINE', 10, 10],
  ['not pipelined', 's += a[i];', 'PIPELINE off', 10, 33],
]) test(`#10752 a loop's own cycles in the report are those the hardware spends in it: ${name}`, () => {
  const src = `int f(int a[16]) {\n  int s = 0;\n  for (int i = 0; i < 8; i++) {\n#pragma HLS ${pragma}\n    ${body}\n  }\n  return s;\n}\nint main() { int a[16]; for (int i = 0; i < 16; i++) a[i] = i + 1; return f(a) == 9999; }\n`;
  const o = { file: 'a.cpp', top: 'f', clock }, r = cToHdl(src, o).report;
  assert.deepEqual([loopCycles(src, o), r.loops[0].cycles, r.latency.max], [{ loop, call: loop + 2 }, loop, loop + 2]);
});
