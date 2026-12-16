// UI (#8606): Simulate Bench of the example uart-fpga-pico for its 100 ms by default ends while its Pico's CircuitPython is
// still booting (about 270 ms): no byte on its cables, and the console says so, with how long to run (the MCP's simulate's
// line, test/mcp-bench-starting.test.js); run on to 200 ms in Portuguese, said in Portuguese; on to 400 ms, the Pico's
// line sent and echoed, nothing more said. The firmware's files from the tests' shared folder (SILINX_RP2040_CACHE).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';

process.env.SILINX_RP2040_CACHE ??= path.join(os.tmpdir(), 'silinx-rp2040');
let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const SIM = '.doc:not([hidden])', FILE = 'bench/bench.circ.json', ID = `syssim:${FILE}`;
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
const starting = async (page) => (await lines(page)).filter((l) => /still starting|ainda estava a arrancar/.test(l));
// Run (its time), until the run has ended at `ms`
async function runTo(page, ms) {
  await page.click(`${SIM} .sys-run-for`);
  await page.waitFor((id, t) => { const s = window.SilinxApp.findDoc(id)?.sim?.state(); return s && !s.running && s.now >= t * 1e9; }, [ID, ms], { what: `the run at ${ms} ms`, timeout: 180000 });
}

uiTest('#8606 Simulate Bench of uart-fpga-pico for 100 ms: its Pico still starting, said in the console with its boot time and how long to run; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'PicoBoot', template: 'uart-fpga-pico' });
  await page.setViewport(1440, 900);
  await page.openProject('PicoBoot');
  await page.eval((f) => import('/js/bench-sim-open.js').then((m) => { m.openSystemSimulation(f); }), FILE);
  await page.waitFor((d, id) => window.Silinx.active?.id === id && document.querySelector(`${d} .sys-run-for`), [SIM, ID], { what: 'the simulation view', timeout: 120000 });
  assert.equal(await page.eval((d) => document.querySelector(`${d} .sys-run-for`).textContent, SIM), 'Run 100 ms');
  await runTo(page, 100);
  let s = await page.eval((id) => window.SilinxApp.findDoc(id).sim.state(), ID);
  assert.deepEqual([s.traffic.map((t) => [t.wire, t.total ?? t.bytes.length]), s.warnings, s.errors], [[['serial_pico', 0], ['serial_fpga', 0]], [], []]);
  assert.deepEqual(await starting(page), ['Simulate Bench: pico was still starting when the run ended at 100 ms (its CircuitPython firmware boots in about 270 ms): run it for 400 ms or more']);
  // (on to 200 ms in Portuguese: still starting, said in Portuguese)
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await runTo(page, 200);
    assert.deepEqual((await starting(page)).slice(1), ['Simular a Bancada: pico ainda estava a arrancar quando a simulação terminou aos 200 ms (o seu firmware CircuitPython arranca em cerca de 270 ms): simule durante 400 ms ou mais']);
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  // (on to 400 ms, as it says: the Pico's line sent and echoed, nothing more said)
  await runTo(page, 300);
  await runTo(page, 400);
  s = await page.eval((id) => window.SilinxApp.findDoc(id).sim.state(), ID);
  assert.deepEqual(s.starting, []);
  assert.equal((await starting(page)).length, 2);
  assert.deepEqual(s.traffic.map((t) => [t.wire, t.total ?? t.bytes.length]), [['serial_pico', 22], ['serial_fpga', 23]]);
  assert.deepEqual([s.warnings, s.errors], [[], []]);
});
