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

// a matrix product, its inner loop's 4 multiplications each of a memory of its own
const PRODUCT = (name, { type = 'short', first = '', op = '' } = {}) => `void ${name}(${type} a[80], ${type} b[80], ${type} r[400]) {
${first}  ${type} A[20][4], B[4][20];
#pragma HLS ARRAY_PARTITION variable=A type=complete dim=2
#pragma HLS ARRAY_PARTITION variable=B type=complete dim=1
  for (int i = 0; i < 20; i++) for (int j = 0; j < 4; j++) { A[i][j] = a[i * 4 + j]; B[j][i] = b[i * 4 + j]; }
  for (int i = 0; i < 20; i++) for (int j = 0; j < 20; j++) {
    ${type} s = 0;
    for (int k = 0; k < 4; k++) {
      ${type} p = A[i][k] * B[k][j];
${op}      s += p;
    }
    r[i * 20 + j] = s;
  }
}
`;
const PRODUCT_TB = `int main() {
  static short a[80], b[80], c[80], r[400], q[400];
  int e = 0;
  for (int i = 0; i < 80; i++) { a[i] = i * 7 - 90; b[i] = 50 - i * 3; c[i] = i * i - 400; }
  CALL
  for (int i = 0; i < 20; i++) for (int j = 0; j < 20; j++) {
    short x = 0, y = 0;
    for (int k = 0; k < 4; k++) { x += a[i * 4 + k] * b[j * 4 + k]; y += b[i * 4 + k] * c[j * 4 + k]; }
    e += r[i * 20 + j] != x;
    if (TWO) e += q[i * 20 + j] != y;
  }
  return e;
}
`;
const BASYS2 = { family: 'spartan3e', clock: 20, mults: 4, luts: 1920 }, NEXYS2 = { family: 'spartan3e', clock: 20, mults: 20, luts: 9312 };
const AUTO = (line) => `${line} warning: this loop is pipelined automatically, as Vitis HLS does (II=1): II=2 made (it accesses a memory, an access a state); #pragma HLS PIPELINE off in it turns that off`;
const NOT = (line, why) => `${line} warning: this loop's inner loops are not unrolled over its arrays' memories: ${why}`;
const said = (g) => g.diagnostics.map((d) => `${d.line} ${d.severity}: ${d.message}`);
const text = (src, o) => cToHdl(src, { file: 'a.c', top: 'top', lang: 'verilog', ...o });

test('#2249 a matrix product with more multipliers than the device has: made as without its inner loop unrolled, the same HDL, a warning that says so, co-simulated', () => {
  const src = PRODUCT('top'), tb = src + PRODUCT_TB.replace('CALL', 'top(a, b, r);').replace('TWO', '0');
  const [small, large, plain] = [text(src, BASYS2), text(src, NEXYS2), text(src, { ...BASYS2, banks: false })];
  assert.ok(small.report.blocks <= 4 && large.report.blocks > 4 && large.report.blocks <= 20, `${small.report.blocks} ${large.report.blocks}`);
  assert.equal(small.hdl, plain.hdl);
  assert.deepEqual([said(small), said(large)], [[NOT(5, 'about 5 multiplier blocks, 4 at most'), AUTO(5), NOT(6, 'about 5 multiplier blocks, 4 at most'), AUTO(8)],
    [AUTO(5).replace('II=2 made (it accesses a memory, an access a state)', "II=4 made (the memory 'a' has one port, accessed 4 times an iteration)")]]);
  assert.ok(large.report.latency.max * 5 < small.report.latency.max);
  for (const lang of ['vhdl', 'verilog']) for (const [o, g] of [[BASYS2, small], [NEXYS2, large]]) {
    const c = cosimulate(tb, { file: 'a.c', top: 'top', lang, ...o });
    assert.deepEqual([c.errors, c.mismatches, c.pass], [[], [], true], lang);
    // (without them unrolled, the report's a bound)
    if (g === large) assert.equal(c.latency.max, g.report.latency.max, lang); else assert.ok(c.latency.max <= g.report.latency.max, lang);
  }
});

test('#2249 two sub-modules, and two processes of a region, each within the device\'s multipliers and together over them: as without', () => {
  const off = { first: '#pragma HLS INLINE off\n' };
  const subs = `${PRODUCT('m1', off)}${PRODUCT('m2', off)}void top(short a[80], short b[80], short c[80], short r[400], short q[400]) {\n  m1(a, b, r);\n  m2(b, c, q);\n}\n`;
  const flow = `${PRODUCT('m1')}${PRODUCT('m2')}void top(short a[80], short b[80], short c[80], short d[80], short r[400], short q[400]) {\n#pragma HLS DATAFLOW\n  m1(a, b, r);\n  m2(c, d, q);\n}\n`;
  for (const [src, name] of [[subs, 'subs'], [flow, 'flow']]) {
    const one = { family: 'spartan3e', clock: 20 }, plain = text(src, { ...one, mults: 8, banks: false });
    const g = text(src, { ...one, mults: 8 }), more = said(g).filter((x) => !said(plain).includes(x));
    assert.equal(g.hdl, plain.hdl, name);
    assert.deepEqual([more.length, more.every((x) => x.endsWith(NOT('', 'about 10 multiplier blocks, 8 at most')))], [4, true], more.join('\n'));
    assert.ok(text(src, { ...one, mults: 12 }).report.latency.max * 5 < plain.report.latency.max, name);
  }
  const tb = subs + PRODUCT_TB.replace('CALL', 'top(a, b, c, r, q);').replace('TWO', '1');
  for (const lang of ['vhdl', 'verilog']) for (const mults of [8, 12]) {
    const c = cosimulate(tb, { file: 'a.c', top: 'top', lang, family: 'spartan3e', clock: 20, mults });
    assert.deepEqual([c.errors, c.mismatches, c.pass], [[], [], true], `${lang} ${mults}`);
  }
});

test('#2249 ALLOCATION limit= of mul: kept to, no inner loop unrolled past it, said', () => {
  const src = PRODUCT('top', { first: '#pragma HLS ALLOCATION instances=mul limit=1 operation\n' }), g = text(src, NEXYS2);
  assert.equal(g.report.blocks, 1);
  assert.deepEqual(said(g), [NOT(6, 'about 5 multiplier blocks, 1 at most'), AUTO(6), NOT(7, 'about 5 multiplier blocks, 1 at most'), AUTO(9)]);
});

test('#2249 an inner loop whose operations are large in LUTs (floats, divisions, BIND_OP fabric\'s multiplications): not unrolled, on any device', () => {
  const sum = (type, op) => `void top(${type} a[160], ${type} r[20]) {
  ${type} A[20][8];
#pragma HLS ARRAY_PARTITION variable=A type=complete dim=2
  for (int i = 0; i < 20; i++) for (int j = 0; j < 8; j++) A[i][j] = a[i * 8 + j];
  for (int i = 0; i < 20; i++) {
    ${type} s = 0;
    for (int k = 0; k < 8; k++) s += ${op};
    r[i] = s;
  }
}
`;
  const fabric = PRODUCT('top', { op: '#pragma HLS BIND_OP variable=p op=mul impl=fabric\n' });
  for (const src of [sum('float', 'A[i][k]'), sum('int', 'A[i][k] / (k + i + 1)'), fabric]) for (const o of [{}, NEXYS2]) {
    const [g, plain] = [text(src, o), text(src, { ...o, banks: false })];
    assert.equal(g.hdl, plain.hdl);
    assert.match(said(g).filter((x) => !said(plain).includes(x)).join('\n'), /^(\d+ warning: this loop's inner loops are not unrolled over its arrays' memories: about \d+ LUTs, \d+ without\n?)+$/);
  }
  // (additions alone: unrolled where there is room, not where they would take over half the device's LUTs)
  const add = sum('int', 'A[i][k]').replaceAll('8', '16').replace('a[160]', 'a[320]').replaceAll('a[1160]', 'a[320]');
  const same = (o) => text(add, o).hdl === text(add, { ...o, banks: false }).hdl;
  assert.deepEqual([same({}), same(NEXYS2), same(BASYS2)], [false, false, true]);
  assert.match(said(text(add, BASYS2)).join('\n'), /not unrolled over its arrays' memories: about \d+ LUTs, over half the device's 1920$/m);
});

test('#2249 a device with no multiplier blocks (an iCE40 HX1K): the product, its multiplications of LUTs, as without', () => {
  const src = PRODUCT('top'), o = { mults: null, luts: 1280 };
  assert.equal(text(src, o).hdl, text(src, { ...o, banks: false }).hdl);
});
