// A class that loads its pages again at once in a shared project (#12213): the relay asks some to try again (many connections of one
// address starting, or many joins of the project), and they do, at spread times, keeping what their person typed with no network; a
// real refusal ends it. The page's own modules, on the races' clock and network (test/races/), the server's limit of one address in it.
import './races/env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Run } from './races/search.mjs';
import { later } from './races/env.mjs';
import { RELAY_LIMITS } from '../server/collab-relay.js';
import { BUSY, JOINS_REFUSED, askedAgain, askedWait, NOT_SHARED } from '../core/collab-wire.js';

const P = 'notes.txt';
const WAITS = 'Many are joining at once and the relay asks to wait: this page tries again until it is in the shared project (what you changed is kept)…';
const STILL = 'WARNING: The relay asks to wait still: load this page again in a while to try again (what you changed is kept for a few minutes).';
const STOPPED = `WARNING: Following the shared project did not resume after the page was reloaded (${NOT_SHARED}): open its link again.`;
const editorOf = p => p.page.docs().find(d => d.path === P)?.editor;
const said = (p, text) => p.said.filter(x => x.text === text).length;

/** A class of `n` editors in the shared project, each with its notes open. */
async function classOf(n, seed, limits = {}) {
  const run = new Run(seed, [], { limits });
  await run.start();
  for (let i = 1; i < n; i++) { await run.join(`E${i}`, 'editor'); if (limits.joinBurst) await run.go(null, 1500); }
  const class_ = [...run.people.values()].filter(p => p.role === 'editor');
  for (const p of class_) await run.go(() => p.page.open(P), 30000);
  await run.go(null, 5000);
  return { run, class_ };
}
/** The network gone for all, each types `<name>`, and every page is loaded again in the same instant as it comes back. */
async function againAtOnce({ run, class_ }, ms = 200000) {
  for (const p of class_) run.world.offline(p.page, 9000);
  await run.go(null, 1500);
  for (const p of class_) editorOf(p).type(0, 0, `<${p.name}>`);
  await run.go(null, 6000);
  await run.go(() => Promise.all(class_.map(p => run._reload({}, () => 0.5, p, () => {}))), ms);
}
const missing = async (run, class_) => { const text = (await run.world.disk())[P]; return class_.filter(p => text.split(`<${p.name}>`).length !== 2).map(p => p.name); };

test('#12213 what the relay asks to try again is told apart from a refusal; each try waits longer, spread', () => {
  assert.deepEqual([BUSY, JOINS_REFUSED, NOT_SHARED, 'another participant of this shared project has this client id', '', undefined].map(askedAgain), [true, true, false, false, false, false]);
  assert.deepEqual([0, 1, 2, 3, 9].map(n => [askedWait(n, () => 0), askedWait(n, () => 1)]), [[300, 1300], [300, 2300], [300, 4300], [300, 8300], [300, 8300]]);
});

for (const [n, seed] of [[24, 'z2'], [29, 'z2']]) {
  test(`#12213 ${n} editors of one address load their pages again in the same instant: all come back, nothing typed is lost`, async () => {
    const c = await classOf(n, seed), { run, class_ } = c;
    run.world.perAddress = RELAY_LIMITS.perAddress;
    await againAtOnce(c);
    assert.ok(run.world.busy > 0, 'some were asked to try again');
    await run.go(null, 60000);
    assert.deepEqual(class_.filter(p => p.out).map(p => p.name), []);
    assert.deepEqual(await missing(run, class_), []);
    const waited = class_.filter(p => said(p, WAITS));
    assert.ok(waited.length > 0 && waited.every(p => said(p, WAITS) === 1), 'each one that waited is told once');
    assert.deepEqual(class_.flatMap(p => p.said.filter(x => /did not resume|asks to wait still/.test(x.text))), []);
  });
}

test('#12213 too many joins of the project at once: the pages loaded again try again too', async () => {
  const c = await classOf(10, 'j1', { joinBurst: 3 }), { run, class_ } = c;
  await againAtOnce(c);
  await run.go(null, 60000);
  assert.ok(class_.filter(p => said(p, WAITS)).length > 0);
  assert.deepEqual(class_.filter(p => p.out).map(p => p.name), []);
  assert.deepEqual(await missing(run, class_), []);
});

test('#12213 the sharing stopped while a page waits: its next try ends it, said, and nothing of it stays kept', async () => {
  const c = await classOf(1, 's1'), { run, class_: [p] } = c;
  run.world.perAddress = 0;
  const back = againAtOnce(c);
  let tries = 0;
  later(25000, () => { tries = run.world.busy; run.world.perAddress = Infinity; run.people.get('Ana').page.m['collab-share'].stopSharing(); });
  await back;
  assert.ok(tries > 1, `${tries} tries before`);
  assert.deepEqual([p.out, said(p, WAITS), said(p, STOPPED)], [true, 1, 1]);
  assert.equal([...p.page.window.sessionStorage.m.keys()].filter(k => /collab\.resume/.test(k)).length, 0, 'no record left');
});

test('#12213 the editor link renewed while a page waits: it comes back, and edits no more', async () => {
  const c = await classOf(1, 'r1'), { run, class_: [p] } = c;
  run.world.perAddress = 0;
  const back = againAtOnce(c);
  later(20000, async () => { await run.people.get('Ana').page.session().renew(); run.world.perAddress = Infinity; });
  await back;
  await run.go(null, 60000);
  assert.deepEqual([!!p.out, p.page.m['collab-state'].collab.editor], [false, false]);
  assert.deepEqual(await missing(run, [p]), ['Rui'], 'what it typed is not taken in the project');
});

test('#12213 the relay asking to wait for five minutes: the page stops, says so and keeps its record, and its next load comes back with what was typed', async () => {
  const c = await classOf(1, 'k1'), { run, class_: [p] } = c;
  run.world.perAddress = 0;
  await againAtOnce(c, 400000);
  assert.deepEqual([p.out, said(p, WAITS), said(p, STILL)], [true, 1, 1]);
  run.world.perAddress = Infinity; p.out = false;
  await run.go(() => run._reload({}, () => 0.5, p, () => {}), 60000);
  await run.go(null, 30000);
  assert.ok(!p.out);
  assert.deepEqual(await missing(run, [p]), []);
});
