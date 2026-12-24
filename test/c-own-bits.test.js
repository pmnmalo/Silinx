// Silinx HLS (#10197): a multiplication's operand masked to its low bits, or an unsigned value's high ones, is those bits:
// the multiplier blocks a float's and a double's significands need, no more, and the C's results as before.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cToHdl } from '../core/c-hdl.js';
import { cosimulate } from '../core/c-cosim.js';
import { checkC } from '../core/c-check.js';
import { scheduled } from '../core/c-schedule.js';
import { operandOf } from '../core/c-mul-split.js';

/** The signed widths of the operands of `expr`'s multiplication. */
function widths(expr) {
  const src = `long long f(int a, int b, unsigned u, unsigned v, unsigned long long w) {\n  return ${expr};\n}\n`;
  const { graph: g } = scheduled(checkC(src, 't.c', { top: 'f', synthesis: true }), {}, { clock: 20 });
  // (the first: the multiplication as written, those it is split into after it)
  const n = g.nodes.find((x) => x.op === 'mul');
  return n.args.map((x) => operandOf(g, x, n.s)[1]);
}

test('#10197 an operand masked to its low bits, or shifted down: its own bits', () => {
  assert.deepEqual(widths('(a & 0xff) * b'), [9, 32]);
  assert.deepEqual(widths('(0xffff & a) * (u >> 16)'), [17, 17]);
  assert.deepEqual(widths('(w >> 32) * (w & 0xffffffffull)'), [33, 33]);
});

test('#10197 as they were: a mask of other bits, a signed value shifted, a shift by a variable, no mask', () => {
  assert.deepEqual(widths('(a & 0xf0) * b'), [32, 32]);
  assert.deepEqual(widths('(a & -1) * b'), [32, 32]);
  assert.deepEqual(widths('(a >> 20) * b'), [32, 32]);
  assert.deepEqual(widths('(u >> (b & 31)) * v'), [33, 33]);
  assert.deepEqual(widths('a * b'), [32, 32]);
});

for (const lang of ['vhdl', 'verilog']) {
  test(`#10197 masked, shifted and signed operands at their edges: the C's results, no warning, co-simulated in ${lang}`, () => {
    const exprs = ['(a & 0xff) * b', '(a & 0x7fffffff) * b', '(a & 0xf0) * b', '(u >> 31) * (v >> 1)', '(a >> 20) * b',
      '(long long)(a & 0xffff) * (u >> 16)', '(w >> 32) * (w & 0xffffffffull)', '(w >> 63) * v'];
    const src = `#include <stdio.h>
long long f(int k, int a, int b, unsigned u, unsigned v, unsigned long long w) {
  switch (k) {
${exprs.map((e, i) => `    case ${i}: return ${e};`).join('\n')}
  }
  return 0;
}
int main(void) {
  int k[6] = {0, -1, 1, 2147483647, (-2147483647 - 1), -559038737};
  for (int e = 0; e < ${exprs.length}; e++) for (int i = 0; i < 6; i++) for (int j = 0; j < 6; j++)
    printf("%lld ", f(e, k[i], k[j], k[j], k[i], ((unsigned long long)(unsigned)k[i] << 32) | (unsigned)k[j]));
  return 0;
}
`;
    const c = cosimulate(src, { file: 't.c', top: 'f', lang });
    assert.deepEqual([c.errors, c.pass, c.gen.diagnostics], [[], true, []]);
  });

  test(`#10197 a float's and a double's product: 4 blocks and 16 on a Spartan-3E, co-simulated in ${lang}`, () => {
    for (const [t, blocks] of [['float', 4], ['double', 16]]) {
      const src = `${t} f(${t} a, ${t} b) {\n  return a * b;\n}\n`;
      const tb = `${src}int main() {\n  ${t} z = 0, big = ${t === 'float' ? '3e38f' : '1e308'}, small = ${t === 'float' ? '1e-40f' : '1e-310'};\n  return f(1.5, -2.25) == (${t})-3.375 && f(small, 3) == small * 3 && f(big, 10) == big * 10 && f(z, -1) == 0 && f(small, small) == small * small ? 0 : 1;\n}\n`;
      const c = cosimulate(tb, { file: 't.c', top: 'f', lang, family: 'spartan3e', clock: 20 });
      assert.deepEqual([c.errors, c.pass, c.gen.diagnostics, c.gen.report.blocks], [[], true, [], blocks], t);
    }
  });
}
