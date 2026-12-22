// Exact functional decomposition of few-input circuits into K-LUTs and the dynamic strategies by size (#9250,
// scripts/lut-decompose.mjs): truth tables of a netlist, decompositions of functions whose optimum is known by hand, every
// result checked against its circuit by simulation, the groups of small cones and the portfolio keeping only gains.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bestDecomposition, decomposeCones, decomposeNet, merge, outputTables, portfolio, smallConeGroups, sweep } from '../scripts/lut-decompose.mjs';
import { lutCount, readLuts, sameOutputs } from '../scripts/exact-resynth.mjs';

/** A netlist of 2-LUTs chaining one function over n inputs: `op` 'xor' or 'and'. */
function chain(n, op, outs = 1) {
  const ins = Array.from({ length: n }, (_, i) => `x${i}`), lines = ['.model top', `.inputs ${ins.join(' ')}`, `.outputs ${Array.from({ length: outs }, (_, o) => `y${o}`).join(' ')}`];
  const cover = op === 'xor' ? ['10 1', '01 1'] : ['11 1'];
  for (let o = 0; o < outs; o++) {
    let prev = ins[o % n];
    for (let i = 1; i < n; i++) {
      const out = i === n - 1 ? `y${o}` : `t${o}_${i}`;
      lines.push(`.names ${prev} ${ins[(o + i) % n]} ${out}`, ...cover);
      prev = out;
    }
  }
  return readLuts(lines.join('\n') + '\n.end\n');
}

test('outputTables: every output\'s truth table over the primary inputs', () => {
  const [tt] = outputTables(chain(3, 'and'));
  assert.deepEqual([...tt], [0, 0, 0, 0, 0, 0, 0, 1]);
  const [x] = outputTables(chain(3, 'xor'));
  assert.deepEqual([...x], [0, 1, 1, 0, 1, 0, 0, 1]);
});

test('an 11-input XOR and AND decomposed into the fewest 6-LUTs, the same function', () => {
  // (ceil((n - 1) / (K - 1)) LUTs: two for 11 inputs)
  for (const op of ['xor', 'and']) {
    const net = chain(11, op);
    assert.equal(lutCount(net), 10);
    for (const mode of ['together', 'apart', 'shared']) {
      const d = decomposeNet(net, 6, mode);
      assert.equal(lutCount(d), 2, `${op} ${mode}`);
      assert.ok(sameOutputs(net, d, 2048), `${op} ${mode}`);
    }
  }
});

test('a function of at most K inputs is one LUT; 4-LUTs need more', () => {
  assert.equal(lutCount(decomposeNet(chain(6, 'xor'), 6)), 1);
  const d = decomposeNet(chain(7, 'xor'), 4);
  assert.equal(lutCount(d), 2);
  assert.ok(sameOutputs(chain(7, 'xor'), d));
});

test('several outputs: LUTs kept once, every output keeping its name and function', () => {
  const net = chain(8, 'xor', 3);
  const d = bestDecomposition(net, 6, 3);
  assert.deepEqual(d.outputs, ['y0', 'y1', 'y2']);
  assert.ok(sameOutputs(net, d, 256));
  assert.ok(lutCount(d) <= 3 * 2, `${lutCount(d)} LUTs`);
  // (three rotations of the same XOR are one function: one LUT pair for all)
  assert.equal(lutCount(d), 2);
});

test('sweep removes what no output reads', () => {
  const net = chain(4, 'and');
  net.nodes.set('dead', { ins: ['x0', 'x1'], tt: [1, 0, 0, 0] });
  assert.equal(sweep(net).nodes.has('dead'), false);
  assert.equal(sweep(net).nodes.size, net.nodes.size - 1);
});

test('small-cone groups: outputs within the limit, merged while their inputs stay few', () => {
  const net = readLuts(`.model top
.inputs a b c d e
.outputs p q r
.names a b p
11 1
.names a c q
11 1
.names a b c d e r
11111 1
.end
`);
  const g = smallConeGroups(net, 3);
  assert.deepEqual(g.map(x => x.outputs), [['p', 'q']], 'r reads five inputs: left out; p and q share a');
  assert.deepEqual(g[0].inputs.sort(), ['a', 'b', 'c']);
  assert.equal(smallConeGroups(net, 5).flatMap(x => x.outputs).length, 3);
});

test('the portfolio: a small circuit decomposed whole, a large one by its small cones, nothing kept that loses', () => {
  const small = chain(11, 'xor'), r = portfolio(small, { k: 6, restarts: 2 });
  assert.equal(lutCount(r.net), 2);
  assert.deepEqual(r.steps, ['whole 2']);
  assert.ok(sameOutputs(small, r.net, 2048));
  // (21 inputs, past `whole`: its output a 9-input XOR cone decomposed, the rest left)
  const big = chain(21, 'and');
  const x = chain(9, 'xor');
  for (const [k, v] of x.nodes) big.nodes.set(k === 'y0' ? 'z' : `x_${k}`, { ins: v.ins.map(i => (x.nodes.has(i) ? `x_${i}` : i)), tt: v.tt });
  big.outputs.push('z');
  const rb = portfolio(big, { k: 6, whole: 16, cone: 12, restarts: 2 });
  assert.ok(rb.steps.some(s => s.startsWith('cones')), rb.steps.join());
  assert.ok(lutCount(rb.net) < lutCount(big));
  assert.ok(sameOutputs(big, rb.net, 4096));
  const opt = decomposeNet(chain(3, 'and'), 6), ro = portfolio(opt, { k: 6, restarts: 1 });
  assert.deepEqual([lutCount(ro.net), ro.steps], [1, []], 'optimal already: unchanged');
});

test('merge keeps equal LUTs once, their inputs in any order', () => {
  const net = readLuts(`.model top
.inputs a b c
.outputs y z
.names a b p
10 1
.names b a q
01 1
.names p c y
11 1
.names c q z
11 1
.end
`);
  const m = merge(net);
  assert.equal(lutCount(net), 4);
  assert.equal(lutCount(m), 2);
  assert.deepEqual(m.outputs, ['y', 'z']);
  assert.ok(sameOutputs(net, m));
});

test('small cones swapped together: LUTs shared by two of them go only when both leave them', () => {
  // (y and z each a 3-input function of two LUTs, t shared: alone neither swap gains, both lose the shared one)
  const net = readLuts(`.model top
.inputs a b c d
.outputs y z
.names a b t
10 1
01 1
.names t c y
10 1
01 1
.names t d z
10 1
01 1
.end
`);
  const r = decomposeCones(net, { k: 3, cone: 3, restarts: 1 });
  assert.equal(lutCount(r), 2);
  assert.ok(sameOutputs(net, r));
});

test('a deep netlist does not overflow the cones, the merge nor the sweep', () => {
  const nodes = new Map([['w0', { ins: ['a', 'b'], tt: [0, 1, 1, 0] }]]);
  for (let i = 1; i < 30000; i++) nodes.set(`w${i}`, { ins: [`w${i - 1}`, i % 2 ? 'a' : 'b'], tt: [0, 0, 0, 1] });
  const net = { inputs: ['a', 'b'], outputs: ['w29999'], nodes: new Map([...nodes].reverse()) };
  assert.equal(smallConeGroups(net, 2).length, 1);
  assert.equal(merge(net).nodes.size, 30000);
});
