// The rounds in which a project's drawings with no HDL file are made (#9695, core/drawing-rounds.js): on while a round makes
// what none before it made, to any depth; ended by the same again, a cycle coming back or a round past the deepest chain's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drawingRounds } from '../core/drawing-rounds.js';

// the rounds run for `count` drawings, `make(round)` the HDL each round makes
const rounds = (count, make) => { const more = drawingRounds(count); let n = 0; while (more(make(n++))) { assert.ok(n < 100, 'it ends'); } return n; };

test('#9695 drawingRounds: a chain made a level a round, one round more to see that nothing new appears', () => {
  for (const n of [1, 4, 6, 20]) assert.equal(rounds(n, (r) => Array.from({ length: Math.min(r + 1, n) }, (_, k) => `c${k}`)), n + 1);
});

test('#9695 drawingRounds: nothing made, the same again, a cycle coming back, and texts that never settle, ended', () => {
  assert.equal(rounds(5, () => []), 1);
  assert.equal(rounds(0, () => []), 1);
  assert.equal(rounds(5, () => ['a']), 2);
  assert.equal(rounds(9, (r) => [['a'], ['b']][r % 2]), 3);
  assert.equal(rounds(3, (r) => [`a${r}`]), 4);
  // (the same text in another place is another round's)
  assert.equal(rounds(5, (r) => [['a', 'b'], ['ab'], ['ab']][r]), 3);
});
