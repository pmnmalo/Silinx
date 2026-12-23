// Silinx HLS (#10188): a path exactly as long as the clock's budget fits it. The sum of its delays may come out a rounding
// over the budget (14.600000000000001 ns for 14.6, at 20 ns), and the schedulers then put its last operation a cycle later:
// a cycle, or an II, more than needed. A pipeline (II=2 where 3 was made, co-simulated with the C in VHDL and in Verilog), a
// state's cycles with and without a limit of multiplier blocks, and a combinational function; one a little longer still cut.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cToHdl } from '../core/c-hdl.js';
import { cosimulate } from '../core/c-cosim.js';
import { UNCERTAINTY, over } from '../core/c-timing.js';

// (the delay of a 32-bit subtraction of the Artix-7's, and a clock whose budget is n of them but for a rounding: a few units of
// the sum's last place under it, as 14.6 is under 14.600000000000001)
const SUB = 0.8 + 0.04 * 32;
const sumOf = (n) => { let t = 0; for (let k = 0; k < n; k++) t += SUB; return t; };
const clockOf = (n) => (sumOf(n) * (1 - 1e-14)) / (1 - UNCERTAINTY);
// (n subtractions in a row, which no tree makes shorter)
const chain = (n) => `int f(int a) {\n  int x = a;\n${Array.from({ length: n }, (_, k) => `  x = ${k + 3} - x;\n`).join('')}  return x;\n}\n`;

test('#10188 over: a path as long as its budget is not over it, whatever the rounding; a longer one is', () => {
  assert.equal(over(14.600000000000001, 14.6), false);
  assert.equal(over(14.6, 14.6), false);
  assert.equal(over(14.601, 14.6), true);
  assert.equal(over(14.59, 14.6), false);
});

test('#10188 a function whose path is exactly the budget: combinational; the least bit longer, sequential', () => {
  for (let n = 3; n <= 12; n++) {
    assert.ok(sumOf(n) > clockOf(n) * (1 - UNCERTAINTY));
    const made = (clock) => { const r = cToHdl(chain(n), { file: 't.c', lang: 'vhdl', clock }); assert.deepEqual([r.ok, r.diagnostics], [true, []]); return r.sequential; };
    assert.equal(made(clockOf(n)), false, `${n} subtractions`);
    assert.equal(made(clockOf(n) - 0.01), true, `${n} subtractions, a clock a little faster`);
  }
});

test('#10188 a state\'s cycles: twice n operations of a budget of n take two, with a limit of blocks and without', () => {
  for (let n = 3; n <= 12; n++) for (const mults of [null, 2]) {
    let cycles = 0;
    const r = cToHdl(chain(2 * n), { file: 't.c', lang: 'verilog', clock: clockOf(n), mults, observe: (x) => { if (x.kind === 'chain') cycles = Math.max(cycles, x.plan?.n ?? 1); } });
    assert.deepEqual([r.ok, r.diagnostics, cycles], [true, [], 2], `${n}, ${mults} blocks`);
  }
});

const WARNINGS = ["warning: #pragma HLS PIPELINE II=1: II=2 made (the memory 't' has one port, accessed 2 times an iteration)"];
const LOOP = `int f(int a[128], int b[32], int m[16], int x, int y, int z) {
  int t[128];
  int w[4] = {1, 2, 3, 4};
  for (int i = 0; i < 128; i++) t[i] = i;
  for (int i = 0; i < 64; i++) {
#pragma HLS PIPELINE II=1
#pragma HLS DEPENDENCE variable=t inter false
    if (x & 4) { if (x & 1) { w[1] = (z + 21); } else { x = ((x >> 1 & t[b[i & 31] & 15]) - (w[1] * m[z & 15])); } } else { if (y == 46) continue; }
    if (x & 2) { y = w[0]; } else { if (x & 8) { t[i + 64 & 127] = 4; } else { z = ((y ^ x) + (x >> 1 & 34)); } }
  }
  return x ^ y ^ z ^ t[5] ^ w[1];
}
`;
const TB = `
int main() {
  static int a[128], b[32], m[16];
  for (int i = 0; i < 32; i++) b[i] = (i * 7) & 15;
  for (int i = 0; i < 16; i++) m[i] = i * 3 - 9;
  for (int k = 0; k < 24; k++) f(a, b, m, k, k * 5, k * 7 - 20);
  return 0;
}
`;
test('#10188 a pipeline whose variable\'s round is exactly the budget: II=2 at 20 ns, not 3; the module returns what the C does', () => {
  for (const lang of ['vhdl', 'verilog']) {
    const r = cosimulate(LOOP + TB, { file: 't.c', top: 'f', lang, clock: 20 });
    assert.equal(r.gen.report.loops.find((l) => l.line === 5).ii, 2, lang);
    assert.deepEqual([r.ok, r.pass, r.calls, r.mismatches], [true, true, 24, []], lang);
    assert.deepEqual(r.gen.diagnostics.map((d) => `${d.severity}: ${d.message}`), WARNINGS, lang);
  }
});
