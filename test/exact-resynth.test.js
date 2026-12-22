// Exact resynthesis of small windows (#7336, scripts/exact-resynth.mjs): a LUT netlist read and written, a window's
// function, the windows grown, CP-SAT's networks (OR-Tools, the research's: skipped when it is not installed) and the
// passes, on netlists whose optimum is known by hand, checked against the start by simulation; the large windows'
// don't-cares, the fewest LUTs and the proof of equivalence (#8180).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { careSet, exact, lutCount, miter, proveSame, readLuts, replace, resynth, sameOutputs, windowFunction, windows, writeLuts } from '../scripts/exact-resynth.mjs';

const hasOrTools = (() => { try { execFileSync('python3', ['-c', 'import ortools'], { stdio: 'ignore' }); return true; } catch { return false; } })();
const sat = { skip: !hasOrTools && 'OR-Tools not installed (pip install ortools)' };

/** y = a XOR b XOR c in three 2-LUTs, one wasted (t2 = NOT t1, y = t2 XNOR c): the optimum is two. */
const XOR3 = `.model top
.inputs a b c
.outputs y
.names a b t1
10 1
01 1
.names t1 t2
0 1
.names t2 c y
00 1
11 1
.end
`;

/** Two outputs sharing nothing they could: y = a AND b, z = c AND d (two LUTs, the optimum). */
const TWO = `.model top
.inputs a b c d
.outputs y z
.names a b y
11 1
.names c d z
11 1
.end
`;

test('a LUT netlist read and written back: the same function, constants and buffers not counted', () => {
  const net = readLuts(XOR3);
  assert.deepEqual([net.inputs, net.outputs, [...net.nodes.keys()]], [['a', 'b', 'c'], ['y'], ['t1', 't2', 'y']]);
  assert.deepEqual(net.nodes.get('t1').tt, [0, 1, 1, 0]);
  assert.deepEqual(net.nodes.get('y').tt, [1, 0, 0, 1]);
  assert.equal(lutCount(net), 3);
  assert.ok(sameOutputs(net, readLuts(writeLuts(net))));
  const k = readLuts('.model m\n.inputs a\n.outputs y z\n.names one\n1\n.names a y\n1 1\n.names a z\n0 1\n.end\n');
  assert.equal(lutCount(k), 1);   // (a constant and a buffer: neither a LUT)
  assert.throws(() => readLuts('.model m\n.inputs a\n.outputs y\n.names a y\n1 0\n.end\n'), /on-set/);
});

test('a window\'s function: its support, the outputs read outside it, their truth tables', () => {
  const net = readLuts(XOR3);
  const rd = new Map([['t1', ['t2']], ['t2', ['y']], ['y', []]]);
  const f = windowFunction(net, ['y', 't2', 't1'], rd);
  assert.deepEqual(f.support, ['c', 'a', 'b']);
  assert.deepEqual(f.outs, ['y']);
  assert.deepEqual(f.tts, [[0, 1, 1, 0, 1, 0, 0, 1]]);   // (c the low bit: XOR is symmetric)
  assert.deepEqual(windowFunction(net, ['t2'], rd).outs, ['t2']);
});

test('the windows: grown from each LUT by its neighbours, within the limits, never looping out and back', () => {
  const ws = windows(readLuts(XOR3), { luts: 3, support: 3, outputs: 1 });
  assert.ok(ws.some(w => w.members.length === 3 && w.outs.join() === 'y'));
  assert.ok(ws.every(w => w.support.length <= 3 && w.outs.length <= 1 && w.members.length >= 2));
  assert.deepEqual(windows(readLuts(XOR3), { luts: 3, support: 2, outputs: 1 }).filter(w => w.members.length === 3), []);
  assert.deepEqual(windows(readLuts(TWO), { luts: 2, support: 8, outputs: 1 }), []);   // (two outputs: over the limit)
});

test('CP-SAT: a window fits one LUT fewer, or is proved not to', sat, () => {
  const [ok, no] = exact([
    { support: ['a', 'b', 'c'], tts: [[0, 1, 1, 0, 1, 0, 0, 1]], members: [1, 2, 3] },
    { support: ['a', 'b', 'c'], tts: [[0, 1, 1, 0, 1, 0, 0, 1]], members: [1, 2] },
  ], 2, 10);
  assert.equal(ok.ok, true);
  assert.equal(ok.steps.length, 2);
  assert.deepEqual([no.ok, no.status], [false, 'INFEASIBLE']);
});

test('the passes: the wasted LUT removed, the circuit unchanged; an optimal netlist left as it is', sat, () => {
  const { net, counts } = resynth(readLuts(XOR3), { k: 2, luts: 3, support: 3, outputs: 1, seconds: 10 });
  assert.deepEqual(counts, [3, 2]);
  assert.ok(sameOutputs(readLuts(XOR3), net));
  assert.deepEqual(resynth(readLuts(TWO), { k: 2, luts: 2, support: 4, outputs: 2, seconds: 10 }).counts, [2]);
});

test('a replacement keeps every output\'s name, a buffer when two outputs are one step', () => {
  const net = readLuts(XOR3);
  replace(net, [{ w: { members: ['y', 't2', 't1'], support: ['c', 'a', 'b'], outs: ['y'] },
    sol: { steps: [{ ins: [1, 2], tt: [0, 1, 1, 0] }, { ins: [0, 3], tt: [0, 1, 1, 0] }], outs: [1] } }]);
  assert.equal(lutCount(net), 2);
  assert.ok(sameOutputs(readLuts(XOR3), net));
  const two = readLuts('.model m\n.inputs a b\n.outputs y z\n.names a b y\n11 1\n.names a b z\n11 1\n.end\n');
  replace(two, [{ w: { members: ['y', 'z'], support: ['a', 'b'], outs: ['y', 'z'] }, sol: { steps: [{ ins: [0, 1], tt: [0, 0, 0, 1] }], outs: [0, 0] } }]);
  assert.equal(lutCount(two), 1);
  assert.deepEqual(two.nodes.get('z'), { ins: ['y'], tt: [0, 1] });
});

test('a changed circuit is caught by the simulation', () => {
  const net = readLuts(XOR3), bad = readLuts(XOR3);
  bad.nodes.get('y').tt = [0, 1, 1, 0];
  assert.equal(sameOutputs(net, bad), false);
});

test('#7472 regression: the first mapping runs under a time limit, a flow that passes it skipped', async () => {
  const { yosys } = await import('../scripts/collapse-cone.mjs');
  assert.equal(await yosys(XOR3, 'opt; write_blif out.blif', 0.001), null);
  const f = await yosys(XOR3, 'write_blif out.blif', 120);
  assert.ok(sameOutputs(readLuts(XOR3), readLuts(new TextDecoder().decode(f['out.blif']))));
});

/** u = a AND b, v = a OR b: (u, v) = (1, 0) never occurs, a satisfiability don't-care of any window reading both. */
const CORR = `.model top
.inputs a b c
.outputs y
.names a b u
11 1
.names a b v
1- 1
-1 1
.names u v c y
010 1
111 1
.end
`;

test('#8180: a window\'s care set, the support\'s patterns that occur; none when every one does or the cone is too wide', () => {
  const net = readLuts(CORR);
  assert.deepEqual(careSet(net, ['u', 'v']), [0, 2, 3], '(u, v) = (1, 0) never occurs');
  assert.equal(careSet(net, ['u', 'c']), null, 'every pattern occurs');
  assert.equal(careSet(net, ['u', 'v'], 1), null, 'two primary inputs, more than the limit');
  assert.deepEqual(careSet(net, ['a']), null);
});

test('#8180: don\'t-cares let a function fit fewer LUTs, the fewest searched', sat, () => {
  // (x AND y AND z needs two 2-LUTs; where z is 1, the care set, x AND y one)
  const and3 = [[0, 0, 0, 0, 0, 0, 0, 1]];
  const [plain, dc] = exact([
    { support: ['x', 'y', 'z'], tts: and3, members: ['p', 'q'] },
    { support: ['x', 'y', 'z'], tts: and3, members: ['p', 'q'], care: [4, 5, 6, 7] },
  ], 2, 5);
  assert.equal(plain.ok, false, 'no single 2-LUT without don\'t-cares');
  assert.equal(dc.ok, true);
  assert.equal(dc.steps.length, 1);
  // (three 2-LUTs of XOR3 in 3-LUTs: one fewer asked, the fewest found, one)
  const net = readLuts(XOR3), w = windows(net, { luts: 3, support: 3, outputs: 1, largest: true }).find(x => x.members.length === 3);
  const [f] = exact([{ ...w, fewest: true }], 3, 5);
  assert.equal(f.steps.length, 1);
});

test('#8180: the largest window of each root only', () => {
  const net = readLuts(XOR3);
  const all = windows(net, { luts: 3, support: 3, outputs: 1 }), big = windows(net, { luts: 3, support: 3, outputs: 1, largest: true });
  assert.ok(all.length > big.length);
  for (const w of big) assert.ok(!big.some(x => x !== w && x.members[0] === w.members[0]), 'one per root');
});

test('#8180: the miter proves an optimised netlist equal and catches a changed one', { timeout: 300_000 }, async () => {
  const a = readLuts(XOR3), b = readLuts(XOR3);
  b.nodes = new Map([['y', { ins: ['a', 'b', 'c'], tt: [0, 1, 1, 0, 1, 0, 0, 1] }]]);
  const m = miter(a, b);
  assert.deepEqual(m.outputs, ['miter']);
  assert.ok(sameOutputs(a, b));
  assert.equal(await proveSame(a, b), 'proved');
  const c = readLuts(XOR3);
  c.nodes = new Map([['y', { ins: ['a', 'b', 'c'], tt: [0, 1, 1, 0, 1, 0, 0, 0] }]]);
  assert.equal(await proveSame(a, c), 'different');
});

test('#8180: resynthesis with don\'t-cares keeps the circuit, proved', { ...sat, timeout: 300_000 }, async () => {
  const net = readLuts(CORR);
  const r = resynth(net, { k: 3, luts: 3, support: 3, outputs: 1, dc: 16, fewest: true, largest: true, seconds: 5 });
  assert.ok(r.counts.at(-1) <= r.counts[0]);
  assert.equal(await proveSame(net, r.net), 'proved');
});

test('a 30,000-deep netlist: its windows, care sets and simulation overflow no recursion, and the time limit stops the search', () => {
  const nodes = new Map();
  for (let i = 0; i < 30000; i++) nodes.set(`n${i}`, { ins: [i ? `n${i - 1}` : 'a', 'b'], tt: [0, 1, 1, 0] });
  const net = { inputs: ['a', 'b'], outputs: ['n29999'], nodes };
  assert.deepEqual(careSet(net, ['n29998', 'b']), null);
  assert.deepEqual(careSet(net, ['n29999', 'n29997']), [0, 3]);
  assert.equal(sameOutputs(net, net, 4), true);
  assert.ok(windows(net, { luts: 3, largest: true, end: Date.now() + 300 }).length > 0);
  assert.deepEqual(windows(net, { end: 0 }), []);
});
