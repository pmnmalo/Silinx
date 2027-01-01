// The editors' changes that reach the owner after their file is gone (#9376, core/collab-late.js): renamed or deleted
// while an editor is offline or its change on its way. An owner with a disk of its own (a Map, written through
// applyEdits' queue as the owners do), two and three participants, in both orders of arrival: every line there after.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as Y from 'yjs';
import { putFile, projectDoc, publishProject, docFile, editFile, watchDoc } from '../core/collab-doc.js';
import { applyEdits, editQueue, generatedFiles, renameFile, deleteFile, sourceChange } from '../core/collab-files.js';
import { drawingModel, drawingText, drawingPathsOf, putDrawing } from '../core/collab-model.js';
import { normalizeFsm } from '../core/fsm.js';
import { lateEdits, latePath, LATE_MS } from '../core/collab-late.js';
import { keepBoth } from '../core/collab-both.js';

const A = 'src/a.vhd', B = 'src/b.vhd', F = 'src/m.fsm.json', G = 'src/n.fsm.json';
const TEXT = Array.from({ length: 9 }, (_, i) => `line ${i + 1}\n`).join('');
const at = (text, n, to) => text.replace(`line ${n}\n`, to);
const FSM = normalizeFsm({ name: 'm', clock: 'clk', inputs: [{ name: 'a' }], outputs: [], initial: 's0', generatedFile: 'src/m.vhd',
  states: [{ id: 's0', name: 'A', x: 0, y: 0 }, { id: 's1', name: 'B', x: 90, y: 0 }], transitions: [] });

// an owner (its disk, its queue, its keeper) and `n` editors, whose edits wait in `sent` until arrive()
function room(files, n = 1, { now, kept, went } = {}) {
  const doc = projectDoc(), disk = new Map(Object.entries(files)), bases = new Map(), warnings = [], said = [];
  const all = () => ({ project: { name: 'p', files: [...disk.keys()].filter(p => /vhd$/.test(p)).map(path => ({ path, lang: 'vhdl' })) }, files: Object.fromEntries(disk), owner: 'Ana', bases });
  const warn = t => warnings.push(t);
  let write;
  const late = lateEdits(doc, { bases, write: (...a) => write(...a), warn, say: t => said.push(t), ...(now ? { now } : {}), ...(kept ? { kept } : {}), ...(went ? { went } : {}) });
  const publish = async fresh => { await null; if (fresh()) { publishProject(doc, all()); late.synced(); } };
  publishProject(doc, all());
  const drawing = async path => {
    const m = drawingModel(doc, path);
    if (!disk.has(path) || !m) return true;
    const text = drawingText(path, m.model);
    if (text !== bases.get(path)) { disk.set(path, text); bases.set(path, text); }
    late.written(path);
    return false;
  };
  const store = {
    read: async () => ({ json: { name: 'p' }, fileTree: [...disk.keys()] }), untrust: async () => {}, saveJson: async () => {},
    write: async (p, t) => { disk.set(p, t); }, remove: async p => { disk.delete(p); },
    rename: async (a, b) => { disk.set(b, disk.get(a)); disk.delete(a); }, text: async p => disk.get(p), drawing, alone: fn => fn(),
  };
  const queue = editQueue(async ev => { const r = await applyEdits(doc, ev, store, { generated: generatedFiles(doc), warn, wrote: late.written, over: late.typed }); return !!(r.undone.length || r.gone || r.refused || r.removed.length || r.written.length); }, publish);
  watchDoc(doc, ev => queue.push(ev));
  doc.on('afterTransaction', tr => { if (!tr.local) for (const p of drawingPathsOf(tr)) queue.task(() => drawing(p)); });
  write = (path, kind) => { if (kind === 'changed' && drawingModel(doc, path)) queue.task(() => drawing(path)); else queue.push({ changes: [{ path, kind }], project: false }); };
  const sent = [], both = keepBoth(doc);   // (as the room's, core/collab-client.js: the late ones' outside)
  const editors = Array.from({ length: n }, () => {
    const d = new Y.Doc();
    Y.applyUpdate(d, Y.encodeStateAsUpdate(doc), 'remote');
    d.on('update', (u, origin) => { if (origin !== 'remote') sent.push(u); });
    return d;
  });
  const arrive = (us = sent.splice(0)) => { for (const u of us) late.take(u, () => both.take(u, () => Y.applyUpdate(doc, u, 'remote'))); };
  const settle = async () => { await queue.again(); await queue.again(); };
  // (the owner renames on its disk, then publishes it)
  const move = (a, b, text = disk.get(a)) => { disk.set(b, text); disk.delete(a); };
  return { doc, disk, store, editors, sent, arrive, settle, move, warnings, said, late, queue, bases };
}
const files = r => Object.fromEntries([...r.disk].sort());

test('#9376 a text edited offline while the owner renames its file: the edits in the renamed one, one after the other; two editors too, in both orders', async () => {
  for (const n of [1, 2]) for (const flip of [false, true]) {
    const r = room({ [A]: TEXT }, n);
    const first = at(TEXT, 2, 'line two\n');
    editFile(r.editors[0], A, first);
    editFile(r.editors[0], A, `${first}-- more\n`);
    if (n === 2) editFile(r.editors[1], A, at(TEXT, 6, ''));
    r.move(A, B);
    await r.settle();
    const sent = r.sent.splice(0);
    r.arrive(flip && n === 2 ? [sent[2], sent[0], sent[1]] : sent);
    await r.settle();
    const want = `${n === 2 ? at(first, 6, '') : first}-- more\n`;
    assert.deepEqual(files(r), { [B]: want }, `${n}, ${flip}`);
    assert.equal(docFile(r.doc, B), want);
    assert.equal(docFile(r.doc, A), null);
    assert.deepEqual([r.warnings, r.said], [[], [`${A}: an editor's change made before it was renamed is in ${B}`]]);
  }
});

test('#9376 the change arrives before, during or after the owner\'s rename: in the renamed file, once', async () => {
  const want = `${TEXT}-- the editor's\n`;
  // (`move`: the owner's rename, its first line changed too or not, as a module's does)
  const steps = {
    before: async (r, move) => { r.arrive(); await r.settle(); move(); },
    'before, not written yet': async (r, move) => { move(); r.arrive(); },   // (on the disk renamed, in the document not)
    'at once': async (r, move) => { r.arrive(); move(); r.queue.again(); },
    after: async (r, move) => { move(); await r.settle(); r.arrive(); },
  };
  for (const [name, step] of Object.entries(steps)) for (const changed of [false, true]) {
    const r = room({ [A]: TEXT });
    editFile(r.editors[0], A, want);
    await step(r, () => r.move(A, B, changed ? at(r.disk.get(A), 1, 'line one\n') : r.disk.get(A)));
    await r.settle();
    const w = changed ? at(want, 1, 'line one\n') : want;
    assert.deepEqual([files(r), r.warnings], [{ [B]: w }, []], `${name}, ${changed}`);
  }
});

test('#9376 deleted by the owner, or both changed the same line: the editor\'s kept in a file of its own, its later changes there too, said once', async () => {
  const r = room({ [A]: TEXT, 'src/a.late.vhd': 'another\n' });
  editFile(r.editors[0], A, at(TEXT, 2, 'line two\n'));
  editFile(r.editors[0], A, at(at(TEXT, 2, 'line two\n'), 5, ''));
  r.disk.delete(A);
  await r.settle();
  r.arrive();
  await r.settle();
  assert.deepEqual(files(r), { 'src/a.late.vhd': 'another\n', 'src/a.late-2.vhd': at(at(TEXT, 2, 'line two\n'), 5, '') });
  assert.deepEqual(r.warnings, [`${A}: an editor's change made before it was deleted is kept in src/a.late-2.vhd`]);

  const c = room({ [A]: TEXT });
  editFile(c.editors[0], A, at(TEXT, 2, 'line two\n'));
  c.move(A, B, at(TEXT, 2, 'line 2!\n'));
  await c.settle();
  c.arrive();
  await c.settle();
  assert.deepEqual(files(c), { [B]: at(TEXT, 2, 'line 2!\n'), 'src/a.late.vhd': at(TEXT, 2, 'line two\n') });
  assert.deepEqual(c.warnings, [`${A}: an editor's change made before it was renamed, of what ${B} changed too, is kept in src/a.late.vhd`]);
});

test('#9376 an editor renames or deletes while another edits, in both orders; its own change then its deletion: nothing kept of it', async () => {
  for (const flip of [false, true]) for (const kind of ['rename', 'delete']) {
    const r = room({ [A]: TEXT }, 2);
    editFile(r.editors[0], A, `${TEXT}-- one's\n`);
    if (kind === 'rename') renameFile(r.editors[1], A, B); else deleteFile(r.editors[1], A);
    const s = r.sent.splice(0);
    r.arrive(flip ? s.reverse() : s);
    await r.settle();
    assert.deepEqual(files(r), { [kind === 'rename' ? B : 'src/a.late.vhd']: `${TEXT}-- one's\n` }, `${kind}, ${flip}`);
    assert.equal(r.warnings.length, kind === 'rename' ? 0 : 1);
  }
  const r = room({ [A]: TEXT });
  editFile(r.editors[0], A, `${TEXT}-- x\n`);
  deleteFile(r.editors[0], A);
  r.arrive();
  await r.settle();
  assert.deepEqual([files(r), r.warnings], [{}, []]);
});

test('#9376 a drawing: edited offline while renamed, or deleted; its fields and its new objects kept; the same field, kept apart', async () => {
  const text = drawingText(F, FSM);
  const edit = f => { const m = structuredClone(FSM); f(m); return m; };
  const mine = edit(m => { m.states[1].name = 'BB'; m.states.push({ id: 's2', name: 'MINE', x: 5, y: 5, outputs: {} }); });
  const send = (r, m) => putDrawing(r.editors[0], F, m, { base: FSM, client: r.editors[0].clientID });
  const names = t => JSON.parse(t).states.map(s => s.name);
  const r = room({ [F]: text });
  send(r, mine);
  r.move(F, G, drawingText(G, edit(m => { m.name = 'n'; m.states[0].x = 7; })));
  await r.settle();
  r.arrive();
  await r.settle();
  assert.deepEqual([...r.disk.keys()], [G]);
  assert.deepEqual([names(r.disk.get(G)), JSON.parse(r.disk.get(G)).states[0].x, JSON.parse(r.disk.get(G)).name, r.warnings], [['A', 'BB', 'MINE'], 7, 'n', []]);
  // (and the change came just before, not written)
  const e = room({ [F]: text });
  send(e, mine);
  e.move(F, G);
  e.arrive();
  await e.settle();
  assert.deepEqual([[...e.disk.keys()], names(e.disk.get(G)), e.warnings], [[G], ['A', 'BB', 'MINE'], []]);

  for (const moved of [true, false]) {
    const c = room({ [F]: text });
    send(c, mine);
    if (moved) c.move(F, G, drawingText(G, edit(m => { m.states[1].name = 'OWNERS'; }))); else c.disk.delete(F);
    await c.settle();
    c.arrive();
    await c.settle();
    const kept = 'src/m.late.fsm.json';
    assert.deepEqual([...c.disk.keys()], [...(moved ? [G] : []), kept]);
    assert.deepEqual([names(c.disk.get(kept)), JSON.parse(c.disk.get(kept)).generatedFile ?? null, c.warnings.length], [['A', 'BB', 'MINE'], null, 1]);
    // (its next change, there)
    putDrawing(c.editors[0], F, { ...mine, name: 'later' }, { base: mine });
    c.arrive();
    await c.settle();
    assert.deepEqual([JSON.parse(c.disk.get(kept)).name, JSON.parse(c.disk.get(kept)).generatedFile ?? null, c.warnings.length], ['later', null, 1]);
  }
});

test('#9376 #9379 two editors offline add to one list, a diagram\'s inputs and a bench\'s cables, while the owner renames or deletes the file: both kept, in both orders, their next changes too', async () => {
  const C = 'bench/a.circ.json', D = 'bench/b.circ.json';
  const CIRC = { version: 1, name: 'a', parts: [{ id: 'U1', type: '7404', x: 0, y: 0 }, { id: 'U2', type: '7408', x: 9, y: 0 }], wires: [], cables: [{ id: 'C1', a: 'U1.1', b: 'U2.1' }] };
  for (const [from, to, first, list, make] of [[F, G, FSM, 'inputs', n => ({ name: n })], [C, D, CIRC, 'cables', n => ({ id: n, a: `U1.${n}`, b: `U2.${n}` })]]) {
    for (const turned of [false, true]) for (const moved of [true, false]) {
      const r = room({ [from]: drawingText(from, first) }, 2), name = x => x.id ?? x.name, had = first[list].map(name);
      const add = (d, n) => { const m = drawingModel(d, from).model, mine = structuredClone(m); mine[list].push(make(n)); putDrawing(d, from, mine, { base: m, client: d.clientID }); };
      const [a, b] = turned ? [...r.editors].reverse() : r.editors;
      add(a, 'ra'); add(b, 'eb');
      if (moved) r.move(from, to); else r.disk.delete(from);
      await r.settle();
      r.arrive();
      await r.settle();
      const where = moved ? to : from.replace(/\.(fsm|circ)\.json$/, '.late.$1.json'), what = `${list}, ${turned ? 'turned' : 'in order'}, ${moved ? 'renamed' : 'deleted'}`;
      const now = () => JSON.parse(r.disk.get(where))[list].map(name).sort();
      assert.deepEqual([[...r.disk.keys()], now()], [[where], [...had, 'ra', 'eb'].sort()], what);
      // (another each, before the new place reaches them)
      add(a, 'rc'); add(b, 'ed');
      r.arrive();
      await r.settle();
      assert.deepEqual([[...r.disk.keys()], now()], [[where], [...had, 'ra', 'eb', 'rc', 'ed'].sort()], `${what}, again`);
      assert.equal(r.warnings.length, moved ? 0 : 1, r.warnings.join('\n'));
    }
  }
});

test('#9376 renamed twice; there again; too long after: said; the page loaded again between: kept', async () => {
  const mine = `${TEXT}-- late\n`;
  const r = room({ [A]: TEXT });
  editFile(r.editors[0], A, mine);
  r.move(A, B); await r.settle();
  r.move(B, 'src/c.vhd'); await r.settle();
  r.arrive(); await r.settle();
  assert.deepEqual([files(r), r.warnings], [{ 'src/c.vhd': mine }, []]);

  const b = room({ [A]: TEXT });
  editFile(b.editors[0], A, mine);
  b.disk.delete(A); await b.settle();
  b.disk.set(A, TEXT); await b.settle();
  b.arrive(); await b.settle();
  assert.deepEqual([files(b), b.warnings], [{ [A]: mine }, []]);

  let t = 0;
  const o = room({ [A]: TEXT }, 1, { now: () => t });
  editFile(o.editors[0], A, mine);
  o.move(A, B); await o.settle();
  t = LATE_MS + 1;
  o.arrive(); await o.settle();
  assert.deepEqual([files(o), o.warnings], [{ [B]: TEXT }, ['an editor\'s change came too long after its file was removed: it could not be kept']]);

  const p = room({ [A]: TEXT });
  editFile(p.editors[0], A, mine);
  p.move(A, B); await p.settle();
  const again = structuredClone(p.late.snapshot());
  p.late.off();
  const doc = new Y.Doc(), wrote = [];
  Y.applyUpdate(doc, Y.encodeStateAsUpdate(p.doc));
  const late = lateEdits(doc, { kept: again, write: (...a) => wrote.push(a) });
  for (const u of p.sent) late.take(u, () => Y.applyUpdate(doc, u, 'remote'));
  assert.deepEqual([docFile(doc, B), wrote], [mine, [[B, 'changed']]]);
});

test('#9377 an editor\'s rename of a drawing\'s HDL: its link and its structure follow, whatever the editor changes in the drawing at once; no old file left', async () => {
  for (const flip of [false, true]) {
    const r = room({ [F]: drawingText(F, FSM), 'src/m.vhd': 'entity m is end;\n' }, 2);
    sourceChange(r.editors[0], { action: 'rename', path: 'src/m.vhd', to: 'src/new.vhd' });
    const m = structuredClone(FSM);
    m.states[0].name = 'AA';
    putDrawing(r.editors[1], F, m, { base: FSM, client: r.editors[1].clientID });
    const s = r.sent.splice(0);
    r.arrive(flip ? s.reverse() : s);
    await r.settle();
    assert.deepEqual([...r.disk.keys()].sort(), [F, 'src/new.vhd']);
    const d = JSON.parse(r.disk.get(F));
    assert.deepEqual([d.generatedFile, d.states[0].name, drawingModel(r.doc, F).model.generatedFile, r.disk.get('src/new.vhd'), r.warnings], ['src/new.vhd', 'AA', 'src/new.vhd', 'entity m is end;\n', []]);
  }
});

test('#11753 #11754 an editor\'s rename of a program or a constraints file: the bench\'s devices follow, on the owner\'s disk and in the shared bench', async () => {
  const B2 = 'bench.circ.json', part = (id, type, label, more) => ({ id, type, x: 0, y: 0, label, ...more });
  const bench = { version: 1, name: 'bench', parts: [part('A1', 'arduino-uno', 'uno', { firmware: 'uno/build/other.hex' }), part('F1', 'fpga-basys2', 'fa', { constraints: 'fa/constraints/top.ucf' })], wires: [] };
  const r = room({ [B2]: drawingText(B2, bench), 'uno/src/other.asm': 'x: rjmp x\n', 'fa/constraints/top.ucf': '# fa\n' }, 1);
  for (const [path, to] of [['uno/src/other.asm', 'uno/src/prog.asm'], ['fa/constraints/top.ucf', 'fa/constraints/pins.ucf']]) {
    sourceChange(r.editors[0], { action: 'rename', path, to });
    r.arrive(r.sent.splice(0));
    await r.settle();
  }
  const held = d => d.parts.map(p => p.firmware ?? p.constraints), now = ['uno/build/prog.hex', 'fa/constraints/pins.ucf'];
  assert.deepEqual([held(JSON.parse(r.disk.get(B2))), held(drawingModel(r.doc, B2)?.model ?? JSON.parse(docFile(r.doc, B2))), r.warnings], [now, now, []]);
});

test('the path of a change kept apart', () => {
  const none = () => false;
  assert.deepEqual(['src/a.b.vhd', 'm.fsm.json', 'x.circ.json', 'Makefile', 'd.x/README'].map(p => latePath(p, none)), ['src/a.b.late.vhd', 'm.late.fsm.json', 'x.late.circ.json', 'Makefile.late', 'd.x/README.late']);
  assert.equal(latePath('a.vhd', p => p === 'a.late.vhd'), 'a.late-2.vhd');
});

// (the owner's own change, in the shared document as its editor puts it)
const own = (r, path, text) => editFile(r.doc, path, text);

test('#12001 an editor renames or deletes a text without having seen a change, the owner\'s or another editor\'s, on the disk already or not: in the renamed one, or kept apart; seen, nothing kept', async () => {
  for (const by of ['owner', 'editor']) for (const written of [true, false]) for (const renamed of [true, false]) {
    const r = room({ [A]: TEXT }, 2), text = at(TEXT, 2, 'line two\n');
    if (renamed) renameFile(r.editors[0], A, B); else deleteFile(r.editors[0], A);
    const removal = r.sent.splice(0);
    if (by === 'owner') own(r, A, text); else { editFile(r.editors[1], A, text); r.arrive(); }
    if (written) { r.disk.set(A, text); r.late.written(A, text); await r.settle(); }
    r.arrive(removal);
    await r.settle();
    const name = `${by}, ${written}, ${renamed}`, whose = by === 'owner' ? 'your change' : 'an editor\'s change';
    assert.deepEqual(files(r), renamed ? { [B]: text } : { 'src/a.late.vhd': text }, name);
    assert.deepEqual([r.said, r.warnings], renamed ? [[`${A}: ${whose} made before it was renamed is in ${B}`], []] : [[], [`${A}: ${whose} made before it was deleted is kept in src/a.late.vhd`]], name);
  }
  // (deleted by an editor who has it all: let go)
  const r = room({ [A]: TEXT });
  own(r, A, at(TEXT, 2, 'line two\n'));
  Y.applyUpdate(r.editors[0], Y.encodeStateAsUpdate(r.doc), 'remote');
  deleteFile(r.editors[0], A);
  r.arrive();
  await r.settle();
  assert.deepEqual([files(r), r.said, r.warnings], [{}, [], []]);
});

test('#12001 what the owner types in a file until its document closes, an editor having renamed or deleted it: put there too; an editor\'s later change of it kept', async () => {
  for (const renamed of [true, false]) {
    const r = room({ [A]: TEXT }, 2), to = renamed ? B : 'src/a.late.vhd';
    if (renamed) renameFile(r.editors[0], A, B); else deleteFile(r.editors[0], A);
    const removal = r.sent.splice(0);
    editFile(r.editors[1], A, at(TEXT, 8, 'line eight\n'));
    r.arrive(removal);
    r.arrive();
    r.late.typed(A, at(TEXT, 2, 'line two\n'));   // (its editor, which has not the editor's)
    r.late.typed(A, at(TEXT, 2, 'line two\n'));   // (once)
    await r.settle();
    assert.deepEqual(files(r), { [to]: at(at(TEXT, 2, 'line two\n'), 8, 'line eight\n') });
    assert.equal(r.said.length + r.warnings.length, 1);
    r.late.typed('src/none.vhd', 'x');   // (no removal of it: nothing)
    r.late.typed(A, at(TEXT, 2, 'line two\n'));
    await r.settle();
    assert.deepEqual(Object.keys(files(r)), [to]);
  }
});

test('#12287 the owner\'s editor of a renamed file, which no longer followed the shared one: what it has of its own is put there, and what an editor typed since is not taken for deleted', async () => {
  const r = room({ [A]: TEXT }, 1), theirs = at(TEXT, 8, 'line eight\n'), mine = at(TEXT, 2, 'line two\n');
  editFile(r.editors[0], A, theirs);
  r.arrive();
  renameFile(r.editors[0], A, B);
  r.arrive();
  r.late.typed(A, TEXT, null, TEXT);
  await r.settle();
  assert.deepEqual([files(r), r.said, r.warnings], [{ [B]: theirs }, [], []]);
  r.late.typed(A, mine, null, TEXT);
  await r.settle();
  assert.deepEqual(files(r), { [B]: at(mine, 8, 'line eight\n') });
});

test('#12001 an editor\'s change and its rename in one message, the connection back: the change stays; what the owner typed in its editor, which has not that change, too', async () => {
  for (const typed of [false, true]) {
    const r = room({ [A]: TEXT }), two = at(TEXT, 2, 'line two\n');
    editFile(r.editors[0], A, two); renameFile(r.editors[0], A, B);
    r.sent.splice(0);
    r.arrive([Y.encodeStateAsUpdate(r.editors[0], Y.encodeStateVector(r.doc))]);
    if (typed) r.late.typed(A, at(TEXT, 8, 'line eight\n'));
    await r.settle();
    assert.deepEqual(files(r), { [B]: typed ? at(two, 8, 'line eight\n') : two });
    assert.deepEqual([r.said, r.warnings], [typed ? [`${A}: your change made before it was renamed is in ${B}`] : [], []]);
  }
  // (a drawing)
  const r = room({ [F]: drawingText(F, FSM) }), ed = r.editors[0], more = normalizeFsm({ ...FSM, inputs: [...FSM.inputs, { name: 'b', width: 1 }] });
  putDrawing(ed, F, more, { base: FSM, client: ed.clientID }); renameFile(ed, F, G);
  r.sent.splice(0);
  r.arrive([Y.encodeStateAsUpdate(ed, Y.encodeStateVector(r.doc))]);
  await r.settle();
  assert.deepEqual([JSON.parse(r.disk.get(G)).inputs.map(i => i.name), r.said, r.warnings], [['a', 'b'], [`${F}: an editor's change made before it was renamed is in ${G}`], []]);   // (its copy is the file as last saved)
});

test('#12001 a file an editor deleted, that editor\'s connection lost and back: what another editor, or the owner, had typed in it is still kept beside it', async () => {
  for (const by of ['owner', 'editor']) {
    const r = room({ [A]: TEXT }, 2), eight = at(TEXT, 8, 'line eight\n');
    if (by === 'editor') editFile(r.editors[1], A, eight);
    const late = r.sent.splice(0);
    deleteFile(r.editors[0], A);
    r.arrive();
    r.arrive([Y.encodeStateAsUpdate(r.editors[0])]);   // (all it has, every deletion in it)
    if (by === 'owner') r.late.typed(A, eight); else r.arrive(late);
    await r.settle();
    assert.deepEqual(files(r), { 'src/a.late.vhd': eight }, by);
    assert.deepEqual([r.said, r.warnings], [[], [`${A}: ${by === 'owner' ? 'your' : 'an editor\'s'} change made before it was deleted is kept in src/a.late.vhd`]]);
  }
});

test('#12001 an editor renames a drawing\'s HDL, then the drawing, both before the first is written: the renamed drawing names the renamed HDL, nothing said', async () => {
  const r = room({ [F]: drawingText(F, FSM), 'src/m.vhd': 'entity m is end;\n' });
  sourceChange(r.editors[0], { action: 'rename', path: 'src/m.vhd', to: 'src/new.vhd' });
  renameFile(r.editors[0], F, G);
  r.arrive();
  await r.settle();
  assert.deepEqual([[...r.disk.keys()].sort(), JSON.parse(r.disk.get(G)).generatedFile, r.said, r.warnings], [[G, 'src/new.vhd'], 'src/new.vhd', [], []]);
});

test('#12001 an editor renames a file as the owner renames it, the owner\'s first on the disk: two files, what the editor typed or drew in theirs kept, nothing refused', async () => {
  const more = normalizeFsm({ ...FSM, inputs: [...FSM.inputs, { name: 'b', width: 1 }] });
  for (const [from, to, mine, text, changed] of [[A, B, 'src/c.vhd', TEXT, at(TEXT, 2, 'line two\n')], [F, G, 'src/o.fsm.json', drawingText(F, FSM), drawingText(F, more)]]) {
    const r = room({ [from]: text });
    renameFile(r.editors[0], from, to);
    putFile(r.editors[0], to, changed);
    const store = { ...r.store, text: async () => { r.move(from, mine); throw new Error(`file '${from}' not found`); } };
    const evs = [], off = watchDoc(r.doc, ev => evs.push(ev));
    r.arrive();
    const w = [], got = await applyEdits(r.doc, evs[0], store, { warn: t => w.push(t) });
    if (typeof off === 'function') off();
    assert.deepEqual([[...r.disk.keys()].sort(), r.disk.get(to), r.disk.get(mine), got.refused, w], [[mine, to].sort(), changed, text, false, []], from);
  }
});

test('#12001 a drawing an editor renames while the owner draws in it: the owner\'s in the renamed one, what is drawn until it closes too; nothing drawn, nothing said', async () => {
  const text = drawingText(F, FSM);
  for (const drawn of [true, false]) {
    const r = room({ [F]: text });
    renameFile(r.editors[0], F, G);
    const more = { ...FSM, inputs: [...FSM.inputs, { name: 'b', width: 1 }] };
    if (drawn) putDrawing(r.doc, F, normalizeFsm(more), { base: FSM });
    r.arrive();
    if (drawn) r.late.typed(F, drawingText(F, normalizeFsm({ ...more, states: more.states.map(s => (s.id === 's1' ? { ...s, x: 120 } : s)) })));
    await r.settle();
    const m = JSON.parse(r.disk.get(G));
    assert.deepEqual([Object.keys(files(r)), m.inputs.map(i => i.name), m.states[1].x], [[G], drawn ? ['a', 'b'] : ['a'], drawn ? 120 : 90]);
    assert.deepEqual([r.said, r.warnings], [drawn ? [`${F}: your change made before it was renamed is in ${G}`] : [], []]);
  }
});

test('#12001 a drawing nobody changed, renamed by an editor: its file as it was, a field it leaves out not filled in; its wires\' style kept, drawn in or not', async () => {
  const fsm = JSON.parse(drawingText(F, { ...FSM, transitions: [{ id: 't1', from: 's0', to: 's1', cond: 'a', outputs: {} }] }));
  delete fsm.transitions[0].outputs;
  const text = `${JSON.stringify(fsm, null, 2)}\n`;
  const r = room({ [F]: text });
  renameFile(r.editors[0], F, G);
  r.arrive(); await r.settle();
  assert.deepEqual([files(r), r.said, r.warnings], [{ [G]: text }, [], []]);
  const C = 'src/c.circ.json', D = 'src/d.circ.json', circ = JSON.parse(drawingText(C, { version: 1, parts: [{ id: 'U1', type: 'lib', ref: '7400', x: 300, y: 200 }], wires: [], wireStyle: 'curved' }));
  for (const drawn of [false, true]) {
    const c = room({ [C]: drawingText(C, circ) });
    renameFile(c.editors[0], C, D);
    const now = drawingModel(c.doc, C).model;
    if (drawn) putDrawing(c.doc, C, { ...now, parts: now.parts.map(x => ({ ...x, x: 360 })) }, { base: now });
    c.arrive(); await c.settle();
    const m = JSON.parse(c.disk.get(D));
    assert.deepEqual([Object.keys(files(c)), m.parts[0].x, m.wireStyle, c.warnings], [[D], drawn ? 360 : 300, 'curved', []], `drawn: ${drawn}`);
  }
});

test('#12001 a drawing an editor deletes without having seen the owner\'s last change, saved already or not: kept apart; seen, let go', async () => {
  const text = drawingText(F, FSM), more = normalizeFsm({ ...FSM, inputs: [...FSM.inputs, { name: 'b', width: 1 }] });
  for (const how of ['drawn', 'saved', 'seen']) {
    const r = room({ [F]: text });
    r.bases.set(F, text);
    if (how !== 'seen') deleteFile(r.editors[0], F);
    const removal = r.sent.splice(0);
    putDrawing(r.doc, F, more, { base: FSM });
    if (how !== 'drawn') { const t = drawingText(F, more); r.bases.set(F, t); putFile(r.doc, F, t); r.late.written(F, t); }
    if (how === 'seen') { Y.applyUpdate(r.editors[0], Y.encodeStateAsUpdate(r.doc), 'remote'); r.sent.splice(0); deleteFile(r.editors[0], F); r.arrive(); } else r.arrive(removal);
    await r.settle();
    const late = r.disk.get('src/m.late.fsm.json');
    if (how === 'seen') assert.deepEqual([late, r.warnings], [undefined, []]);
    else assert.deepEqual([JSON.parse(late).inputs.map(i => i.name), r.warnings.length], [['a', 'b'], 1], how);
  }
});

test('#12001, #12231 a file renamed, to another spelling of its own name too (notes.txt, NOTES.txt): the owner\'s page is told that it went, its editor there saved no more', async () => {
  for (const [to, went] of [['src/A.vhd', [A]], [B, [A]]]) {
    const told = [], r = room({ [A]: TEXT }, 1, { went: p => told.push(p) });
    renameFile(r.editors[0], A, to);
    r.arrive();
    await r.settle();
    assert.deepEqual(told, went);
  }
});

test('#12139 two people make a file of one name, neither having seen the other\'s: the first to reach the owner keeps it, the other is beside it, whichever Yjs keeps', async () => {
  const N = 'src/new.vhd', L = 'src/new.late.vhd';
  for (const high of [true, false]) {   // (Yjs keeps the highest client's)
    const ids = high ? [5, 9] : [9, 5];
    // two editors
    let r = room({ [A]: TEXT }, 2);
    r.editors.forEach((d, i) => { d.clientID = ids[i]; putFile(d, N, `-- ${i}\n`); });
    r.arrive(); await r.settle();
    assert.deepEqual(files(r), { [A]: TEXT, [L]: '-- 1\n', [N]: '-- 0\n' }, `two editors, ${high}`);
    assert.equal(docFile(r.doc, N), '-- 0\n');
    assert.deepEqual(r.warnings, [`${N}: an editor's new file, of the name of another just made, is kept in ${L}`]);
    // the owner's, in the document before the editor's comes; a third one too
    r = room({ [A]: TEXT }, 2);
    [r.doc.clientID, r.editors[0].clientID] = ids;
    r.disk.set(N, '-- owner\n'); await r.settle();
    r.editors.forEach((d, i) => putFile(d, N, `-- ${i}\n`));
    r.arrive(); await r.settle();
    assert.deepEqual(files(r), { [A]: TEXT, 'src/new.late-2.vhd': '-- 1\n', [L]: '-- 0\n', [N]: '-- owner\n' }, `the owner first, ${high}`);
    // the same text, what the editor deleted in it since no part of it: one file, nothing said
    r = room({ [A]: TEXT }, 1);
    [r.doc.clientID, r.editors[0].clientID] = ids;
    r.disk.set(N, '-- same\n'); await r.settle();
    r.editors[0].transact(() => { putFile(r.editors[0], N, '-- same, and more\n'); editFile(r.editors[0], N, '-- same\n'); });
    r.arrive(); await r.settle();
    assert.deepEqual([files(r), r.warnings], [{ [A]: TEXT, [N]: '-- same\n' }, []], `one text, ${high}`);
  }
});

test('#12139 the owner\'s new file on its disk, not in the document yet, as an editor\'s of that name comes: the owner\'s stays, the editor\'s beside it', async () => {
  const N = 'src/new.vhd', L = 'src/new.late.vhd';
  for (const same of [false, true]) {
    const r = room({ [A]: TEXT });
    putFile(r.editors[0], N, same ? '-- owner\n' : '-- editor\n');
    r.disk.set(N, '-- owner\n');
    r.arrive(); await r.settle();
    assert.deepEqual(files(r), { [A]: TEXT, ...(same ? {} : { [L]: '-- editor\n' }), [N]: '-- owner\n' });
    assert.equal(docFile(r.doc, N), '-- owner\n');
    assert.deepEqual(r.warnings, same ? [] : [`${N}: an editor's new file, of the name of another just made, is kept in ${L}`]);
  }
  // (the owner's page saving it over the editor's, which is in the document and not on the disk yet)
  const r = room({ [A]: TEXT });
  putFile(r.editors[0], N, '-- editor\n');
  r.arrive();
  r.disk.set(N, '-- owner\n'); r.late.taken(N, '-- owner\n'); putFile(r.doc, N, '-- owner\n');
  r.late.taken(A, 'another'); r.late.taken('src/none.vhd', 'x');   // (a shared file, none: nothing)
  await r.settle();
  assert.deepEqual(files(r), { [A]: TEXT, [L]: '-- editor\n', [N]: '-- owner\n' });
  assert.deepEqual(r.warnings, [`${N}: an editor's new file, of the name of another just made, is kept in ${L}`]);
});

test('#12139 a new drawing of a name just taken is beside it with no HDL file; a file made again by who had seen the one there, or renamed to a name just taken', async () => {
  const draw = n => drawingText(F, { ...FSM, outputs: [{ name: n }] });
  let r = room({ [A]: TEXT });
  r.disk.set(F, draw('own')); await r.settle();
  putFile(r.editors[0], F, draw('its'));
  r.arrive(); await r.settle();
  const late = JSON.parse(r.disk.get('src/m.late.fsm.json'));
  assert.deepEqual([late.outputs[0].name, late.generatedFile, JSON.parse(r.disk.get(F)).outputs[0].name], ['its', undefined, 'own']);
  assert.equal(r.warnings.length, 1);
  // (seen: its own change, as any)
  r = room({ [A]: TEXT });
  r.editors[0].transact(() => { r.editors[0].getMap('files').set(A, new Y.Text('new\n')); });
  r.arrive(); await r.settle();
  assert.deepEqual([files(r), r.warnings], [{ [A]: 'new\n' }, []]);
  // (a rename: the file renamed is the one beside)
  r = room({ [A]: TEXT });
  r.disk.set(B, '-- owner\n'); await r.settle();
  renameFile(r.editors[0], A, B);
  r.arrive(); await r.settle();
  assert.deepEqual(files(r), { [B]: '-- owner\n', 'src/b.late.vhd': TEXT });
});

test('#12001 another program writes in a file as an editor deletes it: its version is kept beside, the same one is not', async () => {
  const changed = drawingText(F, { ...FSM, inputs: [...FSM.inputs, { name: 'prog' }] });
  for (const [p, was, now, late] of [[F, drawingText(F, FSM), changed, 'src/m.late.fsm.json'], [A, TEXT, at(TEXT, 2, 'theirs\n'), 'src/a.late.vhd']]) for (const same of [false, true]) {
    const r = room({ [p]: was });
    deleteFile(r.editors[0], p);
    if (!same) r.disk.set(p, now);
    r.arrive(); await r.settle();
    assert.deepEqual([...r.disk.keys()], same ? [] : [late]);
    assert.deepEqual(r.warnings, same ? [] : [`${p}: another program's change made before it was deleted is kept in ${late}`]);
    if (!same) assert.match(r.disk.get(late), /prog|theirs/);
  }
});
