// UI (#5215): a circuit in a System, in the uart-avr example's project: its bench (#6328, #6590: the System's circuit,
// where the System editor's circuit node was) with an LED from the Uno's D8 to its GND. Check Bench: the example's warning
// only (the Uno joins something); Simulate Bench: the Uno shows each byte the FPGA echoes on D8..D13, the LED on D8 lit and
// dark, its line in the console when the run stops. (The System editor's Circuit tool, its node's box and Properties, its
// SPI clock's field, #5384, were the System editor's, gone; the bench's spiHz has no field in the Circuit editor.) The
// simulation's Run in Portuguese; no other warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';
import { ROOT } from '../examples-lib.mjs';
import { PARTS } from '../../core/circuit-parts.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const SIM = '.doc:not([hidden])';
const BENCH = 'bench.circ.json';
// the example's bench (its Uno M1 at 0,0) with an LED from its D8 to its GND
const uno = (name) => { const q = PARTS['arduino-uno'].pins.find((x) => x.name === name); return [q.dx, q.dy]; };
const EX = JSON.parse(fs.readFileSync(path.join(ROOT, 'examples', 'uart-avr', 'bench/bench.circ.json'), 'utf8'));
const WITH_LED = { ...EX, parts: [...EX.parts, { id: 'D1', type: 'led', x: 9, y: -4, color: 'green' }],
  wires: [{ id: 'w1', points: [uno('D8'), [9, -4]], color: 'blue' }, { id: 'w2', points: [[10, -4], uno('GND')], color: 'black' }] };
const consoleLines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent.trim()).filter(Boolean));
const HOT = 'WARNING: serial: uno\'s D1, a 5 V output, drives fpga\'s rx (pin J3), a 3.3 V input of the FPGA (LVCMOS33): a level shifter or a divider on the real boards';

uiTest('#5215 a circuit in a System: its bench\'s LED on the Uno\'s D8, checked, simulated (lit and dark); Portuguese', E, async (page) => {
  await makeProject(env, { name: 'CoCirc', template: 'uart-avr', files: { [BENCH]: JSON.stringify(WITH_LED, null, 2) } });
  await page.openProject('CoCirc');
  // Check Bench: the example's warning only (the Uno reached by the circuit)
  await page.eval((f) => import('/js/system-open.js').then((m) => m.checkBench(f)), BENCH);
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((l) => l.textContent.trim().startsWith('Process "Check Bench" completed')), [], { what: 'Check Bench' });
  const run = await page.eval(() => { const ls = [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent.trim()).filter(Boolean); return ls.slice(ls.lastIndexOf('Started : "Check Bench" of bench.circ.json.')); });
  assert.deepEqual(run, ['Started : "Check Bench" of bench.circ.json.', HOT, 'Process "Check Bench" completed successfully with 1 warning(s)']);
  // Simulate Bench, 100 ms: the LED on D8 (the bit 0 of each byte the FPGA echoes) lit and dark; its line when the run stops
  await page.eval((f) => import('/js/system-sim-open.js').then((m) => m.openSystemSimulation(f)), BENCH);
  await page.waitFor((d) => document.querySelector(`${d} .sys-sim-doc .sys-run-for`), [SIM], { what: 'the simulation view' });
  await page.click(`${SIM} .sys-run-for`);
  await page.waitFor((id) => { const s = window.SilinxApp.findDoc(id)?.sim?.state(); return s && !s.running && s.now >= 100e9; }, [`syssim:${BENCH}`], { what: '100 ms run', timeout: 90000 });
  const s = await page.eval((id) => window.SilinxApp.findDoc(id).sim.state(), `syssim:${BENCH}`);
  assert.ok(s.circuits.bench.D1.times >= 2, JSON.stringify(s.circuits));
  assert.deepEqual([s.warnings, s.errors], [[], []]);
  assert.deepEqual(s.traffic.filter((t) => t.link === 'bench').map((t) => [t.wire, t.from, t.to]), [['bench_M1_D8', 'uno.D8', 'bench.M1:D8'], ['bench_M1_D8_back', 'bench.M1:D8', 'uno.D8']]);
  const lines = await consoleLines(page);
  assert.ok(lines.some((l) => /^Simulate Bench: circuit bench: D1 (on|off), lit \d+ time\(s\)$/.test(l)), lines.join('\n'));
  assert.deepEqual(lines.filter((l) => /^(WARNING|ERROR)/.test(l)), [HOT], 'Check Bench\'s alone');
  // in Portuguese: the simulation's Run
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await page.waitFor((d) => /^Correr \d+ ms$/.test(document.querySelector(`${d} .sys-run-for`)?.textContent.trim() ?? ''), [SIM], { what: 'Portuguese' });
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
}, { timeout: 180000 });
