// A shared project's versions through its document (core/collab-versions.js, #5742): the owner's list as a follower reads
// it (checked: what is not a version's row left out, LIST_MAX at most); an editor's request (a save, a restore) reaching
// the owner once, what is not a request ignored, a change of the owner's parts by another participant given back to the
// owner (fix); the owner's answer (its line for everyone, its result for the editor who asked); a failed request said;
// the requests past REQUEST_LIMITS (#6933: each editor's, all of them, in a window) answered refused, nothing saved.
// Two documents kept in step as the room keeps them (each one's updates applied to the other, remote).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as Y from 'yjs';
import { publishVersions, docVersions, putRequest, requestOf, watchRequests, handleRequest, answerRequest, putDone, doneOf, watchDone, putTwoFiles, watchTwoFiles, requestLimits, REQUEST_LIMITS, REQUESTS_REFUSED } from '../core/collab-versions.js';

function pair() {
  const owner = new Y.Doc(), editor = new Y.Doc();
  owner.on('update', (u, origin) => { if (origin !== 'remote') Y.applyUpdate(editor, u, 'remote'); });
  editor.on('update', (u, origin) => { if (origin !== 'remote') Y.applyUpdate(owner, u, 'remote'); });
  return { owner, editor };
}
const row = (id, extra = {}) => ({ id, at: '2026-11-26T10:00:00.000Z', reason: 'manual', label: `v${id}`, author: 'Ana', files: 3, changed: { added: ['src/a.vhd'], changed: [], removed: [] }, ...extra });

test('the owner\'s list as a follower reads it: rows checked, what is not one left out, 50 at most', () => {
  const { owner, editor } = pair();
  assert.deepEqual(docVersions(editor), []);
  publishVersions(owner, [row('3', { reason: 'restore', of: '1' }), row('2'), row('1')]);
  assert.deepEqual(docVersions(editor).map(v => [v.id, v.reason, v.of ?? null, v.label]), [['3', 'restore', '1', 'v3'], ['2', 'manual', null, 'v2'], ['1', 'manual', null, 'v1']]);
  // (written by anyone: what is no row, a path outside the project, out)
  owner.getMap('versions').set('list', JSON.stringify([row('4', { changed: { added: ['../x', 'src/b.vhd'] } }), { id: 'x' }, row('5', { reason: 'evil' }), 'junk']));
  assert.deepEqual(docVersions(editor).map(v => [v.id, v.changed.added]), [['4', ['src/b.vhd']]]);
  owner.getMap('versions').set('list', '{');
  assert.deepEqual(docVersions(editor), []);
  publishVersions(owner, Array.from({ length: 80 }, (_, i) => row(String(80 - i))));
  assert.equal(docVersions(editor).length, 50);
  // (the owner's only: a list another participant wrote is none)
  assert.equal(docVersions(editor, { owner: owner.clientID }).length, 50);
  editor.getMap('versions').set('list', JSON.stringify([row('9')]));
  assert.deepEqual(docVersions(owner, { owner: owner.clientID }), []);
  assert.deepEqual(docVersions(owner).map(v => v.id), ['9']);
});

test('an editor\'s request reaches the owner once; what is not one is ignored; the owner\'s parts changed by another given back', () => {
  const { owner, editor } = pair();
  const got = [];
  let fixed = 0;
  const off = watchRequests(owner, r => got.push(r), { fix: () => { fixed++; } });
  putRequest(editor, { nonce: 'n1', kind: 'restore', by: 'Rui', id: '2', path: 'src/a.vhd' });
  putRequest(editor, { nonce: 'n2', kind: 'save', by: 'Rui\u0007', label: 'before\nthe lab' });
  assert.deepEqual(got, [{ nonce: 'n1', kind: 'restore', by: 'Rui', id: '2', path: 'src/a.vhd' }, { nonce: 'n2', kind: 'save', by: 'Rui', label: 'before the lab' }]);
  // (the same request again: once)
  editor.getMap('versions').set('request', JSON.stringify({ nonce: 'n2', kind: 'save', by: 'Rui' }));
  // not requests: a path outside the project, a version that is no number, another kind, no nonce
  for (const bad of [{ nonce: 'n3', kind: 'restore', by: 'R', id: '2', path: '../etc' }, { nonce: 'n4', kind: 'restore', by: 'R', id: 'x' }, { nonce: 'n5', kind: 'delete' }, { kind: 'save' }]) {
    editor.getMap('versions').set('request', JSON.stringify(bad));
    assert.equal(requestOf(bad), null);
  }
  assert.throws(() => putRequest(editor, { nonce: 'n6', kind: 'restore', id: 'x' }), /not a request of the versions/);
  assert.equal(got.length, 2);
  assert.equal(fixed, 0);
  // (the list or the answer written by an editor: the owner's again)
  editor.getMap('versions').set('list', '[]');
  assert.equal(fixed, 1);
  // (the owner's own writes: not requests)
  owner.getMap('versions').set('request', JSON.stringify({ nonce: 'n7', kind: 'save', by: 'Ana' }));
  assert.equal(got.length, 2);
  off();
});

test('the owner\'s answer: its line for everyone, its result for the editor; the request cleared; a failure said', async () => {
  const { owner, editor } = pair();
  const seen = [];
  watchDone(editor, d => seen.push(d));
  const ops = {
    save: async (label, author) => ({ version: { id: '7', label, author }, saved: true }),
    restore: async (id, path, author) => ({ written: [path || 'src/a.vhd'], removed: [], json: false, version: { id: '9', of: id, author }, before: { id: '8' } }),
  };
  const r = putRequest(editor, { nonce: 'a1', kind: 'restore', by: 'Rui', id: '2', path: null });
  const done = await handleRequest(requestOf(r), ops);
  putDone(owner, done);
  assert.equal(owner.getMap('versions').has('request'), false);
  assert.deepEqual(seen.map(d => [d.nonce, d.ok, d.line]), [['a1', true, 'Rui restored the project as version 2 had it: 1 file(s) written, 0 removed; the project before it kept as version 8.']]);
  assert.equal(doneOf(editor).result.version.id, '9');
  const s = await handleRequest({ nonce: 'a2', kind: 'save', by: 'Rui', label: 'mine' }, ops);
  assert.equal(s.line, 'Rui saved version 7: mine.');
  const one = await handleRequest({ nonce: 'a3', kind: 'restore', by: 'Rui', id: '2', path: 'src/b.vhd' }, ops);
  assert.equal(one.line, 'Rui restored src/b.vhd as version 2 had it: 1 file(s) written, 0 removed; the project before it kept as version 8.');
  const same = await handleRequest({ nonce: 'a4', kind: 'restore', by: 'Rui', id: '2', path: null }, { ...ops, restore: async () => ({ written: [], removed: [], json: false, version: null, before: null }) });
  assert.equal(same.line, 'Rui: the project is as version 2 has it already: nothing restored.');
  const err = await handleRequest({ nonce: 'a5', kind: 'restore', by: 'Rui', id: '99', path: null }, { ...ops, restore: async () => { throw new Error("no version 99 of 'P'"); } });
  assert.deepEqual([err.ok, err.line], [false, "Rui: Restore Version: no version 99 of 'P'"]);
  // (an answer that is not one: none)
  owner.getMap('versions').set('done', '{"nonce":1}');
  assert.equal(doneOf(editor), null);
  // (an answer forged by another participant: not the owner's, not said)
  const said = [];
  watchDone(owner, d => said.push(d.line), { owner: () => owner.clientID });
  editor.getMap('versions').set('done', JSON.stringify({ nonce: 'f', kind: 'restore', by: 'Ana', ok: true, line: 'Ana restored nothing' }));
  assert.deepEqual(said, []);
  assert.equal(doneOf(owner, { owner: owner.clientID }), null);
  // (the owner not known yet: nothing said)
  const none = [];
  watchDone(editor, d => none.push(d), { owner: () => null });
  putDone(owner, done);
  assert.deepEqual([none, said.length], [[], 1]);
});

test('#6933 requestLimits: each client\'s and every client\'s requests in a window, the oldest out of it counted no more', () => {
  assert.deepEqual(REQUEST_LIMITS, { window: 600e3, each: 4, all: 20 });
  let t = 0;
  const allow = requestLimits({ limits: { window: 1000, each: 2, all: 3 }, now: () => t });
  assert.deepEqual([allow(1), allow(1), allow(1), allow(2), allow(3), allow(4)], [true, true, false, true, false, false]);
  t = 999;
  assert.equal(allow(2), false);
  t = 1000;   // (the first three out of the window)
  assert.deepEqual([allow(1), allow(1), allow(1), allow(4)], [true, true, false, true]);
});

test('#6933 an editor\'s many Save Version requests: past the limits answered refused, nothing saved for them; another editor\'s still done', async () => {
  const { owner, editor } = pair();
  const other = new Y.Doc();
  other.on('update', (u, origin) => { if (origin !== 'remote') Y.applyUpdate(owner, u, 'remote'); });
  const saved = [];
  const ops = { save: async (label, author) => { saved.push([label, author]); return { saved: true, version: { id: String(saved.length), label } }; }, restore: async () => { throw new Error('none'); } };
  const answers = [];
  let chain = Promise.resolve();
  watchRequests(owner, r => { chain = chain.then(async () => answers.push(await handleRequest(r, ops))); });
  for (let i = 0; i < 10; i++) putRequest(editor, { nonce: `s${i}`, kind: 'save', by: 'Rui', label: `v${i}` });
  putRequest(editor, { nonce: 'r1', kind: 'restore', by: 'Rui', id: '1' });
  Y.applyUpdate(other, Y.encodeStateAsUpdate(owner), 'remote');   // (another editor, in step with the owner)
  putRequest(other, { nonce: 'o1', kind: 'save', by: 'Eva', label: 'mine' });
  await chain;
  assert.deepEqual(saved, [['v0', 'Rui'], ['v1', 'Rui'], ['v2', 'Rui'], ['v3', 'Rui'], ['mine', 'Eva']]);
  assert.deepEqual(answers.map(d => [d.nonce, d.ok]), [...Array.from({ length: 10 }, (_, i) => [`s${i}`, i < 4]), ['r1', false], ['o1', true]]);
  assert.equal(answers[4].line, `Rui: Save Version: ${REQUESTS_REFUSED}`);
  assert.equal(answers[10].line, 'Rui: Restore Version: too many requests of the versions: try again in a few minutes');
  assert.equal(answers[10].result, null);
  // (refused is the owner's word, never the request's: a request that says it is taken as any)
  assert.equal(requestOf({ nonce: 'z', kind: 'save', by: 'R', refused: true }).refused, undefined);
});

test('#11426 answerRequest: at the line an editor reads, the owner\'s list has the version saved already, however late it was read; a list that cannot be read keeps back no answer', async () => {
  const { owner, editor } = pair(), kept = [row('1')], at = [];
  watchDone(editor, d => at.push([d.line, docVersions(editor).map(v => v.id)]));
  publishVersions(owner, kept);
  const save = async (label, author) => { const version = row(String(kept.length + 1), { label, author }); kept.unshift(version); return { version, saved: true }; };
  const list = async () => { await new Promise(r => setTimeout(r, 20)); return kept; };
  const ask = nonce => requestOf({ nonce, kind: 'save', by: 'Rui', label: 'mine' });
  await answerRequest(owner, ask('n-1'), { save, list });
  assert.deepEqual(at, [['Rui saved version 2: mine.', ['2', '1']]]);
  await answerRequest(owner, ask('n-2'), { save, list: async () => { throw new Error('offline'); } });
  assert.deepEqual(at[1], ['Rui saved version 3: mine.', ['2', '1']]);
});

test('#12286 a file renamed by two at once, told to everyone: the owner\'s word alone, its paths checked', () => {
  const owner = new Y.Doc(), rui = new Y.Doc(), eva = new Y.Doc(), got = [];
  const send = (from, to) => Y.applyUpdate(to, Y.encodeStateAsUpdate(from, Y.encodeStateVector(to)), 'remote');
  const off = watchTwoFiles(eva, v => got.push(v), { owner: () => owner.clientID });
  putTwoFiles(owner, 'src/a.vhd', ['src/b.vhd', 'src/c.vhd']);
  send(owner, eva);
  assert.deepEqual(got.splice(0), [{ from: 'src/a.vhd', to: ['src/b.vhd', 'src/c.vhd'] }]);
  send(owner, rui);
  putTwoFiles(rui, 'src/a.vhd', ['src/x.vhd', 'src/y.vhd']);   // (an editor's, not the owner's)
  send(rui, eva);
  assert.deepEqual(got, []);
  send(rui, owner);
  for (const to of [['../x.vhd', 'src/c.vhd'], ['src/b.vhd']]) { putTwoFiles(owner, 'src/a.vhd', to); send(owner, eva); }
  assert.deepEqual(got, []);
  off();
});
