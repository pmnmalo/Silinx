// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Rename Module as one change (#11544, core/whole-change.js), noted while it is made: the browser edition stopped at each write of
// its storage, or of a workspace folder's, then opened again (the local server's stops: change-note.test.js); a file that
// another program changed in between never written over, the change finished or taken back on the side that file is on; what
// a note cannot do; the same result as step by step; the server's request, and Undo.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, startApp } from './server-helpers.js';
import { fakeDirectory } from './fixtures/fs-access-fake.js';
import { memStorage } from './fixtures/mem-storage.js';
import { browserStore, folderStore, projectOps } from '../web/js/project-store.js';
import { localNotes } from '../web/js/notes-local.js';
import { createHistory } from '../web/js/history.js';
import { renameModule } from '../core/rename-module.js';
import { moveToLibrary } from '../core/library-moves.js';
import { applyChange, plannedChange, readChange, settleWhole } from '../core/whole-change.js';

let tmp, P, N, open;
before(async () => {
  tmp = await scratchEnv('silinx-whole-change-');
  P = await import('../server/projects.js');
  N = await import('../server/change-note.js');
  const { migrateOnOpen } = await import('../server/bench-migrate.js');
  open = async name => (await migrateOnOpen(P, name))?.moved ?? null;
});
after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));

const INV = 'module inv(input a, output y);\n  assign y = ~a;\nendmodule\n';
const USER = n => `module ${n}(input a, output y);\n  wire t;\n  inv u0(.a(a), .y(t));\n  inv u1(.a(t), .y(y));\nendmodule\n`;
const FILES = { 'src/inv.v': INV, 'src/one.v': USER('one'), 'src/two.v': USER('two') };
const now = t => t.replace(/\binv\b/g, 'neg');
const RENAMED = { 'src/neg.v': now(INV), 'src/one.v': now(USER('one')), 'src/two.v': now(USER('two')) };
// the stimuli drawn on the module, which follow it (moved once, whether its rename is finished once or again)
const STIMULI = { inv: { signals: { a: [[0, '0'], [10, '1']] } } };
const FINISHED = 'Project "p": the rename of the module inv to neg, stopped halfway, was finished.';
const run = P_ => renameModule(P_, 'p', 'inv', 'neg', { to: 'src/neg.v' });

// ---- the browser edition
// a store of the operations' calls, as the page's (web/js/page-store.js)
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
// (each a storage of its own: one's lock, held by a browser that ended, holds no other's)
let stores = 0;
const own = store => ({ ...store, label: `s${++stores}` });
async function made(kind) {
  const store = own(KINDS[kind]()), kept = memStorage(), notes = localNotes(() => kept, () => kind);
  const ops = projectOps(() => store, {}, { notes });
  await ops.create({ name: 'p' });
  for (const [f, t] of Object.entries(FILES)) await ops.writeFile('p', f, t);
  await ops.saveProject('p', { ...await ops.project('p', { asIs: true }), top: 'inv', simTop: 'one', stimuli: STIMULI });
  return { store, kept, notes, ops };
}
const textsOf = async ops => { const { fileTree } = await ops.project('p', { asIs: true }); return Object.fromEntries(await Promise.all(fileTree.filter(f => /\.v$/.test(f)).map(async f => [f, await ops.readFile('p', f)]))); };
const stimuliAt = async ops => (await ops.project('p', { asIs: true })).stimuli;
const listOf = async ops => (await ops.project('p', { asIs: true })).files.map(f => f.path).filter(f => /\.v$/.test(f)).sort();

for (const kind of ['browser', 'folder']) {
  test(`#11544 the browser edition (${kind}) stopped before each write of a rename: finished at the next opening, said once`, async () => {
    const whole = await made(kind), counted = stopping(whole.store, 0);
    await run(pageOf(projectOps(() => counted.store, {}, { notes: whole.notes })));
    const n = counted.count(), pj = await whole.ops.project('p');
    assert.ok(n >= 5, `${n} writes`);
    assert.deepEqual([await textsOf(whole.ops), pj.top, pj.moved, whole.kept.m.size], [RENAMED, 'neg', undefined, 0]);
    for (let k = 1; k <= n; k++) {
      const m = await made(kind), s = stopping(m.store, k), what = `stopped before write ${k} of ${n}`;
      const r = run(pageOf(projectOps(() => s.store, {}, { notes: m.notes })));
      assert.equal(await Promise.race([r, s.ended]), 'stopped', what);
      assert.equal(m.kept.m.size, 1, what);
      // (another page, its own operations: the one that ended holds this one's lock for ever)
      const again = projectOps((s => () => s)(own(m.store)), {}, { notes: m.notes }), opened = await again.project('p');
      assert.deepEqual([await textsOf(again), await listOf(again), opened.top, opened.moved], [RENAMED, Object.keys(RENAMED), 'neg', FINISHED], what);
      assert.deepEqual(await stimuliAt(again), { neg: STIMULI.inv }, what);
      assert.deepEqual([(await again.project('p')).moved, m.kept.m.size], [undefined, 0], what);
    }
  });
}

for (const kind of ['browser', 'folder']) {
  test(`#11608 the browser edition (${kind}) stopped before each write of a Move to Library: finished at the next opening, said once`, async () => {
    // (a device's module, its bench listing it once it is the Library's)
    const device = async () => {
      const m = await made(kind);
      const bench = JSON.parse(await m.ops.readFile('p', 'bench.circ.json')), at = bench.parts.find(p => /^device:/.test(p.type) || p.module)?.label;
      assert.ok(at, 'its device');
      await m.ops.renameFile('p', 'src/inv.v', `${at}/src/inv.v`);
      return { ...m, at };
    };
    const move = P_ => moveToLibrary(P_, 'p', 'inv', { submodules: null });
    const stateOf = async ops => ({ texts: await textsOf(ops), list: await listOf(ops), bench: JSON.parse(await ops.readFile('p', 'bench.circ.json')).parts.map(p => p.modules ?? null) });
    const whole = await device(), counted = stopping(whole.store, 0);
    await move(pageOf(projectOps(() => counted.store, {}, { notes: whole.notes })));
    const n = counted.count(), after = await stateOf(whole.ops), said = 'Project "p": the move of the module inv to the Library, stopped halfway, was finished.';
    assert.ok(n >= 2, `${n} writes`);
    assert.deepEqual([after.texts['lib/inv.v'], after.bench.some(l => l?.includes('inv')), whole.kept.m.size], [INV, true, 0]);
    for (let k = 1; k <= n; k++) {
      const m = await device(), s = stopping(m.store, k), what = `stopped before write ${k} of ${n}`;
      assert.equal(await Promise.race([move(pageOf(projectOps(() => s.store, {}, { notes: m.notes }))), s.ended]), 'stopped', what);
      assert.equal(m.kept.m.size, 1, what);
      const again = projectOps((x => () => x)(own(m.store)), {}, { notes: m.notes });
      assert.equal((await again.project('p')).moved, said, what);
      assert.deepEqual([await stateOf(again), (await again.project('p')).moved, m.kept.m.size], [after, undefined, 0], what);
    }
  });
}

test('#11544 a note not written (the storage full): the rename made all the same', async () => {
  const m = await made('browser'), ops = projectOps(() => m.store, {}, { notes: localNotes(() => memStorage(() => true), () => 'x') });
  await run(pageOf(ops));
  assert.deepEqual(await textsOf(ops), RENAMED);
});

test('#11544 a rename that fails (the storage full): taken back, its note gone', async () => {
  const m = await made('browser');
  let n = 0;
  const store = { ...m.store, writeFile: async (...a) => { if (++n === 2) throw new Error('the disk is full'); return m.store.writeFile(...a); } };
  await assert.rejects(run(pageOf(projectOps(() => store, {}, { notes: m.notes }))), /^Error: the disk is full\nNothing was changed/);
  assert.deepEqual([await textsOf(m.ops), (await m.ops.project('p')).top, m.kept.m.size], [FILES, 'inv', 0]);
});

// ---- another program between the stop and the opening
// the project as a stop leaves it: `done` of its steps (0 none, 1 the file moved, 2 and one source written, 3 all but the description)
async function halfway(done) {
  const m = await made('browser');
  const { change } = await plannedChange(pageOf(m.ops), 'p', { op: 'module', from: 'inv', to: 'neg' }, P_ => renameModule({ ...P_, commitChange: undefined }, 'p', 'inv', 'neg', { to: 'src/neg.v' }));
  if (done > 0) await m.ops.renameFile('p', 'src/inv.v', 'src/neg.v');
  const writes = [...change.writes].sort((a, b) => a.path.localeCompare(b.path));
  assert.deepEqual(writes.map(w => w.path), ['bench.circ.json', ...Object.keys(RENAMED)]);   // (its device's top, on its part)
  for (const w of done === 3 ? writes : done === 2 ? writes.slice(1, 3) : []) await m.ops.writeFile('p', w.path, w.text);
  m.notes.write('p', change);
  return { ...m, change };
}
const MORE = '\n// theirs\n';

test('#11544 a file changed since that has the old name: not written over, the rest taken back, with a warning', async () => {
  for (const done of [1, 2]) {
    const m = await halfway(done), theirs = USER('two') + MORE;
    await m.ops.writeFile('p', 'src/two.v', theirs);
    const pj = await m.ops.project('p');
    assert.equal(pj.moved, 'WARNING: Project "p": the rename of the module inv to neg, stopped halfway, could not be finished (src/two.v changed since by another program): taken back.');
    assert.deepEqual([await textsOf(m.ops), await listOf(m.ops), pj.top, m.kept.m.size], [{ ...FILES, 'src/two.v': theirs }, Object.keys(FILES), 'inv', 0]);
    assert.deepEqual(await stimuliAt(m.ops), STIMULI);
  }
});

test('#11544 a file changed since that has the new name, or no longer the module: not written over, the rest finished', async () => {
  for (const [file, theirs] of [['src/one.v', now(USER('one')) + MORE], ['src/one.v', 'module one(input a, output y);\n  assign y = a;\nendmodule\n']]) {
    const m = await halfway(2);
    await m.ops.writeFile('p', file, theirs);
    const pj = await m.ops.project('p');
    assert.deepEqual([pj.moved, await textsOf(m.ops), pj.top], [FINISHED, { ...RENAMED, [file]: theirs }, 'neg']);
  }
});

test('#11544 files changed since on both sides: nothing written, both named in a warning', async () => {
  const m = await halfway(2), one = now(USER('one')) + MORE, two = USER('two') + MORE;
  await m.ops.writeFile('p', 'src/one.v', one);
  await m.ops.writeFile('p', 'src/two.v', two);
  const was = await textsOf(m.ops), pj = await m.ops.project('p');
  assert.equal(pj.moved, 'WARNING: Project "p": the rename of the module inv to neg, stopped halfway, could be neither finished nor taken back (src/two.v, src/one.v changed since by another program): look for both names in its files.');
  assert.deepEqual([await textsOf(m.ops), m.kept.m.size, (await m.ops.project('p')).moved], [was, 0, undefined]);
});

test('#11544 a file removed since stays so; another made at the old path: neither is written over', async () => {
  const gone = await halfway(1);
  await gone.ops.deleteFile('p', 'src/two.v');
  assert.equal((await gone.ops.project('p')).moved, FINISHED);
  assert.deepEqual(await textsOf(gone.ops), { 'src/neg.v': RENAMED['src/neg.v'], 'src/one.v': RENAMED['src/one.v'] });
  const back = await halfway(1), other = 'module other; endmodule\n';
  await back.ops.writeFile('p', 'src/inv.v', other);
  assert.match((await back.ops.project('p')).moved, /^WARNING: .*neither finished nor taken back \(src\/inv\.v, src\/neg\.v changed since by another program\)/);
  assert.deepEqual(await textsOf(back.ops), { ...FILES, 'src/inv.v': other, 'src/neg.v': INV });
});

test('#11544 a workspace folder\'s move stopped between its copy and its removal: finished, one file left', async () => {
  const m = await halfway(0);
  await m.store.writeFile('p', 'src/neg.v', INV);
  assert.equal((await m.ops.project('p')).moved, FINISHED);
  assert.deepEqual([await textsOf(m.ops), await listOf(m.ops)], [RENAMED, Object.keys(RENAMED)]);
});

test('#11544 a file renamed, its module\'s name kept: finished, said as a file\'s rename', async () => {
  const m = await made('browser'), s = stopping(m.store, 1);
  const r = renameModule(pageOf(projectOps(() => s.store, {}, { notes: m.notes })), 'p', 'inv', 'inv', { to: 'src/gate.v' });
  assert.equal(await Promise.race([r, s.ended]), 'stopped');
  const again = projectOps((x => () => x)(own(m.store)), {}, { notes: m.notes });
  assert.equal((await again.project('p')).moved, 'Project "p": the rename of src/inv.v to src/gate.v, stopped halfway, was finished.');
  assert.deepEqual(await textsOf(again), { 'src/gate.v': INV, 'src/one.v': FILES['src/one.v'], 'src/two.v': FILES['src/two.v'] });
});

test('#11544 all done but the note\'s removal: nothing said, nothing written', async () => {
  const m = await halfway(3);
  await m.ops.saveProject('p', { ...await m.ops.project('p', { asIs: true }), top: 'neg', stimuli: { neg: STIMULI.inv } });
  assert.deepEqual([(await m.ops.project('p')).moved, await textsOf(m.ops), m.kept.m.size], [undefined, RENAMED, 0]);
});

test('#11544 a finish that fails is taken back; a taking back that fails too keeps the note, for the next opening', async () => {
  const m = await halfway(1), P_ = pageOf(m.ops);
  const r = await settleWhole({ ...P_, writeFile: async (n, f, t) => { if (t.includes('neg')) throw new Error('refused'); return P_.writeFile(n, f, t); } }, 'p', m.change);
  assert.deepEqual([r, await textsOf(m.ops)], [{ line: 'WARNING: Project "p": the rename of the module inv to neg, stopped halfway, could not be finished (refused): taken back.', keep: false }, FILES]);
  const b = await halfway(1), B = pageOf(b.ops), no = async () => { throw new Error('refused'); };
  const left = await settleWhole({ ...B, writeFile: no, renameFile: no }, 'p', b.change);
  assert.deepEqual([left.keep, /could be neither finished nor taken back \(refused/.test(left.line)], [true, true]);
  assert.equal((await b.ops.project('p')).moved, FINISHED);
});

// ---- the change itself
test('#11544 the same project as step by step: a drawing, its HDL, its symbol, its constraints, the bench', async () => {
  for (const [name, template, mod, to, file] of [['Drawn', 'blinky-fpga', 'speed_ctrl', 'pace', 'basys2/src/pace.vhd'], ['Top', 'pong-fpga', 'pong', 'tennis', 'basys2/src/tennis.v']]) {
    const texts = {}, out = {};
    for (const way of ['steps', 'change']) {
      const at = `${name}${way}`;
      await P.createProject({ name: at, template });
      out[way] = await renameModule(way === 'steps' ? P : { ...P, commitChange: N.commitChange }, at, mod, to, { to: file });
      const { id, name: _, ...pj } = JSON.parse(fs.readFileSync(path.join(P.projectDir(at), 'silinx.json'), 'utf8'));   // eslint-disable-line no-unused-vars
      texts[way] = [pj, Object.fromEntries(await Promise.all((await P.fileTree(at)).map(async f => [f, await P.readFile(at, f)])))];
      assert.equal(fs.existsSync(path.join(P.projectDir(at), '.silinx', 'command.json')), false);
    }
    assert.deepEqual(texts.change, texts.steps, name);
    assert.deepEqual(out.change, out.steps, name);
    assert.deepEqual(out.change.hdl.filter(l => /^(WARNING|ERROR)/.test(l)), [], 'no warnings');
  }
});

test('#11544 a file changed while the rename is worked out: refused, nothing written', async () => {
  const m = await made('browser'), P_ = pageOf(m.ops), theirs = USER('two') + MORE;
  await assert.rejects(renameModule(P_, 'p', 'inv', 'neg', { to: 'src/neg.v', before: () => m.ops.writeFile('p', 'src/two.v', theirs) }),
    { message: '\'src/two.v\' was changed meanwhile (by another window, tab or tool): nothing was renamed; try again' });
  assert.deepEqual([await textsOf(m.ops), m.kept.m.size], [{ ...FILES, 'src/two.v': theirs }, 0]);
});

const CHANGE = { op: 'module', from: 'a', to: 'b', moves: [], writes: [], removes: [], settings: {} };
test('#11544 a note reaches the project\'s own files alone; one that is none does nothing', async () => {
  assert.ok(readChange(CHANGE));
  const bad = ['../x.v', '/x.v', '.git/config', 'src/.x', 'silinx.json', 'SILINX.JSON', 'build/x', 'a\\b.v', '', 7, null, './a.v'];
  for (const p of bad) for (const c of [{ moves: [[p, 'x.v']] }, { moves: [['x.v', p]] }, { writes: [{ path: p, was: null, text: '' }] }, { removes: [{ path: p, was: '' }] }]) assert.equal(readChange({ ...CHANGE, ...c }), null, JSON.stringify(c));
  for (const c of [null, 7, [], {}, { ...CHANGE, op: 'x' }, { ...CHANGE, from: '' }, { ...CHANGE, moves: null }, { ...CHANGE, moves: [['a.v']] }, { ...CHANGE, writes: [{ path: 'a.v', was: 1, text: '' }] }, { ...CHANGE, settings: [] }, { ...CHANGE, settings: { top: 1 } },
    ...['trusted', 'madeBy', 'id', 'files', 'constructor', 'toString'].map(k => ({ ...CHANGE, settings: { [k]: { was: 'a', now: 'b' } } })), JSON.parse('{"op":"module","from":"a","to":"b","moves":[],"writes":[],"removes":[],"settings":{"__proto__":{"was":"a","now":"b"}}}'),
    { ...CHANGE, settings: { top: { was: 'a', now: 7 } } }, { ...CHANGE, settings: { stimuli: { was: {}, now: [] } } }]) assert.equal(readChange(c), null, JSON.stringify(c));
  await P.createProject({ name: 'Hand', template: 'gates-fpga' });
  fs.writeFileSync(path.join(process.env.SILINX_WORKSPACE, 'outside.v'), 'x');
  const at = path.join(P.projectDir('Hand'), '.silinx', 'command.json'), look = () => fs.readFileSync(path.join(P.projectDir('Hand'), 'silinx.json'), 'utf8');
  await open('Hand');
  const was = look();
  for (const note of ['{', 'null', { version: 2, change: CHANGE }, { version: 1 }, { version: 1, change: { ...CHANGE, writes: [{ path: '../outside.v', was: 'x', text: 'y' }] } }, { version: 1, change: CHANGE }]) {
    fs.mkdirSync(path.dirname(at), { recursive: true });
    const { version, ...n } = note;
    fs.writeFileSync(at, typeof note === 'string' ? note : await N.noteText('Hand', { ...n, ...(version === 1 ? {} : { version }) }, '.silinx/command.json'));
    assert.deepEqual([await open('Hand'), look(), fs.existsSync(at), fs.readFileSync(path.join(process.env.SILINX_WORKSPACE, 'outside.v'), 'utf8')], [null, was, false, 'x'], JSON.stringify(note));
  }
});

test('#11544 a note that came with the folder does nothing: a copy of a project stopped halfway, one written by hand, another computer\'s', async () => {
  const inv = 'module inv(input a, output y);\n  assign y = ~a;\nendmodule\n';
  await P.createProject({ name: 'From', template: 'empty', board: 'basys2' });
  await P.writeFile('From', 'src/inv.v', inv);
  const change = { ...CHANGE, from: 'inv', to: 'neg', writes: [{ path: 'src/inv.v', was: inv, text: now(inv) }] };
  const at = (name, file) => path.join(P.projectDir(name), '.silinx', file), del = { op: 'delete', path: 'src/inv.v' };
  const put = (name, file, text) => { fs.mkdirSync(path.dirname(at(name, file)), { recursive: true }); fs.writeFileSync(at(name, file), text); };
  const own = await N.noteText('From', { change }, '.silinx/command.json'), file = await N.noteText('From', del);
  // (the folder copied into the workspace, its notes with it)
  fs.cpSync(P.projectDir('From'), path.join(process.env.SILINX_WORKSPACE, 'Copy'), { recursive: true });
  const other = { ...JSON.parse(own), signed: '0'.repeat(64) }, { signed, ...bare } = JSON.parse(own);   // eslint-disable-line no-unused-vars
  for (const [what, text] of [['a copy', own], ['by hand', JSON.stringify(bare)], ['another computer\'s', JSON.stringify(other)], ['one note as the other', file]]) {
    put('Copy', 'command.json', text);
    assert.deepEqual([await open('Copy'), await P.readFile('Copy', 'src/inv.v'), fs.existsSync(at('Copy', 'command.json'))], [null, inv, false], what);
  }
  // (a file's note, of a source gone: a copy's description is left as it is)
  const gone = async name => { fs.rmSync(path.join(P.projectDir(name), 'src/inv.v')); put(name, 'change.json', file); const said = await open(name); return [said !== null, (await P.readProject(name)).files.some(f => f.path === 'src/inv.v')]; };
  assert.deepEqual(await gone('Copy'), [false, true]);
  // the folder it was written for: settled
  put('From', 'command.json', own);
  assert.match(await open('From'), /inv to neg, stopped halfway, was finished/);
  assert.equal(await P.readFile('From', 'src/inv.v'), now(inv));
  assert.deepEqual(await gone('From'), [true, false]);
});

test('#11544 a change\'s fields pass the checks of the project\'s own save: a top that is no name refused, all taken back', async () => {
  await P.createProject({ name: 'Fields', template: 'empty', board: 'basys2' });
  await P.writeFile('Fields', 'src/inv.v', 'module inv; endmodule\n');
  const pj = await P.readProject('Fields'), bad = 'x; rm', save = await P.writeProject('Fields', { ...pj, top: bad }).then(() => null, e => e);
  assert.equal(save?.status, 400);
  const change = { ...CHANGE, moves: [['src/inv.v', 'src/neg.v']], settings: { top: { was: pj.top, now: bad } } };
  await assert.rejects(N.commitChange('Fields', change), e => e.status === 400 && e.message.startsWith(save.message));
  assert.deepEqual([await P.readFile('Fields', 'src/inv.v'), (await P.readProject('Fields')).top, fs.existsSync(path.join(P.projectDir('Fields'), '.silinx', 'command.json'))], ['module inv; endmodule\n', pj.top, false]);
});

test('#11544 the server\'s request: the change made, its files\' tags; one that is none refused', async () => {
  const app = await startApp();
  try {
    await P.createProject({ name: 'Web', template: 'pong-fpga' });
    const post = body => app.call('POST', '/projects/Web/change', body);
    const { change } = await plannedChange(P, 'Web', { op: 'module', from: 'debounce', to: 'bounce' }, S => renameModule(S, 'Web', 'debounce', 'bounce', { to: 'basys2/src/bounce.v' }));
    const { textTag } = await import('../core/text-tag.js');
    const r = await post({ change });
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.tags, Object.fromEntries(change.writes.map(w => [w.path, textTag(w.text)])));
    assert.match(await P.readFile('Web', 'basys2/src/bounce.v'), /module bounce /);
    assert.equal((await post({ change })).status, 409);   // (asked again: its files are not as they were)
    assert.equal((await post({ change: { ...CHANGE, moves: [['../a', 'b']] } })).status, 400);
    assert.equal((await post({})).status, 400);
  } finally { await app.close(); }
});

test('#11544 the change is one step of Undo and Redo; a followed project has no such call', async () => {
  const m = await made('browser'), api = { ...m.ops, commitChange: m.ops.commitChange };
  let files = (await m.ops.project('p')).fileTree;
  const h = createHistory(api, { project: () => 'p', files: () => files, flush: async () => {}, restored: async () => { files = (await m.ops.project('p')).fileTree; } });
  await h.run('Rename…', () => run(pageOf(api)));
  assert.deepEqual([await textsOf(m.ops), h.undoLabel()], [RENAMED, 'Rename']);
  await h.undo();
  assert.deepEqual([await textsOf(m.ops), (await m.ops.project('p')).top], [FILES, 'inv']);
  await h.redo();
  assert.deepEqual([await textsOf(m.ops), (await m.ops.project('p')).top], [RENAMED, 'neg']);
  api.commitChange = undefined;
  h.attach();
  assert.equal(api.commitChange, undefined);
});

test('#11544 applyChange: a change larger than a request takes is made too, without its note', async () => {
  const m = await made('browser'), big = `${USER('one')}// ${'x'.repeat(4_100_000)}\n`;
  let noted = 0;
  await m.ops.writeFile('p', 'src/one.v', big);
  await renameModule({ ...pageOf(m.ops), commitChange: async () => { noted++; } }, 'p', 'inv', 'neg', { to: 'src/neg.v' });
  assert.deepEqual([noted, await textsOf(m.ops)], [0, { ...RENAMED, 'src/one.v': now(big) }]);
  assert.equal(typeof applyChange, 'function');
});
