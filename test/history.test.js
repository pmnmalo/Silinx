// The project history (web/js/history.js: Undo / Redo of the project's commands) on an in-memory
// backend: a command's writes, deletions, renames and settings undone and redone as one step; nested
// commands; the documents' saves and the build folder left out; files changed since: asked first.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHistory, notRemovedLine } from '../web/js/history.js';

function backend() {
  const files = new Map([['src/a.vhd', 'A'], ['src/b.v', 'B'], ['lib/x.vhd', 'X'], ['lib/y.vhd', 'Y']]);
  let pj = { name: 'P', top: 'a', files: ['src/a.vhd', 'src/b.v'] };
  const api = {
    readFile: async (n, p) => { if (!files.has(p)) throw new Error('not found'); return files.get(p); },
    writeFile: async (n, p, t) => { files.set(p, t); },
    deleteFile: async (n, p) => { for (const k of [...files.keys()]) if (k === p || k.startsWith(`${p}/`)) files.delete(k); pj.files = pj.files.filter(f => f !== p); },
    renameFile: async (n, from, to) => {
      for (const k of [...files.keys()]) if (k === from || k.startsWith(`${from}/`)) { files.set(to + k.slice(from.length), files.get(k)); files.delete(k); }
      pj.files = pj.files.map(f => (f === from ? to : f));
    },
    saveProject: async (n, p) => { pj = structuredClone(p); return pj; },
    project: async () => ({ ...structuredClone(pj), fileTree: [...files.keys()] }),
  };
  return { api, files, pj: () => pj };
}
function setup(extra = {}) {
  const b = backend();
  const log = [];
  const h = createHistory(b.api, {
    project: () => 'P', files: () => [...b.files.keys()],
    flush: async () => {}, restored: async (e, paths) => log.push([e.label, paths.sort()]), ...extra,
  });
  return { ...b, h, log };
}

test('a command\'s writes, deletion and settings: one Undo step, then Redo', async () => {
  const { api, files, pj, h, log } = setup();
  await h.run('Rename…', async () => {
    await api.writeFile('P', 'src/a.vhd', 'A2');
    await api.writeFile('P', 'src/new.vhd', 'N');
    await api.deleteFile('P', 'src/b.v');
    await api.saveProject('P', { ...pj(), top: 'new' });
  });
  assert.equal(h.undoLabel(), 'Rename');
  assert.ok(h.canUndo() && !h.canRedo());
  await h.undo();
  assert.deepEqual(Object.fromEntries(files), { 'src/a.vhd': 'A', 'src/b.v': 'B', 'lib/x.vhd': 'X', 'lib/y.vhd': 'Y' });
  assert.deepEqual(pj(), { name: 'P', top: 'a', files: ['src/a.vhd', 'src/b.v'] });
  assert.deepEqual(log, [['Rename', ['src/a.vhd', 'src/b.v', 'src/new.vhd']]]);
  assert.equal(h.redoLabel(), 'Rename');
  await h.redo();
  assert.equal(files.get('src/a.vhd'), 'A2');
  assert.equal(files.get('src/new.vhd'), 'N');
  assert.equal(files.has('src/b.v'), false);
  assert.equal(pj().top, 'new');
});

test('a folder renamed or deleted (its files), and the settings the backend changes with it', async () => {
  const { api, files, pj, h } = setup();
  await h.run('Rename Folder', () => api.renameFile('P', 'lib', 'rtl'));
  assert.deepEqual([...files.keys()].sort(), ['rtl/x.vhd', 'rtl/y.vhd', 'src/a.vhd', 'src/b.v']);
  await h.undo();
  assert.deepEqual([...files.keys()].sort(), ['lib/x.vhd', 'lib/y.vhd', 'src/a.vhd', 'src/b.v']);
  // deleteFile also unregisters the file (the server does): the settings come back too
  await h.run('Delete', () => api.deleteFile('P', 'src/b.v'));
  assert.deepEqual(pj().files, ['src/a.vhd']);
  await h.undo();
  assert.deepEqual(pj().files, ['src/a.vhd', 'src/b.v']);
  assert.equal(files.get('src/b.v'), 'B');
});

// #7411: a backend whose folders are kept on their own, as a disk's: made by a write or a move, left by a deletion
function folderBackend() {
  const b = backend(), dirs = new Set(['src', 'lib']);
  const parents = p => p.split('/').slice(0, -1).map((_, i, a) => a.slice(0, i + 1).join('/'));
  const { writeFile, deleteFile, renameFile } = b.api;
  b.api.writeFile = async (n, p, t) => { for (const d of parents(p)) dirs.add(d); return writeFile(n, p, t); };
  b.api.deleteFile = async (n, p) => { for (const d of [...dirs]) if (d === p || d.startsWith(`${p}/`)) dirs.delete(d); return deleteFile(n, p); };
  b.api.renameFile = async (n, from, to) => {
    for (const d of parents(to)) dirs.add(d);
    for (const d of [...dirs]) if (d === from || d.startsWith(`${from}/`)) { dirs.delete(d); dirs.add(to + d.slice(from.length)); }
    if (b.files.has(from)) dirs.delete(from);
    return renameFile(n, from, to);
  };
  return { ...b, dirs };
}

test('#7411 a folder renamed: its Undo removes its new folder (its empty sub-folders), its Redo its old one', async () => {
  const b = folderBackend();
  const h = createHistory(b.api, { project: () => 'P', files: () => [...b.files.keys()], flush: async () => {} });
  await b.api.writeFile('P', 'lib/sim/t.vhd', 'T');
  await h.run('Rename Folder', () => b.api.renameFile('P', 'lib', 'nexys2'));
  assert.deepEqual([...b.dirs].sort(), ['nexys2', 'nexys2/sim', 'src']);
  await h.undo();
  assert.deepEqual([...b.files.keys()].sort(), ['lib/sim/t.vhd', 'lib/x.vhd', 'lib/y.vhd', 'src/a.vhd', 'src/b.v']);
  assert.deepEqual([...b.dirs].sort(), ['lib', 'lib/sim', 'src'], 'no empty folder left of nexys2');
  await h.redo();
  assert.deepEqual([...b.files.keys()].sort(), ['nexys2/sim/t.vhd', 'nexys2/x.vhd', 'nexys2/y.vhd', 'src/a.vhd', 'src/b.v']);
  assert.deepEqual([...b.dirs].sort(), ['nexys2', 'nexys2/sim', 'src'], 'no empty folder left of lib');
  // a file another command put in it since: the folder kept (its own empty sub-folder too: only the folder renamed goes)
  await h.undo();
  await b.api.writeFile('P', 'nexys2/notes.txt', 'n');
  await h.redo();
  await h.undo();
  assert.deepEqual([...b.dirs].sort(), ['lib', 'lib/sim', 'nexys2', 'nexys2/sim', 'src']);
  assert.equal(b.files.get('nexys2/notes.txt'), 'n');
});

test('#7411 the folders a command makes otherwise stay: a new project\'s empty device folders, a file renamed into a new folder', async () => {
  const b = folderBackend();
  for (const d of ['basys2', 'basys2/src', 'basys2/sim', 'basys2/constraints']) b.dirs.add(d);
  const h = createHistory(b.api, { project: () => 'P', files: () => [...b.files.keys()], flush: async () => {} });
  // (New Source: the first file of the new project's basys2/src; its Undo keeps the device's folder and its empty sub-folders)
  await h.run('New Source', () => b.api.writeFile('P', 'basys2/src/top.vhd', 'T'));
  await h.undo();
  assert.equal(b.files.has('basys2/src/top.vhd'), false);
  assert.deepEqual([...b.dirs].sort(), ['basys2', 'basys2/constraints', 'basys2/sim', 'basys2/src', 'lib', 'src']);
  // (a file renamed, not a folder: as before)
  await h.run('Rename', () => b.api.renameFile('P', 'lib/x.vhd', 'src/x.vhd'));
  await h.undo();
  await h.redo();
  assert.deepEqual([...b.dirs].sort(), ['basys2', 'basys2/constraints', 'basys2/sim', 'basys2/src', 'lib', 'src']);
});

test('nested commands make one step; no change, no step; a new command clears Redo; the build folder and the documents\' saves are left out', async () => {
  const { api, files, h } = setup();
  await h.run('Outer', async () => { await api.writeFile('P', 'src/a.vhd', '1'); await h.run('Inner', () => api.writeFile('P', 'src/b.v', '2')); });
  assert.equal(h.undoLabel(), 'Outer');
  await h.run('Nothing', async () => {});
  assert.equal(h.undoLabel(), 'Outer');
  await h.undo();
  assert.deepEqual([files.get('src/a.vhd'), files.get('src/b.v')], ['A', 'B']);
  assert.ok(h.canRedo());
  await h.run('Build', async () => { await api.writeFile('P', 'build/top.bit', 'bits'); await h.unrecorded(() => api.writeFile('P', 'src/a.vhd', 'typed')); });
  assert.equal(h.undoLabel(), null, 'nothing recorded');
  assert.ok(h.canRedo(), 'and Redo kept');
  await h.run('Edit', () => api.writeFile('P', 'src/b.v', '3'));
  assert.ok(!h.canRedo());
  await h.undo();
  assert.equal(files.get('src/a.vhd'), 'typed', 'the document\'s save is not undone');
});

test('an Undo clicked while the command is still running waits for it; files changed since: asked first', async () => {
  let release;
  const asked = [];
  let answer = false;
  const { api, files, h } = setup({ before: async (changed) => { asked.push(changed); return answer; } });
  const running = h.run('Slow', async () => { await api.writeFile('P', 'src/a.vhd', 'S'); await new Promise(r => { release = r; }); });
  await new Promise(r => setTimeout(r, 0));
  assert.equal(h.undoLabel(), 'Slow', 'shown as soon as it runs');
  const undone = h.undo();
  release();
  await running;
  assert.equal((await undone).label, 'Slow');
  assert.equal(files.get('src/a.vhd'), 'A');
  // changed since the Redo would apply: refused when the user says no, done when yes
  await files.set('src/a.vhd', 'edited elsewhere');
  assert.equal(await h.redo(), null);
  assert.deepEqual(asked, [['src/a.vhd']]);
  assert.equal(files.get('src/a.vhd'), 'edited elsewhere');
  answer = true;
  assert.equal((await h.redo()).label, 'Slow');
  assert.equal(files.get('src/a.vhd'), 'S');
});

test('another project: the history starts again', async () => {
  let name = 'P';
  const b = backend();
  const h = createHistory(b.api, { project: () => name, files: () => [...b.files.keys()] });
  await h.run('Edit', () => b.api.writeFile('P', 'src/a.vhd', 'x'));
  assert.ok(h.canUndo());
  name = 'Q';
  assert.ok(!h.canUndo(), 'not the open project\'s');
  await h.run('Other', async () => {});
  name = 'P';
  assert.ok(!h.canUndo(), 'cleared when another project ran a command');
});

test('a command run while an Undo is still writing: the stacks stay right (the Undo does not take the new command\'s step)', async () => {
  let release = null;
  const b = backend();
  const h = createHistory(b.api, {
    project: () => 'P', files: () => [...b.files.keys()],
    restored: async () => { if (release === null) await new Promise(r => { release = r; }); },
  });
  assert.equal(h.busy(), false);
  await h.run('First', () => b.api.writeFile('P', 'src/a.vhd', '1'));
  const undoing = h.undo();
  await new Promise(r => setTimeout(r, 10));
  assert.equal(h.busy(), true, 'the Undo is writing');
  assert.equal(h.redoLabel(), 'First', 'already on the redo stack');
  await h.run('Second', () => b.api.writeFile('P', 'src/b.v', '2'));
  release();
  assert.equal((await undoing).label, 'First');
  assert.equal(h.undoLabel(), 'Second');
  assert.equal(h.redoLabel(), null, 'the new command cleared Redo');
  await h.undo();
  assert.equal(b.files.get('src/b.v'), 'B');
  assert.equal(b.files.get('src/a.vhd'), 'A');
});

test('#4817 settled: nothing running nor finishing; an Undo while a command that changed nothing finishes undoes nothing', async () => {
  let slow = null;
  const b = backend();
  const project = b.api.project;
  b.api.project = async (...a) => { if (slow) await slow; return project(...a); };
  const h = createHistory(b.api, { project: () => 'P', files: () => [...b.files.keys()] });
  assert.equal(h.settled(), true);
  await h.run('Design Properties', () => b.api.saveProject('P', { ...b.pj(), top: 'b' }));
  assert.equal(h.settled(), true);
  await new Promise(r => setTimeout(r, 5));   // (another millisecond: a step is known by its time)
  // a dialog cancelled: a command that changes nothing, its end (the settings read again) slow
  let go;
  slow = new Promise(r => { go = r; });
  const cancelled = h.run('Design Properties', () => {});
  await new Promise(r => setTimeout(r, 10));
  assert.equal(h.settled(), false, 'finishing');
  const swallowed = h.undo();
  go();
  await cancelled;
  assert.equal(await swallowed, null, 'waited for the cancelled one, which changed nothing');
  assert.equal(b.pj().top, 'b');
  assert.equal(h.settled(), true);
  // settled: the Undo undoes the last step
  slow = null;
  assert.equal((await h.undo()).label, 'Design Properties');
  assert.equal(b.pj().top, 'a');
});

test('#5263 a command started while the one before finishes: an Undo clicked during it waits for it and undoes it', async () => {
  let slow = null;
  const b = backend();
  const project = b.api.project;
  b.api.project = async (...a) => { if (slow) await slow; return project(...a); };
  // (the settings as a command starts: the page's, at once, as web/js/app.js gives them)
  const h = createHistory(b.api, { project: () => 'P', files: () => [...b.files.keys()], settings: () => JSON.stringify(b.pj()) });
  // New Source: its end (the settings read again) slow
  let go;
  slow = new Promise(r => { go = r; });
  const first = h.run('New Source', () => b.api.writeFile('P', 'src/new.vhd', 'N'));
  await new Promise(r => setTimeout(r, 5));
  // Remove from Project started meanwhile (its dialog open), ended once New Source has
  let confirm;
  const asked = new Promise(r => { confirm = r; });
  const second = h.run('Remove from Project', async () => { await asked; await b.api.saveProject('P', { ...b.pj(), files: ['src/a.vhd'] }); });
  slow = null;
  go();
  await first;
  assert.equal(h.undoLabel(), 'Remove from Project');
  assert.equal(h.settled(), false, 'the removal still running');
  // Undo clicked as the dialog closes: it waits for the removal and undoes it, not nothing
  const undone = h.undo();
  confirm();
  await second;
  assert.equal((await undone)?.label, 'Remove from Project');
  assert.deepEqual(b.pj().files, ['src/a.vhd', 'src/b.v']);
  assert.equal(h.undoLabel(), 'New Source');
  assert.equal(h.settled(), true);
});

test('#8390 a command the user starts while another still records (queue): its own step after it, not joined; a nested one joins', async () => {
  const { api, files, h } = setup();
  // New Source still running (its editor opening) when Remove is clicked
  let release;
  const order = [];
  const first = h.run('New Source', async () => { await api.writeFile('P', 'src/new.vhd', 'N'); order.push('new'); await new Promise(r => { release = r; }); order.push('new ends'); });
  await new Promise(r => setTimeout(r, 0));
  const second = h.run('Remove', async () => { order.push('remove'); await api.deleteFile('P', 'src/b.v'); }, { queue: true });
  await new Promise(r => setTimeout(r, 5));
  assert.deepEqual(order, ['new'], 'the Remove waits for New Source');
  release();
  await Promise.all([first, second]);
  assert.deepEqual(order, ['new', 'new ends', 'remove']);
  assert.equal(h.undoLabel(), 'Remove');
  assert.equal((await h.undo()).label, 'Remove');
  assert.equal(files.get('src/b.v'), 'B');
  assert.equal(files.get('src/new.vhd'), 'N', 'New Source not undone with it');
  assert.equal((await h.undo()).label, 'New Source');
  assert.equal(files.has('src/new.vhd'), false);
  // (two queued while one records: each its own step, in the order started)
  let go;
  const a = h.run('A', async () => { await api.writeFile('P', 'src/a.vhd', '1'); await new Promise(r => { go = r; }); });
  await new Promise(r => setTimeout(r, 0));
  const b = h.run('B', () => api.writeFile('P', 'src/a.vhd', '2'), { queue: true });
  const c = h.run('C', () => api.writeFile('P', 'src/a.vhd', '3'), { queue: true });
  go();
  await Promise.all([a, b, c]);
  assert.deepEqual([(await h.undo()).label, (await h.undo()).label, (await h.undo()).label], ['C', 'B', 'A']);
  assert.equal(files.get('src/a.vhd'), 'A');
  // a command called from inside another (no queue) still joins it
  await h.run('Outer', async () => { await api.writeFile('P', 'src/a.vhd', 'o'); await h.run('Inner', () => api.writeFile('P', 'src/b.v', 'i')); });
  assert.equal(h.undoLabel(), 'Outer');
  await h.undo();
  assert.deepEqual([files.get('src/a.vhd'), files.get('src/b.v')], ['A', 'B']);
});

// #9184: a command chosen while the one before still makes its step (its files read, its documents shown what it wrote:
// `cur` already cleared) runs at once when none waits (#5263), but lines up behind those already waiting, in the order
// chosen: before, it ran ahead of them (the Cable tool's second end picked before its first: the cable's ends reversed)
test('#9184 a command chosen while the one before makes its step: behind those already waiting, in the order chosen; at once when none waits', async () => {
  let shown;
  const { api, h } = setup({ written: () => new Promise(r => { shown = r; }) });
  const order = [];
  const step = async (label, waiter) => {
    shown = null;
    let go;
    const a = h.run(label, async () => { await api.writeFile('P', 'src/a.vhd', `${label}!`); await new Promise(r => { go = r; }); });
    await new Promise(r => setTimeout(r, 0));
    const b = waiter ? h.run('B', async () => { order.push('B'); }, { queue: true }) : null;
    go();
    for (let i = 0; i < 20 && !shown; i++) await new Promise(r => setTimeout(r, 0));
    assert.ok(shown, `${label} makes its step: its documents shown what it wrote`);
    return { a, b };
  };
  // B waits for A; C, chosen while A makes its step, goes after B
  let { a, b } = await step('A', true);
  const c = h.run('C', async () => { order.push('C'); }, { queue: true });
  await new Promise(r => setTimeout(r, 5));
  assert.deepEqual(order, [], 'B and C wait for A');
  shown();
  await Promise.all([a, b, c]);
  assert.deepEqual(order, ['B', 'C']);
  // none waiting: D runs at once, A2 still making its step (#5263)
  ({ a } = await step('A2', false));
  const d = h.run('D', async () => { order.push('D'); }, { queue: true });
  await new Promise(r => setTimeout(r, 5));
  assert.deepEqual(order, ['B', 'C', 'D']);
  shown();
  await Promise.all([a, d]);
});

test('#9938 changing: the command that still changes the project, those behind it, its step, an Undo; not one let pass; ended: its end', async () => {
  let shown;
  const { api, h } = setup({ written: () => new Promise(r => { shown = r; }) });
  assert.equal(h.changing(), null);
  let go;
  const a = h.run('Remove…', async () => { await api.writeFile('P', 'src/a.vhd', '1'); await new Promise(r => { go = r; }); });
  await new Promise(r => setTimeout(r, 0));
  assert.deepEqual([h.changing(), h.changing(l => l === 'Remove'), h.changing(l => l === 'Add')], ['Remove', null, 'Remove']);
  let over = false;
  const end = h.ended().then(() => { over = true; });
  go();
  for (let i = 0; i < 20 && !shown; i++) await new Promise(r => setTimeout(r, 0));
  assert.deepEqual([h.changing(), over], ['Remove', false], 'its step being made');
  const undo = h.undo();
  shown();
  await a; await end;
  assert.equal(h.changing(), 'Undo / Redo');
  await undo;
  assert.equal(h.changing(), null);
});

test('#9938 a command behind one that opened another project is not done, said; behind one that renamed it, done', async () => {
  let name = 'P', left = 0;
  const said = [], order = [];
  const { h } = setup({ project: () => name, place: () => left, refused: l => { said.push(l); return 'refused'; } });
  const behind = async (change) => {
    let go;
    const a = h.run('Import Project', async () => { await new Promise(r => { go = r; }); change(); });
    await new Promise(r => setTimeout(r, 0));
    const b = h.run('Remove', async () => { order.push(name); }, { queue: true });
    const c = h.run('Add', async () => { order.push(name); }, { queue: true });
    go();
    await a;
    return [await b, await c];
  };
  assert.deepEqual(await behind(() => { name = 'Q'; left++; }), ['refused', 'refused']);
  assert.deepEqual([said, order], [['Remove', 'Add'], []]);
  await behind(() => { name = 'R'; });
  assert.deepEqual([said.length, order], [2, ['R', 'R']]);
  assert.equal(h.changing(), null);
});

// (#5739) a project shared live with editors: the step merged into the project as it is now, through the api as it is
// then (a shared project's: into the shared document), the others' later changes kept; an overlap refused, said
test('a shared project: Undo / Redo revert the command\'s own changes only, the others\' later ones kept; an overlap refused', async () => {
  const { mergeStep } = await import('../core/history-merge.js');
  const said = [], regenerated = [];
  const { api, files, pj, h, log } = setup({ shared: () => true, merge: mergeStep, conflict: (e, side, c) => said.push([e.label, side, c.map(x => x.path)]), regenerate: async p => regenerated.push(...p) });
  files.set('src/a.vhd', 'one\ntwo\nthree\n');
  await h.run('Rename…', async () => {
    await api.writeFile('P', 'src/a.vhd', 'ONE\ntwo\nthree\n');
    await api.saveProject('P', { ...pj(), top: 'new' });
  });
  // what another participant writes meanwhile (the shared project's api: replaced while it is shared)
  const shared = api.writeFile;
  const through = [];
  api.writeFile = async (n, p, t) => { through.push(p); return shared(n, p, t); };
  files.set('src/a.vhd', 'ONE\ntwo\nthree, an editor\'s\n');
  await h.undo();
  assert.equal(files.get('src/a.vhd'), 'one\ntwo\nthree, an editor\'s\n');
  assert.equal(pj().top, 'a');
  assert.deepEqual([through, log, said, regenerated], [['src/a.vhd'], [['Rename', ['src/a.vhd']]], [], []]);
  await h.redo();
  assert.equal(files.get('src/a.vhd'), 'ONE\ntwo\nthree, an editor\'s\n');
  assert.equal(pj().top, 'new');
  // the same line changed since: refused, nothing written, the step still the one to undo
  files.set('src/a.vhd', 'ONE, an editor\'s\ntwo\nthree, an editor\'s\n');
  assert.equal(await h.undo(), null);
  assert.deepEqual(said, [['Rename', 'before', ['src/a.vhd']]]);
  assert.equal(files.get('src/a.vhd'), 'ONE, an editor\'s\ntwo\nthree, an editor\'s\n');
  assert.equal(pj().top, 'new');
  assert.ok(h.canUndo() && !h.canRedo());
  assert.equal(h.undoLabel(), 'Rename');
});

// (#5760) a followed project: api's functions replaced by the room's backend (web/js/collab-follow.js Object.assign);
// attach() records the commands through it and writes its Undo there, the steps of before forgotten; detach(), with
// the page's own functions back (collab-leave.js), records through the page's backend again
test('attach / detach: the commands recorded and undone through the backend api stands for now, then the one before again', async () => {
  const { api, files, h } = setup();
  const own = { ...api };   // (the page's own: history's recording functions)
  await h.run('Rename…', async () => { await api.writeFile('P', 'src/a.vhd', 'A2'); });
  assert.ok(h.canUndo());
  // the room's backend, as followApi stands for it
  const room = backend();
  room.files.set('src/a.vhd', 'R');
  Object.assign(api, { readFile: room.api.readFile, writeFile: room.api.writeFile, deleteFile: room.api.deleteFile, renameFile: room.api.renameFile, saveProject: room.api.saveProject, project: room.api.project });
  const detach = h.attach();
  assert.equal(h.canUndo(), false);   // (the page's own step: another backend's, forgotten)
  await h.run('New Source…', async () => { await api.writeFile('P', 'src/new.vhd', 'N'); await api.writeFile('P', 'src/a.vhd', 'R2'); });
  assert.deepEqual([room.files.get('src/new.vhd'), room.files.get('src/a.vhd'), files.has('src/new.vhd'), files.get('src/a.vhd')], ['N', 'R2', false, 'A2']);
  assert.equal(h.undoLabel(), 'New Source');
  await h.undo();
  assert.deepEqual([room.files.has('src/new.vhd'), room.files.get('src/a.vhd'), files.get('src/a.vhd')], [false, 'R', 'A2']);
  // following ended: the page's own functions back, its history through them again
  Object.assign(api, own);
  detach();
  assert.equal(h.canUndo() || h.canRedo(), false);
  await h.run('Rename…', async () => { await api.writeFile('P', 'src/a.vhd', 'A3'); });
  await h.undo();
  assert.deepEqual([files.get('src/a.vhd'), room.files.get('src/a.vhd')], ['A2', 'R']);
});

test('#7541 a command\'s files told once it ends (written): its open documents shown what it wrote; none for no change, nor an Undo', async () => {
  const told = [];
  const { api, h } = setup({ written: async (paths) => told.push(paths.sort()) });
  await h.run('Move to Library', async () => {
    await api.writeFile('P', 'bench.circ.json', '{"modules":["blink"]}');
    await api.renameFile('P', 'src/a.vhd', 'lib/a.vhd');
    await api.writeFile('P', 'src/b.v', 'B');   // (the same text: no change)
  });
  assert.deepEqual(told, [['bench.circ.json', 'lib/a.vhd', 'src/a.vhd']]);
  await h.run('Nothing', async () => {});
  await h.undo();
  assert.equal(told.length, 1, 'no command, no change: not told');
});

test('#9328 a write\'s precondition (If-Match) reaches the backend, recorded in a command or not', async () => {
  const b = backend(), sent = [], write = b.api.writeFile;
  b.api.writeFile = async (n, p, t, opts) => { sent.push(opts); return write(n, p, t); };
  const h = createHistory(b.api, { project: () => 'P', files: () => [...b.files.keys()] });
  await b.api.writeFile('P', 'src/a.vhd', 'A2', { ifMatch: 't-1' });
  await h.run('Rename…', () => b.api.writeFile('P', 'src/a.vhd', 'A3', { ifMatch: 't-2' }));
  assert.deepEqual(sent, [{ ifMatch: 't-1' }, { ifMatch: 't-2' }]);
});

test('#10854 a file that an Undo or a Redo cannot remove is said, the rest done; one gone already is not', async () => {
  const b = backend(), remove = b.api.deleteFile, said = [];
  let refuse = null;
  b.api.deleteFile = async (n, p) => { if (refuse) await refuse(p); return remove(n, p); };
  const h = createHistory(b.api, { project: () => 'P', files: () => [...b.files.keys()], flush: async () => {}, before: async () => true, notRemoved: (...a) => said.push(notRemovedLine(...a)) });
  const locked = async () => { throw new Error('resource busy or locked'); };
  await h.run('New Source…', async () => {
    await b.api.writeFile('P', 'src/new.vhd', 'N');
    await b.api.saveProject('P', { ...b.pj(), files: ['src/a.vhd', 'src/b.v', 'src/new.vhd'] });
  });
  refuse = locked;
  await h.undo();
  assert.deepEqual(said, ['WARNING: New Source: src/new.vhd could not be removed (resource busy or locked): it stays in the project\'s folder.']);
  assert.deepEqual([b.files.get('src/new.vhd'), b.pj().files], ['N', ['src/a.vhd', 'src/b.v']], 'the rest is undone');
  // done again and undone with nothing in the way: nothing said
  refuse = null;
  await h.redo();
  await h.undo();
  assert.equal(b.files.has('src/new.vhd'), false);
  // a Redo's; and one that another program removed meanwhile
  await h.run('Remove', async () => { await b.api.deleteFile('P', 'src/b.v'); });
  await h.undo();
  refuse = locked;
  await h.redo();
  assert.deepEqual(said.slice(1), ['WARNING: Remove: src/b.v could not be removed (resource busy or locked): it stays in the project\'s folder.']);
  refuse = null;
  await h.undo();
  refuse = async (p) => { b.files.delete(p); throw new Error('not found'); };
  await h.redo();
  assert.deepEqual([said.length, b.files.has('src/b.v')], [2, false]);
});
