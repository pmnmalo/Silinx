// #12153: a file an editor makes, or renames, to a name that the owner deleted or renamed before: taken as any other. watchDoc's word of
// it, then the pages' own modules in the world of test/races/ and the MCP's rules (core/collab-files.js applyEdits) through them.
import './races/env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as Y from 'yjs';
import { Run } from './races/search.mjs';
import { renamePath } from '../core/file-rename.js';
import { projectDoc, publishProject, watchDoc, putFile, dropFile, docFile } from '../core/collab-doc.js';
import { renameFile } from '../core/collab-files.js';

test('watchDoc: a file made again after this page deleted, renamed or created one of that name', () => {
  const ana = projectDoc(), rui = new Y.Doc(), told = [];
  const sync = () => { Y.applyUpdate(rui, Y.encodeStateAsUpdate(ana)); Y.applyUpdate(ana, Y.encodeStateAsUpdate(rui)); };
  publishProject(ana, { project: { version: 1, name: 'p', files: [], fileTree: ['a.vhd'] }, files: { 'a.vhd': 'a\n' }, owner: 'Ana' });
  sync();
  watchDoc(ana, e => told.push([e.changes.map(c => `${c.kind} ${c.path}`).join(', '), ...(e.renames ?? []).map(r => r.join(' > '))]));
  const last = fn => { fn(); sync(); return told.splice(0); };
  assert.deepEqual(last(() => dropFile(ana, 'a.vhd')), [], 'its own: not told');
  assert.deepEqual(last(() => putFile(rui, 'a.vhd', 'new\n')), [['created a.vhd']]);
  assert.deepEqual(last(() => renameFile(ana, 'a.vhd', 'b.vhd')), []);
  assert.deepEqual(last(() => renameFile(rui, 'b.vhd', 'a.vhd')), [['created a.vhd, deleted b.vhd', 'b.vhd > a.vhd']]);
  assert.deepEqual(last(() => putFile(ana, 'c.vhd', 'c\n')), []);
  assert.deepEqual(last(() => putFile(rui, 'c.vhd', 'c2\n')), [['changed c.vhd']], 'one this page made: a change of it');
  assert.deepEqual(last(() => dropFile(rui, 'c.vhd')), [['deleted c.vhd']]);
  // (both make one file at the same moment: the other's is a new one, its text never taken for a change of this page's)
  const both = last(() => { putFile(ana, 'd.vhd', 'mine\n'); putFile(rui, 'd.vhd', 'theirs\n'); });
  assert.ok(both.length === 0 || both[0][0] === 'created d.vhd', JSON.stringify(both));
  dropFile(ana, 'd.vhd');
  assert.deepEqual([...ana.getMap('files').keys()], ['a.vhd']);
  assert.equal(docFile(ana, 'a.vhd'), 'new\n');
});

// (web/js/rename.js renameSource, as a page does it)
const rename = async (p, from, to) => {
  const { closeTouched, reopenTouched } = p.page.m.rename, { pageStore, serialDrawings } = p.page.m['page-store'];
  await p.page.saveAll();
  let keep = null;
  await serialDrawings(() => renamePath(pageStore(), 'lab', from, to, { follow: !p.page.api.following, before: async paths => { keep = await closeTouched(new Set(paths), new Map([[from, to]])); } }));
  await p.page.m.project.reloadProject(false);
  if (keep) await reopenTouched(keep);
};
const remove = async (p, path) => { await p.page.api.deleteFile('lab', path, { trash: true }); await p.page.m.project.reloadProject(); };
const make = async (p, path, text) => { await p.page.api.writeFile('lab', path, text); await p.page.m.project.reloadProject(); };

// (one warning at most: the project is no longer trusted, an editor changed it)
const UNTRUSTED = 'WARNING: Project "lab" was changed by an editor of its share';
async function played(seed, steps) {
  const run = new Run(seed, [], {});
  try {
    await run.start();
    const was = (await run.world.disk())['src/a.vhd'];
    for (const [who, fn, ...a] of steps) { await run.go(() => fn(run.people.get(who), ...a), 60000, `${who}'s ${fn.name}`); await run.go(null, 15000); }
    assert.deepEqual(run.world.faults, []);
    const files = l => l.filter(f => /^src\/(a|b)\.vhd$/i.test(f)).sort(), disk = await run.world.disk();
    for (const p of run.people.values()) {
      assert.deepEqual(files([...p.page.doc().getMap('files').keys()]), files(Object.keys(disk)), `${p.name}: as the disk`);
      assert.deepEqual(files(p.page.m['state-files'].filesState.fileTree), files(Object.keys(disk)), `${p.name}'s page: as the disk`);
      assert.deepEqual(p.page.said.filter(s => /^(WARNING|ERROR)/.test(s.text)).map(s => s.text.slice(0, UNTRUSTED.length)), p.name === 'Ana' ? [UNTRUSTED] : []);
    }
    return { was, disk: Object.fromEntries(files(Object.keys(disk)).map(f => [f, disk[f]])) };
  } finally { run.world.close(); }
}

test('the owner renames a file, an editor renames it back: it is there, with its text', async () => {
  const { was, disk } = await played('back', [['Ana', rename, 'src/a.vhd', 'src/b.vhd'], ['Rui', rename, 'src/b.vhd', 'src/a.vhd']]);
  assert.deepEqual(disk, { 'src/a.vhd': was });
});

// (a change of case alone by an editor is not made, #6240: the file stays as the owner has it)
test('the same with a name changed only in case: nothing lost', async () => {
  const { was, disk } = await played('case', [['Ana', rename, 'src/a.vhd', 'src/A.vhd'], ['Rui', rename, 'src/A.vhd', 'src/a.vhd']]);
  assert.deepEqual(disk, { 'src/A.vhd': was });
});

test('the owner deletes a file, an editor makes one of that name: it is there, the editor\'s', async () => {
  const { disk } = await played('made', [['Ana', remove, 'src/a.vhd'], ['Rui', make, 'src/a.vhd', 'entity again is end;\n']]);
  assert.deepEqual(disk, { 'src/a.vhd': 'entity again is end;\n' });
});
