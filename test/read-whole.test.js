// #9931 A project read for a version (or a merge) while its files change: read again, whole, when a file went away or was
// moved meanwhile, never a version that fails for it, nor one that leaves a file out; a file that is there and cannot be
// read still fails, said by its name. On the server's projects and on the browser edition's workspace folder.
import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { fakeDirectory } from './fixtures/fs-access-fake.js';
import { memStorage } from './fixtures/mem-storage.js';
import { folderStore, browserStore, projectOps } from '../web/js/project-store.js';
import { localMergeStorage } from '../web/js/merge-local.js';
import { autoVersions } from '../core/versions.js';
import { changedInRead, readWhole, sameFiles } from '../core/file-bytes.js';

let tmp;
before(async () => { tmp = fs.realpathSync(await scratchEnv('silinx-whole-')); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const P = await import('../server/projects.js');
const { mergeStorage } = await import('../server/merge-projects.js');
const { saveVersion, serverVersions, versionBefore } = await import('../server/versions.js');
const { errorBody } = await import('../server/http-errors.js');

const FILES = { 'aa/one.vhd': '-- one\n', 'src/two.vhd': '-- two\n', 'zz/three.vhd': '-- three\n' };
let n = 0;

test('readWhole: read again only for a change, a few times, then refused with what changed; any other error at once', async () => {
  let k = 0;
  assert.equal(await readWhole(async () => { if (++k < 3) throw changedInRead('a went away'); return k; }, { wait: 0 }), 3);
  k = 0;
  await assert.rejects(readWhole(async () => { k++; throw changedInRead('a went away'); }, { tries: 4, wait: 0 }), { status: 409, unsettled: true, message: 'the project kept changing while it was read (a went away): try again' });
  assert.equal(k, 4);
  k = 0;
  await assert.rejects(readWhole(async () => { k++; throw new Error('no'); }, { wait: 0 }), { message: 'no' });
  assert.equal(k, 1);
  const m = o => new Map(Object.entries(o));
  sameFiles(m({ a: '1', b: '1' }), m({ b: '1', a: '1' }));
  assert.throws(() => sameFiles(m({ a: '1', b: '1' }), m({ b: '1' })), { changedInRead: true, message: 'a went away' });
  assert.throws(() => sameFiles(m({ a: '1' }), m({ a: '1', c: '1' })), { changedInRead: true, message: 'c was added' });
  assert.throws(() => sameFiles(m({ a: '1' }), m({ a: '2' })), { changedInRead: true, message: 'a was written' });
  // (ISE's project, never read; a device's firmware, a build's: a user's own build/ folder of sources compared)
  sameFiles(m({ 'p.xise': '1', 'uno/build/uno.hex': '1' }), m({ 'uno/build/uno.hex': '2', 'pico/build/pico.hex': '1' }));
  assert.throws(() => sameFiles(m({}), m({ 'src/build/a.vhd': '1' })), { message: 'src/build/a.vhd was added' });
});

// ---------------------------------------------------------------- the server's projects
// a project, and the server's module with `then(list number)` run after each list of its files
async function project(then) {
  const name = `W${++n}`;
  await P.createProject({ name });
  for (const [f, t] of Object.entries(FILES)) await P.writeFile(name, f, t);
  const at = f => path.join(P.projectDir(name), f);
  let lists = 0;
  return { name, at, lists: () => lists, P: { ...P, fileTree: async x => { const t = await P.fileTree(x); lists++; await then?.(lists, at, name); return t; } } };
}
const mine = r => Object.fromEntries(Object.entries(r.files).filter(([k]) => /^(aa|src|zz|new)\//.test(k)));

test('server: a file removed between the list and its read: the version kept, of the project without it', async () => {
  const p = await project((k, at) => { if (k === 1) fs.rmSync(at('src/two.vhd')); });
  const r = await saveVersion(p.P, p.name, { label: 'one' });
  assert.equal(r.warning, undefined);
  const { 'src/two.vhd': gone, ...left } = FILES;   // eslint-disable-line no-unused-vars
  assert.deepEqual(mine(await serverVersions(p.P).read(p.name, r.version.id)), left);
});

test('server: a file moved into a folder listed already, a device\'s folder renamed: in the version, at its new place', async () => {
  // (the list as walk gives it when the file moves from zz/ to aa/ between the two folders: in neither)
  const p = await project();
  let k = 0;
  const moving = { ...P, fileTree: async x => {
    const t = await P.fileTree(x);
    if (++k > 1) return t;
    fs.renameSync(p.at('zz/three.vhd'), p.at('aa/three.vhd'));
    return t.filter(f => f !== 'zz/three.vhd');
  } };
  assert.deepEqual(mine(await mergeStorage(moving).read(p.name)), { 'aa/one.vhd': FILES['aa/one.vhd'], 'aa/three.vhd': FILES['zz/three.vhd'], 'src/two.vhd': FILES['src/two.vhd'] });
  const q = await project((i, at) => { if (i === 1) fs.renameSync(at('aa'), at('new')); });
  assert.deepEqual(mine(await mergeStorage(q.P).read(q.name)), { 'new/one.vhd': FILES['aa/one.vhd'], 'src/two.vhd': FILES['src/two.vhd'], 'zz/three.vhd': FILES['zz/three.vhd'] });
});

test('server: silinx.json written while the files are read: the description of the files read', async () => {
  const p = await project(async (k, at, name) => { if (k === 1) await P.updateProject(name, pj => { pj.stimuli = { a: 1 }; }); });
  assert.deepEqual((await mergeStorage(p.P).read(p.name)).json.stimuli, { a: 1 });
});

test('server: a file saved while the others are read: every file as it is after', async () => {
  let once = false;
  const p = await project();
  const saving = { ...P, safeJoin: (dir, rel) => {   // (as zz/three.vhd is about to be read, the first one written again)
    if (rel === 'zz/three.vhd' && !once) { once = true; fs.writeFileSync(p.at('aa/one.vhd'), '-- ONE\n'); fs.writeFileSync(p.at('zz/three.vhd'), '-- THREE\n'); }
    return P.safeJoin(dir, rel);
  } };
  assert.deepEqual(mine(await mergeStorage(saving).read(p.name)), { 'aa/one.vhd': '-- ONE\n', 'src/two.vhd': FILES['src/two.vhd'], 'zz/three.vhd': '-- THREE\n' });
});

test('server: a build that writes all the time never holds a version back: saved at the first try', async () => {
  const p = await project((k, at) => {
    for (const f of [`build/n${k}.txt`, `build/nodes/uno/n${k}.txt`, `.silinx/n${k}`, 'uno/build/uno.hex', 'old.xise']) { fs.mkdirSync(path.dirname(at(f)), { recursive: true }); fs.writeFileSync(at(f), `${k}`); }
  });
  assert.equal((await saveVersion(p.P, p.name)).saved, true);
  assert.equal(p.lists(), 2);   // (before the read and after it)
});

test('server: a project that never stops changing: refused with what changed, no version, the command told why', async () => {
  const p = await project((k, at) => fs.writeFileSync(at(`src/n${k}.vhd`), ''));
  await assert.rejects(saveVersion(p.P, p.name), e => {
    assert.deepEqual(errorBody(e), { status: 409, body: { error: e.message } });
    assert.match(e.message, /^the project kept changing while it was read \(src\/n\d+\.vhd was added\): try again$/);
    return true;
  });
  const v = await versionBefore(p.P, p.name, 'before-merge');
  assert.match(v.error, /^the project kept changing while it was read/);
  assert.equal(v.unsettled, true);
  assert.deepEqual(await serverVersions(p.P).list(p.name), []);
});

test('server: a file that is there and cannot be read fails at once, said by its name, no path of the server\'s', { skip: process.platform === 'win32' || process.getuid?.() === 0 ? 'no file mode refuses this user' : false }, async () => {
  const p = await project();
  fs.chmodSync(p.at('src/two.vhd'), 0);
  try {
    await assert.rejects(saveVersion(p.P, p.name), e => { assert.deepEqual(errorBody(e), { status: 500, body: { error: 'src/two.vhd: could not be read (EACCES)' } }); return true; });
    assert.equal(p.lists(), 2);   // (listed, and looked for once more: not read again)
  } finally { fs.chmodSync(p.at('src/two.vhd'), 0o644); }
});

test('server: read under the project\'s lock, held by its caller: it never waits for itself', async () => {
  const p = await project((k, at) => { if (k === 1) fs.rmSync(at('src/two.vhd')); });
  const r = await P.lockProject(p.name, () => mergeStorage(p.P).read(p.name));
  assert.equal(r.files['src/two.vhd'], undefined);
});

test('server: a project of before whose version cannot be kept, changing as it opens: not migrated, no error; migrated at its next opening', async () => {
  const { migrateOnOpen } = await import('../server/bench-migrate.js');
  let busy = true;
  const p = await project((k, at) => { if (busy) fs.writeFileSync(at(`src/n${k}.vhd`), ''); });
  // (format 3's bench, in its folder)
  fs.mkdirSync(p.at('bench')); fs.writeFileSync(p.at('bench/bench.circ.json'), '{"format":"silinx-circuit","version":1,"parts":[],"wires":[]}');
  fs.rmSync(p.at('bench.circ.json'), { force: true });
  await assert.rejects(migrateOnOpen(p.P, p.name), { unsettled: true });   // (its callers', the route's and the MCP's: null)
  assert.deepEqual([fs.existsSync(p.at('bench.circ.json')), await serverVersions(p.P).list(p.name)], [false, []]);
  busy = false;
  assert.ok(await migrateOnOpen(p.P, p.name));
  assert.equal(fs.existsSync(p.at('bench.circ.json')), true);
  assert.equal((await serverVersions(p.P).list(p.name)).at(-1).reason, 'before-migrate');
});

test('a version saved on its own refused because the project kept changing: tried again, later each time, till it is kept; any other error, not; none once stopped', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const at = [], unsettled = Object.assign(new Error('changing'), { unsettled: true });
    let now = 0, fails = 2, error = unsettled;
    const pass = async ms => { for (let i = 0; i < ms; i += 10) { mock.timers.tick(10); now += 10; await new Promise(r => setImmediate(r)); } };
    const changed = autoVersions(async () => { at.push(now); if (fails-- > 0) throw error; }, { quiet: 40 });
    changed('P'); await pass(1000);
    assert.deepEqual(at, [40, 120, 280]);
    at.length = 0; now = 0; fails = 9; error = new Error('no such project');
    changed('P'); await pass(1000);
    assert.deepEqual(at, [40]);
    at.length = 0; now = 0; error = unsettled;
    changed('P'); await pass(50); changed.cancel(); await pass(1000);
    assert.deepEqual(at, [40]);
  } finally { mock.timers.reset(); }
});

// ---------------------------------------------------------------- the browser edition's
const LATIN = Uint8Array.from(Buffer.from('-- sele\xe7\xe3o\n', 'latin1'));
async function folder() {
  const name = `F${++n}`, root = fakeDirectory('ws'), store = folderStore(root), ops = projectOps(() => store, {});
  await ops.create({ name });
  for (const [f, t] of Object.entries(FILES)) await ops.writeFile(name, f, t);
  const dir = await root.getDirectoryHandle(name), children = d => dir._node.children.get(d).children;
  const S = localMergeStorage({ store: () => store, ops, snapshots: () => ({ read: async () => null }), storage: () => memStorage() });
  return { name, store, S, children, root: dir._node.children };
}
// the node's file, `then(times)` run as it is opened
function onOpen(node, then) {
  let k = 0;
  const data = node.data;
  Object.defineProperty(node, 'data', { configurable: true, get() { then(++k); return data; } });
}
const notFound = () => { throw new DOMException('gone', 'NotFoundError'); };

test('workspace folder: a file another program removes between the list and its read: the project read again', async () => {
  const f = await folder(), src = f.children('src');
  onOpen(src.get('two.vhd'), k => { if (k === 2) { src.delete('two.vhd'); notFound(); } });   // (1: its stamp)
  const { 'src/two.vhd': gone, ...left } = FILES;   // eslint-disable-line no-unused-vars
  assert.deepEqual(mine(await f.S.read(f.name)), left);
});

test('workspace folder: a file moved into a folder read already is in the version', async () => {
  const f = await folder(), aa = f.children('aa'), zz = f.children('zz');
  onOpen(f.children('src').get('two.vhd'), k => { if (k === 2) { aa.set('three.vhd', zz.get('three.vhd')); zz.delete('three.vhd'); } });
  assert.deepEqual(mine(await f.S.read(f.name)), { 'aa/one.vhd': FILES['aa/one.vhd'], 'aa/three.vhd': FILES['zz/three.vhd'], 'src/two.vhd': FILES['src/two.vhd'] });
});

test('workspace folder: a file saved while the others are read, as it is after; a build that writes all the time holds nothing back', async () => {
  const f = await folder(), aa = f.children('aa'), dir = f.children('src'), top = f.root;
  onOpen(dir.get('two.vhd'), k => { if (k === 2) aa.set('one.vhd', { kind: 'file', data: new TextEncoder().encode('-- ONE, longer\n'), lastModified: 5 }); });
  assert.equal((await f.S.read(f.name)).files['aa/one.vhd'], '-- ONE, longer\n');
  let opened = 0;
  onOpen(dir.get('two.vhd'), k => {
    opened = k;
    top.set('build', { kind: 'directory', children: new Map([[`n${k}`, { kind: 'file', data: new Uint8Array(k), lastModified: k }]]) });
    top.set('uno', { kind: 'directory', children: new Map([['build', { kind: 'directory', children: new Map([['uno.hex', { kind: 'file', data: new Uint8Array(k).fill(48), lastModified: k }]]) }]]) });
  });
  await f.S.read(f.name);
  assert.equal(opened, 3);   // (its stamp, its read, its stamp: once each)
});

test('workspace folder: a project of before whose version cannot be kept, changing as it opens: opened as it is, migrated at its next opening', async () => {
  const root = fakeDirectory('ws'), store = folderStore(root);
  let busy = true, kept = 0;
  const ops = projectOps(() => store, {}, { beforeMigrate: async () => { if (busy) throw Object.assign(new Error('changing'), { unsettled: true }); kept++; } });
  await ops.create({ name: 'Old' });
  const children = root._node.children.get('Old').children, bench = children.get('bench.circ.json') ?? { kind: 'file', data: new TextEncoder().encode('{"format":"silinx-circuit","version":1,"parts":[],"wires":[]}'), lastModified: 1 };
  children.delete('bench.circ.json');
  children.set('bench', { kind: 'directory', children: new Map([['bench.circ.json', bench]]) });
  assert.ok((await ops.project('Old')).fileTree.includes('bench/bench.circ.json'));
  assert.equal(kept, 0);
  busy = false;
  assert.ok((await ops.project('Old')).fileTree.includes('bench.circ.json'));
  assert.equal(kept, 1);
});

test('workspace folder: a file that stays unreadable is said by its name, never left out; a refusal at once', async () => {
  const f = await folder(), two = f.children('src').get('two.vhd');
  onOpen(two, () => { throw new DOMException('the disk', 'NotReadableError'); });
  await assert.rejects(f.S.read(f.name), { status: 409, message: 'the project kept changing while it was read (src/two.vhd could not be read: the disk): try again' });
  let k = 0;
  Object.defineProperty(two, 'data', { configurable: true, get() { k++; throw new DOMException('no permission', 'NotAllowedError'); } });
  await assert.rejects(f.S.read(f.name), { name: 'NotAllowedError' });
  assert.equal(k, 1);
});

test('workspace folder: a Latin-1 file whose bytes are not read is never kept as its text decoded', async () => {
  const f = await folder();
  f.children('src').set('l.vhd', { kind: 'file', data: LATIN, lastModified: 1 });
  const read = f.store.readBinary;
  let k = 0;
  f.store.readBinary = async (...a) => (++k === 1 ? null : read(...a));
  const r = await f.S.read(f.name);
  assert.deepEqual([r.files['src/l.vhd'], r.bytes['src/l.vhd'], k], [undefined, LATIN, 2]);
  f.store.readBinary = async () => { throw new Error('the disk'); };
  await assert.rejects(f.S.read(f.name), { message: 'the disk' });
});

test('the browser\'s own storage: a project is one entry, read whole, an accented text as it is', async () => {
  const st = memStorage(), store = browserStore(() => st), ops = projectOps(() => store, {});
  await ops.create({ name: 'B' });
  await ops.writeFile('B', 'src/a.vhd', '-- seleção\n');
  const S = localMergeStorage({ store: () => store, ops, snapshots: () => ({ read: async () => null }), storage: () => st });
  assert.equal((await S.read('B')).files['src/a.vhd'], '-- seleção\n');
});
