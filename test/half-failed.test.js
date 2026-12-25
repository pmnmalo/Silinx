// A change of a project of which a step fails (#9761, difference 22): the project is as it was, in every place it is kept
// in, and the error says so. Each step failing in turn: test/stores-table.test.js. Here what that table does not see: the
// bytes put back, a folder the picked folder half removes, a copy that does not read back as its original, an undo that
// fails too, and a new project made of an example.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { takenBack } from '../core/take-back.js';
import { textOfBytes } from '../core/file-bytes.js';
import { scratchEnv } from './server-helpers.js';
import { fakeDirectory } from './fixtures/fs-access-fake.js';
import { folderStore, projectOps } from '../web/js/project-store.js';

const tmp = fs.realpathSync(await scratchEnv('silinx-half-'));
const P = await import('../server/projects.js'), trust = await import('../server/trust-store.js');
const { browserPlace, folderPlace, restore, serverPlace, FULL } = await import('./stores-table-lib.mjs');
const PLACES = { server: serverPlace(P, null, tmp), browser: browserPlace, folder: folderPlace };
after(() => { restore(); fs.rmSync(tmp, { recursive: true, force: true }); });
const NOTHING = 'Nothing was changed: what was done before the error was taken back.';
const JSON_ = `${JSON.stringify({ name: 'p', version: 7, files: [{ path: 'src/a.vhd', lang: 'vhdl', role: 'design' }, { path: 'src/sub/b.vhd', lang: 'vhdl', role: 'design' }] }, null, 2)}\n`;
async function filled(place) {
  for (const [f, t] of [['src/a.vhd', 'A'], ['src/sub/b.vhd', 'B'], ['src/new.vhd', new Uint8Array([45, 45, 32, 0xe9, 10])], ['silinx.json', JSON_]]) await place.put(`p/${f}`, t);
  return place;
}

test('#9761 takenBack: the steps undone, the last first; nothing done, the error as it is; an inner one\'s words said once', async () => {
  const log = [], no = () => { throw new Error('no'); };
  assert.equal(await takenBack(async (undo) => { undo('a', no); return 5; }), 5);
  await assert.rejects(takenBack(no), { message: 'no' });
  await assert.rejects(takenBack(async (undo) => { undo('a', () => log.push('a')); undo('b', async () => log.push('b')); no(); }), { message: `no\n${NOTHING}` });
  assert.deepEqual(log, ['b', 'a']);
  const inner = (back) => takenBack(async (undo) => { undo('in', back); no(); });
  await assert.rejects(takenBack(async (undo) => { undo('out', () => {}); await inner(() => {}); }), { message: `no\n${NOTHING}` });
  // (what the inner one could not take back is still said, by the outer one too)
  const stuck = () => { throw new Error('locked'); };
  await assert.rejects(takenBack(async (undo) => { undo('out', () => {}); await inner(stuck); }), { message: 'no\nWhat was done before the error could not all be taken back: in (locked).' });
  await assert.rejects(takenBack(async (undo) => { undo('out', stuck); await inner(stuck); }), { message: 'no\nWhat was done before the error could not all be taken back: in (locked), out (locked).' });
});

test('#9761 a file with no entry written over, its entry not saved: its bytes as they were, not UTF-8 ones too', async () => {
  for (const [kind, make] of Object.entries(PLACES)) {
    let failed = 0;
    for (let k = 1; ; k++) {
      const place = await filled(make()), was = await place.disk();
      const { error, steps } = await place.failing(k, () => place.ops.write('p', 'src/new.vhd', '-- \u20ac\n'));
      if (steps < k) { assert.equal(error, null); break; }
      assert.deepEqual(await place.disk(), was, `${kind}, step ${k}`);
      assert.ok(error.message.includes(FULL), kind);
      if (error.message.endsWith(`\n${NOTHING}`)) failed++;
    }
    assert.ok(failed > 0, `${kind}: a step after the file's`);
  }
});

test('#9761 a new project of an example: none of it left, its trust neither, or all of it', async () => {
  const o = { name: 'n', template: 'blinky-fpga', board: 'nexys2' }, good = PLACES.server();
  await good.ops.create(o);
  const whole = await good.disk();
  let failed = 0;
  for (let k = 1; ; k++) {
    const place = PLACES.server(), { error, steps } = await place.failing(k, () => place.ops.create(o)), dir = path.join(process.env.SILINX_WORKSPACE, 'n');
    if (steps < k) break;
    if (!error) { assert.deepEqual(await place.disk(), whole, `step ${k}`); continue; }
    failed++;
    assert.equal(error.message, `${FULL}\n${NOTHING}`);
    assert.deepEqual([fs.existsSync(dir), trust.isRecorded(dir)], [false, false], `step ${k}`);
    await place.ops.create(o);   // (its name free: made again)
    assert.deepEqual(await place.disk(), whole, `step ${k}, again`);
  }
  assert.ok(failed > 3);
  // (one refused before anything is made says nothing of it; the project of that name stays)
  await assert.rejects(P.createProject(o), { message: "project 'n' already exists" });
  assert.deepEqual(fs.existsSync(path.join(process.env.SILINX_WORKSPACE, 'n', 'silinx.json')), true);
});

test('#9761 deleting what is not there, with no need of it: nothing to do; inside a file, refused', async () => {
  const { ops, disk } = await filled(PLACES.server()), was = await disk();
  assert.deepEqual(await ops.remove('p', 'src/no.vhd', { mustExist: false }), { trashed: null });
  await assert.rejects(ops.remove('p', 'src/a.vhd/x', { mustExist: false }), { status: 400, message: "'src/a.vhd' is a file, not a folder" });
  assert.deepEqual(await disk(), was);
});

// (Windows says ENOENT inside a file, where the others say ENOTDIR, and `force` passes over it)
test('#10652 deleting inside a file is refused on Windows as on the others', async (t) => {
  const { ops, disk } = await filled(PLACES.server()), was = await disk();
  for (const name of ['rm', 'lstat', 'stat']) {
    const real = fs.promises[name];
    t.mock.method(fs.promises, name, (p, o) => real.call(fs.promises, p, o).catch((e) => {
      if (e.code !== 'ENOTDIR') throw e;
      if (name === 'rm' && o?.force) return;
      throw Object.assign(new Error(e.message.replace('ENOTDIR', 'ENOENT')), { code: 'ENOENT', syscall: e.syscall, path: e.path });
    }));
  }
  for (const rel of ['src/a.vhd/x', 'src/a.vhd/x/y']) await assert.rejects(ops.remove('p', rel, { mustExist: false }), { status: 400, message: "'src/a.vhd' is a file, not a folder" });
  assert.deepEqual(await ops.remove('p', 'src/no.vhd', { mustExist: false }), { trashed: null });
  assert.deepEqual(await disk(), was);
});

// the picked folder, its handles' `removeEntry` replaced for one entry's name, once
async function picked(name, instead) {
  const place = await filled(folderPlace()), proto = Object.getPrototypeOf(fakeDirectory('x')), real = proto.removeEntry;
  proto.removeEntry = async function (n, o) { if (n !== name) return real.call(this, n, o); proto.removeEntry = real; return instead(this, n, (d, e) => real.call(d, e, { recursive: true })); };
  return { place, was: await place.disk(), done: () => { proto.removeEntry = real; } };
}
// (one of its files gone, the rest held by another program)
const halfRemoved = async (dir, name, remove) => { await remove(await dir.getDirectoryHandle(name), 'a.vhd'); throw new Error('in use'); };

test('#9761 the picked folder half removes a folder: whole again from its copy, renamed or deleted; a project deleted too', async () => {
  for (const run of [(o) => o.rename('p', 'src', 'rtl'), (o) => o.remove('p', 'src'), (o) => o.remove('p', 'src', { trash: true })]) {
    const { place, was, done } = await picked('src', halfRemoved);
    await assert.rejects(run(place.ops), { message: 'in use' });
    done();
    assert.deepEqual(await place.disk(), was);
    assert.deepEqual(await place.ops.read('p', 'src/a.vhd'), 'A');
  }
  const { place, was, done } = await picked('p', async (root, name, remove) => { await remove(await root.getDirectoryHandle(name), 'silinx.json'); throw new Error('in use'); });
  await assert.rejects(place.ops.removeProject('p'), { message: 'in use' });
  done();
  assert.deepEqual(await place.disk(), was);
});

test('#9761 what cannot be made whole again: its complete copy kept, and the error says where', async () => {
  for (const [run, message, copy] of [
    [(o) => o.rename('p', 'src', 'rtl'), /^'src' was copied to 'rtl', but 'src' could not be removed entirely \(in use\)/, 'p/rtl'],
    [(o) => o.remove('p', 'src', { trash: true }), /^'src' could not be removed entirely \(in use\), nor made whole again \(.+\): its complete copy is in '\.trash\/p-\d+\/src'$/, '.trash/'],
    [(o) => o.removeProject('p'), /^'p' could not be deleted entirely \(in use\), nor made whole again \(.+\): its complete copy is in '\.trash\/p-\d+'$/, '.trash/'],
  ]) {
    const project = String(run).includes('removeProject'), files = Object.getPrototypeOf(await (await fakeDirectory('y').getFileHandle('f', { create: true }))), write = files.createWritable;
    const { place, done } = await picked(project ? 'p' : 'src', async (dir, name, remove) => {
      files.createWritable = async () => { throw new Error(FULL); };
      const at = await dir.getDirectoryHandle(name);
      return halfRemoved(project ? at : dir, 'src', remove);
    });
    try { await assert.rejects(run(place.ops), { message }); } finally { files.createWritable = write; done(); }
    const kept = Object.entries(await place.disk()).filter(([f]) => f.startsWith(copy));
    for (const t of ['A', 'B']) assert.ok(kept.some(([, x]) => x === t), `${copy}: ${t}`);
  }
});

test('#9761 the picked folder: a copy that does not read back as its original, the original is not removed', async () => {
  const root = fakeDirectory('short'), ops = projectOps(() => folderStore(root), {});
  await ops.create({ name: 'p' });
  await ops.writeFile('p', 'src/a.vhd', 'ABC');
  const files = Object.getPrototypeOf(await root.getFileHandle('f', { create: true })), write = files.createWritable;
  files.createWritable = async function (...a) { const w = await write.apply(this, a); return { ...w, write: async (d) => w.write(textOfBytes(new Uint8Array(d)).slice(1)) }; };
  try {
    await assert.rejects(ops.renameFile('p', 'src/a.vhd', 'src/b.vhd'), { message: "'src/b.vhd' was not copied whole" });
    await assert.rejects(ops.renameFile('p', 'src', 'rtl'), { message: "'a.vhd' was not copied whole" });
    await assert.rejects(ops.deleteFile('p', 'src/a.vhd', { trash: true }), { message: "'src/a.vhd' was not copied whole" });
  } finally { files.createWritable = write; }
  const { fileTree } = await ops.project('p');
  assert.deepEqual(fileTree.filter((f) => /\.vhd$/.test(f)), ['src/a.vhd']);
  assert.equal(await ops.readFile('p', 'src/a.vhd'), 'ABC');
});

// (#9761: 22 copied it to the .trash first, so nothing could be deleted on a full disk)
test('#9761 regression: a full disk in the picked folder: a file is still deleted for good, its bytes put back when its entry cannot be saved', async () => {
  const files = Object.getPrototypeOf(await fakeDirectory('y').getFileHandle('f', { create: true })), write = files.createWritable;
  const dirs = Object.getPrototypeOf(fakeDirectory('x')), remove = dirs.removeEntry;
  // (the disk full until a file of the project is removed from it; `after`: the writes that fail then too)
  const full = async (run, after = 0) => {
    const place = await filled(folderPlace()), was = await place.disk();
    let freed = false;
    files.createWritable = async function (...a) { if (!freed || after-- > 0) throw new Error(FULL); return write.apply(this, a); };
    dirs.removeEntry = async function (n, o) { const r = await remove.call(this, n, o); if (/\.vhd$/.test(n)) freed = true; return r; };
    try { return { was, error: await run(place.ops).then(() => null, (e) => e.message), place, now: await place.disk() }; } finally { files.createWritable = write; dirs.removeEntry = remove; }
  };
  for (const f of ['src/new.vhd', 'src/a.vhd']) {
    const { was, error, now, place } = await full((o) => o.remove('p', f)), { [`p/${f}`]: gone, ...rest } = was;
    assert.equal(error, null);
    assert.ok(gone);
    assert.deepEqual(Object.keys(now), Object.keys(rest));   // (nothing in the .trash)
    assert.deepEqual((await place.ops.project('p')).files.map((x) => x.path), ['src/a.vhd', 'src/sub/b.vhd'].filter((x) => x !== f));
  }
  // its entry not saved: back, the same bytes, not UTF-8 ones too
  for (const f of ['src/new.vhd', 'src/a.vhd']) {
    const { was, error, now } = await full((o) => o.remove('p', f), 1);
    assert.deepEqual([error, now], [`${FULL}\n${NOTHING}`, was]);
  }
  // to the .trash, where the user finds it, or a folder: refused, all of it there
  for (const run of [(o) => o.remove('p', 'src/a.vhd', { trash: true }), (o) => o.remove('p', 'src')]) {
    const { was, error, now } = await full(run);
    assert.deepEqual([error, now], [FULL, was]);
  }
});
