// UI (#7852, #7785's decision 1: the bench's Try it runs the whole bench): a device in one of the bench's sub-circuits runs
// with the bench. uart-fpga-pico's Pico moved into the project's circuit station.circ.json, placed on the bench as U1, its
// cable to the FPGA's UART kept on the bench: Try it on the bench says the Pico ready with the FPGA, and the Pico's line
// reaches the FPGA, whose LEDs show its last byte (\n, 0x0A: LD1 and LD3). Before, the bench's run left the Pico out
// (and Try it, with no device on the bench's own drawing, ran its circuit alone). No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';
import { generateCircuit } from '../../core/circuit-hdl.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden])';
const ROOT = path.resolve(import.meta.dirname, '../..');

// the example's bench with its Pico moved into station.circ.json (its HDL beside it), U1 on the bench
function files() {
  const bench = JSON.parse(fs.readFileSync(path.join(ROOT, 'examples/uart-fpga-pico/bench/bench.circ.json'), 'utf8'));
  const pico = bench.parts.find((p) => p.type === 'pico');
  const station = { format: 'silinx-circuit', version: 1, name: 'station', lang: 'vhdl', parts: [{ ...pico, x: 0, y: 0 }], wires: [], generatedFile: 'station.vhd' };
  bench.parts = [...bench.parts.filter((p) => p !== pico), { id: 'U1', type: 'module:station', x: 0, y: 0 }];
  return { 'station.circ.json': JSON.stringify(station, null, 2), 'station.vhd': generateCircuit(station, 'vhdl').code, 'bench.circ.json': JSON.stringify(bench, null, 2) };
}

uiTest('#7852 the bench\'s Try it runs a device in one of its sub-circuits: the Pico in U1 sends its line, the FPGA\'s LEDs show it', E, async (page) => {
  await makeProject(env, { name: 'TrySub', template: 'uart-fpga-pico', files: files() });
  await page.openProject('TrySub');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor(() => window.Silinx.project?.name === 'TrySub' && !!window.Silinx.active?.circuitEditor, [], { what: 'the bench open' });
  // (a multi-device project's bench opens on its components, #6590)
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-comp-btn`)?.classList.contains('active'), [ED], { what: 'its components', timeout: 30000 });
  await page.click(`${ED} .circ-comp-btn`);
  await page.waitFor((ed) => { const b = document.querySelector(`${ed} .circ-sim-btn`); return b && !b.disabled && !document.querySelector(`${ed} .circ-comp-btn.active`); }, [ED], { what: 'Try it enabled', timeout: 30000 });
  await page.click(`${ED} .circ-sim-btn`);
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((x) => /Try it: bench: (fpga, pico|pico, fpga)(, \S+)* ready, \d board\(s\)\.$/.test(x.textContent)), [], { what: 'the bench ready, the Pico with it', timeout: 120000 });
  await page.waitFor((ed) => document.querySelectorAll(`${ed} [data-kind="part"][data-id="F1"] .circ-bd-led.circ-bd-on`).length === 2, [ED], { what: 'LD1 and LD3 lit', timeout: 90000 });
  await page.click(`${ED} .circ-sim-btn`);
  await page.waitFor((ed) => !!document.querySelector(`${ed} .circ-simbar[hidden]`), [ED], { what: 'Try it off' });
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 300000 });
