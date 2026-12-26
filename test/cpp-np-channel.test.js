// Silinx HLS C++ (#1743, core/cpp-np-channel.js): hls_np_channel.h's hls::split and hls::merge in a DATAFLOW region:
// streams and a task of their own moving each value, a split's to its outputs in turn, a merge's from its inputs in
// turn; load_balance made as round_robin (said). The C simulation; the co-simulation in VHDL and Verilog.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulateC } from '../core/c-interp.js';
import { cosimulate } from '../core/c-cosim.js';

const big = (k, v) => (typeof v === 'bigint' ? `${v}` : v);
const SRC = (mode) => `#include "hls_np_channel.h"
#include "hls_stream.h"
#include <stdio.h>
void producer(hls::stream<int>& out, hls::stream<int>& in) { for (int i = 0; i < 8; i++) out.write(in.read() * 3); }
void consumer(hls::stream<int>& in, hls::stream<int>& out) { for (int i = 0; i < 4; i++) out.write(in.read() + 1); }
void pass2(hls::stream<int>& in, hls::stream<int>& out) { for (int i = 0; i < 4; i++) out.write(in.read()); }
void gather(hls::stream<int>& in, hls::stream<int>& out) { for (int i = 0; i < 8; i++) out.write(in.read() - 100); }
void dut(hls::stream<int>& in, hls::stream<int>& out) {
#pragma HLS dataflow
  hls::split::${mode}<int, 2, 4> s;
  hls::merge::${mode}<int, 2> m;
  producer(s.in, in);
  consumer(s.out[0], m.in[0]);
  pass2(s.out[1], m.in[1]);
  gather(m.out, out);
}
int main() {
  hls::stream<int> a, b;
  for (int i = 0; i < 8; i++) a.write(i + 10);
  dut(a, b);
  for (int i = 0; i < 8; i++) printf("%d ", b.read());
  printf("\\n");
  return 0;
}
`;

test('#1743 hls::split and hls::merge round_robin: each value to its outputs in turn and back from its inputs in turn; co-simulated in VHDL and Verilog', () => {
  // (in: 10..17, x3; split: 30 to consumer (+1), 33 to pass2, …; merge: consumer's, pass2's, …; -100)
  assert.equal(simulateC(SRC('round_robin'), { file: 'd.cpp' }).output, '-69 -67 -63 -61 -57 -55 -51 -49 \n');
  for (const lang of ['vhdl', 'verilog']) {
    const r = cosimulate(SRC('round_robin'), { file: 'd.cpp', lang });
    assert.deepEqual([r.errors, r.pass, r.gen.diagnostics], [[], true, []], JSON.stringify(r.mismatches, big));
    assert.deepEqual(r.gen.report.processes.map((p) => `${p.instance}${p.task ? ` (task ${p.task})` : ''}`),
      ['ap_split_s_U0 (task s)', 'ap_merge_m_U1 (task m)', 'producer_U2', 'consumer_U3', 'pass2_U4', 'gather_U5']);
    assert.deepEqual(r.gen.report.fifos.map((f) => `${f.name}:${f.depth}`), ['s_in:2', 's_out_0:4', 's_out_1:4', 'm_in_0:2', 'm_in_1:2', 'm_out:2']);
  }
});

test('#1743 load_balance: made as round_robin, said', () => {
  const r = cosimulate(SRC('load_balance'), { file: 'd.cpp', lang: 'verilog' });
  assert.deepEqual([r.errors, r.pass], [[], true], JSON.stringify(r.mismatches, big));
  assert.equal(r.output, '-69 -67 -63 -61 -57 -55 -51 -49 \n');
  assert.deepEqual(r.gen.diagnostics.map((d) => `${d.line} ${d.severity}: ${d.message}`), [
    "10 warning: hls::split::load_balance 's': made as round_robin (each output in turn)",
    "11 warning: hls::merge::load_balance 'm': made as round_robin (each input in turn)"]);
});

// N workers between a split and a merge, L values a call, three calls: the channels live across them.
const RATE = (n, each) => `#include "hls_np_channel.h"
#include "hls_stream.h"
void prod(hls::stream<int>& o, hls::stream<int>& a) { for (int i = 0; i < ${n * each}; i++) o.write(a.read()); }
void work(hls::stream<int>& a, hls::stream<int>& o) { for (int i = 0; i < ${each}; i++) o.write(a.read() + 1); }
void dut(hls::stream<int>& a, hls::stream<int>& b) {
#pragma HLS DATAFLOW
  hls_thread_local hls::split::round_robin<int, ${n}> s;
  hls_thread_local hls::merge::round_robin<int, ${n}> m;
  prod(s.in, a);
${Array.from({ length: n }, (_, k) => `  work(s.out[${k}], m.in[${k}]);`).join('\n')}
  prod(b, m.out);
}
int main() {
  hls::stream<int> a, b;
  for (int c = 0; c < 3; c++) {
    for (int i = 0; i < ${n * each}; i++) a.write(i * 3 + c);
    dut(a, b);
    for (int i = 0; i < ${n * each}; i++) if (b.read() != i * 3 + c + 1) return 1;
  }
  return 0;
}
`;

test('#2455 a split and a merge move a value a cycle, at a clock their choice of a stream does not fit too; nothing said, no value left in', () => {
  const measured = (n, each, opts) => ['vhdl', 'verilog'].map((lang) => {
    const r = cosimulate(RATE(n, each), { file: 'd.cpp', lang, top: 'dut', maxCycles: 5000, ...opts });
    assert.deepEqual([r.errors, r.pass, r.gen.diagnostics.map((d) => d.message)], [[], true, []], lang);
    return r.latency.max;
  });
  assert.deepEqual([measured(4, 16), measured(1, 8), measured(3, 5), measured(8, 4, { family: 'spartan3e' })], [[105, 105], [21, 21], [32, 32], [57, 57]]);   // (534, 54, 122 and 338 before)
});

/** RATE's design with values of type T, its channels declared with lead; called three times. */
const CALLS = (T, lead, n = 2, each = 4) => (T === 'P'
  ? RATE(n, each).replaceAll('<int', '<P').replace('void prod', 'struct P { int x; short y; };\nvoid prod')
    .replaceAll('o.write(a.read());', '{ P v = a.read(); o.write(v); }').replaceAll('o.write(a.read() + 1);', '{ P v = a.read(); v.x++; o.write(v); }')
    .replace('a.write(i * 3 + c);', '{ P v; v.x = i * 3 + c; v.y = -i; a.write(v); }').replace('if (b.read() != i * 3 + c + 1) return 1;', '{ P v = b.read(); if (v.x != i * 3 + c + 1 || v.y != -i) return 1; }')
  : RATE(n, each)).replaceAll('hls_thread_local ', lead);

test('#11079 a function with a split and a merge called again: its channels hls_thread_local or its own, of integers and of a struct', () => {
  for (const T of ['int', 'P']) for (const lead of ['hls_thread_local ', '']) for (const lang of ['vhdl', 'verilog']) {
    const r = cosimulate(CALLS(T, lead), { file: 'd.cpp', lang, top: 'dut', maxCycles: 2000 });
    assert.deepEqual([r.errors, r.pass, r.latency.max, r.gen.diagnostics.map((d) => d.message)], [[], true, 21, []], `${T} ${lead} ${lang}`);
  }
});

test('#11079 a count that is no multiple of the outputs: a channel of the call\'s own starts again at its first in C, not in hardware, which the co-simulation says', () => {
  const src = RATE(2, 4).replaceAll('hls_thread_local ', '').replaceAll('i < 8', 'i < 7').replace('work(s.out[1], m.in[1]);', 'work1(s.out[1], m.in[1]);')
    .replace('void dut', 'void work1(hls::stream<int>& a, hls::stream<int>& o) { for (int i = 0; i < 3; i++) o.write(a.read() + 1); }\nvoid dut');
  assert.deepEqual([simulateC(src, { file: 'd.cpp' }).error, simulateC(src, { file: 'd.cpp' }).exitCode], [null, 0]);
  const r = cosimulate(src, { file: 'd.cpp', lang: 'vhdl', top: 'dut', maxCycles: 712 });
  assert.deepEqual([r.pass, r.errors], [false, ['a call did not end in 712 cycles']]);
});
