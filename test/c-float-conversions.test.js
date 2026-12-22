// Silinx HLS: the conversions around float and double. To an integer wider than 32 bits, at its own width (#9672,
// core/c-softfloat.js's toWide): the library's function at every width from 33 to 65 against BigInt, long long's against a C
// compiler's, co-simulated in VHDL and Verilog. A shared unit's operation of its operands' precision, whatever expression
// they are (#9673, core/c-float-units.js). An integer beside a float rounded to float first, once, in the C simulation
// (#9674, core/c-interp-expr.js), against a C compiler's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulateC } from '../core/c-interp.js';
import { cosimulate } from '../core/c-cosim.js';
import { cToHdl } from '../core/c-hdl.js';
import { MATH } from '../core/c-float.js';
import { toWide } from '../core/c-softfloat.js';
import { COMB, noCC, compiledRun, rng } from './c-helpers.js';

const big = (k, v) => (typeof v === 'bigint' ? `${v}` : v);
const messages = (g) => g.diagnostics.map((d) => `${d.severity}: ${d.message}`);
/** Co-simulated in both languages, passing: the generated modules' units and messages, the same in both. */
function cosim(src, opts = {}) {
  const [v, w] = ['vhdl', 'verilog'].map((lang) => {
    const r = cosimulate(src, { file: 'f.c', top: 'top', lang, ...opts });
    assert.deepEqual([r.errors, r.pass], [[], true], `${lang}: ${JSON.stringify(r.mismatches.slice(0, 3), big)}`);
    return { units: (r.gen.report?.functions || []).map((f) => `${f.name}:${f.calls}`), messages: messages(r.gen), output: r.output, calls: r.calls };
  });
  assert.deepEqual(v, w);
  return v;
}
const asCC = (src) => { const s = simulateC(src, { file: 'f.c' }); assert.equal(s.error, null); assert.equal(s.output, compiledRun(src).output); };

const f64 = new Float64Array(1), u64 = new BigUint64Array(f64.buffer), f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
const VALUES = (() => {
  const v = [0, -0, 0.99, -0.99, 1, -1.5, 2 ** 31, 2 ** 32, 4294967295, 5e9, -5e9, 2 ** 52 + 0.5, 2 ** 53 + 2, -(2 ** 53) - 2, 2 ** 62, 2 ** 63, -(2 ** 63), 1.5e19, 2 ** 64, 2 ** 64 + 4096, 1e25, 2 ** 117, 1e300, Infinity, -Infinity, NaN, 5e-324];
  const r = rng(9672);
  for (let i = 0; i < 60; i++) v.push((r() - 2 ** 31) * 2 ** (r() % 42) + (r() % 1000) / 1000);
  return v;
})();

test('#9672 a float and a double to an integer of every width from 33 to 65: truncated toward zero, its bits modulo 2^W, as BigInt gives them', () => {
  const widths = Array.from({ length: 33 }, (_, k) => k + 33);
  for (const [p, T, fmt, bits, val] of [
    ['f64', 'unsigned long long', 'ull', (x) => { f64[0] = x; return u64[0]; }, (x) => x],
    ['f32', 'unsigned', 'u', (x) => { f32[0] = x; return u32[0]; }, Math.fround]]) {
    const src = `#include <stdio.h>\n${widths.map((W) => toWide(p, W)).join('')}
static const ${T} A[${VALUES.length}] = {${VALUES.map((x) => `${bits(x)}${fmt}`).join(', ')}};
int top(int x) { return x; }
int main(void) {
  for (int i = 0; i < ${VALUES.length}; i++) {
${widths.map((W) => `    { ap_uint<${W}> v = ap_${p}_to_u${W}(A[i]); printf("%llu ", (unsigned long long)(v >> 32)); printf("%llu ", (unsigned long long)v & 0xffffffffull); }`).join('\n')}
    printf("\\n");
  }
  return 0;
}
`;
    const s = simulateC(src, { file: 'w.c' });
    assert.deepEqual([s.error, s.diagnostics.filter((d) => d.severity === 'error')], [null, []]);
    const got = s.output.trim().split('\n').map((l) => l.trim().split(' ').map(BigInt));
    VALUES.forEach((x, i) => widths.forEach((W, k) => {
      const v = val(x), e = BigInt.asUintN(W, Number.isFinite(v) ? BigInt(Math.trunc(v)) : 0n);
      assert.equal((got[i][2 * k] << 32n) | got[i][2 * k + 1], e, `${p} ${x} to ${W} bits`);
    }));
  }
});

const WIDE = `#include <stdio.h>
long long top(double a, float b, unsigned long long *u, long long *f, unsigned long long *g) {
  *u = (unsigned long long)a;
  *f = b;
  *g = (unsigned long long)b;
  long long k = 5e9;
  return (long long)a + k;
}
int main(void) {
  double a[6] = {5e9, 0.75, 4611686018427387904.0, 9007199254740993.0, 1e18, 4294967295.5};
  unsigned long long u, g; long long f;
  for (int i = 0; i < 6; i++) { long long r = top(a[i], (float)a[i], &u, &f, &g); printf("%lld %llu %lld %llu\\n", r, u, f, g); }
  return 0;
}
`;
test('#9672 long long and unsigned long long from a double, a float and a constant: the C simulation as cc\'s', { skip: noCC }, () => asCC(WIDE));

test('#9672 long long and unsigned long long: co-simulated in VHDL and Verilog, combinational and sequential, no warnings', () => {
  for (const clock of [COMB, 10]) {
    const r = cosim(WIDE, { clock });
    assert.deepEqual([r.calls, r.messages], [6, []]);
    assert.equal(r.output.split('\n')[0], '10000000000 5000000000 5000000000 5000000000');
  }
});

test('#9672 a signed target, negative values, and ap_int / ap_uint of 33, 40 and 72 bits: co-simulated, no warnings', () => {
  const src = `#include "ap_int.h"
void top(double a, ap_int<33> *p, ap_uint<40> *q, ap_int<72> *r, long long *s) { *p = (ap_int<33>)a; *q = (ap_uint<40>)a; *r = (ap_int<72>)a; *s = (long long)a; }
int main() {
  double a[5] = {-5e9, 4294967297.0, 1e20, -4294967295.75, 1e12};
  ap_int<33> p; ap_uint<40> q; ap_int<72> r; long long s;
  for (int i = 0; i < 5; i++) top(a[i], &p, &q, &r, &s);
  return 0;
}
`;
  const r = cosim(src, { file: 'f.cpp', clock: COMB });
  assert.deepEqual([r.calls, r.messages], [5, []]);
});

test('#9672 what is not made stays refused: a 64-bit integer to a double, a double to an ap_fixed', () => {
  const errors = (src, file) => cToHdl(src, { file, top: 'top' }).diagnostics.filter((d) => d.severity === 'error').map((d) => d.message);
  assert.deepEqual(errors('double top(long long a) { return (double)a; }', 'f.c'), ['a 64-bit integer converted to a double: not made yet (32 bits at most)']);
  assert.deepEqual(errors('#include "ap_fixed.h"\nap_fixed<48, 40> top(double a) { return (ap_fixed<48, 40>)a; }', 'f.cpp'), ['a double converted to an ap_fixed: not made yet']);
});

const NONE = 'warning: #pragma HLS ALLOCATION of fmul: no float operation of it here that a unit can make: ignored';
const unit = (body, ops = ['fmul']) => `#include <stdio.h>
#include <math.h>
double top(double a, double b, float f) {
${ops.map((op) => `#pragma HLS ALLOCATION operation instances=${op} limit=1`).join('\n')}
  ${body}
}
int main(void) { printf("%.17g %.17g\\n", top(1.1234567890123, 2.3, 0.3f), top(0.1, 0.7, 1.7f)); return 0; }
`;
test('#9673 an operand a double whatever expression it is: its operation is no float unit\'s, said', () => {
  for (const body of ['double r = fabs(a) * f; return r;', 'double r = (a++) * f; return r + a;', 'double r = (++a) * f; return r;', 'double r = (b = a, a) * f; return r + b;',
    'double r; { double x = a; r = x * f; } { float x = f; r += x; } return r;', 'float r = f; r *= fmax(a, b); return r;']) {
    assert.deepEqual(cosim(unit(body)), { units: [], messages: [NONE], output: simulateC(unit(body), { file: 'f.c' }).output, calls: 2 }, body);
  }
});

test('#9673 a unit\'s own result keeps its precision: (a + b) * f with dadd shared too, in either order', () => {
  for (const ops of [['dadd', 'fmul'], ['fmul', 'dadd']]) {
    const r = cosim(unit('double r = (a + b) * f; return r;', ops));
    assert.deepEqual([r.units, r.messages], [['ap_unit_dadd:1'], [NONE]], ops.join());
  }
});

test('#9673 a float operation still shared: fabsf, a comparison, an int, a cast and a struct\'s member beside a float', () => {
  const r = cosim(unit('struct { float x; } s; s.x = f; float r = fabsf(f) * f; r = r * (a > b); r = r * 3; r = (float)a * r; r *= s.x; return r;'));
  assert.deepEqual([r.units, r.messages], [['ap_unit_fmul:5'], []]);
});

test('#9673 every math.h function the front end takes beside a float: a double\'s never a float unit\'s, a float\'s one', () => {
  for (const [name, m] of Object.entries(MATH)) {
    if (m.int || /^ldexp|^fmod/.test(name)) continue;   // (lround and ldexp of constants only; fmod a loop of its own)
    const args = Array.from({ length: m.n }, () => (name.endsWith('f') ? 'f' : 'a')).join(', ');
    const g = cToHdl(unit(`double r = ${name}(${args}) * f; return r;`), { file: 'f.c', top: 'top', lang: 'vhdl' });
    assert.equal(g.ok, true, name);
    assert.deepEqual([(g.report.functions || []).map((x) => x.name), messages(g)], name.endsWith('f') ? [['ap_unit_fmul'], []] : [[], [NONE]], name);
  }
});

const ROUND = `#include <stdio.h>
float top(int a, unsigned u, float f, int *c) {
  *c = (u == f) + 2 * (a < f) + 4 * (f >= a) + 8 * (a != f);
  return f * a + u - (a / f);
}
int main(void) {
  int a[5] = {16777217, -16777219, 2147483647, 3, 33554435}, c;
  unsigned u[5] = {4294967295u, 16777217u, 7u, 4294967167u, 16777219u};
  float f[5] = {4294967296.0f, 16777216.0f, 2147483648.0f, 0.1f, 33554436.0f};
  for (int i = 0; i < 5; i++) { float r = top(a[i], u[i], f[i], &c); printf("%.9g %d\\n", r, c); }
  long long x[4] = {1152921573326323713LL, -1152921573326323713LL, 9007199791611905LL, 9223372036854775807LL};
  for (int i = 0; i < 4; i++) {
    float g = x[i];
    printf("%.9g %.9g %d %.17g %d\\n", g, x[i] * 1.0f, x[i] == g, x[i] * 1.0, x[i] == (double)g);
  }
  printf("%.9g %d %d\\n", 0.1f * 16777217, 4294967295u == 4294967296.0f, 16777217 == 16777216.0);
  return 0;
}
`;
test('#9674 an int, an unsigned and a long long beside a float: rounded to float once, beside a double not: the C simulation as cc\'s', { skip: noCC }, () => asCC(ROUND));

test('#9674 the co-simulation of an int beside a float passes in VHDL and Verilog, no warnings; the values C gives', () => {
  const r = cosim(ROUND, { clock: COMB });
  assert.deepEqual([r.calls, r.messages], [5, []]);
  assert.equal(r.output.trim().split('\n').at(-1), '1677721.62 1 0');
});
