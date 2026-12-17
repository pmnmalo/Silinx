// A room's editors' last counters kept across what makes the room again (core/collab-sign.js editsSeen's kept(),
// core/collab-room.js seen / keepSeen): a frame passed before goes no further after a Cloudflare object's sleep
// (test/relay-cloudflare.test.js) or the owner's page that hosts the room loaded again (core/collab-loop.js
// hostedRooms' seen, kept in the owner's record, core/collab-resume.js). The filter, the rooms' wiring, the record.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { editsSeen } from '../core/collab-sign.js';
import { collabRooms } from '../core/collab-room.js';
import { hostedRooms } from '../core/collab-loop.js';
import { PROTOCOL } from '../core/collab-wire.js';
import { ownerRecord, readRecord } from '../core/collab-resume.js';

// an edit frame's header: its kind, the session's 8 bytes, its counter (then the rest of its IV)
const frame = (session, n) => { const f = new Uint8Array(1 + 12 + 4); f[0] = 3; f.fill(session, 1, 9); new DataView(f.buffer).setUint32(9, n); return f; };

test('editsSeen: its last counters given out and taken back; a frame passed before refused after, the next taken; broken entries left out', () => {
  const fresh = editsSeen();
  assert.equal(fresh(frame(1, 1)), true);
  assert.equal(fresh(frame(1, 2)), true);
  assert.equal(fresh(frame(2, 7)), true);
  const kept = fresh.kept();
  assert.equal(kept.length, 2);
  const again = editsSeen(1024, JSON.parse(JSON.stringify(kept)));
  for (const [s, n] of [[1, 1], [1, 2], [2, 7], [2, 3]]) assert.equal(again(frame(s, n)), false, `${s}:${n} replayed`);
  assert.equal(again(frame(1, 3)), true);
  assert.equal(again(frame(3, 1)), true);
  // (what is not a counter is left out; the most recent `sessions` kept)
  assert.deepEqual(editsSeen(1024, [['a', 1], ['b', 'x'], null, [2, 3], 'c']).kept(), [['a', 1]]);
  assert.deepEqual(editsSeen(2, [['a', 1], ['b', 2], ['c', 3]]).kept(), [['b', 2], ['c', 3]]);
  assert.deepEqual(editsSeen(1024, 'nothing').kept(), []);
});

test('collabRooms: a room opened again with its counters before (seen) starts from them; keepSeen told null when it ends', () => {
  const R = 'R'.repeat(22), told = [];
  const kept = [['AAAAAAAAAAA', 4]];
  const host = collabRooms({ newRoom: () => R, seen: new Map([[R, kept]]), keepSeen: (room, k) => told.push([room, k]) });
  const ws = { readyState: 1, send() {}, close() {} };
  host.welcome(ws, 'owner').message(JSON.stringify({ type: 'open', v: PROTOCOL, client: 5 }), false);
  assert.deepEqual(host.rooms.get(R).seen.kept(), kept);
  host.closeRoom(R, 'ended');
  assert.deepEqual(told, [[R, null]]);
  // (opened again after it ended: nothing kept)
  host.welcome(ws, 'owner').message(JSON.stringify({ type: 'open', v: PROTOCOL, client: 5 }), false);
  assert.deepEqual(host.rooms.get(R).seen.kept(), []);
});

test('hostedRooms: the counters it was given, given back until an edit changes them; none with no room id', () => {
  const R = 'S'.repeat(22), kept = [['BBBBBBBBBBB', 9]];
  const h = hostedRooms({ room: R, seen: kept });
  assert.deepEqual(h.seen(), kept);
  assert.equal(hostedRooms({ seen: kept }).seen(), null);
  assert.equal(hostedRooms({ room: R }).seen(), null);
});

test('the owner\'s record keeps a hosted room\'s counters; a record with broken ones not resumed', () => {
  const session = { client: 7, doc: new Uint8Array([0, 0]), key: 'k'.repeat(43), room: 'R'.repeat(22), resume: null, clock: 0, sign: null };
  const base = { project: 'p', name: 'Ana', via: 'host', session };
  const seen = [['AAAAAAAAAAA', 4], ['BBBBBBBBBBB', 0]];
  const ok = readRecord(ownerRecord({ ...base, seen }));
  assert.ok(ok, 'read back');
  assert.deepEqual(ok.seen, seen);
  assert.equal(readRecord(ownerRecord(base)).seen, undefined);
  for (const bad of [[['x'.repeat(17), 1]], [['a', -1]], [['a', 1.5]], 'x', Array.from({ length: 1025 }, (_, i) => [`s${i}`, i])]) {
    assert.equal(readRecord(JSON.stringify({ ...JSON.parse(ownerRecord(base)), seen: bad })), null, JSON.stringify(bad).slice(0, 40));
  }
});
