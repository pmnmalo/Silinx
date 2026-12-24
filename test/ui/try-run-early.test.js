// UI (#10403): the bench's Try it told to run, or to step, once its worker is ready and before its first state (time 0)
// comes, that state's answer held back by the test: by its bar's Run and Step, or by the owner of a shared project
// followed (web/js/circuit-try-bench.js follow): it waits for the state, then runs; before, "Cannot read properties of
// null (reading 'now')" in the console and a run that said it ran and stood still. Step leaves it paused after its step,
// the run it starts by itself once ready given up. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const BAR = '.doc:not([hidden]) .circuit-editor .circ-simbar';
const sim = (page) => page.eval(() => { const s = window.Silinx.active.circuitEditor.sim(); return { running: s.shared().running, time: s.time }; });
const problems = async (page) => [(await page.consoleText()).split('\n').map((l) => l.trim()).filter((l) => /^(WARNING|ERROR)/.test(l)), page.errors,
  page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text)];

const last = (page) => page.eval((b) => document.querySelector(`${b} .sysemu-run`).textContent, BAR);

// Try it on gates (the Basys2, its clock 20 ns), its worker's first run, to time 0, not asked of it until window.__first.go()
async function heldAtZero(page, name) {
  await makeProject(env, { name, template: 'gates-fpga' });
  await page.openProject(name);
  await page.waitFor(() => window.SilinxApp.S.modules?.length, [], { what: 'the project' });
  await page.eval(() => {
    const post = Worker.prototype.postMessage, held = window.__first = { go: null };
    Worker.prototype.postMessage = function (m, ...a) { if (m?.type === 'run' && m.until === 0) { Worker.prototype.postMessage = post; held.go = () => post.call(this, m, ...a); return; } post.call(this, m, ...a); };
    import('/js/try-it.js').then((m) => m.tryIt({}));
  });
  await page.waitFor((b) => window.__first.go && document.querySelector(`${b} .sysemu-run`), [BAR], { what: 'the first state held back', timeout: 120000 });
}
const goesOn = async (page) => {
  await page.waitFor(() => { const s = window.Silinx.active.circuitEditor.sim(); return s.shared().running && s.time > 0; }, [], { what: 'it runs', timeout: 20000 });
  const t = (await sim(page)).time;
  await page.waitFor((x) => window.Silinx.active.circuitEditor.sim().time > x, [t], { what: 'its time goes on', timeout: 20000 });
};

uiTest('#10403 regression: Try it\'s Run pressed before its first state comes: no error, it runs', E, async (page) => {
  await heldAtZero(page, 'EarlyRun');
  await page.click(`${BAR} .sysemu-run`);
  await new Promise((r) => setTimeout(r, 300));
  await page.eval(() => window.__first.go());
  await goesOn(page);
  assert.deepEqual(await problems(page), [[], [], []]);
}, { timeout: 180000 });

uiTest('#10403 regression: Try it\'s Step pressed before its first state comes: one clock cycle, then paused; Run runs it; Step, then Run before it comes: it runs', E, async (page) => {
  await heldAtZero(page, 'EarlyStep');
  await page.click(`${BAR} .sysemu-step`);
  await new Promise((r) => setTimeout(r, 300));
  await page.eval(() => window.__first.go());
  await page.waitFor(() => window.Silinx.active.circuitEditor.sim().time > 0, [], { what: 'its step', timeout: 20000 });
  await new Promise((r) => setTimeout(r, 1000));
  assert.deepEqual([await sim(page), await last(page)], [{ running: false, time: 20 }, '▶ Run']);
  await page.click(`${BAR} .sysemu-run`);
  await goesOn(page);
  assert.deepEqual(await problems(page), [[], [], []]);
  await heldAtZero(page, 'EarlyStepRun');
  await page.click(`${BAR} .sysemu-step`);
  await page.click(`${BAR} .sysemu-run`);
  await page.eval(() => window.__first.go());
  await goesOn(page);
  assert.deepEqual(await problems(page), [[], [], []]);
}, { timeout: 240000 });
