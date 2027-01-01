// #12230 in a shared project, by the pages' own modules (test/races): the owner renames a state diagram as an editor, or
// another program, changes it: the renamed one has the change, and its HDL is made from it as it is then.
import './races/env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { play, sequence } from './races/search.mjs';

// (each the shortest part of a sequence the search found: its seed, its actions' ids)
for (const [what, mix, seed, ids] of [
  ['an editor adds a state just before', 'files', 'c98', [6, 7]],
  ['an editor adds an input just after', 'files', 'c176', [6, 7]],
  ['an editor deletes a state just before', 'files', 'c102', [7, 8]],
]) test(`#12230 a state diagram renamed by its owner: ${what}: its HDL is the diagram's`, async () => {
  const actions = sequence(seed, { mix }).filter(a => ids.includes(a.id));
  const r = await play(seed, actions, { mix });
  assert.ok(r.done.some(x => /renames src\/m\.fsm\.json → /.test(x)) && r.done.length === ids.length, r.done.join('\n'));
  assert.deepEqual(r.faults.map(f => `${f.kind}: ${f.text}`), []);
});
