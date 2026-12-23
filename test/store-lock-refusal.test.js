// The browser edition's operations under the browser's Web Locks (web/js/project-store.js underWebLock, #9897): one that is
// refused is refused to its caller alone. Firefox says a lock's callback whose promise fails as an uncaught error of the
// page, though the caller catches the request's: the locks of these tests note it, as Firefox does.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeDirectory } from './fixtures/fs-access-fake.js';
import { fakeIndexedDB } from './fixtures/fake-idb.js';
import { memStorage } from './fixtures/mem-storage.js';
import { browserStore, folderStore, projectOps, underWebLock } from '../web/js/project-store.js';
import { localVersions } from '../web/js/versions-local.js';

// one holder of a name at a time; `uncaught`: the callbacks' own failures
const firefoxLocks = () => {
  const last = new Map(), uncaught = [];
  return { uncaught, request: (key, fn) => {
    const r = (last.get(key) ?? Promise.resolve()).then(() => { const p = Promise.resolve(fn()); p.catch((e) => uncaught.push(e.message)); return p; });
    last.set(key, r.catch(() => {}));
    return r;
  } };
};
const withLocks = (t) => {
  const locks = firefoxLocks(), was = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { value: { locks }, configurable: true });
  t.after(() => (was ? Object.defineProperty(globalThis, 'navigator', was) : delete globalThis.navigator));
  return locks;
};

for (const [where, make] of [['the browser\'s storage', () => browserStore(memStorage())], ['a workspace folder', () => folderStore(fakeDirectory('Silinx-projects'))]]) {
  test(`#9897 ${where}: an operation refused under a Web Lock fails for its caller alone, and the next one runs`, async (t) => {
    const { uncaught } = withLocks(t), store = make(), ops = projectOps(() => store);
    // (Replace Project after an import that made nothing: web/js/wizards.js deletes what is not there)
    await assert.rejects(ops.deleteProject('OldLab'), { message: "project 'OldLab' not found" });
    await assert.rejects(ops.project('OldLab'), { message: "project 'OldLab' not found" });
    await assert.rejects(ops.renameProject('OldLab', 'Lab'), { message: "project 'OldLab' not found" });
    await ops.create({ name: 'OldLab', start: 'circuit' });
    await assert.rejects(ops.create({ name: 'OldLab', start: 'circuit' }), { message: "project 'OldLab' already exists" });
    // (a refusal's own fields kept: the 412's, #4726)
    await assert.rejects(ops.saveProject('OldLab', await ops.project('OldLab'), { ifMatch: '"other"' }), { status: 412 });
    await assert.rejects(ops.renameFile('OldLab', 'gone.txt', 'here.txt'), { message: "file 'gone.txt' not found" });
    assert.deepEqual(uncaught, []);
    await ops.writeFile('OldLab', 'notes.txt', 'kept\n');
    assert.equal(await ops.readFile('OldLab', 'notes.txt'), 'kept\n');
    assert.deepEqual(await ops.deleteProject('OldLab'), { ok: true });
    assert.deepEqual([await ops.list(), uncaught], [[], []]);
  });
}

test('#9897 a project\'s versions: a change that fails under their Web Lock fails for its caller alone', async (t) => {
  fakeIndexedDB().use(t);
  const { uncaught } = withLocks(t), store = browserStore(memStorage()), ops = projectOps(() => store);
  const versions = localVersions({ store: () => store, ops, snapshots: () => ({ read: async () => null }) });
  await ops.create({ name: 'Lab', start: 'circuit' });
  await versions.save('Lab', { reason: 'manual', label: 'first' });
  const open = indexedDB.open;
  indexedDB.open = () => { throw new Error('the versions cannot be opened'); };
  await assert.rejects(versions.save('Lab', { reason: 'manual', label: 'second' }), { message: 'the versions cannot be opened' });
  indexedDB.open = open;
  assert.deepEqual(uncaught, []);
  assert.deepEqual((await versions.list('Lab')).map((v) => v.label), ['first']);
});

test('#9897 underWebLock: the callback\'s answer, undefined too; a failure with no error thrown as it is', async () => {
  const locks = firefoxLocks();
  assert.equal(await underWebLock(locks, 'a', async () => 7), 7);
  assert.equal(await underWebLock(locks, 'a', () => {}), undefined);
  assert.equal(await underWebLock(locks, 'a', async () => { throw undefined; }).then(() => 'answered', (e) => e), undefined);   // eslint-disable-line no-throw-literal
  assert.deepEqual(locks.uncaught, []);
});
