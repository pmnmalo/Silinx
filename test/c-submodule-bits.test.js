// Silinx HLS (#10202, core/c-submodule.js): what a function that is a module of its own (INLINE off) is given and gives,
// of every type: an array of the top's, one local to it, a stream, a value, a pointer to one, its result. A float's, a
// double's and an ap_fixed's bits pass as they are; the co-simulation right in VHDL and Verilog, no warnings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cosimulate } from '../core/c-cosim.js';

const H = '#include <ap_int.h>\n#include <ap_fixed.h>\n#include <hls_stream.h>\n', OFF = '#pragma HLS INLINE off\n';
// (a loop of n iterations, so that it has states: a combinational function's logic is in its caller's)
const TIMES = (T) => `  ${T} s = 0;\n  for (int i = 0; i < n; i++) {\n#pragma HLS PIPELINE off\n#pragma HLS LOOP_TRIPCOUNT max=3\n    s += x;\n  }\n`;
const TYPES = ['int', 'unsigned char', 'ap_int<40>', 'float', 'double', 'ap_fixed<16, 8>', 'ap_ufixed<12, 4>'];
const FILL = (T) => `${T} a[4], r[4]; for (int i = 0; i < 4; i++) a[i] = i * 1.25 + 1; top(a, r);`;
const CASES = {
  'an array': (T) => [`void g(${T} a[4], ${T} r[4]) {\n${OFF}  for (int i = 0; i < 4; i++) r[i] = a[i];\n}\nvoid top(${T} a[4], ${T} r[4]) { g(a, r); }\n`, FILL(T)],
  'a local array': (T) => [`void g(${T} a[4], ${T} r[4]) {\n${OFF}  for (int i = 0; i < 4; i++) r[i] = a[3 - i];\n}\nvoid top(${T} a[4], ${T} r[4]) {\n  ${T} t[4];\n  g(a, t);\n  g(t, r);\n}\n`, FILL(T)],
  'a value and a pointer': (T) => [`void g(${T} a, int n, ${T} *r) {\n${OFF}  ${T} x = a;\n${TIMES(T)}  *r = s;\n}\nvoid top(${T} a, int n, ${T} *r) { g(a, n, r); }\n`, `${T} r; top(2.75, 3, &r); top(1.5, 2, &r);`],
  'a pointer read and written': (T) => [`void g(${T} *r, int n) {\n${OFF}  ${T} x = *r;\n${TIMES(T)}  *r = s;\n}\nvoid top(${T} *r, int n) { g(r, n); }\n`, `${T} r = 1.25; top(&r, 3); top(&r, 1);`],
  'its result': (T) => [`${T} g(${T} a, int n) {\n${OFF}  ${T} x = a;\n${TIMES(T)}  return s;\n}\n${T} top(${T} a, int n) { return g(a, n); }\n`, 'top(2.75, 3); top(1.5, 2);'],
  'a stream': (T) => [`void g(hls::stream<${T}> &a, hls::stream<${T}> &r) {\n${OFF}  for (int i = 0; i < 4; i++) r.write(a.read());\n}\nvoid top(hls::stream<${T}> &a, hls::stream<${T}> &r) { g(a, r); }\n`,
    `hls::stream<${T}> a, r; for (int i = 0; i < 4; i++) a.write(i * 1.25 + 1); top(a, r); for (int i = 0; i < 4; i++) r.read();`],
};
for (const [what, make] of Object.entries(CASES)) test(`#10202 ${what} of a function not inlined, of every type: its bits as they are`, () => {
  for (const T of TYPES) for (const lang of ['vhdl', 'verilog']) {
    const [src, run] = make(T), c = cosimulate(`${H}${src}int main() { ${run} return 0; }\n`, { file: 'a.cpp', top: 'top', lang, maxCycles: 3000 });
    assert.deepEqual([c.errors, c.mismatches, c.pass, c.gen.diagnostics], [[], [], true, []], `${T} ${lang}`);
    assert.match(c.gen.hdl, lang === 'vhdl' ? /^entity g is/m : /^module g \(/m);
  }
});

test('#10202 a sum of floats in it: the same values as inlined, the special ones too', () => {
  const src = (off) => `void g(float a[8], float r[8]) {\n${off}  for (int i = 0; i < 8; i++) {\n#pragma HLS PIPELINE II=2\n    r[i] = a[i] + a[7 - i];\n  }\n}\nvoid top(float a[8], float r[8]) { g(a, r); }\nint main() { float a[8] = { 0.0f, -0.0f, 1e38f, -1e-38f, 3.14159f, 1e30f, -2.5f, 1.0f / 3 }, r[8]; a[5] = a[2] * 100; top(a, r); return 0; }\n`;
  for (const lang of ['vhdl', 'verilog']) for (const off of [OFF, '']) {
    const c = cosimulate(src(off), { file: 'a.cpp', top: 'top', lang });
    assert.deepEqual([c.errors, c.mismatches, c.pass, c.gen.diagnostics], [[], [], true, []], `${off} ${lang}`);
  }
});
