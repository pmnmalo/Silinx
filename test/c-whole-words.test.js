// A vector of floating point numbers on an AXI master read and written whole where that takes fewer cycles (#2454,
// core/c-whole-words.js): against the hardware by its elements, co-simulated in VHDL and in Verilog, and what stays by elements.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cosimulate } from '../core/c-cosim.js';
import { cToHdl } from '../core/c-hdl.js';
import { wholeWord, withWords } from '../core/c-whole-words.js';

const N = 8;
const SRC = (type, k, body) => `#include "hls_vector.h"
#include "ap_fixed.h"
#include <complex>
typedef hls::vector<${type}, ${k}> V;
void f(V *a, V *c) {
#pragma HLS INTERFACE m_axi port=a depth=${N} bundle=g0
#pragma HLS INTERFACE m_axi port=c depth=${N} bundle=g1
  for (int i = 0; i < ${N}; i++) ${body}
}
int main() {
  static V a[${N}], c[${N}];
  for (int i = 0; i < ${N}; i++) for (int j = 0; j < ${k}; j++) { a[i][j] = ${/complex/.test(type) ? `${type}(i, j)` : 'i * 3 + j'}; c[i][j] = ${/complex/.test(type) ? `${type}(j, i)` : 'i + j * 2'}; }
  f(a, c);
  return 0;
}
`;
const AT = { file: 'a.cpp', top: 'f' };
// (each argument's memory: whole, a word a vector, or by its elements)
const how = (g) => Object.fromEntries(g.axi.buses.flatMap((b) => b.clients.map((c) => [c.name.replace(/_ap_d$/, ''), c.n === N ? 'whole' : 'elements'])));
const portsOf = (g) => g.ports.map((p) => [p.name, p.dir, p.w]);
const text = (g) => g.diagnostics.map((d) => `${d.line} ${d.severity}: ${d.message}`);

// (and the cycles co-simulated, no waits on the bus)
const WHOLE = {
  'copied': [['float', 4], 'c[i] = a[i];', { a: 'whole', c: 'whole' }, 39],
  'copied, 512 bits': [['float', 16], 'c[i] = a[i];', { a: 'whole', c: 'whole' }, 39],
  'of double': [['double', 4], 'c[i] = a[i];', { a: 'whole', c: 'whole' }, 39],
  'backwards': [['float', 4], `c[i] = a[${N - 1} - i];`, { a: 'whole', c: 'whole' }, 76],
  'written element by element, all of them': [['float', 4], 'for (int j = 0; j < 4; j++) c[i][j] = a[i][3 - j];', { a: 'whole', c: 'whole' }, 39],
  'written under a condition': [['float', 4], 'if (a[i][0] > 9.0f) c[i] = a[i];', { a: 'whole', c: 'whole' }, 68],
  'one element written of those read: the one read whole alone': [['float', 4], 'c[i][0] = a[i][0] > a[i][1] ? a[i][2] : a[i][3];', { a: 'whole', c: 'elements' }, 40],
};
for (const [name, [[type, k], body, want, cycles]] of Object.entries(WHOLE)) test(`#2454 a vector on an AXI master whole: ${name}`, () => {
  const src = SRC(type, k, body), was = cToHdl(src, { ...AT, words: new Set() });
  for (const lang of ['vhdl', 'verilog']) for (const busDelays of [false, true]) {
    const c = cosimulate(src, { ...AT, lang, busDelays }), what = `${lang} ${busDelays}`;
    assert.deepEqual([c.errors, c.pass, how(c.gen)], [[], true, want], what);
    assert.deepEqual(portsOf(c.gen), portsOf(was), what);
    assert.ok(c.gen.report.latency.max <= was.report.latency.max * 0.9, `${c.gen.report.latency.max} of ${was.report.latency.max}`);
    if (!busDelays) assert.equal(c.latency.max, cycles, `${what}: the cycles measured`);
  }
});

const SAID = (x, m = [`${x}_ap_d`]) => `5 warning: the struct argument '${x}': its members are memories of their own (${m.join(', ')}); Vitis HLS makes one memory of them (not yet: a member not an integer)`;
const ELEMENTS = {
  'one element of each read and written': [['float', 4], 'c[i][i & 3] = a[i][i & 3];'],
  'one element written: the word would be read first': [['float', 4], 'c[i][2] = a[i][1];'],
  '3 float, 12 bytes: a word would take 16': [['float', 3], 'c[i] = a[i];'],
  'summed: the loop over a word\'s elements would add in one cycle, a path of 119 ns': [['float', 4], '{ float s = 0; for (int j = 0; j < 4; j++) s += a[i][j]; c[i][0] = s; }'],
  'over 1024 bits': [['float', 64], 'c[i] = a[i];'],
};
for (const [name, [[type, k], body]] of Object.entries(ELEMENTS)) test(`#2454 a vector on an AXI master by its elements: ${name}`, () => {
  const src = SRC(type, k, body);
  for (const lang of ['vhdl', 'verilog']) {
    const g = cToHdl(src, { ...AT, lang }), was = cToHdl(src, { ...AT, lang, words: new Set() });
    assert.deepEqual(how(g), { a: 'elements', c: 'elements' }, lang);
    assert.equal(g.hdl, was.hdl, lang);
    assert.deepEqual([text(g), text(g).filter((m) => m.startsWith('5 '))], [text(was), [SAID('a'), SAID('c')]], lang);
  }
});

test('#2454 vectors of integers and those of a memory port: as they were', () => {
  const ints = SRC('int', 4, 'c[i] = a[i];'), mem = SRC('float', 4, 'c[i] = a[i];').replaceAll('m_axi', 'ap_memory').replace(/ bundle=g\d/g, '');
  for (const src of [ints, mem]) assert.equal(cToHdl(src, AT).hdl, cToHdl(src, { ...AT, words: new Set() }).hdl);
  assert.deepEqual(cToHdl(mem, AT).ports.filter((p) => /_ap_d_(q|d)0$/.test(p.name)).map((p) => p.w), [32, 32]);
});

test('#2454 with a device chosen: whole too, its warnings said', () => {
  const g = cToHdl(SRC('float', 16, 'c[i] = a[i];'), { ...AT, family: 'artix7', luts: 20800, mults: 90 });
  assert.deepEqual([how(g), g.diagnostics.filter((d) => /members are memories/.test(d.message))], [{ a: 'whole', c: 'whole' }, []]);
});

test('#2454 which vectors may be one word: a power of 2 bytes, 1024 bits at most', () => {
  assert.deepEqual([8, 32, 64, 128, 512, 1024].map(wholeWord), [true, true, true, true, true, true]);
  assert.deepEqual([0, 1, 4, 96, 160, 192, 2048].map(wholeWord), [false, false, false, false, false, false, false]);
});

test('#2454 the choice: a tenth fewer cycles, the same ports, no error, the latency known', () => {
  const gen = (max, more = {}) => ({ ok: true, ports: [{ name: 'p', dir: 'in', w: 1 }], diagnostics: [], report: { latency: { min: max, max } }, memories: [{ name: 'a', read: true }], ...more });
  const plain = gen(100, { wholes: [{ name: 'a', param: 'a_ap_d' }], memories: [{ name: 'a_ap_d', read: true }] });
  const kept = (now, was = plain) => withWords(was, () => now, 10).words !== null;
  assert.deepEqual([90, 91, 100, 110].map((n) => kept(gen(n))), [true, false, false, false]);
  // (no longer path: a loop's over the clock and its own by elements, a module's of it too)
  const path = (ns) => ({ latency: { min: 50, max: 50 }, slowLoops: [{ line: 1, ns }] });
  assert.deepEqual([9, 10, 11].map((ns) => kept(gen(50, { report: path(ns) }))), [true, true, false]);
  assert.equal(kept(gen(50, { report: path(11) }), { ...plain, report: { latency: { min: 100, max: 100 }, slowLoops: [{ line: 1, ns: 12 }] } }), true);
  assert.equal(kept(gen(50, { modules: [{ report: path(11) }] })), false);
  assert.equal(kept(gen(50, { ports: [] })), false);
  assert.equal(kept(gen(50, { ok: false })), false);
  assert.equal(kept(gen(50, { diagnostics: [{ severity: 'error' }] })), false);
  assert.equal(kept(gen(50, { report: { latency: { min: 101, max: 50 } } })), false);
  assert.equal(kept(gen(50, { report: { latency: { min: 1, max: null } } })), false);
  // (nothing to make whole, or an unknown latency: not made at all)
  const never = () => { throw new Error('made'); };
  for (const was of [gen(100), { ...plain, report: { latency: { min: 1, max: null } } }, { ...plain, ok: false }]) assert.equal(withWords(was, never).gen, was);
  // (read only to be written back: left by its elements, and no other: the design as it was)
  const written = { ...plain, memories: [{ name: 'a_ap_d', read: false, written: true }] };
  assert.deepEqual(withWords(written, () => gen(10)), { gen: written, words: null });
});
