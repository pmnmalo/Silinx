// #12193: an editor whose network is away, or whose page is being loaded again, as the owner makes another a viewer: they come back an
// editor, and what they typed meanwhile is everyone's. The one made a viewer, away too, comes back a viewer, their change not taken.
// The pages' own modules in the world of test/races/.
import './races/env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Run } from './races/search.mjs';
import { docFile } from '../core/collab-doc.js';

const P = 'src/a.vhd', WORD = '\u4e00\u4e8c\u4e09';
// (who loses the network for 8 s and types then; meanwhile the owner makes Rui a viewer)
async function played(who, seed) {
  const run = new Run(seed, [{ id: 1, t: 0, who: 'Eva', op: 'none' }], {});
  try {
    await run.start();
    const ana = run.people.get('Ana'), p = run.people.get(who);
    await run.go(() => p.page.open(P), 20000); await run.go(null, 5000);
    const before = new Map([...run.people].map(([n, x]) => [n, x.page.said.length]));
    run.world.offline(p.page, 8000);
    await run.go(null, 1500);
    p.page.docs().find(d => d.path === P).editor.type(3, 3, WORD);
    const session = ana.page.session();
    await run.go(() => session.demote(session.peers().find(x => x.name === 'Rui').client), 10000);
    await run.go(null, 90000);   // (back: the page tries again at growing intervals)
    const said = n => run.people.get(n).page.said.slice(before.get(n)).map(s => s.text);
    return { disk: (await run.world.disk())[P].includes(WORD), docs: [...run.people.values()].filter(x => docFile(x.page.doc(), P).includes(WORD)).map(x => x.name).sort(), all: [...run.people.keys()].sort(), said, editor: n => run.people.get(n).page.m['collab-state'].collab.editor };
  } finally { run.world.close(); }
}

test('an editor away as another is made a viewer comes back an editor: what they typed is everyone\'s and on the disk', async () => {
  for (const seed of ['away1', 'away2', 'away3']) {
    const r = await played('Eva', seed);
    assert.equal(r.disk, true, 'on the disk');
    assert.deepEqual(r.docs, r.all, 'in every page');
    assert.equal(r.editor('Eva'), true);
    assert.equal(r.editor('Rui'), false);
    assert.deepEqual(r.said('Eva').filter(t => /viewer|read only/.test(t)), []);
    assert.equal(r.said('Rui').filter(t => t === 'Ana made you a viewer: you follow the project, read only.').length, 1);
  }
});

test('the one made a viewer while away comes back a viewer: nothing of theirs is taken after it', async () => {
  const r = await played('Rui', 'away1');
  assert.equal(r.disk, false);
  assert.equal(r.editor('Rui'), false);
  assert.ok(!r.docs.includes('Ana') && !r.docs.includes('Eva'), r.docs.join());
});
