// Silinx HLS (#10197, core/c-timing.js): a multiplication's delay by its operands' own widths, the 17-bit limbs of the wider
// (core/c-mul-split.js's), not by the type C computes it in: a float's 24 x 24 in 128 bits is two limbs, not four.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Graph } from '../core/c-graph.js';
import { cToHdl } from '../core/c-hdl.js';
import { cosimulate } from '../core/c-cosim.js';
import { FAMILIES, nodeDelay, pathDelay } from '../core/c-timing.js';

/** A multiplication of two operands of wa and wb bits, extended to w. */
const mulOf = (wa, wb, w, s = false) => {
  const g = new Graph(), x = (key, n) => g.add('ext', [g.add('in', [], { w: n, s }, { port: { key } })], { w, s });
  return [g, g.get(g.add('mul', [x('a', wa), x('b', wb)], { w, s }))];
};

test('#10197 a multiplication by the limbs of its wider operand: never over its type\'s delay, nor one block for an operand over 18 bits', () => {
  for (const family of ['artix7', 'spartan3e']) {
    const block = FAMILIES[family].mul(36), blocks = (...a) => { const [g, n] = mulOf(...a); return Math.round(nodeDelay(g, n, family) / block); };
    // (both operands over the 25 bits of a DSP48E1's wider side: one more on the Artix-7, as routed)
    const more = family === 'artix7' ? 1 : 0;
    assert.deepEqual([[17, 17, 64], [24, 24, 128], [10, 26, 64], [33, 33, 128], [32, 16, 128], [53, 53, 128], [64, 64, 128]].map((a) => blocks(...a)), [1, 2, 2, 2 + more, 2, 4, 4]);
    assert.deepEqual([blocks(18, 18, 64, true), blocks(19, 18, 64, true)], [1, 2]);
    // (the low half alone, an int's product in an int: as before)
    assert.equal(blocks(31, 31, 32), 1);
  }
});

// (the Spartan-3E's, routed by the open flow between two registers, XC3S250E -4: unsigned operands, the period in ns)
const ROUTED = [[18, 18, 11.80], [10, 26, 10.60], [24, 24, 13.93], [33, 33, 15.11]];
test('#10197 the Spartan-3E\'s multiplications routed: the delay counted, and the registers\' 1.2 ns, not under the period', () => {
  for (const [a, b, period] of ROUTED) { const [g, n] = mulOf(a, b, 128); assert.ok(nodeDelay(g, n, 'spartan3e') + 1.2 >= period, `${a} x ${b}`); }
});

test('#10197 whether a function is combinational is chosen by the type, as before: one Vitis HLS makes sequential keeps its ports', () => {
  const [g, n] = mulOf(18, 18, 72, true);
  assert.ok(pathDelay(g) > nodeDelay(g, n));
  const c = cToHdl('#include <ap_int.h>\nap_int<36> f(ap_int<18> a, ap_int<18> b) { return (ap_int<36>)a * (ap_int<36>)b; }\n', { file: 'a.cpp', top: 'f', clock: 10 });
  assert.deepEqual([c.sequential, c.ports.slice(0, 2).map((p) => p.name)], [true, ['ap_clk', 'ap_rst']]);
});

const SRC = `void top(float a[16], float b[16]) {
  for (int i = 0; i < 16; i++) {
    float x = a[i];
    b[i] = (x * 7.5f + 3.0f) * x + 11.0f;
  }
}
int main(void) {
  float a[16], b[16];
  for (int i = 0; i < 16; i++) a[i] = (i - 5) * 1.25f;
  top(a, b);
  for (int i = 0; i < 16; i++) if (b[i] != (a[i] * 7.5f + 3.0f) * a[i] + 11.0f) return 1;
  return 0;
}
`;
for (const lang of ['vhdl', 'verilog']) test(`#10197 #10292 a pipelined loop of float multiplications: its stages fit 10 ns, its path once routed is said; at 5 ns no stages are made: co-simulated in ${lang}`, () => {
  const o = { file: 'a.c', lang, top: 'top' }, slow = (more) => cToHdl(SRC, { ...o, ...more }).report.slowLoops;
  assert.deepEqual([slow({ clock: 10 }), slow({ clock: 20, family: 'spartan3e' }), slow({ clock: 5 })], [[{ line: 2, ns: 12.11, routed: true }], [{ line: 2, ns: 20.06, routed: true }], [{ line: 2, ns: 9.5, routed: true, unstaged: true }]]);
  const r = cosimulate(SRC, { ...o, clock: 10 });
  assert.deepEqual([r.errors, r.mismatches, r.pass, r.sim.exitCode], [[], [], true, 0]);
});
