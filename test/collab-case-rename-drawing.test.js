// #12156: an editor with no network draws in a state diagram and renames it by its case alone. Back, the rename is not made (#6240), and
// what they drew is in the drawing: in every page, in its file on the owner's disk, and in the owner's open editor, which agree.
// The pages' own modules in the world of test/races/.
import './races/env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Run } from './races/search.mjs';
import { renamePath } from '../core/file-rename.js';
import { docFile } from '../core/collab-doc.js';

const M = 'src/m.fsm.json', names = m => m.states.map(s => s.name).sort();
async function played(seed) {
  const run = new Run(seed, [], {});
  try {
    await run.start();
    const ana = run.people.get('Ana'), rui = run.people.get('Rui');
    const editor = p => p.page.m['collab-editor'].editorOf(p.page.docs().find(d => d.path === M));
    const draws = (p, name, x) => { const ed = editor(p), m = ed.current(); ed.commit({ ...m, states: [...m.states, { ...m.states[0], id: 's4', name, x, y: 360 }] }); };
    for (const p of [ana, rui]) { await run.go(() => p.page.open(M), 20000); await run.go(null, 4000); }
    draws(ana, 'OWNERS', 300); await run.go(null, 100);
    run.world.offline(rui.page, 9000);
    draws(rui, 'EDITORS', 480); await run.go(null, 1500);
    const { pageStore, serialDrawings } = rui.page.m['page-store'];
    await run.go(() => serialDrawings(() => renamePath(pageStore(), 'lab', M, 'src/M.fsm.json', { follow: false })), 20000);
    await run.go(null, 90000);
    const disk = await run.world.disk();
    return { files: Object.keys(disk).filter(f => /^src\/m\.fsm/i.test(f)), disk: names(JSON.parse(disk[M])), owner: names(editor(ana).current()), docs: [...run.people.values()].map(p => names(JSON.parse(docFile(p.page.doc(), M)))) };
  } finally { run.world.close(); }
}

test('an editor draws with no network and renames the drawing by its case alone: the drawing and its file have it', async () => {
  for (const seed of ['c75', 'v1', 'v2', 'v10', 'v35']) {
    const r = await played(seed), all = ['DONE', 'EDITORS', 'IDLE', 'OWNERS', 'RUN'];
    assert.deepEqual(r.files, [M], seed);
    assert.deepEqual(r.disk, all, `on the disk, ${seed}`);
    assert.deepEqual(r.owner, all, `in the owner's editor, ${seed}`);
    for (const d of r.docs) assert.deepEqual(d, all, `in every page, ${seed}`);
  }
});
