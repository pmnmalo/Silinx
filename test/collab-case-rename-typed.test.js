// #12231: an editor types in a text and renames it by its case alone at once, the owner having it open with changes not saved yet.
// The rename is not made (#6240), and the last characters typed before it are in the file: in every page, in the owner's editor and
// on the owner's disk, once each, with nothing asked. The pages' own modules in the world of test/races/.
import './races/env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Run, play, sequence } from './races/search.mjs';
import { PROJECT } from './races/world.mjs';
import { CELLS, gridRun } from './races/rename-grid.mjs';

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

test('#12231 what the owner types as an editor renames the text by its case alone is in the file, under the name that stays, with nothing asked', async () => {
  const A = 'notes.txt', B = 'NOTES.txt';
  for (const same of [false, true]) for (const gap of [-200, 500, 900, 1500]) {
    const run = new Run(`z${same}${gap}`, [], {}), at = `${same ? 'the same line' : 'another line'}, ${gap} ms after`;
    try {
      await run.start();
      const ana = run.people.get('Ana').page, rui = run.people.get('Rui').page;
      await run.go(() => run.editorOn({ page: ana }, A));
      const e = await run.go(() => run.editorOn({ page: rui }, A));
      await run.go(null, 2500);
      const own = () => ana.docs().find(d => d.path === A).editor.type(same ? 6 : 0, same ? 6 : 0, 'OWNERKEY ');
      if (gap < 0) { own(); await run.go(null, -gap); }
      e.editor.type(6, 6, 'RUIKEY ');
      const renamed = rui.api.renameFile(PROJECT, A, B);
      if (gap >= 0) { await run.go(null, gap); own(); }
      await run.go(() => renamed); await run.go(null, 15000);
      const disk = await run.world.disk(), names = Object.keys(disk).filter(f => /notes/i.test(f));
      assert.deepEqual(names, [A], at);
      for (const w of ['OWNERKEY', 'RUIKEY']) assert.equal(disk[A].split(w).length - 1, 1, `${w}, ${at}: ${disk[A]}`);
      assert.deepEqual([...ana.doc().getMap('files')].filter(([p]) => /notes/i.test(p)).map(([p, t]) => [p, String(t)]), [[A, disk[A]]], at);
      assert.deepEqual(run.world.dialogs.filter(d => d.title === 'File Changed on Disk'), [], at);
      assert.deepEqual(ana.said.filter(s => s.text.includes(B) || /notes\.txt.*(deleted|closed)/.test(s.text)), [], at);
      assert.deepEqual(run.world.faults, [], at);
    } finally { run.world.close(); }
  }
});

test('#12231 a text renamed by its case alone that the owner has not open: everyone has the name that stays', async () => {
  const run = new Run('closed', [], {});
  try {
    await run.start();
    const ana = run.people.get('Ana').page, rui = run.people.get('Rui').page;
    for (const d of [...ana.docs()]) await run.go(() => ana.m.documents.closeDoc(d));
    await run.go(() => rui.api.renameFile(PROJECT, 'notes.txt', 'NOTES.txt'));
    await run.go(null, 15000);
    const notes = l => [...l].filter(f => /notes/i.test(f));
    assert.deepEqual(notes(Object.keys(await run.world.disk())), ['notes.txt']);
    for (const p of [ana, rui]) assert.deepEqual(notes(p.doc().getMap('files').keys()), ['notes.txt']);
  } finally { run.world.close(); }
});

test('#12255 another program changes the text as an editor renames it by its case alone: both are in the file, or, in the same line, the editor\'s beside it, said', async () => {
  const A = 'notes.txt', B = 'NOTES.txt';
  for (const open of [false, true]) for (const [gap, line] of [[0, 'end'], [300, 'end'], [700, 'end'], [1200, 'end'], [700, 'notes']]) {
    const run = new Run(`g${open}${gap}${line}`, [], {}), at = `${open ? 'open' : 'closed'}, ${gap} ms after, the line ${line}`;
    try {
      await run.start();
      const ana = run.people.get('Ana').page, rui = run.people.get('Rui').page;
      if (open) await run.go(() => run.editorOn({ page: ana }, A));
      else for (const d of [...ana.docs()]) await run.go(() => ana.m.documents.closeDoc(d));
      const e = await run.go(() => run.editorOn({ page: rui }, A));
      await run.go(null, 2500);
      e.editor.type(0, 0, 'RUIKEY ');
      const renamed = rui.api.renameFile(PROJECT, A, B).catch(() => {});
      await run.go(null, gap);
      await run.go(async () => run.world.write(A, (await run.world.disk())[A].replace(line, 'GITKEY')));
      await run.go(() => renamed); await run.go(null, 15000);
      const disk = Object.entries(await run.world.disk()).filter(([f]) => /notes/i.test(f));
      const warned = ana.said.filter(s => /^WARNING/.test(s.text) && s.text.includes(A)).map(s => s.text);
      if (line === 'end') { assert.deepEqual(disk, [[A, 'RUIKEY notes\nhere\nGITKEY\n']], at); assert.deepEqual(warned, [], at); } else {
        assert.deepEqual(disk, [[A, 'GITKEY\nhere\nend\n'], ['notes.late.txt', 'RUIKEY notes\nhere\nend\n']], at);
        assert.deepEqual(warned, [`WARNING: ${A}: an editor's change, in the same lines as another program's, is kept in notes.late.txt.`], at);
      }
      assert.deepEqual(run.world.faults, [], at);
    } finally { run.world.close(); }
  }
});

for (const [what, id, i] of [
  ['the owner opens the text just as it is renamed and types in it: it is saved', 'text.edRename.opens.types.typedBefore.alone', 24],
  ['the same, another program writing the text: everyone\'s words are in it', 'text.edRename.opens.types.plain.program', 42],
  ['the owner stops sharing as it is renamed: their open text is saved again', 'text.edRename.follows.stops.plain.alone', 39],
]) test(`#12231 a text renamed by its case alone: ${what}`, async () => {
  const r = await gridRun(CELLS.find(c => c.id === id), i, { byCase: true }), made = { OTHA: r.did, OTHB: r.again, GITA: r.prog, REMA: true }, at = JSON.stringify(r);
  assert.equal(r.did, true, at);
  for (const [w, n] of Object.entries(r.words)) if (made[w]) assert.equal(n, 1, `${w}: ${at}`);
  assert.deepEqual([r.files.filter(f => !/\.late\./.test(f)), r.ghost, r.asked, r.check, r.probe], [['notes.txt'], [], [], [], [1]], at);   // (the same line changed by two: beside it)
});
