// #9292 A project's versions hold its files that are not UTF-8 text (a picture, a source in Latin-1) byte for byte, on
// the server's store and a workspace folder: restored, diffed, listed; those too large named, never touched by a restore;
// a version of an older Silinx, which left them out without a word, still restored, and none of them lost by it.
// #9316 Merge Contribution and Undo Merge leave them as they are. Compared by their bytes on the disk.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, startApp } from './server-helpers.js';
import { fakeDirectory } from './fixtures/fs-access-fake.js';
import { memStorage } from './fixtures/mem-storage.js';
import { folderStore, browserStore, projectOps } from '../web/js/project-store.js';
import { localMergeStorage } from '../web/js/merge-local.js';
import { versionStore, restoreVersion, restorePlan, versionChanges, versionView, versionLine, leftWarning, entryOk } from '../core/versions.js';
import { applyMerge, undoMerge } from '../core/merge-apply.js';
import { contributionOf } from '../core/project-merge.js';
import { gateEntries } from '../core/import-gate.js';

let tmp;
before(async () => { tmp = fs.realpathSync(await scratchEnv('silinx-vbytes-')); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const P = await import('../server/projects.js');
const { mergeStorage } = await import('../server/merge-projects.js');
const { folderBackend } = await import('../server/versions.js');
const { handle } = await import('../server/mcp.js');

const u8 = (t, enc = 'latin1') => Uint8Array.from(Buffer.from(t, enc));
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0, 0xff, 0xfe, 1]);
const LATIN = u8('-- sele\xe7\xe3o\nentity a is end a;\n'), LATIN2 = u8('-- sele\xe8\xe3o\nentity a is end a;\n');   // (the same text once decoded)
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
function memory() {
  const ix = new Map(), texts = new Map();
  return {
    ix, texts, readIndex: async n => structuredClone(ix.get(n) ?? null), writeIndex: async (n, i) => { ix.set(n, structuredClone(i)); },
    getText: async (n, h) => texts.get(h) ?? null, putText: async (n, h, t) => { texts.set(h, t); }, dropText: async (n, h) => { texts.delete(h); }, forget: async () => { ix.clear(); texts.clear(); },
  };
}
let n = 0;
const STORES = {
  async server() {
    const name = `V${++n}`;
    await P.createProject({ name });
    const at = f => path.join(P.projectDir(name), f);
    return { name, S: mergeStorage(P), backend: folderBackend(P), put: async (f, b) => { fs.mkdirSync(path.dirname(at(f)), { recursive: true }); fs.writeFileSync(at(f), b); }, bytes: async f => (fs.existsSync(at(f)) ? new Uint8Array(fs.readFileSync(at(f))) : null), text: f => P.readFile(name, f) };
  },
  async 'workspace folder'() {
    const name = `W${++n}`, root = fakeDirectory('ws'), store = folderStore(root), ops = projectOps(() => store, {}), storage = memStorage();
    await ops.create({ name });
    return {
      name, S: localMergeStorage({ store: () => store, ops, snapshots: () => ({ read: async () => null }), storage: () => storage }), backend: memory(),
      async put(f, b) {
        let d = await root.getDirectoryHandle(name);
        const parts = f.split('/'), last = parts.pop();
        for (const p of parts) d = await d.getDirectoryHandle(p, { create: true });
        const w = await (await d.getFileHandle(last, { create: true })).createWritable();
        await w.write(b); await w.close();
        await store.load(name, { fresh: true });
      },
      bytes: f => ops.readFileBytes(name, f).catch(() => null), text: f => ops.readFile(name, f),
    };
  },
};
const save = async (s, V, opts) => V.save(s.name, await s.S.read(s.name), opts);

for (const [kind, make] of Object.entries(STORES)) {
  test(`#9292 ${kind}: a picture and a Latin-1 source kept by a version, restored byte for byte, the restore undone the same`, async () => {
    const s = await make(), V = versionStore(s.backend);
    await s.put('docs/logo.png', PNG); await s.put('src/a.vhd', LATIN); await s.put('src/b.vhd', 'b\n');
    const v1 = (await save(s, V, { label: 'one' })).version;
    assert.ok(v1.changed.added.includes('docs/logo.png') && v1.changed.added.includes('src/a.vhd'));
    assert.equal(v1.left, undefined);
    assert.deepEqual((await V.read(s.name, 1)).bytes, { 'docs/logo.png': PNG, 'src/a.vhd': LATIN });
    // (the same once decoded, another byte: a change)
    await s.put('src/a.vhd', LATIN2); await s.S.remove(s.name, 'docs/logo.png'); await s.put('docs/new.bin', PNG);
    const diff = versionChanges(await V.read(s.name, 1), await s.S.read(s.name));
    assert.deepEqual(diff.files, [{ path: 'docs/logo.png', state: 'removed', binary: true }, { path: 'docs/new.bin', state: 'added', binary: true }, { path: 'src/a.vhd', state: 'changed', binary: true }]);
    const r = await restoreVersion(s.S, V, s.name, 1);
    assert.deepEqual([r.written, r.removed, r.left], [['docs/logo.png', 'src/a.vhd'], ['docs/new.bin'], undefined]);
    assert.deepEqual([await s.bytes('docs/logo.png'), await s.bytes('src/a.vhd'), await s.bytes('docs/new.bin')], [PNG, LATIN, null]);
    assert.equal(typeof await s.text('src/a.vhd'), 'string');
    await restoreVersion(s.S, V, s.name, r.before.id);
    assert.deepEqual([await s.bytes('docs/logo.png'), await s.bytes('src/a.vhd'), await s.bytes('docs/new.bin')], [null, LATIN2, PNG]);
    // one file alone
    await restoreVersion(s.S, V, s.name, 1, { path: 'src/a.vhd' });
    assert.deepEqual([await s.bytes('src/a.vhd'), await s.bytes('docs/new.bin')], [LATIN, PNG]);
    assert.deepEqual((await V.list(s.name, { path: 'src/a.vhd' })).map(v => v.state).at(-1), 'added');
  });

  test(`#9292 ${kind}: a UTF-8 source replaced by a Latin-1 one, an earlier version restored: the Latin-1 one is in the version before`, async () => {
    const s = await make(), V = versionStore(s.backend);
    await s.put('src/a.vhd', 'utf8\n');
    await save(s, V);
    await s.put('src/a.vhd', LATIN);
    const r = await restoreVersion(s.S, V, s.name, 1);
    assert.deepEqual(await s.bytes('src/a.vhd'), u8('utf8\n'));
    await restoreVersion(s.S, V, s.name, r.before.id);
    assert.deepEqual(await s.bytes('src/a.vhd'), LATIN);
  });

  test(`#9292 ${kind}: a file too large is named, and a restore neither writes over it nor removes it`, async () => {
    const s = await make(), V = versionStore(s.backend, { limits: { max: 200, bytes: 1e6, all: 1e9, hourly: 1e9, daily: 1e9, saveGap: 0, file: 40, binary: 50 } });
    const big = new Uint8Array(41).fill(255), big2 = new Uint8Array(42).fill(254);
    await s.put('a.bin', 'small\n'); await s.put('b.bin', big); await s.put('c.bin', PNG);
    const v = (await save(s, V)).version;
    assert.deepEqual(v.left, ['b.bin']);
    assert.match(versionLine(v), / {2}\(not kept: b\.bin\)$/);
    assert.equal(leftWarning(v), 'version 1 does not keep b.bin (too large): a restore of it changes nothing there');
    await s.put('a.bin', big2); await s.put('b.bin', big2); await s.put('c.bin', 'x\n');
    const r = await restoreVersion(s.S, V, s.name, 1);
    assert.deepEqual([r.written, r.removed, r.left], [['c.bin'], [], ['a.bin', 'b.bin']]);
    assert.deepEqual([await s.bytes('a.bin'), await s.bytes('b.bin'), await s.bytes('c.bin')], [big2, big2, PNG]);
    assert.equal(leftWarning({ id: 1, left: r.left }, 'restored'), 'not restored, left as in the project now: a.bin, b.bin (not kept in version 1, or too large to keep before the restore)');
    await assert.rejects(restoreVersion(s.S, V, s.name, 1, { path: 'a.bin' }), { status: 409, message: "'a.bin' is not restored: the file there now is too large for a version to keep, and would be lost" });
    await s.put('b.bin', 'y\n');
    await assert.rejects(restoreVersion(s.S, V, s.name, 1, { path: 'b.bin' }), { status: 409, message: "'b.bin' is not restored: the version does not hold it" });
  });

  test(`#9292 ${kind}: a version an older Silinx saved, its files that are not text left out: restored, none of them removed`, async () => {
    const s = await make(), V = versionStore(s.backend);
    await s.S.write(s.name, 'src/a.vhd', 'a\n'); await s.S.write(s.name, 'src/b.vhd', 'b\n');
    await s.put('src/a.vhd', LATIN); await s.put('docs/logo.png', PNG);
    await save(s, V);
    // (as the older one wrote it)
    const ix = await s.backend.readIndex(s.name), e = ix.versions[0];
    delete e.bytes;
    await s.backend.writeIndex(s.name, ix);
    if (s.backend.putEntry) await s.backend.putEntry(s.name, e);
    assert.equal((await V.read(s.name, 1)).bytes, undefined);
    // (its Latin-1 source since saved as UTF-8, a source added)
    await s.S.write(s.name, 'src/a.vhd', '-- seleção\n'); await s.S.write(s.name, 'src/b.vhd', 'changed\n'); await s.S.write(s.name, 'src/c.vhd', 'c\n');
    const r = await restoreVersion(s.S, V, s.name, 1);
    assert.deepEqual([r.written, r.removed, r.left], [['src/b.vhd'], ['src/c.vhd'], ['docs/logo.png', 'src/a.vhd']]);
    assert.deepEqual([await s.bytes('docs/logo.png'), await s.bytes('src/a.vhd')], [PNG, u8('-- seleção\n', 'utf8')]);
    assert.ok((await s.S.read(s.name)).json.files.some(f => f.path === 'src/a.vhd'));
  });

  test(`#9316 ${kind}: a Latin-1 source on either side of a merge stays as the project has it, said; Undo Merge too`, async () => {
    const s = await make();
    await s.put('src/a.vhd', LATIN); await s.put('src/u.vhd', 'utf8\n'); await s.put('src/t.vhd', 't\n');
    const { json } = await s.S.read(s.name), enc = new TextEncoder();
    const c = contributionOf(gateEntries([['silinx.json', enc.encode(JSON.stringify(json))], ['src/a.vhd', LATIN2], ['src/u.vhd', LATIN], ['src/t.vhd', enc.encode('theirs\n')]].map(([path, data]) => ({ path, data }))));
    const r = await applyMerge(s.S, s.name, c, { 'src/t.vhd': 'theirs' });
    const now = async () => [await s.bytes('src/a.vhd'), await s.bytes('src/u.vhd'), await s.bytes('src/t.vhd')];
    assert.deepEqual([r.written, r.removed], [['src/t.vhd'], []]);
    assert.deepEqual(r.warnings.filter(w => /UTF-8/.test(w)), ['src/a.vhd', 'src/u.vhd'].map(p => `${p}: not merged (not UTF-8 text): the project's kept as it is`));
    assert.deepEqual(await now(), [LATIN, u8('utf8\n'), u8('theirs\n')]);
    await undoMerge(s.S, s.name);
    assert.deepEqual(await now(), [LATIN, u8('utf8\n'), u8('t\n')]);
  });
}

test('#9292 the browser\'s own storage keeps text only: a text with U+FFFD or a NUL is the file, kept as such', async () => {
  const store = browserStore(memStorage()), ops = projectOps(() => store, {}), V = versionStore(memory());
  const S = localMergeStorage({ store: () => store, ops, snapshots: () => ({}), storage: () => memStorage() });
  await ops.create({ name: 'B' });
  await ops.writeFile('B', 'src/a.vhd', '-- \ufffd\n');
  await V.save('B', await S.read('B'));
  await ops.writeFile('B', 'src/a.vhd', 'x\n');
  const r = await restoreVersion(S, V, 'B', 1);
  assert.deepEqual([r.written, r.left], [['src/a.vhd'], undefined]);
  assert.equal(await ops.readFile('B', 'src/a.vhd'), '-- \ufffd\n');
});

test('#9292 each content kept once; the entry checked; dropped with its version; restorePlan and versionView on plain sides', async () => {
  const b = memory(), V = versionStore(b, { limits: { max: 1, bytes: 1e6, all: 0, hourly: 0, daily: 0, saveGap: 0 } });
  const p = { json: { name: 'P', files: [] }, files: {}, bytes: { 'a.png': PNG, 'b.png': PNG } };
  await V.save('P', p);
  assert.equal(b.texts.size, 2);
  assert.deepEqual(b.texts.get(sha(PNG)), PNG);
  assert.equal((await V.save('P', p)).saved, false);
  await V.save('P', { ...p, bytes: {} });
  assert.equal(b.texts.has(sha(PNG)), false);
  const e = b.ix.get('P').versions[0];
  assert.deepEqual([e, { ...e, bytes: undefined }, { ...e, bytes: { a: 'x' } }, { ...e, bytes: [] }, { ...e, left: 'a' }, { ...e, left: [1] }].map(entryOk), [true, true, false, false, false, false]);
  assert.deepEqual(restorePlan({ json: { files: [] }, files: {}, bytes: {} }, { json: { files: [] }, files: {}, bytes: { 'a.png': PNG } }), { write: {}, remove: ['a.png'], json: null });
  assert.deepEqual(versionView({ version: 1, json: {}, files: {}, bytes: { 'a.png': PNG } }), { version: 1, json: {}, files: {}, binary: ['a.png'] });
  assert.equal(leftWarning({ id: 1 }), null);
});

test('#9292 the MCP and the routes: a picture restored, its diff by its size; its bytes never in the JSON', async () => {
  let id = 0;
  const call = async args => { const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name: 'versions', arguments: args } })).result; return { text: r.content[0].text, data: r.structuredContent, isError: r.isError }; };
  await P.createProject({ name: 'M' });
  const f = path.join(P.projectDir('M'), 'logo.png');
  fs.writeFileSync(f, PNG);
  assert.doesNotMatch((await call({ action: 'save', project: 'M', name: 'x' })).text, /WARNING/);
  fs.writeFileSync(f, PNG.slice(1));
  const d = await call({ action: 'diff', project: 'M', version: '1', path: 'logo.png' });
  assert.match(d.text, /logo\.png: not a text file, compared by its bytes \(version 1: 8 bytes, not text; now: 7 bytes, not text\)\./);
  assert.deepEqual([d.data.binary, d.data.same], [true, false]);
  assert.match((await call({ action: 'diff', project: 'M', version: '1' })).text, / {2}logo\.png: changed since/);
  const app = await startApp();
  try {
    const r = await app.call('GET', '/projects/M/versions/1');
    assert.deepEqual([r.body.binary, r.body.bytes, 'logo.png' in r.body.files], [['logo.png'], undefined, false]);
  } finally { await app.close?.(); }
  const back = await call({ action: 'restore', project: 'M', version: '1' });
  assert.match(back.text, / {2}written logo\.png/);
  assert.deepEqual(new Uint8Array(fs.readFileSync(f)), PNG);
});

test('#9324 server: a write made while a version is being restored is never lost: it waits, and stays', async () => {
  const s = await STORES.server(), V = versionStore(s.backend, { lock: P.lockProject });
  await s.put('src/a.vhd', 'one\n');
  await save(s, V); await s.put('src/a.vhd', 'two\n');
  let other = null, ended = false;
  // (another writer, its write sent as the restore has just read the project: its own chain of calls, as a request's)
  const read = async nm => { const r = await s.S.read(nm); other ??= send(); await new Promise(f => setTimeout(f, 60)); assert.equal(ended, false, 'the write waits for the restore'); return r; };
  let go; const sent = new Promise(f => { go = f; });
  const writer = sent.then(() => P.writeFile(s.name, 'src/a.vhd', 'another writer\'s\n')).then(() => { ended = true; });
  const send = () => { go(); return writer; };
  const r = await restoreVersion({ ...s.S, read }, V, s.name, 1);
  assert.deepEqual(r.written, ['src/a.vhd']);
  await other;
  assert.equal(await s.text('src/a.vhd'), 'another writer\'s\n');
});

test('#9324 workspace folder: a write between a restore\'s read and its writes: read again, in the version kept before it', async () => {
  const s = await STORES['workspace folder'](), V = versionStore(s.backend);
  await s.put('src/a.vhd', 'one\n');
  await save(s, V); await s.put('src/a.vhd', 'two\n');
  let k = 0;
  const read = async nm => { const r = await s.S.read(nm); if (++k === 1) await s.put('src/a.vhd', 'another writer\'s\n'); return r; };
  const r = await restoreVersion({ ...s.S, read }, V, s.name, 1);
  assert.equal(await s.text('src/a.vhd'), 'one\n');
  assert.equal((await V.read(s.name, r.before.id)).files['src/a.vhd'], 'another writer\'s\n');
  // one that never stops changing: refused, nothing written
  await s.put('src/a.vhd', 'three\n');
  let i = 0;
  const busy = async nm => { await s.put('src/a.vhd', `${++i}\n`); return s.S.read(nm); };
  await assert.rejects(restoreVersion({ ...s.S, read: busy }, V, s.name, 1), e => e.status === 409 && e.message === `project '${s.name}': not restored: it is being changed by another window or tool; restore again once it is done`);
  assert.equal(await s.text('src/a.vhd'), `${i}\n`);
});
