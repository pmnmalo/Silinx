// UI (#6249, #6254): the System Emulator's run in its Web Worker. Run, Step and Power cycle clicked while it compiles wait
// for that compile: one worker, not one each; a tab closed while it compiles closes the worker made for it (before #6249,
// each click started a worker and the one of a closed tab ran on). Pause while a frame runs: its time shown, and Step then
// moves by one clock cycle of the FPGA (before #6254, by up to 50 ms). The workers counted by the page's Worker,
// wrapped. Both interfaces.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const DOC = 'sysemu:bench/bench.circ.json';
const emu = (page, fn, ...a) => page.eval((d, f, args) => window.SilinxApp.findDoc(d).emulator[f](...args), DOC, fn, a);
const state = (page) => page.eval((d) => window.SilinxApp.findDoc(d)?.emulator?.state() ?? null, DOC);
// (the page's System run workers: made and terminated, from now on)
const countWorkers = (page) => page.eval(() => {
  if (window.__workers) return;
  const W = window.Worker, n = window.__workers = { made: 0, ended: 0 };
  // (the System run's, web/js/system-remote.js's: not the compile's own, Yosys's, kept for the next)
  window.Worker = class extends W {
    constructor(url, ...a) { super(url, ...a); this.mine = /system-worker/.test(String(url)); if (this.mine) n.made++; }
    terminate() { if (this.mine) n.ended++; super.terminate(); }
  };
});
const workers = (page) => page.eval(() => ({ ...window.__workers }));
const open = (page) => page.eval(async () => (await import('/js/system-emu-open.js')).openSystemEmulator('bench/bench.circ.json', null, { nodes: ['fpga'] }));

uiTest('#6249 Run, Step and Power cycle while it compiles: one worker; a tab closed while it compiles: its worker closed', E, async (page) => {
  await makeProject(env, { name: 'SysWorkers', template: 'uart-avr' });
  await page.setViewport(1680, 1050);
  await page.openProject('SysWorkers');
  await page.waitFor(() => window.SilinxApp.S.project?.name === 'SysWorkers' && window.SilinxApp.S.modules?.length, [], { what: 'the project' });
  if (process.env.SILINX_UI_INTERFACE !== 'ise') await page.click('#task-switch .task-btn[data-task="emu"]');
  await countWorkers(page);
  // (opened, then Run, Step and Power cycle at once, while it compiles)
  await open(page);
  await page.eval((d) => { const e = window.SilinxApp.findDoc(d).emulator; e.run(); e.step(); e.restart(); }, DOC);
  await page.waitFor((d) => window.SilinxApp.findDoc(d)?.emulator?.state()?.now > 0, [DOC], { what: 'running', timeout: 90000 });
  const w = await workers(page);
  assert.equal(w.made - w.ended, 1, `one worker live: ${JSON.stringify(w)}`);
  // (closed: its worker too)
  await page.eval((d) => window.SilinxApp.closeDoc(window.SilinxApp.findDoc(d)), DOC);
  await page.waitFor(() => window.__workers.made === window.__workers.ended, [], { what: 'no worker left', timeout: 30000 });
  // (opened again and closed at once, while it compiles: the worker made after the tab closed, closed)
  const before = (await workers(page)).made;
  await open(page);
  await page.eval((d) => window.SilinxApp.closeDoc(window.SilinxApp.findDoc(d)), DOC);
  await page.waitFor((n) => window.__workers.made > n, [before], { what: 'its compile done, a worker made', timeout: 90000 });
  await page.waitFor(() => window.__workers.made === window.__workers.ended, [], { what: 'that worker closed', timeout: 30000 });
});

uiTest('#6254 Pause while a frame runs: its time shown; Step then one clock cycle of the FPGA (20 ns)', E, async (page) => {
  await makeProject(env, { name: 'SysPause', template: 'uart-avr' });
  await page.setViewport(1680, 1050);
  await page.openProject('SysPause');
  await page.waitFor(() => window.SilinxApp.S.project?.name === 'SysPause' && window.SilinxApp.S.modules?.length, [], { what: 'the project' });
  if (process.env.SILINX_UI_INTERFACE !== 'ise') await page.click('#task-switch .task-btn[data-task="emu"]');
  await open(page);
  await page.waitFor((d) => window.SilinxApp.findDoc(d)?.emulator?.state()?.running === true && window.SilinxApp.findDoc(d).emulator.state().now > 0, [DOC], { what: 'running', timeout: 90000 });
  // (paused in the animation frame after the emulator's: its frame's run in flight)
  await page.eval((d) => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => { window.SilinxApp.findDoc(d).emulator.pause(); r(); }))), DOC);
  // (the frame in flight landed: its pause said, at its time; not a time that looks settled, a slow runner's frame longer
  // than two looks)
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((l) => /^Emulate System: paused at \d/.test(l.textContent.trim())), [], { what: 'the pause said', timeout: 30000 });
  const t0 = (await state(page)).now;
  await emu(page, 'step');
  const t1 = (await state(page)).now;
  assert.equal(Math.round(t1 - t0), 20000, `one clock cycle: ${t0} → ${t1}`);
  // (Run, then Pause and Step at once, in the frame after the emulator's: the Step waits for the frame in flight, not
  // dropped; a second Step one cycle more)
  await emu(page, 'run');
  await page.waitFor((d, t) => window.SilinxApp.findDoc(d).emulator.state().now > t, [DOC, t1], { what: 'running again', timeout: 30000 });
  const before = (await state(page)).now;
  await page.eval((d) => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(async () => { const e = window.SilinxApp.findDoc(d).emulator; e.pause(); await e.step(); r(); }))), DOC);
  const t2 = (await state(page)).now;
  assert.ok(t2 > before, `the Step not dropped: ${before} → ${t2}`);
  await emu(page, 'step');
  assert.equal(Math.round((await state(page)).now - t2), 20000);
});
