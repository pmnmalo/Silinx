// A class followed (#9238, core/collab-class.js): several students' shared projects at once on a relay of the test's
// (server/collab-relay.js): each row's project, file open, last activity, runs and participants; a class of 30 joined with
// the relay's limit of the connections waiting from one address; a student who stops sharing, a wrong key, an unknown
// room, a relay out of reach, a room lost and joined again, each on its own row; the student told who follows, and nothing
// else; the teacher's side read only; a hosted room; removed, closed.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { WebSocket } from 'ws';
import { closable } from './server-close.js';
import { followClass, NOT_REACHED, CLASS_LIMITS } from '../core/collab-class.js';
import { parseClass, classText } from '../core/collab-class-list.js';
import { followLink, relayUrl } from '../core/collab-link.js';
import { projectDoc, publishProject, putFile, putProject } from '../core/collab-doc.js';
import { shareRoom } from '../core/collab-client.js';
import { hostedRooms } from '../core/collab-loop.js';
import { newHostKey, meetAsHost, meetOwner, channelMeeting } from '../core/collab-meet.js';
import { runsActivity } from '../core/collab-runs.js';
import { NOT_SHARED } from '../core/collab-wire.js';
import { attachRelay, RELAY_LIMITS, BUSY } from '../server/collab-relay.js';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, what, ms = 8000) => { const t0 = Date.now(); for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error(`timed out: ${what}`); await sleep(10); } };

let srv, relay, base, closeSrv;
before(async () => {
  srv = http.createServer();
  relay = attachRelay(srv);
  closeSrv = closable(srv);
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${srv.address().port}/`;
});
after(() => closeSrv());

const FILES = { 'src/top.vhd': 'entity top is end;\n', 'src/top.ucf': 'NET "clk" LOC = "B8";\n' };
const PROJECT = { name: 'traffic', top: 'top', files: [{ path: 'src/top.vhd', lang: 'vhdl' }], fileTree: Object.keys(FILES) };
// a student: their project shared on the relay, its viewers' link
async function student(name, opts = {}) {
  const doc = projectDoc(), errors = [];
  publishProject(doc, { project: PROJECT, files: FILES, owner: name });
  const s = await shareRoom({ url: relayUrl(base, 'share'), doc, user: { name }, WebSocket, onEvent: e => { if (e.type === 'error') errors.push(e.message); }, ...opts });
  return { doc, s, errors, link: followLink(base, s.room, s.key, 'relay', null, null, null, s.ownerKey) };
}
const classOf = (opts = {}) => followClass({ user: { name: 'Prof' }, WebSocket, ...opts });
const row = (c, label) => c.rows().find(r => r.label === label);
const inState = (c, label, state) => until(() => row(c, label)?.state === state, `${label} ${state} (${JSON.stringify(row(c, label))})`);
const list = lines => { const { students, problems } = parseClass(lines.join('\n')); assert.deepEqual(problems, []); return students; };

test('two students followed: each row its own project, file, line and last activity; the activity of one is not the other\'s', async () => {
  let clock = 1000, told = 0;
  const a = await student('Ana'), b = await student('Bo');
  a.s.setView({ path: 'src/top.vhd', line: 3, ch: 1 });
  a.s.publish('ui', 'one');
  const c = classOf({ now: () => clock, onChange: () => { told++; } });
  c.add(list([`Group 1, ${a.link}`, b.link]));
  assert.deepEqual(c.rows().map(r => [r.label, r.state, r.at]), [['Group 1', 'joining', null], ['', 'joining', null]]);
  await inState(c, 'Group 1', 'following');
  await inState(c, 'Bo', 'following');   // (no name in the list: the owner's)
  await until(() => row(c, 'Group 1').file, 'the file open');
  await sleep(150);
  const r = row(c, 'Group 1');
  assert.deepEqual([r.project, r.top, r.file, r.line, r.at, r.did, r.reason, r.others], ['traffic', 'top', 'src/top.vhd', 3, null, null, null, []], 'what the join brings is no activity');
  assert.deepEqual([row(c, 'Bo').file, row(c, 'Bo').at], [null, null]);
  clock = 2000;
  putFile(a.doc, 'src/top.vhd', 'entity top is end top;\n');
  await until(() => row(c, 'Group 1').at === 2000, 'the edit');
  assert.deepEqual(row(c, 'Group 1').did, { kind: 'edit', path: 'src/top.vhd' });
  clock = 3000;
  a.s.setView({ path: 'src/top.ucf', line: 0, ch: 0 });
  await until(() => row(c, 'Group 1').file === 'src/top.ucf', 'another document');
  assert.deepEqual([row(c, 'Group 1').at, row(c, 'Group 1').did], [3000, { kind: 'view' }]);
  clock = 4000;
  putProject(a.doc, { ...PROJECT, top: 'lamps' });
  await until(() => row(c, 'Group 1').top === 'lamps', 'the top module');
  assert.equal(row(c, 'Group 1').at, 4000);
  assert.deepEqual([row(c, 'Bo').at, row(c, 'Bo').top], [null, 'top'], 'nothing of the other');
  assert.ok(told > 0);
  assert.deepEqual([a.errors, b.errors], [[], []]);
  await c.close();
  await Promise.all([a.s.close(), b.s.close()]);
});

test('the runs: the marks as the student has them, a run an activity; a simulation or Try it running on is none', async () => {
  const a = await student('Ana');
  a.s.publish('runs', runsActivity({ status: { synth: 'ok' } }));
  const c = classOf({ now: () => 77 });
  c.add(list([`G, ${a.link}`]));
  await until(() => row(c, 'G').runs.synth === 'ok', 'the marks');
  assert.equal(row(c, 'G').at, null);
  a.s.publish('sim', { t: 1 });
  a.s.publish('sim', { t: 2 });
  a.s.publish('try', { t: 1 });
  a.s.publish('try', { t: 2 });
  await until(() => c.session(c.rows()[0].id).activity('try')?.t === 2, 'Try it');
  assert.equal(row(c, 'G').at, null);
  a.s.publish('runs', runsActivity({ id: 1, status: { synth: 'err' } }));
  await until(() => row(c, 'G').runs.synth === 'err', 'the failed run');
  assert.deepEqual([row(c, 'G').at, row(c, 'G').did], [77, { kind: 'runs' }]);
  await c.close();
  await a.s.close();
});

test('privacy: the student sees the teacher\'s name as a viewer, no view; another student\'s name reaches neither; an editors\' link follows read only', async () => {
  const a = await student('Ana', { editors: true }), b = await student('Bo');
  const edit = followLink(base, a.s.room, a.s.key, 'relay', a.s.editKey, null, null, a.s.ownerKey);
  const c = classOf();
  c.add(list([edit, b.link]));
  await inState(c, 'Ana', 'following');
  await inState(c, 'Bo', 'following');
  await until(() => a.s.peers().length && b.s.peers().length, 'the students told');
  assert.deepEqual(a.s.peers().map(p => [p.name, p.role, p.view]), [['Prof', 'viewer', null]]);
  assert.deepEqual(b.s.peers().map(p => [p.name, p.role, p.view]), [['Prof', 'viewer', null]]);
  assert.deepEqual(c.rows().map(r => r.others), [[], []]);
  const session = c.session(c.rows()[0].id);
  assert.equal(session.editor, false);
  session.doc.getMap('files').get('src/top.vhd').insert(0, '-- changed by the teacher\'s page\n');
  await sleep(150);
  assert.equal(a.doc.getMap('files').get('src/top.vhd').toString(), FILES['src/top.vhd']);
  await c.close();
  await until(() => !a.s.peers().length && !b.s.peers().length, 'the teacher gone from both');
  await Promise.all([a.s.close(), b.s.close()]);
});

// The rooms' connections on a slow network, whatever the machine's speed (#10386): their first messages held until `together`
// of them wait at the relay, or every one of the `all` rooms has been called; then sent. again(n): the same for the rooms
// called anew, n of them together. most(): the most that waited at once; refused(): the rooms the relay's limit refused.
function slowNet({ all, together = all }) {
  let called = new Set(), held = [], most = 0;
  const refused = new Set();
  const go = () => { for (const f of held.splice(0)) f(); };
  class Slow extends WebSocket {
    constructor(...a) {
      super(...a);
      const room = new URL(this.url).searchParams.get('room');
      this.on('open', () => {
        called.add(room);
        most = Math.max(most, relay.waitingFrom('127.0.0.1'));
        if (called.size === all) go();
      });
      this.on('message', m => { if (String(m).includes(BUSY)) refused.add(room); });
    }
    send(...a) {
      const first = !this.said;
      this.said = true;
      const f = () => { if (this.readyState === WebSocket.OPEN) super.send(...a); };
      if (!first || called.size === all) { f(); return; }
      held.push(f);
      if (held.length >= together) go();
    }
  }
  return { Slow, most: () => most, refused: () => refused, again(n) { called = new Set(); refused.clear(); together = n; } };
}
// (closed at the test's end, failed or not: a room left open would keep the file from ending)
async function classOf30(t) {
  const all = [];
  t.after(() => Promise.all(all.map(s => s.s.close())));
  for (let i = 0; i < 30; i++) all.push(await student(`S${i}`));
  return { all, students: list(all.map((s, i) => `G${i}, ${s.link}`)) };
}
const allIn = (c, what) => until(() => c.rows().every(r => r.state === 'following'), what, 60_000);

test('a class of 30 on a relay that lets 16 connections of one address wait: paced, none refused', async t => {
  assert.equal(RELAY_LIMITS.perAddress, 16);
  assert.ok(CLASS_LIMITS.joins <= RELAY_LIMITS.perAddress / 2, 'the page followed in full, and a colleague\'s, join meanwhile');
  const { all, students } = await classOf30(t);
  const net = slowNet({ all: 30, together: CLASS_LIMITS.joins });
  const c = classOf({ WebSocket: net.Slow });
  t.after(() => c.close());
  c.add(students);
  await allIn(c, 'all of them');
  assert.equal(net.refused().size, 0, 'none refused on the way');
  assert.equal(net.most(), CLASS_LIMITS.joins);
  assert.deepEqual(c.rows().map(r => r.label), all.map((_, i) => `G${i}`), 'in the list\'s order');
});

test('#10386 a class of 30 that joins all at once: 14 refused, lost with the relay\'s reason, then joined again by itself: all 30 in', async t => {
  const { students } = await classOf30(t);
  const net = slowNet({ all: 30 });
  const lost = new Map();   // (each row's reason when it was lost)
  const c = classOf({ WebSocket: net.Slow, limits: { joins: 30, retry: 300, changed: 1 }, onChange: () => { for (const r of c.rows()) if (r.state === 'lost') lost.set(r.label, r.reason); } });
  t.after(() => c.close());
  c.add(students);
  await allIn(c, 'all of them, the refused ones too');
  assert.equal(net.most(), RELAY_LIMITS.perAddress);
  assert.equal(net.refused().size, 30 - RELAY_LIMITS.perAddress);
  assert.deepEqual([lost.size, ...new Set(lost.values())], [30 - RELAY_LIMITS.perAddress, BUSY]);
  assert.deepEqual([...new Set(c.rows().map(r => r.reason))], [null], 'no reason left');
});

test('#10386 a class of 30 whose connections are all lost and made again at once: 14 refused, then tried again by their sessions: all 30 in', async t => {
  const { all, students } = await classOf30(t);
  const net = slowNet({ all: 30, together: 8 });
  const states = new Set();
  const c = classOf({ WebSocket: net.Slow, limits: { joins: 8, changed: 1 }, follow: { reconnect: { delays: [50], for: 60_000 } }, onChange: () => { for (const r of c.rows()) states.add(r.state); } });
  t.after(() => c.close());
  c.add(students);
  await allIn(c, 'all of them');
  const sessions = c.rows().map(r => c.session(r.id));
  states.clear();
  net.again(30);
  for (const s of all) for (const f of relay.rooms.get(s.s.room).followers.keys()) f.terminate();
  await until(() => c.rows().every(r => r.state === 'reconnecting') || net.refused().size, 'the connections lost');
  await until(() => c.rows().every(r => r.state === 'following') && net.refused().size, 'all of them back', 60_000);
  assert.equal(net.refused().size, 30 - RELAY_LIMITS.perAddress);
  assert.deepEqual([...states].sort(), ['following', 'reconnecting'], 'none given up');
  assert.deepEqual(c.rows().map(r => c.session(r.id)), sessions, 'each by its own session');
  assert.ok(all.every(s => relay.rooms.get(s.s.room).followers.size === 1));
});

test('the links are secrets: no key nor room in a row, its reason, a list\'s problem or the console, whatever fails; only the list to save has them', async t => {
  const said = [];
  for (const m of ['log', 'info', 'warn', 'error', 'debug']) t.mock.method(console, m, (...a) => { said.push(a.map(String).join(' ')); });
  const a = await student('Ana', { editors: true }), b = await student('Bo');
  const edit = followLink(base, a.s.room, a.s.key, 'relay', a.s.editKey, null, null, a.s.ownerKey);
  const far = followLink('http://127.0.0.1:9/', 'f'.repeat(22), 'k'.repeat(43));
  const text = [edit, `Wrong, ${followLink(base, b.s.room, a.s.key)}`, `Old, ${followLink(base, 'r'.repeat(22), b.s.key)}`, `Far, ${far}`, `Twice, ${edit}`, `Broken, ${b.link.slice(0, -5)}!`].join('\n');
  const { students, problems } = parseClass(text);
  assert.equal(problems.length, 2);
  const c = classOf();
  c.add(students);
  await inState(c, 'Ana', 'following');
  await inState(c, 'Wrong', 'failed');
  await inState(c, 'Old', 'ended');
  await inState(c, 'Far', 'lost');
  await a.s.close();
  await inState(c, 'Ana', 'ended');
  const shown = JSON.stringify([c.rows(), problems, said]);
  for (const secret of [a.s.key, a.s.room, a.s.editKey, b.s.key, b.s.room, 'r'.repeat(22), 'f'.repeat(22), 'k'.repeat(43)]) assert.ok(!shown.includes(secret), shown);
  assert.deepEqual(said, []);
  assert.deepEqual(c.rooms(), students.map(s => s.id));
  assert.deepEqual(c.student(c.rows()[0].id), { id: a.s.room, label: 'Ana', link: students[0].link });
  assert.equal(c.student('s99'), null);
  assert.deepEqual(parseClass(classText(c.students())).students.map(s => s.link), students.map(s => s.link), 'the list saved, read again');
  assert.ok(!classText(c.students()).includes(a.s.editKey), 'never the editors\' key');
  assert.deepEqual(parseClass(b.link, { have: c.rooms() }).problems, [{ line: 1, message: 'this project is followed already' }]);
  await c.close();
  await b.s.close();
});

test('a student stops sharing: their row ended, what it showed kept, not joined again by itself; the others go on; shared no more, a retry says so', async () => {
  const a = await student('Ana'), b = await student('Bo');
  const c = classOf({ limits: { retry: 30 } });
  c.add(list([a.link, b.link]));
  await inState(c, 'Ana', 'following');
  await inState(c, 'Bo', 'following');
  await a.s.close();
  await inState(c, 'Ana', 'ended');
  assert.deepEqual([row(c, 'Ana').reason, row(c, 'Ana').project], ['the owner stopped sharing', 'traffic']);
  await sleep(120);
  assert.equal(row(c, 'Ana').state, 'ended');
  assert.equal(row(c, 'Bo').state, 'following');
  const id = row(c, 'Ana').id;
  assert.equal(c.session(id), null);
  assert.equal(c.retry(row(c, 'Bo').id), false, 'followed: nothing to try again');
  assert.equal(c.retry('nobody'), false);
  assert.equal(c.retry(id), true);
  await until(() => row(c, 'Ana').reason === NOT_SHARED, 'no longer shared');
  assert.equal(row(c, 'Ana').state, 'ended');
  await c.close();
  await b.s.close();
});

test('a wrong key and an old link: each row says why, tried no more; the good one followed', async () => {
  const a = await student('Ana'), b = await student('Bo');
  const wrong = followLink(base, a.s.room, b.s.key), old = followLink(base, 'r'.repeat(22), a.s.key);
  const c = classOf({ limits: { retry: 30 } });
  c.add(list([`Wrong, ${wrong}`, `Old, ${old}`, `Good, ${b.link}`]));
  await inState(c, 'Good', 'following');
  await inState(c, 'Wrong', 'failed');
  await inState(c, 'Old', 'ended');
  assert.equal(row(c, 'Wrong').reason, 'a message that the link\'s key does not open');
  assert.equal(row(c, 'Old').reason, NOT_SHARED);
  assert.equal(row(c, 'Wrong').project, null);
  await sleep(120);
  assert.deepEqual(c.rows().map(r => r.state), ['failed', 'ended', 'following']);
  await c.close();
  await Promise.all([a.s.close(), b.s.close()]);
});

test('a connection lost: reconnecting, then followed again by its session; one its session gave up: lost, joined again later', async () => {
  const a = await student('Ana'), b = await student('Bo');
  const states = [];
  const c = classOf({ limits: { retry: 200, changed: 1 }, follow: { reconnect: { delays: [30], for: 5000 } }, onChange: () => { const s = row(c, 'Ana')?.state; if (s && states.at(-1) !== s) states.push(s); } });
  c.add(list([a.link, b.link]));
  await inState(c, 'Ana', 'following');
  await inState(c, 'Bo', 'following');
  const cut = s => { for (const f of relay.rooms.get(s.s.room).followers.keys()) f.terminate(); };
  states.length = 0;
  cut(a);
  await until(() => states.includes('reconnecting') && states.at(-1) === 'following', 'back');
  assert.equal(row(c, 'Bo').state, 'following');
  await c.close();

  const d = classOf({ limits: { retry: 200 }, follow: { reconnect: false } });
  d.add(list([a.link]));
  await inState(d, 'Ana', 'following');
  cut(a);
  await inState(d, 'Ana', 'lost');
  assert.equal(row(d, 'Ana').reason, 'the connection to the relay ended');
  assert.equal(row(d, 'Ana').file, null);
  await inState(d, 'Ana', 'following');
  assert.equal(row(d, 'Ana').reason, null);
  await d.close();
  await Promise.all([a.s.close(), b.s.close()]);
});

test('the student\'s own connection lost: away, then back', async () => {
  let ws = null;
  const a = await student('Ana', { WebSocket: class extends WebSocket { constructor(...x) { super(...x); ws = this; } }, reconnect: { delays: [400], for: 8000 } });
  const c = classOf();
  c.add(list([a.link]));
  await inState(c, 'Ana', 'following');
  ws.terminate();
  await inState(c, 'Ana', 'away');
  assert.equal(row(c, 'Ana').project, 'traffic');
  await inState(c, 'Ana', 'following');
  await c.close();
  await a.s.close();
});

test('a relay out of reach: lost, its reason said; removed, nothing is tried again', async () => {
  let tries = 0;
  const d = classOf({ limits: { retry: 50 }, WebSocket: class extends WebSocket { constructor(...x) { super(...x); tries++; } } });
  d.add(list([`Far, ${followLink('http://127.0.0.1:9/', 'r'.repeat(22), 'k'.repeat(43))}`]));
  await inState(d, 'Far', 'lost');
  assert.match(row(d, 'Far').reason, /^cannot reach the relay at ws:\/\/127\.0\.0\.1:9\/api\/collab\/follow$/);
  await until(() => tries >= 2, 'tried again');
  assert.equal(await d.remove(d.rows()[0].id), true);
  assert.equal(await d.remove('nobody'), false);
  assert.deepEqual(d.rows(), []);
  await sleep(80);
  const n = tries;
  await sleep(200);
  assert.equal(tries, n);
  await d.close();
});

test('a room its owner\'s page hosts: through `hosted`; with none, the row says how it is followed', async () => {
  const doc = projectDoc();
  publishProject(doc, { project: PROJECT, files: FILES, owner: 'Cris' });
  const host = hostedRooms(), hostKey = await newHostKey(), point = channelMeeting('silinx-class-test');
  const s = await shareRoom({ url: 'silinx-host:', doc, user: { name: 'Cris' }, WebSocket: host.owner });
  const m = await meetAsHost({ meeting: point, room: s.room, key: s.key, hostKey: hostKey.key, attach: end => host.follower(end) });
  const link = followLink(base, s.room, s.key, 'host', null, null, hostKey.pub, s.ownerKey);
  const without = classOf();
  without.add(list([`Cris, ${link}`]));
  await inState(without, 'Cris', 'failed');
  assert.equal(row(without, 'Cris').reason, NOT_REACHED);
  await without.close();
  const c = classOf({ hosted: async l => { const find = () => meetOwner({ meeting: point, room: l.room, key: l.key, host: l.host }); return { WebSocket: await find(), transport: find }; } });
  c.add(list([link]));
  await inState(c, 'Cris', 'following');
  assert.equal(row(c, 'Cris').project, 'traffic');
  await c.close();
  await s.close();
  await m.leave();
});

test('closed: every room left, nothing told nor added any more', async () => {
  const a = await student('Ana');
  let told = 0;
  const c = classOf({ onChange: () => { told++; } });
  c.add(list([a.link]));
  await inState(c, 'Ana', 'following');
  await c.close();
  await until(() => relay.rooms.get(a.s.room).followers.size === 0, 'the room left');
  const n = told;
  c.add(list([a.link]));
  putFile(a.doc, 'src/top.vhd', 'entity other is end;\n');
  await sleep(200);
  assert.equal(told, n);
  assert.deepEqual(c.rows(), []);
  await a.s.close();
});
