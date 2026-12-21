// The browser edition's projects in a workspace folder changed there by another program (#9301, web/js/folder-watch.js,
// project-store.js folderStore): a file, a new one or the description written, renamed onto or deleted outside is never
// written over silently, as with the local server; the page is told of each change, and of none of Silinx's own writes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeDirectory, dump } from './fixtures/fs-access-fake.js';
import { folderStore, projectOps } from '../web/js/project-store.js';
import { listed, sameText, revisions } from '../web/js/folder-watch.js';
import { revisionedSaves } from '../core/project-desc-merge.js';
import { textTag } from '../core/text-tag.js';
import { diffScans } from '../core/scan-diff.js';

const REFUSED = /'src\/a\.vhd' was changed meanwhile \(by another window, tab or tool\): not written over/;
// a project P with src/a.vhd in a folder, its store and operations, and another program's hands on the disk
async function setup() {
  const root = fakeDirectory('w'), store = folderStore(root), ops = projectOps(() => store);
  const at = async (path, create = false) => {
    const parts = `P/${path}`.split('/'), last = parts.pop();
    let d = root;
    for (const p of parts) d = await d.getDirectoryHandle(p, { create });
    return { d, last };
  };
  const outside = {
    write: async (path, text) => { const { d, last } = await at(path, true); const w = await (await d.getFileHandle(last, { create: true })).createWritable(); await w.write(text); await w.close(); },
    remove: async path => { const { d, last } = await at(path); await d.removeEntry(last); },
  };
  const disk = async path => (await dump(root))[`P/${path}`];
  await ops.create({ name: 'P' });
  await ops.writeFile('P', 'src/a.vhd', 'one');
  // the page's side, as web/js/api-local.js has it
  const saves = revisionedSaves(async (name, body, etag) => { const saved = await ops.saveProject(name, body, { ifMatch: etag }); return { saved, etag: ops.etagOf(saved) }; });
  const open = async () => { const pj = await ops.project('P'); saves.read('P', ops.etagOf(pj), pj); return pj; };
  const told = [];
  const watch = () => store.watch('P', c => told.push(...c.map(x => `${x.path} ${x.kind}`)), { interval: 5 });
  const looks = () => new Promise(r => setTimeout(r, 60));
  return { store, ops, outside, disk, saves, open, told, watch, looks };
}

test('#9301 a file changed outside: a save refused (412, its tag now), the disk\'s kept; saved again once known, written', async () => {
  const { ops, outside, disk } = await setup();
  await outside.write('src/a.vhd', 'theirs');
  await assert.rejects(ops.writeFile('P', 'src/a.vhd', 'mine'), e => REFUSED.test(e.message) && e.status === 412 && e.tag === textTag('theirs'));
  assert.equal(await disk('src/a.vhd'), 'theirs');
  assert.equal(await ops.readFile('P', 'src/a.vhd'), 'theirs');
  await ops.writeFile('P', 'src/a.vhd', 'mine');
  assert.equal(await disk('src/a.vhd'), 'mine');
  // with the tag its writer read, checked with the disk's text (it was with the one kept in memory)
  await outside.write('src/a.vhd', 'theirs 2');
  await assert.rejects(ops.writeFile('P', 'src/a.vhd', 'mine 2', { ifMatch: textTag('mine') }), { status: 412 });
  assert.equal(await disk('src/a.vhd'), 'theirs 2');
});

test('#9321 a Latin-1 file changed outside by one accent: told, a save of text or of bytes refused, the disk\'s kept', async () => {
  const lat = t => Uint8Array.from(Buffer.from(t, 'latin1'));
  for (const mine of ['x\xe7y', lat('x\xe7y')]) {
    const { ops, outside } = await setup();
    await outside.write('src/a.vhd', lat('\xe1')); await ops.project('P');
    assert.equal(await ops.readFile('P', 'src/a.vhd'), '\xe1');
    await outside.write('src/a.vhd', lat('\xe3'));
    await assert.rejects(ops.writeFile('P', 'src/a.vhd', mine), e => REFUSED.test(e.message) && e.status === 412);
    assert.deepEqual(await ops.readFileBytes('P', 'src/a.vhd'), lat('\xe3'));
  }
});

test('#9301 the very text the disk has: written with no refusal', async () => {
  const { ops, outside, disk } = await setup();
  await outside.write('src/a.vhd', 'same');
  await ops.writeFile('P', 'src/a.vhd', 'same');
  assert.equal(await disk('src/a.vhd'), 'same');
});

test('#9301 a file made outside: not written over by a new file\'s save nor by a rename', async () => {
  const { ops, outside, disk } = await setup();
  await outside.write('src/new.vhd', 'theirs');
  await assert.rejects(ops.writeFile('P', 'src/new.vhd', 'mine'), { status: 412 });
  await outside.write('src/other.vhd', 'theirs too');
  await assert.rejects(ops.renameFile('P', 'src/a.vhd', 'src/other.vhd'), /'src\/other\.vhd' already exists/);
  assert.deepEqual([await disk('src/new.vhd'), await disk('src/other.vhd'), await disk('src/a.vhd')], ['theirs', 'theirs too', 'one']);
});

test('#9301 a file deleted outside: a save refused once, then written again; read, not found', async () => {
  const { ops, outside, disk } = await setup();
  await outside.remove('src/a.vhd');
  await assert.rejects(ops.writeFile('P', 'src/a.vhd', 'mine'), { status: 412 });
  assert.equal(await disk('src/a.vhd'), undefined);
  await assert.rejects(ops.readFile('P', 'src/a.vhd'), /file 'src\/a\.vhd' not found/);
  await ops.writeFile('P', 'src/a.vhd', 'mine');
  assert.equal(await disk('src/a.vhd'), 'mine');
});

test('#9301 a file changed outside, then renamed: the disk\'s text goes with it', async () => {
  const { ops, outside, disk } = await setup();
  await outside.write('src/a.vhd', 'theirs');
  await ops.renameFile('P', 'src/a.vhd', 'src/b.vhd');
  assert.equal(await disk('src/b.vhd'), 'theirs');
  assert.equal(await ops.readFile('P', 'src/b.vhd'), 'theirs');
});

test('#9301 silinx.json changed outside: the page\'s save merged into it, both changes kept', async () => {
  const { outside, disk, saves, open } = await setup();
  const pj = await open();
  const theirs = JSON.parse(await disk('silinx.json'));
  theirs.files.push({ path: 'src/theirs.vhd', lang: 'vhdl', role: 'design' });
  await outside.write('silinx.json', JSON.stringify(theirs));
  pj.simTop = 'tb_mine';
  await saves.save('P', pj);
  const now = JSON.parse(await disk('silinx.json'));
  assert.equal(now.simTop, 'tb_mine');
  assert.deepEqual(now.files.map(f => f.path), ['src/a.vhd', 'src/theirs.vhd']);
  assert.ok(pj.files.some(f => f.path === 'src/theirs.vhd'), 'the page\'s own description has it too');
});

test('#9301 silinx.json changed outside: a new source\'s row added to it, not written over', async () => {
  const { ops, outside, disk } = await setup();
  const theirs = JSON.parse(await disk('silinx.json'));
  await outside.write('silinx.json', JSON.stringify({ ...theirs, files: [...theirs.files, { path: 'src/theirs.vhd', lang: 'vhdl', role: 'design' }] }));
  await ops.writeFile('P', 'src/mine.vhd', 'mine');
  assert.deepEqual(JSON.parse(await disk('silinx.json')).files.map(f => f.path).sort(), ['src/a.vhd', 'src/mine.vhd', 'src/theirs.vhd']);
});

test('#9301 silinx.json left not JSON outside (a merge\'s marks): not written over, said', async () => {
  const { store, outside, disk } = await setup();
  const { json } = await store.load('P');
  await outside.write('silinx.json', '<<<<<<< HEAD\n{}');
  await assert.rejects(store.saveJson('P', { ...json, top: 'x' }), /silinx\.json was changed outside Silinx and is not valid JSON .*: not written over/);
  assert.equal(await disk('silinx.json'), '<<<<<<< HEAD\n{}');
});

test('#9301 the page told: a file changed, made and deleted outside, silinx.json; a hidden file and build/ not; none after it leaves', async () => {
  const { outside, told, watch, looks } = await setup();
  const stop = watch();
  await outside.write('src/a.vhd', 'theirs');
  await looks();
  assert.deepEqual(told.splice(0), ['src/a.vhd changed']);
  await outside.write('src/n.vhd', 'new');
  await outside.write('.git/index', 'x');
  await outside.write('build/out.txt', 'x');
  await looks();
  assert.deepEqual(told.splice(0), ['src/n.vhd created']);
  await outside.remove('src/n.vhd');
  await looks();
  assert.deepEqual(told.splice(0), ['src/n.vhd deleted']);
  await outside.write('silinx.json', '{"name":"P","files":[]}');
  await looks();
  assert.deepEqual(told.splice(0), ['silinx.json changed']);
  stop();
  await outside.write('src/a.vhd', 'theirs 2');
  await looks();
  assert.deepEqual(told, []);
});

test('#9301 a change found by a save or a read before the look: told at once, once', async () => {
  const { ops, store, outside, told } = await setup();
  const stop = store.watch('P', c => told.push(...c.map(x => `${x.path} ${x.kind}`)), { interval: 60_000 });
  await outside.write('src/a.vhd', 'theirs');
  await assert.rejects(ops.writeFile('P', 'src/a.vhd', 'mine'), { status: 412 });
  assert.deepEqual(told.splice(0), ['src/a.vhd changed']);
  await outside.write('src/a.vhd', 'theirs 2');
  assert.equal(await ops.readFile('P', 'src/a.vhd'), 'theirs 2');
  await ops.project('P');
  assert.deepEqual(told, ['src/a.vhd changed']);
  stop();
});

test('#9301 Silinx\'s own writes: none told (a save, a new file, a rename, a delete, the description, a byte order mark, build/)', async () => {
  const { ops, saves, open, told, watch, looks } = await setup();
  const stop = watch();
  await ops.writeFile('P', 'src/a.vhd', 'two');
  await ops.writeFile('P', 'src/bom.vhd', '\uFEFFentity');
  await looks();
  await ops.writeFile('P', 'src/bom.vhd', '\uFEFFentity 2');
  await ops.writeFile('P', 'build/x.txt', 'x');
  await ops.renameFile('P', 'src/a.vhd', 'src/b.vhd');
  await looks();
  await ops.deleteFile('P', 'src/b.vhd');
  const pj = await open();
  await saves.save('P', { ...pj, simTop: 'tb' });
  await saves.save('P', { ...pj, simTop: 'tb2' });
  await looks();
  assert.deepEqual(told, []);
  stop();
});

test('the folder watch\'s parts: what is listed, a text as a file gives it back, the scans, the revisions', () => {
  assert.deepEqual(['src/a.vhd', 'src/build/a.vhd', 'build/a', 'build', '.git/x', 'src/.x', 'silinx.json'].map(listed), [true, true, false, false, false, false, false]);
  assert.ok(sameText('\uFEFFa', 'a') && sameText(null, null) && !sameText(null, '') && !sameText('a', 'b'));
  assert.deepEqual(diffScans(new Map([['a', '1'], ['b', 1]]), new Map([['a', 1], ['c', 1]]), (x, y) => String(x) === String(y)), [{ path: 'b', kind: 'deleted' }, { path: 'c', kind: 'created' }]);
  const r = revisions(), sent = r.mark({}, { top: 'a' });
  r.require('P', { top: 'a' }, r.of(sent));
  r.require('P', { top: 'b' }, null);
  assert.throws(() => r.require('P', { top: 'b' }, r.of(sent)), e => e.status === 412 && e.project.top === 'b' && e.etag === r.of(e.project));
});
