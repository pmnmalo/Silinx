// Silinx HLS: a floating-point literal in the hardware is C's (core/c-dataflow-fixed.js's floatConst): one with the suffix f
// rounded to float wherever it goes, beside a double, to an integer or an ap_fixed (#9784); its sign changed any number of
// times, its precision kept (#9813). The C simulation against a C compiler's, the hardware against it in VHDL and Verilog.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulateC } from '../core/c-interp.js';
import { cosimulate } from '../core/c-cosim.js';
import { noCC, compiledRun } from './c-helpers.js';

const big = (k, v) => (typeof v === 'bigint' ? `${v}` : v);
/** Co-simulated in both languages, passing, with no message. */
function cosim(src, file = 'f.c') {
  for (const lang of ['vhdl', 'verilog']) {
    const r = cosimulate(src, { file, top: 'top', lang });
    assert.deepEqual([r.errors, r.pass], [[], true], `${lang}: ${JSON.stringify(r.mismatches.slice(0, 3), big)}`);
    assert.deepEqual(r.gen.diagnostics.map((d) => `${d.severity}: ${d.message}`), [], lang);
  }
}
/** A top returning the expression, of a and b, called on a few values, each result's bits printed. */
const top = (T, expr) => `#include <stdio.h>
#include <string.h>
${T} top(${T} a, ${T} b) { return ${expr}; }
int main(void) {
  ${T} A[4] = {1.0, -3.75, 0.1, 1e10}, B[4] = {1.0, 0.3, -7.5, 1e-10};
  for (int i = 0; i < 4; i++) { ${T} r = top(A[i], B[i]); unsigned ${T === 'float' ? 'int' : 'long long'} u; memcpy(&u, &r, sizeof u); printf("%llx\\n", (unsigned long long)u); }
  return 0;
}
`;
const CASES = [
  ...['0.1f + b', 'b * 0.1f', 'b - -0.1f', 'b >= 0.3f ? 1.0 : 2.0', 'a > 0 ? 0.1f : b', '(double)0.1f', '0.1f + 0.2f + b', '0.1f / 0.3f + b', '0.1 + b', '+0.1f + b'].map((e) => ['double', e]),
  ...['- -2.25f', 'a * (- -2.25f)', '- - -2.25f', '-(+0.1f)', '-(-(0.1f)) + b', '-(-0.0f)', '- -2.25'].map((e) => ['float', e]),
  ...['- -2.25', '- -0.1f', '-(-(-0.1f)) * b', '- - -0.1'].map((e) => ['double', e]),
];
const asCC = (src) => { const s = simulateC(src, { file: 'f.c' }); assert.equal(s.error, null); assert.equal(s.output, compiledRun(src).output); };

for (const [T, e] of CASES) {
  test(`#9784 #9813 ${T}: ${e}, in VHDL and Verilog as in C, no messages`, () => cosim(top(T, e)));
}
test('#9784 #9813 the C simulation of each as a C compiler\'s', { skip: noCC }, () => { for (const [T, e] of CASES) asCC(top(T, e)); });

test('#9784 a float literal to an integer and to an ap_fixed: rounded to float first', () => {
  cosim(`int top(int a) { return a + (int)16777216.9999f + (int)- -3.99f; }
int main(void) { return top(1) != 16777221; }
`);
  cosim(`#include <ap_fixed.h>
ap_fixed<48, 8> top(ap_fixed<48, 8> a) { ap_fixed<48, 8> k = 0.1f; ap_fixed<48, 8> m = - -0.1f; return a + k + m; }
int main() { return top(1) == ap_fixed<48, 8>(1); }
`, 'f.cpp');
});
