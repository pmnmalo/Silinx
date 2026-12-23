// Silinx HLS: a pipelined loop's accesses of a partitioned array each proved to be in one memory (core/c-bank-proof.js,
// #2249): an inner loop unrolled reads its memories in one state, as Vitis HLS's; what is not proved is made as before, an
// access a state. Every design co-simulated in VHDL and Verilog against its C (its results checked by its main()).
import test from 'node:test';
import assert from 'node:assert/strict';
import { cosimulate } from '../core/c-cosim.js';
import { cToHdl } from '../core/c-hdl.js';

/** Co-simulated in both languages, passing, with exactly these warnings; its loops' II by name, its latency. */
function both(src, warnings, label) {
  let out;
  for (const lang of ['vhdl', 'verilog']) {
    const r = cosimulate(src, { file: 't.c', lang, top: 'f' });
    assert.deepEqual(r.errors, [], `${label} ${lang}`);
    assert.deepEqual([r.ok, r.pass, r.mismatches], [true, true, []], `${label} ${lang}`);
    assert.deepEqual(r.gen.diagnostics.map((d) => `${d.severity}: ${d.message}`), warnings, `${label} ${lang}`);
    out ??= { ii: Object.fromEntries(r.gen.report.loops.map((l) => [l.name, l.unroll === 'whole' ? 'whole' : l.ii])), latency: r.latency.max };
  }
  return out;
}
const auto = (ii, why) => `warning: this loop is pipelined automatically, as Vitis HLS does (II=1): II=${ii} made (${why}); #pragma HLS PIPELINE off in it turns that off`;
const asked = (ii, why) => `warning: #pragma HLS PIPELINE II=1: II=${ii} made (${why})`;
const UNKNOWN = 'warning: the number of iterations of this loop is not known: its latency is unknown (#pragma HLS LOOP_TRIPCOUNT max=N in it gives the report a bound)';
const STATE = 'it accesses a memory, an access a state';

// a function of a[64], b[64] (partitioned by the pragmas), c[64]: its body given, its results against the same C's in main
const DESIGN = (pragmas, body, n = 8) => {
  const f = (name, p) => `int ${name}(int a[64], int b[64], int c[64], int n) {\n${p}\n${body}\n}\n`;
  return `${f('f', pragmas)}
${f('gold', '').replace(/#pragma[^\n]*/g, '')}
int main(void) {
  int a[64], b[64], c[64], a2[64], b2[64], c2[64];
  for (int i = 0; i < 64; i++) { a[i] = a2[i] = i * 7 - 90; b[i] = b2[i] = 55 - i * 3; c[i] = c2[i] = i; }
  if (f(a, b, c, ${n}) != gold(a2, b2, c2, ${n})) return 1;
  for (int i = 0; i < 64; i++) if (a[i] != a2[i] || b[i] != b2[i] || c[i] != c2[i]) return 2;
  return 0;
}
`;
};
const CYCLIC_BLOCK = '#pragma HLS ARRAY_PARTITION variable=a cyclic factor=8\n#pragma HLS ARRAY_PARTITION variable=b block factor=8';
const OUTER = (inner, pragma = '') => `  int t = 0;
rows: for (int i = 0; i < 8; i++) {
#pragma HLS LOOP_TRIPCOUNT max=8
  cols: for (int j = 0; j < 8; j++) {${pragma}
      int s = 0;
${inner}
      c[i * 8 + j] = s;
    }
  }
  return t;`;

test('#2249 a matrix product, its row cyclic and its column block: the inner loop unrolled, an iteration a cycle', () => {
  const r = both(DESIGN(CYCLIC_BLOCK, OUTER('    sum: for (int k = 0; k < 8; k++) s += a[i * 8 + k] * b[k * 8 + j];')), [], 'product');
  assert.deepEqual(r.ii, { rows: r.ii.rows, cols: 1, sum: 'whole' });
  assert.ok(r.latency < 8 * 20, `latency ${r.latency}`);
});

test('#2249 a counter down, a step of 2, an offset, a loop of two: each access its own memory', () => {
  for (const [kind, inner, pragma] of [
    ['down', '    sum: for (int k = 7; k >= 0; k--) s += a[i * 8 + k] - b[8 * k + j];'],
    ['step 2', '    sum: for (int k = 0; k < 4; k += 2) s += a[k + i * 8 + 1] ^ a[(i * 8) + k];\n    s += b[56 + j] + b[j];'],
    ['two loops', '    sum: for (int k = 0; k < 2; k++) for (int m = 0; m < 4; m++) s += a[i * 8 + k * 4 + m] * b[(k * 4 + m) * 8 + j];', '\n#pragma HLS PIPELINE'],
  ]) assert.equal(both(DESIGN(CYCLIC_BLOCK, OUTER(inner, pragma)), [], kind).ii.cols, 1, kind);
});

test('#2249 a dimension complete, a memory written in a branch, a partial sum in registers', () => {
  const src = (p) => `int f(int a[8][8], int b[8][8], int c[8][8], int n) {
${p}
  int part[8];
#pragma HLS ARRAY_PARTITION variable=part complete
rows: for (int i = 0; i < n; i++) {
#pragma HLS LOOP_TRIPCOUNT max=8
  cols: for (int k = 0; k < n; k++) {
#pragma HLS LOOP_TRIPCOUNT max=8
    each: for (int j = 0; j < 8; j++) {
        int r = k == 0 ? 0 : part[j];
        r += a[i][k] * b[k][j];
        part[j] = r;
        if (k == n - 1) c[i][j] = r;
      }
    }
  }
  return 0;
}
int main(void) {
  int a[8][8], b[8][8], c[8][8];
  for (int i = 0; i < 8; i++) for (int j = 0; j < 8; j++) { a[i][j] = i * 5 - j; b[i][j] = j * 3 - i * 2; c[i][j] = -1; }
  f(a, b, c, 7);
  for (int i = 0; i < 8; i++) for (int j = 0; j < 8; j++) {
    int s = 0;
    for (int k = 0; k < 7; k++) s += a[i][k] * b[k][j];
    if (c[i][j] != (i < 7 ? s : -1)) return 1;
  }
  return 0;
}
`;
  const r = both(src('#pragma HLS ARRAY_PARTITION variable=b dim=2 complete\n#pragma HLS ARRAY_PARTITION variable=c dim=2 complete'), [], 'complete');
  assert.deepEqual([r.ii.cols, r.ii.each], [1, 'whole']);
});

test('#2249 not proved: made as before, an access a state, never two of one memory at once', () => {
  for (const [kind, inner, ii, why = STATE] of [
    ['seven of the eight blocks: j up to 15 is inside the array', '    sum: for (int k = 0; k < 7; k++) s += b[k * 8 + j];', 1],
    ['a variable not a multiple of the factor', '    sum: for (int k = 0; k < 8; k++) s += a[i * 4 + k];', 1],
    ['only in a branch: no index says the range', '    sum: for (int k = 0; k < 8; k++) if (s >= 0) s += b[k * 8 + j];', 5, 'it accesses a memory in a branch, an access a state'],
    ['an index\'s variable written in the loop', '    int m = j;\n    sum: for (int k = 0; k < 8; k++) { s += b[k * 8 + m]; m = j; }', 1],
    ['its counter written in it', '    sum: for (int k = 0; k < 8; k++) { s += a[i * 8 + k]; if (k == 5) k = 6; }', 1, null],
    ['an index read from a memory', '    sum: for (int k = 0; k < 8; k++) s += a[c[k] & 63];', 3],
  ]) {
    const r = both(DESIGN(CYCLIC_BLOCK, OUTER(inner)), why === null ? [UNKNOWN] : ii > 1 ? [auto(ii, why)] : [], kind);
    assert.equal(r.ii.sum, ii, kind);   // (the inner loop's own pipeline, its reads one at a time)
  }
});

const BINS = (at, dep) => DESIGN(CYCLIC_BLOCK, `  int t = 0;
each: for (int i = 0; i < 8; i++) {
#pragma HLS PIPELINE
${dep}
  bins: for (int k = 0; k < 8; k++) b[k * 8 + ${at}] = b[k * 8 + ${at}] * a[i * 8 + k] * (a[i * 8 + k] + 3) * (a[i * 8 + k] - i);
  }
  return t;`, 3);

test('#2249 the element an iteration reads written by the one before: the II its dependence needs, not the port\'s 2', () => {
  const r = both(BINS('n', ''), [asked(4, "a dependence at this clock: another iteration's read of the memory 'b_0' must come after this one's write")], 'accumulated');
  assert.equal(r.ii.each, 4);
});

test('#2249 DEPENDENCE of the array, by its name, frees its memories: the II of their port', () => {
  const r = both(BINS('i', '#pragma HLS DEPENDENCE variable=b inter false'), [asked(2, "the memory 'b_0' has one port, accessed 2 times an iteration")], 'freed');
  assert.equal(r.ii.each, 2);
});

test('#2249 #pragma HLS PIPELINE off in the loop around the inner one: the smaller hardware, a product a cycle', () => {
  const src = (off) => `void f(int a[64], int b[64], int r[64]) {
  int A[8][8], B[8][8];
#pragma HLS ARRAY_PARTITION variable=A type=complete dim=2
#pragma HLS ARRAY_PARTITION variable=B type=complete dim=1
  for (int i = 0; i < 64; i++) { A[i / 8][i % 8] = a[i]; B[i / 8][i % 8] = b[i]; }
  rows: for (int i = 0; i < 8; i++) cols: for (int j = 0; j < 8; j++) {
${off}    int s = 0;
    sum: for (int k = 0; k < 8; k++) s += A[i][k] * B[k][j];
    r[i * 8 + j] = s;
  }
}
`;
  const made = (off) => { const g = cToHdl(src(off), { file: 'a.c', top: 'f', lang: 'verilog' }); assert.deepEqual(g.diagnostics, []); return { ii: g.report.loops.find((l) => l.name === 'cols').ii, mults: (g.hdl.match(/ \* /g) || []).length }; };
  const [all, one] = [made(''), made('#pragma HLS PIPELINE off\n')];
  assert.equal(all.ii, 1);
  assert.ok(one.ii > 1 && one.mults < all.mults, JSON.stringify([all, one]));
});
