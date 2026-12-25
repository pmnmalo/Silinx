// An editor of a shared project changes a file of the owner's disk only when the owner shares it (core/collab-shared.js,
// one rule for a text and a drawing): a file of the folder that is not shared (too large, say) stays as it is, whatever the
// kind of change; after a file stops being shared too; and what is shared is changed as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as Y from 'yjs';
import { projectDoc, publishProject, putFile, dropFile, docFile, isShared, watchDoc, FILE_MAX } from '../core/collab-doc.js';
import { applyEdits, deleteFile, renameFile, setDescription } from '../core/collab-files.js';
import { whyNotWritten } from '../core/collab-shared.js';
import { lateEdits } from '../core/collab-late.js';
import { DRAWING_KINDS } from '../core/drawing-kinds.js';

const BIG = '-- a line\n'.repeat(FILE_MAX / 10 + 1);
const FSM = JSON.stringify({ states: [], generatedFile: 'src/m.vhd' });
const PROJECT = { name: 'p', version: 1, id: 'p-1', top: 'top', files: [{ path: 'src/top.vhd', lang: 'vhdl', role: 'design' }, { path: 'src/big.vhd', lang: 'vhdl', role: 'design' }] };
const FILES = { 'src/top.vhd': 'entity top is end;\n', 'src/m.fsm.json': FSM, 'src/m.vhd': '-- m\n', 'src/big.vhd': BIG };

// an owner's document and disk, and an editor's document joined to it; edit(fn): what the editor does in one change,
// applied on the disk when `flush` is called, every change received by then waiting (as while the owner's queue is busy)
function room(files = FILES) {
  const owner = projectDoc(), editor = new Y.Doc(), disk = { ...files }, warned = [], waiting = [];
  let json = structuredClone(PROJECT);
  const publish = () => publishProject(owner, { project: { ...json, fileTree: Object.keys(disk) }, files: disk, owner: 'Ana' });
  publish();
  Y.applyUpdate(editor, Y.encodeStateAsUpdate(owner), 'remote');
  owner.on('update', (u, o) => { if (o !== 'editor') Y.applyUpdate(editor, u, 'remote'); });
  editor.on('update', (u, o) => { if (o !== 'remote') Y.applyUpdate(owner, u, 'editor'); });
  watchDoc(owner, ev => waiting.push(ev));
  const store = {
    read: async () => ({ json: structuredClone(json), fileTree: Object.keys(disk).sort() }),
    text: async p => { if (!(p in disk)) throw Object.assign(new Error('not found'), { status: 404 }); return disk[p]; },
    write: async (p, t) => { disk[p] = t; }, remove: async p => { delete disk[p]; },
    rename: async (a, b) => { disk[b] = disk[a]; delete disk[a]; }, alone: fn => fn(), drawing: async () => {},
    saveJson: async j => { json = structuredClone(j); }, untrust: async () => {},
  };
  const flush = async () => { const out = []; while (waiting.length) out.push(await applyEdits(owner, waiting.shift(), store, { warn: t => warned.push(t) })); return out; };
  return { owner, editor, disk, warned, flush, publish, waiting, json: () => json };
}

test('whyNotWritten: a file not shared; a drawing whose HDL would be made over one, in any language; the owner\'s own link kept', () => {
  const { owner } = room();
  const files = Object.keys(FILES), at = (path, text, was) => whyNotWritten(owner, path, text, { files, was });
  assert.equal(at('src/top.vhd', 'x'), null);
  assert.equal(at('src/new.vhd', 'x'), null);
  assert.equal(at('src/big.vhd', 'x'), 'the file is not shared');
  const link = to => JSON.stringify({ states: [], generatedFile: to });
  const over = 'its HDL would be made in src/big.vhd, which is not shared';
  for (const to of ['src/big.vhd', 'src/big.v', 'src/BIG.sv', 'src/big.c', 'src/big.cpp', 'src/big.ino', 'src/big.py']) assert.equal(at('src/m.fsm.json', link(to), FSM), over, to);
  for (const to of ['src/m.vhd', 'src/top.vhd', 'src/other.vhd']) assert.equal(at('src/m.fsm.json', link(to), FSM), null, to);
  assert.equal(at('src/m.fsm.json', link('src/big.vhd'), link('src/big.vhd')), null, 'the link the owner\'s disk has');
  // (every kind of the table of the drawings' kinds, edited live or not, its name in any case)
  assert.ok(Object.keys(DRAWING_KINDS).length >= 8);
  for (const k of Object.keys(DRAWING_KINDS)) for (const p of [`src/r.${k}.json`, `src/R.${k.toUpperCase()}.JSON`]) assert.equal(at(p, link('src/big.vhd')), over, p);
  assert.equal(at('src/a.json', link('src/big.vhd')), null, 'no drawing');
  for (const bad of ['{', 'null', '[]', '{"generatedFile":7}']) assert.equal(at('src/m.fsm.json', bad, FSM), null, bad);
});

// what an editor does to src/big.vhd, not shared: [what, fn(editor)], each `;` step its own change
const TRIES = [
  ['its text put', [d => putFile(d, 'src/big.vhd', 'mine')]],
  ['its text put and changed', [d => putFile(d, 'src/big.vhd', 'a'), d => putFile(d, 'src/big.vhd', 'mine')]],
  ['put, deleted, put, changed', [d => putFile(d, 'src/big.vhd', 'a'), d => dropFile(d, 'src/big.vhd'), d => putFile(d, 'src/big.vhd', 'b'), d => putFile(d, 'src/big.vhd', 'mine')]],
  ['put, then another spelling', [d => putFile(d, 'src/big.vhd', 'a'), d => putFile(d, 'src/BIG.vhd', 'mine')]],
  ['put, then deleted', [d => putFile(d, 'src/big.vhd', 'a'), d => deleteFile(d, 'src/big.vhd')]],
  ['put, then renamed', [d => putFile(d, 'src/big.vhd', 'a'), d => renameFile(d, 'src/big.vhd', 'src/x.vhd')]],
  ['a shared file renamed over it', [d => { const t = docFile(d, 'src/top.vhd'); dropFile(d, 'src/top.vhd'); putFile(d, 'src/big.vhd', t); }]],
  ['listed again, then changed', [d => setDescription(d, { ...PROJECT, top: 'big' }), d => putFile(d, 'src/big.vhd', 'a'), d => putFile(d, 'src/big.vhd', 'mine')]],
];
for (const [what, steps] of TRIES) for (const together of [true, false]) {
  test(`a file not shared stays: ${what}${together ? ', all at once' : ''}`, async () => {
    const r = room(), done = [];
    for (const step of steps) { step(r.editor); if (!together) done.push(...await r.flush()); }
    done.push(...await r.flush());
    assert.equal(r.disk['src/big.vhd'], BIG);
    assert.equal(r.disk['src/BIG.vhd'], undefined);
    assert.equal(isShared(r.owner, 'src/big.vhd'), false);
    assert.ok(r.warned.length || done.some(x => x.undone.length), 'said, or undone');
    sameAsDisk(r);
  });
}

test('a drawing, new or changed, whose HDL would be made over a file not shared: not written, said', async () => {
  const link = JSON.stringify({ states: [], generatedFile: 'src/big.v' }), r = room();
  putFile(r.editor, 'src/n.regs.json', link);
  const [made] = await r.flush();
  assert.deepEqual([made.written, made.refused, r.disk['src/n.regs.json']], [[], true, undefined]);
  assert.deepEqual(r.warned, ['src/n.regs.json: an editor\'s change not written: its HDL would be made in src/big.vhd, which is not shared']);
});

// (what the editor has once the owner's side published again: every file as the owner's disk has it, the shared ones alone)
function sameAsDisk(r) {
  r.publish();
  for (const [p, t] of Object.entries(r.disk)) assert.equal(docFile(r.editor, p), t.length > FILE_MAX ? null : t, p);
  for (const p of r.editor.getMap('files').keys()) assert.ok(p in r.disk, `${p}: at the editor's alone`);
}

test('a drawing renamed with a link to a file not shared, in any language: refused, both files as they were, the editor\'s copy the disk\'s', async () => {
  for (const ext of ['vhd', 'v', 'sv', 'c', 'cpp', 'py']) {
    const r = room();
    r.editor.transact(() => { dropFile(r.editor, 'src/m.fsm.json'); putFile(r.editor, 'src/n.fsm.json', JSON.stringify({ states: [], generatedFile: `src/big.${ext}` })); });
    await r.flush();
    assert.deepEqual(r.disk, FILES, ext);
    assert.match(r.warned.join('\n'), /^src\/n\.fsm\.json: an editor's change not written: its HDL would be made in src\/big\.vhd, which is not shared$/m);
    sameAsDisk(r);
  }
});

test('a drawing renamed as it is: renamed, its link kept', async () => {
  const r = room();
  renameFile(r.editor, 'src/m.fsm.json', 'src/n.fsm.json');
  await r.flush();
  assert.deepEqual([r.disk['src/m.fsm.json'], r.disk['src/n.fsm.json'], r.warned], [undefined, FSM, []]);
  sameAsDisk(r);
});

test('a shared file renamed by its case alone, a deletion and a creation in one change: taken, with what was typed in it, as the file the disk has; one not shared, never', async () => {
  const text = 'entity top is end; -- mine\n';
  for (const typed of [FILES['src/top.vhd'], text]) for (const first of ['deleted', 'created']) {
    const r = room(), what = `${first} first`;
    const steps = [() => dropFile(r.editor, 'src/top.vhd'), () => putFile(r.editor, 'src/TOP.vhd', typed)];
    r.editor.transact(() => (first === 'deleted' ? steps : steps.reverse()).forEach(f => f()));
    const [done] = await r.flush();
    assert.deepEqual([done.written, done.removed, done.undone, done.refused, r.warned], [['src/top.vhd'], [], [], false, []], what);
    assert.deepEqual(r.disk, { ...FILES, 'src/top.vhd': typed }, what);
    assert.equal(isShared(r.owner, 'src/top.vhd'), true);
    sameAsDisk(r);
  }
  const r = room();
  r.editor.transact(() => { putFile(r.editor, 'src/big.vhd', 'a'); dropFile(r.editor, 'src/big.vhd'); putFile(r.editor, 'src/BIG.vhd', 'mine'); });
  await r.flush();
  assert.deepEqual(r.disk, FILES);
  sameAsDisk(r);
});

test('a file that stops being shared: an editor\'s change on its way is not written', async () => {
  const r = room();
  putFile(r.editor, 'src/top.vhd', 'entity top is end; -- mine\n');
  r.disk['src/top.vhd'] = BIG;   // (the owner's file is too large now, published before the change is applied)
  r.publish();
  putFile(r.editor, 'src/top.vhd', 'a');
  putFile(r.editor, 'src/top.vhd', 'mine');
  await r.flush();
  assert.equal(r.disk['src/top.vhd'], BIG);
});

test('a late change put into a file does not make it shared', () => {
  const owner = projectDoc(), disk = { 'a.txt': 'one\n' }, wrote = [];
  const publish = () => publishProject(owner, { project: { ...PROJECT, files: [] }, files: disk, owner: 'Ana' });
  publish();
  const far = new Y.Doc();
  Y.applyUpdate(far, Y.encodeStateAsUpdate(owner), 'remote');
  const late = lateEdits(owner, { write: (p, k) => wrote.push([p, k]) });
  disk['a.txt'] = BIG;
  publish();   // (too large: no longer shared)
  const other = new Y.Doc();
  Y.applyUpdate(other, Y.encodeStateAsUpdate(owner), 'remote');
  putFile(other, 'a.txt', 'one\n');
  Y.applyUpdate(owner, Y.encodeStateAsUpdate(other), 'remote');   // (another editor's text there, not taken yet)
  let update = null;
  far.on('update', u => { update = u; });
  putFile(far, 'a.txt', 'one\ntwo\n');
  late.take(update, () => Y.applyUpdate(owner, update, 'remote'));
  assert.deepEqual(wrote, [['a.txt', 'changed']]);
  assert.equal(isShared(owner, 'a.txt'), false);
  late.off();
});

test('what is shared is changed as before: a text, one an editor has just made, another spelling, a rename, a deletion', async () => {
  const r = room();
  putFile(r.editor, 'src/top.vhd', 'entity top is end; -- 2\n');
  putFile(r.editor, 'src/new.vhd', 'a');
  putFile(r.editor, 'src/new.vhd', 'b');
  await r.flush();
  assert.deepEqual([r.disk['src/top.vhd'], r.disk['src/new.vhd']], ['entity top is end; -- 2\n', 'b']);
  putFile(r.editor, 'src/TOP.vhd', 'entity top is end; -- 3\n');
  await r.flush();
  assert.equal(r.disk['src/top.vhd'], 'entity top is end; -- 3\n');
  renameFile(r.editor, 'src/new.vhd', 'src/last.vhd');
  await r.flush();
  assert.deepEqual([r.disk['src/new.vhd'], r.disk['src/last.vhd']], [undefined, 'b']);
  deleteFile(r.editor, 'src/last.vhd');
  await r.flush();
  assert.deepEqual([r.disk['src/last.vhd'], r.disk['src/big.vhd'] === BIG, r.warned], [undefined, true, []]);
});
