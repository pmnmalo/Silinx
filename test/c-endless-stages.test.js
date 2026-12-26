// A loop that never ends (an hls::task's `while (1)`), made a pipeline of stages: every value read is written, with nothing
// after it to push it out (#11077). Co-simulated in VHDL and in Verilog, called twice.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cosimulate } from '../core/c-cosim.js';

const UNKNOWN = 'the number of iterations of this loop is not known: its latency is unknown (#pragma HLS LOOP_TRIPCOUNT max=N in it gives the report a bound)';
const task = (body, two = '') => `#include "hls_stream.h"
#include "hls_task.h"
void one(hls::stream<int> &p, ${two && 'hls::stream<int> &p2, '}hls::stream<int> &q) {
  int k = 1;
  while (1) {
#pragma HLS PIPELINE II=1
    ${body}
  }
}
void src(hls::stream<int> &in, hls::stream<int> &o${two && ', hls::stream<int> &o2'}) { for (int i = 0; i < 16; i++) { int v = in.read(); o.write(v); ${two} } }
void dst(hls::stream<int> &in, hls::stream<int> &o) { for (int i = 0; i < 16; i++) o.write(in.read()); }
void dut(hls::stream<int> &a, hls::stream<int> &b) {
#pragma HLS DATAFLOW
  hls_thread_local hls::stream<int, 16> x, y;
  ${two && 'hls_thread_local hls::stream<int, 16> z;'}
  src(a, x${two && ', z'});
  hls_thread_local hls::task t(one, x, ${two && 'z, '}y);
  dst(y, b);
}
int main() {
  hls::stream<int> a, b;
  for (int c = 0; c < 2; c++) {
    for (int i = 0; i < 16; i++) a.write(i * 3 + c);
    dut(a, b);
    for (int i = 0; i < 16; i++) b.read();
  }
  return 0;
}
`;

/** The cycles of a call, in both languages; what is said but the loop's count. */
function measured(src) {
  const got = ['vhdl', 'verilog'].map((lang) => {
    const r = cosimulate(src, { file: 't.cpp', lang, top: 'dut', maxCycles: 3000 });
    assert.deepEqual([r.errors, r.pass], [[], true], lang);
    return [r.latency.max, r.gen.diagnostics.map((d) => d.message)];
  });
  assert.deepEqual(got[0], got[1]);
  return got[0];
}

const CASES = {
  'one that fits the clock, a value a cycle in one state, as it was': ['int v = p.read(); q.write(v + 1);', '', 30],
  'a division, in stages: its last values written': ['int v = p.read(); q.write(v / 7 + 1);', '', 33],
  'two streams read': ['int v = p.read(); int w = p2.read(); q.write(v / 7 + w);', 'o2.write(v * 2);', 33],
  'one of them in some iterations': ['int v = p.read(); int w = 0; if (v & 1) w = p2.read(); q.write(v / 7 + w);', 'if (v & 1) o2.write(v * 2);', 33],
  'one that a break may end': ['int v = p.read(); if (v == -99) break; q.write(v / 7 + 1);', '', 33],
};
for (const [name, [body, two, cycles]] of Object.entries(CASES)) test(`#11077 ${name}`, () => assert.deepEqual(measured(task(body, two)), [cycles, [UNKNOWN]]));

test('#11077 a stream read in a later stage, by a value computed over several: its states kept, right', () => {
  const [cycles, said] = measured(task('int v = p.read(); int w = 0; if (v / 7 & 1) w = p2.read(); q.write(v + w);', 'if (v / 7 & 1) o2.write(v * 2);'));
  assert.deepEqual([cycles, said], [33, [UNKNOWN]]);
});
