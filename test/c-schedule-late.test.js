// Silinx HLS (#6996): a state's operations moved as late as their readers allow when fewer bits are then held in
// registers (core/c-schedule-late.js, after core/c-schedule.js's as-soon-as-possible pass). A hand-made state; the
// classic kernels and test designs at 10 and 5 ns, with no limit of multiplier blocks and with one and two: each schedule
// a solution of the exact model (core/c-ilp-chain.js), its cycles those of the earliest schedule, its bits no more; the
// bits against the exact optimum where they reach it; the kernels co-simulated in VHDL and Verilog, with no warning.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Graph } from '../core/c-graph.js';
import { nodeDelay } from '../core/c-timing.js';
import { placeLate } from '../core/c-schedule-late.js';
import { chainInstance, chainBounds, chainCost, chainCheck, exactChain } from '../core/c-ilp-chain.js';
import { highsSolver } from '../core/c-ilp-lp.js';
import { cosimulate } from '../core/c-cosim.js';
import { observed } from '../scripts/hls-ilp-compare.mjs';

const read = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
const kernel = (f) => read(`./hls-ilp/${f}`);

test('#6996 a value computed early for the last cycle placed there: its register gone, the cycles kept', () => {
  // (t2 = (x + y) + x takes two cycles; u = x - y, a root, computed in the first and held for the last: placed in the
  // last, its operands the state's inputs, nothing held for it)
  const g = new Graph(), T = { w: 32, s: true };
  const x = g.add('in', [], T, { port: { key: 'x', name: 'x' } }), y = g.add('in', [], T, { port: { key: 'y', name: 'y' } });
  const t1 = g.add('add', [x, y], T), t2 = g.add('add', [t1, x], T), u = g.add('sub', [x, y], T);
  const d = nodeDelay(g, g.get(t1), 'artix7'), budget = d * 1.5, roots = [t2, u];
  const asap = { n: 2, stage: new Map([[x, 0], [y, 0], [t1, 0], [t2, 1], [u, 0]]) };
  const late = placeLate(g, roots, asap, { budget, family: 'artix7' });
  assert.deepEqual([late.n, [t1, t2, u].map((v) => late.stage.get(v))], [2, [0, 1, 1]]);
  const inst = (p) => chainInstance({ g, roots, budget, family: 'artix7', mults: null, plan: p });
  assert.deepEqual([chainCost(inst(asap), asap.stage), chainCost(inst(late), late.stage)], [{ latency: 2, bits: 64, mults: 0 }, { latency: 2, bits: 32, mults: 0 }]);
  assert.equal(chainCheck(inst(late), late.stage), null);
  // (the earliest plan left as it was; no plan, none)
  assert.equal(asap.stage.get(u), 0);
  assert.equal(placeLate(g, roots, null, { budget, family: 'artix7' }), null);
  // (no room: t2 kept from its reader v's cycle, the two chained over the budget; w, a root, moved to the last)
  const v = g.add('add', [t2, y], T), w = g.add('sub', [t1, y], T);
  const tight = placeLate(g, [v, w], { n: 3, stage: new Map([[x, 0], [y, 0], [t1, 0], [t2, 1], [v, 2], [w, 1]]) }, { budget, family: 'artix7' });
  assert.deepEqual([t1, t2, v, w].map((k) => tight.stage.get(k)), [0, 1, 2, 2]);
});

test('#7157 a long state: 4000 cycles of a chain and 400 multiplications computed at first, each moved to the last cycle in seconds, not a minute', () => {
  // (sin's and pow's states, 30,000 operations over 2,200 cycles: each candidate cycle of each operation scanned every
  // operation of the state, 54 s for sin, about 37 s here; now a cycle's own operations, about a second)
  const g = new Graph(), T = { w: 32, s: true }, N = 4000, M = 400;
  const x = g.add('in', [], T, { port: { key: 'x', name: 'x' } }), y = g.add('in', [], T, { port: { key: 'y', name: 'y' } });
  const stage = new Map([[x, 0], [y, 0]]), muls = [];
  let c = x;
  for (let i = 0; i < N; i++) { c = g.add('add', [c, y], T); stage.set(c, i); }
  for (let i = 0; i < M; i++) {
    const z = g.add('in', [], T, { port: { key: `z${i}`, name: `z${i}` } }), m = g.add('mul', [x, z], T);
    stage.set(z, 0); stage.set(m, 0); muls.push(m);
  }
  const t0 = Date.now();
  const late = placeLate(g, [c, ...muls], { n: N, stage }, { budget: nodeDelay(g, g.get(c), 'spartan3e') * 1.01, family: 'spartan3e', mults: M });
  const took = Date.now() - t0;
  assert.deepEqual([late.n, late.stage.get(c), new Set(muls.map((m) => late.stage.get(m)))], [N, N - 1, new Set([N - 1])]);
  assert.ok(took < 15000, `${took} ms`);
});

// (the designs measured: the kernels of states of several cycles and two test designs)
const SOURCES = [['diffeq.c', kernel('diffeq.c'), { top: 'diffeq' }], ['fir8.c', kernel('fir8.c'), { top: 'fir8' }], ['horner.c', kernel('horner.c'), { top: 'horner' }],
  ['fir.c', read('../test-designs/fir/src/fir.c'), {}], ['popcount.c', read('../test-designs/popcount/src/popcount.c'), {}]];

test('#6996 the kernels\' and test designs\' states at 10 and 5 ns, no limit of blocks, one and two: solutions of the model, no fewer cycles than with no limit, their bits no more than the earliest schedule\'s', () => {
  let fewer = 0, states = 0;
  for (const [file, src, o] of SOURCES) for (const clock of [10, 5]) for (const mults of [null, 1, 2]) {
    const ob = observed(src, { file, ...o, clock, ...(mults ? { mults } : {}) });
    assert.equal(ob.errors, 0, file);
    for (const s of ob.schedules.filter((x) => x.kind === 'chain')) {
      const at = `${file} ${clock} ns ${mults ?? '-'} state ${s.state}`, inst = s.instance;
      assert.equal(chainCheck(inst, inst.stage), null, at);
      if (mults != null || inst.held) continue;
      // (no limit: the earliest schedule's cycles, each operation between its earliest and its latest at that latency)
      const { asap } = chainBounds(inst), cost = chainCost(inst, inst.stage);
      const first = chainCost(inst, new Map([...inst.stage].map(([id, c]) => [id, asap.get(id) ?? c])));
      const { alap } = chainBounds(inst, cost.latency);
      assert.equal(cost.latency, first.latency, at);
      for (const [id, c] of asap) assert.ok(inst.stage.get(id) >= c && inst.stage.get(id) <= alap.get(id), `${at} node ${id}`);
      assert.ok(cost.bits <= first.bits, at);
      fewer += cost.bits < first.bits ? 1 : 0;
      states += cost.latency > 1 ? 1 : 0;
    }
  }
  assert.ok(states >= 10 && fewer >= 6, `${fewer} of ${states} states with fewer bits`);
});

test('#6996 the bits held at the exact optimum: the FIR test design\'s, diffeq\'s and horner\'s at 5 ns, no limit of blocks', async () => {
  const solver = await highsSolver(), got = {};
  for (const [file, src, o] of SOURCES.filter(([f]) => ['fir.c', 'diffeq.c', 'horner.c'].includes(f))) {
    for (const s of observed(src, { file, ...o, clock: 5 }).schedules.filter((x) => x.kind === 'chain')) {
      const heur = chainCost(s.instance, s.instance.stage);
      if (heur.latency === 1) continue;
      const opt = await exactChain(s.instance, solver);
      got[`${file} ${s.state}`] = `${heur.bits}/${opt.bits}`;
    }
  }
  assert.deepEqual(got, BITS);
});
// (heuristic / optimum bits, 5 ns, no limit; the earliest schedule's before #6996: diffeq 1908, fir 192, horner 3164)
const BITS = { 'diffeq.c 2': '1393/1348', 'fir.c 1': '192/160', 'horner.c 1': '2374/2356' };

test('#6996 the kernels co-simulated in VHDL and Verilog at 5 ns, no limit of blocks and one: the C\'s results, no warning', () => {
  const main = {
    'diffeq.c': 'int main(void) { printf("%d %d\\n", diffeq(0, 5, 3, 1, 9), diffeq(-4, 7, -2, 2, 6)); return 0; }',
    'fir8.c': 'int main(void) { printf("%d\\n", fir8(1, -2, 3, -4, 5, -6, 7, -8, 9, 10, -11, 12, 13, -14, 15, 16)); return 0; }',
    'horner.c': 'int main(void) { printf("%d %d\\n", horner(3, 1, -2, 3, -4, 5, -6, 7, -8), horner(-2, 9, 8, 7, 6, 5, 4, 3, 2)); return 0; }',
  };
  for (const [file, src, o] of SOURCES.filter(([f]) => main[f])) for (const mults of [null, 1]) for (const lang of ['vhdl', 'verilog']) {
    const r = cosimulate(`#include <stdio.h>\n${src}\n${main[file]}\n`, { file, lang, clock: 5, ...o, ...(mults ? { mults } : {}) });
    const at = `${file} ${mults ?? '-'} ${lang}`;
    assert.deepEqual(r.errors, [], at);
    assert.equal(r.pass, true, at);
    // (the diffeq's multiplications by few bits: a block each in Yosys, #9882)
    assert.deepEqual(r.gen.diagnostics.map((x) => `${x.severity}: ${x.message}`), mults && file === 'diffeq.c' ? ["warning: 'diffeq' takes about 5 multiplier blocks in the Silinx toolchain, by an estimate; the device has 1"] : [], at);
  }
});
