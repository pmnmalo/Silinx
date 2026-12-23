// Silinx HLS (#6998): with few multiplier blocks, a state's operations scheduled cycle by cycle, the blocks of a cycle to
// the multiplications on the longest paths first (core/c-schedule.js's listStages). A hand-made state (the block to the
// multiplication on the long path: 3 cycles, the graph's order 4); with blocks enough, the earliest schedule (the exact
// model's, core/c-ilp-chain.js); the classic kernels at 10 and 5 ns with one and two blocks: solutions of the model, their
// latency against its least; co-simulated in VHDL and Verilog, with no warning, none in the report.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Graph } from '../core/c-graph.js';
import { nodeDelay } from '../core/c-timing.js';
import { listStages } from '../core/c-schedule.js';
import { chainInstance, chainBounds, chainCheck, chainCost, exactChain } from '../core/c-ilp-chain.js';
import { highsSolver } from '../core/c-ilp-lp.js';
import { cosimulate } from '../core/c-cosim.js';
import { cReportLines } from '../core/c-report.js';
import { observed } from '../scripts/hls-ilp-compare.mjs';

const kernel = (f) => fs.readFileSync(new URL(`./hls-ilp/${f}`, import.meta.url), 'utf8');

// (b = x * y and a = y * x multiplications, c = a + z and e = c + z additions; the period fits one operation)
function state() {
  const g = new Graph(), H = { w: 16, s: true }, W = { w: 32, s: true };
  const port = (name, t) => g.add('in', [], t, { port: { key: name, name } });
  const x = port('x', H), y = port('y', H), z = port('z', W);
  const b = g.add('mul', [x, y], W), a = g.add('mul', [y, x], W), c = g.add('add', [a, z], W), e = g.add('add', [c, z], W);
  const budget = Math.max(nodeDelay(g, g.get(a)), nodeDelay(g, g.get(c))) * 1.05;
  return { g, b, a, c, e, budget, roots: [b, e] };
}

test('#6998 one block: the multiplication on the long path first (a | c | e), 3 cycles where the graph\'s order (b first) took 4', () => {
  const { g, b, a, c, e, budget, roots } = state();
  // (the premises: a and c, c and e cannot share a cycle)
  assert.ok(nodeDelay(g, g.get(a)) + nodeDelay(g, g.get(c)) > budget && 2 * nodeDelay(g, g.get(c)) > budget);
  const p = listStages(g, roots, { budget, family: 'artix7', mults: 1 });
  assert.deepEqual([p.n, [a, b, c, e].map((v) => p.stage.get(v))], [3, [0, 1, 1, 2]]);
  const inst = chainInstance({ g, roots, budget, family: 'artix7', mults: 1, plan: p });
  assert.deepEqual([chainCheck(inst, inst.stage), chainCost(inst, inst.stage).latency], [null, 3]);
  // (two blocks: both in the first cycle; held operands, #2273: a cycle after their operands, a first)
  const two = listStages(g, roots, { budget, family: 'artix7', mults: 2 });
  assert.deepEqual([two.n, [a, b, c, e].map((v) => two.stage.get(v))], [3, [0, 0, 1, 2]]);
  const held = listStages(g, roots, { budget, family: 'artix7', mults: 1, held: true });
  assert.deepEqual([held.n, [a, b, c, e].map((v) => held.stage.get(v))], [4, [1, 2, 2, 3]]);
});

test('#6998 blocks enough: each operation in its earliest cycle, the exact model\'s', () => {
  const { g, budget, roots } = state();
  const p = listStages(g, roots, { budget, family: 'artix7', mults: 8 });
  const { asap } = chainBounds(chainInstance({ g, roots, budget, family: 'artix7', mults: null, plan: null }));
  for (const [id, c] of asap) assert.equal(p.stage.get(id), c, `node ${id}`);
});

test('#6998 the kernels at 10 and 5 ns with one and two blocks: solutions of the model, their latency against the exact program\'s', async () => {
  const solver = await highsSolver(), got = {};
  for (const f of ['diffeq.c', 'horner.c']) for (const clock of [10, 5]) for (const mults of [1, 2]) {
    const o = observed(kernel(f), { file: f, top: f.replace(/\.c$/, ''), clock, mults });
    assert.equal(o.errors, 0, f);
    for (const s of o.schedules.filter((x) => x.kind === 'chain')) {
      const heur = chainCost(s.instance, s.instance.stage);
      if (heur.latency === 1) continue;
      assert.equal(chainCheck(s.instance, s.instance.stage), null, `${f} ${clock} ${mults}`);
      const opt = await exactChain(s.instance, solver);
      got[`${f} ${clock} ns ${mults}`] = `${heur.latency}/${opt.latency}`;
    }
  }
  assert.deepEqual(got, LATENCY);
});
// (heuristic / optimum cycles: diffeq's with one block at 10 ns 18 before #6998; Horner's operands held, the model leaving
// out their registers' multiplexers, which a multiplication whose operands come late waits a cycle for, its optimum
// over the clock)
const LATENCY = {
  'diffeq.c 10 ns 1': '17/17', 'diffeq.c 10 ns 2': '10/10', 'diffeq.c 5 ns 1': '20/20', 'diffeq.c 5 ns 2': '12/12',
  'horner.c 10 ns 1': '42/36', 'horner.c 10 ns 2': '28/22', 'horner.c 5 ns 1': '56/50', 'horner.c 5 ns 2': '42/36',
};

test('#6998 the kernels co-simulated in VHDL and Verilog with one block at 10 and 5 ns: the C\'s results, no warning, none in the report', () => {
  const main = {
    'diffeq.c': 'int main(void) { printf("%d %d\\n", diffeq(0, 5, 3, 1, 9), diffeq(-4, 7, -2, 2, 6)); return 0; }',
    'horner.c': 'int main(void) { printf("%d %d\\n", horner(3, 1, -2, 3, -4, 5, -6, 7, -8), horner(-2, 9, 8, 7, 6, 5, 4, 3, 2)); return 0; }',
  };
  for (const f of Object.keys(main)) for (const clock of [10, 5]) for (const lang of ['vhdl', 'verilog']) {
    const r = cosimulate(`#include <stdio.h>\n${kernel(f)}\n${main[f]}\n`, { file: f, top: f.replace(/\.c$/, ''), lang, clock, mults: 1 });
    const at = `${f} ${clock} ${lang}`;
    assert.deepEqual(r.errors, [], at);
    assert.equal(r.pass, true, at);
    // (the diffeq's multiplications by few bits: a block each in Yosys, #9882)
    assert.deepEqual(r.gen.diagnostics.map((x) => `${x.severity}: ${x.message}`), f === 'diffeq.c' ? ["warning: 'diffeq' takes about 5 multiplier blocks in the Silinx toolchain, by an estimate; the device has 1"] : [], at);
    // (the report's too: the held operands' multiplexers within the clock)
    assert.deepEqual(cReportLines(r.gen, { path: f, lang, clock }).warnings, [], at);
  }
});
