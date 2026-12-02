// Collapse or rewrite, chosen per cone (#6624, scripts/collapse-cone.mjs): the outputs read, a group of outputs kept
// alone, the cuts of the ranking, both flows and the per-cone choice on small circuits whose optimum is known.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EPFL_CIRCUITS, PINNED, coneLuts, cuts, flows, groupLuts, outputsOf, perCone } from '../scripts/collapse-cone.mjs';

/** Two independent cones: y, an AND of 7 inputs (optimum 2 4-LUTs), and z, an XOR of a and b (1). */
const TWO = `.model top
.inputs a b c d e f g
.outputs y \\
z
.names a b t1
11 1
.names t1 c t2
11 1
.names t2 d t3
11 1
.names t3 e t4
11 1
.names t4 f t5
11 1
.names t5 g y
11 1
.names a b z
10 1
01 1
.end
`;

test('outputsOf reads the outputs, across continued lines', () => {
  assert.deepEqual(outputsOf(TWO), ['y', 'z']);
  assert.deepEqual(outputsOf('.model m\n.inputs a\n.end\n'), []);
});

test('a group of outputs is mapped alone, by both flows, to its optimum', async () => {
  for (const k of [4, 6]) {
    const fl = flows(k);
    for (const cmd of [fl.rewrite, fl.collapse]) {
      assert.equal(await groupLuts(TWO, ['y'], cmd), 2, `y, K=${k}`);
      assert.equal(await groupLuts(TWO, ['z'], cmd), 1, `z, K=${k}`);
      assert.equal(await groupLuts(TWO, [], cmd), 0);
    }
  }
});

test('every cone alone, in one run', async () => {
  assert.deepEqual(await coneLuts(TWO, ['y', 'z'], flows(4).rewrite), [2, 1]);
});

test('the cuts: the cones ranked by what collapsing saves, a quarter at a time of those it saves on', () => {
  assert.deepEqual(cuts([0, 5, -2, 3, 1, 0, 0, 0]), [[1], [1, 3], [1, 3, 4]]);
  assert.deepEqual(cuts([-1, -2, 0]), []);
  assert.deepEqual(cuts([4, 4]), [[0]]);   // (all cones: the whole circuit collapsed, already measured)
});

test('perCone: the best is never worse than the whole circuit\'s flows', async () => {
  const r = await perCone(TWO, 4);
  assert.equal(r.outputs, 2);
  assert.equal(r.best, 3);
  assert.ok(r.best <= Math.min(r.whole.rewrite, r.whole.collapse));
});

test('the EPFL suite is pinned, its best results with it', () => {
  assert.deepEqual([PINNED[0].kind, PINNED[0].repo], ['commit', 'lsils/benchmarks']);
  assert.match(PINNED[0].commit, /^[0-9a-f]{40}$/);
  assert.equal(EPFL_CIRCUITS.length, 11);
  for (const c of EPFL_CIRCUITS) assert.ok(c.best6 > 0 && c.file.endsWith(`${c.name}.blif`), c.name);
});

test('a flow past its time limit counts as failed', async () => {
  assert.equal(await groupLuts(TWO, ['y'], flows(4).collapse, 0.001), Infinity);
  assert.equal(await groupLuts(TWO, ['y'], flows(4).collapse, 60), 2);
});
