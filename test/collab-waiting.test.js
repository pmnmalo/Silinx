// What the owner of a shared project had not written on its disk when its page is loaded again (#12008, core/collab-waiting.js):
// kept with its record, read back checked, and taken up: the editors' changes waiting (a file created, renamed, deleted, those done
// meanwhile left out), the texts only an editor or only the owner changed, the drawings, the texts written whose answer never came.
// The whole of it on the page's own modules: test/collab-races.test.js; in the app: test/ui/collab-reload.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { waitingOf, waitingRead, takeUp } from '../core/collab-waiting.js';
import { projectDoc, publishProject, editFile, docFile, diskText, isShared, putFile, dropFile, FILE_MAX } from '../core/collab-doc.js';
import { restoredDoc, ownerRecord, readRecord } from '../core/collab-resume.js';
import { editQueue } from '../core/collab-files.js';
import { drawingModel, putDrawing } from '../core/collab-model.js';
import { lateEdits } from '../core/collab-late.js';
import * as Y from 'yjs';

const FSM = JSON.stringify({ version: 1, kind: 'fsm', name: 'm', inputs: [], outputs: [], states: [{ id: 's1', name: 'IDLE', x: 1, y: 1 }], transitions: [], initial: 's1' }, null, 2) + '\n';
const FILES = { 'a.vhd': 'one\ntwo\n', 'b.vhd': 'b\n', 'm.fsm.json': FSM };
function owner(files = FILES) {
  const doc = projectDoc(), bases = new Map();
  publishProject(doc, { project: { name: 'lab', files: [] }, files, owner: 'Ana', bases });
  return { doc, bases };
}
// (the page loaded again: the document as it was, what is kept through the record's text)
function again({ doc, bases }, kept = {}) {
  const session = { client: doc.clientID, doc: Y.encodeStateAsUpdate(doc), key: 'A'.repeat(43), sign: null, room: 'r'.repeat(22), resume: null, clock: 1 };
  const text = JSON.stringify(waitingOf(doc, { bases, ...kept }));
  return { doc: restoredDoc(session), bases: new Map(bases), w: waitingRead(JSON.parse(text)) };
}
const up = (x, files) => takeUp(x.doc, files, x.w, { bases: x.bases });
const NONE = { events: [], texts: [], own: [], drawings: [], ownDrawings: [] };
const brief = ({ refused, edited, pending, ...r }) => r;   // eslint-disable-line no-unused-vars

test('nothing waiting: nothing to do, the disk\'s texts known and the files shared again; another program\'s change meanwhile seen as one', () => {
  const x = again(owner());
  assert.deepEqual(x.w, { edited: true, events: [], disks: [], dirty: [], refused: [], sent: [] });
  assert.deepEqual(brief(up(x, { ...FILES, 'b.vhd': 'b\nGit\n' })), NONE);
  assert.equal(diskText(x.doc, 'b.vhd'), 'b\n');   // (not the disk's now: the difference is the other program's)
  assert.ok(isShared(x.doc, 'a.vhd'));
});

test('an editor\'s text and the owner\'s, not on the disk: each told apart, with the disk\'s text before; one refused is neither', () => {
  const o = owner();
  editFile(o.doc, 'a.vhd', 'one\nRui\ntwo\n'); editFile(o.doc, 'b.vhd', 'b\nAna\n');
  const x = again(o, { dirty: [['a.vhd', 'one\ntwo\n']] }), r = up(x, FILES);
  assert.deepEqual(brief(r), { ...NONE, texts: ['a.vhd'], own: ['b.vhd'] });
  assert.equal(diskText(x.doc, 'a.vhd'), 'one\ntwo\n');
  assert.equal(docFile(x.doc, 'a.vhd'), 'one\nRui\ntwo\n');
  const y = again(o, { dirty: [['a.vhd', 'one\ntwo\n']], refused: ['a.vhd'] }), q = up(y, FILES);
  assert.deepEqual([q.texts, q.own, [...q.refused]], [[], ['b.vhd'], ['a.vhd']]);
  // (a text that may not be changed here, a drawing's HDL: never written)
  assert.deepEqual(brief(takeUp(again(o).doc, FILES, again(o).w, { editable: p => p !== 'b.vhd' })).own, ['a.vhd']);
});

test('a text written whose answer never came: the disk\'s own, not another program\'s change', () => {
  const o = owner();
  editFile(o.doc, 'a.vhd', 'one\nRui typ\ntwo\n');
  const sent = new Map([['a.vhd', ['one\nRui typ\ntwo\n']]]);
  editFile(o.doc, 'a.vhd', 'one\nRui types\ntwo\n');
  const x = again(o, { sent, dirty: [['a.vhd', 'one\ntwo\n']] });
  assert.deepEqual(up(x, { ...FILES, 'a.vhd': 'one\nRui typ\ntwo\n' }).texts, ['a.vhd']);
  assert.equal(diskText(x.doc, 'a.vhd'), 'one\nRui typ\ntwo\n');
  const y = again(o, { sent });
  up(y, FILES);   // (it never arrived: the disk's as it was)
  assert.equal(diskText(y.doc, 'a.vhd'), 'one\ntwo\n');
});

test('a file created, one renamed, one deleted by an editor: taken up in their order; those done before the page went left out', () => {
  const o = owner();
  const made = { changes: [{ path: 'new.vhd', kind: 'created' }], project: true, description: '{"files":[]}' };
  const moved = { changes: [{ path: 'a.vhd', kind: 'deleted' }, { path: 'c.vhd', kind: 'created' }], renames: [['a.vhd', 'c.vhd']], project: false };
  const gone = { changes: [{ path: 'b.vhd', kind: 'deleted' }], project: false };
  o.doc.transact(() => { putFile(o.doc, 'new.vhd', 'new\n', { shared: false }); putFile(o.doc, 'c.vhd', 'one\ntwo\n', { shared: false }); });
  for (const p of ['a.vhd', 'b.vhd']) o.doc.transact(() => o.doc.getMap('files').delete(p), 'remote');
  const x = again(o, { events: [made, moved, gone] }), r = up(x, FILES);
  assert.deepEqual(r.events, [{ ...made, renames: [] }, moved, { ...gone, renames: [] }]);
  assert.ok(isShared(x.doc, 'a.vhd') && isShared(x.doc, 'b.vhd') && !isShared(x.doc, 'new.vhd'));
  assert.deepEqual([r.texts, r.own], [[], []]);
  // (the creation and the rename made, their answers never come)
  const y = again(o, { events: [made, moved] }), q = up(y, { 'm.fsm.json': FSM, 'b.vhd': 'b\n', 'new.vhd': 'new\n', 'c.vhd': 'one\ntwo\n' });
  assert.deepEqual(q.events.map(e => [e.changes, e.renames]), [[[{ path: 'new.vhd', kind: 'changed' }], []], [[{ path: 'c.vhd', kind: 'changed' }], []]]);
  assert.deepEqual([diskText(y.doc, 'new.vhd'), diskText(y.doc, 'c.vhd')], ['new\n', 'one\ntwo\n']);
  // (another file there by then, another program's: not this editor's, so not written over)
  const z = again(o, { events: [made] });
  up(z, { ...FILES, 'new.vhd': 'Git\n' });
  assert.equal(diskText(z.doc, 'new.vhd'), '');
  // (a file too large to be shared, which an editor's new one would replace: never shared by it)
  const big = again(o, { events: [made] }), l = up(big, { ...FILES, 'new.vhd': 'x'.repeat(FILE_MAX + 1) });
  assert.deepEqual(l.events[0].changes, made.changes);
  assert.ok(!isShared(big.doc, 'new.vhd'));
});

test('drawings: an editor\'s change and the owner\'s told apart; empty fields an editor opened writes are no change; a write whose answer never came', () => {
  const change = (o, fn) => { const m = structuredClone(drawingModel(o.doc, 'm.fsm.json').model); fn(m); putDrawing(o.doc, 'm.fsm.json', m); };
  const a = owner();
  change(a, m => { m.states[0].name = 'WAIT'; });
  assert.deepEqual(brief(up(again(a, { dirty: [['m.fsm.json', FSM]] }), FILES)), { ...NONE, drawings: ['m.fsm.json'] });
  assert.deepEqual(brief(up(again(a), FILES)), { ...NONE, ownDrawings: ['m.fsm.json'] });
  const b = owner();
  change(b, m => { m.states[0].outputs = {}; });
  assert.deepEqual(brief(up(again(b), FILES)), NONE);
  const now = FSM.replace('IDLE', 'WAIT'), x = again(a, { sent: new Map([['m.fsm.json', [now]]]) });
  assert.deepEqual(brief(up(x, { ...FILES, 'm.fsm.json': now })), NONE);
  assert.equal(x.bases.get('m.fsm.json'), now);
});

test('the record: what waits in it read back; one of before, or a broken one, resumes with none', () => {
  const o = owner(), b64 = Y.encodeStateAsUpdate(o.doc);
  editFile(o.doc, 'a.vhd', 'one\n');
  const session = { client: o.doc.clientID, doc: b64, key: 'A'.repeat(43), sign: null, room: 'A'.repeat(22), resume: null, clock: 1 };
  const rec = waiting => readRecord(ownerRecord({ project: 'lab', name: 'Ana', via: 'relay', session, waiting }));
  const w = waitingOf(o.doc, { bases: o.bases, dirty: [['a.vhd', 'one\ntwo\n']] });
  assert.deepEqual(rec(w).waiting, w);
  assert.equal(rec(null).waiting, null);
  for (const bad of [{ ...w, disks: [['a.vhd', 1]] }, { ...w, events: [{ changes: [{ path: 'a', kind: 'x' }] }] }, { ...w, events: [{ changes: [], renames: [['a']] }] }, { ...w, refused: [1] }, { ...w, sent: [['a', 'x']] }, { ...w, dirty: undefined }]) assert.equal(rec(bad).waiting, null);
  assert.deepEqual(brief(takeUp(restoredDoc({ ...session }), FILES, null)), NONE);
});

test('the queue says the editors\' changes not dealt with, in their order, one that failed no longer', async () => {
  let free;
  const q = editQueue(ev => (ev === 1 ? new Promise(r => { free = r; }) : Promise.reject(new Error('no'))), async () => {});
  q.push(1); q.push(2);
  assert.deepEqual(q.waiting(), [1, 2]);
  await new Promise(r => setImmediate(r));
  free(false);
  await q.again();
  assert.deepEqual(q.waiting(), []);
});

test('what waits is only the owner\'s when no editor changed anything: an editor\'s text whose file the owner renamed since, or known no more, is never taken as theirs alone', () => {
  const run = (change, then = () => {}) => {
    const o = owner(), late = lateEdits(o.doc, { bases: o.bases }), ed = new Y.Doc();
    Y.applyUpdate(ed, Y.encodeStateAsUpdate(o.doc));
    change(ed.getMap('files').get('a.vhd'));
    const u = Y.encodeStateAsUpdate(ed, Y.encodeStateVector(o.doc));
    if (u.length > 2) late.take(u, () => Y.applyUpdate(o.doc, u, 'remote'));
    then(o.doc, late);
    const x = again(o, { edited: late.edited(), dirty: late.waiting() }), files = Object.fromEntries([...o.doc.getMap('files').keys()].map(p => [p, FILES[p] ?? FILES['a.vhd']]));
    late.off();
    const r = up(x, files);
    return { r, w: x.w };
  };
  const rename = doc => doc.transact(() => { putFile(doc, 'c.vhd', docFile(doc, 'a.vhd'), { shared: true }); dropFile(doc, 'a.vhd'); });
  // (an editor's: known as one)
  let { r } = run(t => t.insert(0, 'Rui\n'));
  assert.deepEqual([r.texts, r.own, r.edited, r.pending], [['a.vhd'], [], true, true]);
  // (its deletion too)
  ({ r } = run(t => t.delete(0, 1)));
  assert.deepEqual([r.texts, r.own, r.edited, r.pending], [['a.vhd'], [], true, true]);
  // (renamed by the owner before it was written: under the owner's, but not known to be)
  ({ r } = run(t => t.insert(0, 'Rui\n'), rename));
  assert.deepEqual([r.texts, r.own, r.edited], [[], ['c.vhd'], true]);
  ({ r } = run(t => t.insert(0, 'Rui\n'), (_doc, late) => late.synced()));
  assert.deepEqual([r.texts, r.own, r.edited], [[], ['a.vhd'], true]);
  // (no editor's change: the owner's)
  ({ r } = run(() => {}, doc => editFile(doc, 'a.vhd', 'Ana\none\ntwo\n')));
  assert.deepEqual([r.texts, r.own, r.edited, r.pending], [[], ['a.vhd'], false, false]);
  // (kept through a second reload; a record that does not say it, or none: as if one had)
  const o = owner(), l = lateEdits(o.doc, { bases: o.bases, edited: true });
  assert.equal(l.edited(), true); l.off();
  assert.equal(waitingRead({ ...run(() => {}).w, edited: undefined }), null);
  assert.equal(takeUp(o.doc, FILES, null, { bases: o.bases }).edited, true);
});
