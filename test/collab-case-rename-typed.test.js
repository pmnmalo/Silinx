// #12231: an editor types in a text and renames it by its case alone at once, the owner having it open with changes not saved yet.
// The rename is not made (#6240), and the last characters typed before it are in the file: in every page, in the owner's editor and
// on the owner's disk, once each, with nothing asked. The pages' own modules in the world of test/races/.
import './races/env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { play, sequence } from './races/search.mjs';

test('#12231 what an editor types as they rename a text by its case alone is in the file, whenever the two meet', async () => {
  const actions = sequence('c180', { mix: 'files' }).filter(a => a.id <= 7), renamed = actions.find(a => a.id === 6).t;
  for (const ms of [50, 100, 150, 200, 300]) {
    const r = await play('c180', actions.map(a => (a.id === 7 ? { ...a, t: renamed + ms } : a)), { mix: 'files' });
    assert.ok(r.done.some(x => x.includes('renames notes.txt → NOTES.txt')), r.done.join('\n'));
    assert.deepEqual(r.faults.map(f => `${f.kind}: ${f.text}`), [], `typed ${ms} ms after`);
    assert.deepEqual(r.dialogs.filter(d => d.title === 'File Changed on Disk'), [], `typed ${ms} ms after`);
  }
});

test('#12231 a state diagram renamed by its case alone as its owner draws in it: every editor shows the same, its file has both', async () => {
  for (const [seed, ids] of [['c157', [5, 6, 12]], ['c75', [2, 4]]]) {
    const r = await play(seed, sequence(seed, { mix: 'files' }).filter(a => ids.includes(a.id)), { mix: 'files' });
    assert.ok(r.done.some(x => x.includes('renames src/m.fsm.json → src/M.fsm.json')), r.done.join('\n'));
    assert.deepEqual(r.faults.map(f => `${f.kind}: ${f.text}`), [], seed);
  }
});
