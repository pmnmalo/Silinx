// The latency benchmark of a shared project (#4647, scripts/collab-latency-lib.mjs), short: its summary, its delay (a
// round trip added, half each way, the messages' order kept), and its key numbers under a threshold on each path, with
// no delay: a keystroke and a drawing's edit a few ms (no timer between the owner's change and the follower's
// document), the owner's cursor moved and its activity within a frame and the owner's pace (they waited for the
// page's look every 300 ms and a view every 250 ms: 140 ms and more, 300 ms at worst); with 40 ms of round trip, the
// delay on top, once per hop, however late its timers fired (#6460), the hops counted (#9479). And each
// stage's cost, on its own, measured.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WebSocketServer, WebSocket } from 'ws';
import { measure, stages, summary, delayed, fixedWork, hopsOf, PACES, PATHS, CASES } from '../scripts/collab-latency-lib.mjs';
import { SOON_MS, OWNER_VIEW_MS } from '../core/collab-pace.js';

test('summary(): the median, the 95th percentile, the largest, in 0.1 ms', () => {
  assert.deepEqual(summary([3, 1, 2]), { n: 3, median: 2, p95: 3, max: 3 });
  assert.deepEqual(summary(Array.from({ length: 100 }, (_, i) => i + 0.04)), { n: 100, median: 49, p95: 94, max: 99 });
  assert.deepEqual(summary([1.23456], 4), { n: 1, median: 1.2346, p95: 1.2346, max: 1.2346 });
  assert.deepEqual(PATHS, ['p2p', 'node', 'cloudflare']);
  assert.deepEqual(CASES, ['keystroke', 'drawing', 'cursor', 'editor', 'activity', 'paste', 'file']);
  assert.deepEqual(PACES.before, { track: 300, soon: null, owner: 250, view: 250 });
});

test('delayed(): a WebSocket whose messages go and come that much later, in their order; none: the class itself', async () => {
  assert.equal(delayed(WebSocket, 0), WebSocket);
  const wss = new WebSocketServer({ port: 0, host: '127.0.0.1' });
  await new Promise(r => wss.on('listening', r));
  wss.on('connection', ws => ws.on('message', d => ws.send(d)));
  try {
    const ws = new (delayed(WebSocket, 30))(`ws://127.0.0.1:${wss.address().port}`);
    await new Promise(r => ws.addEventListener('open', r, { once: true }));
    assert.equal(ws.readyState, 1);
    const got = [];
    ws.addEventListener('message', e => got.push([String(e.data), performance.now()]));
    const t0 = performance.now();
    for (const m of ['a', 'b', 'c']) ws.send(m);
    while (got.length < 3) await new Promise(r => setTimeout(r, 5));
    assert.deepEqual(got.map(g => g[0]), ['a', 'b', 'c']);
    assert.ok(got[0][1] - t0 >= 59, `a round trip of 60 ms at least (${got[0][1] - t0})`);
    ws.close();
    await new Promise(r => ws.addEventListener('close', r, { once: true }));
    assert.equal(ws.readyState, 3);
  } finally { wss.close(); }
});

// a large file's median (ms) at most: 60, about fifteen times what it takes, on a machine that does the fixed work in 5 ms or
// less; on a slower one as much more as that work takes there, measured around each sample (#11451: 60.7 ms on a Windows runner
// that took its whole part 1.7 times slower than others). The work is none of Silinx's: a slower product moves the median alone
const fileBound = work => 60 * Math.max(1, work / 5);
const fileInTime = r => r.median < fileBound(r.work);

test('on each path, no delay: a keystroke, a drawing\'s edit and an editor\'s keystroke in a few ms; the cursor and the activity within the owner\'s pace', async () => {
  for (const path of PATHS) {
    const r = await measure({ path, rtt: 0, cases: ['keystroke', 'drawing', 'editor', 'cursor', 'activity', 'file'], n: 10, work: true });
    // (Windows' timers tick every 15.6 ms: a message's wait can take one tick, the manual CI's 15.5 ms, #4938)
    const tick = process.platform === 'win32' ? 16 : 0;
    for (const c of ['keystroke', 'drawing', 'editor']) assert.ok(r[c].median < 15 + tick, `${path} ${c}: ${JSON.stringify(r[c])}`);
    assert.ok(fileInTime(r.file), `${path} file: ${JSON.stringify(r.file)}, ${Math.round(fileBound(r.file.work))} ms at most`);
    // (a frame after the event, then at once: the views are 50 to 150 ms apart, more than OWNER_VIEW_MS; before #4647:
    // 140 ms and more)
    for (const c of ['cursor', 'activity']) assert.ok(r[c].median < SOON_MS + OWNER_VIEW_MS, `${path} ${c}: ${JSON.stringify(r[c])}`);
  }
});

test('a large file\'s bound follows the machine, not the product (#11451): a delay put in on purpose is still found', async () => {
  // the Windows runner's 60.7 ms: in time where the fixed work is slower too, late where it is not
  assert.ok(fileInTime({ median: 60.7, work: 8 }));
  for (const work of [1, 5]) assert.ok(!fileInTime({ median: 60.7, work }), 'a fast machine\'s bound is the 60 ms of before');
  assert.ok(!fileInTime({ median: 130, work: 10 }), 'twice slower: 120 ms');
  // a file held for three times the bound of this machine, now (it may slow down meanwhile): late on each path; the fixed work
  // does not take the delay in
  const hold = 3 * fileBound(summary([await fixedWork(), await fixedWork(), await fixedWork()]).median);
  for (const path of PATHS) {
    const { file } = await measure({ path, rtt: 2 * hold, cases: ['file'], n: 10, work: true });
    assert.ok(file.median >= hold && file.work < hold, `${path}: ${JSON.stringify(file)}`);
    assert.ok(!fileInTime(file), `${path}: a file ${Math.round(hold)} ms late not found: ${JSON.stringify(file)}, ${Math.round(fileBound(file.work))} ms at most`);
  }
  // asked for alone: a measure without it says none
  assert.ok(!('work' in (await measure({ path: 'p2p', rtt: 0, cases: ['keystroke'], n: 3 })).keystroke));
});

// the latency with `rtt` of round trip, against what the delay's holds took: `hops` each of rtt / 2 and their lateness
// (`late`: a platform's clock, Windows' 15.6 ms, or a loaded machine fires them late: 123 ms on a loaded Windows runner,
// the relay's two holds of 20 ms 40 late each, #6460), and the work's own few ms, as with no delay (a tick more on
// Windows, #4938). An update that waited for a round trip more would take two holds more. And its hops counted: the holds
// that followed one another within a keystroke's latency, the same however late they fired (#9479)
function perHop(r, hops, rtt) {
  const tick = process.platform === 'win32' ? 16 : 0;
  const { median, late, hops: counted } = r.keystroke;
  assert.equal(counted, hops, JSON.stringify(r));
  assert.ok(median >= hops * rtt / 2, JSON.stringify(r));
  assert.ok(median < hops * (rtt / 2 + late) + 20 + tick, JSON.stringify(r));
}

test('with 40 ms of round trip: once per hop (p2p: one, a relay: two)', async () => {
  const p2p = await measure({ path: 'p2p', rtt: 40, cases: ['keystroke'], n: 5 });
  const relay = await measure({ path: 'node', rtt: 40, cases: ['keystroke'], n: 5 });
  perHop(p2p, 1, 40);
  perHop(relay, 2, 40);
});

// #9479: the two paths are measured one after the other, and a loaded machine may fire the first's timers later than the
// second's (Windows' CI: p2p 85.4 ms, 33.3 late; the relay 66.8 ms, 21.1 late): their medians compared said the relay was
// the faster; the hops counted do not change
test('p2p\'s holds fired later than the relay\'s (#9479): the slower one, and still one hop to the relay\'s two', async () => {
  const p2p = await measure({ path: 'p2p', rtt: 40, cases: ['keystroke'], n: 5, timer: (f, ms) => setTimeout(f, ms + 150) });
  const relay = await measure({ path: 'node', rtt: 40, cases: ['keystroke'], n: 5 });
  assert.ok(p2p.keystroke.median >= 170, JSON.stringify(p2p));
  perHop(p2p, 1, 40);
  perHop(relay, 2, 40);
});

test('hopsOf(): the holds that followed one another within a change\'s latency (#9479)', () => {
  const hold = (from, to) => ({ from, to });
  assert.equal(hopsOf([], 0, 100), 0);
  assert.equal(hopsOf([hold(0, 20)], 0, 20), 1);
  assert.equal(hopsOf([hold(0, 20), hold(20, 40)], 0, 40), 2, 'the second begun as the first ended');
  assert.equal(hopsOf([hold(21, 90), hold(0, 20)], 0, 100), 2, 'late, and in any order');
  assert.equal(hopsOf([hold(0, 20), hold(1, 21), hold(2, 22)], 0, 30), 1, 'at the same time: a message\'s parts');
  assert.equal(hopsOf([hold(-5, 15), hold(0, 20), hold(25, 45)], 0, 40), 1, 'begun before or ended after: not its');
});

test('the delay\'s holds fired late (a loaded machine, #6460): told in `late`, the latency still once per hop', async () => {
  const lateTimer = (f, ms) => setTimeout(f, ms + 40);
  const p2p = await measure({ path: 'p2p', rtt: 40, cases: ['keystroke'], n: 5, timer: lateTimer });
  const relay = await measure({ path: 'node', rtt: 40, cases: ['keystroke'], n: 5, timer: lateTimer });
  for (const r of [p2p, relay]) assert.ok(r.keystroke.late >= 39 && r.keystroke.late < 120, JSON.stringify(r));
  assert.ok(relay.keystroke.median >= 2 * 60, JSON.stringify(relay));
  perHop(p2p, 1, 40);
  perHop(relay, 2, 40);
  // (no delay: no holds, none late)
  const none = await measure({ path: 'node', rtt: 0, cases: ['keystroke'], n: 3, timer: lateTimer });
  assert.equal(none.keystroke.late, 0);
  assert.equal(none.keystroke.hops, 0);
});

test('the pace before #4647: the cursor waited for the page\'s look', async () => {
  const r = await measure({ path: 'node', rtt: 0, cases: ['cursor'], n: 12, pace: PACES.before });
  assert.ok(r.cursor.median > 60, JSON.stringify(r));
});

test('stages(): each case\'s update, its size and parts, and what each stage costs', async () => {
  const st = await stages(5);
  assert.deepEqual(Object.keys(st), ['keystroke', 'drawing', 'paste', 'file']);
  for (const [c, s] of Object.entries(st)) {
    assert.deepEqual(Object.keys(s), ['bytes', 'update', 'seal', 'open', 'sign', 'check', 'split', 'apply', 'parts'], c);
    for (const k of ['update', 'seal', 'open', 'sign', 'check', 'split', 'apply']) assert.ok(s[k] >= 0 && s[k] < 50, `${c} ${k}: ${s[k]}`);
  }
  assert.ok(st.keystroke.bytes < 64);
  assert.equal(st.keystroke.parts, 1);
  assert.ok(st.paste.bytes > 8192 && st.paste.parts === 1, 'a pasted piece: one part of a data channel');
  assert.ok(st.file.bytes > 512 << 10);
  assert.equal(st.file.parts, Math.ceil((st.file.bytes + 13 + 16) / ((16 << 10) - 2)), 'a large file: in 16 KB parts');
});
