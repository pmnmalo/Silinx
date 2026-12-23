// Silinx HLS: a function too large for one combinational module (#10100): its loops are not unrolled to the end to find it
// out, a state machine is made at once; the compile's memory does not follow the loop's count, a loop of more than 65,536
// iterations is a state machine's and no error; what fits, or folds into a constant, is combinational as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { checkC } from '../core/c-check.js';
import { dataflow } from '../core/c-dataflow.js';
import { cToHdl } from '../core/c-hdl.js';
import { cAsm } from '../core/c-asm.js';
import { cosimulate } from '../core/c-cosim.js';

const LANGS = ['vhdl', 'verilog'];
const DIVS = 'a = (a * b) ^ (c / ((a & 255) | 1)); b = (b * c) + (a % ((b & 1023) | 1)); c = c * a + b / ((c & 15) | 3);';
const f = (n, body = DIVS) => `#include <stdint.h>\nuint64_t f(uint64_t n) {\n  uint64_t a = n, b = 1, c = 2;\n  for (uint32_t i = 0; i < ${n}; i++) { ${body} }\n  return a ^ b ^ c;\n}\n`;
const tb = (n, body, calls = 2) => `${f(n, body)}#include <stdio.h>\nint main() {\n  for (int k = 0; k < ${calls}; k++) printf("%llu\\n", (unsigned long long)f(0x123456789abcdefULL * (k + 1)));\n  return 0;\n}\n`;
/** The HDL but for the loop's count (65,536 or 65,537, of 32 bits). */
const shape = (g) => g.hdl.replace(/0{15}1[01]{16}/g, 'COUNT');

test('#10100 a loop of 100,000 iterations with 64-bit divisions by a variable compiles in a 512 MB heap, in both languages', () => {
  const code = `import { cToHdl } from ${JSON.stringify(new URL('../core/c-hdl.js', import.meta.url).href)};
    for (const lang of ${JSON.stringify(LANGS)}) { const g = cToHdl(${JSON.stringify(f(100000))}, { file: 'f.c', lang }); console.log(JSON.stringify([g.ok, g.sequential, g.states, g.report.latency.max, g.diagnostics])); }`;
  const r = spawnSync(process.execPath, ['--max-old-space-size=512', '--input-type=module', '-e', code], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr.split('\n').find((l) => /FATAL|Error/.test(l)));
  assert.deepEqual(r.stdout.trim().split(/\r?\n/).map((l) => JSON.parse(l)), LANGS.map(() => [true, true, 5, 100002, []]));
});

test('#10100 the combinational graph stops growing once too large for one module, whatever the count', () => {
  const size = (n) => { const d = dataflow(checkC(f(n), 'f.c', { top: 'f', synthesis: true })); return [d.graph.ops, d.diagnostics.map((x) => x.message)]; };
  const [n, said] = size(1000);
  assert.ok(n > 100000 && n < 105000, `${n} operations`);
  assert.deepEqual(said, ['more than 100000 operations, its loops unrolled: too large for a combinational module (a sequential module: not supported yet, #1526)']);
  assert.deepEqual(size(4000), [n, said]);
});

test('#10100 the machine is the one made when the whole graph was: the count alone differs, the results the C\'s', () => {
  // (additions and shifts, fast to simulate: 40 iterations under the bound, unrolled whole and found too slow; 15,000 over it)
  const mix = 'a = (a + b) ^ (c >> 3); b = b + (a ^ i); c = (c << 1) ^ a ^ (b >> 5);';
  const II2 = "this loop is pipelined automatically, as Vitis HLS does (II=1): II=2 made (a dependence at this clock: the next iteration reads 'b' before this one has written it); #pragma HLS PIPELINE off in it turns that off";
  const whole = (n) => dataflow(checkC(f(n, mix), 'f.c', { top: 'f', synthesis: true })).diagnostics.length;
  assert.deepEqual([whole(40), whole(15000)], [0, 1]);
  for (const lang of LANGS) {
    const [few, many] = [40, 15000].map((n) => cosimulate(tb(n, mix, 1), { file: 'f.c', lang }));
    for (const r of [few, many]) assert.deepEqual([r.pass, r.calls, r.errors, r.gen.sequential, r.gen.states, r.gen.diagnostics.map((d) => d.message)], [true, 1, [], true, few.gen.states, [II2]], lang);
    assert.equal(many.latency.max - few.latency.max, 2 * 14960, lang);
  }
  // (and the divisions, a few iterations: their dividers are slow to simulate)
  const r = cosimulate(tb(6, DIVS, 1), { file: 'f.c', lang: 'verilog' });
  assert.deepEqual([r.pass, r.latency.max, r.errors, r.gen.diagnostics], [true, 8, [], []]);
});

test('#10100 a loop of more than 65,536 iterations is a state machine\'s, no error; its ASM chart too', () => {
  const body = 'a = (a + b) ^ c; b = b + i; c = c ^ a;';
  for (const lang of LANGS) {
    const at = (n) => cToHdl(f(n, body), { file: 'f.c', lang });
    const [under, over] = [at(65536), at(65537)];
    assert.deepEqual([over.ok, over.sequential, over.states, over.diagnostics], [true, true, 5, []], lang);
    assert.equal(shape(over), shape(under), lang);
  }
  // (its results the C's, once: 70,000 cycles simulated, in one language: each one's module is compared above with the one of 65,536)
  const r = cosimulate(tb(70000, body, 1), { file: 'f.c', lang: 'verilog', maxCycles: 100000 });
  assert.deepEqual([r.pass, r.calls, r.latency.max, r.errors, r.gen.diagnostics], [true, 1, 70003, [], []]);
  const chart = cAsm(f(70000, body), { file: 'f.c' });
  assert.deepEqual([chart.ok, chart.diagnostics], [true, []]);
});

test('#10100 a loop that goes through a million constants, folded, is given up too', () => {
  const body = Array.from({ length: 12 }, (_, k) => `b = (b * ${2 * k + 3}) ^ (c >> ${k + 1}); c = c * b + (i ^ ${k});`).join(' ');
  const d = dataflow(checkC(f(65000, body), 'f.c', { top: 'f', synthesis: true }));
  assert.ok(d.graph.nodes.length > 1000000 && d.graph.nodes.length < 1001000, `${d.graph.nodes.length} nodes`);
  assert.deepEqual(d.diagnostics.map((x) => x.message), ['more than 1000000 operations and constants, its loops unrolled: too large for a combinational module (a sequential module: not supported yet, #1526)']);
});

test('#10100 what fits one module stays combinational: a loop that folds into a constant, a short one', () => {
  for (const [n, body] of [[60000, 'b = b + i;'], [60000, 'c = c ^ (b / (i + 1)); b = b * 3 + i;'], [3, 'a = a ^ (b << i);']]) {
    const g = cToHdl(f(n, body), { file: 'f.c' });
    assert.deepEqual([g.ok, g.sequential, g.states, g.diagnostics], [true, false, 0, []], `${n}`);
  }
});
