// When a change of role takes effect (#12003, core/collab-leaving.js): an editor made a viewer with a change on its way. The owner takes
// what the relay passed on before it took the new list, and nothing after: a change just before the list, across it, just after; a page
// that never says it is a viewer; no word from the relay (an older one): a fixed limit, then the change is left out and every page that has
// it is told to take the project anew; the owner's page loaded again in between. A viewer who joins later is told nothing.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import * as Y from 'yjs';
import { HOST_LIMITS } from '../core/collab-loop.js';
import { collabRooms } from '../core/collab-room.js';
import { shareRoom } from '../core/collab-client.js';
import { leavingEditors } from '../core/collab-leaving.js';
import { docFile, editFile } from '../core/collab-doc.js';
import { ownerRecord, readRecord, restoredDoc, followerRecord } from '../core/collab-resume.js';
import { newSigner } from '../core/collab-sign.js';
import { roomOf, sleep, until, F, TEXT } from './collab-leaving-room.js';

const live = [];
after(async () => { for (const p of live) await p.close().catch(() => {}); });
const keep = p => { live.push(p); return p; };
const room = opts => roomOf(live, opts);
const typed = (f, text) => editFile(f.doc, F, `${TEXT}${text}\n`);

test('#12003 a change the relay passed on before the new list, not at the owner yet: taken, everyone the same', async () => {
  const r = await room();
  r.gates.Ana.hold('in');
  typed(r.rui, '-- before');
  await until(() => docFile(r.eva.doc, F).includes('before'), 'at Eva\'s');
  await r.owner.demote(r.client('Rui'));
  assert.equal(docFile(r.doc, F), TEXT);
  r.gates.Ana.free('in');
  await until(() => r.all(`${TEXT}-- before\n`).every(Boolean), 'everyone has it');
  await until(() => !r.rui.editor, 'Rui a viewer');
  assert.deepEqual(r.events, { Ana: [], Rui: ['viewer'], Eva: [], Bo: [] });
});

test('#12003 a change that reaches the relay after the new list: nobody takes it, and who made it is told', async () => {
  const r = await room();
  r.gates.Rui.hold('out');
  typed(r.rui, '-- across');
  await sleep(50);
  await r.owner.demote(r.client('Rui'));
  await until(() => !r.rui.editor, 'Rui a viewer');
  r.gates.Rui.free('out');
  await until(() => r.events.Rui.includes('viewer, refused'), 'told');
  await sleep(50);
  assert.deepEqual(r.all(TEXT), [true, false, true, true]);
  assert.deepEqual([r.events.Ana, r.events.Eva, r.events.Bo], [[], [], []]);
});

test('#12003 a page that never says it is a viewer: nothing of it taken once the relay took the list', async () => {
  const r = await room();
  const late = () => r.gates.Rui.s.send;
  // (its word of the role never read: it goes on as an editor)
  r.gates.Rui.hold('in');
  await r.owner.demote(r.client('Rui'));
  await sleep(50);
  assert.equal(r.rui.editor, true);
  assert.ok(late());
  typed(r.rui, '-- after');
  await sleep(100);
  assert.deepEqual(r.all(TEXT), [true, false, true, true]);
  assert.equal(r.owner.snapshot().leaving.length, 0, 'the relay\'s word alone ended it');
});

test('#12003 no word from the relay: taken until the limit, then left out, and those who have it take the project anew; one who joins later does not', async () => {
  const soon = await room({ older: true });
  soon.gates.Ana.hold('in');
  typed(soon.rui, '-- in time');
  await until(() => docFile(soon.eva.doc, F).includes('in time'), 'at Eva\'s');
  await soon.owner.demote(soon.client('Rui'));
  soon.gates.Ana.free('in');
  await until(() => soon.all(`${TEXT}-- in time\n`).every(Boolean), 'everyone has it');
  assert.equal(soon.owner.snapshot().leaving.length, 1);

  const r = await room({ older: true, leaveWait: 60 });
  r.gates.Ana.hold('in');
  typed(r.rui, '-- too late');
  await until(() => docFile(r.eva.doc, F).includes('too late'), 'at Eva\'s');
  await r.owner.demote(r.client('Rui'));
  await sleep(120);
  assert.equal(r.owner.snapshot().leaving.length, 0);
  r.gates.Ana.free('in');
  await until(() => ['Rui', 'Eva', 'Bo'].every(n => r.events[n].includes('anew')), 'told to take it anew');
  assert.equal(docFile(r.doc, F), TEXT);
  r.events.Eva.length = 0;
  const eva = await r.join('Eva', null);
  await sleep(50);
  assert.deepEqual([docFile(eva.doc, F), r.events.Eva], [TEXT, []]);
});

test('#12003 the owner\'s page loaded again before the relay\'s word: what was lost meanwhile is taken anew by everyone, an editor\'s own change kept', async () => {
  const r = await room();
  r.gates.Ana.hold('in');
  typed(r.rui, '-- lost');
  await until(() => docFile(r.bo.doc, F).includes('lost'), 'at Bo\'s');
  await r.owner.demote(r.client('Rui'));
  const rec = readRecord(ownerRecord({ project: 'p', name: 'Ana', via: 'relay', relay: null, session: r.owner.snapshot() }));
  assert.equal(rec.session.leaving.length, 1);
  assert.equal(readRecord(JSON.stringify({ ...JSON.parse(ownerRecord({ project: 'p', name: 'Ana', via: 'relay', session: r.owner.snapshot() })), session: { ...JSON.parse(ownerRecord({ project: 'p', name: 'Ana', via: 'relay', session: r.owner.snapshot() })).session, leaving: ['x'] } })), null);
  r.gates.Ana.s.close();
  const doc = restoredDoc(rec.session);
  const again = keep(await shareRoom({ url: 'silinx-host:', doc, user: { name: 'Ana' }, editors: true, WebSocket: function S() { return new r.h.owner(); }, resumed: rec.session }));
  await until(() => ['Rui', 'Eva', 'Bo'].every(n => r.events[n].includes('anew')), 'told to take it anew');
  assert.equal(docFile(doc, F), TEXT);
  await until(() => again.snapshot().leaving.length === 0, 'the relay\'s word');

  // Bo's page loaded again with no document, a change of its own not at the owner yet: kept, sent, the lost one gone
  r.gates.Bo.hold('out');
  const files = r.bo.doc.getMap('files');
  assert.ok(files.size);
  r.bo.doc.getMap('files').set('src/bo.vhd', new Y.Text('-- Bo\n'));
  const kept = readRecord(followerRecord({ hash: '#x', name: 'Bo', session: r.bo.snapshot(), anew: 'all' }));
  assert.equal(kept.anew, 'all');
  await r.bo.close();
  const back = restoredDoc(kept.session);
  const bo = await r.join('Bo', again.editKey, { resumed: { ...kept.session, doc: back } });
  await until(() => docFile(doc, 'src/bo.vhd') === '-- Bo\n', 'Bo\'s own at the owner\'s');
  assert.deepEqual([docFile(bo.doc, 'src/bo.vhd'), docFile(bo.doc, F)], ['-- Bo\n', TEXT]);
});

test('#12003 the limit alone: the keys taken until the relay\'s word or the limit; the connection lost in between, anew once', async () => {
  let t = null, n = 0;
  const l = leavingEditors({ again: () => n++, wait: 10, timer: f => (t = f), clear: () => { t = null; } });
  const a = (await newSigner()).pub, b = (await newSigner()).pub;
  const now = new Map([['x', 1]]);
  assert.equal(l.keys(now), now);
  await l.leave(1, []);
  assert.deepEqual([t, l.any()], [null, false]);
  await l.leave(2, [a]);
  await l.leave(3, [b]);
  assert.deepEqual([l.keys(now).size, l.pubs()], [3, [a, b]]);
  l.listed(1);
  assert.equal(l.pubs().length, 2, 'an earlier list\'s word');
  l.listed(2);
  assert.deepEqual([l.pubs(), n], [[b], 0]);
  t();
  assert.deepEqual([l.pubs(), t, n], [[], null, 0], 'the limit');
  await l.leave(4, [a]);
  l.offline();
  assert.equal(t, null, 'no limit while lost: nothing comes');
  l.online();
  assert.ok(t);
  l.listed(4);
  assert.deepEqual([n, t], [1, null]);
  // listed again before: none leaves
  await l.leave(5, [a]);
  l.back([...l.keys(new Map()).keys()][0]);
  assert.deepEqual([l.pubs(), t], [[], null]);
});

test('#12003 the relay\'s word to the owner that asks only, and never to an older page', async () => {
  const { signList } = await import('../core/collab-editors.js');
  const owner = await newSigner(), host = collabRooms({ limits: HOST_LIMITS }), got = [];
  const s = { readyState: 1, send: d => { if (typeof d === 'string') got.push(JSON.parse(d)); }, close() {} }, o = host.welcome(s, 'owner');
  const { PROTOCOL } = await import('../core/collab-wire.js');
  o.message(JSON.stringify({ v: PROTOCOL, type: 'open', client: 1, owner: owner.pub }), false);
  const id = got[0].room, list = async k => signList(owner.key, id, k, []);
  o.message(JSON.stringify({ type: 'editors', list: await list(1) }), false);
  await sleep(40);
  assert.equal(got.length, 1, 'an older owner: nothing');
  o.message(JSON.stringify({ type: 'editors', list: await list(2), confirm: true }), false);
  await until(() => got.length === 2, 'its word');
  o.message(JSON.stringify({ type: 'editors', list: await list(2), confirm: true }), false);
  await until(() => got.length === 3, 'again for one it has');
  assert.deepEqual(got.slice(1), [{ type: 'listed', n: 2 }, { type: 'listed', n: 2 }]);
});
