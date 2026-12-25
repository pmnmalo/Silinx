// #9290 A file, or a folder, renamed only in case by what is written into a project from elsewhere (core/case-renames.js):
// Merge Contribution and Undo Merge, a version restored, a git pull through GitHub's API, on the server's store, the
// browser's storage and a workspace folder, and through the MCP's tools: a rename, never a file written then removed
// (which lost it). Both sides' changes merged under the new name; the bytes of a renamed folder's other files kept.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { fakeDirectory } from './fixtures/fs-access-fake.js';
import { memStorage } from './fixtures/mem-storage.js';
import { fakeGitHub } from './fake-github.mjs';
import { browserStore, folderStore, projectOps } from '../web/js/project-store.js';
import { localMergeStorage } from '../web/js/merge-local.js';
import { browserGit } from '../web/js/git-browser.js';
import { caseMoves, respelled } from '../core/case-renames.js';
import { movedPath, speller } from '../core/fold-name.js';
import { compareProjects, mergeProjects, contributionOf } from '../core/project-merge.js';
import { applyMerge, previewMerge, undoMerge, mergeLines } from '../core/merge-apply.js';
import { versionStore, restoreVersion, restorePlan } from '../core/versions.js';
import { gateZip } from '../core/import-gate.js';
import './git-env.js';   // (git's own variables taken out, #10549)

let tmp;
before(async () => {
  tmp = fs.realpathSync(await scratchEnv('silinx-case-'));
  fs.mkdirSync(path.join(tmp, 'exchange'));
  process.env.SILINX_MCP_FOLDER = path.join(tmp, 'exchange');
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const P = await import('../server/projects.js');
const { exportProjectZip, importProjectEntries } = await import('../server/project-zip.js');
const { mergeStorage } = await import('../server/merge-projects.js');
const { NODE_CODEC } = await import('../server/impl-routes.js');
const { handle } = await import('../server/mcp.js');
const at = (name, rel) => path.join(P.projectDir(name), rel);
const LINES = 'entity counter is end;\n-- l1\n-- l2\n-- l3\n-- l4\n';
const BIN = Buffer.from([0x89, 0x50, 0, 0xff, 0xfe]);
const zipOf = async name => (await exportProjectZip(P, name, 'silinx', { copy: true })).zip;
const contribution = async zip => contributionOf(await gateZip(zip, NODE_CODEC));

// a teacher's project on the server, a student's copy of it changed by `change`, given back; the teacher's on each store
let n = 0;
async function given(change, files = { 'src/Counter.vhd': LINES, 'src/other.vhd': 'x\n' }) {
  const teacher = `T${++n}`, student = `${teacher}s`;
  await P.createProject({ name: teacher });
  for (const [f, t] of Object.entries(files)) await P.writeFile(teacher, f, t);
  await importProjectEntries(P, student, await gateZip(await zipOf(teacher), NODE_CODEC), m => new Error(m));
  await change(student);
  const zip = await zipOf(student);
  return { teacher, zip, c: await contribution(zip) };
}
const STORES = {
  server: async name => ({ name, S: mergeStorage(P), ops: { readFile: P.readFile, writeFile: P.writeFile, project: async p => ({ ...await P.readProject(p), fileTree: await P.fileTree(p) }) } }),
  'browser storage': name => onStore(name, browserStore(memStorage())),
  'workspace folder': name => onStore(name, folderStore(fakeDirectory('ws'))),
};
async function onStore(name, store) {
  const ops = projectOps(() => store, {}), storage = memStorage();
  await store.create(name, await P.readProject(name), Object.fromEntries((await P.fileTree(name)).map(f => [f, fs.readFileSync(at(name, f), 'utf8')])));
  return { name, ops, S: localMergeStorage({ store: () => store, ops, snapshots: () => ({ read: async () => null }), storage: () => storage }) };
}
const held = async (s) => { const pj = await s.ops.project(s.name); return { files: pj.fileTree.filter(f => f !== 'bench.circ.json'), listed: pj.files.map(f => f.path).sort() }; };

for (const [kind, make] of Object.entries(STORES)) {
  test(`#9290 ${kind}: a file the contribution renamed only in case is renamed, its content kept; Undo Merge renames it back`, async () => {
    const { teacher, c } = await given(s => P.renameFile(s, 'src/Counter.vhd', 'src/counter.vhd'));
    const s = await make(teacher), was = await held(s);
    const p = await previewMerge(s.S, teacher, c);
    assert.deepEqual([p.left, p.comparison.files.filter(f => f.state !== 'same')], [[], [{ path: 'src/Counter.vhd', state: 'renamed', renamedTo: 'src/counter.vhd' }]]);
    const r = await applyMerge(s.S, teacher, c);
    assert.deepEqual([r.written, r.removed, r.renamed, r.untrusted], [[], [], [{ from: 'src/Counter.vhd', to: 'src/counter.vhd' }], true]);
    assert.match(mergeLines(teacher, 'ana', r)[0], /^Merged ana into '\w+' \(three-way, .*\): 1 renamed\.$/);
    assert.deepEqual(await held(s), { files: ['src/counter.vhd', 'src/other.vhd'], listed: ['src/counter.vhd', 'src/other.vhd'] });
    assert.equal(await s.ops.readFile(teacher, 'src/counter.vhd'), LINES);
    await undoMerge(s.S, teacher);
    assert.deepEqual(await held(s), was);
    assert.equal(await s.ops.readFile(teacher, 'src/Counter.vhd'), LINES);
  });

  test(`#9290 ${kind}: renamed there and changed on both sides: merged by its lines under the new name; the same lines, a conflict`, async () => {
    const { teacher, c } = await given(async s => { await P.renameFile(s, 'src/Counter.vhd', 'src/counter.vhd'); await P.writeFile(s, 'src/counter.vhd', LINES.replace('l1', 'theirs')); });
    await P.writeFile(teacher, 'src/Counter.vhd', LINES.replace('l4', 'mine'));
    const s = await make(teacher);
    await applyMerge(s.S, teacher, c);
    assert.deepEqual((await held(s)).files, ['src/counter.vhd', 'src/other.vhd']);
    assert.equal(await s.ops.readFile(teacher, 'src/counter.vhd'), LINES.replace('l1', 'theirs').replace('l4', 'mine'));
    await undoMerge(s.S, teacher);
    assert.equal(await s.ops.readFile(teacher, 'src/Counter.vhd'), LINES.replace('l4', 'mine'));
    await s.ops.writeFile(teacher, 'src/Counter.vhd', LINES.replace('l1', 'mine'));
    assert.equal((await previewMerge(s.S, teacher, c)).left.length, 1);
    await applyMerge(s.S, teacher, c, { 'src/Counter.vhd': 'mine' });
    assert.equal(await s.ops.readFile(teacher, 'src/counter.vhd'), LINES.replace('l1', 'mine'));
  });

  test(`#9290 ${kind}: a folder renamed there only in case, a file added in it there, one here`, async () => {
    const { teacher, c } = await given(async s => { await P.renameFile(s, 'src', 'SRC'); await P.writeFile(s, 'SRC/new.vhd', 'n\n'); });
    await P.writeFile(teacher, 'src/mine.vhd', 'm\n');
    const s = await make(teacher);
    const r = await applyMerge(s.S, teacher, c);
    assert.deepEqual([r.renamed, r.written], [[{ from: 'src', to: 'SRC' }], ['SRC/new.vhd']]);
    const all = ['SRC/Counter.vhd', 'SRC/mine.vhd', 'SRC/new.vhd', 'SRC/other.vhd'];
    assert.deepEqual(await held(s), { files: all, listed: all });
  });

  test(`#9290 ${kind}: a version restored over a file, a folder renamed only in case since: renamed back; one file of it too`, async () => {
    const { teacher } = await given(async () => {});
    const s = await make(teacher), texts = new Map(), ix = new Map();
    const V = versionStore({ readIndex: async k => ix.get(k) ?? null, writeIndex: async (k, i) => { ix.set(k, structuredClone(i)); }, getText: async (k, h) => texts.get(h) ?? null, putText: async (k, h, t) => { texts.set(h, t); }, dropText: async (k, h) => { texts.delete(h); }, forget: async () => {} });
    const id = (await V.save(teacher, await s.S.read(teacher))).version.id, was = await held(s);
    await s.S.rename(teacher, 'src/Counter.vhd', 'src/COUNTER.vhd');
    await s.ops.writeFile(teacher, 'src/COUNTER.vhd', 'later\n');
    await restoreVersion(s.S, V, teacher, id, { path: 'src/Counter.vhd' });
    assert.deepEqual(await held(s), was);
    assert.equal(await s.ops.readFile(teacher, 'src/Counter.vhd'), LINES);
    await s.S.rename(teacher, 'src', 'Src');
    await restoreVersion(s.S, V, teacher, id);
    assert.deepEqual(await held(s), was);
    assert.equal(await s.ops.readFile(teacher, 'src/Counter.vhd'), LINES);
  });
}

test('#9290 the server: a renamed folder\'s binary file keeps its bytes; a file a merge removes goes to the .trash', async () => {
  const { teacher, c } = await given(async s => { await P.renameFile(s, 'src', 'SRC'); await P.deleteFile(s, 'SRC/other.vhd'); });
  fs.writeFileSync(at(teacher, 'src/logo.png'), BIN);
  const S = mergeStorage(P), r = await applyMerge(S, teacher, c);
  assert.deepEqual(r.removed, ['SRC/other.vhd']);
  assert.deepEqual(fs.readdirSync(at(teacher, '')).filter(f => /^src$/i.test(f)), ['SRC']);
  assert.deepEqual(fs.readFileSync(at(teacher, 'SRC/logo.png')), BIN);
  const trash = path.join(P.projectDir(teacher), '..', '.trash');
  assert.deepEqual(fs.readdirSync(trash).filter(d => d.startsWith(`${teacher}-`)).map(d => fs.readFileSync(path.join(trash, d, 'SRC/other.vhd'), 'utf8')), ['x\n']);
  await undoMerge(S, teacher);
  assert.deepEqual(fs.readFileSync(at(teacher, 'src/logo.png')), BIN);
  assert.equal(fs.readFileSync(at(teacher, 'src/other.vhd'), 'utf8'), 'x\n');
});

test('#9290 the MCP\'s contribution: preview says the rename, merge makes it, undo takes it back', async () => {
  const { teacher, zip } = await given(s => P.renameFile(s, 'src/Counter.vhd', 'src/counter.vhd'));
  fs.writeFileSync(path.join(tmp, 'exchange', 'case.zip'), zip);
  let id = 0;
  const call = async (action, args = {}) => (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name: 'contribution', arguments: { action, project: teacher, ...args } } })).result;
  const p = await call('preview', { from: 'case.zip' });
  assert.match(p.content[0].text, /src\/Counter\.vhd: renamed to src\/counter\.vhd/);
  const m = await call('merge', { from: 'case.zip' });
  assert.deepEqual([m.isError ?? false, m.structuredContent.renamed, m.structuredContent.warnings], [false, [{ from: 'src/Counter.vhd', to: 'src/counter.vhd' }], []]);
  assert.equal(await P.readFile(teacher, 'src/counter.vhd'), LINES);
  assert.ok((await P.fileTree(teacher)).includes('src/counter.vhd'));
  await call('undo');
  assert.ok((await P.fileTree(teacher)).includes('src/Counter.vhd'));
});

test('#9290 a pull through GitHub\'s API, on the browser\'s storage and a workspace folder: a file renamed there only in case is renamed; one that would be written over a file of the project\'s own pulls nothing', async () => {
  const PJ = f => `${JSON.stringify({ name: 'g', top: 'counter', files: [{ path: f, lang: 'vhdl', role: 'design' }] }, null, 2)}\n`;
  for (const store of [browserStore(memStorage()), folderStore(fakeDirectory('ws'))]) {
    const gh = fakeGitHub(), kept = memStorage(), had = [globalThis.fetch, globalThis.localStorage];
    kept.setItem('silinx.github-token', gh.token);
    gh.seed('pmalo/g', { 'silinx.json': PJ('src/Counter.vhd'), 'src/Counter.vhd': LINES });
    const ops = projectOps(() => store, {});
    globalThis.fetch = gh.fetch;
    Object.defineProperty(globalThis, 'localStorage', { value: kept, configurable: true, writable: true });
    try {
      const git = browserGit({ store: () => store, ops });
      await git.gitClone('https://github.com/pmalo/g');
      gh.commitFiles('pmalo/g', { 'silinx.json': PJ('src/counter.vhd'), 'src/Counter.vhd': null, 'src/counter.vhd': `${LINES}-- there\n` });
      await git.gitPull('g');
      const pj = await ops.project('g');
      assert.deepEqual(pj.fileTree.filter(f => /counter/i.test(f)), ['src/counter.vhd']);
      assert.equal(await ops.readFile('g', 'src/counter.vhd'), `${LINES}-- there\n`);
      await ops.writeFile('g', 'src/Notes.txt', 'mine\n');
      gh.commitFiles('pmalo/g', { 'src/notes.txt': 'theirs\n' });
      await assert.rejects(git.gitPull('g'), /git pull: a conflict in src\/Notes\.txt: nothing was pulled/);
      assert.equal(await ops.readFile('g', 'src/Notes.txt'), 'mine\n');
    } finally { globalThis.fetch = had[0]; Object.defineProperty(globalThis, 'localStorage', { value: had[1], configurable: true, writable: true }); }
  }
});

test('#9290 a pull through GitHub\'s API on the server\'s projects (no git program): the same, on the disk; a folder\'s binary file kept', async () => {
  const GH = await import('../server/git-github.js'), gh = fakeGitHub(), had = process.env.GH_TOKEN;
  const PJ = f => `${JSON.stringify({ name: 'gsrv', top: 'counter', files: [{ path: f, lang: 'vhdl', role: 'design' }] }, null, 2)}\n`;
  gh.seed('pmalo/gsrv', { 'silinx.json': PJ('src/Counter.vhd'), 'src/Counter.vhd': LINES });
  GH.GITHUB_TESTING.fetch = gh.fetch;
  process.env.GH_TOKEN = gh.token;
  try {
    await GH.gitClone({ url: 'https://github.com/pmalo/gsrv' });
    fs.writeFileSync(at('gsrv', 'src/logo.png'), BIN);
    gh.commitFiles('pmalo/gsrv', { 'silinx.json': PJ('SRC/counter.vhd'), 'src/Counter.vhd': null, 'SRC/counter.vhd': LINES });
    await GH.gitPull('gsrv');
    assert.deepEqual((await P.fileTree('gsrv')).filter(f => /counter|logo/i.test(f)), ['SRC/counter.vhd', 'SRC/logo.png']);
    assert.equal(fs.readFileSync(at('gsrv', 'SRC/counter.vhd'), 'utf8'), LINES);
    assert.deepEqual(fs.readFileSync(at('gsrv', 'SRC/logo.png')), BIN);
  } finally { GH.GITHUB_TESTING.fetch = null; if (had === undefined) delete process.env.GH_TOKEN; else process.env.GH_TOKEN = had; }
});

test('#9290 a drawing renamed there only in case and changed here: one drawing, both kept; renamed here: here\'s name kept; two-way: mine\'s', async () => {
  const fsm = (x, y) => `${JSON.stringify({ name: 'm', states: [{ id: 's1', name: 'A', x, y: 0, outputs: {} }, { id: 's2', name: 'B', x: 9, y, outputs: {} }], transitions: [], inputs: [], outputs: [] }, null, 2)}\n`;
  const side = files => ({ json: { name: 'p', files: [] }, files });
  const cmp = compareProjects({ ancestor: side({ 'M.fsm.json': fsm(0, 0) }), mine: side({ 'M.fsm.json': fsm(5, 0) }), theirs: side({ 'm.fsm.json': fsm(0, 7) }) });
  assert.deepEqual(cmp.files.map(f => [f.path, f.state, f.renamedTo]), [['M.fsm.json', 'merged', 'm.fsm.json']]);
  const m = await mergeProjects(cmp);
  assert.deepEqual([Object.keys(m.write), m.remove, m.renames], [['M.fsm.json'], [], [{ from: 'M.fsm.json', to: 'm.fsm.json' }]]);
  assert.deepEqual(JSON.parse(m.write['M.fsm.json']).states.map(s => [s.x, s.y]), [[5, 0], [9, 7]]);
  const here = compareProjects({ ancestor: side({ 'A.v': '1' }), mine: side({ 'a.v': '1' }), theirs: side({ 'A.v': '2' }) });
  assert.deepEqual([here.files.map(f => [f.path, f.state]), here.renames], [[['a.v', 'theirs']], []]);
  const two = compareProjects({ mine: side({ 'A.v': '1' }), theirs: side({ 'a.v': '1' }) });
  assert.deepEqual([two.files.map(f => [f.path, f.state]), two.renames], [[['A.v', 'same']], []]);
});

test('#9290 respelled, caseMoves, restorePlan: a disk with both spellings has two files, two folders', () => {
  const side = (files, json = { files: Object.keys(files).map(path => ({ path })) }) => ({ json, files });
  const both = respelled({ ancestor: side({ 'A.v': '1', 'a.v': '2' }), mine: side({ 'A.v': '1', 'a.v': '2' }), theirs: side({ 'A.v': '1', 'a.v': '3' }) });
  assert.deepEqual([Object.keys(both.sides.theirs.files), both.renames], [['A.v', 'a.v'], []]);
  const one = respelled({ ancestor: side({ 'x/A.v': '1' }), mine: side({ 'X/A.v': '1' }), theirs: side({ 'x/a.v': '1' }) });
  assert.deepEqual([one.renames, one.sides.theirs.json.files.map(f => f.path)], [[{ from: 'X/A.v', to: 'X/a.v' }], ['X/A.v']]);
  assert.deepEqual(caseMoves([{ from: 'r/a.v', to: 'R/A.v' }, { from: 'r/b.v', to: 'R/b.v' }], ['r/a.v', 'r/b.v', 'r/c.v']), [{ from: 'r', to: 'R' }, { from: 'R/a.v', to: 'R/A.v' }]);
  assert.deepEqual(caseMoves([{ from: 'r/a.v', to: 'R/a.v' }], ['r/a.v', 'R/b.v']), [{ from: 'r/a.v', to: 'R/a.v' }]);
  assert.deepEqual(caseMoves([{ from: 'r/a.v', to: 'R/a.v' }], ['r/a.v', 'R/a.v']), []);
  const plan = restorePlan({ json: {}, files: { 'A.v': '1' } }, { json: { files: [{ path: 'A.v' }, { path: 'a.v' }] }, files: { 'A.v': '0', 'a.v': '2' } }, { path: 'A.v' });
  assert.deepEqual([plan.write, plan.remove], [{ 'A.v': '1' }, []]);
  assert.deepEqual([speller(['src/a.v'])('SRC/B.v'), movedPath('src/a.v', 'src', 'SRC'), movedPath('srcs/a.v', 'src', 'SRC')], ['src/B.v', 'SRC/a.v', 'srcs/a.v']);
});

for (const [kind, make] of Object.entries(STORES)) {
  test(`#9323 ${kind}: Undo Merge of a merge that stopped halfway keeps the file made and the one rewritten since`, async () => {
    const { teacher, c } = await given(async st => {
      await P.writeFile(st, 'src/a.vhd', 'a theirs\n'); await P.writeFile(st, 'src/b.vhd', 'b theirs\n'); await P.writeFile(st, 'src/c.vhd', 'c theirs\n');
    }, { 'src/a.vhd': 'a\n', 'src/b.vhd': 'b\n' });
    const s = await make(teacher), { name, ops, S } = s, wrote = [];
    const failing = { ...S, write: async (nm, p, t) => { if (wrote.length === 2) throw new Error('EIO'); wrote.push(p); return S.write(nm, p, t); } };
    await assert.rejects(applyMerge(failing, name, c), /EIO/);
    assert.deepEqual(wrote, ['src/a.vhd', 'src/b.vhd']);
    await ops.writeFile(name, 'src/new_work.vhd', 'days of work\n'); await ops.writeFile(name, 'src/a.vhd', 'my rewrite\n');
    assert.deepEqual(await undoMerge(S, name), { restored: ['src/b.vhd'], removed: [], kept: ['src/a.vhd', 'src/new_work.vhd'] });
    const { files } = await S.read(name);
    assert.deepEqual(['src/a.vhd', 'src/b.vhd', 'src/c.vhd', 'src/new_work.vhd'].map(p => files[p]), ['my rewrite\n', 'b\n', undefined, 'days of work\n']);
    assert.deepEqual((await held(s)).listed.filter(p => /^src/.test(p)), ['src/a.vhd', 'src/b.vhd', 'src/new_work.vhd']);
  });
}

test('#9323 the MCP: contribution undo after a merge that stopped halfway: the work since kept, and named', async () => {
  const { teacher, c } = await given(async st => { await P.writeFile(st, 'src/a.vhd', 'a theirs\n'); await P.writeFile(st, 'src/b.vhd', 'b theirs\n'); }, { 'src/a.vhd': 'a\n', 'src/b.vhd': 'b\n' });
  const S = mergeStorage(P);
  await assert.rejects(applyMerge({ ...S, write: (nm, p, t) => (p === 'src/b.vhd' ? Promise.reject(new Error('EIO')) : S.write(nm, p, t)) }, teacher, c), /EIO/);
  await P.writeFile(teacher, 'src/new_work.vhd', 'days of work\n');
  const r = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'contribution', arguments: { action: 'undo', project: teacher } } })).result;
  assert.equal(r.content[0].text, `Undid the last merge of '${teacher}': 1 file(s) put back, 0 removed.\nWARNING: Undo Merge: changed since the merge stopped, kept as now: src/new_work.vhd.`);
  assert.equal(await P.readFile(teacher, 'src/a.vhd'), 'a\n');
});
