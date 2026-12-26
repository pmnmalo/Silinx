// Whether a design of whole vectors fits half the device it is made for, by an estimate (#2454, core/c-room.js): the block RAMs
// as the open flow's synthesis makes them, the limit of each resource, the report's line, and no device: no limit, nothing said.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cosimulate } from '../core/c-cosim.js';
import { cToHdl } from '../core/c-hdl.js';
import { cReportLines, hlsLutsOf, hlsMultsOf, hlsRoomOf } from '../core/c-report.js';
import { blockRams, overRoom } from '../core/c-room.js';
import { findPart } from '../server/devices.js';

const SRC = (type, n, k, axi) => `#include "hls_vector.h"
typedef hls::vector<${type}, ${k}> V;
void f(V a[${n}], V b[${n}]) {
${axi ? `#pragma HLS INTERFACE m_axi port=a bundle=g0 depth=${n}\n#pragma HLS INTERFACE m_axi port=b bundle=g1 depth=${n}` : ''}
  V t[${n}];
  for (int i = 0; i < ${n}; i++) t[i] = a[i];
  for (int i = 0; i < ${n}; i++) b[i] = t[i];
}
int main() {
  static V a[${n}], b[${n}];
  for (int i = 0; i < ${n}; i++) for (int j = 0; j < ${k}; j++) a[i][j] = i * 3 + j;
  f(a, b);
  return 0;
}
`;
const AT = { file: 'a.cpp', top: 'f' };
const on = (part, family) => { const d = { part }, p = findPart(part); return { ...AT, family, luts: hlsLutsOf(d, p), room: hlsRoomOf(d, p) }; };
const S3E = (part) => on(part, 'spartan3e');
const whole = (g) => /ap_w_t_ap_d/.test(g.hdl);
const line = (g) => cReportLines(g, { path: 'a.cpp', lang: 'vhdl', clock: 10 }).lines.filter((l) => /^Local arrays/.test(l));
const SAYS = (why) => [`Local arrays of vectors: read and written an element an access; whole vectors would take fewer cycles, but ${why}`];

test('#2454 the block RAMs of a memory, as synthesized on the Spartan-3E and the Artix-7', () => {
  // (words, bits: the blocks of 18 Kbits, and of 36, Yosys gave each)
  for (const [words, bits, s3e, a7] of [[16, 256, 0, 0], [32, 8, 0, 0], [32, 32, 1, 0], [32, 128, 4, 0], [32, 512, 15, 0], [64, 8, 0, 0], [128, 8, 1, 0], [128, 256, 8, 0],
    [256, 8, 1, 0], [256, 32, 1, 0.5], [256, 64, 2, 1], [256, 128, 4, 2], [512, 256, 8, 4], [1024, 32, 2, 1], [1024, 128, 8, 4], [4096, 32, 8, 4]]) {
    assert.deepEqual([blockRams([{ words, bits }], 'spartan3e'), blockRams([{ words, bits }], 'artix7', 36)], [s3e, a7], `${words} x ${bits}`);
  }
  // (an AXI master's read buffer; memories together; a smaller block, wider for its size)
  assert.deepEqual([512, 128, 32].map((bits) => blockRams([{ words: 16, bits, buffer: true }], 'spartan3e')), [15, 4, 1]);
  assert.equal(blockRams([{ words: 16, bits: 512, buffer: true }], 'artix7', 36), 0);
  assert.equal(blockRams([{ words: 32, bits: 128 }, { words: 1024, bits: 32 }], 'spartan3e'), 6);
  assert.deepEqual([blockRams([{ words: 256, bits: 32 }], 'lut4', 4), blockRams([{ words: 512, bits: 32 }], 'lut4', 4)], [2, 4]);
});

test('#2454 over half the device, and more than by the elements: which resource, and none', () => {
  const g = (luts, regs, words) => ({ logic: { luts, regs }, report: { memories: [{ words, bits: 32, kind: 'RAM' }, { words: 99999, bits: 64, kind: 'ap_memory' }] } });
  const limits = { family: 'spartan3e', luts: 1000, room: { ffs: 1000, brams: 4, bramSize: 18 } }, small = g(10, 10, 32);
  assert.equal(overRoom(g(500, 500, 1024), small, limits), null);
  assert.equal(overRoom(g(500, 500, 2048), small, limits), "about 4 block RAMs, over half the device's 4");
  assert.equal(overRoom(g(501, 500, 1024), small, limits), "about 501 LUTs, over half the device's 1000");
  assert.equal(overRoom(g(500, 501, 1024), small, limits), "about 501 registers, over half the device's 1000");
  // (no more than by the elements: made, however large)
  assert.equal(overRoom(g(900, 900, 2048), g(900, 900, 2048), limits), null);
  // (no device; one of no block RAM; a module's and the bus's counted)
  for (const none of [{ family: 'spartan3e' }, { family: 'spartan3e', luts: null, room: null }]) assert.equal(overRoom(g(9e6, 9e6, 1 << 20), small, none), null);
  assert.equal(overRoom(g(1, 1, 64), g(1, 1, 2), { family: 'lut4', room: { ffs: null, brams: 0, bramSize: 18 } }), "about 1 block RAM, over half the device's 0");
  assert.equal(overRoom({ ...g(100, 1, 2), bus: { luts: 401, regs: 1, memories: [] } }, small, limits), "about 501 LUTs, over half the device's 1000");
  assert.equal(overRoom({ ...g(1, 1, 2), modules: [g(1, 1, 2048)] }, small, limits), "about 4 block RAMs, over half the device's 4");
});

test('#2454 hlsRoomOf: the device\'s registers and block RAMs, from its part record; no device or no record, no limit', () => {
  for (const [part, ffs, brams, bramSize] of [['xc3s100e', 1920, 4, 18], ['xc3s250e', 4896, 12, 18], ['xc7a35t', 41600, 50, 36]]) assert.deepEqual(hlsRoomOf({ part }, findPart(part)), { ffs, brams, bramSize }, part);
  assert.deepEqual([hlsRoomOf(null, findPart('xc3s100e')), hlsRoomOf({ part: 'xc3s100e' }), hlsRoomOf({}, findPart('xc3s100e'))], [null, null, null]);
});

test('#2454 a local array of vectors on a device it would half fill: by its elements, the report says why; PASS in VHDL and in Verilog', () => {
  const src = SRC('int', 32, 4);
  for (const lang of ['vhdl', 'verilog']) {
    const small = cosimulate(src, { ...S3E('xc3s100e'), lang }), large = cosimulate(src, { ...S3E('xc3s250e'), lang });
    assert.deepEqual([small.errors, small.pass, whole(small.gen), large.errors, large.pass, whole(large.gen)], [[], true, false, [], true, true], lang);
    assert.deepEqual([line(small.gen), line(large.gen)], [SAYS("about 4 block RAMs, over half the device's 4"), []], lang);
    assert.equal(small.gen.hdl, cToHdl(src, { ...S3E('xc3s100e'), lang, words: new Set() }).hdl, lang);
    assert.deepEqual(small.gen.diagnostics.map((d) => [d.line, d.message]), [6, 7].map((n) => [n, 'this loop is pipelined automatically, as Vitis HLS does (II=1): II=4 made (it accesses a memory, an access a state); #pragma HLS PIPELINE off in it turns that off']), lang);
    assert.deepEqual([large.gen.diagnostics, large.latency.max < small.latency.max / 3], [[], true], lang);
  }
});

test('#2454 just under the limit whole, just over it by the elements: the Spartan-3E and the Artix-7; the same design with no device whole', () => {
  // (XC3S250E: 12 blocks, 6 and 7 taken; XC7A15T: 25, 12 and 13 taken, 72 bits each)
  for (const [part, family, n, under, over, why] of [['xc3s250e', 'spartan3e', 32, 6, 7, "about 7 block RAMs, over half the device's 12"], ['xc7a15t', 'artix7', 256, 28, 29, "about 13 block RAMs, over half the device's 25"]]) {
    const at = on(part, family), a = cToHdl(SRC('int', n, under), at), b = cToHdl(SRC('int', n, over), at), c = cToHdl(SRC('int', n, over), { ...AT, family });
    assert.deepEqual([whole(a), line(a), a.diagnostics], [true, [], []], part);
    assert.deepEqual([whole(b), line(b)], [false, SAYS(why)], part);
    assert.deepEqual([whole(c), line(c), c.diagnostics], [true, [], []], part);
  }
});

test('#2454 the limits of LUTs and of registers, just under and just over, on both families', () => {
  const g = (luts, regs) => ({ logic: { luts, regs }, report: { memories: [] } });
  for (const [part, family] of [['xc3s500e', 'spartan3e'], ['xc7a35t', 'artix7']]) {
    const { luts, room } = on(part, family), limits = { family, luts, room }, L = luts / 2, F = room.ffs / 2;
    assert.equal(overRoom(g(L, F), g(1, 1), limits), null, part);
    assert.equal(overRoom(g(L + 1, F), g(1, 1), limits), `about ${L + 1} LUTs, over half the device's ${luts}`, part);
    assert.equal(overRoom(g(L, F + 1), g(1, 1), limits), `about ${F + 1} registers, over half the device's ${room.ffs}`, part);
  }
});

test('#2454 with no device: whole, nothing said', () => {
  for (const family of ['spartan3e', 'artix7']) for (const src of [SRC('int', 32, 4), SRC('int', 32, 16, true)]) {
    const g = cToHdl(src, { ...AT, family });
    assert.deepEqual([whole(g), line(g), g.diagnostics], [true, [], []], family);
  }
});

test('#2454 the same blocks as by the elements, over half the device: whole', () => {
  const g = cToHdl(SRC('int', 1024, 4), S3E('xc3s100e'));
  assert.deepEqual([whole(g), line(g)], [true, []]);
});

test('#2454 on an AXI master its buffers count: a vector of 16 int on the XC3S500E by its elements, on the Artix-7 whole', () => {
  const src = SRC('int', 32, 16, true), part = findPart('xc7a35t'), d = { part: 'xc7a35t', family: 'artix7' };
  const s = cToHdl(src, S3E('xc3s500e')), a = cToHdl(src, { ...on('xc7a35t', 'artix7'), mults: hlsMultsOf(d, part) });
  assert.deepEqual([whole(s), line(s)], [false, SAYS("about 30 block RAMs, over half the device's 20")]);
  assert.deepEqual([whole(a), line(a)], [true, []]);
});

test('#2454 loops whose operations unrolled are over half the device\'s LUTs: whole where they take no more than by the elements, else the report says why', () => {
  const src = `#include "hls_vector.h"
typedef hls::vector<float, 4> V;
void f(V a[32], V b[32], V c[32]) {
  V t[32];
  V u[32];
  V w[32];
  for (int i = 0; i < 32; i++) {
#pragma HLS PIPELINE II=1
    t[i] = a[i];
  }
  for (int i = 0; i < 32; i++) {
#pragma HLS PIPELINE II=1
    u[i] = b[i];
  }
  for (int i = 0; i < 32; i++) {
#pragma HLS PIPELINE II=1
    w[i] = t[i] + u[i];
  }
  for (int i = 0; i < 32; i++) {
#pragma HLS PIPELINE II=1
    c[i] = w[i];
  }
}
int main() {
  static V a[32], b[32], c[32];
  for (int i = 0; i < 32; i++) for (int j = 0; j < 4; j++) { a[i][j] = i * 1.5f + j; b[i][j] = j - i * 0.25f; }
  f(a, b, c);
  return 0;
}
`;
  const made = (part, words) => { const p = findPart(part); return { ...on(part, 'artix7'), mults: p.multipliers, ...(words ? { words } : {}) }; };
  // (about 17731 LUTs of the XC7A35T's 20800, by the elements 19032)
  for (const lang of ['vhdl', 'verilog']) {
    const r = cosimulate(src, { ...made('xc7a35t'), lang });
    assert.deepEqual([r.errors, r.pass, whole(r.gen), line(r.gen)], [[], true, true, []], lang);
    assert.ok(r.gen.logic.luts > findPart('xc7a35t').luts / 2 && r.gen.logic.luts <= cToHdl(src, { ...made('xc7a35t', new Set()), lang }).logic.luts, lang);
  }
  const small = cToHdl(src, made('xc7a15t'));
  assert.deepEqual([whole(small), line(small)], [false, SAYS("about 15082 registers, over half the device's 20800")]);
});
