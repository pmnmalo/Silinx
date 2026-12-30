// #9289 The project's Undo / Redo (web/js/history.js) of a rename, on the real stores: the local server's (server/
// projects.js), the browser's storage and a workspace folder (web/js/project-store.js). A change of case alone (rtl →
// RTL), whose Redo deleted the files; the bytes of the files a renamed folder holds; on a disk with both spellings, two
// folders; what an Undo removes, in the .trash. The rename is undone by renaming back, silinx.json as the disk.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { fakeDirectory } from './fixtures/fs-access-fake.js';
import { memStorage } from './fixtures/mem-storage.js';
import { createHistory } from '../web/js/history.js';
import { browserStore, folderStore, projectOps } from '../web/js/project-store.js';
import { otherSpelling, namesOfPaths, spelledAs } from '../core/fold-name.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-history-rename-'); });
after(async () => { await fsp.rm(tmp, { recursive: true, force: true }); });
const P = await import('../server/projects.js');

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0, 0xff, 0xfe, 1]);
const LATIN1 = Uint8Array.from(Buffer.from('-- l\xf3gica de sele\xe7\xe3o\n', 'latin1'));

// the page's api over a store, its history, and what the project holds
function page(name, api, extra = {}) {
  let files = [];
  const asked = [];
  const h = createHistory(api, { project: () => name, files: () => files, before: async c => { asked.push(c); return true; }, ...extra });
  const sync = async () => { files = (await api.project(name)).fileTree; };
  const state = async () => { await sync(); return { files: files.filter(f => f !== 'bench.circ.json'), listed: (await api.project(name)).files.map(f => f.path).sort() }; };
  return { h, api, asked, state, async run(label, fn) { await sync(); await h.run(label, fn); }, undo: async () => { await sync(); return h.undo(); }, redo: async () => { await sync(); return h.redo(); } };
}
let n = 0;
const STORES = {
  async server() {
    const name = `S${++n}`;
    await P.createProject({ name });
    const api = {
      writeFile: (p, f, t) => P.writeFile(p, f, t), deleteFile: (p, f, o) => P.deleteFile(p, f, o), renameFile: (p, a, b) => P.renameFile(p, a, b),
      saveProject: (p, j) => P.writeProject(p, j), readFile: (p, f) => P.readFile(p, f), readFileBytes: (p, f) => P.readFileBytes(p, f), project: async p => ({ ...await P.readProject(p), fileTree: await P.fileTree(p) }),
    };
    const at = f => path.join(P.projectDir(name), f);
    return { name, api, put: async (f, b) => { await fsp.mkdir(path.dirname(at(f)), { recursive: true }); await fsp.writeFile(at(f), b); }, bytes: async f => new Uint8Array(await fsp.readFile(at(f))) };
  },
  async 'browser storage'() {
    const name = `B${++n}`, store = browserStore(memStorage()), ops = projectOps(() => store, {});
    await ops.create({ name });
    return { name, api: { ...ops } };
  },
  async 'workspace folder'() {
    const name = `F${++n}`, root = fakeDirectory('ws'), store = folderStore(root), ops = projectOps(() => store, {});
    await ops.create({ name });
    return {
      name, root, api: { ...ops },
      async put(f, b) {
        let d = await root.getDirectoryHandle(name);
        const parts = f.split('/'), last = parts.pop();
        for (const p of parts) d = await d.getDirectoryHandle(p, { create: true });
        const w = await (await d.getFileHandle(last, { create: true })).createWritable();
        await w.write(b); await w.close();
        await store.load(name, { fresh: true });
      },
      bytes: f => ops.readFileBytes(name, f),
    };
  },
};

for (const [kind, make] of Object.entries(STORES)) {
  test(`#9289 ${kind}: a folder's, then a file's rename of its case alone, Undo, Redo, again: the files kept, silinx.json as the disk`, async () => {
    const s = await make(), p = page(s.name, s.api);
    await s.api.writeFile(s.name, 'rtl/a.vhd', 'A');
    await s.api.writeFile(s.name, 'rtl/sub/b.vhd', 'B');
    await s.api.writeFile(s.name, 'keep.txt', 'k');
    const lower = { files: ['keep.txt', 'rtl/a.vhd', 'rtl/sub/b.vhd'], listed: ['rtl/a.vhd', 'rtl/sub/b.vhd'] };
    const upper = { files: ['RTL/a.vhd', 'RTL/sub/b.vhd', 'keep.txt'], listed: ['RTL/a.vhd', 'RTL/sub/b.vhd'] };
    await p.run('Rename Folder', () => s.api.renameFile(s.name, 'rtl', 'RTL'));
    assert.deepEqual(await p.state(), upper);
    for (let i = 0; i < 2; i++) {
      assert.equal((await p.undo())?.label, 'Rename Folder');
      assert.deepEqual(await p.state(), lower);
      assert.equal((await p.redo())?.label, 'Rename Folder');
      assert.deepEqual(await p.state(), upper);
      assert.deepEqual([await s.api.readFile(s.name, 'RTL/a.vhd'), await s.api.readFile(s.name, 'RTL/sub/b.vhd')], ['A', 'B']);
    }
    await p.run('Rename', async () => { await s.api.renameFile(s.name, 'RTL/a.vhd', 'RTL/A.vhd'); await s.api.writeFile(s.name, 'RTL/A.vhd', 'A2'); });
    await p.undo();
    assert.deepEqual([(await p.state()).files, await s.api.readFile(s.name, 'RTL/a.vhd')], [upper.files, 'A']);
    await p.redo();
    assert.deepEqual([(await p.state()).files, await s.api.readFile(s.name, 'RTL/A.vhd')], [['RTL/A.vhd', 'RTL/sub/b.vhd', 'keep.txt'], 'A2']);
    assert.deepEqual(p.asked, [], 'nothing changed since: not asked');
  });

  test(`#9289 ${kind}: shared with editors, the same rename undone and redone (merged): the files kept`, async () => {
    const { mergeStep } = await import('../core/history-merge.js');
    const s = await make(), said = [], p = page(s.name, s.api, { shared: () => true, merge: mergeStep, conflict: (...a) => said.push(a), regenerate: async () => {} });
    await s.api.writeFile(s.name, 'rtl/a.vhd', 'A');
    await p.run('Rename Folder', () => s.api.renameFile(s.name, 'rtl', 'RTL'));
    await p.undo();
    assert.deepEqual(await p.state(), { files: ['rtl/a.vhd'], listed: ['rtl/a.vhd'] });
    await p.redo();
    assert.deepEqual(await p.state(), { files: ['RTL/a.vhd'], listed: ['RTL/a.vhd'] });
    assert.deepEqual([await s.api.readFile(s.name, 'RTL/a.vhd'), said], ['A', []]);
  });
}

for (const kind of ['server', 'workspace folder']) {
  test(`#9289 ${kind}: a renamed folder's picture and Latin-1 source keep their bytes, Undo and Redo, a file added since left where it is`, async () => {
    const s = await STORES[kind](), p = page(s.name, s.api);
    await s.put('docs/logo.png', PNG);
    await s.put('docs/uni.vhd', LATIN1);
    const same = async dir => { assert.deepEqual(await s.bytes(`${dir}/logo.png`), PNG); assert.deepEqual(await s.bytes(`${dir}/uni.vhd`), LATIN1); };
    for (const to of ['DOCS', 'papers']) {
      await p.run('Rename Folder', () => s.api.renameFile(s.name, 'docs', to));
      await p.undo();
      await same('docs');
      await p.redo();
      await same(to);
      await p.undo();
      await same('docs');
      assert.deepEqual((await p.state()).files, ['docs/logo.png', 'docs/uni.vhd']);
    }
    await p.redo();
    await s.api.writeFile(s.name, 'papers/later.txt', 'mine');
    await p.undo();
    await same('docs');
    assert.deepEqual((await p.state()).files, ['docs/logo.png', 'docs/uni.vhd', 'papers/later.txt']);
  });
}

test('#9289 a case-sensitive disk with both spellings: an Undo removes its own file, never the other\'s', async () => {
  const s = await STORES['workspace folder'](), p = page(s.name, s.api);
  await s.put('src/Foo.vhd', Uint8Array.from([65]));
  await p.run('New Source', () => s.api.writeFile(s.name, 'src/bar.vhd', 'b'));
  await s.put('src/BAR.vhd', Uint8Array.from([66]));
  await p.undo();
  assert.deepEqual((await p.state()).files, ['src/BAR.vhd', 'src/Foo.vhd']);
  await p.run('Rename', () => s.api.renameFile(s.name, 'src/Foo.vhd', 'src/foo.vhd'));
  await s.put('src/Foo.vhd', Uint8Array.from([67]));   // (another file, made since by another program)
  await p.redo();
  assert.equal(await s.api.readFile(s.name, 'src/foo.vhd'), 'A');
  assert.equal(await s.api.readFile(s.name, 'src/Foo.vhd'), 'C');
});

test('#9289 what an Undo removes goes to the .trash; a rename the command put back itself makes no step', async () => {
  const s = await STORES.server(), p = page(s.name, s.api);
  await p.run('New Source', () => s.api.writeFile(s.name, 'src/new.vhd', 'N'));
  await p.undo();
  assert.deepEqual((await p.state()).files, []);
  const trash = path.join(P.projectDir(s.name), '..', '.trash');
  const kept = fs.readdirSync(trash).filter(d => d.startsWith(`${s.name}-`)).map(d => fs.readFileSync(path.join(trash, d, 'src/new.vhd'), 'utf8'));
  assert.deepEqual(kept, ['N']);
  await s.api.writeFile(s.name, 'src/a.vhd', 'A');
  await p.run('Rename', async () => { await s.api.renameFile(s.name, 'src/a.vhd', 'src/b.vhd'); await s.api.renameFile(s.name, 'src/b.vhd', 'src/a.vhd'); });
  assert.equal(p.h.undoLabel(), null);
});

test('#9289 otherSpelling, namesOfPaths: a path in another case only; the path itself, or none: null', async () => {
  const paths = ['src/a.vhd', 'src/B.vhd', 'top.v'];
  assert.equal(otherSpelling('SRC/a.vhd', paths), 'src/a.vhd');
  assert.equal(otherSpelling('src/b.vhd', new Set(paths)), 'src/B.vhd');
  assert.equal(otherSpelling('src/a.vhd', [...paths, 'SRC/a.vhd']), null);
  assert.equal(otherSpelling('src/c.vhd', paths), null);
  assert.deepEqual([namesOfPaths(paths)(''), namesOfPaths(paths)('src'), namesOfPaths(paths)('none')], [['src', 'top.v'], ['a.vhd', 'B.vhd'], []]);
  assert.equal(await spelledAs('SRC/b.vhd', namesOfPaths(paths)), 'src/B.vhd');
});

// #9291 A picture and a source in Latin-1 that a command deletes or writes over: their bytes back with the Undo, on the
// stores that keep bytes (the browser's own storage keeps text only)
const LATIN1_LATER = Uint8Array.from(Buffer.from('-- l\xf4gica de sele\xe7\xe3o\n', 'latin1'));   // (the same text once decoded)
const BOM = Uint8Array.from(Buffer.from('\ufeff-- lógica\n', 'utf8'));
for (const kind of ['server', 'workspace folder']) {
  test(`#9291 ${kind}: a picture, a Latin-1 source and one with a byte order mark deleted, then written over: Undo gives their bytes back, Redo and Undo again`, async () => {
    const s = await STORES[kind](), p = page(s.name, s.api);
    const files = { 'docs/logo.png': PNG, 'src/a.vhd': LATIN1, 'src/b.vhd': BOM };
    for (const [f, b] of Object.entries(files)) await s.put(f, b);
    const all = async () => { for (const [f, b] of Object.entries(files)) assert.deepEqual(await s.bytes(f), b, f); };
    await p.run('Delete', async () => { for (const f of Object.keys(files)) await s.api.deleteFile(s.name, f, { trash: true }); });
    assert.deepEqual((await p.state()).files.filter(f => f in files), []);
    for (let k = 0; k < 2; k++) {
      await p.undo(); await all();
      await p.redo(); assert.deepEqual((await p.state()).files.filter(f => f in files), []);
    }
    await p.undo(); await all();
    await p.run('Convert', async () => { for (const f of Object.keys(files)) await s.api.writeFile(s.name, f, '-- new\n'); });
    await p.undo(); await all();
    for (const f of Object.keys(files)) assert.equal(typeof await s.api.readFile(s.name, f), 'string', `${f}: read as text, as before`);
    assert.deepEqual(p.asked, []);
  });

  test(`#9291 ${kind}: a Latin-1 source changed since, whose text decodes the same, is asked about before an Undo writes over it`, async () => {
    const s = await STORES[kind](), p = page(s.name, s.api);
    await s.put('src/a.vhd', BOM);
    await p.run('Import', () => s.api.writeFile(s.name, 'src/a.vhd', LATIN1));
    assert.deepEqual(await s.bytes('src/a.vhd'), LATIN1);
    await s.put('src/a.vhd', LATIN1_LATER);
    await p.undo();
    assert.deepEqual(p.asked, [['src/a.vhd']]);
    assert.deepEqual(await s.bytes('src/a.vhd'), BOM);
  });

  test(`#9291 ${kind}: shared with editors, a deleted Latin-1 source comes back whole; one changed since is refused, never merged as text`, async () => {
    const s = await STORES[kind](), refused = [];
    const { mergeStep } = await import('../core/history-merge.js');
    const p = page(s.name, s.api, { shared: () => true, merge: mergeStep, conflict: (e, side, c) => { refused.push(c.map(x => x.path)); } });
    await s.put('src/a.vhd', LATIN1);
    await p.run('Delete', () => s.api.deleteFile(s.name, 'src/a.vhd', { trash: true }));
    await p.undo();
    assert.deepEqual(await s.bytes('src/a.vhd'), LATIN1);
    const long = Uint8Array.from(Buffer.from('-- \xe7\none\ntwo\nthree\nfour\nfive\n', 'latin1')), later = Uint8Array.from(Buffer.from('-- new\none\ntwo\nthree\nfour\nsix\n'));
    await s.put('src/c.vhd', long);
    await p.run('Convert', () => s.api.writeFile(s.name, 'src/c.vhd', '-- new\none\ntwo\nthree\nfour\nfive\n'));
    await s.put('src/c.vhd', later);
    await p.undo();
    assert.deepEqual(refused, [['src/c.vhd']]);
    assert.deepEqual(await s.bytes('src/c.vhd'), later);
  });
}

test('#9291 the browser\'s own storage refuses bytes, which it would keep as another text', async () => {
  const s = await STORES['browser storage']();
  await assert.rejects(s.api.writeFile(s.name, 'src/a.vhd', LATIN1), /src\/a\.vhd: the browser's storage keeps text files only/);
});

for (const kind of Object.keys(STORES)) {
  test(`#9325 ${kind}: Undo and Redo keep what another writer changed in silinx.json since: a source, a property`, async () => {
    const s = await STORES[kind](), raw = { ...s.api }, p = page(s.name, s.api);
    const pj = async () => { const { fileTree, ...j } = await raw.project(s.name); return j; };   // eslint-disable-line no-unused-vars
    await raw.writeFile(s.name, 'src/a.vhd', 'a\n'); await raw.writeFile(s.name, 'src/b.vhd', 'b\n');
    const was = await pj();
    await p.run('Delete', async () => { await s.api.deleteFile(s.name, 'src/a.vhd'); await s.api.saveProject(s.name, { ...await pj(), top: 'mine' }); });
    // the other writer: a source of its own, a property, not through the page's api
    await raw.writeFile(s.name, 'src/theirs.vhd', 't\n');
    await raw.saveProject(s.name, { ...await pj(), description: 'theirs' });
    assert.ok(await p.undo());
    const paths = j => j.files.map(f => f.path).sort();
    let now = await pj();
    assert.deepEqual(paths(now), [...paths(was), 'src/theirs.vhd'].sort());
    assert.deepEqual([now.top, now.description], [was.top, 'theirs']);
    assert.ok(await p.redo());
    now = await pj();
    assert.deepEqual(paths(now), [...paths(was).filter(f => f !== 'src/a.vhd'), 'src/theirs.vhd'].sort());
    assert.deepEqual([now.top, now.description], ['mine', 'theirs']);
    assert.equal(await raw.readFile(s.name, 'src/theirs.vhd'), 't\n');
  });

  // (#10532: another writer's, while the command runs: its own in the list, the command's step without it)
  test(`#10532 ${kind}: Undo and Redo keep a source another writer added, and leave out one it removed, while the command ran; the command's own go and come`, async () => {
    const s = await STORES[kind](), raw = { ...s.api }, p = page(s.name, s.api);
    const pj = async () => { const { fileTree, ...j } = await raw.project(s.name); return j; };   // eslint-disable-line no-unused-vars
    const listed = async () => (await pj()).files.map(f => f.path).sort(), start = await listed();
    const has = (...l) => [...start, ...l].sort();
    for (const f of ['a', 'b', 'kept', 'gone']) await raw.writeFile(s.name, `src/${f}.vhd`, `${f}\n`);
    await p.run('Remove', async () => {
      await raw.writeFile(s.name, 'src/theirs1.vhd', '1\n');
      // (the page's own: a file deleted, one written, one dropped from the list by the description it saves)
      await s.api.deleteFile(s.name, 'src/a.vhd'); await s.api.writeFile(s.name, 'src/mine.vhd', 'm\n');
      const mine = await s.api.project(s.name); delete mine.fileTree;
      await s.api.saveProject(s.name, { ...mine, files: mine.files.filter(f => f.path !== 'src/b.vhd'), excluded: [...(mine.excluded || []), 'src/b.vhd'] });
      await raw.writeFile(s.name, 'src/theirs2.vhd', '2\n'); await raw.deleteFile(s.name, 'src/gone.vhd');
    });
    const after = has('src/kept.vhd', 'src/mine.vhd', 'src/theirs1.vhd', 'src/theirs2.vhd');
    assert.deepEqual(await listed(), after);
    assert.ok(await p.undo());
    assert.deepEqual(await listed(), has('src/a.vhd', 'src/b.vhd', 'src/kept.vhd', 'src/theirs1.vhd', 'src/theirs2.vhd'));
    assert.deepEqual((await pj()).excluded || [], []);
    assert.ok(await p.redo());
    assert.deepEqual(await listed(), after);
    assert.deepEqual((await pj()).excluded, ['src/b.vhd']);
    assert.deepEqual([await raw.readFile(s.name, 'src/theirs1.vhd'), await raw.readFile(s.name, 'src/theirs2.vhd')], ['1\n', '2\n']);
    assert.deepEqual(p.asked, []);
  });

  test(`#10532 ${kind}: a command that changes nothing while another writer adds a source leaves no step; one that fails whole keeps the source`, async () => {
    const s = await STORES[kind](), raw = { ...s.api }, p = page(s.name, s.api);
    const listed = async () => (await raw.project(s.name)).files.map(f => f.path);
    await raw.writeFile(s.name, 'src/a.vhd', 'a\n');
    await p.run('Nothing', () => raw.writeFile(s.name, 'src/theirs.vhd', 't\n'));
    assert.equal(p.h.canUndo(), false);
    await assert.rejects(p.h.run('Change', async () => { await s.api.deleteFile(s.name, 'src/a.vhd'); await raw.writeFile(s.name, 'src/late.vhd', 'l\n'); throw new Error('no'); }, { whole: true }), /^Error: no/);
    for (const f of ['src/a.vhd', 'src/theirs.vhd', 'src/late.vhd']) assert.ok((await listed()).includes(f), f);
  });

  test(`#11854 ${kind}: shared with editors, a whole command that fails inside another is taken back: silinx.json the same text, no step left`, async () => {
    const s = await STORES[kind](), raw = { ...s.api };
    const { mergeStep } = await import('../core/history-merge.js');
    await raw.writeFile(s.name, 'src/a.vhd', 'a\n');
    const pj = async () => { const { fileTree, modified, ...j } = await raw.project(s.name); return JSON.stringify(j); };   // eslint-disable-line no-unused-vars
    const was = await pj(), p = page(s.name, s.api, { shared: () => true, merge: mergeStep, settings: () => was });
    const reversed = o => Object.fromEntries(Object.entries(o).reverse());
    await p.run('Change Device', async () => {
      await assert.rejects(p.h.run('Change Device', async () => {
        const { fileTree, ...j } = await raw.project(s.name);   // eslint-disable-line no-unused-vars
        await s.api.saveProject(s.name, reversed({ ...j, simTop: 'tb_other', files: j.files.map(reversed) }));
        throw new Error('no space');
      }, { whole: true }), /^Error: no space\nNothing was changed/);
    });
    assert.equal(await pj(), was);
    assert.equal(p.h.undoLabel(), null, 'no step left');
  });

  test(`#11854 ${kind}: shared with editors, silinx.json in another order with another person's change: theirs kept by the Undo; of the command's own field, refused`, async () => {
    const s = await STORES[kind](), raw = { ...s.api }, refused = [];
    const { mergeStep } = await import('../core/history-merge.js');
    for (const f of ['a', 'b', 'c']) await raw.writeFile(s.name, `src/${f}.vhd`, `${f}\n`);
    const pj = async () => { const { fileTree, modified, ...j } = await raw.project(s.name); return j; };   // eslint-disable-line no-unused-vars
    const reversed = o => Object.fromEntries(Object.entries(o).reverse());
    const p = page(s.name, s.api, { shared: () => true, merge: mergeStep, conflict: (e, side, c) => { refused.push(c.map(x => [x.path, x.field])); } });
    const was = await pj(), change = simTop => p.run('Change', async () => s.api.saveProject(s.name, { ...await pj(), simTop }));
    await change('tb_mine');
    await raw.saveProject(s.name, reversed({ ...await pj(), notes: 'theirs' }));
    assert.ok(await p.undo());
    assert.deepEqual(await pj(), { ...was, notes: 'theirs' });
    await change('tb_mine');
    await raw.saveProject(s.name, reversed({ ...await pj(), simTop: 'tb_theirs' }));
    await p.undo();
    assert.deepEqual([refused, (await pj()).simTop], [[[['silinx.json', 'simTop']]], 'tb_theirs']);
  });

  test(`#11854 ${kind}: a command that leaves silinx.json with its keys in another order alone is no step`, async () => {
    const s = await STORES[kind]();
    await s.api.writeFile(s.name, 'src/a.vhd', 'a\n');
    const { fileTree, ...j } = await s.api.project(s.name), other = JSON.stringify(Object.fromEntries(Object.entries(j).reverse()));   // eslint-disable-line no-unused-vars
    const p = page(s.name, s.api, { settings: () => other });
    await p.run('Nothing', async () => {});
    assert.equal(p.h.canUndo(), false);
  });

  test(`#10532 ${kind}: a folder renamed that a listed file is missing from: its entry goes and comes with the rename`, async () => {
    const s = await STORES[kind](), raw = { ...s.api }, p = page(s.name, s.api);
    const pj = async () => { const { fileTree, ...j } = await raw.project(s.name); return j; };   // eslint-disable-line no-unused-vars
    await raw.writeFile(s.name, 'rtl/a.vhd', 'a\n');
    const j = await pj(); await raw.saveProject(s.name, { ...j, files: [...j.files, { path: 'rtl/lost.vhd', lang: 'vhdl' }] });
    const listed = async () => (await pj()).files.map(f => f.path).filter(f => /rtl/.test(f)).sort();
    assert.deepEqual(await listed(), ['rtl/a.vhd', 'rtl/lost.vhd']);
    await p.run('Rename', () => s.api.renameFile(s.name, 'rtl', 'rtl2'));
    assert.deepEqual(await listed(), ['rtl2/a.vhd', 'rtl2/lost.vhd']);
    assert.ok(await p.undo());
    assert.deepEqual(await listed(), ['rtl/a.vhd', 'rtl/lost.vhd']);
  });

  test(`#10532 ${kind}: what a command has the server do (a KiCad import, a pull) is the command's, as before`, async () => {
    const s = await STORES[kind](), raw = { ...s.api };
    s.api.kicadImport = () => raw.writeFile(s.name, 'src/part.vhd', 'p\n');
    const p = page(s.name, s.api), listed = async () => (await raw.project(s.name)).files.map(f => f.path);
    await p.run('Import', () => s.api.kicadImport(s.name, {}));
    assert.ok((await listed()).includes('src/part.vhd'));
    assert.ok(await p.undo());
    assert.ok(!(await listed()).includes('src/part.vhd'));
  });
}
