// The renaming and the deleting of a project's files and folders, once for every place it is kept in (#9761,
// core/project-move.js), on a small place made here that notes each step: what is refused before anything is moved, the
// order of the steps, the entries that follow, and a step that fails half-way. The three real places:
// test/stores-table.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { deleteIn, newNameRefusal, renameIn } from '../core/project-move.js';
import { namesOfPaths } from '../core/fold-name.js';
import { BENCH_PATH } from '../core/bench-doc.js';
import { scratchEnv } from './server-helpers.js';

const said = (status, message) => ({ status, message });
const entry = (p) => ({ path: p, lang: 'vhdl', role: 'design' });
const PROJECT = { files: [entry('src/a.vhd'), entry('src/sub/b.vhd'), entry('c.vhd')], constraints: 'src/pins.ucf', excluded: ['src/old.vhd'] };
const FILES = { 'src/a.vhd': 'A', 'src/sub/b.vhd': 'B', 'c.vhd': 'C', 'src/pins.ucf': '' };
// the place: its files' names, and the steps it was asked for, in order; `more`: what of it is another (a step that fails)
function place(more = {}, files = FILES) {
  const steps = [], isFolder = (p) => Object.keys(files).some((f) => f.startsWith(`${p}/`));
  const at = {
    steps,
    fail: (status, message) => { throw Object.assign(new Error(message), { status }); },
    project: () => structuredClone(PROJECT),
    kind: (p) => (files[p] !== undefined ? 'file' : isFolder(p) ? 'folder' : null),
    names: namesOfPaths(Object.keys(files)),
    hiddenInside: () => null,
    there: (p) => files[p] !== undefined || isFolder(p), text: (p) => files[p] ?? null,
    move: async (from, to) => { steps.push(`move ${from} ${to}`); },
    remove: async (p, { trash }) => { steps.push(`remove ${p}`); return trash ? `.trash/${p}` : undefined; },
    save: async (pj, changed) => { steps.push(changed === false ? 'save, as it was' : 'save'); at.saved = pj; return pj; },
    putBack: async () => { steps.push('back'); },
    ...more,
  };
  return at;
}
const broken = async () => { throw new Error('no space left'); };

test('#9761 a file renamed: moved, then its entry, its language by its new name; the constraints file; what the save answers', async () => {
  const at = place();
  const pj = await renameIn(at, 'src/a.vhd', 'rtl/a.v');
  assert.deepEqual(at.steps, ['move src/a.vhd rtl/a.v', 'save']);
  assert.deepEqual(pj.files, [{ path: 'rtl/a.v', lang: 'verilog', role: 'design' }, entry('src/sub/b.vhd'), entry('c.vhd')]);
  assert.equal((await renameIn(place(), 'src/pins.ucf', 'pins.ucf')).constraints, 'pins.ucf');
});

test('#9761 a folder renamed: every entry in it follows, the constraints and the files taken out too', async () => {
  const pj = await renameIn(place(), 'src', 'rtl/in');
  assert.deepEqual(pj, { files: [entry('rtl/in/a.vhd'), entry('rtl/in/sub/b.vhd'), entry('c.vhd')], constraints: 'rtl/in/pins.ucf', excluded: ['rtl/in/old.vhd'] });
});

test('#9761 a rename refused: nothing moved, nothing saved, said by the names asked for', async () => {
  for (const [from, to, status, message] of [
    ['no.vhd', 'x.vhd', 404, "file 'no.vhd' not found"],
    ['src', 'src/in', 400, "cannot move 'src' into itself"],
    ['src/a.vhd', 'c.vhd', 409, "'c.vhd' already exists"],
    ['src/a.vhd', 'C.VHD', 409, "'C.VHD' already exists"],
    ['c.vhd', 'src/sub', 409, "'src/sub' already exists"],
    ['src/sub', 'src/a.vhd', 409, "'src/a.vhd' already exists"],
  ]) {
    const at = place();
    await assert.rejects(renameIn(at, from, to), said(status, message), `${from} ${to}`);
    assert.deepEqual(at.steps, []);
  }
  await assert.rejects(renameIn(place(), 'no.vhd', 'c.vhd', { from: './no.vhd', to: './c.vhd' }), said(404, "file './no.vhd' not found"));
  await assert.rejects(renameIn(place(), 'c.vhd', 'src/a.vhd', { from: './c.vhd', to: 'src//a.vhd' }), said(409, "'src//a.vhd' already exists"));
});

test('#9761 a name in another case is the file\'s own: its case renamed (#3536); a name that starts as the folder\'s is not in it', async () => {
  for (const [from, to] of [['c.vhd', 'C.vhd'], ['src/a.vhd', 'src/A.VHD'], ['src', 'SRC'], ['src', 'src2/x'], ['c.vhd', 'c.vhd']]) {
    const at = place();
    await renameIn(at, from, to);
    assert.deepEqual(at.steps, [`move ${from} ${to}`, 'save']);
  }
});

test('#9761 what a folder holds, checked by the place before it is moved or removed; a file renamed is not asked of', async () => {
  const at = place({ hiddenInside: (p) => `${p}/.git` });
  await assert.rejects(renameIn(at, 'src', 'rtl'), said(400, "'src': not renamed: the folder holds a hidden file or folder ('src/.git')"));
  await assert.rejects(deleteIn(at, 'p', 'src', { asked: './src' }), said(400, "'./src': not deleted: the folder holds a hidden file or folder ('src/.git')"));
  assert.deepEqual(at.steps, []);
  await renameIn(at, 'c.vhd', 'd.vhd');
  assert.deepEqual(at.steps, ['move c.vhd d.vhd', 'save']);
});

test('#9761 a new name by the import gate\'s rules, said as it was asked for', () => {
  assert.equal(newNameRefusal('src/a.vhd'), null);
  assert.match(newNameRefusal('a:b.v'), /^'a:b\.v': not renamed: /);
  assert.match(newNameRefusal('x.v ', './x.v '), /^'\.\/x\.v ': not renamed: /);
});

test('#9761 a file or a folder deleted: its entries with it, for good or to the trash; the constraints file deleted, none', async () => {
  const at = place();
  assert.equal(await deleteIn(at, 'p', 'src'), null);
  assert.deepEqual(at.steps, ['remove src', 'save']);
  assert.deepEqual(at.saved, { files: [entry('c.vhd')], constraints: null, excluded: [] });
  assert.equal(await deleteIn(place(), 'p', 'c.vhd', { trash: true }), '.trash/c.vhd');
  // (a file with no entry: the place told that its description is as it was)
  const none = place({}, { ...FILES, 'notes.txt': '' });
  await deleteIn(none, 'p', 'notes.txt');
  assert.deepEqual(none.steps, ['remove notes.txt', 'save, as it was']);
});

test('#9761 nothing there: a 404 when it must exist, else its entries alone go', async () => {
  const at = place();
  await assert.rejects(deleteIn(at, 'p', 'no.vhd', { mustExist: true }), said(404, "no file or folder 'no.vhd' in the project 'p'"));
  assert.deepEqual(at.steps, []);
  assert.equal(await deleteIn(at, 'p', 'no.vhd'), null);
  assert.deepEqual(at.steps, ['remove no.vhd', 'save, as it was']);
});

test('#9761 the bench whose part holds the project\'s device is not deleted (#7923); one that holds none is', async (t) => {
  const tmp = await scratchEnv('silinx-move-');
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  await (await import('../server/projects.js')).createProject({ name: 'p', board: 'basys2' });
  const read = JSON.parse(fs.readFileSync(path.join(process.env.SILINX_WORKSPACE, 'p', BENCH_PATH), 'utf8'));
  const held = place({}, { ...FILES, [BENCH_PATH]: JSON.stringify(read) });
  await assert.rejects(deleteIn(held, 'p', BENCH_PATH, { trash: true }), said(409, `${BENCH_PATH} holds the project's device (its board, device and settings): not deleted; take the device off the bench first`));
  assert.deepEqual(held.steps, []);
  const empty = place({}, { ...FILES, [BENCH_PATH]: JSON.stringify({ ...read, parts: [], wires: [] }) });
  await deleteIn(empty, 'p', BENCH_PATH);
  assert.equal(empty.steps[0], `remove ${BENCH_PATH}`);
});

test('#9761 half-way: a move or a removal that fails saves nothing; a save that fails has the file moved back, or put back, and says so', async () => {
  const stuck = { message: 'no space left' }, undone = { message: 'no space left\nNothing was changed: what was done before the error was taken back.' };
  const move = place({ move: broken });
  await assert.rejects(renameIn(move, 'src', 'rtl'), stuck);
  assert.deepEqual(move.steps, []);
  const removal = place({ remove: broken });
  await assert.rejects(deleteIn(removal, 'p', 'src', { trash: true }), stuck);
  assert.deepEqual(removal.steps, []);
  const moved = place({ save: broken });
  await assert.rejects(renameIn(moved, 'src', 'rtl'), undone);
  assert.deepEqual(moved.steps, ['move src rtl', 'move rtl src']);
  for (const trash of [true, false]) {
    const kept = place({ save: broken, removed: () => assert.fail('let go') });
    await assert.rejects(deleteIn(kept, 'p', 'src', { trash }), undone);
    assert.deepEqual(kept.steps, ['remove src', 'back']);
  }
  // (what could not be taken back, said)
  await assert.rejects(deleteIn(place({ save: broken, putBack: async () => { throw new Error('it is read-only'); } }), 'p', 'src'),
    { message: 'no space left\nWhat was done before the error could not all be taken back: src (it is read-only).' });
});
