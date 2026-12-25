// #10085 The browser edition's git on a workspace folder (web/js/git-browser.js over core/git-rest.js) with files that are not
// UTF-8 text, a picture and a source in Latin-1, against the stand-in for GitHub (test/fake-github.mjs, no network): each one's
// bytes the same after a commit, a clone and a pull; its status by its bytes (a copy committed damaged shows as changed, and a
// commit repairs it); a merge that never writes a file as another text; the browser's own storage, which keeps text only, as before.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { fakeGitHub } from './fake-github.mjs';
import { fakeDirectory } from './fixtures/fs-access-fake.js';
import { memStorage } from './fixtures/mem-storage.js';
import { browserStore, folderStore, projectOps } from '../web/js/project-store.js';
import { browserGit } from '../web/js/git-browser.js';
import { textOfBytes } from '../core/file-bytes.js';
import './git-env.js';   // (git's own variables taken out, #10549)

const PNG = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 255, 254, 0x81), PNG2 = Uint8Array.of(...PNG, 1, 2, 3);
const latin = t => Uint8Array.from(Buffer.from(t, 'latin1'));
const LATIN = latin('-- sele\xe7\xe3o\nentity a is\nend;\n-- fim\n'), BOM = Uint8Array.of(0xef, 0xbb, 0xbf, 0x2d, 0x2d, 10);
const ALL = { 'doc/board.png': PNG, 'src/a.vhd': LATIN, 'doc/marked.txt': BOM };
const REPO = 'ana/lab', URL_ = `https://github.com/${REPO}`;

let gh;
beforeEach(() => {
  gh = fakeGitHub();
  globalThis.fetch = gh.fetch;
  globalThis.localStorage = memStorage();
  globalThis.sessionStorage = memStorage();
  localStorage.setItem('silinx.github-token', gh.token);
});

let n = 0;
/** A workspace folder of its own (another computer's): its store, its git, its files' bytes read and written as another program does. */
function computer(store = null) {
  const root = store ? null : fakeDirectory(`ws${++n}`), s = store ?? folderStore(root), ops = projectOps(() => s, {});
  const folderOf = (name, path, make = false) => path.split('/').slice(0, -1).reduce((d, k) => {
    if (make && !d.has(k)) d.set(k, { kind: 'directory', children: new Map() });
    return d.get(k)?.children ?? new Map();
  }, root._node.children.get(name).children);
  let t = 1000;
  return {
    s, ops, git: browserGit({ store: () => s, ops }),
    put: (name, path, data) => folderOf(name, path, true).set(path.split('/').at(-1), { kind: 'file', data: typeof data === 'string' ? new TextEncoder().encode(data) : data, lastModified: (t += 5000) }),
    drop: (name, path) => folderOf(name, path).delete(path.split('/').at(-1)),
    bytes: (name, path) => { const f = folderOf(name, path).get(path.split('/').at(-1)); return f ? [...f.data] : null; },
  };
}
const treeOf = () => gh.commitOf(REPO, gh.head(REPO)).tree;
const onGitHub = path => { const r = gh.repos.get(REPO), f = r.trees.get(treeOf())[path]; return f ? [...r.blobs.get(f.sha)] : null; };
const changes = async (c, name) => (await c.git.gitStatus(name)).files.map(f => `${f.state} ${f.path}`);

/** Ana's project committed with every file of ALL, and Rui's clone of it. */
async function shared() {
  gh.seed(REPO, null);
  const ana = computer(), rui = computer();
  await ana.ops.create({ name: 'lab' });
  for (const [p, b] of Object.entries(ALL)) ana.put('lab', p, b);
  await ana.git.gitInit('lab', URL_);
  await ana.git.gitCommit('lab', 'first');
  await rui.git.gitClone(URL_, 'lab');
  return { ana, rui };
}

test('#10085 a picture, a Latin-1 source, a byte order mark: the same bytes after a commit, a clone and a pull; nothing left to commit', async () => {
  const { ana, rui } = await shared();
  for (const [p, b] of Object.entries(ALL)) {
    assert.deepEqual(onGitHub(p), [...b], `GitHub: ${p}`);
    assert.deepEqual(rui.bytes('lab', p), [...b], `clone: ${p}`);
    assert.deepEqual(ana.bytes('lab', p), [...b], `left as it was: ${p}`);
  }
  assert.deepEqual([await changes(ana, 'lab'), await changes(rui, 'lab')], [[], []]);
  // changed by one, pulled by the other
  const LATIN2 = latin('-- sele\xe7\xe3o\nentity a is\nend;\n-- fim: \xe9\n');
  rui.put('lab', 'doc/board.png', PNG2); rui.put('lab', 'src/a.vhd', LATIN2); rui.drop('lab', 'doc/marked.txt');
  assert.deepEqual(await changes(rui, 'lab'), ['modified doc/board.png', 'deleted doc/marked.txt', 'modified src/a.vhd']);
  await rui.git.gitCommit('lab', 'second');
  assert.deepEqual((await ana.git.gitPull('lab')).files, ['doc/board.png', 'doc/marked.txt', 'src/a.vhd']);
  assert.deepEqual([ana.bytes('lab', 'doc/board.png'), ana.bytes('lab', 'src/a.vhd'), ana.bytes('lab', 'doc/marked.txt')], [[...PNG2], [...LATIN2], null]);
  assert.deepEqual(await changes(ana, 'lab'), []);
});

test('#10085 a picture committed damaged by an earlier version shows as changed; a commit repairs it', async () => {
  const { ana } = await shared();
  // (as the earlier version left them: the text its bytes were read as on GitHub, that text's hash in the record)
  const { blobSha } = await import('../core/github-api.js'), key = [...Array(localStorage.length).keys()].map(i => localStorage.key(i)).find(k => k.includes('git:') && k.includes(ana.s.label));
  const m = JSON.parse(localStorage.getItem(key)), bad = {};
  for (const p of ['doc/board.png', 'src/a.vhd']) { bad[p] = textOfBytes(ALL[p]); const h = await blobSha(bad[p]); m.paths[p] = { remote: h, local: h }; }
  gh.commitFiles(REPO, bad);
  m.commit = gh.head(REPO); m.tree = treeOf();
  localStorage.setItem(key, JSON.stringify(m));
  assert.notDeepEqual(onGitHub('doc/board.png'), [...PNG]);
  assert.deepEqual(await changes(ana, 'lab'), ['modified doc/board.png', 'modified src/a.vhd']);
  await ana.git.gitCommit('lab', 'repaired');
  for (const p of ['doc/board.png', 'src/a.vhd']) assert.deepEqual([onGitHub(p), ana.bytes('lab', p)], [[...ALL[p]], [...ALL[p]]], p);
  assert.deepEqual(await changes(ana, 'lab'), []);
});

test('#10085 a Latin-1 source changed on both sides: merged by its lines, in Latin-1; its base GitHub\'s', async () => {
  const { ana, rui } = await shared();
  rui.put('lab', 'src/a.vhd', latin('-- selec\xe7\xe3o\nentity a is\nend;\n-- fim\n'));
  await rui.git.gitCommit('lab', 'top');
  ana.put('lab', 'src/a.vhd', latin('-- sele\xe7\xe3o\nentity a is\nend;\n-- fim: \xe9\n'));
  const r = await ana.git.gitPull('lab');
  assert.deepEqual(r.merged, ['src/a.vhd']);
  const both = [...latin('-- selec\xe7\xe3o\nentity a is\nend;\n-- fim: \xe9\n')];
  assert.deepEqual(ana.bytes('lab', 'src/a.vhd'), both);
  assert.deepEqual(await changes(ana, 'lab'), ['modified src/a.vhd']);
  await ana.git.gitCommit('lab', 'both');
  await rui.git.gitPull('lab');
  assert.deepEqual([onGitHub('src/a.vhd'), rui.bytes('lab', 'src/a.vhd')], [both, both]);
});

test('#10085 a picture changed on both sides: a conflict, nothing pulled, neither one written over', async () => {
  const { ana, rui } = await shared();
  rui.put('lab', 'doc/board.png', PNG2);
  await rui.git.gitCommit('lab', 'theirs');
  const MINE = Uint8Array.of(...PNG, 9);
  ana.put('lab', 'doc/board.png', MINE);
  await assert.rejects(ana.git.gitPull('lab'), e => {
    assert.equal(e.message, 'git pull: a conflict in doc/board.png: nothing was pulled, the project\'s files are as they were');
    assert.deepEqual([e.status, e.resolvable, e.files], [409, false, ['doc/board.png']]);
    return true;
  });
  assert.deepEqual([ana.bytes('lab', 'doc/board.png'), onGitHub('doc/board.png')], [[...MINE], [...PNG2]]);
});

test('#10085 the branches: a picture and a Latin-1 source follow the branch, and are merged into the other', async () => {
  const { ana } = await shared();
  await ana.git.gitNewBranch('lab', 'pictures');
  ana.put('lab', 'doc/board.png', PNG2); ana.put('lab', 'src/b.vhd', LATIN);
  await ana.git.gitCommit('lab', 'on the branch');
  await ana.git.gitSwitch('lab', 'main');
  assert.deepEqual([ana.bytes('lab', 'doc/board.png'), ana.bytes('lab', 'src/b.vhd')], [[...PNG], null]);
  // (main moved too: a merge commit)
  ana.put('lab', 'doc/new.png', PNG);
  await ana.git.gitCommit('lab', 'on main');
  await ana.git.gitMerge('lab', 'pictures');
  assert.deepEqual([ana.bytes('lab', 'doc/board.png'), ana.bytes('lab', 'src/b.vhd'), ana.bytes('lab', 'doc/new.png')], [[...PNG2], [...LATIN], [...PNG]]);
  assert.deepEqual([onGitHub('doc/board.png'), onGitHub('src/b.vhd'), onGitHub('doc/new.png')], [[...PNG2], [...LATIN], [...PNG]]);
  assert.deepEqual(await changes(ana, 'lab'), []);
});

test('#10085 the browser\'s own storage, which keeps text only: a picture left on GitHub, never deleted nor changed there', async () => {
  await shared();
  const b = computer(browserStore(memStorage()));
  await b.git.gitClone(URL_, 'mine');
  const p = await b.s.load('mine');
  assert.equal(p.files['doc/board.png'], undefined);
  assert.equal(p.files['src/a.vhd'], textOfBytes(LATIN));
  assert.deepEqual(await changes(b, 'mine'), []);
  await b.ops.writeFile('mine', 'src/c.vhd', '-- c\n');
  await b.git.gitCommit('mine', 'c');
  for (const [k, v] of Object.entries(ALL)) assert.deepEqual(onGitHub(k), [...v], k);
});
