// Silinx HLS: the address of an AXI master's array, whole on the bus whatever its depth= (#10149), as Vitis HLS's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cToHdl } from '../core/c-hdl.js';
import { cosimulate } from '../core/c-cosim.js';

const axi = (da, db, gb = 'gb') => `#pragma HLS INTERFACE m_axi port=a depth=${da} bundle=ga\n#pragma HLS INTERFACE m_axi port=b depth=${db} bundle=${gb}\n`;
const main = (n = 40) => `int main() { static T a[${n}], b[${n}]; for (int i = 0; i < ${n}; i++) a[i] = i * 3; f(a, b); return 0; }\n`;
const run = (src) => ['vhdl', 'verilog'].map((lang) => {
  const r = cosimulate(src, { file: 'a.cpp', top: 'f', lang });
  assert.deepEqual(r.errors, [], lang);
  return { r, said: r.gen.diagnostics.map((d) => d.message) };
});
const right = (src, warnings = [], name = '') => { for (const { r, said } of run(src)) { assert.deepEqual(r.mismatches.slice(0, 3), [], name); assert.equal(r.pass, true, name); assert.deepEqual(said, warnings, name); } };

test('#10149 the C goes past depth=: the elements it names, over a bus each, one bus, a depth of 1, a 64-bit index', () => {
  const loop = (p, i = 'int') => `typedef int T;\nvoid f(T *a, T *b) {\n${p}  for (${i} i = 0; i < 32; i++) b[i] = a[i] + 1;\n}\n${main()}`;
  for (const [name, src] of [['4 of 32', loop(axi(4, 4))], ['one bus', loop(axi(4, 40, 'ga'))], ['depth 1', loop(axi(1, 1))], ['long long', loop(axi(4, 4), 'long long')]]) right(src, [], name);
});

test('#10149 the same of an array of structs, and of one a DATAFLOW process reads or writes', () => {
  right(`struct S { int x; short y; };\nvoid f(S *a, S *b) {\n${axi(4, 4)}  for (int i = 0; i < 20; i++) { b[i].x = a[i].y; b[i].y = a[i].x; }\n}\nint main() { static S a[20], b[20]; for (int i = 0; i < 20; i++) { a[i].x = i; a[i].y = 100 - i; } f(a, b); return 0; }\n`);
  right(`#include "hls_stream.h"\ntypedef int T;\nvoid get(int *a, hls::stream<int> &s) { for (int i = 0; i < 32; i++) s.write(a[i]); }\nvoid put(int *b, hls::stream<int> &s) { for (int i = 0; i < 32; i++) b[i] = s.read() + 1; }\nvoid f(int *a, int *b) {\n${axi(4, 4)}#pragma HLS DATAFLOW\n  hls::stream<int> s;\n  get(a, s); put(b, s);\n}\n${main(32)}`);
});

test('#10149 only the masters\' arrays: an ap_memory of the same function keeps the address of its depth, and an element past it is still said', () => {
  const src = (n) => `typedef int T;\nvoid f(T *a, T *b) {\n#pragma HLS INTERFACE m_axi port=a depth=4 bundle=ga\n#pragma HLS INTERFACE ap_memory port=b depth=${n}\n  for (int i = 0; i < 6; i++) b[i] = a[i] + 1;\n}\n${main(6)}`;
  for (const lang of ['vhdl', 'verilog']) {
    const g = cToHdl(src(6), { file: 'a.cpp', top: 'f', lang });
    assert.deepEqual(g.diagnostics, []);
    assert.equal(g.ports.find((p) => p.name === 'b_address0').w, 3);
  }
  right(src(6));
  for (const { r } of run(src(4))) assert.deepEqual([r.pass, r.mismatches.at(-1).port], [false, "b[4] (past the memory's 4 words)"]);
});

test('#10149 the co-simulation still finds an HDL that writes another element, past depth= too', () => {
  const src = `typedef int T;\nvoid f(T *a, T *b) {\n${axi(4, 4)}  b[20] = a[21];\n}\n${main()}`;
  right(src);
  const g = cToHdl(src, { file: 'a.cpp', top: 'f', lang: 'verilog' }).hdl;
  assert.match(g, /64'b0{59}10100;/);   // (20)
  const r = cosimulate(src, { file: 'a.cpp', top: 'f', lang: 'verilog', alter: (h) => h.replace(/64'b0{59}10100;/g, `64'b${'0'.repeat(59)}10011;`) });
  assert.deepEqual([r.pass, r.mismatches.map((m) => m.port)], [false, ['b[19]', 'b[20]']]);
});
