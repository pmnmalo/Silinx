// #10557 The browser edition's Rename Project and Delete Project when the browser's storage refuses the change (full,
// blocked): a renamed project keeps its versions and a new project of the old name, or of a deleted one's, has none, whatever
// IndexedDB answers (the versions are a key's, not a name's: web/js/versions-local.js); what stays behind is said in the
// result, for the console, and why. Through web/js/api-local.js, as the page has it; the warnings in Portuguese.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { fakeIndexedDB } from './fixtures/fake-idb.js';
import { memStorage } from './fixtures/mem-storage.js';

// (its /core/ modules the repository's, no example: scripts/build-standalone gives them)
registerHooks({ resolve: (s, c, next) => (s === 'silinx-examples' ? { url: 'data:text/javascript,export default {}', shortCircuit: true }
  : next(/^\/(core|packages)\//.test(s) ? new URL(`..${s}`, import.meta.url).href : s, c)) });
globalThis.localStorage ??= memStorage();
localStorage.setItem('silinx.lang', 'pt');
const { api } = await import('../web/js/api-local.js');
const { t: pt, lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;

// the fake IndexedDB, its writes refused (each transaction aborted, as a full storage's) while `refused.on`
function storage(t) {
  fakeIndexedDB().use(t);
  const refused = { on: false }, { open } = indexedDB, none = () => ({ result: undefined });
  indexedDB.open = (name) => {
    const request = open(name), { transaction } = request.result;
    request.result.transaction = (store, mode) => {
      if (!refused.on || mode !== 'readwrite') return transaction(store, mode);
      const tx = { error: new Error('the quota is exceeded'), objectStore: () => ({ put: none, delete: none }) };
      setImmediate(() => tx.onabort());
      return tx;
    };
    return request;
  };
  return refused;
}
const count = async (name) => (await api.listVersions(name)).versions.length;
const made = async (name) => { await api.createProject({ name }); await api.writeFile(name, 'src/x.vhd', 'entity x is end;\n'); await api.saveVersion(name, { label: 'one' }); };
const labels = async (name) => (await api.listVersions(name)).versions.map((v) => v.label);
const NOT_MOVED = 'WARNING: the versions of \'g\' were not moved to \'h\' (no room for the keys): \'h\' has none of them, and a new project named \'g\' would get them.';
const NOT_DELETED = 'WARNING: the versions of \'c\' were not deleted (the quota is exceeded): they still take room in this browser\'s storage, and no project has them.';
const LEFT = 'WARNING: the versions of \'i\' were not deleted (the quota is exceeded): a new project named \'i\' would get them.';
// localStorage refusing the versions' keys, as when it is full
function noKeys(t) {
  const { setItem } = localStorage;
  localStorage.setItem = function (k, v) { if (k === 'silinx.versionKeys') throw new Error('no room for the keys'); return setItem.call(this, k, v); };
  const back = () => { localStorage.setItem = setItem; };
  t.after(back);
  return back;
}

test('#10557 Rename Project with IndexedDB refusing every write: the versions follow, nothing to say; a new project of the old name has none, its own apart', async (t) => {
  const refused = storage(t);
  await made('a');
  refused.on = true;
  assert.deepEqual(await api.renameProject('a', 'b'), { name: 'b', message: 'Project \'a\' renamed to \'b\'.' });
  refused.on = false;
  assert.deepEqual(await labels('b'), ['one']);
  await api.createProject({ name: 'a' });
  assert.equal(await count('a'), 0);
  await api.saveVersion('a', { label: 'the new one\'s' });
  assert.deepEqual([await labels('a'), await labels('b')], [['the new one\'s'], ['one']]);
  // (and back, the new one renamed away first)
  await api.renameProject('a', 'z');
  await api.renameProject('b', 'a');
  assert.deepEqual([await labels('z'), await labels('a')], [['the new one\'s'], ['one']]);
});

test('#10557 Delete Project with IndexedDB refusing: said, and a new project of that name has none; taken, they go and nothing is said', async (t) => {
  const refused = storage(t);
  await made('c');
  refused.on = true;
  assert.deepEqual(await api.deleteProject('c'), { ok: true, warning: NOT_DELETED });
  refused.on = false;
  await api.createProject({ name: 'c' });
  assert.equal(await count('c'), 0);
  await made('f');
  assert.deepEqual(await api.deleteProject('f'), { ok: true });
  await api.createProject({ name: 'f' });
  assert.equal(await count('f'), 0);
});

test('#10557 the keys refused by localStorage: a rename says the versions stay under the old name; a delete drops them all the same, or, refused by both, says a new project would get them', async (t) => {
  const refused = storage(t);
  for (const p of ['g', 'i', 'j']) await made(p);
  const back = noKeys(t);
  assert.deepEqual(await api.renameProject('g', 'h'), { name: 'h', message: 'Project \'g\' renamed to \'h\'.', warning: NOT_MOVED });
  assert.deepEqual(await api.deleteProject('j'), { ok: true });
  refused.on = true;
  assert.deepEqual(await api.deleteProject('i'), { ok: true, warning: LEFT });
  refused.on = false;
  back();
  assert.equal(await count('h'), 0, 'as the warning says');
  for (const [p, n] of [['j', 0], ['i', 1]]) { await api.createProject({ name: p }); assert.equal(await count(p), n, p); }
});

test('#10557 the warnings in Portuguese, as the console draws them (their tag kept, web/js/console.js appText)', () => {
  const said = (line) => pt(line.replace(/^WARNING: /, ''));
  assert.equal(said(NOT_MOVED), 'as versões de \'g\' não foram movidas para \'h\' (no room for the keys): \'h\' não tem nenhuma delas, e um projeto novo com o nome \'g\' ficaria com elas.');
  assert.equal(said(NOT_DELETED), 'as versões de \'c\' não foram apagadas (the quota is exceeded): ainda ocupam espaço no armazenamento deste navegador, e nenhum projeto as tem.');
  assert.equal(said(LEFT), 'as versões de \'i\' não foram apagadas (the quota is exceeded): um projeto novo com o nome \'i\' ficaria com elas.');
});
