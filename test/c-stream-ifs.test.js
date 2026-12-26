// A pipelined loop's accesses of a stream under conditions, one after another: each in a cycle of its own (#10988), co-simulated in VHDL
// and in Verilog.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cosimulate } from '../core/c-cosim.js';
import { cToHdl } from '../core/c-hdl.js';

const AT = { file: 'a.cpp', top: 'f' };
const LOOP = (body, pragma = '#pragma HLS PIPELINE II=2') => `#include <stdio.h>
#include "hls_stream.h"
void f(hls::stream<int> &a, hls::stream<int> &o, hls::stream<int> &q, int n) {
  for (int i = 0; i < n; i++) {
#pragma HLS LOOP_TRIPCOUNT max=8
${pragma}
    ${body}
  }
}
int main() {
  for (int r = 0; r < 3; r++) {
    hls::stream<int> a, o, q;
    for (int k = 0; k < 40; k++) a.write(k * 37 + r);
    f(a, o, q, r == 1 ? 0 : 8);
    printf("%d", (int)a.size());
    while (!o.empty()) printf(" %d", o.read());
    while (!q.empty()) printf(" %d", q.read());
    while (!a.empty()) a.read();
  }
  return 0;
}
`;
/** The loop's II and its warnings, the hardware right in both languages. */
const made = (body, pragma) => {
  const src = LOOP(body, pragma);
  for (const lang of ['vhdl', 'verilog']) {
    const c = cosimulate(src, { ...AT, lang });
    assert.deepEqual([c.ok, c.pass, c.mismatches?.length], [true, true, 0], `${lang}: ${body}`);
  }
  const g = cToHdl(src, AT);
  return [g.report.loops.find((l) => l.line === 4).ii, g.diagnostics.map((d) => `${d.line} ${d.severity}: ${d.message}`)];
};
const SAID = (ii) => [`4 warning: #pragma HLS PIPELINE II=2: II=${ii} made (it reads or writes a stream, an access a state)`];

test('#10988 two writes of a stream, each under a condition: both made', () => {
  assert.deepEqual(made('int v = a.read();\n    if (v & 1) o.write(v);\n    if (v & 2) o.write(v * 3);'), [2, []]);
});
test('#10988 a read, one under a condition and another: three', () => {
  assert.deepEqual(made('int v = a.read(), w = 7;\n    if (v & 1) w = a.read();\n    int x = a.read();\n    o.write(w - x);'), [3, SAID(3)]);
});
test('#10988 a write under a condition, a read under one, a write again', () => {
  assert.deepEqual(made('int v = a.read(), w = 7;\n    if ((v & 3) == 1) o.write(i * 2);\n    if (v & 1) w = a.read();\n    if ((v & 3) == 1) o.write(w * w);\n    o.write(w);'), [3, SAID(3)]);
});
test('#10988 a stream asked whether it is empty after a read of it under a condition', () => {
  const [ii] = made('int v = a.read(), w = 0;\n    if (v & 1) w = a.read();\n    if (!a.empty()) w += 5;\n    o.write(w);');
  assert.ok(ii >= 2);
});
test('#10988 two streams, each under a condition: in one state as before', () => {
  assert.deepEqual(made('int v = a.read();\n    if (v & 1) o.write(v);\n    if (v & 2) q.write(v);', '#pragma HLS PIPELINE II=1'), [1, []]);
});
