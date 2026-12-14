// UI (#8350): a circuit's Try it started with the task view's side panel, the console and both of the Circuit editor's
// panels (Parts, Properties) folded runs as it does with them open: the breadboard example's SW0 on and BTN0 held, its
// 1 Hz clock ticks, its time moves on and its LEDs light. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, tick } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';

uiTest('#8350 a circuit\'s Try it started with every side panel folded: its clock ticks, its LEDs light', E, async (page) => {
  await makeProject(env, { name: 'FoldedTry', template: 'breadboard-circuit' });
  await page.setViewport(1280, 800);
  await page.openProject('FoldedTry');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor((ed) => document.querySelector(`${ed} [data-id=B1]`), [ED], { what: 'the circuit editor' });
  // the task view's side panel and console folded, then the editor's Parts and Properties
  for (const act of ['side', 'console']) {
    if (await page.eval((a) => document.documentElement.dataset.layout === 'tasks' && document.documentElement.dataset[a] === 'open', act)) await page.click(`#task-view [data-act=${act}]`);
  }
  await tick(300);
  await page.eval((ed) => { for (const b of document.querySelectorAll(`${ed} .asm-fold`)) b.click(); }, ED);
  assert.deepEqual(await page.eval((ed) => ['parts-folded', 'props-folded'].map((c) => document.querySelector(ed).classList.contains(c)), ED), [true, true]);
  await page.click(`${ED} .circ-sim-btn`);
  await page.waitFor((ed) => document.querySelector(ed).classList.contains('circ-simulating'), [ED], { what: 'trying it' });
  await page.eval(() => window.Silinx.active.circuitEditor.fit());
  const at = (sel) => page.eval((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, sel);
  await page.click(await at(`${ED} [data-id=S1] .circ-sw-body`));
  const btn = await at(`${ED} [data-id=B1] .circ-btn-body`);
  await page.mouse('mousePressed', btn.x, btn.y);
  const t0 = await page.eval(() => window.Silinx.active.circuitEditor.sim().time);
  await page.waitFor((t) => window.Silinx.active.circuitEditor.sim().time >= t + 2e9, [t0], { what: 'its clock ticking', timeout: 15000 });
  await page.waitFor((e) => document.querySelectorAll(`${e} .circ-led.lit`).length >= 1, [ED], { what: 'a LED lit', timeout: 15000 });
  await page.mouse('mouseReleased', btn.x, btn.y);
  assert.deepEqual((await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent))).filter((l) => /^(WARNING|ERROR)/.test(l)), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
}, { timeout: 120000 });
