// UI (#10369): the bench's Try it while its drawing's first view, its components' (#6590), still loads, its module held
// back by the test. Pressed once then, it runs, compiled once, whether the view loads before the run appears or after (a
// second press, as it compiles, stops it). The tests' own tryBenchItself presses it once the view is loaded, and once: it
// pressed it again until it ran, and one press more stopped the run it had started ("compiling…" said twice). No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { tryBenchItself, onBench, BENCH_DOC } from './try-device.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';
// (its run's lines of the console: compiled, ready)
const said = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((t) => /^Try it: bench: (compiling…|.* ready, )/.test(t)));
const ONCE = ['Try it: bench: compiling…', 'Try it: bench: uno, fpga ready, 2 board(s).'];
const noWarnings = (page) => assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);

// `act(release)` on the project `name` opened, its components' module held back until release()
async function heldBack(page, name, act) {
  await makeProject(env, { name, template: 'uart-avr' });
  const held = [];
  let open = false;
  const go = (requestId) => page.send('Fetch.continueRequest', { requestId });
  const off = page.cdp.on((m) => {
    if (m.sessionId !== page.sessionId || m.method !== 'Fetch.requestPaused') return;
    if (open) go(m.params.requestId).catch(() => {}); else held.push(m.params.requestId);
  });
  const release = async () => { open = true; await Promise.all(held.splice(0).map(go)); };
  await page.send('Network.enable');
  await page.send('Network.setCacheDisabled', { cacheDisabled: true });
  await page.send('Fetch.enable', { patterns: [{ urlPattern: '*/js/circuit-components.js*', requestStage: 'Request' }] });
  try {
    await page.openProject(name);
    await page.waitFor((n) => window.SilinxApp.S.project?.name === n && window.SilinxApp.S.modules?.length, [name], { what: 'the project' });
    await act({ release, held });
  } finally {
    await release().catch(() => {});
    await page.send('Fetch.disable');
    await page.send('Network.setCacheDisabled', { cacheDisabled: false });
    off();
  }
}
const until = async (ok, what) => { for (const t0 = Date.now(); !ok(); await new Promise((r) => setTimeout(r, 50))) if (Date.now() - t0 > 60000) throw new Error(`timed out waiting for ${what}`); };

for (const [name, when] of [['TryLoadBefore', 'before'], ['TryLoadAfter', 'after']]) {
  uiTest(`#10369 the bench's Try it pressed once while its components load, loaded ${when} the run appears: it runs, compiled once`, E, async (page) => {
    await heldBack(page, name, async ({ release, held }) => {
      await page.eval(async (p) => { await (await import('/js/drawings.js')).openCircuit(p); }, BENCH_DOC.slice('circ:'.length));
      await until(() => held.length, 'the components\' module asked for');
      await page.click(`${ED} .circ-sim-btn`);
      if (when === 'after') await page.waitFor(() => window.Silinx.active.circuitEditor.simulating(), [], { what: 'the run', timeout: 60000 });
      await release();
      await page.eval(() => window.Silinx.active.circuitEditor.ready);
      await onBench(page);
      assert.deepEqual(await said(page), ONCE);
      noWarnings(page);
    });
  }, { timeout: 180000 });
}

uiTest('#10369 regression: tryBenchItself presses Try it once the bench\'s components are loaded, not before, and once', E, async (page) => {
  await heldBack(page, 'TryLoadHelper', async ({ release, held }) => {
    const run = tryBenchItself(page);
    run.catch(() => {});   // (awaited below)
    await until(() => held.length, 'the components\' module asked for');
    await new Promise((r) => setTimeout(r, 2000));   // (time for a press too early to be seen)
    assert.deepEqual([await said(page), await page.eval(() => window.Silinx.active.circuitEditor.simulating())], [[], false]);
    await release();
    await run;
    assert.deepEqual(await said(page), ONCE);
    noWarnings(page);
  });
}, { timeout: 180000 });
