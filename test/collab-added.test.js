// A running process's console sent as the lines added (#10139): what is added to a `runs` value and put back
// (core/collab-runs.js runsAdded, runsWith), the frames of both sides (core/collab-added.js), then real rooms on Silinx's
// relay (core/collab-client.js): a second's frame small, one who joins or comes back has the whole console, a frame lost
// is asked for and never shown as a whole console, the limits, a follower or an owner of an earlier Silinx.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { WebSocket } from 'ws';
import { closable } from './server-close.js';
import { attachRelay } from '../server/collab-relay.js';
import { activityBytes, activityOf, activityStore } from '../core/collab-activity.js';
import { activityOut, activityIn, addedFollowers, ASK_AGAIN } from '../core/collab-added.js';
import { RUN_LIMITS, followedRuns, runsActivity, runsAdded, runsWith } from '../core/collab-runs.js';
import { projectDoc, publishProject } from '../core/collab-doc.js';
import { shareRoom, followRoom, KIND } from '../core/collab-client.js';
import { unseal, keyOf } from '../core/collab-crypto.js';
import { relayUrl } from '../core/collab-link.js';
import { noTimersLeft } from './timers-left.js';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, what, ms = 8000) => { const t0 = Date.now(); for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error(`timed out: ${what}`); await sleep(10); } };
const line = i => [`line ${i}`, i % 7 ? '' : 'warn', 'yosys', 1_766_500_000_000 + i];
const lines = (a, b) => Array.from({ length: b - a }, (_, i) => line(a + i));
// a run's value as the page makes it: the lines a to b, `from` past those it dropped (web/js/collab-runs.js)
const run = (a, b, o = {}) => { const v = runsActivity({ id: 1, status: { synth: 'running' }, lines: lines(a, b), ...o }); v.from += a; return v; };
const wire = v => JSON.parse(JSON.stringify(v));

test('what is added: the lines past the last value\'s, its first ones gone past the limit, the summary only when it changed; put back, the same value', () => {
  const sum = { available: true, slices: 7 };
  const cases = [
    [run(0, 0), run(0, 3)], [run(0, 5), run(0, 9)], [run(0, 5), run(0, 5, { status: { synth: 'ok' } })],
    [run(0, 1000), run(0, 1020)], [run(0, 2000), run(1500, 2600)], [run(0, 1000), run(1000, 1010)],
    [run(0, 5), run(0, 6, { summary: sum })], [run(0, 5, { summary: sum }), run(0, 6, { summary: sum })], [run(0, 5, { summary: sum }), run(0, 6)],
  ].filter(([a, b]) => b.from <= a.from + a.lines.length);
  assert.equal(cases.length, 9);
  for (const [a, b] of cases) {
    const add = wire(runsAdded(a, b));
    assert.equal(add.lines.length, b.from + b.lines.length - a.from - a.lines.length);
    assert.deepEqual(runsWith(wire(a), add), b);
  }
  assert.equal('summary' in runsAdded(run(0, 5, { summary: sum }), run(0, 6, { summary: sum })), false);
  assert.deepEqual(runsAdded(run(0, 5), run(0, 6, { summary: sum })).summary, sum);
  assert.equal(runsAdded(run(0, 5, { summary: sum }), run(0, 6)).summary, null, 'gone: said');
  // (the bytes' limit too: long lines, the first ones gone)
  const long = n => runsActivity({ id: 1, lines: Array.from({ length: n }, (_, i) => [`${i} ${'é'.repeat(900)}`, '', 'app']) });
  const a = long(200), b = long(210);
  assert.ok(a.from > 0 && b.from > a.from);
  assert.deepEqual(runsWith(wire(a), wire(runsAdded(a, b))), b);
});

test('sent whole: another run, a line changed, fewer lines, none in common', () => {
  const a = run(0, 10), other = run(0, 12);
  other.lines[4] = ['another', '', 'app'];
  for (const b of [run(0, 12, { id: 2 }), other, run(0, 8), run(11, 20)]) assert.equal(runsAdded(a, b), null);
});

test('a follower adds only what follows exactly, within the limits: a line lost, repeated or not a line, another run, more than a console', () => {
  const a = run(0, 10), good = wire(runsAdded(a, run(0, 12)));
  assert.deepEqual(runsWith(a, good), run(0, 12));
  const bad = { ...good };
  for (const [what, x] of Object.entries({ lost: { at: 11 }, repeated: { at: 9 }, 'no place': { at: undefined }, 'another run': { id: 2 }, 'not lines': { lines: 'x' }, 'one not a line': { lines: [['ok'], 7] },
    'from behind': { from: -1 }, 'from past them': { from: 11 }, 'from no number': { from: '0' } })) assert.equal(runsWith(a, { ...bad, ...x }), null, what);
  for (const x of [null, 1, 'x', []]) assert.equal(runsWith(a, x), null);
  assert.equal(runsWith(null, good), null);
  // (an owner that never drops the first lines: refused past the limits, never kept growing)
  const full = run(0, RUN_LIMITS.lines);
  assert.equal(runsWith(full, { id: 1, status: {}, from: 0, at: RUN_LIMITS.lines, lines: [['more']] }), null);
  const heavy = { id: 1, status: {}, from: 0, lines: Array.from({ length: 200 }, () => ['x'.repeat(1000), '', 'app']) };
  assert.equal(runsWith(heavy, { id: 1, status: {}, from: 0, at: 200, lines: Array.from({ length: 200 }, () => ['x'.repeat(1000)]) }), null);
  // (what is taken is checked as a whole value's: a line cut, a state and a class that are none left out)
  assert.deepEqual(runsWith(a, { ...good, status: { synth: 'ok', x: 'no', 'B!': 'ok' }, lines: [['y'.repeat(2000), 'evil', 7]] }).lines.at(-1), followedRuns({ id: 1, lines: [['y'.repeat(2000), 'evil', 7]] }).lines[0]);
});

test('the frames: whole at first, then what is added; read by an earlier Silinx as none; a frame missing asked for, once a while; what is there already left out', () => {
  const out = activityStore(), owner = activityOut(out, { start: 41 });
  let clock = 0, asks = 0;
  const store = activityStore(), fol = activityIn(store, { ask: () => { asks++; }, now: () => clock });
  const one = owner.publish('runs', run(0, 500)), two = owner.publish('runs', run(0, 510)), three = owner.publish('runs', run(0, 520)), four = owner.publish('runs', run(0, 530));
  assert.equal(owner.publish('runs', run(0, 530)), null, 'unchanged');
  assert.deepEqual([activityOf(one).n, activityOf(two).n, 'v' in activityOf(one), 'v' in activityOf(two)], [42, 43, true, false]);
  assert.ok(two.length < one.length / 20, `${two.length} of ${one.length} bytes`);
  // (before the whole value: nothing to add to, and nothing asked: a join's answer is on its way)
  assert.equal(fol.take(two), null);
  assert.equal(asks, 0);
  assert.equal(fol.take(one), 'runs');
  assert.equal(fol.take(two), 'runs');
  assert.deepEqual(store.get('runs'), run(0, 510));
  assert.equal(fol.take(two), null, 'again');
  // (the third lost: the fourth is not added, the console stays as it was)
  assert.equal(fol.take(four), null);
  assert.deepEqual([store.get('runs').lines.length, asks], [510, 1]);
  assert.equal(fol.take(three), null, 'late: the whole one is waited for');
  clock = ASK_AGAIN;
  fol.take(four);
  assert.equal(asks, 2, 'no answer: asked again');
  assert.equal(fol.take(owner.whole('runs')), 'runs');
  assert.deepEqual(store.get('runs'), run(0, 530));
  // (a join's answer made after a value was published, that value's frame behind it)
  const five = owner.publish('runs', run(0, 540));
  fol.take(owner.whole('runs'));
  assert.equal(fol.take(five), null);
  assert.equal(fol.take(owner.publish('runs', run(0, 550))), 'runs');
  assert.deepEqual([store.get('runs').lines.length, asks], [550, 2]);
  // (its connection made again: what is added waits for the whole one, unasked)
  fol.reset();
  assert.equal(fol.take(owner.publish('runs', run(0, 560))), null);
  assert.equal(asks, 2);
  // (another channel, and whole values asked for: as before)
  assert.deepEqual(activityOf(owner.publish('ui', 'abc')), { ch: 'ui', v: 'abc' });
  assert.ok('v' in activityOf(owner.publish('runs', run(0, 570), true)));
  // (untrusted: another channel's added, no number, a number that is none)
  assert.equal(fol.take(activityBytes('ui', 'x', { n: 1, added: true })), null);
  const t = s => new TextEncoder().encode(s);
  for (const s of ['{"ch":"runs","add":{}}', '{"ch":"runs","add":{},"n":-1}', '{"ch":"runs","add":{},"n":"1"}']) assert.equal(activityOf(t(s)), null, s);
});

test('the followers of the owner: one that does not say it adds is of an earlier Silinx until it leaves; one that asks, once each time', () => {
  const f = addedFollowers();
  assert.deepEqual([f.seen(1, { adds: true }), f.older()], [false, false]);
  f.seen(2, { role: 'follower' });
  f.seen(2, undefined);   // (its presence timed out: it is still there)
  assert.equal(f.older(), true);
  f.leave(2);
  assert.equal(f.older(), false);
  assert.deepEqual([f.seen(1, { adds: true, behind: 5 }), f.seen(1, { adds: true, behind: 5 }), f.seen(1, { adds: true, behind: 6 }), f.seen(1, { adds: true, behind: 'x' })], [true, false, true, false]);
});

// ---- over a relay

let srv, base, closeSrv;
before(async () => {
  srv = http.createServer();
  attachRelay(srv);
  closeSrv = closable(srv);
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${srv.address().port}/`;
});
// (every follower closed before the relay: the last test's would try the relay that is gone again, for five minutes, #11478)
const followers = [];
after(async () => { await Promise.all(followers.map(f => f.close())); await closeSrv(); await noTimersLeft(); });
async function share(o = {}) {
  const doc = projectDoc();
  publishProject(doc, { project: { name: 'p', top: 'top', files: [], fileTree: ['a.vhd'] }, files: { 'a.vhd': '-- a\n' }, owner: 'Ana' });
  return shareRoom({ url: relayUrl(base, 'share'), doc, user: { name: 'Ana' }, WebSocket, editors: true, ...o });
}
// a follower whose activity frames are seen (`frames`: { ch, v | add, n }, its size) and may be lost on the way (`lose(a)`)
async function follow(owner, { lose = () => false, ...o } = {}) {
  const frames = [], key = await keyOf(owner.key), events = [];
  let sock = null;
  class Spy extends WebSocket {
    constructor(...a) { super(...a); sock = this; }
    addEventListener(type, fn, opts) {
      if (type !== 'message') { super.addEventListener(type, fn, opts); return; }
      let chain = Promise.resolve(), drop = false;
      super.addEventListener('message', ev => { chain = chain.then(async () => {
        if (typeof ev.data !== 'string') {
          const m = await unseal(key, owner.room, new Uint8Array(ev.data)).catch(() => null);
          // (a frame lost goes with its signature, the frame after it)
          if (drop) { drop = false; return; }
          const a = m?.kind === KIND.activity ? activityOf(m.bytes) : null;
          if (a && lose(a)) { drop = true; return; }
          if (a) frames.push({ ...a, size: ev.data.byteLength });
        }
        fn(ev);
      }); }, opts);
    }
  }
  const f = await followRoom({ url: relayUrl(base, 'follow'), room: owner.room, key: owner.key, owner: owner.ownerKey, user: { name: 'Rui' }, WebSocket: Spy, onEvent: e => events.push(e.type === 'activity' ? e.ch : e.type), ...o });
  followers.push(f);
  await f.ready;
  return { f, frames, events, runs: () => f.activity('runs'), cut: () => sock.terminate() };
}
const ends = (x, n) => until(() => x.runs()?.lines.length && x.runs().from + x.runs().lines.length === n, `the console to line ${n} (${x.runs()?.from} + ${x.runs()?.lines.length})`);

test('a run followed: only the lines added go; one who joins has the whole console, then the same lines; each a change of the channel', async () => {
  const owner = await share(), a = await follow(owner);
  for (let n = 1000; n <= 1100; n += 20) owner.publish('runs', run(0, n));
  await ends(a, 1100);
  assert.deepEqual(a.runs(), run(0, 1100));
  assert.deepEqual(a.frames.map(f => 'v' in f), [true, false, false, false, false, false]);
  assert.ok(a.frames.slice(1).every(f => f.size < a.frames[0].size / 20), JSON.stringify(a.frames.map(f => f.size)));
  assert.equal(a.events.filter(e => e === 'runs').length, 6);
  const b = await follow(owner);
  await ends(b, 1100);
  assert.deepEqual([b.frames.length, 'v' in b.frames[0], b.runs()], [1, true, run(0, 1100)]);
  owner.publish('runs', run(0, 1105, { status: { synth: 'ok' }, summary: { slices: 3 } }));
  await ends(a, 1105); await ends(b, 1105);
  assert.deepEqual([a.runs(), b.runs()], [run(0, 1105, { status: { synth: 'ok' }, summary: { slices: 3 } }), run(0, 1105, { status: { synth: 'ok' }, summary: { slices: 3 } })]);
  // (another run: whole)
  owner.publish('runs', run(0, 2, { id: 2 }));
  await ends(a, 2);
  assert.ok('v' in a.frames.at(-1));
  await owner.close();
});

test('joining while the lines go on: no line missing, none asked for', async () => {
  const owner = await share();
  let n = 500;
  owner.publish('runs', run(0, n));
  const t = setInterval(() => owner.publish('runs', run(0, ++n)), 20);
  let all;
  try { all = await Promise.all(Array.from({ length: 6 }, () => follow(owner))); await sleep(300); } finally { clearInterval(t); }
  assert.ok(n > 510, `${n}`);
  for (const x of all) {
    await ends(x, n);
    assert.deepEqual(x.runs(), run(0, n));
    assert.equal(x.f.awareness.getLocalState().behind, undefined);
  }
  await owner.close();
});

test('a frame lost: the console stays as it was, then the whole one comes, asked for by that follower alone', async () => {
  const owner = await share();
  let lost = 0;
  const a = await follow(owner, { lose: x => !!x.add && x.add.at === 110 && !lost++ }), b = await follow(owner);
  const seen = [];
  for (const n of [100, 110, 120]) owner.publish('runs', run(0, n));
  await until(() => a.runs()?.lines.length === 110, 'the last before');
  owner.publish('runs', run(0, 130));
  const t = setInterval(() => seen.push(a.runs().lines.length), 1);
  await ends(a, 130); await ends(b, 130);
  clearInterval(t);
  assert.equal(lost, 1);
  assert.deepEqual([a.runs(), [...new Set(seen)].filter(n => n !== 110 && n !== 130)], [run(0, 130), []]);
  assert.deepEqual([a.frames.filter(f => 'v' in f).length, b.frames.filter(f => 'v' in f).length], [2, 1]);
  owner.publish('runs', run(0, 140));
  await ends(a, 140);
  assert.ok('add' in a.frames.at(-1), 'added to again');
  await owner.close();
});

test('a connection lost, the follower\'s then the owner\'s: the whole console once back, what was added meanwhile in it', async () => {
  let ownerWs = null;
  class Spy extends WebSocket { constructor(...a) { super(...a); ownerWs = this; } }
  const reconnect = { delays: [100], for: 20_000 };
  const owner = await share({ WebSocket: Spy, reconnect }), a = await follow(owner, { reconnect });
  owner.publish('runs', run(0, 100));
  await ends(a, 100);
  a.cut();
  await until(() => !a.f.connected(), 'the follower\'s lost');
  owner.publish('runs', run(0, 110));
  await until(() => a.f.connected(), 'back');
  owner.publish('runs', run(0, 120));
  await ends(a, 120);
  assert.deepEqual(a.runs(), run(0, 120));
  ownerWs.terminate();
  await until(() => !owner.connected(), 'the owner\'s lost');
  owner.publish('runs', run(0, 130));
  await until(() => owner.connected(), 'resumed');
  owner.publish('runs', run(0, 140));
  await ends(a, 140);
  assert.deepEqual(a.runs(), run(0, 140));
  owner.publish('runs', run(0, 150));
  await ends(a, 150);
  assert.ok('add' in a.frames.at(-1));
  await owner.close();
});

test('a follower of an earlier Silinx (it says nothing of adding): whole values for everyone while it is in, what is added again once it left', async () => {
  const owner = await share(), a = await follow(owner), old = await follow(owner);
  const { adds, ...before } = old.f.awareness.getLocalState();
  assert.equal(adds, true);
  old.f.awareness.setLocalState(before);
  await until(() => [...owner.awareness.getStates().values()].some(s => s.role === 'follower' && !s.adds), 'the owner told');
  for (const n of [100, 110, 120]) owner.publish('runs', run(0, n));
  await ends(a, 120); await ends(old, 120);
  assert.deepEqual([a.frames.map(f => 'v' in f), old.frames.map(f => 'v' in f)], [[true, true, true], [true, true, true]]);
  await old.f.close();
  await until(() => owner.peers().length === 1, 'gone');
  owner.publish('runs', run(0, 130));
  await ends(a, 130);
  assert.ok('add' in a.frames.at(-1));
  await owner.close();
});
