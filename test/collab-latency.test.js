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
// the cursor's and the activity's (ms): a frame after the event, then at once: the views are 50 to 150 ms apart, more than
// OWNER_VIEW_MS (before #4647: 140 ms and more). Those are two timers, each as late as the machine fires them before and after
// (#11812); a product that keeps the page busy, which makes them late meanwhile, does not move it
const pacedBound = timers => SOON_MS + OWNER_VIEW_MS + 2 * timers;
// (Windows' timers tick every 15.6 ms: a message's wait can take one tick, the manual CI's 15.5 ms, #4938)
const TICK = process.platform === 'win32' ? 16 : 0;
const bound = (c, r) => (c === 'file' ? fileBound(r.work) : r.timers !== undefined ? pacedBound(r.timers) : 15 + TICK);
// a case late is measured again, twice at most: a machine busy for a second is not the next time (#11812: the activity's 109.5 ms
// on a Windows runner), the product's delay is there each time
async function settled(c, r, again) {
  for (let i = 0; i < 2 && !(r.median < bound(c, r)); i++) r = await again();
  return r;
}
// a file held for three times the bound of this machine as it is now. It may slow down while the file is measured, its bound with it
// (#11812: held 245 ms, the CI's Mac three times slower meanwhile, its bound 254 ms): then the hold says nothing of the detection,
// and it is measured again with the hold of the slower machine. What decides it is the fixed work alone, never the file's time
async function heldFile(path, { measured = measure, work = fixedWork, tries = 5 } = {}) {
  let ms = summary([await work(), await work(), await work()]).median;
  for (let i = 1; ; i++) {
    const hold = 3 * fileBound(ms), { file } = await measured({ path, rtt: 2 * hold, cases: ['file'], n: 10, work: true });
    if (2 * fileBound(file.work) <= hold || i === tries) return { hold, file, tries: i };
    ms = file.work;
  }
}

test('on each path, no delay: a keystroke, a drawing\'s edit and an editor\'s keystroke in a few ms; the cursor and the activity within the owner\'s pace', async () => {
  for (const path of PATHS) {
    const cases = ['keystroke', 'drawing', 'editor', 'cursor', 'activity', 'file'], all = await measure({ path, rtt: 0, cases, n: 10, work: true });
    for (const c of cases) {
      const r = await settled(c, all[c], async () => (await measure({ path, rtt: 0, cases: [c], n: 10, work: true }))[c]);
      assert.ok(r.median < bound(c, r), `${path} ${c}: ${JSON.stringify(r)}, ${Math.round(bound(c, r))} ms at most`);
    }
  }
});

test('a large file\'s bound follows the machine, not the product (#11451): a delay put in on purpose is still found', async () => {
  // the Windows runner's 60.7 ms: in time where the fixed work is slower too, late where it is not
  assert.ok(fileInTime({ median: 60.7, work: 8 }));
  for (const work of [1, 5]) assert.ok(!fileInTime({ median: 60.7, work }), 'a fast machine\'s bound is the 60 ms of before');
  assert.ok(!fileInTime({ median: 130, work: 10 }), 'twice slower: 120 ms');
  // a file held for three times the bound of this machine: late on each path; the fixed work does not take the delay in
  for (const path of PATHS) {
    const { hold, file } = await heldFile(path);
    assert.ok(file.median >= hold && file.work < hold, `${path}: ${JSON.stringify(file)}`);
    assert.ok(!fileInTime(file), `${path}: a file ${Math.round(hold)} ms late not found: ${JSON.stringify(file)}, ${Math.round(fileBound(file.work))} ms at most`);
  }
  // asked for alone: a measure without it says none
  const plain = await measure({ path: 'p2p', rtt: 0, cases: ['keystroke', 'cursor'], n: 3 });
  assert.ok(!('work' in plain.keystroke) && !('timers' in plain.cursor));
});

test('the machine slower while a held file is measured (#11812): held again for what it takes there, the delay found', async () => {
  // (the CI's Mac: the fixed work 6.8 ms before, 21.2 ms while the file was measured; the machine `works[i]` in the i-th measure)
  const machine = works => {
    let i = -1;
    return { work: async () => 6.8, measured: async ({ rtt }) => { i++; const work = works[Math.min(i, works.length - 1)]; return { file: { median: rtt / 2 + 8.5, work } }; } };
  };
  const once = await heldFile('p2p', { ...machine([21.2]), tries: 1 });
  assert.deepEqual([Math.round(once.hold), once.file.median < 254, fileInTime(once.file)], [245, true, true], 'as before: the delay not found');
  const again = await heldFile('p2p', machine([21.2]));
  assert.deepEqual([Math.round(again.hold), again.tries, fileInTime(again.file)], [763, 2, false]);
  assert.deepEqual([(await heldFile('p2p', machine([6.8]))).tries, (await heldFile('p2p', machine([9]))).tries], [1, 1], 'as fast, or a little slower: once');
  assert.equal((await heldFile('p2p', machine([20, 60, 180, 540, 1620, 4860]))).tries, 5, 'ever slower: five times at most');
});

test('a case late once is measured again; one late each time is the product\'s (#11812)', async () => {
  // (the Windows runner's activity: 109.5 ms once, its bound 66)
  const late = { median: 109.5, timers: 0 }, usual = { median: 18, timers: 0 };
  let asked = 0;
  const next = (...rs) => { asked = 0; return async () => rs[Math.min(asked++, rs.length - 1)]; };
  assert.deepEqual([await settled('activity', usual, next(late)), asked], [usual, 0], 'in time: not again');
  assert.deepEqual([await settled('activity', late, next(usual)), asked], [usual, 1]);
  assert.deepEqual([await settled('activity', late, next(late)), asked], [late, 2], 'late each time: said');
  assert.deepEqual([pacedBound(0), pacedBound(15)], [66, 96], 'two timers, each as late as the machine\'s');
  // an owner's page kept busy for 100 ms at each activity: late each time, its own timers late with it
  const busy = async () => (await measure({ path: 'p2p', rtt: 0, cases: ['activity'], n: 10, work: true, publishing: () => { const t0 = performance.now(); while (performance.now() - t0 < 100); } })).activity;
  const b = await settled('activity', await busy(), busy);
  assert.ok(b.median >= bound('activity', b), JSON.stringify(b));
  // a page that looks at itself once a second, on this machine: late each time, however late its timers
  const pace = { ...PACES.before, track: 1000 };
  for (const c of ['cursor', 'activity']) {
    const slow = async () => (await measure({ path: 'p2p', rtt: 0, cases: [c], n: 10, pace, work: true }))[c];
    const r = await settled(c, await slow(), slow);
    assert.ok(r.median >= bound(c, r), `${c}: ${JSON.stringify(r)}`);
  }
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
