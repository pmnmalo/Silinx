// UI (#6249, #6254): Try it's run in its Web Worker, on the bench's drawing (#8372). Its bar's Run, Step and Power cycle
// clicked while it compiles wait for that compile: one worker, not one each; Try it ended (its ✕) while it compiles closes
// the worker made for it (before #6249, each click started a worker and the one of a closed tab ran on). Pause while a
// frame runs: its time shown, and Step then moves by one clock cycle of the FPGA (before #6254, by up to 50 ms). The
// workers counted by the page's Worker, wrapped.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { onBench } from './try-device.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const BAR = '.doc:not([hidden]) .try-panel';
const now = (page) => page.eval(() => window.Silinx.active.circuitEditor.sim().time);   // (ns)
const simulating = (page) => page.eval(() => !!window.Silinx.active?.circuitEditor?.simulating());
// (the page's System run workers: made and terminated, from now on)
const countWorkers = (page) => page.eval(() => {
  if (window.__workers) return;
  const W = window.Worker, n = window.__workers = { made: 0, ended: 0 };
  // (the System run's, web/js/bench-remote.js's: not the compile's own, Yosys's, kept for the next)
  window.Worker = class extends W {
    constructor(url, ...a) { super(url, ...a); this.mine = /bench-worker/.test(String(url)); if (this.mine) n.made++; }
    terminate() { if (this.mine) n.ended++; super.terminate(); }
  };
});
const workers = (page) => page.eval(() => ({ ...window.__workers }));
// the FPGA's Try it (its row's), not waited for: its bar shown while it compiles
const open = async (page) => {
  await page.eval(async () => { const s = (await import('/js/design-bench.js')).shownSystem(); (await import('/js/try-it.js')).tryIt({ node: s.system.nodes.find((n) => n.id === 'fpga') }); });
  await page.waitFor((b) => !!document.querySelector(`${b} .sysemu-run`), [BAR], { what: 'Try it\'s bar', timeout: 60000 });
};
const ready = (page) => page.waitFor(async () => !!(await import('/js/design-bench.js')).shownSystem()?.system?.nodes.some((n) => n.id === 'fpga'), [], { what: 'the bench\'s FPGA', timeout: 60000 });

uiTest('#6249 Run, Step and Power cycle while it compiles: one worker; Try it ended while it compiles: its worker closed', E, async (page) => {
  await makeProject(env, { name: 'SysWorkers', template: 'uart-avr' });
  await page.setViewport(1680, 1050);
  await page.openProject('SysWorkers');
  await ready(page);
  await countWorkers(page);
  // (opened, then Run, Step and Power cycle clicked at once, while it compiles)
  await open(page);
  await page.eval((b) => { for (const c of ['.sysemu-run', '.sysemu-step', '.sysemu-restart']) document.querySelector(`${b} ${c}`).click(); }, BAR);
  await onBench(page, { what: 'running', timeout: 90000 });
  const w = await workers(page);
  assert.equal(w.made - w.ended, 1, `one worker live: ${JSON.stringify(w)}`);
  // (ended: its worker too)
  await page.click(`${BAR} .try-close`);
  await page.waitFor(() => window.__workers.made === window.__workers.ended, [], { what: 'no worker left', timeout: 30000 });
  // (opened again and ended at once, while it compiles: the worker made after it ended, closed)
  const before = (await workers(page)).made;
  await open(page);
  await page.click(`${BAR} .try-close`);
  assert.equal(await simulating(page), false);
  await page.waitFor((n) => window.__workers.made > n, [before], { what: 'its compile done, a worker made', timeout: 90000 });
  await page.waitFor(() => window.__workers.made === window.__workers.ended, [], { what: 'that worker closed', timeout: 30000 });
});

uiTest('#6254 Pause while a frame runs: its time shown; Step then one clock cycle of the FPGA (20 ns)', E, async (page) => {
  await makeProject(env, { name: 'SysPause', template: 'uart-avr' });
  await page.setViewport(1680, 1050);
  await page.openProject('SysPause');
  await ready(page);
  await open(page);
  await onBench(page, { what: 'running', timeout: 90000 });
  // (Pause clicked in the animation frame after the run's: its frame's run in flight)
  await page.eval((b) => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => { document.querySelector(`${b} .sysemu-run`).click(); r(); }))), BAR);
  // (the frame in flight landed: its pause said, at its time; not a time that looks settled, a slow runner's frame longer
  // than two looks)
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((l) => /^Try it: bench: paused at \d/.test(l.textContent.trim())), [], { what: 'the pause said', timeout: 30000 });
  const step = (page) => page.eval(async (b) => { document.querySelector(`${b} .sysemu-step`).click(); }, BAR);
  const stepped = (page, t) => page.waitFor((x) => window.Silinx.active.circuitEditor.sim().time !== x, [t], { what: 'a step', timeout: 30000 });
  const t0 = await now(page);
  await step(page);
  await stepped(page, t0);
  const t1 = await now(page);
  assert.equal(t1 - t0, 20, `one clock cycle: ${t0} → ${t1}`);
  // (Run, then Pause and Step at once, in the frame after the run's: the Step waits for the frame in flight, not
  // dropped; a second Step one cycle more)
  await page.click(`${BAR} .sysemu-run`);
  await page.waitFor((t) => window.Silinx.active.circuitEditor.sim().time > t, [t1], { what: 'running again', timeout: 30000 });
  const before = await now(page);
  await page.eval((b) => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => { document.querySelector(`${b} .sysemu-run`).click(); document.querySelector(`${b} .sysemu-step`).click(); r(); }))), BAR);
  await page.waitFor((b) => /Run/.test(document.querySelector(`${b} .sysemu-run`).textContent), [BAR], { what: 'paused' });
  await new Promise((r) => setTimeout(r, 1000));
  const t2 = await now(page);
  assert.ok(t2 > before, `the Step not dropped: ${before} → ${t2}`);
  await step(page);
  await stepped(page, t2);
  assert.equal(await now(page) - t2, 20);
});
