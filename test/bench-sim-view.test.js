// Simulate Bench's view (web/js/bench-sim-view.js) with a run in memory and the DOM's stand-in, no browser (#10201): run
// again in the same document, the time of the run before gone at once; a Run clicked before the bench is ready, or while a
// stopped processor is resumed, one run, the longer of the two; Restart or Pause meanwhile, none; the exact lines. A Pause
// while a slice is in the worker: running until it lands, one run whatever is clicked meanwhile (#10668). A processor's instructions
// (#4690): their panel, a breakpoint by address set, cleared and refused; those of the run before said once, no more.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { El, installDom } from './dom-stub.mjs';

registerHooks({ resolve: (s, c, next) => next(/^\/(core|packages)\//.test(s) ? new URL(`..${s}`, import.meta.url).href : s, c) });
installDom();
Object.assign(document, { hidden: false, addEventListener() {}, removeEventListener() {}, querySelector: () => null, querySelectorAll: () => [], body: new El('body'), documentElement: new El('html') });
globalThis.addEventListener ??= () => {};
globalThis.removeEventListener ??= () => {};
globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
globalThis.cancelAnimationFrame ??= clearTimeout;
const { mountSystemSim } = await import('../web/js/bench-sim-view.js');

const MS = 1e9;
const tick = () => new Promise((r) => setTimeout(r, 0));
// a document (its status line, its console) whose views are mounted one after another; `stops`: a run's stops, by its time
function doc({ stops = {} } = {}) {
  const d = { said: [], status: { text: null, set(f) { this.text = f.join(' '); } }, asked: [], resumed: 0, ready: [], error: null };
  d.mount = () => mountSystemSim(d.host = new El('div'), {
    system: () => ({ name: 'b', nodes: [] }), status: d.status, ms: () => 100, onMessage: (t) => d.said.push(t),
    // (compiled when the test says so: d.compiled())
    prepare: () => new Promise((ok) => { d.ready.push(ok); }),
  });
  d.compiled = async () => {
    d.ready.shift()(d.error ? { error: d.error } : { nodes: ['uno'], wires: [], terminals: [], hold() {}, close() {},
      async resume() { d.resumed++; await tick(); return { error: null }; },
      async run(until) { d.asked.push(until / MS); await tick(); const stop = stops[until / MS]; delete stops[until / MS]; return { report: { now: until, terminals: {}, traffic: [], errors: [], warnings: [], lines: [] }, finished: false, stopped: stop ?? null }; } });
    await tick();
  };
  return d;
}
// (the slices of a run from `from` to `to`, in ms)
const slices = (from, to) => Array.from({ length: (to - from) / 5 }, (_, k) => from + 5 * (k + 1));
const READY = ['Simulate Bench: compiling…', 'Simulate Bench: uno ready, 0 wire(s).'];

test('#10201 simulated again in the same document: the time of the run before gone as its view takes the place', async () => {
  const d = doc(), first = d.mount(), run = first.runFor(100 * MS);
  await d.compiled();
  await run;
  assert.equal(d.status.text, 't = 100 ms');
  first.destroy();
  d.mount();
  assert.equal(d.status.text, '');
});

test('#10201 Run 100 ms clicked before the bench is ready: one run, its slices asked once, one end said; clicked after, 100 ms more', async () => {
  const d = doc(), v = d.mount(), click = v.runFor(100 * MS), own = v.runFor(100 * MS);
  await d.compiled();
  await Promise.all([click, own]);
  assert.deepEqual(d.asked, [0, ...slices(0, 100)]);
  assert.deepEqual(d.said, [...READY, 'Simulate Bench: paused at 100 ms.']);
  await v.runFor(100 * MS);
  assert.deepEqual([d.status.text, d.asked.length, v.state().running], ['t = 200 ms', 41, false]);
});

test('#10201 two lengths asked before the bench is ready: the longer one, either first', async () => {
  for (const [a, b] of [[20, 50], [50, 20]]) {
    const d = doc(), v = d.mount(), runs = [v.runFor(a * MS), v.runFor(b * MS)];
    await d.compiled();
    await Promise.all(runs);
    assert.deepEqual([d.asked, d.status.text], [[0, ...slices(0, 50)], 't = 50 ms']);
  }
});

test('#10201 a processor stopped, Run clicked twice: resumed once, one run', async () => {
  const d = doc({ stops: { 10: { node: 'uno', file: 'uno/a.ino', line: 3 } } }), v = d.mount(), run = v.runFor(20 * MS);
  await d.compiled();
  await run;
  assert.deepEqual([d.asked, v.state().stopped?.line], [[0, 5, 10], 3]);
  await Promise.all([v.runFor(20 * MS), v.runFor(20 * MS)]);
  assert.deepEqual([d.resumed, d.asked, v.state().stopped], [1, [0, ...slices(0, 30)], null]);
});

test('#10201 a bench that does not compile, then one that does: the error said once, a Run after it runs; Restart while it is made ready too', async () => {
  const d = doc(), v = d.mount();
  d.error = 'no module \'x\'';
  const runs = [v.runFor(10 * MS), v.runFor(10 * MS)];
  await d.compiled();
  await Promise.all(runs);
  assert.deepEqual(d.said, ['Simulate Bench: compiling…', 'ERROR: Simulate Bench: no module \'x\'']);
  assert.equal(v.state(), null);
  d.error = null; d.said.length = 0;
  const again = v.runFor(10 * MS);
  const restarted = v.restart();
  await d.compiled();
  await Promise.all([again, restarted]);
  await v.runFor(10 * MS);
  assert.deepEqual([d.said, d.asked], [[...READY, 'Simulate Bench: paused at 10 ms.'], [0, 5, 10]]);
});

test('#10201 Restart clicked while the bench is made ready: at its time 0, not run by itself; Run after it runs, once', async () => {
  const d = doc(), v = d.mount(), own = v.runFor(100 * MS), restarted = v.restart();
  await d.compiled();
  await Promise.all([own, restarted]);
  assert.deepEqual([d.asked, d.status.text, v.state().running], [[0], 't = 0 ms', false]);
  await v.runFor(20 * MS);
  assert.deepEqual([d.asked, d.said], [[0, ...slices(0, 20)], [...READY, 'Simulate Bench: paused at 20 ms.']]);
  // (Run clicked right after Restart, the bench still not ready: that run alone)
  const e = doc(), w = e.mount(), first = w.runFor(100 * MS), again = w.restart(), click = w.runFor(20 * MS);
  await e.compiled();
  await Promise.all([first, again, click]);
  assert.deepEqual([e.asked, e.said], [[0, ...slices(0, 20)], [...READY, 'Simulate Bench: paused at 20 ms.']]);
});

test('#10201 Pause while the bench is made ready: not run; Run after it runs, once', async () => {
  const d = doc(), v = d.mount(), own = v.runFor(100 * MS);
  v.pause();
  await d.compiled();
  await own;
  assert.deepEqual([d.asked, v.state().running], [[0], false]);
  await v.runFor(20 * MS);
  assert.deepEqual([d.asked, d.said], [[0, ...slices(0, 20)], [...READY, 'Simulate Bench: paused at 20 ms.']]);
});

test('#10201 Pause, then Restart, while a stopped processor is resumed: not run; Run after each runs, once', async () => {
  const stop = () => ({ 10: { node: 'uno', file: 'uno/a.ino', line: 3 } });
  for (const what of ['pause', 'restart']) {
    const d = doc({ stops: stop() }), v = d.mount(), run = v.runFor(20 * MS);
    await d.compiled();
    await run;
    const on = v.runFor(20 * MS);
    await null;   // (its processor's resume asked)
    const done = v[what]();
    if (what === 'restart') await d.compiled();
    await Promise.all([on, done]);
    await tick();
    assert.deepEqual([what, d.resumed, v.state().running, v.state().stopped], [what, 1, false, null]);
    const from = what === 'pause' ? 10 : 0, asked = d.asked.length;
    await v.runFor(10 * MS);
    assert.deepEqual([what, d.asked.slice(asked), d.resumed], [what, slices(from, from + 10), 1]);
  }
});

test('#10668 Pause while a slice is in the worker: running until it lands, then said paused, nothing changed after', async () => {
  const d = doc(), v = d.mount(), run = v.runFor(100 * MS);
  await d.compiled();
  await tick();   // (its first slice asked, not answered)
  assert.deepEqual([d.asked, v.state().now], [[0, 5], 0]);
  v.pause();
  assert.deepEqual([v.state().running, v.state().now, d.said], [true, 0, READY]);
  await run;
  const paused = [false, 5 * MS, 't = 5 ms', [0, 5], [...READY, 'Simulate Bench: paused at 5 ms.'], v.stats().draws];
  const now = () => [v.state().running, v.state().now, d.status.text, d.asked, d.said, v.stats().draws];
  assert.deepEqual(now(), paused);
  for (let i = 0; i < 5; i++) await tick();
  assert.deepEqual(now(), paused);
});

test('#10668 Run asked while the slice before a Pause is in the worker: the same run goes on from it, one slice at a time, one end said', async () => {
  const d = doc(), v = d.mount(), run = v.runFor(100 * MS);
  await d.compiled();
  await tick();   // (its first slice asked, not answered)
  v.pause();
  const again = v.runFor(20 * MS);
  assert.equal(v.state().running, true);
  await Promise.all([run, again]);
  assert.deepEqual([d.asked, d.said, v.state().running], [[0, ...slices(0, 20)], [...READY, 'Simulate Bench: paused at 20 ms.'], false]);
});

test('#10668 Pause clicked twice, the second while the last slice is in the worker: paused; Run clicked then runs', async () => {
  const d = doc(), v = d.mount(), button = d.host.find('sys-run')[0], run = v.runFor(100 * MS);
  await d.compiled();
  await tick();   // (its first slice asked, not answered)
  assert.equal(button.textContent, '⏸ Pause');
  button.fire('click');
  await null; await null; await null;   // (the worker's answer to the pause, before its slice's)
  assert.deepEqual([button.textContent, v.state().running, v.state().now], ['⏸ Pause', true, 0]);
  button.fire('click');
  await run;
  await tick();
  assert.deepEqual([d.asked, d.said, button.textContent, v.state().running], [[0, 5], [...READY, 'Simulate Bench: paused at 5 ms.'], '▶ Run', false]);
  await v.runFor(10 * MS);
  assert.deepEqual([d.asked, d.said.slice(3)], [[0, 5, 10, 15], ['Simulate Bench: paused at 15 ms.']]);
});

test('#10668 Restart while the slice before a Pause is in the worker: at its time 0, not run; Run after it runs, once', async () => {
  const d = doc(), v = d.mount(), run = v.runFor(100 * MS);
  await d.compiled();
  await tick();   // (its first slice asked, not answered)
  v.pause();
  const again = v.restart();
  await d.compiled();
  await Promise.all([run, again]);
  assert.deepEqual([v.state().running, v.state().now, d.asked], [false, 0, [0, 5, 0]]);
  await v.runFor(10 * MS);
  assert.deepEqual([d.asked, d.said], [[0, 5, 0, 5, 10], [...READY, ...READY, 'Simulate Bench: paused at 10 ms.']]);
});

// a Zynq's compiled PS program stopped (#4690): its report's debug, its run's breakAt
const CODE = [
  { addr: 0x58, word: 'e5901000', text: 'ldr r1, [r0]', label: 'bump', file: 'z/ps/main.c', line: 5, pc: false, stop: 'line' },
  { addr: 0x5c, word: '4288', text: 'cmp r0, r1', label: null, file: null, line: null, pc: true, stop: null },
  { addr: 0x5e, word: 'd90f', text: 'bls 0x9c <pick+0x24>', label: null, file: null, line: null, pc: false, stop: 'address' }];
function stoppedAt(opts = {}) {
  const host = new El('div'), said = [], asked = [], ready = [];
  const run = () => ({ nodes: ['z', 'z_ps'], wires: [], terminals: [], hold() {}, close() {}, async resume(o) { asked.push(o); return { error: null }; },
    async breakAt(node, addr, on) { asked.push([node, addr, on]); return { error: opts.refused ?? null }; },
    async run(until) {
      const debug = until ? { node: 'z_ps', stack: [{ routine: 'bump', pc: 0x5c }], code: opts.code === undefined ? CODE : opts.code, memory: [] } : null;
      return { report: { now: until, terminals: {}, traffic: [], errors: [], warnings: [], lines: [], registers: {}, ...(debug ? { debug } : {}) }, ...(debug ? { stopped: { node: 'z_ps', pc: 0x5c, t: until, file: 'z/ps/main.c', line: 5, instruction: true } } : {}) };
    } });
  const v = mountSystemSim(host, { system: () => ({ name: 'b', nodes: [] }), ms: () => 100, onMessage: (t) => said.push(t), prepare: async () => { ready.push(1); return run(); }, ...opts });
  return { host, v, said, asked, one: (c) => host.find(c)[0], step: () => host.find('sys-step-ins')[0] };
}
El.prototype.querySelector = function (sel) { const c = sel.split('.').filter(Boolean); return this.all().find((e) => c.every((x) => e.cls.has(x))) ?? null; };
El.prototype.getBoundingClientRect = () => ({ top: 0 });

test('#4690 the instructions\' panel: a routine\'s name, each address, bytes and text, the one about to run marked; Step Instruction shown with it alone', async () => {
  const s = stoppedAt();
  assert.equal(s.step().hidden, true);
  await s.v.runFor(5 * MS);
  assert.equal(s.step().hidden, false);
  assert.deepEqual(s.host.find('sys-code')[0].textContent, 'Instructions of z_psbump:0x0058 e5901000 ldr r1, [r0] z/ps/main.c:50x005C 4288     cmp r0, r10x005E d90f     bls 0x9c <pick+0x24>');
  assert.deepEqual(s.host.find('sys-ins').map((e) => [e.cls.has('at'), e.children[0].tagName, e.children[0].cls.has('on')]), [[false, 'SPAN', true], [true, 'BUTTON', false], [false, 'BUTTON', true]]);
  s.step().fire('click');
  await tick(); await tick(); await tick();
  assert.deepEqual(s.asked[0], { mode: 'instruction', line: null });
  assert.deepEqual(s.said.filter((l) => /stopped at/.test(l)), Array(2).fill(0).map((_, k) => `Simulate Bench: z_ps stopped at 0x5c (z/ps/main.c:5), at ${5 * (k + 1)} ms.`));
  // (another processor's: no panel, no such step)
  const o = stoppedAt({ code: null });
  await o.v.runFor(5 * MS);
  assert.deepEqual([o.step().hidden, o.host.find('sys-step')[0].hidden, o.host.find('sys-code').length], [true, false, 0]);
});

test('#4690 breakpoints by address: set and cleared by a click; refused, said and not set; run again, those of the run before said once', async () => {
  const s = stoppedAt();
  await s.v.runFor(5 * MS);
  const dots = () => s.host.find('sys-ins-bp'), click = async (k) => { dots()[k].fire('click'); await tick(); };
  await click(1); await click(1); await click(1); await click(2);
  assert.deepEqual(s.asked, [['z_ps', 0x5c, true], ['z_ps', 0x5c, false], ['z_ps', 0x5c, true], ['z_ps', 0x5e, false]]);
  assert.deepEqual([dots()[1].cls.has('on'), dots()[1].getAttribute('aria-pressed'), dots()[2].cls.has('on'), s.v.addresses()], [true, 'true', false, [0x5c]]);
  const LOST = 'Simulate Bench: its breakpoints by address (0x5c) were the last run\'s alone: none in this one.';
  assert.equal(s.said.includes(LOST), false);
  for (let k = 0; k < 2; k++) { await s.v.restart(); await s.v.runFor(5 * MS); assert.equal(s.said.filter((l) => l === LOST).length, 1); }
  assert.deepEqual(s.v.addresses(), []);
  // (simulated again in the same document: the view that takes its place says it)
  const n = stoppedAt({ lost: [0x5c, 0x60] });
  assert.deepEqual(n.v.addresses(), [0x5c, 0x60]);
  await n.v.runFor(5 * MS);
  assert.deepEqual(n.said.filter((l) => /by address/.test(l)), [LOST.replace('0x5c', '0x5c, 0x60')]);
  assert.deepEqual(n.v.addresses(), []);
  const r = stoppedAt({ refused: 'no instruction of its program starts at 0x5c' });
  await r.v.runFor(5 * MS);
  r.host.find('sys-ins-bp')[1].fire('click');
  await tick();
  assert.deepEqual([r.said.at(-1), r.host.find('sys-ins-bp')[1].cls.has('on'), r.v.addresses()], ['ERROR: Simulate Bench: no instruction of its program starts at 0x5c', false, []]);
});
