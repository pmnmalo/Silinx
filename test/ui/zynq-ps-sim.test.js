// UI (#4689, part 5b of #4688): a Zynq's PS simulated in the local server's page (cross-origin isolated): the uart-zynq
// example's bench, Simulate Bench (syssim:bench.circ.json): its PS's program run by the C interpreter in a Worker
// (web/js/zynq-ps-worker.js), its hello on the terminal its PS UART is linked to, the wire's bytes said; no warnings.
// The bench's Try it (on its drawing, #8372): the same hello on its terminal. The regs-zynq example (part 5c): its PS drives its PL's counter through
// the register map, the counts it reads back on the terminal.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setupUi, uiTest, makeProject } from './harness.js';
import { tryBenchItself } from './try-device.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden])';
const BENCH = 'bench.circ.json', SIM = `syssim:${BENCH}`;
const HELLO = 'Hello from the Cortex-A9 of Digilent Zybo Z7\r\n';
const state = (page) => page.eval((id) => window.SilinxApp.findDoc(id)?.sim?.state() ?? null, SIM);

// the example's project opened (its System its bench's); ms: its Simulation Properties' run (Run <ms> ms), 100 by default
async function openBench(page, name, template = 'uart-zynq', files = {}, ms = null) {
  await makeProject(env, { name, template, files });
  if (ms) {
    const api = env.server.api, enc = encodeURIComponent, pj = await api('GET', `/api/projects/${enc(name)}`);
    delete pj.fileTree;
    pj.system = { ...pj.system, simulate: { ...pj.system?.simulate, ms } };
    await api('PUT', `/api/projects/${enc(name)}`, pj);
  }
  await page.openProject(name);
}
// Simulate Bench: its simulation in a document of its own
async function simulateBench(page) {
  await page.eval((b) => import('/js/bench-sim-open.js').then((m) => { m.openSystemSimulation(b); }), BENCH);
  await page.waitFor((ed, id) => window.Silinx.active?.id === id && document.querySelector(`${ed} .sys-run-for`), [ED, SIM], { what: 'the simulation view' });
}

uiTest('#4689 the uart-zynq example: Simulate Bench, its PS\'s program run in a Worker, its hello on the terminal; no warnings', E, async (page) => {
  await openBench(page, 'ZynqSim');
  await simulateBench(page);
  await page.click(`${ED} .sys-run-for`);
  await page.waitFor((ed, hello, id) => document.querySelector(`${ed} .sys-term-out[data-term="term"]`)?.textContent === hello && !window.SilinxApp.findDoc(id).sim.state()?.running, [ED, HELLO, SIM], { what: 'the hello', timeout: 240000 });
  const s = await state(page);
  assert.deepEqual([s.warnings, s.errors, s.traffic.map((t) => [t.wire, String.fromCharCode(...t.bytes.map((b) => b.byte))])], [[], [], [['serial_zybo_ps', HELLO], ['serial_term', '']]]);
  const lines = await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent.trim()).filter(Boolean));
  assert.deepEqual(lines.filter((l) => /^(ERROR|WARNING)/.test(l)), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 300000 });

uiTest('#4689 the uart-zynq example: the bench\'s Try it, its PS\'s hello on the terminal; no warnings', E, async (page) => {
  await openBench(page, 'ZynqEmu');
  await page.waitFor(async () => !!(await import('/js/design-bench.js')).shownSystem()?.system, [], { what: 'the System read' });
  const from = await page.eval(() => document.querySelectorAll('#console-log .ln').length);
  await tryBenchItself(page);
  // (at Max speed, #9004: its PS's program, run by the C interpreter, goes at some 0.015× real time, and a run held below
  // half its rate for 5 s is said in the console, rightly; at Max speed a run is unpaced, no rate to fall below)
  await page.eval((b) => { const s = document.querySelector(`${b} .sysemu-speed`); s.value = 'max'; s.dispatchEvent(new Event('change')); }, '.doc:not([hidden]) .circ-simbar');
  // (its terminal: the bench's Terminal part's text, or the panel's terminal of one its drawing does not show)
  await page.waitFor((hello) => Object.values(window.Silinx.active.circuitEditor.sim().boards()).some((b) => b.text === hello)
    || [...document.querySelectorAll('.doc:not([hidden]) .try-panel .sys-term-out')].some((t) => t.textContent === hello), [HELLO], { what: 'the hello', timeout: 120000 });
  assert.deepEqual((await page.eval((n) => [...document.querySelectorAll('#console-log .ln')].slice(n).map((l) => l.textContent), from)).filter((l) => /^(WARNING|ERROR)/.test(l)), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 300000 });

uiTest('#4689 the regs-zynq example: Simulate Bench, its PS driving its PL\'s counter through the register map, the counts it reads back on the terminal; no warnings', E, async (page) => {
  // (its period 10 clocks of FCLK0, its delay between prints 200 iterations: seconds of the A9 else; its run 12 ms, #7087: its
  // title and two counts at 115200 baud take 8 ms, and the default 100 ms printed some 70 counts, taking minutes to simulate)
  const src = fs.readFileSync(path.join(ROOT, 'examples/regs-zynq/zybo/ps/main.c'), 'utf8').replace('CNT_PERIOD = 12500000u;', 'CNT_PERIOD = 10u;').replace('i < 20000000u', 'i < 200u');
  await openBench(page, 'ZynqRegs', 'regs-zynq', { 'zybo/ps/main.c': src }, 12);
  await simulateBench(page);
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .sys-run-for`).textContent, ED), 'Run 12 ms');
  await page.click(`${ED} .sys-run-for`);
  await page.waitFor((ed, id) => (document.querySelector(`${ed} .sys-term-out[data-term="term"]`)?.textContent.match(/count: \d+\r\n/g) || []).length >= 2 && !window.SilinxApp.findDoc(id).sim.state()?.running, [ED, SIM], { what: 'two counts', timeout: 240000 });
  const text = await page.eval((ed) => document.querySelector(`${ed} .sys-term-out[data-term="term"]`).textContent, ED);
  // (counting: each count past the one before by the line between them's time, 16 bits wrapping)
  const counts = [...text.matchAll(/count: (\d+)\r\n/g)].map((m) => Number(m[1]));
  assert.ok(text.startsWith('The PL\'s counter, driven by the Cortex-A9 of Digilent Zybo Z7\r\n') && counts.every((c, i) => i === 0 ? c > 0 : (c - counts[i - 1] + 65536) % 65536 > 5000), text);
  const s = await state(page);
  assert.deepEqual([s.warnings, s.errors], [[], []]);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 300000 });
