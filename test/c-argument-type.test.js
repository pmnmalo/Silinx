// Silinx HLS (#10205, core/c-pointer-args.js): an array, a pointer, a reference or a stream given to a parameter whose
// elements are of another type, refused in the C simulation and in the HLS with both types named, as a C++ compiler does;
// in C, integers that differ in their sign alone, a warning. What a compiler takes is taken, with nothing said.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { argumentType } from '../core/c-pointer-args.js';
import { cosimulate } from '../core/c-cosim.js';
import { cToHdl } from '../core/c-hdl.js';
import { simulateC } from '../core/c-interp.js';

const AP = '#include <ap_int.h>\n#include <ap_fixed.h>\n';
/** `top` gives arrays of A to g, whose parameters are of B: the call is on the line returned. */
const copy = (A, B, off) => { const s = `${/ap_/.test(A + B) ? AP : ''}void g(${B} a[2], ${B} r[2]) {\n${off ? '#pragma HLS INLINE off\n' : ''}  for (int i = 0; i < 2; i++) r[i] = a[i];\n}\nvoid top(${A} a[2], ${A} r[2]) { g(a, r); }\nint main() { ${A} a[2], r[2]; a[0] = 3; a[1] = 5; top(a, r); return 0; }\n`; return { s, line: s.split('\n').findIndex((x) => x.startsWith('void top')) + 1 }; };
const said = (r) => r.diagnostics.filter((d) => / takes /.test(d.message)).map((d) => `${d.line} ${d.severity} ${d.message}`);
const both = (s, file, lang = 'vhdl') => [simulateC(s, { file, top: 'top' }), cToHdl(s, { file, top: 'top', lang })];

test('#10205 an array of another element type: an error naming both types, in the C simulation and the HLS, inlined or not, in C and C++', () => {
  const PAIRS = [['int', 'float'], ['float', 'int'], ['float', 'double'], ['int', 'short'], ['int', 'long']];
  const AP_PAIRS = [['ap_fixed<16, 6>', 'ap_fixed<16, 8>'], ['ap_int<8>', 'ap_uint<8>'], ['ap_int<8>', 'char'], ['ap_int<8>', 'ap_int<9>']];
  for (const [A, B, files] of [...PAIRS.map((p) => [...p, ['a.c', 'a.cpp']]), ...AP_PAIRS.map((p) => [...p, ['a.cpp']])]) for (const file of files) for (const off of [true, false]) {
    const { s, line } = copy(A, B, off), what = `${A} to ${B}, ${file}, INLINE ${off ? 'off' : 'on'}`;
    for (const r of both(s, file)) assert.deepEqual([r.ok, said(r)], [false, ['a', 'r'].map((p) => `${line} error 'g': '${p}' takes elements of type ${B}, not ${A}`)], what);
  }
});

test('#10205 integers of the same width and another sign: an error in C++, a warning in C, the hardware then the C\'s', () => {
  for (const [A, B] of [['int', 'unsigned'], ['char', 'unsigned char']]) {
    const { s, line } = copy(A, B, true), text = (sev) => ['a', 'r'].map((p) => `${line} ${sev} 'g': '${p}' takes elements of type ${B}, not ${A}`);
    for (const r of both(s, 'a.cpp')) assert.deepEqual([r.ok, said(r)], [false, text('error')]);
    for (const lang of ['vhdl', 'verilog']) {
      for (const r of both(s, 'a.c', lang)) assert.deepEqual([r.ok, said(r)], [true, text('warning')]);
      const c = cosimulate(s, { file: 'a.c', top: 'top', lang });
      assert.deepEqual([c.errors, c.mismatches, c.pass], [[], [], true], `${A} ${lang}`);
    }
  }
});

test('#10205 a pointer to a variable, a reference and a stream of another type: refused too', () => {
  const T = [
    ['void g(float *p) { *p = 1.5f; }\nvoid top(int a, int *r) { int x = a; g(&x); *r = x; }\n', "2 error 'g': 'p' takes elements of type float, not int"],
    ['void g(int &p) { p = p + 1; }\nvoid top(char a, char *r) { char x = a; g(x); *r = x; }\n', "2 error 'g': 'p' takes a reference to int, not char"],
    ['#include <hls_stream.h>\nvoid g(hls::stream<float> &s, float *r) { *r = s.read(); }\nvoid top(hls::stream<int> &s, float *r) { g(s, r); }\n', "3 error 'g': 's' takes elements of type float, not int"],
  ];
  T.push(['typedef float r32;\nvoid g(r32 a[2], r32 *r) { *r = a[0]; }\nvoid top(double a[2], float *r) { g(a, r); }\n', "3 error 'g': 'a' takes elements of type r32 (float), not double"]);   // (a typedef's, its type said)
  for (const [s, m] of T) for (const r of both(`${s}int main() { return 0; }\n`, 'a.cpp')) assert.deepEqual([r.ok, said(r)], [false, [m]]);
});

test('#10205 what a compiler takes: the same type, a typedef of it, a constant reference of another; right in VHDL and Verilog, nothing said', () => {
  const T = {
    same: copy('float', 'float', true).s,
    fixed: copy('ap_fixed<16, 6>', 'ap_fixed<16, 6>', true).s,
    typedef: 'typedef unsigned int u32;\nunsigned g(const u32 p[2]) { return p[0] + p[1]; }\nvoid top(unsigned a[2], unsigned *r) { *r = g(a); }\nint main() { unsigned a[2] = {1, 2}, r; top(a, &r); return 0; }\n',
    floats: 'typedef float r32;\nusing r64 = double;\nr64 g(r32 p[2], double q[2]) { return p[0] + q[1]; }\nvoid top(float a[2], r64 b[2], double *r) { *r = g(a, b); }\nint main() { float a[2] = {1, 2}; double b[2] = {3, 4}, r; top(a, b, &r); return 0; }\n',
    constant: 'int g(const int &p) { return p + 1; }\nvoid top(char a, int *r) { *r = g(a); }\nint main() { int r; top(1, &r); return 0; }\n',
    vector: '#include <hls_vector.h>\ntypedef hls::vector<float, 4> V;\nvoid g(V a[2], V r[2]) { for (int i = 0; i < 2; i++) r[i] = a[i]; }\nvoid top(V a[2], V r[2]) { g(a, r); }\nint main() { V a[2], r[2]; for (int i = 0; i < 2; i++) for (int k = 0; k < 4; k++) a[i][k] = i + k; top(a, r); return 0; }\n',
  };
  for (const [k, s] of Object.entries(T)) for (const lang of ['vhdl', 'verilog']) {
    const c = cosimulate(s, { file: 'a.cpp', top: 'top', lang });
    assert.deepEqual([c.errors, c.mismatches, c.pass, said(c.gen)], [[], [], true, []], `${k} ${lang}`);
  }
});

test('#10205 argumentType on its own: an argument that names no object, an unknown name and a void pointer say nothing', () => {
  const int = { kind: 'int', name: 'int', bits: 32, signed: true }, float = { kind: 'float', name: 'float' }, param = { name: 'p', type: { kind: 'ptr', to: float } };
  const lookup = (n) => ({ a: { type: { kind: 'array', of: { kind: 'array', of: int } } }, v: { type: { kind: 'ptr', to: { kind: 'void', name: 'void' } } } })[n] ?? null, id = (name) => ({ kind: 'id', name });
  const wrong = { message: "'p' takes elements of type float, not int", severity: 'error' };
  for (const arg of [id('a'), { kind: 'index', e: id('a'), i: null }, { kind: 'binary', op: '+', l: id('a'), r: { kind: 'num' } }, { kind: 'unary', op: '&', e: { kind: 'index', e: id('a') } }]) assert.deepEqual(argumentType(arg, param, lookup, true), wrong, arg.kind);
  for (const arg of [id('v'), id('none'), { kind: 'num' }, { kind: 'call' }]) assert.equal(argumentType(arg, param, lookup, true), null, arg.kind);
  assert.equal(argumentType(id('a'), { name: 'n', type: float }, lookup, true), null);
  assert.equal(argumentType(id('a'), undefined, lookup, true), null);
});
