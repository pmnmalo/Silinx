// UI (#8135: the Board Emulator's #1106 in Try it; the bench's Try it since #8372): Try it's status line, while it runs, is rewritten twice a second at
// most (every frame, its figures changed too fast to be read), and still moves on; paused, at once: its time the run's.
// No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { tryOwnOnBench } from './try-device.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
// (the bench's status line, its time field; the Try it bar, #8372)
const TIME = '.doc:not([hidden]) .doc-status .circ-time', BAR = '.doc:not([hidden]) .try-panel';

uiTest('#8135 Try it\'s status line rewritten twice a second at most while it runs; paused, at once', E, async (page) => {
  await makeProject(env, { name: 'TryStatus', template: 'blinky-fpga' });
  await page.openProject('TryStatus');
  await tryOwnOnBench(page);
  await page.waitFor((t) => /^t = /.test(document.querySelector(t)?.textContent ?? ''), [TIME], { what: 'Try it running, its time in the status line', timeout: 120000 });
  // its time over 3 s: changed at most twice a second (and some slack), but changed
  const changes = await page.eval(async (t) => {
    const line = document.querySelector(t).parentElement, seen = [];
    let last = document.querySelector(t).textContent;
    const ob = new MutationObserver(() => { const x = document.querySelector(t)?.textContent; if (x !== last) { last = x; seen.push(performance.now()); } });
    ob.observe(line, { childList: true, subtree: true, characterData: true });
    await new Promise((r) => setTimeout(r, 3000));
    ob.disconnect();
    return seen;
  }, TIME);
  assert.ok(changes.length >= 3 && changes.length <= 8, `${changes.length} rewrites in 3 s`);
  const gaps = changes.slice(1).map((t, i) => t - changes[i]);
  assert.ok(gaps.every((g) => g >= 450), `the gaps ${gaps.map(Math.round)}`);
  // paused (the Try it bar's Pause): its time the run's, at once, and still
  await page.click(`${BAR} .sysemu-run`);
  await page.waitFor((b) => /Run/.test(document.querySelector(`${b} .sysemu-run`).textContent), [BAR], { what: 'paused' });
  await new Promise((r) => setTimeout(r, 300));
  const t = await page.eval((x) => [document.querySelector(x).textContent, window.Silinx.active.circuitEditor.sim().time], TIME);
  assert.equal(t[0], `t = ${t[1]} ns`, 'its time the run\'s');
  await new Promise((r) => setTimeout(r, 600));
  assert.equal(await page.eval((x) => document.querySelector(x).textContent, TIME), t[0], 'still while paused');
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 240000 });
