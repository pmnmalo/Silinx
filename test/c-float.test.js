// Silinx HLS: float and double in the C simulation's test bench (core/c-float.js): printf's %f %e %g printed as C's
// library prints them (against cc on edge values: ties, exponents, the # and + flags), arithmetic and conversions,
// math.h, C++'s cout of doubles with <iomanip>'s state kept from one statement to the next. Refused in hardware.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulateC } from '../core/c-interp.js';
import { cToHdl } from '../core/c-hdl.js';
import { fmtFloat } from '../core/c-float.js';
import { noCC, compiledRun, rng } from './c-helpers.js';
import { apIntHeaders, runWithApInt } from './ap-int-ref.js';

const AP = await apIntHeaders();
const errs = (src, file = 'e.c') => cToHdl(src, { file }).diagnostics.filter((d) => d.severity === 'error').map((d) => `${d.line} ${d.message}`);

const VALUES = [0, 1, -1, 0.1, 0.125, 0.375, 2.5, 1e-5, 123456789, 1 / 3, -2 / 3, 1e21, 9.9999995, 0.00012345, 1e100, 5e-324, 123.456e-10, 99999.95, 0.5, 1.5, -0, 1e-300];
const FORMATS = ['%f', '%.2f', '%.0f', '%e', '%.3e', '%g', '%.3g', '%.10g', '%#g', '%G', '%E', '%.0e', '%+f', '% g', '%.0g', '%#.0f'];

const TB = `#include <stdio.h>
#include <math.h>
int scale(int x) { return x * 3 + 1; }
int main(void) {
  double acc = 0.0, w[5] = {0.5, 0.25, 0.125, 1e-3, -2.5};
  float f = 1.0f / 3;
  int errors = 0;
  for (int i = 0; i < 5; i++) {
    double y = scale(i) * w[i];
    acc += y;
    printf("%d %f %.3e %g %10.4f|%-8.2g|%+.1f\\n", i, y, y, acc, sqrt(fabs(acc)), y / 7, -y);
    if (fabs(y - (double)scale(i) * w[i]) > 1e-9) errors++;
  }
  int t = (int)(acc * 100);
  unsigned char c = (unsigned char)2.9;
  printf("%d %d %g %f %d %g %g\\n", t, c, f, (double)f, (int)-3.7, pow(2, 0.5), floor(-2.5) + ceil(2.1) + round(2.5) + round(-2.5));
  printf("%s\\n", acc > 3 ? "big" : "small");
  return errors;
}
`;

const COUT = `#include <iostream>
#include <iomanip>
#include <cmath>
#include "ap_int.h"
using namespace std;
int twice(int x) { return 2 * x; }
int main() {
  cout << twice(21) << endl;
  double v[] = {0.1, 2.0 / 3, 1234567.891, -0.000123456, 1e-10, 100.0};
  for (int i = 0; i < 6; i++) cout << v[i] << " ";
  cout << endl;
  cout << fixed << setprecision(3);
  for (int i = 0; i < 6; i++) cout << setw(12) << v[i];
  cout << endl;
  cout << 2.5 << " " << 7 << endl;
  cout << scientific << v[2] << " " << setprecision(1) << v[3] << endl;
  cout << defaultfloat << setprecision(10) << v[1] << " " << hex << 255 << " " << dec << 255 << endl;
  ap_int<12> a = -100;
  ap_uint<70> big = 1;
  big = big << 69;
  char c = 'Z';
  unsigned char u = 65;
  bool b = true;
  cout << a << " " << big << " " << c << u << " " << b << " " << a.to_double() / 8 << " " << sqrt(2.0) << endl;
  cout << setfill('0') << setw(6) << -42 << setfill(' ') << "|" << left << setw(5) << 3 << "|" << endl;
  return 0;
}
`;

test('printf\'s %f %e %g of a double: as cc\'s library prints them (the exact value rounded half to even, two-digit exponents, the flags)', { skip: noCC }, () => {
  const lit = (x) => (Object.is(x, -0) ? '-0.0' : x.toExponential(17));
  const src = `#include <stdio.h>\nint main(void) {\n  double v[] = {${VALUES.map(lit).join(', ')}};\n  for (int i = 0; i < ${VALUES.length}; i++) {\n${FORMATS.map((f) => `    printf("${f}|", v[i]);`).join('\n')}\n    printf("\\n");\n  }\n  return 0;\n}\n`;
  const ref = compiledRun(src).output.split('\n');
  VALUES.forEach((x, i) => {
    const mine = FORMATS.map((f) => { const m = /%([-+ 0#]*)(?:\.(\d+))?([a-zA-Z])/.exec(f); return `${fmtFloat(m[3], x, m[2] === undefined ? undefined : Number(m[2]), m[1])}|`; }).join('');
    assert.equal(mine, ref[i], `${x}`);
  });
  // (and through the C simulation)
  assert.equal(simulateC(src, { file: 'f.c' }).output, ref.join('\n'));
});

// (#9948: the exponent was log10's, rounded: 35 for the double just below 1e35)
test('printf\'s digits of a double just below a power of ten: 9.99…, its own exponent, not the power of ten', () => {
  const SRC = '#include <stdio.h>\nint twice(int x) { return 2 * x; }\nint main(void) {\n  float f = 1e10f;\n  printf("%.17g %.16g %.17g\\n", 1e35, 1e23, 1e-7);\n  printf("%.16e %.3g %.17g %.9g\\n", 1e35, 1e35, 0.1, f);\n  return 0;\n}\n';
  const sim = simulateC(SRC, { file: 'p.c' });
  assert.deepEqual([sim.error, sim.diagnostics, sim.exitCode], [null, [], 0]);
  assert.equal(sim.output, '9.9999999999999997e+34 9.999999999999999e+22 9.9999999999999995e-08\n9.9999999999999997e+34 1e+35 0.10000000000000001 1e+10\n');
  // (rounded up to the next power of ten where the precision does not show the difference; a tie to the even digit)
  assert.deepEqual([['g', 1e35, 16], ['g', 99999.95, 6], ['g', 999999.5, 6], ['e', 9.5, 0], ['g', 34050, 3], ['g', 100, 3], ['g', 1e5, 5], ['g', 9.9999e-5, 3]].map(([c, x, p]) => fmtFloat(c, x, p)),
    ['1e+35', '99999.9', '1e+06', '1e+01', '3.4e+04', '100', '1e+05', '0.0001']);
  // (# keeps the point and the zeros, %g's too when no digit follows)
  assert.deepEqual([[123456, 6], [0, 0], [0, 3], [1e6, 1]].map(([x, p]) => fmtFloat('g', x, p, '#')), ['123456.', '0.', '0.00', '1.e+06']);
  assert.deepEqual([Infinity, -Infinity, NaN].map((x) => [fmtFloat('g', x, 17), fmtFloat('E', x, 3)]), [['inf', 'INF'], ['-inf', '-INF'], ['nan', 'NAN']]);
});

/** Doubles of every exponent, the denormals' too, floats of every exponent, the powers of ten with both neighbours. */
function everyExponent() {
  const r = rng(9948), dv = new DataView(new ArrayBuffer(8)), out = [0, -0, 5e-324, Number.MAX_VALUE, Infinity, -Infinity, NaN];
  const of = (b) => { dv.setBigUint64(0, b); return dv.getFloat64(0); };
  for (let e = 0; e < 2047; e++) { dv.setUint32(0, (((r() & 1) << 31) | (e << 20) | (r() & 0xfffff)) >>> 0); dv.setUint32(4, r()); out.push(dv.getFloat64(0)); }
  for (let e = 0; e < 255; e++) { dv.setUint32(0, (((r() & 1) << 31) | (e << 23) | (r() & 0x7fffff)) >>> 0); out.push(dv.getFloat32(0)); }
  for (let k = -323; k <= 308; k++) { const x = Number(`1e${k}`); dv.setFloat64(0, x); const b = dv.getBigUint64(0); out.push(of(b - 1n), x, of(b + 1n)); }
  return out;
}

test('printf\'s %e and %g of doubles and floats of every exponent, 0 to 20 decimals: the digits of JavaScript\'s own toExponential', () => {
  everyExponent().filter((x) => x && Number.isFinite(x)).forEach((x, i) => {
    for (const p of [i % 21, 15, 16]) {
      if (/^50*$/.test(x.toExponential(100).split('e')[0].replace(/\D/g, '').slice(p + 1))) continue;   // (a tie: JavaScript's rounded up, C's to even)
      const js = x.toExponential(p).replace(/e([+-])(\d)$/, 'e$10$2');
      assert.equal(fmtFloat('e', x, p), js);
      const X = Number(js.split('e')[1]);
      if (X < -4 || X > p) assert.equal(fmtFloat('g', x, p + 1, '#'), p ? js : js.replace('e', '.e'));
    }
  });
});

test('printf\'s %f %e %g of doubles and floats of every exponent, denormals, infinities, -0, precisions 0 to 20: as cc\'s library prints them', { skip: noCC }, () => {
  const dv = new DataView(new ArrayBuffer(8)), xs = everyExponent();
  const hex = xs.map((x) => { dv.setFloat64(0, x); return `0x${dv.getBigUint64(0).toString(16)}ULL`; });
  const ref = compiledRun(`#include <stdio.h>\nunion u { unsigned long long b; double d; } v[] = {${hex.map((h) => `{${h}}`).join(',')}};\nint main(void) {\n  for (int i = 0; i < ${xs.length}; i++) printf("%.*f %.*e %.*g %.17g\\n", i % 21, v[i].d, i % 21, v[i].d, i % 21, v[i].d, v[i].d);\n  return 0;\n}\n`).output.split('\n');
  assert.equal(ref.length, xs.length + 1);
  xs.forEach((x, i) => assert.equal([['f', i % 21], ['e', i % 21], ['g', i % 21], ['g', 17]].map(([c, p]) => fmtFloat(c, x, p)).join(' '), ref[i], `${x}, ${i % 21}`));
});

test('a test bench with doubles and floats: arithmetic, conversions (to int toward zero, to unsigned char, float rounding), math.h, printf\'s widths: the C simulation as cc\'s', { skip: noCC }, () => {
  const sim = simulateC(TB, { file: 'tb.c' });
  assert.deepEqual([sim.error, sim.diagnostics], [null, []]);
  const ref = compiledRun(TB);
  assert.deepEqual([sim.output, sim.exitCode], [ref.output, ref.exitCode]);
});

test('C++\'s cout of doubles (6 significant digits), fixed / scientific / defaultfloat and setprecision kept from one statement to the next, hex / dec, setfill and setw, chars, bools, ap_int\'s to_double, wide ap_uint: as the C++ compiler with AMD\'s ap_int.h', { skip: AP.why || false }, () => {
  const sim = simulateC(COUT, { file: 'cout.cpp' });
  assert.deepEqual([sim.error, sim.diagnostics, sim.exitCode], [null, [], 0]);
  assert.equal(sim.output, runWithApInt(COUT, AP.dir));
});

test('floating point in hardware: math.h of values but sqrt and fabs refused (float and double made: test/c-float-hw.test.js, #1768, #1773, #1783)', () => {
  // (sqrt made, #1783; exp of a value not yet)
  assert.deepEqual(errs('#include <math.h>\nint f(int x) {\n  return (int)sqrt(x) + (int)lround(x);\n}\n'), ['3 lround: floating point is not supported in Silinx HLS yet (math.h in hardware: sqrt, fabs, floor, ceil, trunc, round, fmin, fmax, copysign, exp, log, sin, cos, pow, tan, log2, log10, exp2, hypot, fmod, atan, asin, acos, atan2, sinh, cosh, tanh and cbrt, the others only of constants, a table computed at synthesis, #1761)']);
  // (a double and a double constant: made, #1773)
  assert.deepEqual(errs('int f(int x) {\n  double d = x * 0.5;\n  return d;\n}\n'), []);
  assert.deepEqual(errs('int f(int x) {\n  return x * 0.5;\n}\n'), []);
  const run = (src) => simulateC(src, { file: 't.c' }).error?.message;
  assert.equal(run('int f(int x) { return x; }\nint main(void) { double d = 2.5; int k = (int)(d % 2); return k; }\n'), "the operator '%' of a floating-point value");
});
