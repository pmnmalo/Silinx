// A follower's join answered once it shows the link's key (core/collab-join-proof.js): the owner's challenge, sealed
// for that follower, put in its presence; a join with the room's id alone gets no project and is dropped once its time
// is past (the room closes it, said); a follower with the link gets the project as before. The joins' record alone,
// then a room the owner's page hosts (core/collab-loop.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { joinProofs, challengeOf } from '../core/collab-join-proof.js';
import { hostedRooms, socketPair } from '../core/collab-loop.js';
import { shareRoom, followRoom, KIND, PROTOCOL } from '../core/collab-client.js';
import { NOT_PROVEN } from '../core/collab-wire.js';
import { projectDoc, publishProject, docFile } from '../core/collab-doc.js';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, what, ms = 5000) => { const t0 = Date.now(); for (;;) { if (await fn()) return; if (Date.now() - t0 > ms) throw new Error(`timed out: ${what}`); await sleep(5); } };

test('joinProofs: a join answered only by its own challenge, once; dropped when none comes in time; a leave forgets it', async () => {
  const sent = [], admitted = [], dropped = [];
  const p = joinProofs({ challenge: (c, client, nonce) => sent.push([client, nonce]), admit: (c, client) => admitted.push(client), drop: (c, client) => dropped.push(client), wait: 60 });
  p.join(1, 'c1');
  p.join(2, 'c2');
  const [[, n1], [, n2]] = sent;
  assert.match(n1, /^[\w-]{22}$/);
  assert.notEqual(n1, n2);
  assert.equal(p.seen(1, n2), false, 'another\'s challenge');
  assert.equal(p.seen(1, undefined), false);
  assert.equal(p.seen(3, n1), false, 'no join');
  assert.equal(p.seen(1, n1), true);
  assert.equal(p.seen(1, n1), false, 'once');
  assert.deepEqual(admitted, [1]);
  p.join(4, 'c4');
  p.leave(4);
  await sleep(120);
  assert.deepEqual(dropped, [2], 'the one that showed nothing; not the one that left');
  p.join(5, 'c5');
  p.stop();
  await sleep(100);
  assert.deepEqual(dropped, [2]);
  assert.equal(challengeOf({ type: 'challenge', nonce: n1 }), n1);
  for (const m of [null, {}, { type: 'challenge' }, { type: 'challenge', nonce: 'short' }, { type: 'role', nonce: n1 }, { type: 'challenge', nonce: 'x'.repeat(65) }]) assert.equal(challengeOf(m), null);
});

test('a room: a join with the id alone gets no project and is dropped, said; a follower with the link gets it', async () => {
  const h = hostedRooms();
  const doc = projectDoc();
  publishProject(doc, { project: { name: 'p', files: [{ path: 'a.vhd', lang: 'vhdl' }], fileTree: ['a.vhd'] }, files: { 'a.vhd': '-- a\n' }, owner: 'Ana' });
  const owner = await shareRoom({ url: 'silinx-host:', doc, user: { name: 'Ana' }, editors: true, WebSocket: h.owner, reconnect: false, proofWait: 300 });
  try {
    // with the room's id alone: joined, then nothing of the project, then closed with the reason
    const { client, room } = socketPair();
    h.follower(room);
    const got = [];
    let closed = null;
    client.addEventListener('message', e => got.push(typeof e.data === 'string' ? JSON.parse(e.data) : new Uint8Array(e.data)[0]));
    client.addEventListener('close', e => { closed = e.code; });
    await new Promise(r => client.addEventListener('open', r));
    client.send(JSON.stringify({ type: 'join', v: PROTOCOL, room: owner.room, client: 77 }));
    await until(() => closed !== null, 'the keyless join dropped');
    assert.equal(closed, 1008);
    assert.ok(!got.includes(KIND.update), 'no project sent');
    assert.deepEqual(got.filter(m => typeof m === 'object').map(m => m.type), ['joined', 'error']);
    assert.equal(got.find(m => m.type === 'error').message, NOT_PROVEN);
    // with the link: the project
    const S = function S() { const p = socketPair(); h.follower(p.room); return p.client; };
    const f = await followRoom({ url: 'silinx-host:', room: owner.room, key: owner.key, owner: owner.ownerKey, user: { name: 'Rui' }, WebSocket: S, reconnect: false });
    await f.ready;
    assert.equal(docFile(f.doc, 'a.vhd'), '-- a\n');
    await sleep(400);
    assert.equal(f.closed(), false, 'not dropped');
    await f.close();
  } finally { await owner.close(); }
});
