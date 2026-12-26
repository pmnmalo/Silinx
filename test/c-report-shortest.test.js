// The report's shortest latency (#10752), against the co-simulation's: a loop of a constant count always runs its turns, so its
// shortest latency is not the path round it; one left by a break or a return may be shorter; an if's branches both count.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cosimulate } from '../core/c-cosim.js';
import { cToHdl } from '../core/c-hdl.js';
import { leaves } from '../core/c-submodule.js';

const OFF = '\n#pragma HLS PIPELINE off\n';
const SRC = (body) => `void f(int a[16], int c[16], int k) {
  ${body}
}
int main() {
  int a[16], c[16];
  for (int i = 0; i < 16; i++) { a[i] = i; c[i] = 0; }
  for (int k = 0; k < 18; k++) f(a, c, k);
  for (int i = 0; i < 16; i++) a[i] = 5;
  f(a, c, 5);
  return 0;
}
`;
// (exact: the report's shortest and longest are those co-simulated; else within them)
const CASES = {
  'a pipelined loop': { body: 'for (int i = 0; i < 16; i++) c[i] = a[i] + k;', latency: { min: 19, max: 19 }, exact: true },
  'a loop not pipelined': { body: `for (int i = 0; i < 16; i++) {${OFF}c[i] = a[i] + k; }`, latency: { min: 67, max: 67 }, exact: true },
  'a loop in a loop': { body: 'for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) c[i] = a[j * 4 + i] + k;', latency: { min: 35, max: 35 }, exact: true },
  'two loops': { body: 'for (int i = 0; i < 16; i++) c[i] = a[i] + k;\n  for (int i = 0; i < 8; i++) c[i] = a[i] * c[i + 8];', latency: { min: 36, max: 36 }, exact: true },
  'an unrolled loop': { body: 'for (int i = 0; i < 16; i++) {\n#pragma HLS UNROLL factor=4\nc[i] = a[i]; }', latency: { min: 11, max: 11 }, exact: true },
  'a loop under an if: not entered, too': { body: 'if (k > 1) for (int i = 0; i < 16; i++) c[i] = a[i];', latency: { min: 2, max: 20 }, exact: true },
  'a loop left by a return': { body: 'for (int i = 0; i < 16; i++) { if (a[i] == k) return; c[i] = a[i]; }', latency: { min: 3, max: 35 }, exact: true },
  'an inner loop left by a break': { body: 'for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) { if (a[i] == k) break; c[i + j * 4] = a[j * 4 + i]; }', latency: { min: 27, max: 51 }, exact: true },
  'a loop not pipelined left by a break': { body: `for (int i = 0; i < 16; i++) {${OFF}if (a[i] == k) break; c[i] = a[i]; }`, latency: { min: 6, max: 115 } },
  'a loop of a continue': { body: `for (int i = 0; i < 16; i++) {${OFF}if (a[i] == k) continue; c[i] = a[i] * a[15 - i]; }`, latency: { min: 83, max: 147 } },
  'a count of the inputs: none, too': { body: 'for (int i = 0; i < (k & 15); i++) c[i] = a[i];', latency: { min: 2, max: null } },
};
for (const [name, { body, latency, exact }] of Object.entries(CASES)) test(`#10752 the report's shortest latency: ${name}`, () => {
  for (const lang of ['vhdl', 'verilog']) {
    const c = cosimulate(SRC(body), { file: 'a.cpp', top: 'f', lang });
    assert.deepEqual([c.errors, c.pass, c.gen.report.latency], [[], true, latency], lang);
    const { min, max } = c.latency;
    if (exact) assert.deepEqual({ min, max }, latency, lang);
    else assert.ok(latency.min <= min && (latency.max === null || max <= latency.max), `${lang}: ${min} to ${max}`);
  }
});

test("#10752 an iteration that skips a branch's states is shorter: the shortest latency no longer than the one measured", () => {
  const src = SRC('int acc = 0;\n  for (int i = 0; i < 4; i++) for (int j = 0; j < 4; j++) {\n    if (j == 0) acc = 0;\n    acc += a[j] * j;\n    if (j == 3) { if (i % 2 == 0) c[i] = acc / 20; else c[i] = 0; }\n  }');
  const c = cosimulate(src, { file: 'a.cpp', top: 'f', lang: 'verilog' });
  assert.deepEqual([c.errors, c.pass], [[], true]);
  const { min, max } = c.gen.report.latency;
  assert.ok(min > 4 && min <= c.latency.min && c.latency.max <= max, `${min} to ${max}, measured ${c.latency.min} to ${c.latency.max}`);
});

test('#10752 a loop left before its count: a break of its own or a return, not a break of a loop or a switch in it', () => {
  const b = { kind: 'break' }, block = (...items) => ({ kind: 'block', items });
  const inIf = { kind: 'if', cond: { kind: 'id', name: 'x' }, then: block(b), else: null };
  assert.deepEqual([b, inIf, block(inIf), { kind: 'return' }].map((x) => leaves(x)), [true, true, true, true]);
  const inner = (kind, x) => ({ kind, body: block(x) });
  assert.deepEqual(['for', 'while', 'do', 'switch'].map((k) => leaves(block(inner(k, inIf)))), [false, false, false, false]);
  assert.equal(leaves(block(inner('for', { kind: 'return' }))), true);
  assert.deepEqual([null, block(), { kind: 'continue' }].map((x) => leaves(x)), [false, false, false]);
});

test('#10752 the hardware is as it was: only the report changes', () => {
  const g = cToHdl(SRC(CASES['a pipelined loop'].body), { file: 'a.cpp', top: 'f', lang: 'verilog' });
  assert.deepEqual([g.report.loops.map((l) => [l.trip, l.ii, l.cycles]), g.diagnostics.map((d) => d.message)], [[[16, 1, 17]], []]);
});
