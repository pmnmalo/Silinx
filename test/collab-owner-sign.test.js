// The owner's frames signed with the owner's key (#8765, core/collab-owner-sign.js): every participant holds the
// link's key, so a participant who runs the relay could seal frames of its own and send them as the owner's; a
// follower whose link has the owner's key takes an owner's frame only once the signature that follows it is the
// owner's. The rules alone (a frame and its signature, one with none, another's signature, a signature of another
// frame, a connection lost between them), then on a relay whose operator holds the link: a forged update refused, the
// follower told once, the owner's own changes still taken; a follower whose link has no owner's key (a follower of
// before) is not stopped by the signatures' frames.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import * as Y from 'yjs';
import { newKey, keyOf, seal } from '../core/collab-crypto.js';
import { newSigner, verifierOf } from '../core/collab-sign.js';
import { ownerSigned, ownerFrames, NOT_SIGNED } from '../core/collab-owner-sign.js';
import { projectDoc, publishProject, putFile, docFile } from '../core/collab-doc.js';
import { shareRoom, followRoom, KIND } from '../core/collab-client.js';
import { hostedRooms, socketPair, HOST_LIMITS } from '../core/collab-loop.js';
import { attachRelay } from '../server/collab-relay.js';
import { WebSocket } from 'ws';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, what, ms = 3000) => { const t0 = Date.now(); for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error(`timed out: ${what}`); await sleep(10); } };
const ROOM = 'AAAAAAAAAAAAAAAAAAAAAA';
const bytes = s => new TextEncoder().encode(s);

test('the rules: a frame taken once its signature is the owner\'s; none, another key\'s, another frame\'s refused; a connection lost between them forgets it', async () => {
  const { key } = await newKey();
  const owner = await newSigner(), other = await newSigner();
  const refusals = [];
  const check = () => ownerFrames({ key, room: ROOM, verifier: verifierOf(owner.pub), refused: why => refusals.push(why) });
  const sealed = text => seal(key, ROOM, KIND.update, bytes(text));
  // (the owner's frame, then its signature: held, then taken)
  let c = check();
  const [f, s] = await ownerSigned(owner.key, key, ROOM, await sealed('one'));
  assert.equal(s[0], KIND.sig);
  assert.equal(await c.take(f), null);
  assert.deepEqual(await c.take(s), f);
  assert.deepEqual(refusals, []);
  // (another key's signature: refused)
  const [f2, s2] = await ownerSigned(other.key, key, ROOM, await sealed('two'));
  assert.equal(await c.take(f2), null);
  assert.equal(await c.take(s2), null);
  assert.deepEqual(refusals, [NOT_SIGNED]);
  // (a frame with none, another after it: the first dropped, never taken, the second taken with its own: the owner's connection lost
  // between a frame and its signature, #12011; a second one with none in a row: refused)
  refusals.length = 0;
  const lone = await sealed('lone');
  const [f3, s3] = await ownerSigned(owner.key, key, ROOM, await sealed('three'));
  assert.equal(await c.take(lone), null);
  assert.equal(await c.take(f3), null);
  assert.deepEqual(refusals, []);
  assert.deepEqual(await c.take(s3), f3);
  assert.equal(await c.take(lone), null);
  assert.equal(await c.take(lone), null);
  assert.deepEqual(refusals, []);
  assert.equal(await c.take(lone), null);
  assert.deepEqual(refusals, [NOT_SIGNED]);
  c = check();
  // (the owner's signature of one frame given to another: refused; a signature alone: refused)
  refusals.length = 0;
  const [, s4] = await ownerSigned(owner.key, key, ROOM, await sealed('four'));
  assert.equal(await c.take(await sealed('five')), null);
  assert.equal(await c.take(s4), null);
  assert.equal(await c.take(s4), null);
  assert.deepEqual(refusals, [NOT_SIGNED, NOT_SIGNED]);
  // (a signature's frame that is not one: of another kind, or not sealed with the key)
  refusals.length = 0;
  const [f5] = await ownerSigned(owner.key, key, ROOM, await sealed('six'));
  assert.equal(await c.take(f5), null);
  assert.equal(await c.take(Uint8Array.of(KIND.sig, ...new Uint8Array(90))), null);
  assert.deepEqual(refusals, [NOT_SIGNED]);
  // (a connection lost between a frame and its signature: the frame forgotten, the next connection's taken)
  refusals.length = 0;
  c = check();
  const [f6] = await ownerSigned(owner.key, key, ROOM, await sealed('seven'));
  const [f7, s7] = await ownerSigned(owner.key, key, ROOM, await sealed('eight'));
  assert.equal(await c.take(f6, 'first'), null);
  assert.equal(await c.take(f7, 'second'), null);
  assert.deepEqual(await c.take(s7, 'second'), f7);
  assert.deepEqual(refusals, []);
});

test('#9350 a signature that comes first on a connection, its frame sent before: left; the next frame waits for its own; a second signature, and one after a frame of another, refused', async () => {
  const { key } = await newKey();
  const owner = await newSigner(), refusals = [];
  const c = ownerFrames({ key, room: ROOM, verifier: verifierOf(owner.pub), refused: why => refusals.push(why) });
  const pair = async text => ownerSigned(owner.key, key, ROOM, await seal(key, ROOM, KIND.update, bytes(text)));
  const [, s0] = await pair('before'), [f1, s1] = await pair('one'), [f2, s2] = await pair('two');
  for (const conn of ['first', 'second']) {
    refusals.length = 0;
    assert.equal(await c.take(s0, conn), null);
    assert.deepEqual(refusals, [], conn);
    assert.equal(await c.take(f1, conn), null);
    assert.deepEqual(await c.take(s1, conn), f1);
    assert.equal(await c.take(s1, conn), null);
    assert.deepEqual(refusals, [NOT_SIGNED], 'a second one');
    assert.equal(await c.take(s0, conn), null);
    assert.deepEqual(refusals, [NOT_SIGNED, NOT_SIGNED], 'and a third');
  }
  // (left, it gives nothing to the frame after it: that one unsigned, dropped, and refused when the next one is too, #12011)
  refusals.length = 0;
  assert.equal(await c.take(s1, 'third'), null);
  assert.equal(await c.take(f1, 'third'), null);
  assert.equal(await c.take(f2, 'third'), null);
  assert.deepEqual(refusals, []);
  assert.deepEqual(await c.take(s2, 'third'), f2);
  for (const f of [f1, f2, f1]) assert.equal(await c.take(f, 'third'), null);
  assert.deepEqual(refusals, [NOT_SIGNED]);
});

test('#9350 a follower who joins between an owner\'s frame and its signature: in, with the project and the owner\'s next change, 10 times', async () => {
  const h = hostedRooms({ limits: { ...HOST_LIMITS, grace: 2000 } });
  let hold = false, held = [];
  const Owner = function Owner(...a) {
    const s = new h.owner(...a), send = s.send.bind(s);
    s.send = d => { if (hold && typeof d !== 'string' && (held.length || new Uint8Array(d)[0] === KIND.sig)) held.push(d); else send(d); };
    s.letGo = () => { hold = false; for (const d of held.splice(0)) send(d); };
    Owner.last = s;
    return s;
  };
  const Follower = function Follower() { const { client, room } = socketPair(); h.follower(room); return client; };
  const doc = projectDoc();
  publishProject(doc, { project: { name: 'p', top: 'top', files: [{ path: 'src/top.vhd', lang: 'vhdl' }], fileTree: ['src/top.vhd'] }, files: { 'src/top.vhd': '-- 0\n' }, owner: 'Ana' });
  const owner = await shareRoom({ url: 'silinx-host:', doc, user: { name: 'Ana' }, editors: true, WebSocket: Owner });
  try {
    for (let i = 1; i <= 10; i++) {
      const errors = [];
      hold = true;
      putFile(doc, 'src/top.vhd', `-- ${i}\n`);
      await until(() => held.length, 'the signature on its way');
      const joining = followRoom({ url: 'silinx-host:', room: owner.room, key: owner.key, owner: owner.ownerKey, user: { name: 'Eva' }, WebSocket: Follower, onEvent: e => { if (e.type === 'error') errors.push(e.message); } });
      const fol = await joining;
      Owner.last.letGo();
      await fol.ready;
      await until(() => docFile(fol.doc, 'src/top.vhd') === `-- ${i}\n`, 'the project');
      putFile(doc, 'src/top.vhd', `-- ${i}, then\n`);
      await until(() => docFile(fol.doc, 'src/top.vhd') === `-- ${i}, then\n`, 'the next change');
      assert.deepEqual(errors, []);
      await fol.close();
    }
  } finally { await owner.close(); }
});

test('a relay\'s operator who holds the link: its update sent as the owner\'s refused, the follower told once; the owner\'s own changes still taken; a follower whose link has no owner\'s key not stopped', async () => {
  const s = http.createServer();
  const relay = attachRelay(s);
  await new Promise(r => s.listen(0, '127.0.0.1', r));
  const at = role => `ws://127.0.0.1:${s.address().port}/api/collab/${role}`;
  const doc = projectDoc();
  publishProject(doc, { project: { name: 'p', top: 'top', files: [{ path: 'src/top.vhd', lang: 'vhdl' }], fileTree: ['src/top.vhd'] }, files: { 'src/top.vhd': 'entity top is end;\n' }, owner: 'Ana' });
  const owner = await shareRoom({ url: at('share'), doc, user: { name: 'Ana' }, editors: true, WebSocket });
  const errors = [];
  const fol = await followRoom({ url: at('follow'), room: owner.room, key: owner.key, owner: owner.ownerKey, user: { name: 'Eva' }, WebSocket, onEvent: e => { if (e.type === 'error') errors.push(e.message); } });
  await fol.ready;
  const old = await followRoom({ url: at('follow'), room: owner.room, key: owner.key, user: { name: 'Rui' }, WebSocket });
  await old.ready;
  try {
    // (the operator's own update, made on a copy of the project and sealed with the link's key, given to the follower
    // as the room gives the owner's; then the same with a signature of a key of its own)
    const copy = new Y.Doc();
    Y.applyUpdate(copy, Y.encodeStateAsUpdate(fol.doc));
    const sv = Y.encodeStateVector(copy);
    putFile(copy, 'src/top.vhd', 'entity forged is end;\n');
    const forged = await seal(await keyOf(owner.key), owner.room, KIND.update, Y.encodeStateAsUpdate(copy, sv));
    const theirs = await newSigner();
    const socket = [...relay.rooms.get(owner.room).followers.entries()].find(([, client]) => client === fol.doc.clientID)[0];
    socket.send(forged, { binary: true });
    for (const x of await ownerSigned(theirs.key, await keyOf(owner.key), owner.room, forged)) socket.send(x, { binary: true });
    await until(() => errors.length, 'the refusal');
    await sleep(100);
    assert.equal(docFile(fol.doc, 'src/top.vhd'), 'entity top is end;\n');
    assert.deepEqual(errors, ['a frame of this shared project\'s owner came without its signature (an older Silinx\'s, or changed on the way): it is not taken']);
    // (the owner's change: taken by both)
    putFile(doc, 'src/top.vhd', 'entity top is end; -- 2\n');
    await until(() => docFile(fol.doc, 'src/top.vhd') === 'entity top is end; -- 2\n', 'the owner\'s change');
    await until(() => docFile(old.doc, 'src/top.vhd') === 'entity top is end; -- 2\n', 'the owner\'s change, at the follower of before');
    assert.equal(errors.length, 1);
    assert.equal(fol.closed(), false);
  } finally {
    await old.close();
    await fol.close();
    await owner.close();
    relay.close?.();
    s.closeAllConnections?.();
    await new Promise(r => s.close(r));
  }
});
