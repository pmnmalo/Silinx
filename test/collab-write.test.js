// A participant's write of a file from an older reading of it (#9374, core/collab-write.js writeFrom): merged with what
// the others changed since, in both orders of arrival and with two or three participants; the same part changed by both,
// or no reading at all, refused, and nothing changed; what lies between two of its changes left where another is typing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as Y from 'yjs';
import { projectDoc, publishProject, docFile, editFile } from '../core/collab-doc.js';
import { drawingModel, drawingText, drawingClashes, putDrawing } from '../core/collab-model.js';
import { normalizeFsm } from '../core/fsm.js';
import { normalizeTable } from '../core/logic.js';
import { writeFrom } from '../core/collab-write.js';

const T = 'src/top.vhd', F = 'src/m.fsm.json', B = 'src/f.bool.json', C = 'bench.circ.json';
const TEXT = Array.from({ length: 12 }, (_, i) => `line ${i + 1}\n`).join('');
const FSM = normalizeFsm({ name: 'm', clock: 'clk', inputs: [{ name: 'a' }], outputs: [{ name: 'z' }], initial: 's0',
  states: [{ id: 's0', name: 'A', x: 0, y: 0 }, { id: 's1', name: 'B', x: 90, y: 0 }, { id: 's2', name: 'C', x: 180, y: 0 }], transitions: [{ id: 't1', from: 's0', to: 's1', cond: 'a' }] });
const BOOL = normalizeTable({ name: 'f', inputs: ['a', 'b'], outputs: ['y'], table: { y: '0001' } });
const FILES = { [T]: TEXT, [F]: drawingText(F, FSM), [B]: drawingText(B, BOOL), [C]: JSON.stringify({ name: 'bench', parts: [], wires: [] }) };

// n participants with the project, apart until sync(): then each one's changes given to the others, in `order`
function room(n) {
  const docs = [projectDoc()];
  publishProject(docs[0], { project: { name: 'p' }, files: FILES, owner: 'Ana' });
  for (let i = 1; i < n; i++) { docs.push(new Y.Doc()); Y.applyUpdate(docs[i], Y.encodeStateAsUpdate(docs[0]), 'remote'); }
  const start = docs.map(d => Y.encodeStateVector(d));
  const sync = order => {
    const ups = docs.map((d, i) => Y.encodeStateAsUpdate(d, start[i]));
    for (const i of order) for (const [k, d] of docs.entries()) if (k !== i) Y.applyUpdate(d, ups[i], 'remote');
    for (const d of docs) for (const e of docs) if (d !== e) Y.applyUpdate(d, Y.encodeStateAsUpdate(e, Y.encodeStateVector(d)), 'remote');
  };
  return { docs, sync };
}
const orders = n => (n === 2 ? [[0, 1], [1, 0]] : [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]);
const change = (text, n, to) => text.replace(`line ${n}\n`, to);
const model = (doc, path) => drawingModel(doc, path).model;

test('#9374 a text written from an older reading: the others\' changes since kept; the same line changed by both, or no reading, refused with nothing changed', () => {
  const { docs: [doc] } = room(1);
  const theirs = `-- the owner's\n${change(TEXT, 6, '')}`;
  editFile(doc, T, theirs);
  assert.deepEqual(writeFrom(doc, T, `${change(TEXT, 3, 'line three\n')}-- mine\n`, TEXT), { others: true, renamed: [] });
  const both = `-- the owner's\n${change(change(TEXT, 6, ''), 3, 'line three\n')}-- mine\n`;
  assert.equal(docFile(doc, T), both);
  const said = f => { const was = Y.encodeStateAsUpdate(doc); assert.throws(f, e => { said.last = e.message; return true; }); assert.deepEqual(Y.encodeStateAsUpdate(doc), was, 'nothing changed'); return said.last; };
  assert.equal(said(() => writeFrom(doc, T, change(TEXT, 3, 'line 3!\n'), TEXT)),
    'src/top.vhd: not written: the others changed the same part of it since you read it (line 4): read it again (path), then write your change of it');
  assert.equal(said(() => writeFrom(doc, T, 'x\n', undefined)), 'src/top.vhd: not written: read it here first (path), so that what the others change in it is kept');
  assert.equal(said(() => writeFrom(doc, 'src/none.vhd', 'x\n', undefined)), 'src/none.vhd: not a text file of the project that an editor can change');
  // written back as it was read: no change of the writer's, so none
  assert.deepEqual(writeFrom(doc, T, TEXT, TEXT), { others: true, renamed: [] });
  assert.equal(docFile(doc, T), both);
  // nothing changed since: written as it is; the byte order mark its reading has not, kept
  assert.deepEqual(writeFrom(doc, T, 'all new\n', both), { others: false, renamed: [] });
  assert.equal(docFile(doc, T), 'all new\n');
  editFile(doc, T, '\ufeffone\ntwo\n');
  writeFrom(doc, T, 'one\n2\n', 'one\ntwo\n');
  assert.equal(docFile(doc, T), '\ufeffone\n2\n');
});

test('#9374 written at the same moment as the others type between its two changes: all kept, in every order of arrival', () => {
  for (const n of [2, 3]) for (const order of orders(n)) {
    const { docs, sync } = room(n);
    writeFrom(docs[1], T, change(change(TEXT, 2, 'line two\n'), 11, 'line eleven\n'), TEXT);
    editFile(docs[0], T, change(change(TEXT, 6, 'line 6, the owner\'s\n'), 8, ''));
    if (n === 3) editFile(docs[2], T, change(TEXT, 5, 'line 5, another\'s\n'));
    sync(order);
    let want = change(change(change(change(TEXT, 2, 'line two\n'), 11, 'line eleven\n'), 6, 'line 6, the owner\'s\n'), 8, '');
    if (n === 3) want = change(want, 5, 'line 5, another\'s\n');
    for (const d of docs) assert.equal(docFile(d, T), want, `${n} participants, ${order}`);
  }
});

test('#9374 a drawing written from an older reading: another\'s new state and moved one kept; its own new state given an id of its own', () => {
  for (const n of [2, 3]) for (const order of orders(n)) {
    const { docs, sync } = room(n);
    // (what the owner did, and the writer has, but did not read)
    const owners = structuredClone(FSM);
    owners.states.push({ id: 's9', name: 'OWNED', x: 10, y: 90, outputs: {} });
    owners.states[1].x = 95;
    for (const d of docs) putDrawing(d, F, owners, { base: FSM });
    const mine = structuredClone(FSM);
    mine.states[1].name = 'BB';
    mine.states.push({ id: 's3', name: 'MINE', x: 0, y: 200, outputs: {} });
    const r = writeFrom(docs[1], F, JSON.stringify(mine), FILES[F], { client: docs[1].clientID });
    assert.deepEqual([r.others, r.renamed.map(([a]) => a)], [true, ['s3']]);
    if (n === 3) { const m = model(docs[2], F), next = structuredClone(m); next.states[2].name = 'CC'; putDrawing(docs[2], F, next, { base: m, client: docs[2].clientID }); }
    sync(order);
    for (const d of docs) assert.deepEqual(model(d, F).states.map(s => [s.name, s.x]).sort(), [['A', 0], ['BB', 95], [n === 3 ? 'CC' : 'C', 180], ['MINE', 0], ['OWNED', 10]].sort(), `${n} participants, ${order}`);
  }
});

test('#9374 a drawing\'s same field, an object deleted by one and changed or connected by the other: refused, nothing changed', () => {
  const states = f => { const m = structuredClone(FSM); f(m); return m; };
  const drop = id => states(m => { m.states = m.states.filter(s => s.id !== id); });
  const link = states(m => m.transitions.push({ id: 't2', from: 's1', to: 's2', cond: '1', outputs: {} }));
  const cases = [
    [states(m => { m.states[0].name = 'X'; }), states(m => { m.states[0].name = 'Y'; }), ['states s0: name']],
    [states(m => { m.states[0].name = 'X'; }), states(m => { m.states[0].x = 5; }), []],
    [states(m => { m.states[0].name = 'X'; }), states(m => { m.states[0].name = 'X'; }), []],
    [states(m => { m.name = 'p'; }), states(m => { m.name = 'q'; }), ['name']],
    [drop('s2'), states(m => { m.states[2].x = 1; }), ['states s2']],
    [drop('s2'), link, ['transitions t2: to']],
    [drop('s2'), states(m => { m.initial = 's2'; }), ['initial']],
    [drop('s2'), drop('s2'), []],
  ];
  for (const [mine, theirs, words] of cases) {
    const label = JSON.stringify(words);
    assert.deepEqual(drawingClashes(F, FSM, mine, theirs), words, label);
    assert.deepEqual(drawingClashes(F, FSM, theirs, mine), words, `${label}, the other way round`);
    const { docs: [doc] } = room(1);
    putDrawing(doc, F, theirs, { base: FSM });
    const was = model(doc, F), write = () => writeFrom(doc, F, JSON.stringify(mine), FILES[F], { client: 7 });
    if (!words.length) { write(); continue; }
    assert.throws(write, { message: `${F}: not written: the others changed the same part of it since you read it (${words}): read it again (path), then write your change of it` });
    assert.deepEqual(model(doc, F), was);
  }
  const { docs: [doc] } = room(1);
  assert.throws(() => writeFrom(doc, F, JSON.stringify(FSM), undefined), { message: `${F}: not written: read it here first (path), so that what the others change in it is kept` });
  assert.throws(() => writeFrom(doc, F, '[]', FILES[F]), { message: `${F}: not a drawing's JSON` });
});

test('#9374 a truth table: two cells of one output merged; one cell, or the inputs that make its rows and a cell, refused', () => {
  const cell = (y, more = {}) => normalizeTable({ ...BOOL, table: { y }, ...more });
  assert.deepEqual(drawingClashes(B, BOOL, cell('1001'), cell('0011')), []);
  assert.deepEqual(drawingClashes(B, BOOL, cell('1001'), cell('x001')), ['outputs y: c0']);
  const wider = normalizeTable({ ...BOOL, inputs: ['a', 'b', 'c'], table: { y: '00000011' } });
  assert.ok(drawingClashes(B, BOOL, wider, cell('0011')).includes('inputs'));
  const named = v => normalizeTable({ ...BOOL, outputs: ['y', 'q'], table: { y: '0001', q: v } });
  assert.deepEqual(drawingClashes(B, BOOL, named('0000'), named('0001')), ['outputs q: c3'], 'one output added by both');
});
