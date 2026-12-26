// Constrained-random values (#8689, core/rand.js, core/rand-parse.js, packages/silinx-hdl/src/rand-solve.js): the seeded generator, the
// constraints' syntax (SystemVerilog's subset) and the solver, with SystemVerilog's meaning: every constraint met; the
// solutions uniform, a dist's values as their weights, solve … before …, randc's cycles, checked against counts made
// by hand over many draws (a chi-square test, its bound at p = 0.001); the same seed the same values; the messages of
// constraints that cannot be met; the simulator's seed for $random / $urandom.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rng, domainOf, randomizer } from '../core/rand.js';
import { parseConstraints } from '../core/rand-parse.js';
import { compile, elaborate } from '../core/compile.js';
import { Simulator } from '../core/simulator.js';

const draws = (r, n, key) => Array.from({ length: n }, () => { const m = r.next(); return key(m); });
const tally = (xs) => xs.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map());
// (chi-square of counts against expected probabilities)
const chi2 = (counts, expected, n) => [...expected].reduce((s, [k, p]) => s + ((counts.get(k) ?? 0) - n * p) ** 2 / (n * p), 0);

test('#8689 the generator: the same seed and stream, the same words; another seed or stream, others; below and pick in range', () => {
  const w = (seed, stream) => { const r = rng(seed, stream); return Array.from({ length: 4 }, () => r.word()); };
  assert.deepEqual(w(7, 'a'), w(7, 'a'));
  assert.notDeepEqual(w(7, 'a'), w(8, 'a'));
  assert.notDeepEqual(w(7, 'a'), w(7, 'b'));
  assert.ok(w(0, '').some(x => x !== 0));
  const r = rng(1);
  const below = draws({ next: () => r.below(6n) }, 6000, x => x);
  assert.ok(below.every(x => x >= 0n && x < 6n));
  assert.ok(chi2(tally(below), new Map([0n, 1n, 2n, 3n, 4n, 5n].map(k => [k, 1 / 6])), 6000) < 20.5);   // (df 5)
  const big = rng(2).below(1n << 70n);
  assert.ok(big >= 0n && big < 1n << 70n);
  const picks = tally(Array.from({ length: 4000 }, () => r.pick([1, 0, 3])));
  assert.equal(picks.get(1), undefined);
  assert.ok(chi2(picks, new Map([[0, 0.25], [2, 0.75]]), 4000) < 10.8);   // (df 1)
  assert.deepEqual(domainOf({ width: 4 }), [0n, 15n]);
  assert.deepEqual(domainOf({ width: 4, signed: true }), [-8n, 7n]);
});

test('#8689 the constraints\' syntax: SystemVerilog\'s subset as a tree, each constraint with its source; errors with their column', () => {
  const t = parseConstraints(`a inside {[0:15], 8'h20}; b != 0; // a comment
    op == 3 -> b < 8;  if (m) { a > b; } else a == 0;  a dist {0 := 1, [1:9] :/ 8};  solve op before b;  /* */ c == (a + 1) * 2 ? 1 : 'b0;`);
  assert.deepEqual(t.map(c => c.k), ['expr', 'expr', 'impl', 'if', 'dist', 'before', 'expr']);
  assert.deepEqual(t.map(c => c.src), ['a inside {[0:15], 8\'h20};', 'b != 0;', 'op == 3 -> b < 8;', 'if (m) { a > b; } else a == 0;',
    'a dist {0 := 1, [1:9] :/ 8};', 'solve op before b;', 'c == (a + 1) * 2 ? 1 : \'b0;']);
  assert.deepEqual(t[0].e.set.map(r => [r.lo.v, r.hi.v]), [[0n, 15n], [32n, 32n]]);
  assert.deepEqual(t[4].items.map(i => [i.lo.v, i.hi.v, i.w, i.each]), [[0n, 0n, 1n, true], [1n, 9n, 8n, false]]);
  assert.deepEqual([t[5].first, t[5].then], [['op'], ['b']]);
  assert.equal(t[6].e.k, 'cond');   // (?: the loosest)
  assert.deepEqual(parseConstraints('a + b * 2 == 10;')[0].e.a, { k: 'bin', op: '+', a: { k: 'id', name: 'a' }, b: { k: 'bin', op: '*', a: { k: 'id', name: 'b' }, b: { k: 'num', v: 2n } } });
  assert.deepEqual(parseConstraints(''), []);
  const err = (text) => assert.throws(() => parseConstraints(text), (e) => { err.msg = e.message; return true; }) || err.msg;
  assert.equal(err('a < 3'), "constraint: column 6: expected ';', found the end");
  assert.equal(err('a == 4\'bx1;'), "constraint: column 6: 4'bx1: a random value has no x or z");
  assert.equal(err('a dist {1 2};'), "constraint: column 11: expected ':=' or ':/'");
  assert.equal(err('a dist {1 = 2};'), "constraint: column 11: unexpected '='");
  assert.equal(err('a == 1;\n  b @ 2;'), "constraint: line 2, column 5: unexpected '@'");
  assert.equal(err('if (a) { b == 1;'), "constraint: column 17: expected '}'");
});

test('#8689 exact: every constraint met, the solutions uniform; the same seed the same values, another seed others', () => {
  const vars = [{ name: 'a', width: 3 }, { name: 'b', width: 3 }];
  const r = randomizer({ vars, constraints: 'a < b; b != 5;', seed: 11 });
  assert.equal(r.solved, 'exact');
  const xs = draws(r, 6000, m => `${m.get('a')},${m.get('b')}`);
  // (by hand: a < b over 0..7 is 28 pairs, those with b = 5 (a 0..4) are 5: 23 solutions)
  const sols = [];
  for (let b = 0; b < 8; b++) for (let a = 0; a < b; a++) if (b !== 5) sols.push(`${a},${b}`);
  assert.equal(sols.length, 23);
  const counts = tally(xs);
  assert.deepEqual([...counts.keys()].sort(), sols.slice().sort());
  assert.ok(chi2(counts, new Map(sols.map(s => [s, 1 / 23])), 6000) < 49.7);   // (df 22)
  const again = randomizer({ vars, constraints: 'a < b; b != 5;', seed: 11 });
  assert.deepEqual(draws(again, 50, m => `${m.get('a')},${m.get('b')}`), xs.slice(0, 50));
  const other = randomizer({ vars, constraints: 'a < b; b != 5;', seed: 12 });
  assert.notDeepEqual(draws(other, 50, m => `${m.get('a')},${m.get('b')}`), xs.slice(0, 50));
});

test('#8689 dist: := weighs each value of a range, :/ shares the weight among them; implication and if-else', () => {
  // (op: 0 weight 1, 1..3 weight 3 shared (1 each): uniform; x: 0 weight 2, 1..3 weight 2 each: 2/8, 2/8, 2/8, 2/8 …)
  const r = randomizer({ vars: [{ name: 'op', width: 2 }, { name: 'x', width: 2 }], constraints: 'op dist {0 := 1, [1:3] :/ 3}; x dist {0 := 6, [1:3] := 2};', seed: 4 });
  const ops = tally(draws(r, 8000, m => m.get('op'))), r2 = randomizer({ vars: [{ name: 'x', width: 2 }], constraints: 'x dist {0 := 6, [1:3] := 2};', seed: 4 });
  assert.ok(chi2(ops, new Map([0n, 1n, 2n, 3n].map(k => [k, 0.25])), 8000) < 16.3);   // (df 3)
  const xs = tally(draws(r2, 8000, m => m.get('x')));
  assert.ok(chi2(xs, new Map([[0n, 0.5], [1n, 1 / 6], [2n, 1 / 6], [3n, 1 / 6]]), 8000) < 16.3);
  // (a two-variable group: the dist's weight times each solution's; implication; if-else)
  const g = randomizer({ vars: [{ name: 'm', width: 1 }, { name: 'd', width: 3 }], constraints: 'm -> d == 0; if (!m) d > 3; else d < 2; m dist {1 := 3, 0 := 1};', seed: 9 });
  assert.equal(g.solved, 'exact');
  const ms = draws(g, 4000, m => `${m.get('m')},${m.get('d')}`);
  // (solutions: m=1 d=0 weight 3; m=0 d=4..7 weight 1 each: 3/7 and 1/7 each)
  const counts = tally(ms);
  assert.deepEqual([...counts.keys()].sort(), ['0,4', '0,5', '0,6', '0,7', '1,0']);
  assert.ok(chi2(counts, new Map([['1,0', 3 / 7], ['0,4', 1 / 7], ['0,5', 1 / 7], ['0,6', 1 / 7], ['0,7', 1 / 7]]), 4000) < 18.5);   // (df 4)
});

test('#8689 solve … before …: the first variable\'s values equally likely, then the others; randc: each value once per cycle', () => {
  // (m -> d == 0: m = 1 has one solution, m = 0 has 256: without the order m is 1 once in 257 draws, with it once in two)
  const vars = [{ name: 'm', width: 1 }, { name: 'd', width: 8 }];
  const ones = (cons) => draws(randomizer({ vars, constraints: cons, seed: 5 }), 4000, m => m.get('m')).filter(x => x === 1n).length;
  const free = ones('m -> d == 0;'), ordered = ones('m -> d == 0; solve m before d;');
  assert.ok(free < 40, `${free}`);
  assert.ok(Math.abs(ordered - 2000) < 150, `${ordered}`);
  const c = randomizer({ vars: [{ name: 'c', width: 3, cyclic: true }], seed: 3 });
  const seq = draws(c, 24, m => Number(m.get('c')));
  for (let i = 0; i < 24; i += 8) assert.deepEqual(seq.slice(i, i + 8).sort(), [0, 1, 2, 3, 4, 5, 6, 7]);
  assert.notDeepEqual(seq.slice(0, 8), seq.slice(8, 16));
  // (randc under a constraint: a cycle over the values it may take)
  const k = randomizer({ vars: [{ name: 'k', width: 4, cyclic: true }, { name: 'j', width: 2 }], constraints: 'k < 6; j == k % 4;', seed: 1 });
  const ks = draws(k, 12, m => { assert.equal(m.get('j'), m.get('k') % 4n); return Number(m.get('k')); });
  assert.deepEqual(ks.slice(0, 6).sort(), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(ks.slice(6).sort(), [0, 1, 2, 3, 4, 5]);
});

test('#8825 solve … before …: a first variable with a dist of its own drawn by its weights, not uniformly', () => {
  const r = randomizer({ vars: [{ name: 'm', width: 2 }, { name: 'v', width: 4 }], constraints: 'm dist { 0 := 1, [1:2] :/ 2, 3 := 5 }; m == 0 -> v == 0; solve m before v;', seed: 5 });
  const n = [0, 0, 0, 0], N = 4000;
  for (let i = 0; i < N; i++) { const x = r.next(); n[Number(x.get('m'))]++; if (x.get('m') === 0n) assert.equal(x.get('v'), 0n); }
  // (weights 1, 1, 1, 5 of 8; within 5 standard deviations: uniform's 1000 each is far outside)
  [1 / 8, 1 / 8, 1 / 8, 5 / 8].forEach((p, i) => assert.ok(Math.abs(n[i] - N * p) < 5 * Math.sqrt(N * p * (1 - p)), `m = ${i}: ${n[i]} of ${N}`));
});

test('#8827 inside on a wide variable: its values from the set, each as likely; an empty one a conflict', () => {
  const r = randomizer({ vars: [{ name: 'a', width: 32, signed: true }], constraints: 'a inside {[40:41], 1000}; a != 1000;', seed: 3 });
  const seen = new Set();
  for (let i = 0; i < 50; i++) seen.add(r.next().get('a'));
  assert.deepEqual([...seen].sort(), [40n, 41n]);
  assert.throws(() => randomizer({ vars: [{ name: 'a', width: 32 }], constraints: 'a inside {5}; a > 6;' }).next(), /a: "a inside \{5\};", "a > 6;" cannot all be met/);
});

test('#8689 search: a large group\'s values found through its relations; groups apart drawn from streams of their own', () => {
  const r = randomizer({ vars: [{ name: 'a', width: 32 }, { name: 'b', width: 32 }, { name: 's', width: 16, signed: true }], constraints: 'a + b == 1000; a > 990; s < -100;', seed: 2 });
  assert.equal(r.solved, 'search');
  for (const m of draws(r, 200, m => m)) {
    assert.equal(m.get('a') + m.get('b'), 1000n);
    assert.ok(m.get('a') > 990n && m.get('s') < -100n && m.get('s') >= -32768n);
  }
  // (a constraint added on b: a's values as before, its group apart)
  const as = (cons) => draws(randomizer({ vars: [{ name: 'a', width: 8 }, { name: 'b', width: 8 }], constraints: cons, seed: 3 }), 30, m => m.get('a'));
  assert.deepEqual(as('a < 100;'), as('a < 100; b > 7;'));
  assert.equal(randomizer({ vars: [{ name: 'x', width: 64 }], seed: 1 }).solved, 'exact');
});

test('#8689 constraints that cannot be met, unknown names, a dist inside a condition, a randc too wide: their messages', () => {
  const msg = (spec) => { try { randomizer(spec).next(); } catch (e) { return e.message; } return 'no error'; };
  const v4 = [{ name: 'a', width: 4 }, { name: 'b', width: 4 }];
  assert.equal(msg({ vars: v4, constraints: 'a > b; a != 3; b > a;' }), 'constraint: a, b: "a > b;", "b > a;" cannot all be met');
  assert.equal(msg({ vars: v4, constraints: 'a > 10; b == 1; a < 5;' }), 'constraint: a: "a > 10;", "a < 5;" cannot all be met');
  assert.equal(msg({ vars: v4, constraints: 'a < c;' }), 'constraint: unknown variable \'c\' in "a < c;"');
  assert.equal(msg({ vars: v4, constraints: '1 > 2;' }), 'constraint: "1 > 2;" is never met');
  assert.equal(msg({ vars: v4, constraints: 'b == 1 -> a dist {1 := 1};' }), 'constraint: a dist is a constraint of its own, not inside if or -> ("b == 1 -> a dist {1 := 1};")');
  assert.equal(msg({ vars: [{ name: 'w', width: 17, cyclic: true }] }), 'randc w: at most 16 bits (17)');
  assert.equal(msg({ vars: [{ name: 'a', width: 32 }, { name: 'b', width: 32 }], constraints: 'a * b == 7919 * 7907; a > 1; b > 1;' }),
    'constraint: no values of a, b found that meet "a * b == 7919 * 7907;", "a > 1;", "b > 1;" (200 attempts: they may conflict)');
  // (a division by 0 meets no constraint)
  assert.equal(msg({ vars: [{ name: 'a', width: 2 }, { name: 'b', width: 2 }], constraints: 'a / b == 1; a == 0;' }), 'constraint: a, b: "a / b == 1;", "a == 0;" cannot all be met');
});

test('#8689 the simulator\'s seed: $urandom and $random without a seed variable from the run\'s seed, the old one by default', () => {
  const files = [{ path: 'tb.v', text: 'module tb; integer i; initial begin for (i = 0; i < 3; i = i + 1) $display("%0d %0d", $urandom, $random); end endmodule\n' }];
  const run = (opts) => {
    const design = elaborate(compile(files), 'tb'), sim = new Simulator(design, opts);
    sim.run();
    return sim.log.filter(l => /^-?\d+ -?\d+$/.test(l.text)).map(l => l.text);
  };
  const base = run({});
  assert.equal(base.length, 3);
  assert.deepEqual(run({ seed: 0x12345678 }), base);
  assert.deepEqual(run({ seed: 99 }), run({ seed: 99 }));
  assert.notDeepEqual(run({ seed: 99 }), base);
  const s = new Simulator(elaborate(compile(files), 'tb'), { seed: 99 });
  s.run();
  const first = s.log.map(l => l.text);
  s.reset();
  s.run();
  assert.deepEqual(s.log.map(l => l.text), first);   // (a restart: the same values again)
});
