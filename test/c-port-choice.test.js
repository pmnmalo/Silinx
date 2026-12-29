// Silinx HLS (#11011): a pipelined loop that accesses a memory's one port several times an iteration: the multiplexer that chooses
// between the accesses, after each one's operations, counted in its stages where the report would say that the loop misses the
// clock. What says so is the estimate of a routed path (core/c-routed.js, held to designs routed by the open flow in c-routed.test.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { cToHdl } from '../core/c-hdl.js';
import { cosimulate } from '../core/c-cosim.js';
import { cReportLines } from '../core/c-report-text.js';
import { portDelays } from '../core/c-timing.js';

const source = (body, type = 'int', set = 'b[i] = i;') => `struct P { int x; int y; };
void f(int a[8], int a2[8], ${type} b[8], int k, int s) {
  for (int i = 0; i < 3; i++) {
#pragma HLS PIPELINE
    ${body}
  }
}
int main() {
  int a[8], a2[8]; ${type} b[8];
  for (int i = 0; i < 8; i++) { a[i] = i * 77 - 9; a2[i] = 5 - i * 13; ${set} }
  f(a, a2, b, 2, 11);
  return 0;
}
`;
const II = (n) => [`warning #pragma HLS PIPELINE II=1: II=${n} made (the memory 'b' has one port, accessed ${n} times an iteration)`];
/** A loop made: no path over the clock, its II and stages, the C's results in the cycles reported, in both languages. */
const made = (src, { ii, depth, cycles }, opts = {}) => {
  let said;
  for (const lang of ['vhdl', 'verilog']) {
    const r = cosimulate(src, { file: 'a.cpp', top: 'f', lang, ...opts }), l = r.gen.report.loops[0];
    assert.deepEqual([r.errors, r.mismatches, r.pass], [[], [], true], lang);
    assert.deepEqual(r.gen.report.slowLoops, [], lang);
    assert.deepEqual([l.ii, l.depth, r.latency.max, r.gen.report.latency.max], [ii, depth, cycles, cycles], lang);
    assert.deepEqual(cReportLines(r.gen, { path: 'a.cpp', lang, clock: opts.clock ?? 10, clockFrom: 'the default' }).warnings.filter((x) => /ns clock/.test(x)), [], lang);
    said = r.gen.diagnostics.map((d) => `${d.severity} ${d.message}`);
  }
  return said;
};

test('#11011 two writes on a port: the multiplexer after a multiplication counted, the write a stage later, the II as it was', () => {
  assert.deepEqual(made(source('b[i] = (k + i) + s;\n    b[3 - i] = (s ^ a2[2]) * a[i + 1];'), { ii: 2, depth: 4, cycles: 10 }), II(2));
});

test('#11011 three writes, the first through two multiplexers', () => {
  assert.deepEqual(made(source('b[i] = k * (a[i] & i);\n    b[7 - i] = 3;\n    if (k > 1) b[5] = 4;'), { ii: 3, depth: 5, cycles: 13 }), II(3));
});

test('#11011 a write that others must follow put later with them: the II lower than it was, never higher', () => {
  assert.deepEqual(made(source('s += a2[i];\n    b[i] = k * (a[i] & i);\n    b[7 - i] = ((a[i + 1] & (k + i)) * (k + a2[i])) + (a[i] - (k - i));\n    if (k > 3) b[5] = a2[2] + a[i];'), { ii: 3, depth: 5, cycles: 13 }), II(3));
});

test('#11011 the same on the Spartan-3E', () => {
  const src = source('b[i] = a2[i];\n    b[i + 3] = ((3 ^ k) * k) * a[i];'), o = { file: 'a.cpp', top: 'f', family: 'spartan3e', clock: 12 };
  const r = cosimulate(src, o);
  assert.deepEqual([r.pass, r.gen.report.slowLoops, r.gen.report.loops[0].ii, r.gen.diagnostics.map((d) => `${d.severity} ${d.message}`)], [true, [], 2, II(2)]);
});

test('#11011 a loop that meets the clock is as it was: its stages not counted again', () => {
  assert.deepEqual(made(source('b[i] = k + i;\n    b[7 - i] = a[i] + 1;'), { ii: 2, depth: 2, cycles: 8 }), II(2));
  // (the same loop at a clock with time for the multiplexer: the stages it had)
  assert.deepEqual(made(source('b[i] = (k + i) + s;\n    b[3 - i] = (s ^ a2[2]) * a[i + 1];'), { ii: 2, depth: 2, cycles: 8 }, { clock: 12 }), II(2));
});

test('#11011 a loop no stage can help, an operation alone longer than the clock: as it was, the report\'s warning said', () => {
  const g = cToHdl(source('b[i] = k + i;\n    b[7 - i] = (s ^ a2[2]) * a[i + 1];'), { file: 'a.cpp', top: 'f', clock: 5 });
  assert.equal(g.report.slowLoops.length, 1);
  assert.equal(cReportLines(g, { path: 'a.cpp', lang: 'vhdl', clock: 5, clockFrom: 'the default' }).warnings.filter((x) => /may not reach the 5 ns clock/.test(x)).length, 1);
});

test('#11011 portDelays: what each access of a port goes through, the last one multiplexer, the first all; none on a port of its own', () => {
  const w = (mem) => ({ mem, write: true }), r = (mem) => ({ mem, write: false }), round = (l) => l.map((x) => Object.values(x).map((v) => Math.round(v * 10) / 10));
  // ([address, data, enables]: on the Artix-7 a multiplexer 0.5 ns, a gate 0.3)
  assert.deepEqual(round(portDelays([w('b')])), [[0, 0, 0]]);
  assert.deepEqual(round(portDelays([w('b'), w('b')])), [[0.5, 0.5, 0.6], [0.5, 0.5, 0.6]]);
  assert.deepEqual(round(portDelays([w('b'), w('b'), w('b')])), [[1, 1, 0.9], [1, 1, 0.9], [0.5, 0.5, 0.6]]);
  // (a read's port shared with a write: no multiplexer on the one value written; the other port and other memories apart)
  assert.deepEqual(round(portDelays([r('b'), w('b'), w('b#1'), r('a')])), [[0.5, 0, 0.6], [0.5, 0, 0.6], [0, 0, 0], [0, 0, 0]]);
  assert.deepEqual(portDelays([]), []);
});
