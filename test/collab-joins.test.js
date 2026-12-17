// The owner's answers to joins paced (#6933, core/collab-joins.js): a bucket of bytes (a burst, then the rate; a document
// larger than the burst sent too), each client answered a few times in a window, a join that waits answered later on the
// connection it came on last, once, dropped when its client leaves; and in a share (core/collab-client.js shareRoom,
// over the room a page hosts, core/collab-loop.js): many joins of a room's id, the owner's whole-document answers
// bounded; a follower's join and its reconnect still answered, the document whole.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { joinPacer, JOIN_LIMITS } from '../core/collab-joins.js';
import { socketPair, hostedRooms } from '../core/collab-loop.js';
import { shareRoom, followRoom, PROTOCOL } from '../core/collab-client.js';
import { projectDoc, publishProject, putFile, docFile } from '../core/collab-doc.js';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, what, ms = 4000) => { const t0 = Date.now(); for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error(`timed out: ${what}`); await sleep(5); } };
const live = [];
after(async () => { for (const p of live) await p.close().catch(() => {}); });

test('the joins\' limits: 32 MB at once, then 256 KB a second; a client 3 times in 10 s; 256 waiting at most', () => {
  assert.deepEqual(JOIN_LIMITS, { burst: 32 << 20, rate: 256 << 10, each: 3, again: 10_000, waiting: 256 });
});

test('a burst answered at once, the rest at the rate, in their order; a second join of a waiting client one answer, on its last connection; a client gone dropped', async () => {
  const sent = [];
  const p = joinPacer(async (c, client) => { sent.push([client, c]); return 400; }, { limits: { burst: 1000, rate: 4000 } });
  for (const k of [1, 2, 3, 4, 5, 6]) p.join(k, 'a');
  await sleep(0);
  // (1000 bytes: three answers of 400 before the bucket is empty)
  assert.deepEqual(sent.map(([k]) => k), [1, 2, 3]);
  assert.deepEqual(p.waiting(), [4, 5, 6]);
  p.join(5, 'b');   // (again, on another connection: one answer, on that one)
  p.leave(6);
  await until(() => sent.length === 5, 'the rest at the rate');
  assert.deepEqual(sent.slice(3), [[4, 'a'], [5, 'b']]);
  await sleep(150);
  assert.equal(sent.length, 5);
  assert.deepEqual(p.waiting(), []);
  p.stop();
  p.join(7, 'a');
  await sleep(20);
  assert.equal(sent.length, 5);
});

test('a document larger than the burst is sent too, then nothing until the bucket is past empty again', async () => {
  const sent = [];
  const p = joinPacer(async (c, client) => { sent.push(client); return 5000; }, { limits: { burst: 1000, rate: 20_000 } });
  await p.join(1, 'a');
  p.join(2, 'a');
  assert.deepEqual(sent, [1]);
  await until(() => sent.length === 2, 'after 4000 bytes at 20000 a second');
  p.stop();
});

test('one client answered `each` times in `again` ms, then once its oldest answer is out of it; another client meanwhile', async () => {
  let t = 0;
  const sent = [];
  const p = joinPacer(async (c, client) => { sent.push(client); return 1; }, { limits: { each: 2, again: 1000 }, now: () => t });
  await p.join(1, 'a');
  await p.join(1, 'a');
  await p.join(1, 'a');
  await p.join(2, 'a');
  assert.deepEqual(sent, [1, 1, 2]);
  assert.deepEqual(p.waiting(), [1]);
  t = 1000;
  await until(() => sent.length === 4, 'the third answer, past the window');
  assert.deepEqual(sent, [1, 1, 2, 1]);
  p.stop();
});

test('a failed answer counts nothing and stops no other', async () => {
  const sent = [];
  const p = joinPacer(async (c, client) => { if (client === 1) throw new Error('lost'); sent.push(client); return 1; });
  await p.join(1, 'a');
  await p.join(2, 'a');
  assert.deepEqual(sent, [2]);
  p.stop();
});

// a share with a large file: the owner's frames of more than BIG bytes (its whole-document answers) counted
const BIG = 100_000;
async function share(joins) {
  const h = hostedRooms();
  const doc = projectDoc();
  publishProject(doc, { project: { name: 'p', top: 'top', files: [{ path: 'src/top.vhd', lang: 'vhdl' }], fileTree: ['src/top.vhd', 'doc/big.txt'] }, files: { 'src/top.vhd': 'entity top is end;\n', 'doc/big.txt': 'x'.repeat(150_000) }, owner: 'Ana' });
  const counted = { n: 0 };
  const Owner = function OwnerSocket(...a) { const ws = new h.owner(...a); const send = ws.send.bind(ws); ws.send = d => { if (typeof d !== 'string' && d.byteLength > BIG) counted.n++; return send(d); }; return ws; };
  const owner = await shareRoom({ url: 'silinx-host:', doc, user: { name: 'Ana' }, WebSocket: Owner, joins });
  live.push(owner);
  return { h, doc, owner, counted };
}
// a socket that joins with a room's id alone (no key: it reads nothing), as many as asked
const raw = (h, room, client) => new Promise(resolve => {
  const { client: ws, room: end } = socketPair();
  h.follower(end);
  ws.addEventListener('open', () => { ws.send(JSON.stringify({ v: PROTOCOL, type: 'join', room, client })); resolve(ws); });
});

test('#6933 many joins of a room\'s id alone: no whole-document answer (each must show the link\'s key first); joins with the link paced; a follower then joins, and reconnects, answered whole', async () => {
  const { h, doc, owner, counted } = await share({ burst: 250_000, rate: 100_000 });
  const ws = [];
  for (let i = 0; i < 20; i++) ws.push(await raw(h, owner.room, 1000 + i));
  await sleep(150);
  try { assert.equal(counted.n, 0, `${counted.n} whole-document answers to joins with no key`); } finally { for (const w of ws) w.close(); }
  await until(() => h.rooms.get(owner.room).followers.size === 0, 'the joiners gone');
  // joins with the link (core/collab-join-proof.js): paced, 250 KB at once, two answers of 150 KB, one more at most in
  // 150 ms at 100 KB a second
  const socket = function FollowerSocket() { const { client, room } = socketPair(); h.follower(room); return client; };
  const keyed = await Promise.all(Array.from({ length: 6 }, (_, i) => followRoom({ url: 'silinx-host:', room: owner.room, key: owner.key, owner: owner.ownerKey, user: { name: `F${i}` }, WebSocket: socket, reconnect: false })));
  await until(() => counted.n >= 2, 'the first answers');
  await sleep(150);
  try { assert.ok(counted.n >= 2 && counted.n <= 3, `${counted.n} whole-document answers`); } finally { for (const k of keyed) await k.close(); }
  await until(() => h.rooms.get(owner.room).followers.size === 0, 'the joiners gone');
  // a follower with the link: answered once the bucket has room, the document whole
  const ends = [];
  const f = await followRoom({ url: 'silinx-host:', room: owner.room, key: owner.key, owner: owner.ownerKey, user: { name: 'Rui' }, WebSocket: function FollowerSocket() { const { client, room } = socketPair(); ends.push(h.follower(room)); return client; }, reconnect: { delays: [5, 10, 20], for: 4000 } });
  live.push(f);
  await f.ready;
  assert.equal(docFile(f.doc, 'doc/big.txt').length, 150_000);
  // its connection lost and made again: answered again, what changed meanwhile with it
  ends.at(-1).close();
  putFile(doc, 'src/top.vhd', 'entity top is port (a : in bit); end;\n');
  await until(() => f.connected() && docFile(f.doc, 'src/top.vhd') === 'entity top is port (a : in bit); end;\n', 'the reconnect answered');
  assert.equal(ends.length, 2);
});
