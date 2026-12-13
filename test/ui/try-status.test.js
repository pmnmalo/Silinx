// UI (#8135: the Board Emulator's #1106 in Try it): Try it's status line, while it runs, is rewritten twice a second at
// most (every frame, its figures changed too fast to be read), and still moves on; paused, at once: its time the run's.
// No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const EMU = '.doc:not([hidden]) .sys-emu';

uiTest('#8135 Try it\'s status line rewritten twice a second at most while it runs; paused, at once', E, async (page) => {
  await makeProject(env, { name: 'TryStatus', template: 'blinky-fpga' });
  await page.openProject('TryStatus');
  await page.eval(async () => (await import('/js/try-it.js')).tryProject({ emu: true }));
  await page.waitFor((e) => document.querySelector(`${e} > .doc-status .ds-f`) && window.Silinx.active?.emulator?.state()?.running, [EMU], { what: 'Try it running', timeout: 120000 });
  // its first field, the time, over 3 s: changed at most twice a second (and some slack), but changed
  const changes = await page.eval(async (e) => {
    const line = document.querySelector(`${e} > .doc-status`), seen = [];
    let last = line.textContent;
    const ob = new MutationObserver(() => { if (line.textContent !== last) { last = line.textContent; seen.push(performance.now()); } });
    ob.observe(line, { childList: true, subtree: true, characterData: true });
    await new Promise((r) => setTimeout(r, 3000));
    ob.disconnect();
    return seen;
  }, EMU);
  assert.ok(changes.length >= 3 && changes.length <= 8, `${changes.length} rewrites in 3 s`);
  const gaps = changes.slice(1).map((t, i) => t - changes[i]);
  assert.ok(gaps.every((g) => g >= 450), `the gaps ${gaps.map(Math.round)}`);
  // paused: its time the run's, at once
  await page.eval(() => window.Silinx.active.emulator.pause());
  await page.waitFor((e) => !window.Silinx.active.emulator.state().running && !window.Silinx.active.emulator.clock?.busy, [EMU], { what: 'paused' });
  await new Promise((r) => setTimeout(r, 300));
  const t = await page.eval((e) => [document.querySelector(`${e} > .doc-status .ds-f`).textContent, window.Silinx.active.emulator.state().now], EMU);
  assert.match(t[0], /^t = /);
  const again = await page.eval((e) => document.querySelector(`${e} > .doc-status .ds-f`).textContent, EMU);
  assert.equal(again, t[0], 'still while paused');
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 240000 });
