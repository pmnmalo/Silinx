// Silinx HLS: a loop whose condition has an effect (k--, --k, a call that writes, a static), which happens once a turn, whatever
// the loop is made of: do … while, while, for; with break, continue and return; pipelined, unrolled by a factor or neither
// (#10666, #10664). The generated HDL is simulated against the values of the machine's C compiler, not of the C simulation:
// the calls' inputs come from a function of the same arguments with no loop in it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cToHdl } from '../core/c-hdl.js';
import { simulateC } from '../core/c-interp.js';
import { cosimBench, cosimulate } from '../core/c-cosim.js';
import { simulate } from '../core/compile.js';
import { compiledRun, noCC } from './c-helpers.js';

const SIG = 'int top(int k, int a[16], int r[16])', KS = [1, 2, 5, 8, 11];
const HELP = 'static int next(int *p) { *p -= 1; return *p > 0; }\nstatic int t = 0;\nstatic int tick(void) { return ++t; }\n';
/** The function of a loop: @ is the pragma's place; what it returns has the turns (n), and k, i and x after the loop. */
const fn = (loop, pragma = '') => `${HELP}${SIG} {\n  int n = 0, i = 0, x = 0;\n  ${loop.replace('@', pragma && `\n#pragma HLS ${pragma}\n`)}\n  return n * 64 + (k & 7) * 8 + (i & 7) + x * 4096;\n}\n`;
const main = (each) => `int main(void) {\n  static const int ks[] = {${KS}};\n  for (int q = 0; q < ${KS.length}; q++) {\n    int a[16] = {3, 1, 4, 1, 5, 9, 2, 6, 0, 5, 3, 5, 8, 9, 7, 0}, r[16] = {0};\n    a[q * 2 + 1] = 0;\n    int v = top(ks[q], a, r);\n    ${each}\n  }\n  return 0;\n}\n`;
const PRINT = 'printf("%d", v); for (int z = 0; z < 16; z++) printf(" %d", r[z]); printf("\\n");';
/** The C compiler's values: a call a row, the value returned and then r's. */
const compiled = (loop) => compiledRun(`#include <stdio.h>\n${fn(loop)}${main(PRINT)}`).output.trim().split('\n').map((l) => l.split(' ').map(BigInt));
const inputs = () => { const s = simulateC(`${SIG} { r[0] = a[0]; return k; }\n${main('(void)v;')}`, { file: 'a.c', top: 'top' }); assert.equal(s.ok, true); return s.calls; };
/** The hardware's rows, as compiled()'s (r's elements only where it is written). */
function hardware(g, lang, calls) {
  const s = simulate([{ path: lang === 'vhdl' ? 'top.vhd' : 'top.v', text: g.hdl }, { path: 'tb.v', text: cosimBench(g, calls, { maxCycles: 3000 }).text }], 'silinx_cosim_tb', { until: 1e15, maxDeltas: 1e6 });
  assert.deepEqual(s.errors, []);
  const n = g.memories.some((m) => m.name === 'r' && m.written) ? 17 : 1;
  return s.sim.log.map((e) => String(e.text).trim()).filter((x) => !x.startsWith('bad ') && /^[0-9a-f]+( [0-9a-f]+)+$/i.test(x)).map((x) => x.split(' ').slice(0, n).map((v) => BigInt.asIntN(32, BigInt(`0x${v}`))));
}
const LOOPS = {
  'do … while': [
    'do {@ n++; r[n & 15] = k; } while (--k > 0);', 'do {@ n++; } while (--k);', 'do {@ n += k; } while (k-- > 0);',
    'do {@ n++; if (n & 1) continue; r[n & 15] = k; } while (--k > 0);', 'do {@ n++; if (n == 4) break; r[n & 15] = k; } while (k-- > 0);',
    'do {@ n++; if (n == 6) return k * 100 + n; r[n & 15] = k; } while (--k > 0);', 'do {@ n++; } while (--k > 3 || ++i < 3);',
    'do {@ n++; r[n & 15] = k; } while (next(&k));', 'do {@ n++; } while (tick() % 5);', 'do {@ int j = 3; do { n++; } while (--j); r[k & 15] = n; } while (--k > 0);',
    'int c = 5; do {@ n++; r[n & 15] = c; } while (--c);', 'do {@ int y = a[n & 15]; if (y > 90) return 5; r[n & 15] = y * 3; n++; } while (--k > 0);',
  ],
  while: [
    'while (k--) {@ n++; r[n & 15] = k; }', 'while (--k > 0) {@ n++; r[n & 15] = k; }', 'while (k-- > 0) {@ n += k; }',
    'while (k-- > 0) {@ n++; if (n & 1) continue; r[n & 15] = k; }', 'while (k-- > 0) {@ n++; if (n == 4) break; r[n & 15] = k; }',
    'while (next(&k)) {@ n++; r[n & 15] = k; }', 'int c = 6; while (c--) {@ n = n * 3 + c; }',
    'while (k-- > 0) {@ x = x * a[n & 15] + 1; r[n & 15] = x; n++; if (x > 500) break; }',
    // (with a return: made by core/c-pipeline.js's pipeMem, a state's work and the next iteration's in one)
    'while (k-- > 0) {@ int y = a[n & 15]; if (y > 90) return 5; r[n & 15] = y * 3; n++; }',
    'while (--k > 0) {@ int y = a[n & 15]; if (y > 90) return 5; if (n == 4) break; r[n & 15] = y * 3; n++; }',
    'while (next(&k)) {@ int y = a[n & 15]; if (y > 90) return 5; r[n & 15] = y * 3; n++; }',
    'while (tick() % 7) {@ int y = a[n & 15]; if (y > 90) return 5; r[n & 15] = y * 3; n++; }',
  ],
  for: [
    'for (; k-- > 0; i += 2) {@ n++; r[n & 15] = i; }', 'for (; --k > 0; i++) {@ if (i & 1) continue; n++; r[n & 15] = i; }',
    'for (; k-- > 0; i++) {@ n++; if (n == 4) break; r[n & 15] = i; }', 'for (int c = 6; c--; ) {@ n = n * 3 + c; }',
    'for (; k-- > 0; n++) {@ int y = a[n & 15]; if (y > 90) return 5; r[n & 15] = y * 3; }',
  ],
};
for (const [kind, loops] of Object.entries(LOOPS)) {
  test(`#10664 a ${kind} whose condition has an effect: the hardware's values are the C compiler's, in VHDL and Verilog`, { skip: noCC }, () => {
    const calls = inputs();
    for (const loop of loops) {
      const want = compiled(loop);
      for (const pragma of ['', 'PIPELINE II=1', 'PIPELINE off', 'UNROLL factor=2']) for (const lang of ['vhdl', 'verilog']) {
        const g = cToHdl(fn(loop, pragma), { file: 'a.c', top: 'top', lang }), id = `${loop} ${pragma} ${lang}`;
        assert.equal(g.ok, true, id);
        const got = hardware(g, lang, calls);
        assert.deepEqual(got, want.map((row) => row.slice(0, got[0]?.length ?? 17)), id);
      }
    }
  });
}

// (a stream and a memory in the loop, the state's work and the next iteration's in one: the C simulation's while is the C
// compiler's, the values below worked out by hand too)
const STREAM = (cond, before = '') => `#include "hls_stream.h"
int top(int k, hls::stream<int> &in, hls::stream<int> &out, int r[16]) {
  int n = 0;
  ${before}while (${cond}) {
#pragma HLS PIPELINE II=1
    int v = in.read();
    int y = r[n & 15];
    out.write(v + y);
    n++;
  }
  return n;
}
int main() {
  hls::stream<int> in, out;
  int r[16];
  for (int z = 0; z < 16; z++) r[z] = z * 5;
  for (int z = 0; z < 9; z++) in.write(z);
  printf("%d", top(3, in, out, r));
  while (!out.empty()) printf(" %d", out.read());
  return 0;
}
`;
test('a pipelined loop of a stream and a memory: k-- once a turn, the same II as with a condition of no effect, the same warnings', () => {
  for (const lang of ['vhdl', 'verilog']) {
    const [now, plain] = [STREAM('k-- > 0'), STREAM('n < k')].map((s) => cosimulate(`#include <stdio.h>\n${s}`, { file: 'a.cpp', top: 'top', lang }));
    for (const c of [now, plain]) assert.deepEqual([c.errors, c.mismatches, c.pass, c.output], [[], [], true, '3 0 6 12'], lang);
    const loop = (c) => c.gen.report.loops.map((l) => [l.pipeline, l.ii]);
    assert.deepEqual(loop(now), loop(plain));
    const said = (c) => c.gen.diagnostics.map((d) => `${d.severity} ${d.message}`);
    assert.deepEqual(said(now), said(plain));
    assert.equal(now.latency.max, plain.latency.max);
  }
});
