// A change of a shared project without its deletions (#12001, core/collab-update.js): against Yjs's own reading of both, what each adds the
// same and nothing deleted; a document given it has all the change adds, and all it had.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as Y from 'yjs';
import { withoutDeletions } from '../core/collab-update.js';

const cut = bytes => withoutDeletions(bytes, Y.decodeUpdate(bytes).ds);
const structs = bytes => Y.decodeUpdate(bytes).structs.map(s => [s.constructor.name, s.id.client, s.id.clock, s.length, s.content?.constructor.name, s.content?.str ?? null]);
function same(bytes, name) {
  const out = cut(bytes);
  assert.deepEqual(structs(out), structs(bytes), name);
  assert.equal(Y.decodeUpdate(out).ds.clients.size, 0, name);
  assert.deepEqual(cut(out), out, name);
  return out;
}
// (a generator of its own, the same at each run)
const random = seed => () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };

test('an update with no deletions is the same; one with only deletions adds nothing; one of an empty document', () => {
  const doc = new Y.Doc(), got = [];
  doc.on('update', u => got.push(u));
  const t = doc.getText('t');
  t.insert(0, 'abc'); t.delete(1, 1);
  assert.deepEqual(same(got[0], 'added'), got[0]);
  assert.equal(Y.decodeUpdate(got[1]).ds.clients.size, 1);
  assert.deepEqual([...same(got[1], 'deleted')], [0, 0]);
  assert.deepEqual([...same(Y.encodeStateAsUpdate(new Y.Doc()), 'empty')], [0, 0]);
});

test('updates with many deletions, of one client and of several, one change and all of a document: only what is added is left', () => {
  for (const clients of [1, 2, 5]) for (let seed = 1; seed <= 20; seed++) {
    const r = random(seed * 7919 + clients), docs = Array.from({ length: clients }, (_, i) => { const d = new Y.Doc(); d.clientID = [1, 127, 128, 300000, 4294967295][i]; return d; });
    const all = [];
    for (const d of docs) d.on('update', (u, origin) => { if (origin !== 'other') all.push(u); });
    for (let n = 0; n < 60; n++) {
      const d = docs[Math.floor(r() * clients)], t = d.getText('t'), m = d.getMap('m');
      d.transact(() => {
        if (r() < 0.4 && t.length > 3) t.delete(Math.floor(r() * (t.length - 3)), 1 + Math.floor(r() * 3));
        if (r() < 0.6) t.insert(Math.floor(r() * (t.length + 1)), ['x', 'line\n', 'é', '🌂', 'a'.repeat(200)][Math.floor(r() * 5)]);
        if (r() < 0.2) m.set(`k${n % 4}`, new Y.Text('in it')); else if (r() < 0.2) m.delete(`k${n % 4}`);
      });
      if (r() < 0.2) for (const e of docs) if (e !== d) Y.applyUpdate(e, Y.encodeStateAsUpdate(d, Y.encodeStateVector(e)), 'other');
    }
    for (const u of all) same(u, `${clients}, ${seed}`);
    const whole = Y.mergeUpdates(all), out = same(whole, `${clients}, ${seed}, merged`);
    assert.ok(Y.decodeUpdate(whole).ds.clients.size >= 1);
    same(Y.encodeStateAsUpdate(docs[0]), `${clients}, ${seed}, whole`);
    // (given to a document: all it adds, nothing taken off what was there)
    const to = new Y.Doc(); Y.applyUpdate(to, out);
    assert.deepEqual(Y.decodeStateVector(Y.encodeStateVector(to)), Y.decodeStateVector(Y.encodeStateVectorFromUpdate(whole)));
    assert.ok(to.getText('t').length >= docs[0].getText('t').length);
  }
});

test('deletions not written as Yjs writes them (an editor\'s of another program): the update as it came', () => {
  const doc = new Y.Doc(), got = [];
  doc.getText('t').insert(0, 'abc');
  doc.on('update', u => got.push(u));
  doc.getText('t').delete(1, 1);
  const u = got[0], odd = new Uint8Array([...u.subarray(0, -1), u.at(-1) | 0x80, 0]);   // (its last number in two bytes)
  assert.deepEqual([...Y.decodeUpdate(odd).ds.clients.values()], [...Y.decodeUpdate(u).ds.clients.values()]);
  assert.equal(cut(odd), odd);
});
