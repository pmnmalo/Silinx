// The HLS's scheduling validated by equivalence (#8002, scripts/hls-equiv.mjs): its HDL at a clock proved equal to its
// unscheduled HDL, a different C caught by a counterexample, what the miter cannot drive reported.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { yosysNode } from '../packages/silinx-fpga/src/node.js';
import { hlsEquivalence, hlsModule, miterText, readStatus, equivScript, REF_CLOCK } from '../scripts/hls-equiv.mjs';

// (16-bit products: one multiplier block each, so both machines compute them alike)
const K = `#include <ap_int.h>
typedef ap_uint<12> t;
t kern(t a, t b, t c, t d) {
  t s = a * b + c * d;
  return (s ^ (a + d)) - (b * c);
}
`;
const OPTS = { file: 'kern.cpp', top: 'kern' };
const run = yosysNode;

test('readStatus reads ABC\'s status file', () => {
  assert.equal(readStatus('snl_UNSAT -1 unknown\n'), 'proved');
  assert.equal(readStatus('snl_SAT -1 unknown 0 0\n0101'), 'failed');
  assert.equal(readStatus('snl_UNK -1 unknown'), 'undecided');
  assert.equal(readStatus(undefined), 'undecided');
});

test('the script unrolls the miter as deep as asked, then merges and solves', () => {
  const s = equivScript(17);
  assert.match(s, /frames,-F,17,-i;orpos;strash;fraig;dsat;write_status/);
  assert.match(s, /write_aiger -zinit miter\.aig/);
  assert.match(s, /delete -output w:both/);
  assert.match(equivScript(5, 'both'), /delete -output w:bad/);
});

test('the miter holds the arguments, starts both machines once and compares their first results', () => {
  const uut = hlsModule(K, OPTS, 3, 'uut'), ref = hlsModule(K, OPTS, REF_CLOCK, 'ref');
  assert.ok(uut.gen.sequential && !ref.gen.sequential, 'scheduled at 3 ns, combinational unscheduled');
  assert.ok(uut.gen.report.latency.max >= 2);
  const m = miterText(uut, ref);
  assert.match(m, /if \(ph == 0\) begin h_a <= a; h_b <= b; h_c <= c; h_d <= d; end/);
  assert.match(m, /assign both = got_u && got_r;/);
  assert.match(m, /assign bad = got_u && got_r && !\(k_ap_return_u == k_ap_return_r\);/);
  assert.match(m, /uut u \(\.ap_clk\(clk\), /);
  assert.match(m, /ref r \(\.ap_rst/, 'a combinational reference has no clock');
});

test('the scheduled HLS module is proved equal to the unscheduled one', async () => {
  const r = await hlsEquivalence(K, OPTS, { clock: 3, run });
  assert.equal(r.status, 'proved', JSON.stringify(r));
  assert.ok(r.latency.uut >= 2 && r.latency.ref === 0);
  assert.equal(r.depth, r.latency.uut + 4);
});

test('a different C is caught: a counterexample, not a proof', async () => {
  const r = await hlsEquivalence(K, OPTS, { clock: 3, run, reference: K.replace('^ (a + d)', '| (a + d)') });
  assert.equal(r.status, 'failed', JSON.stringify(r));
});

test('a design the miter cannot drive is reported, not checked', async () => {
  const mem = `void scale(int a[8], int k) { for (int i = 0; i < 8; i++) a[i] = a[i] * k; }\n`;
  const r = await hlsEquivalence(mem, { file: 'scale.c', top: 'scale' }, { clock: 10, run });
  assert.equal(r.status, 'unsupported');
  assert.match(r.why, /^ports the miter does not drive: /);
  const bad = await hlsEquivalence('int f(int a) { return a +; }\n', { file: 'f.c', top: 'f' }, { clock: 10, run });
  assert.equal(bad.status, 'unsupported');
  assert.match(bad.why, /^the HLS failed: /);
  // (a function with no result: nothing to compare, an empty proof)
  const none = await hlsEquivalence('void g(int a, int *p) { }\n', { file: 'g.c', top: 'g' }, { clock: 10, run });
  assert.equal(none.status, 'unsupported');
});

test('a run past its time is undecided, with the time it had', async () => {
  const r = await hlsEquivalence(K, OPTS, { clock: 3, run, time: 0.001 });
  assert.equal(r.status, 'undecided');
  assert.equal(r.why, '0.001 s');
});
