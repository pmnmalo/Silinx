// Silinx HLS (#6625): the exact schedules that measure the HLS's own. A state's (core/c-ilp-chain.js): its least latency,
// its registers' bits and multiplications a cycle, against hand-computed optima and against every schedule of small
// random graphs enumerated; a pipeline's (core/c-ilp-modulo.js): its least II and depth, by hand; the program's text
// (core/c-ilp-lp.js); and on the HLS's own machines: the heuristic's schedule a solution of the model (as strict, no
// stricter), the optimum no worse, the observer changing nothing the HLS makes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Program, solveProgram, highsSolver } from '../core/c-ilp-lp.js';
import { bbSolver } from '../core/c-ilp-bb.js';
import { chainPairs, chainBounds, chainCost, chainCheck, exactChain } from '../core/c-ilp-chain.js';
import { exactModulo } from '../core/c-ilp-modulo.js';
import { cToHdl } from '../core/c-hdl.js';
import { observed, measure, summary } from '../scripts/hls-ilp-compare.mjs';

const solver = bbSolver();
// (a graph: its inputs (ids 0..) leaves, its operations [id, delay, args, { mul, w }])
const leaf = (id, w = 32) => ({ id, d: 0, args: [], mul: false, w });
const op = (id, d, args, { mul = false, w = 32 } = {}) => ({ id, d, args, mul, w });
const chain = (nodes, roots, { budget = 5, mults = null, held = false, stage = null } = {}) =>
  ({ budget, mults, held, nodes, roots, stage: stage ? new Map(Object.entries(stage).map(([k, v]) => [Number(k), v])) : new Map(nodes.map((n) => [n.id, 0])) });

test('#6625 the program as CPLEX\'s LP text: integers, bounds, constraints; a constant row false makes it infeasible; a variable\'s name checked', async () => {
  const P = new Program();
  P.int('a', 0, 3); P.int('b', 1); P.bin('c');
  P.row([[1, 'a'], [1, 'b'], [-2, 'c'], [1, 'a']], '>=', 2);
  P.minimize([[1, 'a'], [3, 'b']]);
  assert.equal(P.text(), 'Minimize\n obj: a + 3 b\nSubject To\n c0: 2 a + b - 2 c >= 2\nBounds\n 0 <= a <= 3\n b >= 1\n 0 <= c <= 1\nGeneral\n a\n b\n c\nEnd\n');
  const r = await solveProgram(P, solver);
  // (b at least 1, then 2a + 1 >= 2 with c 0: a 1)
  assert.deepEqual([r.status, r.objective, r.value('a'), r.value('b'), r.value('c')], ['optimal', 4, 1, 1, 0]);
  P.row([[1, 'a'], [-1, 'a']], '>=', 1);
  assert.equal((await solveProgram(P, solver)).status, 'infeasible');
  assert.throws(() => P.int('1x'), /a variable's name/);
  assert.throws(() => P.row([[1, 'zz']], '>=', 0), /no variable zz/);
  assert.throws(() => P.row([[1, 'a']], '>', 0), /sense/);
  assert.throws(() => P.int('d', 2, 1), /empty range/);
  assert.deepEqual((await solveProgram(new Program(), solver)).status, 'optimal');
});

test('#6625 a chain of additions: the pairs that cannot share a cycle, none implied; its latency 2 at 5 ns (2 + 2 fit, 2 + 2 + 2 do not)', async () => {
  // (0, 1 inputs; 2 = 0 + 1, 3 = 2 + 1, 4 = 3 + 1, each 2 ns: 2 and 3 share a cycle, 4 the next; 5 = 4 + 1 with it)
  const inst = chain([leaf(0), leaf(1), op(2, 2, [0, 1]), op(3, 2, [2, 1]), op(4, 2, [3, 1]), op(5, 2, [4, 1])], [5]);
  assert.deepEqual(chainPairs(inst), [[2, 4], [3, 5]]);
  assert.deepEqual([...chainBounds(inst).asap], [[2, 0], [3, 0], [4, 1], [5, 1]]);
  assert.deepEqual([...chainBounds(inst, 3).alap], [[2, 1], [3, 1], [4, 2], [5, 2]]);
  const r = await exactChain({ ...inst, stage: new Map([[2, 0], [3, 0], [4, 1], [5, 1]]) }, solver);
  assert.deepEqual(r, { latency: 2, bits: 32, mults: 0, status: 'optimal' });
  assert.equal(chainCheck(inst, new Map([[2, 0], [3, 0], [4, 0], [5, 1]])), '2 and 4 chained over the budget');
  assert.equal(chainCheck(inst, new Map([[2, 1], [3, 0], [4, 1], [5, 2]])), '3 before its operand 2');
});

test('#6625 an operation longer than the period alone in its cycle; a wire (no delay) after it in the same cycle; one after the wire a cycle later', async () => {
  const inst = chain([leaf(0), op(1, 7, [0]), op(2, 0, [1]), op(3, 1, [2])], [3]);
  assert.deepEqual(chainPairs(inst), [[1, 3]]);
  assert.deepEqual(await exactChain({ ...inst, stage: new Map([[1, 0], [2, 0], [3, 1]]) }, solver), { latency: 2, bits: 32, mults: 0, status: 'optimal' });
  assert.deepEqual(await exactChain(chain([leaf(0), op(1, 7, [0]), op(2, 0, [1])], [2]), solver), { latency: 1, bits: 0, mults: 0, status: 'optimal' });
  // (no operation: one cycle, nothing held)
  assert.deepEqual(await exactChain(chain([leaf(0)], [0]), solver), { latency: 1, bits: 0, mults: 0, status: 'optimal' });
});

test('#6625 multiplications a cycle: 3 independent ones take 3 cycles with one block, 2 with two, 1 without a limit (3 blocks then)', async () => {
  const nodes = [leaf(0), leaf(1), op(2, 3, [0, 1], { mul: true }), op(3, 3, [0, 1], { mul: true }), op(4, 3, [1, 0], { mul: true })];
  const late = { 2: 0, 3: 1, 4: 2 };
  assert.deepEqual(await exactChain(chain(nodes, [2, 3, 4], { budget: 10, mults: 1, stage: late }), solver), { latency: 3, bits: 64, mults: 1, status: 'optimal' });
  assert.deepEqual(await exactChain(chain(nodes, [2, 3, 4], { budget: 10, mults: 2, stage: { 2: 0, 3: 0, 4: 1 } }), solver), { latency: 2, bits: 32, mults: 2, status: 'optimal' });
  assert.deepEqual(await exactChain(chain(nodes, [2, 3, 4], { budget: 10 }), solver), { latency: 1, bits: 0, mults: 3, status: 'optimal' });
  assert.equal(chainCheck(chain(nodes, [2, 3, 4], { budget: 10, mults: 1, stage: { 2: 0, 3: 0, 4: 1 } }), chain(nodes, [2, 3, 4]).stage && new Map([[2, 0], [3, 0], [4, 1]])), '2 multiplications in a cycle');
  assert.deepEqual(chainCost(chain(nodes, [2, 3, 4], { stage: late }), new Map(Object.entries(late).map(([k, v]) => [Number(k), v]))), { latency: 3, bits: 64, mults: 1 });
});

test('#6625 one block, the multiplication on the long path first: the list scheduler\'s order (the other first) takes 4 cycles, the optimum 3', async () => {
  // (b = 0 * 1 and a = 0 * 1 multiplications of 3 ns; c = a + 1, e = c + 1 additions of 4 ns; 5 ns: a | c | e on the path)
  const nodes = [leaf(0), leaf(1), op(2, 3, [0, 1], { mul: true }), op(3, 3, [0, 1], { mul: true }), op(4, 4, [3, 1]), op(5, 4, [4, 1])];
  const heur = { 2: 0, 3: 1, 4: 2, 5: 3 };
  const inst = chain(nodes, [2, 5], { mults: 1, stage: heur });
  assert.equal(chainCheck(inst, inst.stage), null);
  assert.deepEqual(chainCost(inst, inst.stage), { latency: 4, bits: 96, mults: 1 });
  const r = await exactChain(inst, solver);
  assert.deepEqual([r.latency, r.mults, r.status], [3, 1, 'optimal']);
  // (at the heuristic's 4 cycles, b, a, c, e one after the other hold 3 values; nothing better: e is the root, b too)
  assert.equal(r.bits, 64);
});

test('#6625 operands held (#2273): a multiplication a cycle after its operands and never in the first', async () => {
  const nodes = [leaf(0), leaf(1), op(2, 1, [0, 1]), op(3, 3, [2, 1], { mul: true })];
  const inst = chain(nodes, [3], { budget: 10, mults: 1, held: true, stage: { 2: 0, 3: 1 } });
  assert.equal(chainCheck(inst, inst.stage), null);
  assert.equal(chainCheck(inst, new Map([[2, 1], [3, 1]])), '3 before its operand 2 is held');
  assert.equal(chainCheck(chain([leaf(0), op(1, 3, [0, 0], { mul: true })], [1], { held: true }), new Map([[1, 0]])), '1 in the first cycle, its operands held');
  assert.deepEqual(await exactChain(inst, solver), { latency: 2, bits: 32, mults: 1, status: 'optimal' });
});

// (every schedule of a small graph within a horizon: the optima by enumeration, an independent reference)
function enumerate(inst, horizon) {
  const ops = inst.nodes.filter((n) => n.args.length);
  let best = null;
  const stage = new Map();
  const go = (k) => {
    if (k === ops.length) {
      if (chainCheck(inst, stage)) return;
      const c = chainCost(inst, stage);
      best = best ? { latency: Math.min(best.latency, c.latency), all: [...best.all, c] } : { latency: c.latency, all: [c] };
      return;
    }
    for (let c = 0; c < horizon; c++) { stage.set(ops[k].id, c); go(k + 1); }
  };
  go(0);
  return best;
}
const rand = (seed) => () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);

test('#6625 small random graphs: the exact latency, bits and multiplications those of every schedule enumerated', async () => {
  const r = rand(6625);
  for (let k = 0; k < 40; k++) {
    const nodes = [leaf(0, 8), leaf(1, 16)];
    const n = 2 + Math.floor(r() * 4);
    for (let i = 2; i < 2 + n; i++) {
      const a = Math.floor(r() * i), b = Math.floor(r() * i);
      nodes.push(op(i, [0, 1, 2, 3, 4, 6][Math.floor(r() * 6)], [...new Set([a, b])], { mul: r() < 0.4, w: 1 + Math.floor(r() * 20) }));
    }
    const ids = nodes.slice(2).map((x) => x.id), used = new Set(nodes.flatMap((x) => x.args));
    const roots = ids.filter((i) => !used.has(i) || r() < 0.3);
    const mults = r() < 0.5 ? 1 : null, held = mults != null && r() < 0.3;
    const base = chain(nodes, roots, { budget: 5, mults, held });
    const all = enumerate(base, n + 2);
    // (the heuristic's latency: any schedule of the most cycles one less than the optimum's... the worst found, a feasible one)
    const worst = all.all.reduce((m, c) => (c.latency > m ? c.latency : m), 0);
    const at = Math.min(worst, all.latency + 1);
    const stage = new Map();
    // (a schedule of that latency, the "heuristic's": the first enumerated)
    const ops = nodes.filter((x) => x.args.length);
    const find = (j) => {
      if (j === ops.length) return !chainCheck(base, stage) && chainCost(base, stage).latency === at;
      for (let c = 0; c < at; c++) { stage.set(ops[j].id, c); if (find(j + 1)) return true; }
      return false;
    };
    assert.ok(find(0), `graph ${k}`);
    const e = await exactChain({ ...base, stage }, solver);
    const atL = all.all.filter((c) => c.latency === at);
    assert.deepEqual(e, { latency: all.latency, bits: Math.min(...atL.map((c) => c.bits)), mults: Math.min(...atL.map((c) => c.mults)), status: 'optimal' }, `graph ${k}: ${JSON.stringify(nodes)} roots ${roots} mults ${mults} held ${held}`);
  }
});

// (a pipeline's problem by hand: nodes with kinds, accesses, variables)
const mop = (id, d, args, w = 32) => ({ id, d, args, w, kind: 'op' });
const mleaf = (id, kind = 'reg') => ({ id, d: 0, args: [], w: 32, kind });
const modulo = (o) => ({ budget: 7.3, accesses: [], flags: {}, meet: [], exit: null, together: [], pinned: [], regs: [], minII: 1, ...o });

test('#6625 a pipeline\'s accumulation acc += x * y: II 1, the addition a stage after the multiplication, 2 stages', async () => {
  // (1 acc, 2 x, 3 y variables; 4 = x * y 6 ns, 5 = acc + 4 3 ns: over 7.3 ns together)
  const inst = modulo({ nodes: [mleaf(1), mleaf(2), mleaf(3), mop(4, 6, [2, 3]), mop(5, 3, [1, 4])], regs: [{ id: 1, next: 5, own: false, free: false }],
    heuristic: { ii: 1, depth: 2, stage: new Map([[4, 0], [5, 1]]), opStage: [], written: new Map([[1, 1]]) } });
  assert.deepEqual(await exactModulo(inst, solver), { ii: 1, depth: 2, status: 'optimal', fits: true });
  // (acc's next value a chain of two additions of 6 ns: its write 1 stage after its read at the earliest, II 2)
  const two = modulo({ nodes: [mleaf(1), mleaf(2), mop(4, 6, [1, 2]), mop(5, 6, [4, 2])], regs: [{ id: 1, next: 5, own: false, free: false }],
    heuristic: { ii: 3, depth: 2, stage: new Map([[4, 0], [5, 1]]), opStage: [], written: new Map([[1, 1]]) } });
  assert.deepEqual(await exactModulo(two, solver), { ii: 2, depth: 2, status: 'optimal', fits: true });
});

test('#6625 a pipeline\'s memory: two reads on one port take II 2; another iteration\'s read after this one\'s write bounds the II; the same index frees it', async () => {
  // (a[i] + a[i + 1]: 1, 2 addresses (inputs), 10, 11 their values, 12 their sum)
  const reads = (o = {}) => modulo({ nodes: [mleaf(1), mleaf(2), mleaf(10, 'q'), mleaf(11, 'q'), mop(12, 2, [10, 11])],
    accesses: [{ port: 'a', mem: 'a', write: false, stream: false, roots: [1], q: [10] }, { port: 'a', mem: 'a', write: false, stream: false, roots: [2], q: [11] }],
    flags: { a: { intraWar: false, intraRaw: false } }, minII: 2, heuristic: { ii: 2, depth: 3, stage: new Map([[10, 1], [11, 2], [12, 2]]), opStage: [0, 1], written: new Map() }, ...o });
  assert.deepEqual(await exactModulo(reads(), solver), { ii: 2, depth: 3, status: 'optimal', fits: true });
  // (b[j] = b[k] + 1: the read at 0, its value at 1, the write at 1; another iteration's read before it: II 2, unless the same
  // index or a DEPENDENCE says it false)
  const rmw = (o = {}) => modulo({ nodes: [mleaf(1), mleaf(2), mleaf(10, 'q'), mop(12, 2, [10])],
    accesses: [{ port: 'b', mem: 'b', write: false, stream: false, roots: [1], q: [10] }, { port: 'b#1', mem: 'b', write: true, stream: false, roots: [2, 12], q: [] }],
    flags: { b: { intraWar: false, intraRaw: false } }, meet: [[0, 1, 0, 1], [1, 0, 1, 1]], heuristic: { ii: 2, depth: 2, stage: new Map([[10, 1], [12, 1]]), opStage: [0, 1], written: new Map() }, ...o });
  assert.deepEqual(await exactModulo(rmw(), solver), { ii: 2, depth: 2, status: 'optimal', fits: true });
  assert.deepEqual(await exactModulo(rmw({ meet: [] }), solver), { ii: 1, depth: 2, status: 'optimal', fits: true });
  assert.deepEqual(await exactModulo(rmw({ meet: [[0, 1, 0, 1], [1, 0, 1, 2]] }), solver), { ii: 1, depth: 2, status: 'optimal', fits: true });
});

test('#6625 a pipeline\'s exit known late: the next iteration waits for it, unless its writes come after it (squashed); a stricter model said (mismatch)', async () => {
  // (1 i, 4 = i + 1 (6 ns), 5 = 4 < n (6 ns): the exit a stage later; i written at 0 before it: II 2)
  const base = (o = {}) => modulo({ nodes: [mleaf(1), mleaf(2), mop(4, 6, [1]), mop(5, 6, [4, 2])], exit: 5, regs: [{ id: 1, next: 4, own: false, free: false }],
    heuristic: { ii: 2, depth: 2, stage: new Map([[4, 0], [5, 1]]), opStage: [], written: new Map([[1, 0]]) }, ...o });
  assert.deepEqual(await exactModulo(base(), solver), { ii: 2, depth: 2, status: 'optimal', fits: true });
  // (i the loop's own, as Vitis HLS speculates: II 1)
  assert.deepEqual(await exactModulo(base({ regs: [{ id: 1, next: 4, own: true, free: false }] }), solver), { ii: 1, depth: 2, status: 'optimal', fits: true });
  // (a heuristic's II below what the model allows: no II up to it works, its plan no solution)
  assert.deepEqual(await exactModulo(base({ heuristic: { ii: 1, depth: 2, stage: new Map([[4, 0], [5, 1]]), opStage: [], written: new Map([[1, 0]]) } }), solver),
    { ii: null, depth: null, status: 'mismatch', fits: false });
});

// (the kernels' warnings: the biquad's II raised by its feedback, y1 read before written, not its shift register's x1, #6999)
const WARNINGS = { 'biquad.c': ["warning: 5: #pragma HLS PIPELINE II=1: II=2 made (a dependence at this clock: the next iteration reads 'y1' before this one has written it)"] };
// (with one block: the diffeq's by 3 and by the step, of few bits, a block each in Yosys, #9882)
const OVER = { 'diffeq.c': ["warning: 4: 'diffeq' takes about 5 multiplier blocks in the Silinx toolchain, by an estimate; the device has 1"],
  'biquad.c': ["warning: 3: 'biquad' takes about 15 multiplier blocks in the Silinx toolchain, by an estimate; the device has 1: a pipelined loop's multiplications each have their own (#pragma HLS PIPELINE off in it shares them)", ...WARNINGS['biquad.c']] };
const KERNELS = new URL('./hls-ilp/', import.meta.url);
const kernel = (f) => fs.readFileSync(new URL(f, KERNELS), 'utf8');

test('#6625 the observer changes nothing the HLS makes: the same HDL and warnings with it as without, in VHDL and in Verilog', () => {
  for (const f of ['diffeq.c', 'biquad.c', 'fir8.c']) for (const lang of ['vhdl', 'verilog']) for (const mults of [null, 1]) {
    const o = { file: f, top: f.replace(/\.c$/, ''), lang, ...(mults ? { mults } : {}) };
    const a = cToHdl(kernel(f), o), seen = [];
    const b = cToHdl(kernel(f), { ...o, observe: (x) => seen.push(x.kind) });
    assert.deepEqual([b.ok, b.hdl, b.diagnostics], [a.ok, a.hdl, a.diagnostics], `${f} ${lang} ${mults}`);
    assert.deepEqual([a.ok, a.diagnostics.map((d) => `${d.severity}: ${d.line}: ${d.message}`)], [true, (mults && OVER[f]) || WARNINGS[f] || []], `${f} ${lang} ${mults}`);
    assert.equal(seen[0], 'machine');
  }
});

test('#6625 no limit of blocks: the heuristic\'s latency the model\'s earliest, each operation between its earliest and its latest cycle at it (#6996: moved later for fewer bits held; each state read when observed: the graph changes after)', () => {
  const popcount = fs.readFileSync(new URL('../test-designs/popcount/src/popcount.c', import.meta.url), 'utf8');
  let states = 0;
  for (const [src, o] of [[popcount, { file: 'popcount.c' }], [kernel('horner.c'), { file: 'horner.c', top: 'horner' }], [kernel('diffeq.c'), { file: 'diffeq.c', top: 'diffeq' }]]) {
    for (const clock of [10, 5]) {
      for (const s of observed(src, { ...o, clock }).schedules.filter((x) => x.kind === 'chain')) {
        const { asap } = chainBounds(s.instance), latency = Math.max(1, ...[...asap.values()].map((c) => c + 1));
        const { alap } = chainBounds(s.instance, latency);
        assert.equal(chainCost(s.instance, s.instance.stage).latency, latency, `${o.file} at ${clock} ns, state ${s.state}`);
        for (const [id, c] of asap) assert.ok(s.instance.stage.get(id) >= c && s.instance.stage.get(id) <= alap.get(id), `${o.file} at ${clock} ns, state ${s.state}, node ${id}`);
        states += Math.max(...s.instance.stage.values()) > 0 ? 1 : 0;
      }
    }
  }
  assert.ok(states >= 6, `${states} states of several cycles`);
});

test('#6625 the classic kernels: the heuristic\'s schedules solutions of the model, the optima no worse (ours, its branches limited: some bits\' unproved)', async () => {
  const small = bbSolver({ maxNodes: 50000 }), got = {};
  for (const f of fs.readdirSync(KERNELS).filter((x) => x.endsWith('.c')).sort()) {
    for (const mults of [null, 1]) {
      const o = observed(kernel(f), { file: f, top: f.replace(/\.c$/, ''), clock: 10, ...(mults ? { mults } : {}) });
      assert.equal(o.errors, 0, f);
      const rows = await measure(o.schedules, small);
      const at = (x, y) => (x == null ? '?' : `${y}/${x}`);
      for (const r of rows) {
        assert.ok(['optimal', 'limit'].includes(r.opt.status), `${f} ${mults}`);
        if (r.kind === 'chain') {
          assert.equal(r.why, null, `${f} ${mults} state ${r.state}`);
          for (const k of ['latency', 'bits', 'mults']) assert.ok(r.opt[k] == null || r.opt[k] <= r.heur[k], `${f} ${mults} state ${r.state} ${k}`);
        } else {
          assert.equal(r.opt.fits, true, `${f} ${mults} pipeline`);
          assert.ok(r.opt.ii <= r.heur.ii && (r.opt.ii < r.heur.ii || r.opt.depth <= r.heur.depth), `${f} ${mults} pipeline`);
        }
      }
      got[`${f} ${mults ?? '-'}`] = rows.filter((r) => r.kind === 'modulo' || !r.opt.trivial)
        .map((r) => (r.kind === 'chain' ? `L${at(r.opt.latency, r.heur.latency)} B${at(r.opt.bits, r.heur.bits)} M${at(r.opt.mults, r.heur.mults)}` : `II${r.heur.ii}/${r.opt.ii} D${r.heur.depth}/${r.opt.depth}`)).join(' ');
    }
  }
  assert.deepEqual(got, EXPECTED);
  assert.match(summary([{ clock: 10, mults: 1, designs: [{ name: 'k', rows: [] }] }]), /\| 10 ns \| 1 \| 0 \(0\) \|[^]*Gaps[^]*- none/);
});

// (the heuristic's / the optimum's at 10 ns, ? where ours stopped at its limit: L latency, B registers' bits, M
// multiplications a cycle; II and D a pipeline's. #6996: fir8 with one block 34 cycles (35 before), its path through the
// shared block's multiplexers within the clock once its operations are placed late, its operands then not held; #6998:
// diffeq with one block 17 cycles (18 before), the block to the multiplication on the longest path first)
const EXPECTED = {
  'biquad.c -': 'II2/2 D4/4', 'biquad.c 1': 'II2/2 D4/4',
  'diffeq.c -': 'L5/5 B? M8/4', 'diffeq.c 1': 'L17/17 B? M1/1',
  'diffeq_pipe.c -': 'II3/3 D4/4', 'diffeq_pipe.c 1': 'II3/3 D4/4',
  'fir16_pipe.c -': 'II1/1 D3/3', 'fir16_pipe.c 1': 'II1/1 D3/3',
  'fir8.c -': 'L3/3 B? M32/32', 'fir8.c 1': 'L34/34 B? M1/1',
  'horner.c -': 'L14/14 B1142/1124 M4/4', 'horner.c 1': 'L? B? M?',
};

test('#6625 HiGHS (the npm package highs, WebAssembly) and ours the same optima: the random graphs\' and the hand-made pipelines\'', async () => {
  const highs = await highsSolver({ timeLimit: 60 });
  const r = rand(6625);
  for (let k = 0; k < 40; k++) {
    const nodes = [leaf(0, 8), leaf(1, 16)];
    const n = 2 + Math.floor(r() * 6);
    for (let i = 2; i < 2 + n; i++) nodes.push(op(i, [0, 1, 2, 3, 4, 6][Math.floor(r() * 6)], [...new Set([Math.floor(r() * i), Math.floor(r() * i)])], { mul: r() < 0.4, w: 1 + Math.floor(r() * 20) }));
    const used = new Set(nodes.flatMap((x) => x.args));
    const inst = chain(nodes, nodes.slice(2).map((x) => x.id).filter((i) => !used.has(i)), { budget: 5, mults: r() < 0.5 ? 1 : null });
    // (the "heuristic's": each operation a cycle of its own, in the graph's order, a schedule always)
    inst.stage = new Map(nodes.slice(2).map((x, c) => [x.id, c]));
    assert.equal(chainCheck(inst, inst.stage), null);
    assert.deepEqual(await exactChain(inst, highs), await exactChain(inst, solver), `graph ${k}`);
  }
  const acc = modulo({ nodes: [mleaf(1), mleaf(2), mleaf(3), mop(4, 6, [2, 3]), mop(5, 3, [1, 4])], regs: [{ id: 1, next: 5, own: false, free: false }],
    heuristic: { ii: 1, depth: 2, stage: new Map([[4, 0], [5, 1]]), opStage: [], written: new Map([[1, 1]]) } });
  assert.deepEqual(await exactModulo(acc, highs), await exactModulo(acc, solver));
  // (Horner's rule with two blocks at 10 ns: 28 cycles, 22 suffice in the model, which leaves out the multiplexers of the
  // held operands' registers: with them within the clock, 28, #6998)
  const [h] = observed(kernel('horner.c'), { file: 'horner.c', top: 'horner', clock: 10, mults: 2 }).schedules;
  assert.deepEqual([h.held, chainCost(h.instance, h.instance.stage).latency, (await exactChain(h.instance, highs)).latency], [true, 28, 22]);
});
