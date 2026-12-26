// Silinx HLS's multipliers in pipelined loops (#9882): the 18 x 18 blocks counted as the synthesis makes them, and a loop
// pipelined automatically around others kept within the device's, the loops in it pipelined instead; a warning says so.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cToHdl } from '../core/c-hdl.js';
import { cosimulate } from '../core/c-cosim.js';
import { cAsm } from '../core/c-asm.js';
import fs from 'node:fs';
import path from 'node:path';
import { sourceDir } from '../scripts/fetch-design-corpus.mjs';
import { optionsOf } from './hls-corpus/lib.mjs';

// (arrays of 64 elements or fewer: registers, the inner loop's 4 multiplications in one state's pipeline)
const PRODUCT = (T, { cols = '', name = 'top', first = '' } = {}) => `void ${name}(${T} a[16], ${T} b[16], ${T} r[16]) {
${first}  ${T} A[4][4], B[4][4];
  for (int i = 0; i < 4; i++) for (int j = 0; j < 4; j++) { A[i][j] = a[i * 4 + j]; B[i][j] = b[i * 4 + j]; }
  for (int i = 0; i < 4; i++) for (int j = 0; j < 4; j++) {
${cols}    ${T} s = 0;
    for (int k = 0; k < 4; k++) s += A[i][k] * B[k][j];
    r[i * 4 + j] = s;
  }
}
`;
const TB = (T) => `int main() {
  static ${T} a[16], b[16], r[16];
  int e = 0;
  for (int i = 0; i < 16; i++) { a[i] = i * 1237 - 9000; b[i] = 7000 - i * 911; }
  top(a, b, r);
  for (int i = 0; i < 4; i++) for (int j = 0; j < 4; j++) {
    ${T} x = 0;
    for (int k = 0; k < 4; k++) x += a[i * 4 + k] * b[k * 4 + j];
    e += r[i * 4 + j] != x;
  }
  return e;
}
`;
const ON = { file: 'a.c', top: 'top', family: 'spartan3e', clock: 20 };
const made = (src, o = {}) => cToHdl(src, { ...ON, lang: 'verilog', ...o });
const said = (g) => g.diagnostics.map((d) => `${d.line} ${d.severity}: ${d.message}`);
const INSIDE = '4 warning: this loop is not pipelined automatically, the loops in it are: about 12 multiplier blocks, 4 at most';

test('#9882 a product of ints, 12 blocks on a device of 4: the inner loop pipelined instead, within them, co-simulated', () => {
  const src = PRODUCT('int'), g = made(src, { mults: 4 }), roomy = made(src, { mults: 12 });
  assert.deepEqual([said(g), g.made], [[INSIDE], 3]);
  assert.deepEqual([said(roomy), roomy.made], [[], 12]);
  assert.equal(roomy.hdl, made(src).hdl);   // (room for them, or no device: as it was)
  assert.ok(roomy.report.latency.max < g.report.latency.max);
  for (const lang of ['vhdl', 'verilog']) for (const mults of [4, 12]) {
    const c = cosimulate(src + TB('int'), { ...ON, lang, mults });
    assert.deepEqual([c.errors, c.mismatches, c.pass], [[], [], true], `${lang} ${mults}`);
  }
});

test('#9882 a product of shorts: 4 blocks, its operands estimated at their 16 bits (#10152), so unchanged on a device of 4', () => {
  const src = PRODUCT('short'), g = made(src, { mults: 4 });
  assert.deepEqual([said(g), g.made, g.report.blocks], [[], 4, 4]);
  assert.equal(g.hdl, made(src).hdl);
});

test('#9882 a loop pipelined by its pragma: its II kept, a warning with the count', () => {
  const src = PRODUCT('int', { cols: '#pragma HLS PIPELINE\n' }), g = made(src, { mults: 4 });
  assert.equal(g.hdl, made(src).hdl);
  assert.deepEqual(said(g), ["1 warning: 'top' takes about 12 multiplier blocks in the Silinx toolchain, by an estimate; the device has 4: a pipelined loop's multiplications each have their own (#pragma HLS PIPELINE off in it shares them)"]);
});

test('#9882 a loop over a stream of vectors: more registers with its inner loops pipelined, so made as it was, a warning', () => {
  const src = `#include <hls_vector.h>\n#include <hls_stream.h>\ntypedef hls::vector<unsigned, 8> V;\nvoid top(hls::stream<V>& s, hls::stream<V>& q, int size) {\n  for (int i = 0; i < size; i++) {\n#pragma HLS LOOP_TRIPCOUNT max=8\n    V t = s.read();\n    q.write(t * 3);\n  }\n}\n`;
  const o = { file: 'a.cpp' }, g = made(src, { ...o, mults: 4 }), roomy = made(src, { ...o, mults: 16 }), inner = made(src, { ...o, nests: false });
  assert.deepEqual([g.made, inner.made, inner.logic.regs > g.logic.regs], [16, 2, true]);
  assert.equal(g.hdl, roomy.hdl);
  assert.deepEqual(said(roomy), []);
  assert.deepEqual(said(g), ["4 warning: 'top' takes about 16 multiplier blocks in the Silinx toolchain, by an estimate; the device has 4: a pipelined loop's multiplications each have their own (#pragma HLS PIPELINE off in it shares them)"]);
});

test('#9882 a function of no loop, over the device: the warning says the count alone', () => {
  const g = made('long long top(long long a, long long b) { return a * b; }', { mults: 4 });
  assert.deepEqual(said(g), ["1 warning: 'top' takes about 10 multiplier blocks in the Silinx toolchain, by an estimate; the device has 4"]);
});

test('#9882 two sub-modules, each within the device and together over it: their inner loops pipelined', () => {
  const off = { first: '#pragma HLS INLINE off\n' };
  const src = `${PRODUCT('int', { ...off, name: 'm1' })}${PRODUCT('int', { ...off, name: 'm2' })}void top(int a[16], int b[16], int r[16], int q[16]) {\n  m1(a, b, r);\n  m2(b, a, q);\n}\n`;
  const g = made(src, { mults: 20 });
  assert.equal(g.made, 6);
  assert.deepEqual(said(g), [5, 15].map((l) => `${l} warning: this loop is not pipelined automatically, the loops in it are: about 24 multiplier blocks, 20 at most`));
  assert.deepEqual([made(src, { mults: 24 }).made, said(made(src, { mults: 24 }))], [24, []]);
});

test('#9882 two processes of a region, together over the device: the loops in theirs pipelined', () => {
  const src = `${PRODUCT('int', { name: 'm1' })}${PRODUCT('int', { name: 'm2' })}void top(int a[16], int b[16], int c[16], int d[16], int r[16], int q[16]) {\n#pragma HLS DATAFLOW\n  m1(a, b, r);\n  m2(c, d, q);\n}\n`;
  assert.deepEqual([20, 24].map((mults) => made(src, { mults }).made), [6, 24]);
  assert.equal(said(made(src, { mults: 20 })).filter((x) => x.endsWith('the loops in it are: about 24 multiplier blocks, 20 at most')).length, 2);
});

test('#9882 the ASM chart drawn from the machine the HDL is made of', () => {
  // (the chart takes arrays of one dimension)
  const src = PRODUCT('int').replace('A[4][4], B[4][4]', 'A[16], B[16]').replace('A[i][j] =', 'A[i * 4 + j] =').replace('B[i][j] =', 'B[i * 4 + j] =').replace('A[i][k] * B[k][j]', 'A[i * 4 + k] * B[k * 4 + j]');
  assert.deepEqual([4, 12].map((mults) => made(src, { mults }).made), [3, 12]);
  const states = (o) => cAsm(src, { ...ON, ...o }).model.nodes.length;
  assert.equal(states({ mults: 12 }), states({}));
  assert.notEqual(states({ mults: 4 }), states({}));
});

test('#9882 the blocks counted are those the open synthesis makes (Spartan-3E)', async () => {
  const { compile, elaborate } = await import('../core/compile.js');
  const { synthesizeOpen } = await import('../core/synth-front.js');
  const { yosysNode } = await import('../packages/silinx-fpga/src/synth-open-node.js');
  const sum = (T, t, e) => `void top(${t} a[16], ${t} b[16], ${T} r[16]) { ${T} s = 0; for (int i = 0; i < 16; i++) { s += ${e}; r[i] = s; } }`;
  const designs = [[PRODUCT('short'), 4], [PRODUCT('int'), 3], [sum('long long', 'int', '(long long)a[i] * b[i]'), 4], [sum('short', 'int', 'a[i] * b[i]'), 1],
    // (a choice held in a register: at its whole width; a multiplication by a small constant: blocks too)
    [sum('int', 'short', '(a[i] > 0 ? a[i] : b[i]) * (int)b[i]'), 2], ['int top(int x) { return x * 3; }', 2]];
  for (const [src, n] of designs) {
    const g = made(src, { mults: 4 }), r = await synthesizeOpen(elaborate(compile([{ path: 'top.v', lang: 'verilog', text: g.hdl }]), g.top), { family: 'spartan3e', run: yosysNode });
    const count = Object.entries(r.cells).filter(([k]) => /^MULT18X18/.test(k)).reduce((a, [, v]) => a + (v.count ?? v), 0);
    assert.deepEqual([g.made, count], [n, n]);
  }
});

// ------------------------------------------------------------------ the repository's C and the corpus (when fetched)
test('#9882 the examples\' and the test designs\' C, for a Basys2-100: none over its blocks', () => {
  const root = new URL('../', import.meta.url);
  for (const [f, n] of [['examples/isqrt-fpga/src/isqrt.c', 0], ['examples/isqrt-sim/src/isqrt.c', 0], ['examples/lock-fpga/src/penalty.c', 0], ['examples/lock-fpga/src/typed.cpp', 0],
    ['test-designs/fir/src/fir.c', 4], ['test-designs/gcd/src/gcd.c', 0], ['test-designs/popcount/src/popcount.c', 0], ['test-designs/sort/src/sort.c', 0], ['test-designs/stream_sum/src/stream_sum.cpp', 0]]) {
    const g = cToHdl(fs.readFileSync(new URL(f, root), 'utf8'), { file: path.basename(f), family: 'spartan3e', mults: 4, luts: 1920 });
    assert.deepEqual([g.made, said(g).filter((x) => /blocks/.test(x))], [n, []], f);
  }
});

const OWN = ": a pipelined loop's multiplications each have their own (#pragma HLS PIPELINE off in it shares them)";
const TAKES = (line, fn, n, most, why = OWN) => `${line} warning: '${fn}' takes about ${n} multiplier blocks in the Silinx toolchain, by an estimate; the device has ${most}${why}`;
const PARTED = (line, most) => `${line} warning: this loop's inner loops are not unrolled over its arrays' memories: about 52 multiplier blocks, ${most} at most`;   // (#2249's)
const STENCIL = 'modeling-using-array-stencil-2d', FIFOS = 'task-level-parallelism-control-driven-channels-using-fifos', CYCLIC = 'array-array-partition-block-cyclic', COMPLETE = 'array-array-partition-complete';
const PAIRED = (line, n, most) => `${line} warning: this loop's accesses are not shared between its memories' two ports: about ${n} multiplier blocks, ${most} at most`;   // (#2247's)
const LARGE = (most) => ({ [STENCIL]: [TAKES(22, 'Filter2DKernel', 235, most)], [FIFOS]: [TAKES(22, 'diamond', 32, most, '')] });
const NEXYS2 = (most) => ({ [CYCLIC]: [PARTED(75, most)], [COMPLETE]: [PARTED(70, most)], ...LARGE(most) });
const OVER = [
  ['Basys2-100', { mults: 4, luts: 1920 }, { [CYCLIC]: [TAKES(24, 'matmul_partition', 7, 4), PARTED(75, 4)], [COMPLETE]: [TAKES(24, 'matmul_partition', 7, 4), PARTED(70, 4)],
    'pipelining-loops-imperfect-loop': [TAKES(20, 'loop_imperfect', 5, 4)], 'pipelining-loops-perfect-loop': [TAKES(20, 'loop_perfect', 5, 4)],
    'modeling-conditional-control-of-pragmas-using-defines': [PAIRED(12, 6, 4)], ...LARGE(4) }],
  ['Nexys2-500', { mults: 20, luts: 9312 }, NEXYS2(20)],
  ['Nexys2-1200', { mults: 28, luts: 17344 }, NEXYS2(28)],
];
const manifest = JSON.parse(fs.readFileSync(new URL('./hls-corpus/manifest.json', import.meta.url), 'utf8'));
const fetched = Object.values(manifest.sources).every((x) => fs.existsSync(sourceDir(x))) ? false : 'the HLS corpus is not fetched (npm run test:hls fetches it)';
test('#9882 the corpus on a Basys2-100 and the Nexys2s: the designs over the blocks, by name, their exact warnings', { skip: fetched }, () => {
  for (const [board, limits, over] of OVER) {
    const got = {};
    for (const d of manifest.designs) {
      const dir = sourceDir(manifest.sources[d.source]);
      const { unit, opts } = optionsOf(d, Object.fromEntries([...d.files, ...d.tb, ...d.headers].map((f) => [f, fs.readFileSync(path.join(dir, f), 'utf8')])));
      const w = said(cToHdl(unit, { ...opts, family: 'spartan3e', ...limits })).filter((x) => /multiplier blocks/.test(x));
      if (w.length) got[d.name] = w;
    }
    assert.deepEqual(got, over, board);
  }
});
