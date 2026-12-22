// Who an editor's edit writes as (core/collab-authors.js): an edit whose new items name the owner's client id, or a
// client id another editor wrote under first, refused by the owner and by every follower, said at the owner's; an
// editor's own edits, and its deletions of the owner's text, taken. The record alone (editAuthors), then a room of an
// owner, two editors and a viewer (core/collab-loop.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as Y from 'yjs';
import { editAuthors, WRITERS_MAX } from '../core/collab-authors.js';
import { hostedRooms, socketPair } from '../core/collab-loop.js';
import { shareRoom, followRoom, KIND } from '../core/collab-client.js';
import { projectDoc, publishProject, docFile, editFile } from '../core/collab-doc.js';
import { docVersions } from '../core/collab-versions.js';

// an update written by a page whose client id is `client`, on a copy of `from`
function writtenAs(client, from, fn) {
  const d = new Y.Doc();
  Y.applyUpdate(d, Y.encodeStateAsUpdate(from));
  d.clientID = client;   // (after: Yjs gives a page a new id when an update it takes holds its own)
  const before = Y.encodeStateVector(d);
  fn(d);
  return Y.encodeStateAsUpdate(d, before);
}

test('editAuthors: the owner\'s client id refused; a client id bound to the first editor key that wrote under it; deletions name no author', () => {
  const base = new Y.Doc();
  base.clientID = 1;
  base.getText('t').insert(0, 'owner');
  const authors = editAuthors(() => 1);
  assert.equal(authors(writtenAs(1, base, d => d.getText('t').insert(0, 'x')), 'A'), 'it writes as the owner');
  assert.equal(authors(writtenAs(7, base, d => d.getText('t').insert(0, 'a')), 'A'), null);
  assert.equal(authors(writtenAs(7, base, d => d.getText('t').insert(0, 'b')), 'A'), null, 'the same editor again');
  assert.equal(authors(writtenAs(7, base, d => d.getText('t').insert(0, 'c')), 'B'), 'it writes as another editor');
  assert.equal(authors(writtenAs(8, base, d => d.getText('t').insert(0, 'c')), 'B'), null);
  // (a deletion of the owner's text: no item of its own, taken)
  assert.equal(authors(writtenAs(9, base, d => d.getText('t').delete(0, 2)), 'C'), null);
  assert.equal(authors(Uint8Array.from([255, 1, 2]), 'A'), 'it is not an update of the document');
  // the owner not known yet (a follower before its join's answer): only the editors kept apart
  assert.equal(editAuthors(() => null)(writtenAs(1, base, d => d.getText('t').insert(0, 'x')), 'A'), null);
  // the writers a room keeps: at most WRITERS_MAX
  const full = editAuthors(() => 1);
  const empty = new Y.Doc();
  for (let c = 100; c < 100 + WRITERS_MAX; c++) assert.equal(full(writtenAs(c, empty, d => d.getMap('m').set('k', c)), 'A'), null);
  assert.equal(full(writtenAs(99, empty, d => d.getMap('m').set('k', 1)), 'A'), 'too many writers in this shared project');
});

test('a room: an editor\'s edit written as the owner, or as another editor, refused at the owner\'s and the viewer\'s, said', async () => {
  const until = async (fn, what, ms = 5000) => { const t0 = Date.now(); for (;;) { if (await fn()) return; if (Date.now() - t0 > ms) throw new Error(`timed out: ${what}`); await new Promise(r => setTimeout(r, 5)); } };
  const h = hostedRooms();
  const doc = projectDoc();
  publishProject(doc, { project: { name: 'p', files: [{ path: 'a.vhd', lang: 'vhdl' }, { path: 'b.vhd', lang: 'vhdl' }], fileTree: ['a.vhd', 'b.vhd'] }, files: { 'a.vhd': '-- a\n', 'b.vhd': '-- b\n' }, owner: 'Ana' });
  const errors = [];
  const owner = await shareRoom({ url: 'silinx-host:', doc, user: { name: 'Ana' }, editors: true, WebSocket: h.owner, reconnect: false, onEvent: e => { if (e.type === 'error') errors.push(e.message); } });
  const S = function S() { const { client, room } = socketPair(); h.follower(room); return client; };
  const join = (name, sign) => followRoom({ url: 'silinx-host:', room: owner.room, key: owner.key, owner: owner.ownerKey, sign, user: { name }, WebSocket: S, reconnect: false });
  const rui = await join('Rui', owner.editKey), bo = await join('Bo', owner.editKey), vi = await join('Vi', null);
  try {
    await until(() => rui.listed && bo.listed && owner.peers().length === 3, 'both editors listed');
    // an editor's own edit: everywhere
    editFile(rui.doc, 'a.vhd', '-- Rui\n');
    await until(() => docFile(doc, 'a.vhd') === '-- Rui\n' && docFile(vi.doc, 'a.vhd') === '-- Rui\n', 'Rui\'s edit');
    // Rui writes the versions' list under the owner's client id: refused, said
    const forged = writtenAs(doc.clientID, rui.doc, d => d.getMap('versions').set('list', JSON.stringify([{ id: '1', at: new Date(0).toISOString(), reason: 'manual', label: 'forged' }])));
    Y.applyUpdate(rui.doc, forged);
    await until(() => errors.length, 'the owner told');
    assert.deepEqual(errors, ['an editor\'s change was refused: it writes as the owner']);
    // Bo writes under Rui's client id: refused
    const asRui = writtenAs(rui.doc.clientID, bo.doc, d => d.getMap('files').get('b.vhd').insert(0, '-- as Rui\n'));
    Y.applyUpdate(bo.doc, asRui);
    await until(() => errors.length === 2, 'the owner told again');
    assert.equal(errors[1], 'an editor\'s change was refused: it writes as another editor');
    // a later edit of each passes; the forged ones reached no one
    editFile(bo.doc, 'a.vhd', '-- Bo\n');
    await until(() => docFile(doc, 'a.vhd') === '-- Bo\n' && docFile(vi.doc, 'a.vhd') === '-- Bo\n', 'Bo\'s edit');
    for (const d of [doc, vi.doc]) {
      assert.deepEqual(docVersions(d), [], 'no forged version');
      assert.equal(docFile(d, 'b.vhd'), '-- b\n', 'nothing written as Rui');
    }
  } finally { for (const p of [rui, bo, vi, owner]) await p.close(); }
});

// #9154: the owner's answer to a join (the whole document) and an editor's edit cross: the edit, not in the answer,
// reaches the newcomer before it, when they have no list of the editors to check it with yet. It was dropped, and never
// came again (the test above timed out on it, on a loaded Windows runner)
test('#9154 regression: an edit that reaches a newcomer before the whole document is kept, and in the project once it has come', async () => {
  const until = async (fn, what, ms = 5000) => { const t0 = Date.now(); for (;;) { if (await fn()) return; if (Date.now() - t0 > ms) throw new Error(`timed out: ${what}`); await new Promise(r => setTimeout(r, 5)); } };
  const h = hostedRooms();
  const doc = projectDoc();
  publishProject(doc, { project: { name: 'p', files: [{ path: 'a.vhd', lang: 'vhdl' }], fileTree: ['a.vhd'] }, files: { 'a.vhd': '-- a\n' }, owner: 'Ana' });
  const errors = [];
  const said = e => { if (e.type === 'error') errors.push(e.message); };
  const owner = await shareRoom({ url: 'silinx-host:', doc, user: { name: 'Ana' }, editors: true, WebSocket: h.owner, reconnect: false, onEvent: said });
  const S = function S() { const { client, room } = socketPair(); h.follower(room); return client; };
  // (the viewer's socket: from the whole document on, what the room sends kept back, but the editors' edits, until let go)
  let kept = null, edits = 0, letGo = null;
  const Slow = function Slow() {
    const { client, room } = socketPair(), send = room.send;
    room.send = (data, o) => {
      const kind = typeof data === 'string' ? null : data[0];
      if (kind === KIND.edit) { edits++; send(data, o); return; }
      if (kind === KIND.update && !letGo) { kept = []; letGo = () => { const all = kept; kept = null; for (const [d, x] of all) send(d, x); }; }
      if (kept) kept.push([data, o]); else send(data, o);
    };
    h.follower(room);
    return client;
  };
  const join = (name, sign, WebSocket) => followRoom({ url: 'silinx-host:', room: owner.room, key: owner.key, owner: owner.ownerKey, sign, user: { name }, WebSocket, reconnect: false, onEvent: said });
  const rui = await join('Rui', owner.editKey, S);
  await until(() => rui.listed, 'Rui listed');
  const vi = await join('Vi', null, Slow);
  try {
    await until(() => letGo, 'the owner\'s answer on its way');
    editFile(rui.doc, 'a.vhd', '-- Rui\n');
    await until(() => edits && docFile(doc, 'a.vhd') === '-- Rui\n', 'the edit at the owner\'s, and on its way to the viewer');
    assert.equal(docFile(vi.doc, 'a.vhd'), null, 'the project not at the viewer\'s yet');
    letGo();
    await vi.ready;
    assert.equal(docFile(vi.doc, 'a.vhd'), '-- Rui\n', 'the edit in the project as it arrives');
    // (the next edit builds on it: it was kept waiting for ever too)
    editFile(rui.doc, 'a.vhd', '-- Rui again\n');
    await until(() => docFile(vi.doc, 'a.vhd') === '-- Rui again\n', 'the next edit');
    assert.deepEqual(errors, [], 'nothing said');
  } finally { for (const p of [rui, vi, owner]) await p.close(); }
});
