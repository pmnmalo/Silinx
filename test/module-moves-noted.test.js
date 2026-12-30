// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A module moved or copied between the project's places as one change (#11619: Move to ▸ a device or the bench, Make Local Copy, a row
// dragged with Option / Ctrl; core/library-moves.js asMove, core/whole-change.js), noted while it is made: the same project as step
// by step; the browser edition stopped at each write of its storage, or of a workspace folder's; one step of Undo; a file that
// another program changed since never written over; what a note may take out of the project's list; two devices with a module of
// the same name; the MCP's tools. (The local server stopped at each change of the disk: change-note.test.js.)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { mcpTools } from './mcp-tools.js';
import { fakeDirectory } from './fixtures/fs-access-fake.js';
import { memStorage } from './fixtures/mem-storage.js';
import { CASES, onBench, threeDevices, beside, withFile } from './fixtures/module-moves-cases.mjs';
import { browserStore, folderStore, projectOps } from '../web/js/project-store.js';
import { localNotes } from '../web/js/notes-local.js';
import { createHistory } from '../web/js/history.js';
import { copyModule, moveModule } from '../core/module-moves.js';

import { plannedChange, readChange, settleWhole } from '../core/whole-change.js';
import { changeFinished, changeTakenBack, changeUnsettled } from '../core/change-note.js';

let tmp, P, N, open;
before(async () => {
  tmp = await scratchEnv('silinx-moves-noted-');
  P = await import('../server/projects.js');
  N = await import('../server/change-note.js');
  const { migrateOnOpen } = await import('../server/bench-migrate.js');
  open = async name => (await migrateOnOpen(P, name))?.moved ?? null;
});
after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));

const plain = v => JSON.parse(JSON.stringify(v));
const byPath = (a, b) => (a.path < b.path ? -1 : 1);
// every file of a project of the store `X`, and its description (its id and name apart, its list in any order)
async function all(X, name) {
  const files = {};
  for (const f of (await X.fileTree(name)).sort()) files[f] = await X.readFile(name, f);
  const { id, name: n, fileTree, excluded, trusted, modified, ...pj } = await X.readProject(name);   // eslint-disable-line no-unused-vars
  return { files, excluded: excluded ?? [], pj: plain({ ...pj, files: [...pj.files].sort(byPath) }) };
}
let made = 0;
const project = async make => { const name = `M${++made}`; await make(P, name); await open(name); return name; };
const noteAt = name => path.join(P.projectDir(name), '.silinx', 'command.json');
const leaveNote = async (name, change) => { fs.mkdirSync(path.dirname(noteAt(name)), { recursive: true }); fs.writeFileSync(noteAt(name), await N.noteText(name, { change }, '.silinx/command.json')); };
const noting = asked => ({ ...P, commitChange: (n, c) => { asked.push(c); return N.commitChange(n, c); } });

for (const [title, { make, run, what, issue = 11619 }] of Object.entries(CASES)) {
  test(`#${issue} ${title}: the same project as step by step, in one request`, async () => {
    const [a, b] = [await project(make), await project(make)], asked = [];
    assert.deepEqual(await run(noting(asked), b), await run(P, a));
    assert.deepEqual(await all(P, b), await all(P, a));
    assert.equal(asked.length, 1, 'one request');
    assert.deepEqual([readChange(plain(asked[0])), changeFinished('x', asked[0])], [plain(asked[0]), `Project "x": ${what}, stopped halfway, was finished.`]);
    assert.deepEqual([fs.existsSync(noteAt(b)), await open(b), (await P.readSources(b)).filter(s => s.missing)], [false, null, []]);
  });
}

// ---- the browser edition
const pageOf = ops => ({
  readProject: n => ops.project(n, { asIs: true }), fileTree: async n => (await ops.project(n, { asIs: true })).fileTree, readSources: n => ops.sources(n),
  readFile: ops.readFile, readFileBytes: ops.readFileBytes, writeFile: ops.writeFile, renameFile: ops.renameFile, deleteFile: ops.deleteFile, commitChange: ops.commitChange,
  updateProject: async (n, fn) => { const { fileTree, ...pj } = await ops.project(n, { asIs: true }); return ops.saveProject(n, fn(pj) || pj); },   // eslint-disable-line no-unused-vars
});
// a browser that ends just before the store's change number `at` (0: never): that call, and what waits for it, never answers
function stopping(store, at) {
  let n = 0;
  const out = { ...store };
  for (const k of ['writeFile', 'saveJson', 'renamePath', 'removePath']) out[k] = (...a) => (++n === at ? new Promise(() => { out.stopped(); }) : store[k](...a));
  const ended = new Promise(r => { out.stopped = () => r('stopped'); });
  return { store: out, ended, count: () => n };
}
const KINDS = {
  browser: () => { const s = memStorage(); return browserStore(() => s); },
  folder: () => folderStore(fakeDirectory('ws')),
};
let stores = 0;   // (each a storage of its own: one's lock, held by a browser that ended, holds no other's)
const own = store => ({ ...store, label: `m${++stores}` });
// the server's project `from` in the browser edition, named p
async function inBrowser(kind, from) {
  const store = own(KINDS[kind]()), kept = memStorage(), notes = localNotes(() => kept, () => kind), ops = projectOps(() => store, {}, { notes });
  await ops.create({ name: 'p' });
  const { files, pj } = await all(P, from);
  for (const [f, t] of Object.entries(files)) await ops.writeFile('p', f, t);
  await ops.saveProject('p', { ...await ops.project('p', { asIs: true }), ...pj, name: 'p' });
  await ops.project('p');
  return { store, kept, notes, ops };
}
for (const [title, { make, run, what, again: whole_ = false, issue = 11619 }] of Object.entries(CASES)) for (const kind of /to the bench|^Make Local Copy$|the bench's module$|a drawing kept$|a device alone$/.test(title) ? ['browser', 'folder'] : ['browser']) {
  test(`#${issue} the browser edition (${kind}) stopped before each write of ${title}: finished at the next opening, said once`, async () => {
    const from = await project(make), whole = await inBrowser(kind, from), counted = stopping(whole.store, 0);
    await run(pageOf(projectOps(() => counted.store, {}, { notes: whole.notes })), 'p');
    const n = counted.count(), after = await all(pageOf(whole.ops), 'p');
    assert.ok(n >= 1, `${n} writes`);
    for (let k = 1; k <= n; k++) {
      const m = await inBrowser(kind, from), s = stopping(m.store, k), at = `stopped before write ${k} of ${n}`;
      assert.equal(await Promise.race([run(pageOf(projectOps(() => s.store, {}, { notes: m.notes })), 'p'), s.ended]), 'stopped', at);
      assert.equal(m.kept.m.size, 1, at);
      const again = projectOps((x => () => x)(own(m.store)), {}, { notes: m.notes });
      assert.equal((await again.project('p')).moved, whole_ && k === n ? undefined : `Project "p": ${what}, stopped halfway, was finished.`, at);
      assert.deepEqual([await all(pageOf(again), 'p'), (await again.project('p')).moved, m.kept.m.size], [after, undefined, 0], at);
    }
  });
}

test('#11619 one step of Undo and Redo: a drawing moved to the bench, its test bench back in the project\'s list', async () => {
  const c = CASES['a drawing to the bench'], m = await inBrowser('browser', await project(c.make)), api = { ...m.ops, commitChange: m.ops.commitChange };
  const X = pageOf(api), was = await all(X, 'p');
  let files = (await m.ops.project('p')).fileTree;
  const h = createHistory(api, { project: () => 'p', files: () => files, flush: async () => {}, restored: async () => { files = (await m.ops.project('p')).fileTree; } });
  await h.run('Move', () => c.run(pageOf(api), 'p'));
  const now = await all(X, 'p');
  assert.deepEqual([now.pj.files, now.pj.simTop || '', Object.keys(now.files).includes('basys2/sim/tb_gates.vhd')], [[], '', true]);
  await h.undo();
  assert.deepEqual(await all(X, 'p'), was);
  await h.redo();
  assert.deepEqual(await all(X, 'p'), now);
});

// ---- a file that another program changed since
test('#11672 Implement in stopped, a file changed since by another program: never written over, finished or taken back', async () => {
  const c = CASES['Implement in, the bench\'s module'], BENCH = 'bench.circ.json', UCF = 'basys2/constraints/gates.ucf';
  const start = async () => { const name = await project(c.make), was = await all(P, name), x = await changeOf(name, c); return { name, was, x, of: f => x.writes.find(w => w.path === f) }; };
  const taken = (s, f) => changeTakenBack(s.name, s.x, `${f} changed since by another program`);
  const a = await start(), ucf = a.x.writes.find(w => /\.ucf$/.test(w.path));
  assert.ok(ucf, `${UCF}: ${a.x.writes.map(w => w.path)}`);
  // the bench, its chip on it still: taken back, their bench kept
  const theirs = `${a.was.files[BENCH]}\n`;
  await P.renameFile(a.name, ...a.x.moves[0]);
  await P.writeFile(a.name, BENCH, theirs);
  assert.equal((await settleWhole(P, a.name, a.x)).line, taken(a, BENCH));
  assert.deepEqual(await all(P, a.name), { ...a.was, files: { ...a.was.files, [BENCH]: theirs } });
  // the bench, once its chip had left it: finished, their bench kept
  const b = await start(), without = `${b.of(BENCH).text}\n`;
  await P.writeFile(b.name, BENCH, without);
  assert.equal((await settleWhole(P, b.name, b.x)).line, changeFinished(b.name, b.x));
  const done = await all(P, b.name);
  assert.deepEqual([done.files[BENCH], done.files[ucf.path], 'basys2/src/inv.v' in done.files, 'src/inv.v' in done.files], [without, ucf.text, true, false]);
  // the constraints file, before it had the pins: taken back; with them: finished
  const d = await start(), own = `${ucf.was ?? ''}# theirs\n`;
  await P.writeFile(d.name, BENCH, d.of(BENCH).text);
  await P.writeFile(d.name, ucf.path, own);
  assert.equal((await settleWhole(P, d.name, d.x)).line, taken(d, ucf.path));
  const back = await all(P, d.name);
  assert.deepEqual([back.files[BENCH], back.files[ucf.path], back.files['src/inv.v']], [d.was.files[BENCH], own, d.was.files['src/inv.v']]);
  const e = await start(), more = `${ucf.text}# theirs\n`;
  await P.writeFile(e.name, ucf.path, more);
  assert.equal((await settleWhole(P, e.name, e.x)).line, changeFinished(e.name, e.x));
  assert.equal(await P.readFile(e.name, ucf.path), more);
  // on both sides: left as it is, said
  const f = await start();
  await P.writeFile(f.name, BENCH, `${f.of(BENCH).text}\n`);
  await P.writeFile(f.name, ucf.path, own);
  const as = await all(P, f.name), said = (await settleWhole(P, f.name, f.x)).line;
  assert.equal(said, changeUnsettled(f.name, f.x, `${ucf.path}, ${BENCH} changed since by another program`));
  assert.match(said, /: look for its files in both places, and its chip on the bench\.$/);
  assert.deepEqual(await all(P, f.name), as);
});

const changeOf = async (name, c) => { let got = null; await c.run({ ...P, commitChange: async (n, x) => { got = x; } }, name); return got; };
test('#11619 stopped, a file changed since by another program: never written over, the move finished or taken back', async () => {
  const c = CASES['a drawing to the bench'], drawing = 'basys2/src/gates.sch.json';
  // the drawing, which names its HDL file as before: taken back, its HDL file and its test bench in the project again
  const a = await project(c.make), was = await all(P, a), x = await changeOf(a, c);
  assert.deepEqual([x.left, x.removes.map(r => r.path)], [[{ path: 'basys2/sim/tb_gates.vhd', lang: 'vhdl', role: 'sim' }], ['basys2/src/gates.vhd']]);
  await P.renameFile(a, ...x.moves[0]);
  await P.deleteFile(a, 'basys2/src/gates.vhd', { trash: true });
  await P.updateProject(a, pj => ({ ...pj, files: [], simTop: '' }));
  const theirs = `${was.files[drawing]}\n`;
  await P.writeFile(a, 'src/gates.sch.json', theirs);
  assert.equal((await settleWhole(P, a, x)).line, changeTakenBack(a, x, 'src/gates.sch.json changed since by another program'));
  assert.deepEqual(await all(P, a), { ...was, files: { ...was.files, [drawing]: theirs } });
  // the list of the project: a source another program added stays, the test bench alone leaves it
  const b = await project(c.make), y = await changeOf(b, c);
  await P.writeFile(b, 'basys2/src/more.vhd', 'entity more is end;\n');
  assert.equal((await settleWhole(P, b, y)).line, changeFinished(b, y));
  assert.deepEqual((await P.readProject(b)).files.map(f => f.path), ['basys2/src/more.vhd']);
  // the user of a module copied, which names it as before: taken back, the copy gone
  const l = CASES['Make Local Copy'], d = await project(l.make), z = await changeOf(d, l), had = await all(P, d), text = `${had.files['basys2/src/pong.v']}// theirs\n`;
  await P.writeFile(d, 'basys2/src/debounce_basys2.v', z.writes.find(w => w.was === null).text);
  await P.writeFile(d, 'basys2/src/pong.v', text);
  assert.equal((await settleWhole(P, d, z)).line, changeTakenBack(d, z, 'basys2/src/pong.v changed since by another program'));
  assert.deepEqual(await all(P, d), { ...had, files: { ...had.files, 'basys2/src/pong.v': text } });
  // the copy itself, changed once made: finished, their text kept
  const e = await project(l.make), v = await changeOf(e, l), copy = `${v.writes.find(w => w.was === null).text}// theirs\n`;
  await P.writeFile(e, 'basys2/src/debounce_basys2.v', copy);
  assert.equal((await settleWhole(P, e, v)).line, changeFinished(e, v));
  assert.equal(await P.readFile(e, 'basys2/src/debounce_basys2.v'), copy);
  assert.match(await P.readFile(e, 'basys2/src/pong.v'), /debounce_basys2 /);
});

test('#11672 Remove with local copies stopped, a file changed since by another program: never written over, finished or taken back', async () => {
  const c = CASES['Remove with local copies, the files deleted'], USER = 'basys2/src/pong.v', LIB = 'lib/debounce.v', BENCH = 'bench.circ.json';
  const start = async () => { const name = await project(c.make), was = await all(P, name), x = await changeOf(name, c); return { name, was, x, of: f => x.writes.find(w => w.path === f).text }; };
  // the module, changed since: it stays, and all of the removal is taken back; so with a user that names it as before, and a bench
  for (const [f, theirs] of [[LIB, s => `${s.was.files[LIB]}// theirs\n`], [USER, s => `${s.was.files[USER]}// theirs\n`], [BENCH, s => `${s.was.files[BENCH]}\n`]]) {
    const s = await start(), text = theirs(s);
    for (const w of s.x.writes.filter(w => w.path !== f)) await P.writeFile(s.name, w.path, w.text);
    await P.writeFile(s.name, f, text);
    assert.equal((await settleWhole(P, s.name, s.x)).line, changeTakenBack(s.name, s.x, `${f} changed since by another program`), f);
    assert.deepEqual(await all(P, s.name), { ...s.was, files: { ...s.was.files, [f]: text } }, f);
  }
  // a user that names the copy already: finished, theirs kept
  const s = await start(), text = `${s.of(USER)}// theirs\n`;
  for (const w of s.x.writes.filter(w => w.was === null)) await P.writeFile(s.name, w.path, w.text);
  await P.writeFile(s.name, USER, text);
  assert.equal((await settleWhole(P, s.name, s.x)).line, changeFinished(s.name, s.x));
  const done = await all(P, s.name);
  assert.deepEqual([done.files[USER], LIB in done.files, done.files[BENCH]], [text, false, s.of(BENCH)]);
});

test('#11672 Remove with local copies of a device alone on its bench, its top the Library module: the copy its top', async () => {
  const make = async (X, n) => {
    await X.createProject({ name: n, template: 'pong-fpga' });
    const { moveToLibrary } = await import('../core/library-moves.js');
    await moveToLibrary(X, n, 'pong', { submodules: false });
    await X.updateProject(n, pj => ({ ...pj, top: 'pong' }));
  };
  for (const store of [P, noting([])]) {
    const name = await project(make), { removeCopied } = await import('../core/remove-copied.js');
    assert.equal((await P.readProject(name)).top, 'pong');
    const r = await removeCopied(store, name, { used: ['lib/pong.v'], items: [{ file: 'lib/pong.v', hdl: null }], jobs: [['pong', null, false, 'lib/pong.v']], del: true });
    assert.deepEqual([(await P.readProject(name)).top, r.uses, r.deleted], ['pong_basys2', [], ['lib/pong.v']]);
  }
});

test('#11712 a device given the name another had, in one save: the same project as step by step, not noted', async () => {
  const [a, b] = [await project(withFile), await project(withFile)], asked = [], run = beside(['basys2', 'main'], ['two', 'basys2']);
  assert.deepEqual(await run(noting(asked), b), await run(P, a));
  assert.deepEqual([await all(P, b), asked], [await all(P, a), []]);
  const tree = await P.fileTree(b);
  assert.deepEqual([tree.includes('basys2/src/x.v'), tree.includes('main/src/traffic.fsm.json'), tree.some(f => f.startsWith('two/'))], [true, true, false]);
});

test('#11712 a device\'s rename stopped, a file changed since by another program: never written over, finished or taken back', async () => {
  const c = CASES['Rename of a device alone'], BENCH = 'bench.circ.json', DRAWING = 'src/traffic.fsm.json', edit = (t, f) => { const d = JSON.parse(t); f(d); return JSON.stringify(d, null, 2); };
  const [T, F] = ['taken back', 'finished'];
  // (`moved`: its folder is; `on`: the file changed, `f` how)
  for (const [title, moved, on, f, end] of [
    ['its bench, a wire more, still with its old name', true, BENCH, d => { d.wires = []; d.note = 'theirs'; }, T],
    ['its drawing, still linked to the old folder', true, DRAWING, d => { d.theirs = 1; }, T],
    ['its bench, renamed there too', true, BENCH, d => { d.parts[0].label = 'main'; d.parts[0].constraints = 'main/constraints/top.ucf'; d.note = 'theirs'; }, F],
    ['its bench, before its folder moved', false, BENCH, d => { d.note = 'theirs'; }, T],
  ]) {
    const n = await project(c.make), was = await all(P, n);
    let x = null;
    await c.run({ ...P, commitChange: async (m, y) => { x = y; } }, n);
    if (moved) await P.renameFile(n, 'basys2', 'main');
    const at = on === BENCH ? BENCH : `${moved ? 'main' : 'basys2'}/${on}`, theirs = edit(await P.readFile(n, at), f);
    await P.writeFile(n, at, theirs);
    await leaveNote(n, x);
    const line = await open(n), dir = end === F ? 'main' : 'basys2', now = on === BENCH ? BENCH : `${dir}/${on}`;
    assert.equal(line, end === F ? 'Project "'.concat(n, '": the rename of the device basys2 to main, stopped halfway, was finished.')
      : `WARNING: Project "${n}": the rename of the device basys2 to main, stopped halfway, could not be finished (${at} changed since by another program): taken back.`, title);
    const left = await all(P, n), kept = JSON.parse(left.files[now]);
    assert.ok(on === BENCH ? kept.note === 'theirs' : kept.theirs === 1, `${title}: their change kept`);
    assert.deepEqual([Object.keys(left.files).filter(p => p.includes('/')).every(p => p.startsWith(`${dir}/`)), left.pj.constraints, Object.keys(left.files).length], [true, `${dir}/constraints/top.ucf`, Object.keys(was.files).length], title);
    assert.deepEqual([fs.existsSync(noteAt(n)), await open(n)], [false, null], title);
  }
});

test('#11753 a file\'s rename stopped, the bench changed since by another program: never written over, finished or taken back', async () => {
  const c = CASES['Rename of the program a microcontroller runs'], BENCH = 'bench.circ.json', [A, B] = ['uno/src/other.asm', 'uno/src/prog.asm'];
  for (const [title, moved, fw, end] of [
    ['with the old program', true, null, A], ['with the old program, the file not moved', false, null, A], ['with the new one', true, 'uno/build/prog.hex', B],
  ]) {
    const n = await project(c.make), files = Object.keys((await all(P, n)).files).length;
    let x = null;
    await c.run({ ...P, commitChange: async (m, y) => { x = y; } }, n);
    if (moved) await P.renameFile(n, A, B);
    const d = JSON.parse(await P.readFile(n, BENCH));
    d.note = 'theirs';
    if (fw) d.parts.find(p => p.label === 'uno').firmware = fw;
    await P.writeFile(n, BENCH, JSON.stringify(d, null, 2));
    await leaveNote(n, x);
    // (the new one: nothing was left to do, nothing said)
    assert.equal(await open(n), end === B ? null : `WARNING: Project "${n}": ${c.what}, stopped halfway, could not be finished (${BENCH} changed since by another program): taken back.`, title);
    const tree = await P.fileTree(n), kept = JSON.parse(await P.readFile(n, BENCH));
    assert.deepEqual([tree.filter(f => f === A || f === B), kept.note, kept.parts.find(p => p.label === 'uno').firmware, tree.length], [[end], 'theirs', `uno/build/${end === B ? 'prog' : 'other'}.hex`, files], title);
    assert.deepEqual([fs.existsSync(noteAt(n)), await open(n)], [false, null], title);
  }
});

test('#11713 a device\'s change stopped, a file changed since by another program: never written over, finished or taken back', async () => {
  const c = CASES['Change of an FPGA beside others for another board'], BENCH = 'bench.circ.json', UCF = 'constraints/top.ucf', [T, F] = ['taken back', 'finished'];
  const theirs = (t, f) => (f === BENCH ? JSON.stringify({ ...JSON.parse(t), note: 'theirs' }, null, 2) : `${t}# theirs\n`);
  // (`now`: the file as the change leaves it, else as it was; `moved`: the folder is)
  for (const [title, on, now, moved, end] of [
    ['its bench, the old board', BENCH, false, true, T], ['its bench, the new board', BENCH, true, true, F],
    ['its constraints file, the old pins', UCF, false, true, T], ['the old pins, its folder not moved', UCF, false, false, T], ['the new pins', UCF, true, true, F],
  ]) {
    const n = await project(c.make), was = Object.keys((await all(P, n)).files).length;
    let x = null;
    await c.run({ ...P, commitChange: async (m, y) => { x = y; } }, n);
    assert.deepEqual(x.folders, [['basys2', 'nexys2']]);
    if (moved) await P.renameFile(n, 'basys2', 'nexys2');
    const at = on === BENCH ? BENCH : `${moved ? 'nexys2' : 'basys2'}/${on}`, w = x.writes.find(y => y.path === (on === BENCH ? BENCH : `nexys2/${on}`)), text = theirs(now ? w.text : w.was, on);
    await P.writeFile(n, at, text);
    await leaveNote(n, x);
    assert.equal(await open(n), end === F ? `Project "${n}": ${c.what}, stopped halfway, was finished.` : `WARNING: Project "${n}": ${c.what}, stopped halfway, could not be finished (${at} changed since by another program): taken back.`, title);
    const dir = end === F ? 'nexys2' : 'basys2', tree = await P.fileTree(n), board = JSON.parse(await P.readFile(n, BENCH)).parts.find(p => p.label === dir)?.type;
    assert.equal(await P.readFile(n, on === BENCH ? BENCH : `${dir}/${on}`), text, title);
    assert.deepEqual([board, tree.some(f => f.startsWith(end === F ? 'basys2/' : 'nexys2/')), tree.length], [`fpga-${dir}`, false, was], title);
    assert.deepEqual([fs.existsSync(noteAt(n)), await open(n)], [false, null], title);
  }
});

test('#11713 what a device\'s change may say in a note: one device, its own folder alone, no file moved besides', () => {
  const c = { op: 'change', from: 'uno', to: 'mega', folders: [['uno', 'mega']], moves: [], writes: [{ path: 'bench.circ.json', was: '{}', text: '{ }' }], removes: [{ path: 'mega/build/a.hex', was: ':' }], left: [], aside: [], roles: {}, settings: { board: { was: 'arduino-uno', now: 'arduino-mega' } } };
  assert.ok(readChange(c));
  assert.ok(readChange({ ...c, to: 'uno', folders: [] }), 'its name kept');
  for (const bad of [{ from: 'a, b', to: 'c, d', folders: [] }, { folders: [['two', 'mega']] }, { folders: [['uno', '../x']] }, { moves: [['mega/a', 'mega/b']] }, { aside: ['a'] }, { settings: { board: { was: 1, now: 'x' } } }, { settings: { trusted: { was: false, now: true } } }]) assert.equal(readChange({ ...c, ...bad }), null, JSON.stringify(bad));
});

test('#11712 what a device\'s rename may say in a note: its own folders alone, each name once, no file moved besides', async () => {
  const n = await project(CASES['Rename of a device alone'].make), C = { op: 'device', from: 'basys2, two', to: 'main, other', folders: [['basys2', 'main']], moves: [], writes: [], removes: [], left: [], aside: [], roles: {}, settings: {} };
  assert.deepEqual(readChange(C), C);
  assert.deepEqual(readChange({ ...C, from: 'Basys2', to: 'basys2', folders: [['Basys2', 'basys2']] })?.folders, [['Basys2', 'basys2']], 'its case alone');
  const bad = [{ folders: [['src', 'main']] }, { folders: [['basys2', 'other']] }, { folders: [['basys2', '../main']] }, { folders: [['.git', 'main']] }, { folders: 'x' }, { folders: [['basys2']] }, { to: 'main' }, { from: 'basys2, a/b' }, { from: '', to: '' },
    { to: 'main, basys2' }, { op: 'move', to: 'two' }, { moves: [['main/a.v', 'main/b.v']] }, { removes: [{ path: 'main/a.v', was: '' }] }, { aside: ['main/a.v'] }];
  for (const x of bad) assert.equal(readChange({ ...C, ...x }), null, JSON.stringify(x));
  assert.ok((await P.fileTree(n)).includes('basys2/src/top.vhd'));
});

test('#11711 Convert to Schematic stopped, a file changed since by another program: never written over, the module\'s code in the project', async () => {
  const c = CASES['Convert to Schematic, a module of a file of two'], BOTH = 'basys2/src/both.v', SCH = 'basys2/src/g1.sch.json', HDL = 'basys2/src/g1.v';
  const start = async (k = c) => { const name = await project(k.make), was = await all(P, name), x = await changeOf(name, k); return { name, was, x, of: f => x.writes.find(w => w.path === f).text }; };
  // its file, the module still in it: taken back, theirs kept; the module no more in it: finished, theirs kept
  const a = await start(), theirs = `${a.was.files[BOTH]}// theirs\n`;
  await P.writeFile(a.name, BOTH, theirs);
  await P.writeFile(a.name, HDL, a.of(HDL));
  assert.equal((await settleWhole(P, a.name, a.x)).line, changeTakenBack(a.name, a.x, `${BOTH} changed since by another program`));
  assert.deepEqual(await all(P, a.name), { ...a.was, files: { ...a.was.files, [BOTH]: theirs } });
  const b = await start(), rest = `${b.of(BOTH)}// theirs\n`;
  await P.writeFile(b.name, BOTH, rest);
  assert.equal((await settleWhole(P, b.name, b.x)).line, changeFinished(b.name, b.x));
  assert.deepEqual((await all(P, b.name)).files, { ...b.was.files, [BOTH]: rest, [HDL]: b.of(HDL), [SCH]: b.of(SCH) });
  // a schematic of theirs there: the module's code back in its file, theirs kept
  const d = await start(), sch = '{"name":"g1"}';
  await P.writeFile(d.name, BOTH, d.of(BOTH));
  await P.writeFile(d.name, SCH, sch);
  assert.equal((await settleWhole(P, d.name, d.x)).line, changeTakenBack(d.name, d.x, `${SCH} changed since by another program`));
  assert.deepEqual((await all(P, d.name)).files, { ...d.was.files, [SCH]: sch });
  // a file of one module: as written by hand, taken back; an architecture's file, removed by the conversion, changed: it stays
  for (const [title, f] of [['Convert to Schematic, a file of one module', HDL], ['Convert to Schematic, an architecture in a file of its own', 'basys2/src/g1_r.vhd']]) {
    const s = await start(CASES[title]), text = `${s.was.files[f]}\n`;
    await P.writeFile(s.name, SCH, s.of(SCH));
    await P.writeFile(s.name, f, text);
    assert.equal((await settleWhole(P, s.name, s.x)).line, changeTakenBack(s.name, s.x, `${f} changed since by another program`), title);
    assert.deepEqual(await all(P, s.name), { ...s.was, files: { ...s.was.files, [f]: text } }, title);
  }
  // on both sides: left as it is, said
  const e = await start();
  await P.writeFile(e.name, BOTH, rest);
  await P.writeFile(e.name, SCH, sch);
  const line = (await settleWhole(P, e.name, e.x)).line;
  assert.equal(line, changeUnsettled(e.name, e.x, `${SCH}, ${BOTH} changed since by another program`));
  assert.match(line, /: look for its HDL file and its schematic\.$/);
});

test('#11711 a conversion\'s note: the roles of its own new sources alone, a path of the project', async () => {
  const c = CASES['Convert to Schematic, the file\'s own module, the other given a file, both the simulation\'s'], x = await changeOf(await project(c.make), c);
  assert.deepEqual(readChange(plain(x)), plain(x));
  assert.ok(x.writes.some(w => w.was === null && /\/g2\.v$/.test(w.path)));
  for (const more of [{ roles: { 'basys2/src/other.v': 'sim' } }, { roles: { [x.writes.find(w => w.was === null).path]: 'top' } }, { roles: [] }, { to: '../g1.sch.json' }, { to: 'silinx.json' }]) assert.equal(readChange({ ...plain(x), ...more }), null, JSON.stringify(more));
  const { roles, ...before } = plain(x);   // eslint-disable-line no-unused-vars
  assert.deepEqual(readChange(before).roles, {});   // (a note of before)
});

test('#11712 one step of Undo and Redo: a device renamed, its folder with it', async () => {
  const c = CASES['Rename of a device beside others'], m = await inBrowser('browser', await project(c.make)), api = { ...m.ops, commitChange: m.ops.commitChange };
  const X = pageOf(api), was = await all(X, 'p');
  let files = (await m.ops.project('p')).fileTree;
  const h = createHistory(api, { project: () => 'p', files: () => files, flush: async () => {}, restored: async () => { files = (await m.ops.project('p')).fileTree; } });
  await h.run('Rename', () => c.run(pageOf(api), 'p'));
  const now = await all(X, 'p');
  assert.deepEqual([Object.keys(now.files).some(f => f.startsWith('basys2/')), now.files['main/src/top.vhd'], now.pj.system.emulate], [false, was.files['basys2/src/top.vhd'], { nodes: ['main', 'uno'], models: { main: 'fast' } }]);
  await h.undo();
  assert.deepEqual(await all(X, 'p'), was);
  await h.redo();
  assert.deepEqual(await all(X, 'p'), now);
});

test('#11713 one step of Undo and Redo: a microcontroller changed, its folder and its old firmware with it', async () => {
  const c = CASES['Change of a microcontroller alone'], m = await inBrowser('browser', await project(c.make)), api = { ...m.ops, commitChange: m.ops.commitChange };
  const X = pageOf(api), was = await all(X, 'p');
  let files = (await m.ops.project('p')).fileTree;
  const h = createHistory(api, { project: () => 'p', files: () => files, flush: async () => {}, restored: async () => { files = (await m.ops.project('p')).fileTree; } });
  await h.run('Change Device', () => c.run(pageOf(api), 'p'));
  const now = await all(X, 'p');
  assert.deepEqual([Object.keys(was.files).includes('uno/build/regs.hex'), Object.keys(now.files).some(f => f.startsWith('uno/') || /\.hex$/.test(f)), now.pj.board], [true, false, was.pj.board && 'arduino-mega']);
  await h.undo();
  assert.deepEqual(await all(X, 'p'), was);
  await h.redo();
  assert.deepEqual(await all(X, 'p'), now);
});

test('#11753 one step of Undo and Redo: a program renamed, its device\'s firmware with it', async () => {
  const c = CASES['Rename of the program a microcontroller runs'], m = await inBrowser('browser', await project(c.make)), api = { ...m.ops, commitChange: m.ops.commitChange };
  const X = pageOf(api), was = await all(X, 'p'), firmware = x => JSON.parse(x.files['bench.circ.json']).parts.find(p => p.label === 'uno').firmware;
  let files = (await m.ops.project('p')).fileTree;
  const h = createHistory(api, { project: () => 'p', files: () => files, flush: async () => {}, restored: async () => { files = (await m.ops.project('p')).fileTree; } });
  await h.run('Rename', () => c.run(pageOf(api), 'p'));
  const now = await all(X, 'p');
  assert.deepEqual([firmware(was), firmware(now)], ['uno/build/other.hex', 'uno/build/prog.hex']);
  await h.undo();
  assert.deepEqual(await all(X, 'p'), was);
  await h.redo();
  assert.deepEqual(await all(X, 'p'), now);
});

test('#11672 one step of Undo and Redo: a drawing removed with local copies, its files kept, in the project again', async () => {
  const c = CASES['Remove with local copies, a drawing kept'], m = await inBrowser('browser', await project(c.make)), api = { ...m.ops, commitChange: m.ops.commitChange };
  const X = pageOf(api), was = await all(X, 'p');
  let files = (await m.ops.project('p')).fileTree;
  const h = createHistory(api, { project: () => 'p', files: () => files, flush: async () => {}, restored: async () => { files = (await m.ops.project('p')).fileTree; } });
  await h.run('Remove', () => c.run(pageOf(api), 'p'));
  const now = await all(X, 'p');
  assert.deepEqual([now.excluded, now.pj.files.some(f => f.path === 'lib/traffic.vhd'), 'lib/traffic.vhd' in now.files], [['lib/traffic.fsm.json'], false, true]);
  await h.undo();
  assert.deepEqual(await all(X, 'p'), was);
  await h.redo();
  assert.deepEqual(await all(X, 'p'), now);
});

test('#11619 a file changed while the move is worked out: refused, nothing moved nor copied', async () => {
  for (const [title, f, did] of [['a drawing to the bench', 'basys2/src/gates.sch.json', 'moved'], ['Make Local Copy', 'basys2/src/pong.v', 'copied'], ['Implement in, the bench\'s module', 'bench.circ.json', 'implemented'], ['Remove with local copies, the files deleted', 'lib/debounce.v', 'removed']]) {
    const c = CASES[title], name = await project(c.make), was = await all(P, name), theirs = `${was.files[f]}\n`;
    await assert.rejects(c.run({ ...P, commitChange: async (n, x) => { await P.writeFile(n, f, theirs); return N.commitChange(n, x); } }, name),
      { message: `'${f}' was changed meanwhile (by another window, tab or tool): nothing was ${did}; try again` });
    assert.deepEqual([await all(P, name), fs.existsSync(noteAt(name))], [{ ...was, files: { ...was.files, [f]: theirs } }, false]);
  }
});

test('#11619 what a note may say: a place, and the sources out of the list, the project\'s own, no other field, not too many', async () => {
  const f = { path: 'sim/tb_m.v', lang: 'verilog', role: 'sim' }, C = { op: 'move', from: 'm', to: 'bench', moves: [['a/src/m.v', 'src/m.v']], writes: [], removes: [], left: [f], aside: [], roles: {}, settings: {} };
  assert.deepEqual(readChange(C), C);
  for (const to of ['two', 'lib', 'a-b']) assert.equal(readChange({ ...C, to })?.to, to);
  for (const to of ['', '..', 'a/b', '/a', '.git', 'a\u202e', 7, null]) assert.equal(readChange({ ...C, to }), null, String(to));
  const bad = [{ ...f, path: '../x.v' }, { ...f, path: '/x.v' }, { ...f, path: '.git/x.v' }, { ...f, path: 'silinx.json' }, { ...f, path: 'a/../x.v' }, { ...f, path: 'x.txt' }, { ...f, lang: 'c' }, { ...f, role: 'other' }, { ...f, more: 1 }, 'sim/tb_m.v', null, [f]];
  for (const x of bad) assert.equal(readChange({ ...C, left: [f, x] }), null, JSON.stringify(x));
  for (const left of [null, {}, 'x', Array.from({ length: 1001 }, (_, i) => ({ ...f, path: `sim/t${i}.v` }))]) assert.equal(readChange({ ...C, left }), null);
  assert.equal(readChange({ ...C, left: Array.from({ length: 1000 }, (_, i) => ({ ...f, path: `sim/t${i}.v` })) }).left.length, 1000);
  for (const to of ['..', 'a/b', '']) assert.equal(readChange({ ...C, op: 'implement', to }), null, to);
  assert.equal(readChange({ ...C, op: 'implement', to: 'two' }).op, 'implement');
  // (files put out of the project, #11672: its own)
  assert.deepEqual(readChange({ ...C, op: 'remove', to: 'lib', aside: ['lib/m.fsm.json'] }).aside, ['lib/m.fsm.json']);
  for (const aside of [null, 'x', [7], ['../x'], ['.git/x'], ['silinx.json'], Array.from({ length: 1001 }, (_, i) => `lib/a${i}`)]) assert.equal(readChange({ ...C, aside }), null, JSON.stringify(aside)?.slice(0, 40));
  // (Rename Module's note, from before there was one)
  const { left, ...old } = { ...C, op: 'module', to: 'n' };   // eslint-disable-line no-unused-vars
  assert.deepEqual(readChange(old).left, []);
  // (one refused written in a project: nothing done, the note gone)
  const name = await project(CASES['a drawing to the bench'].make), was = await all(P, name);
  await leaveNote(name, { ...C, moves: [], left: [{ ...f, path: '../../x.v' }] });
  assert.deepEqual([await open(name), await all(P, name), fs.existsSync(noteAt(name))], [null, was, false]);
});

// ---- two devices with a module of the same name (#9242)
test('#11619 two devices with a module of the same name: the one asked for moves or is copied, the other device\'s as it was', async () => {
  const INV = 'module inv(input a, output y);\n  assign y = ~a;\nendmodule\n', OTHER = INV.replace('~a', 'a');
  const TOP = 'module top_two(input a, output y);\n  inv u0(.a(a), .y(y));\nendmodule\n';
  const make = async (X, name) => {
    await threeDevices(X, name, 'gates-fpga');
    for (const [f, t] of [['basys2/src/inv.v', INV], ['two/src/inv.v', OTHER], ['two/src/top_two.v', TOP]]) await X.writeFile(name, f, t);
    await onBench(X, name, m => m.parts.push({ id: 'F3', type: 'fpga-basys2', x: 0, y: 160, label: 'three', variant: '250', lang: 'verilog' }));
  };
  for (const [title, run, file] of [
    ['moved', (X, n) => moveModule(X, n, 'inv', 'three', { at: 'basys2' }), 'three/src/inv.v'],
    ['copied', (X, n) => copyModule(X, n, 'inv', 'three', { at: 'basys2', as: 'duplicate' }), 'three/src/inv_three.v'],
  ]) {
    const [a, b] = [await project(make), await project(make)], asked = [];
    await run(P, a);
    await run(noting(asked), b);
    assert.deepEqual([await all(P, b), asked.length], [await all(P, a), 1], title);
    const at = (await all(P, b)).files;
    assert.deepEqual([at['two/src/inv.v'], at['two/src/top_two.v'], at[file], 'basys2/src/inv.v' in at], [OTHER, TOP, INV.replace('module inv', `module ${path.posix.basename(file, '.v')}`), title === 'copied'], title);
    // (stopped after its note, before its first step)
    const c = await project(make);
    await leaveNote(c, asked[0]);
    assert.equal(await open(c), changeFinished(c, asked[0]));
    assert.deepEqual(await all(P, c), await all(P, a), title);
    // (the other device's changed since by another program: no file of the move, it stays theirs)
    const d = await project(make);
    await P.writeFile(d, 'two/src/inv.v', `${OTHER}// theirs\n`);
    assert.equal((await settleWhole(P, d, asked[0])).line, changeFinished(d, asked[0]));
    assert.equal(await P.readFile(d, 'two/src/inv.v'), `${OTHER}// theirs\n`);
  }
});

test('#11619 a drawing moved to a microcontroller: its code made there, its HDL file gone, in the change', async () => {
  const c = CASES['a drawing to a microcontroller'], name = await project(c.make), x = await changeOf(name, c), tree = await (async () => { await N.commitChange(name, x); return P.fileTree(name); })();
  const d = JSON.parse(await P.readFile(name, 'uno/traffic.fsm.json').catch(() => P.readFile(name, 'uno/src/traffic.fsm.json')));
  assert.match(d.generatedFile, /^uno\/.*\.(c|cpp|h)$/);
  assert.deepEqual([tree.includes(d.generatedFile), tree.filter(f => /\/traffic\.(vhd|v)$/.test(f))], [true, []]);
});

test('#11619 a Library module only given to a device, one file\'s write: not noted', async () => {
  const name = await project(CASES['Make Local Copy'].make), asked = [];
  const r = await copyModule(noting(asked), name, 'debounce', 'two', {});
  assert.deepEqual([r.moved, asked], [[], []]);
  assert.deepEqual(JSON.parse(await P.readFile(name, 'bench.circ.json')).parts.find(p => p.label === 'two').modules, ['debounce']);
});

test('#11619 the MCP\'s make_local_copy, move_module, copy_module, implement_in, convert_module, and remove_from_project and delete_file with local copies: noted, one a stop left settled before the next', async () => {
  const { handle } = await import('../server/mcp.js'), { ok } = mcpTools(handle);
  for (const [title, tool, args] of [
    ['Make Local Copy', 'make_local_copy', { module: 'debounce', node: 'basys2' }],
    ['a copy left', 'move_module', { module: 'traffic', to: 'two', keep: 'copy' }],
    ['a row dragged, duplicated on the bench', 'copy_module', { module: 'traffic', to: 'bench', as: 'duplicate' }],
    ['Implement in, the bench\'s module', 'implement_in', { chip: 'CHIP1', device: 'basys2' }],   // (#11672)
    ['Convert to Schematic, a module of a file of two', 'convert_module', { module: 'g1', to: 'schematic' }],   // (#11711)
    ['Rename of a device alone', 'edit_circuit', { path: 'bench.circ.json', operations: [{ op: 'set', id: 'basys2', label: 'main' }] }],   // (#11712)
    ['Rename of a device beside others', 'edit_circuit', { path: 'bench.circ.json', operations: [{ op: 'set', id: 'basys2', label: 'main' }] }],
    ['Rename of a device alone', 'rename_file', { from: 'basys2', to: 'main' }],
    ['Remove with local copies, the files deleted', 'remove_from_project', { path: 'lib/debounce.v', in_use: 'copy', files: 'delete' }],
    ['Remove with local copies, the files deleted', 'delete_file', { path: 'lib/debounce.v', in_use: 'copy' }],
  ]) {
    const c = CASES[title], [a, b] = [await project(c.make), await project(c.make)];
    await c.run(P, a);
    // (the note of another change, its writes not made: settled first, the tool's own then made)
    await leaveNote(b, { op: 'module', from: 'x', to: 'y', moves: [], writes: [{ path: 'src/noted.v', was: null, text: 'module noted; endmodule\n' }], removes: [], left: [], settings: {} });
    if (args.operations) args.operations[0].id = JSON.parse(await P.readFile(b, 'bench.circ.json')).parts.find(p => p.label === 'basys2').id;
    const r = await ok(tool, { project: b, ...args });
    // (edit_circuit's Check Circuit: the devices with no wire, those alone)
    assert.doesNotMatch(r.text.replace(/^WARNING: \w+ \([^)]+\) joins nothing$/gm, '').replace(/with \d warning\(s\)/, ''), /WARNING|ERROR/i);
    const got = await all(P, b), want = await all(P, a);
    assert.equal(got.files['src/noted.v'], 'module noted; endmodule\n', tool);
    delete got.files['src/noted.v'];
    // (the bench as edit_circuit writes it: its text laid out otherwise)
    if (title.startsWith('Rename')) for (const x of [got, want]) x.files['bench.circ.json'] = JSON.parse(x.files['bench.circ.json']).parts.map(({ id, type, label, constraints, module }) => ({ id, type, label, constraints, module }));
    // (a schematic's places the MCP's own layout's)
    for (const x of [got, want]) for (const f of Object.keys(x.files).filter(f => tool === 'convert_module' && f.endsWith('.sch.json'))) x.files[f] = JSON.parse(x.files[f]).symbols.map(y => y.type).sort();
    assert.deepEqual([got.files, fs.existsSync(noteAt(b))], [want.files, false], tool);
  }
});

test('#11619 plannedChange: a source out of the list, its file moved too, said at its new path', async () => {
  const name = await project(CASES['a drawing to the bench'].make);
  const { change } = await plannedChange(P, name, {}, async S => {
    await S.renameFile(name, 'basys2/sim/tb_gates.vhd', 'sim/tb_gates.vhd');
    await S.updateProject(name, pj => ({ ...pj, files: pj.files.filter(f => f.path !== 'sim/tb_gates.vhd') }));
  });
  assert.deepEqual([change.left, change.settings], [[{ path: 'sim/tb_gates.vhd', lang: 'vhdl', role: 'sim' }], {}]);
});

test('#11619 its lines in Portuguese', async () => {
  // (the module takes the language from localStorage when it loads)
  Object.defineProperty(globalThis, 'localStorage', { value: { getItem: k => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
  const { t } = await import('../web/js/i18n.js');
  const M = { op: 'move', from: 'inv', to: 'bench', moves: [['a/src/inv.v', 'src/inv.v']] }, C = { op: 'move', from: 'inv', to: 'two', moves: [] }, why = 'a.v changed since by another program';
  assert.equal(t(changeFinished('p', M)), 'Projeto "p": a passagem do módulo inv para a bancada, parada a meio, foi terminada.');
  assert.equal(t(changeFinished('p', C)), 'Projeto "p": a cópia do módulo inv para two, parada a meio, foi terminada.');
  assert.equal(t(changeTakenBack('p', C, why)), 'WARNING: Projeto "p": a cópia do módulo inv para two, parada a meio, não pôde ser terminada (alterado entretanto por outro programa: a.v): foi desfeita.');
  assert.equal(t(changeUnsettled('p', M, why)), 'WARNING: Projeto "p": a passagem do módulo inv para a bancada, parada a meio, não pôde ser terminada nem desfeita (alterado entretanto por outro programa: a.v): procure os seus ficheiros nos dois sítios.');
  assert.equal(t(changeUnsettled('p', C, why)), 'WARNING: Projeto "p": a cópia do módulo inv para two, parada a meio, não pôde ser terminada nem desfeita (alterado entretanto por outro programa: a.v): procure os dois nomes nos seus ficheiros.');
  const R = { op: 'remove', from: 'inv, sum', to: 'lib', moves: [] };
  assert.equal(t(changeFinished('p', R)), 'Projeto "p": a remoção de inv, sum, com cópias locais, parada a meio, foi terminada.');
  assert.equal(t(changeTakenBack('p', R, why)), 'WARNING: Projeto "p": a remoção de inv, sum, com cópias locais, parada a meio, não pôde ser terminada (alterado entretanto por outro programa: a.v): foi desfeita.');
  assert.equal(t(changeUnsettled('p', R, why)), 'WARNING: Projeto "p": a remoção de inv, sum, com cópias locais, parada a meio, não pôde ser terminada nem desfeita (alterado entretanto por outro programa: a.v): procure as suas cópias locais e os seus ficheiros em lib/.');
  assert.equal(t("'a.v' was changed meanwhile (by another window, tab or tool): nothing was removed; try again"), "'a.v' foi alterado entretanto (por outra janela, separador ou ferramenta): nada foi removido; tente de novo");
  const S = { op: 'convert', from: 'inv', to: 'a/src/inv.sch.json', moves: [] };
  assert.equal(t(changeFinished('p', S)), 'Projeto "p": a conversão do módulo inv num esquemático, parada a meio, foi terminada.');
  assert.equal(t(changeTakenBack('p', S, why)), 'WARNING: Projeto "p": a conversão do módulo inv num esquemático, parada a meio, não pôde ser terminada (alterado entretanto por outro programa: a.v): foi desfeita.');
  assert.equal(t(changeUnsettled('p', S, why)), 'WARNING: Projeto "p": a conversão do módulo inv num esquemático, parada a meio, não pôde ser terminada nem desfeita (alterado entretanto por outro programa: a.v): procure o seu ficheiro HDL e o seu esquemático.');
  assert.equal(t("'a.v' was changed meanwhile (by another window, tab or tool): nothing was converted; try again"), "'a.v' foi alterado entretanto (por outra janela, separador ou ferramenta): nada foi convertido; tente de novo");
  const D = { op: 'device', from: 'basys2', to: 'main', moves: [] };
  assert.equal(t(changeFinished('p', D)), 'Projeto "p": a mudança de nome do dispositivo basys2 para main, parada a meio, foi terminada.');
  assert.equal(t(changeFinished('p', { ...D, from: 'basys2, two', to: 'main, other' })), 'Projeto "p": a mudança de nome dos dispositivos basys2, two para main, other, parada a meio, foi terminada.');
  assert.equal(t(changeTakenBack('p', D, why)), 'WARNING: Projeto "p": a mudança de nome do dispositivo basys2 para main, parada a meio, não pôde ser terminada (alterado entretanto por outro programa: a.v): foi desfeita.');
  assert.equal(t(changeUnsettled('p', D, why)), 'WARNING: Projeto "p": a mudança de nome do dispositivo basys2 para main, parada a meio, não pôde ser terminada nem desfeita (alterado entretanto por outro programa: a.v): procure os dois nomes nos seus ficheiros.');
  const G = { op: 'change', from: 'basys2', to: 'nexys2', moves: [] };
  assert.equal(t(changeFinished('p', G)), 'Projeto "p": a troca do dispositivo basys2, parada a meio, foi terminada.');
  assert.equal(t(changeTakenBack('p', G, why)), 'WARNING: Projeto "p": a troca do dispositivo basys2, parada a meio, não pôde ser terminada (alterado entretanto por outro programa: a.v): foi desfeita.');
  assert.equal(t(changeUnsettled('p', G, why)), 'WARNING: Projeto "p": a troca do dispositivo basys2, parada a meio, não pôde ser terminada nem desfeita (alterado entretanto por outro programa: a.v): procure a sua placa na bancada, a sua pasta e o seu ficheiro de restrições.');
  assert.equal(t("'a.v' was changed meanwhile (by another window, tab or tool): nothing was changed; try again"), "'a.v' foi alterado entretanto (por outra janela, separador ou ferramenta): nada foi alterado; tente de novo");
  const I = { op: 'implement', from: 'inv', to: 'two', moves: [] };
  assert.equal(t(changeFinished('p', I)), 'Projeto "p": a implementação do módulo inv em two, parada a meio, foi terminada.');
  assert.equal(t(changeTakenBack('p', I, why)), 'WARNING: Projeto "p": a implementação do módulo inv em two, parada a meio, não pôde ser terminada (alterado entretanto por outro programa: a.v): foi desfeita.');
  assert.equal(t(changeUnsettled('p', I, why)), 'WARNING: Projeto "p": a implementação do módulo inv em two, parada a meio, não pôde ser terminada nem desfeita (alterado entretanto por outro programa: a.v): procure os seus ficheiros nos dois sítios, e o seu chip na bancada.');
  assert.equal(t("'a.v' was changed meanwhile (by another window, tab or tool): nothing was implemented; try again"), "'a.v' foi alterado entretanto (por outra janela, separador ou ferramenta): nada foi implementado; tente de novo");
  assert.equal(t("'a.v' was changed meanwhile (by another window, tab or tool): nothing was copied; try again"), "'a.v' foi alterado entretanto (por outra janela, separador ou ferramenta): nada foi copiado; tente de novo");
});

test('#11717 a device alone deleted, one step of Undo and Redo: its constraints file, the top and the test bench none, then the three as they were', async () => {
  const c = CASES['Deletion of a device alone'], m = await inBrowser('browser', await project(c.make)), X = pageOf(m.ops), was = await all(X, 'p');
  let files = (await m.ops.project('p')).fileTree;
  const h = createHistory(m.ops, { project: () => 'p', files: () => files, flush: async () => {}, restored: async () => { files = (await m.ops.project('p')).fileTree; } });
  const three = (s) => [s.pj.constraints || null, s.pj.top || '', s.pj.simTop || ''];
  assert.deepEqual(three(was), ['basys2/constraints/top.ucf', 'top', 'tb_traffic']);
  await h.run('Delete basys2', () => c.run(pageOf(m.ops), 'p'));
  const now = await all(X, 'p');
  assert.deepEqual([three(now), now.pj.files], [[null, '', ''], []]);
  await h.undo();
  assert.deepEqual(await all(X, 'p'), was);
  await h.redo();
  assert.deepEqual(await all(X, 'p'), now);
});

test('#11715 a folder\'s rename refused on the page, before anything is written: the store\'s own words, nothing changed, no note', async () => {
  const c = CASES['Rename of a folder with a drawing'], m = await inBrowser('browser', await project(c.make)), X = pageOf(m.ops), was = await all(X, 'p');
  const { renamePath } = await import('../core/file-rename.js');
  for (const [from, to, message] of [['basys2/src', 'basys2/src/in', "cannot move 'basys2/src' into itself"], ['basys2/src', 'basys2/.src', "'basys2/.src': not renamed: hidden file or folder ('.src')"],
    ['basys2/src/lamps.vhd', 'basys2/src/timer.vhd', "'basys2/src/timer.vhd' already exists"]]) {
    await assert.rejects(renamePath(pageOf(m.ops), 'p', from, to), { message }, `${from} -> ${to}`);
    assert.deepEqual(await all(X, 'p'), was);
  }
});
