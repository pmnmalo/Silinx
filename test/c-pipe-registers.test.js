// Silinx HLS, the registers a pipeline keeps between its stages (#10107, core/c-pipe-sched.js's pipeMachine): a value read
// some stages after it is made is held in one register for each II stages it crosses, not copied at every stage; a value
// widened is kept narrow. The register bits asserted, the cycles as before, the results the C's, in VHDL and in Verilog.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cosimulate } from '../core/c-cosim.js';

/** The source co-simulated in both languages: its loop's II and depth, its cycles, its register bits and its messages;
 *  held: the registers of the values that cross a stage, [bits, how many], from the module's text. */
function run(src, opts) {
  const [a, b] = ['vhdl', 'verilog'].map((lang) => {
    const r = cosimulate(src, { file: 't.cpp', top: 'f', lang, ...opts });
    assert.deepEqual([r.pass, r.errors], [true, []], lang);
    return r;
  });
  assert.deepEqual([a.latency, a.gen.report.registerBits], [b.latency, b.gen.report.registerBits]);
  const l = b.gen.report.loops[0], crossing = new Map();
  for (const m of b.gen.hdl.matchAll(/^\s*reg\s*(?:signed\s*)?(?:\[(\d+):0\])?\s*\w*ap_pipe\d+_\d+_s\d+\b/gm)) { const w = m[1] ? +m[1] + 1 : 1; crossing.set(w, (crossing.get(w) || 0) + 1); }
  return { ii: l.ii, depth: l.depth, cycles: b.latency.max, bits: b.gen.report.registerBits, held: [...crossing].sort((x, y) => x[0] - y[0]), messages: b.gen.diagnostics.map((d) => `${d.line} ${d.severity}: ${d.message}`) };
}

const DIV = `#include <stdint.h>
uint64_t f(uint64_t n) {
  uint64_t a = n, b = 1, c = 2;
  for (uint32_t i = 0; i < 20; i++) {
    a = (a * b) ^ (c / ((a & 255) | 1)); b = (b * c) + (a % ((b & 1023) | 1)); c = c * a + b / ((c & 15) | 3);
  }
  return a ^ b ^ c;
}
int main() { return f(5) == f(6); }
`;
test('#10107 64-bit divisions by a variable over 64 stages at II=64: 7,903 register bits, not 153,070, the cycles and the warning as before', () => {
  const r = run(DIV, { clock: 20 });
  assert.deepEqual([r.ii, r.depth, r.cycles, r.bits], [64, 64, 1282, 7903]);
  assert.deepEqual(r.held, [[1, 247], [64, 49], [65, 63]]);   // (the dividend's bits kept as bits; 65: the partial remainders)
  assert.deepEqual(r.messages, ["4 warning: this loop is pipelined automatically, as Vitis HLS does (II=1): II=64 made (a dependence at this clock: the next iteration reads 'c' before this one has written it); #pragma HLS PIPELINE off in it turns that off"]);
});

const OVER = (ii) => `#include <stdint.h>
int32_t f(int32_t a[40]) {
  int32_t s = 0;
  for (int i = 0; i < 40; i++) {
#pragma HLS PIPELINE II=${ii}
    int32_t x = a[i], y = x * x + 1, z = y * y + 3, w = z * z + 5;
    s += w ^ x;
  }
  return s;
}
int main() { int32_t a[40]; for (int k = 0; k < 40; k++) a[k] = 7 * k - 50; return f(a) == 1; }
`;
test('#10107 a value read five stages later: one register for each II stages, the iterations between them not mixed (5 at II=1, 3 at II=2, 2 at II=3, 1 from II=5)', () => {
  // (six other values cross a stage each)
  for (const [ii, x] of [[1, 5], [2, 3], [3, 2], [5, 1], [12, 1]]) {
    const r = run(OVER(ii), { clock: 6 });
    assert.deepEqual([r.ii, r.depth, r.cycles, r.held, r.messages], [ii, 8, 39 * ii + 10, [[32, 6 + x]], []], `II=${ii}`);
  }
});

test('#10107 the same in a function\'s pipeline, a call every II cycles or later, and with streams, its stages held while a FIFO waits', () => {
  const fn = `int f(int x, int k) {\n#pragma HLS PIPELINE II=3\n  int y = x * x + 1, z = y * y + 3, w = z * z + k;\n  return w ^ x;\n}\nint main() { int e = 0; for (int i = 0; i < 12; i++) e += f(i * 7 - 9, i); return e == 1; }\n`;
  const st = `#include "hls_stream.h"
void f(hls::stream<int>& p, hls::stream<int>& q) {
  for (int i = 0; i < 24; i++) {
#pragma HLS PIPELINE II=2
    int x = p.read(), y = x * x + 1, z = y * y + 3, w = z * z + 5;
    q.write(w ^ x);
  }
}
int main() {
  hls::stream<int> a, b; int e = 0;
  for (int k = 0; k < 24; k++) a.write(5 * k - 31);
  f(a, b);
  for (int k = 0; k < 24; k++) e += b.read();
  return e == 1;
}
`;
  // (522 and 394 register bits when each stage had its copy)
  for (const [src, want] of [[fn, [330, 5, 3, 6]], [st, [330, 77, 2, 6]]]) for (const lang of ['vhdl', 'verilog']) {
    const r = cosimulate(src, { file: 't.cpp', top: 'f', lang, clock: 6 }), l = r.gen.report.pipeline ?? r.gen.report.loops[0];
    assert.deepEqual([r.pass, r.errors, r.gen.diagnostics], [true, [], []], lang);
    assert.deepEqual([r.gen.report.registerBits, r.latency.max, l.ii, l.depth], want, lang);
  }
});

const WIDE = `#include <stdint.h>
int64_t f(int8_t a[40]) {
  int64_t s = 0;
  for (int i = 0; i < 40; i++) {
#pragma HLS PIPELINE II=1
    int8_t x = a[i]; int32_t y = x * 77 + 1, z = y * y + 3, w = z * z + 5;
    s += (int64_t)x ^ w;
  }
  return s;
}
int main() { int8_t a[40]; for (int k = 0; k < 40; k++) a[k] = 7 * k - 90; return f(a) == 1; }
`;
test('#10107 an 8-bit value widened to 64 and read stages later: its 8 bits kept, its sign too, at II=1', () => {
  const r = run(WIDE, { clock: 6 });
  assert.deepEqual([r.ii, r.depth, r.cycles, r.held, r.messages], [1, 8, 49, [[8, 5], [32, 5], [64, 1]], []]);
});
