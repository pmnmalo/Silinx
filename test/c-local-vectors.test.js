// A local array of hls::vector as a memory of whole vectors where that takes fewer cycles (#2454, core/c-whole-words.js,
// core/c-reshape.js): against the design by its elements, co-simulated in VHDL and in Verilog, and what stays by its elements.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cosimulate } from '../core/c-cosim.js';
import { cToHdl } from '../core/c-hdl.js';
import { withWords } from '../core/c-whole-words.js';

const AT = { file: 'a.cpp', top: 'f' };
const PIPE = '#pragma HLS PIPELINE II=1';
/** f(a, b): its body, on an AXI master (axi) or on memory ports, n vectors of k elements. */
const SRC = (type, k, body, { n = 32, axi = false, count = false } = {}) => `#include "hls_vector.h"
#include "ap_int.h"
typedef hls::vector<${type}, ${k}> V;
void f(V a[${n}], V b[${n}]${count ? ', int m' : ''}) {
${axi ? `#pragma HLS INTERFACE m_axi port=a bundle=g0 depth=${n}\n#pragma HLS INTERFACE m_axi port=b bundle=g1 depth=${n}` : ''}
${body}
}
int main() {
  static V a[${n}], b[${n}];
  for (int i = 0; i < ${n}; i++) for (int j = 0; j < ${k}; j++) { a[i][j] = i * 3 + j; b[i][j] = 0; }
  for (int t = 0; t < 2; t++) f(a, b${count ? `, t ? ${n} : 5` : ''});
  return 0;
}
`;
const loop = (body, n = 32) => `  for (int i = 0; i < ${n}; i++) {\n${PIPE}\n    ${body}\n  }`;
const COPY = `  V t[32];\n${loop('t[i] = a[i];')}\n${loop('b[i] = t[i];')}`;
const text = (g) => g.diagnostics.map((d) => `${d.line} ${d.severity}: ${d.message}`);
const byElements = (src, o = {}) => cToHdl(src, { ...AT, ...o, words: new Set() });
const words = (g, name = 't') => new RegExp(`ap_w_${name}_ap_d`).test(g.hdl);

// (what it is, its source)
const WHOLE = {
  'int copied': SRC('int', 4, COPY),
  'int, 512 bits, on an AXI master': SRC('int', 16, COPY, { axi: true }),
  'float, on an AXI master': SRC('float', 16, COPY, { axi: true }),
  'double, on an AXI master': SRC('double', 4, COPY, { axi: true }),
  '3 int: a word of no power of 2': SRC('int', 3, COPY),
  'ap_int<12>': SRC('ap_int<12>', 8, COPY),
  'worked on element by element': SRC('int', 4, `  V t[32];\n${loop('for (int j = 0; j < 4; j++) t[i][j] = a[i][3 - j] + j;')}\n${loop('b[31 - i] = t[i];')}`),
  'two arrays': SRC('int', 4, `  V t[32];\n  V u[32];\n${loop('t[i] = a[i];')}\n${loop('u[i] = a[31 - i];')}\n${loop('b[i] = t[i] + u[i];')}`),
  'a static one, written under a condition': SRC('int', 4, `  static V t[32];\n${loop('if (a[i][0] > 9) t[i] = a[i];')}\n${loop('b[i] = t[i];')}`),
  'a count not known': SRC('int', 4, COPY.replace(/i < 32/g, 'i < m'), { count: true }),
};
const BRANCH = '7 warning: #pragma HLS PIPELINE II=1: II=6 made (it accesses a memory in a branch, an access a state)';
const UNKNOWN = (l) => `${l} warning: the number of iterations of this loop is not known: its latency is unknown (#pragma HLS LOOP_TRIPCOUNT max=N in it gives the report a bound)`;
const SAYS = { 'a static one, written under a condition': [BRANCH], 'a count not known': [UNKNOWN(7), UNKNOWN(11)] };
for (const [name, src] of Object.entries(WHOLE)) test(`#2454 a local array of vectors whole: ${name}`, () => {
  const was = byElements(src);
  assert.equal(words(was), false);
  for (const lang of ['vhdl', 'verilog']) {
    const c = cosimulate(src, { ...AT, lang }), what = `${lang}: ${name}`;
    assert.deepEqual([c.errors, c.pass, words(c.gen)], [[], true, true], what);
    assert.deepEqual(c.gen.ports.map((p) => [p.name, p.dir, p.w]), was.ports.map((p) => [p.name, p.dir, p.w]), what);
    assert.deepEqual(text(c.gen), SAYS[name] || [], what);
    assert.ok(c.gen.logic.luts <= was.logic.luts * 1.5, `${what}: ${c.gen.logic.luts} LUTs of ${was.logic.luts}`);
  }
});

// (the cycles co-simulated, by the elements and whole)
const CYCLES = { 'int copied': [261, 69], 'float, on an AXI master': [1059, 98] };
for (const [name, [was, now]] of Object.entries(CYCLES)) test(`#2454 a local array of vectors whole: the cycles of ${name}`, () => {
  const src = WHOLE[name], c = cosimulate(src, { ...AT, lang: 'verilog' });
  assert.equal(c.latency.max, now);
  assert.ok(byElements(src).report.latency.max > was * 0.9);
});

const ELEMENTS = {
  'one element written of each: the word would be read first': SRC('int', 4, `  V t[32];\n${loop('t[i][0] = a[i][0];')}\n${loop('b[i][0] = t[i][0];')}`),
  'one an ARRAY_PARTITION names': SRC('int', 4, `  V t[32];\n#pragma HLS ARRAY_PARTITION variable=t type=cyclic factor=2 dim=1\n${loop('t[i] = a[i];')}\n${loop('b[i] = t[i];')}`),
  'over 1024 bits': SRC('int', 64, COPY),
  'of 64 elements in all, registers': SRC('int', 4, COPY.replace(/32/g, '16'), { n: 16 }),
  'an array of the elements, not of vectors': SRC('int', 4, `  int t[128];\n${loop('for (int j = 0; j < 4; j++) t[i * 4 + j] = a[i][j];')}\n${loop('for (int j = 0; j < 4; j++) b[i][j] = t[i * 4 + j];')}`),
};
for (const [name, src] of Object.entries(ELEMENTS)) test(`#2454 a local array as it was: ${name}`, () => {
  for (const lang of ['vhdl', 'verilog']) {
    const g = cToHdl(src, { ...AT, lang }), was = byElements(src, { lang });
    assert.deepEqual([g.ok, words(g), text(g)], [true, false, text(was)], lang);
    assert.equal(g.hdl, was.hdl, lang);
  }
});

test('#2454 which design is kept, of local arrays: by the loops when the latency is not known, and the LUTs', () => {
  const at = (cycles, ii, luts, o = {}) => ({ ok: true, ports: [], diagnostics: [], memories: [], logic: { luts }, report: { latency: { min: 3, max: null }, loops: [{ line: 1, trip: null, ii, cycles: null }, { line: 2, trip: 8, ii: 1, cycles }] }, ...o });
  const plain = at(100, 10, 1000, { vectorLocals: true });
  const kept = (now) => withWords(plain, (words, most) => { assert.deepEqual([[...words], most], [['(locals)'], 1000]); return now; }).gen !== plain;
  assert.deepEqual([kept(at(50, 10, 1000)), kept(at(99, 10, 1000)), kept(at(50, 11, 1000))], [true, false, false]);
  assert.deepEqual([kept(at(50, 10, 1500)), kept(at(50, 10, 1501))], [true, false]);
  assert.equal(kept(at(50, 10, 900, { ports: [{ name: 'x', dir: 'in', w: 1 }] })), false);
  assert.equal(kept({ ...at(50, 10, 900), report: { latency: { min: 3, max: 50 }, loops: [] } }), false);
});

test('the shortest run of a loop of a memory accessed a state at a time counts its iterations', () => {
  const g = byElements(WHOLE['int copied']);
  assert.deepEqual(g.report.latency, { min: 261, max: 261 });
});
