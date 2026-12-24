// Silinx HLS (#10197): whether any stage of a pipeline is busy, a tree of ORs of the stages' valid bits, not a chain of one
// a stage: a loop of many stages was said not to fit the clock by that chain alone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cToHdl } from '../core/c-hdl.js';
import { cosimulate } from '../core/c-cosim.js';

const LOOP = `void top(float a[16], float b[16]) {
  for (int i = 0; i < 16; i++) {
    float x = a[i];
    b[i] = ((x + 3.0f) + x) + 11.0f;
  }
}
`;
const FN = `int top(int a, int b) {
#pragma HLS PIPELINE II=1
  return (a / b) + (a % 7) * b;
}
`;
const TB = {
  loop: `int main(void) {
  float a[16], b[16];
  for (int t = 0; t < 2; t++) {
    for (int i = 0; i < 16; i++) a[i] = (i - 5) * 1.25f + t;
    top(a, b);
    for (int i = 0; i < 16; i++) if (b[i] != ((a[i] + 3.0f) + a[i]) + 11.0f) return 1;
  }
  return 0;
}
`,
  fn: `int main(void) {
  for (int i = 1; i < 9; i++) if (top(1000 * i - 3700, i) != (1000 * i - 3700) / i + ((1000 * i - 3700) % 7) * i) return 1;
  return 0;
}
`,
};
const make = (src, o) => { const g = cToHdl(src, { file: 'a.c', lang: 'verilog', top: 'top', clock: 10, ...o }); assert.equal(g.ok, true, JSON.stringify(g.diagnostics)); return g; };

test('#10197 a pipelined loop of many stages fits the clock: no path of its stages\' valid bits said', () => {
  for (const o of [{ clock: 10 }, { clock: 20, family: 'spartan3e' }]) {
    const g = make(LOOP, o), stages = (g.hdl.match(/^ *reg .*_v\d+;/gm) || []).length;
    assert.ok(stages > 8, `${stages} stages`);
    // (by the schedule's delays; the float additions' own path once routed is said, #10292)
    assert.deepEqual(g.report.slowLoops.filter((l) => l.unstaged), [], JSON.stringify(o));
  }
});

for (const lang of ['vhdl', 'verilog']) for (const [name, src] of [['loop', LOOP], ['fn', FN]]) {
  test(`#10197 a pipelined ${name === 'fn' ? 'function' : 'loop'} of many stages ends when its last one does: co-simulated in ${lang}`, () => {
    const r = cosimulate(src + TB[name], { file: 'a.c', lang, clock: 10, top: 'top' });
    assert.deepEqual([r.errors, r.mismatches, r.pass, r.sim.exitCode], [[], [], true, 0]);
    assert.ok(r.calls > 1);
  });
}
