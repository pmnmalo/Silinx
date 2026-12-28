// Silinx HLS (#11215): a DATAFLOW region's latency and interval are the least it takes, the waits on its FIFOs and buffers not
// counted; the report says so of the region, of a module and of a loop that calls it, and of nothing else. Each figure against
// the co-simulation's, in VHDL and in Verilog, which measures more; the warnings asserted.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cosimulate } from '../core/c-cosim.js';
import { cToHdl } from '../core/c-hdl.js';
import { cReportLines } from '../core/c-report-text.js';

const LANGS = ['vhdl', 'verilog'];
const NOT = 'the waits on the FIFOs and buffers not counted';
const msgs = (g) => g.diagnostics.map((d) => `${d.line} ${d.severity}: ${d.message}`);
const linesOf = (gen, lang) => cReportLines(gen, { path: 't.cpp', lang, clock: 10, clockFrom: 'the default' }).lines;

/** The source co-simulated in both languages: each one's { gen, latency, lines }. */
function both(src, top, warnings = []) {
  return LANGS.map((lang) => {
    const r = cosimulate(src, { file: 't.cpp', lang, top });
    assert.deepEqual(r.errors, [], lang);
    assert.equal(r.pass, true, lang);
    assert.deepEqual(msgs(r.gen), warnings, lang);
    return { gen: r.gen, latency: r.latency, lines: linesOf(r.gen, lang) };
  });
}

// (the array read in order, a FIFO; from its end, a buffer; with no DATAFLOW, one after the other)
const ARRAY = (k, pragma = '#pragma HLS DATAFLOW') => `#define N 4
void a(int x[N], int y[N]) { for (int i = 0; i < N; i++) y[i] = x[i] + 1; }
void b(int y[N], int z[N]) { for (int i = 0; i < N; i++) z[i] = y[${k}] * 2; }
void r(int x[N], int z[N]) {
${pragma}
  int y[N];
  a(x, y);
  b(y, z);
}
int main() { int x[N] = { 1, 2, 3, 4 }, z[N] = { 0 }; r(x, z); return z[0] == 2 * (x[${k.replace('i', '0')}] + 1) ? 0 : 1; }
`;

// (a region of streams in a module of its own, called in a loop)
const CALLED = (pragma = '') => `#include "hls_stream.h"
#define N 4
void a(hls::stream<int> &x, hls::stream<int> &y) { for (int i = 0; i < N; i++) y.write(x.read() + 1); }
void b(hls::stream<int> &y, hls::stream<int> &z) { for (int i = 0; i < N; i++) z.write(y.read() * 2); }
void r(hls::stream<int> &x, hls::stream<int> &z) {
#pragma HLS DATAFLOW
  hls::stream<int> y;
  a(x, y);
  b(y, z);
}
void t(hls::stream<int> &x, hls::stream<int> &z) {
${pragma}
  for (int k = 0; k < 3; k++) r(x, z);
}
int main() {
  hls::stream<int> x, z;
  for (int i = 0; i < 12; i++) x.write(i);
  t(x, z);
  int bad = 0;
  for (int i = 0; i < 12; i++) if (z.read() != 2 * (i + 1)) bad++;
  return bad;
}
`;

test('#11215 a region with a FIFO, or with a buffer: at least its figures, the co-simulation measuring more', () => {
  for (const k of ['i', 'N - 1 - i']) {
    for (const { gen: { report: rep }, latency, lines } of both(ARRAY(k), 'r')) {
      assert.equal(rep.atLeast, true, k);
      assert.ok(latency.min > rep.latency.max, `${k}: ${latency.min} cycles measured, at least ${rep.latency.max} reported`);
      assert.ok(lines.includes(`Processes (the region's latency: at least ${rep.latency.max} cycles; its interval: at least ${rep.interval.max} cycles, ${NOT}):`), lines.join('\n'));
      // (a process's own latency is exact: it holds no region)
      assert.equal(lines.filter((l) => l.includes('at least')).length, 1, k);
    }
  }
});

test('#11215 a module that calls a region in a loop: the module, the region and the loop at least theirs; the LATENCY warning too', () => {
  for (const { gen: { report: rep }, latency, lines } of both(CALLED(), 't')) {
    assert.deepEqual([rep.atLeast, rep.functions[0].atLeast, rep.loops[0].atLeast], [true, true, true]);
    assert.ok(latency.min > rep.latency.max, `${latency.min} cycles measured, at least ${rep.latency.max} reported`);
    assert.ok(lines.includes(`Functions (the module's latency: at least ${rep.latency.max} cycles, ${NOT}):`), lines.join('\n'));
    assert.ok(lines.some((l) => l.startsWith('  r_U0 ') && l.includes(`latency at least ${rep.functions[0].latency.max} cycles (${NOT}), `)), lines.join('\n'));
    assert.ok(lines.some((l) => l.startsWith('  line 13 ') && l.endsWith(`, at least ${rep.loops[0].cycles} cycles (${NOT})`)), lines.join('\n'));
  }
  const { max } = cToHdl(CALLED(), { file: 't.cpp', top: 't' }).report.latency;
  both(CALLED('#pragma HLS LATENCY max=5'), 't', [`12 warning: #pragma HLS LATENCY max=5: at least ${max} cycles made at this clock, ${NOT}`]);
});

test('#11215 no DATAFLOW: the figure is the co-simulation\'s, its lines as they were', () => {
  for (const { gen: { report: rep }, latency, lines } of both(ARRAY('i', ''), 'r')) {
    assert.equal('atLeast' in rep, false);
    assert.deepEqual([latency.min, latency.max], [rep.latency.min, rep.latency.max]);
    assert.doesNotMatch(lines.join('\n'), /at least|not counted/);
  }
  // (a function not inlined, exact too)
  const src = 'int g(int a) {\n#pragma HLS INLINE off\n  int s = 0;\n  for (int i = 0; i < 9; i++) s += a ^ i;\n  return s;\n}\nint f(int a) { return g(a) + g(a + 1); }\nint main() { return f(0) == 81 ? 0 : 1; }\n';
  for (const { gen: { report: rep }, lines } of both(src, 'f')) {
    assert.ok(lines.includes(`Functions (the module's latency: ${rep.latency.max} cycles):`), lines.join('\n'));
    assert.doesNotMatch(lines.join('\n'), /at least|not counted/);
  }
});
