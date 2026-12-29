// Silinx HLS (#2247): an if of a pipelined loop that writes a memory in each of its branches: one access, of the branch run
// (core/c-mem.js), and an element it reads again read once (core/c-pipeline.js's flatIf), so its loop starts an iteration a
// cycle, or its unrolled copies share the memories' two ports, as a loop with no branch. Co-simulated in VHDL and in Verilog,
// the exact warnings; what stays an access a state: two writes on one way, a branch that changes an index or reads what it writes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cosimulate } from '../core/c-cosim.js';
import { findPart } from '../server/devices.js';

const SRC = (body, { n = 32, pragmas = ['PIPELINE II=1'] } = {}) => `int f(int a[32], int b[64], int c[33]) {
  int s = 0;
  for (int i = 0; i < ${n}; i++) {
${pragmas.map((p) => `#pragma HLS ${p}\n`).join('')}    ${body}
  }
  return s;
}
int main() {
  static int a[32], b[64], c[33];
  for (int r = 0; r < 3; r++) {
    for (int i = 0; i < 32; i++) a[i] = (i * 7 + r * 5) % 13 - r;
    for (int i = 0; i < 33; i++) c[i] = (i + r) % 3;
    for (int i = 0; i < 64; i++) b[i] = (i * 5 + r) % 11;
    f(a, b, c);
  }
  return 0;
}
`;
const X4 = ['PIPELINE II=1', 'UNROLL factor=4'];
/** The most cycles of a body, right in both languages, and its warnings. */
function run(body, o) {
  const [v, w] = ['vhdl', 'verilog'].map((lang) => {
    const r = cosimulate(SRC(body, o), { file: 'f.cpp', top: 'f', lang });
    assert.deepEqual([r.errors, r.pass, r.mismatches], [[], true, []], `${lang}: ${body}`);
    return { cycles: r.latency.max, said: r.gen.diagnostics.map((d) => d.message) };
  });
  assert.deepEqual(v, w, body);
  return v;
}
const II = (ii, why) => [`#pragma HLS PIPELINE II=1: II=${ii} made (${why})`];
const EACH = 'if (a[i] > 5) b[i] = a[i]; else b[i] = -a[i];';
const STATES = 'it accesses a memory in a branch, an access a state';

test('#2247 a write in each branch: the cycles of the loop with no branch, by itself, with PIPELINE and unrolled by 4', () => {
  assert.deepEqual(run(EACH), { cycles: 35, said: [] });
  assert.deepEqual(run(EACH, { pragmas: [] }), { cycles: 35, said: [] });
  assert.equal(run('b[i] = a[i] + 1;').cycles, 35);
  const two = II(2, "the memory 'a' has two ports, accessed 4 times an iteration");
  assert.deepEqual(run(EACH, { pragmas: X4 }), { cycles: 19, said: two });
  assert.deepEqual(run('b[i] = a[i] + 1;', { pragmas: X4 }), { cycles: 19, said: two });
  // (not pipelined: as it was)
  assert.equal(run(EACH, { pragmas: ['PIPELINE off', 'UNROLL factor=4'] }).cycles, 171);
});

test('#2247 the branches\' elements different, a write in one only, nested ifs, two memories', () => {
  assert.deepEqual(run('if (a[i] > 5) b[i] = a[i]; else b[31 - i] = -a[i];'), { cycles: 35, said: [] });
  assert.equal(run('if (a[i] > 5) b[i] = a[i]; else b[31 - i] = -a[i];', { pragmas: X4 }).cycles, 35);
  assert.deepEqual(run('if (a[i] > 5) b[2 * i] = 1; else b[i + 3] = c[i];', { n: 16 }), { cycles: 19, said: [] });
  assert.deepEqual(run('if (a[i] > 5) b[i] = a[i] + 3;'), { cycles: 35, said: [] });
  assert.equal(run('if (a[i] > 5) b[i] = a[i] + 3;', { pragmas: X4 }).cycles, 19);
  const nested = 'if (a[i] > 5) { if (c[i]) b[i] = 1; else b[i] = a[i]; } else if (a[i] > 2) b[i] = 7; else { if (c[i] == 2) b[i] = 5; }';
  assert.deepEqual(run(nested), { cycles: 35, said: [] });
  assert.equal(run(nested, { pragmas: X4 }).cycles, 19);
  assert.deepEqual(run('if (a[i] > 5) { b[i] = a[i]; c[i] = 1; } else { c[i + 1] = 2; b[i] = 4; }', { n: 31 }), { cycles: 34, said: [] });
});

test('#2247 what the if writes read after it, by its condition, and by the next iteration', () => {
  for (const [body, one, four] of [
    [`${EACH} s += b[i];`, 68, 37], ['if (a[i] > 5) b[i] = a[i]; else b[31 - i] = c[i]; s += b[i];', 68, 37],
    ['if (b[i] > 5) b[i] = a[i]; else b[i] = -a[i];', 66, 39], ['if (i > 0 && b[i - 1] > 5) b[i] = a[i]; else b[i] = a[i] + 9;', 66, 66],
  ]) assert.deepEqual([run(body).cycles, run(body, { pragmas: X4 }).cycles], [one, four], body);
});

test('#2247 a count that is no multiple of the factor: its last iterations right', () => {
  for (const [n, factor, cycles] of [[30, 4, 19], [31, 4, 19], [32, 3, 25], [29, 8, null]]) {
    const r = run(EACH, { n, pragmas: ['PIPELINE II=1', `UNROLL factor=${factor}`] });
    if (cycles !== null && n !== 31) assert.equal(r.cycles, cycles, `${n} by ${factor}`);
  }
  run('if (a[i] > 5) b[i] = a[i]; else b[31 - i] = c[i];', { n: 31, pragmas: X4 });
});

test('#2247 what stays an access a state: two writes on one way, an index a branch changes, a branch that reads what it writes', () => {
  for (const [body, n, cycles] of [['if (a[i] > 5) { b[i] = 1; b[i + 1] = 2; } else b[i] = 3;', 31, 174],
    ['int k = i; if (a[k] > 5) { k = 3; b[i] = a[k]; } else b[i] = a[k];', 32, 195],
    ['if (b[i] > 5) b[i + 1] = a[i]; else b[i] = b[i + 1] + 1;', 31, 189]]) {
    const r = run(body, { n });
    assert.equal(r.cycles, cycles, body);
    assert.equal(r.said.length, 1);
    assert.ok(r.said[0].endsWith(`(${STATES})`), r.said[0]);
  }
});

test('#2247 random ifs of a pipelined loop: the C\'s results, in both languages', () => {
  let x = 2247;
  const pick = (l) => { x = (Math.imul(x, 1103515245) + 12345) >>> 0; return l[(x >>> 16) % l.length]; };
  const idx = () => pick(['i', 'i', '31 - i', 'i + 1', '(a[i] & 7)']), val = () => pick(['a[i]', '-a[i]', 'c[i]', 'i', `a[i] + c[${pick(['i', '31 - i'])}]`, 'b[i + 32]']);
  const cond = () => pick(['a[i] > 5', 'c[i]', 'b[i] > 4', 'a[i] > c[i]', 'i & 1']);
  const write = () => pick([`b[${idx()}] = ${val()};`, `b[${idx()}] = ${val()};`, `c[i] = ${val()};`, `s += ${val()};`, `{ b[i] = ${val()}; c[i] = i; }`]);
  const branch = (d) => (d && pick([0, 1, 1]) === 0 ? `if (${cond()}) ${branch(d - 1)} else ${branch(d - 1)}` : write());
  for (let k = 0; k < 30; k++) run(`if (${cond()}) { ${branch(1)} } else { ${branch(1)} }${pick(['', ' s += b[i];'])}`, { n: pick([32, 30, 29]), pragmas: pick([['PIPELINE II=1'], X4, ['PIPELINE II=1', 'UNROLL factor=3']]) });
});

test('#2247 the limit of half the device\'s LUTs holds: inner loops with a branch unrolled on the XC3S500E, not on the XC3S100E', () => {
  const src = `void f(int a[32][8], int b[32][8]) {
#pragma HLS ARRAY_PARTITION variable=a complete dim=2
#pragma HLS ARRAY_PARTITION variable=b complete dim=2
  for (int i = 0; i < 32; i++) {
    for (int j = 0; j < 8; j++) {
      if (a[i][j] > 5) b[i][j] = a[i][j] + i; else b[i][j] = i - a[i][j];
    }
  }
}
int main() {
  static int a[32][8], b[32][8];
  for (int i = 0; i < 32; i++) for (int j = 0; j < 8; j++) a[i][j] = (i * 7 + j) % 13;
  f(a, b);
  return 0;
}
`;
  for (const lang of ['vhdl', 'verilog']) {
    const on = (part) => cosimulate(src, { file: 'f.cpp', top: 'f', lang, family: 'spartan3e', clock: 20, luts: findPart(part).luts, mults: findPart(part).multipliers });
    const large = on('xc3s500e'), small = on('xc3s100e');
    assert.deepEqual([large.errors, large.pass, large.latency.max, large.gen.diagnostics], [[], true, 35, []], lang);
    assert.deepEqual([small.errors, small.pass, small.latency.max], [[], true, 1667], lang);
    assert.deepEqual(small.gen.diagnostics.map((d) => [d.line, d.message]), [
      [4, "this loop's inner loops are not unrolled over its arrays' memories: about 1028 LUTs, over half the device's 1920"],
      [5, `this loop is pipelined automatically, as Vitis HLS does (II=1): II=8 made (${STATES}); #pragma HLS PIPELINE off in it turns that off`]], lang);
  }
});
