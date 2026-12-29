// Silinx HLS (#11541): a loop's iterations counted as its counter's type holds it: one that wraps up to its bound, and one that wraps past it
// and never ends. Against the C's own count, and the co-simulated latency.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cosimulate } from '../core/c-cosim.js';
import { cToHdl } from '../core/c-hdl.js';

const src = (head) => `#include <ap_int.h>\nint f(int a[32]) {\nint s = 0;\n${head} s += a[i & 31];\nreturn s;\n}\nint main() { int a[32]; for (int i = 0; i < 32; i++) a[i] = i * 7; int r = f(a); return r == 7777; }\n`;
const UNKNOWN = '4 warning: the number of iterations of this loop is not known: its latency is unknown (#pragma HLS LOOP_TRIPCOUNT max=N in it gives the report a bound)';
const said = (g) => g.diagnostics.map((d) => `${d.line} ${d.severity}: ${d.message}`);

for (const [head, trip] of [
  ['for (unsigned char i = 236; i != 0; i++)', 20], ['for (ap_uint<4> i = 9; i != 3; i++)', 10], ['for (signed char i = 120; i != -120; i++)', 16],
  ['for (unsigned char i = 3; i != 250; i--)', 9], ['for (unsigned char i = 1; i != 0; i += 3)', 85], ['for (unsigned i = 4294967290u; i != 4; i++)', 10],
  ['for (unsigned char i = 261; i < 25; i++)', 20], ['for (unsigned short i = 65535; i != 0; i++)', 1],
  // (as before: none that wraps)
  ['for (unsigned char i = 5; i < 25; i++)', 20], ['for (unsigned char i = 0; i < 255; i++)', 255], ['for (int i = 30; i > 0; i -= 4)', 8], ['for (int i = -3; i <= 3; i++)', 7],
  ['for (int i = 0; i != 12; i += 3)', 4], ['for (int i = 7; i < 7; i++)', 0], ['for (int i = 7; i != 7; i++)', 0], ['for (int i = 7; i <= -20; i -= 7)', 0],
]) test(`#11541 the iterations counted: ${head}`, () => {
  for (const lang of ['vhdl', 'verilog']) {
    const c = cosimulate(src(head), { file: 'a.cpp', top: 'f', lang }), [loop] = c.gen.report.loops;
    assert.deepEqual([c.errors, c.mismatches, c.pass, said(c.gen)], [[], [], true, []], lang);
    assert.deepEqual([loop.trip, loop.max], [trip, trip]);
    if (trip) assert.equal(c.gen.report.latency.max, c.latency.max, lang);
  }
});

for (const head of ['for (unsigned i = 10; i >= 0; i--)', 'for (int i = 0; i < 9; i--)', 'for (ap_uint<4> i = 0; i < 16; i++)', 'for (unsigned char i = 0; i <= 255; i++)', 'for (signed char i = 100; i < 128; i += 2)', 'for (unsigned char i = 0; i != 300; i++)', 'for (int i = 0; i != 10; i += 3)']) {
  test(`#11541 one that never ends has no count, said: ${head}`, () => {
    const g = cToHdl(src(head), { file: 'a.cpp', top: 'f' });
    assert.equal(g.ok, true);
    assert.deepEqual([g.report.loops[0].trip, g.report.latency.max, said(g)], [null, null, [UNKNOWN]]);
  });
}
