// UI (#8559, #8560): the processor examples Pedro tried, on the local server: projects of clock-pico (a Raspberry Pi Pico in
// MicroPython, rp2040js on its firmware) and clock-esp32 (an ESP32 DevKitC in MicroPython), each device's Try it from its
// row runs its bench in the bench's Web Worker, which reads the Pico's firmware and starts the ESP32's engine from the
// addresses the page gave it (core/worker-assets.js): the bench runs, its board's pins set by the program, no error (in the
// browser edition, before: "Failed to parse URL from /vendor/rp2040/rp2040-bootrom-b1.bin", "Failed to construct 'Worker':
// '/js/esp32-worker.js' is not a valid URL."; test/ui/standalone-esp32.test.js). The warnings: the emulation's rate's alone,
// where the machine is loaded. The Pico's firmware from the tests' shared folder (SILINX_RP2040_CACHE).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';
import { runRowItem } from './row-menu.js';

process.env.SILINX_RP2040_CACHE ??= path.join(os.tmpdir(), 'silinx-rp2040');
let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const RATE = /^WARNING: Try it: \S+: the emulation runs at [\d.]+× real time \(1 device\), slowed down to keep up: Silinx on your computer \(its release's zip, run with Node\.js\) runs it faster$/;
// (Try it on the bench's drawing in front, bench/bench.circ.json in the examples, #8372: its run's time past 0; its boards' pins)
const running = () => { const ed = window.Silinx.active?.circuitEditor; return !!ed?.simulating() && (ed.sim()?.time ?? 0) > 0; };
const hasPin = (p) => Object.values(window.Silinx.active?.circuitEditor?.sim()?.boards() ?? {}).some((b) => b?.pins && p in b.pins);
const stop = () => { const ed = window.Silinx.active?.circuitEditor; if (ed?.simulating()) ed.toggleSim(); };

for (const { example, device, pin, engine } of [
  { example: 'clock-pico', device: 'pico', pin: 'GP0', engine: null },
  { example: 'clock-esp32', device: 'esp32', pin: 'GPIO13', engine: /^Try it: esp32: ESP32 esp32: MicroPython (on this thread \(JSPI\)|in a Worker \(Atomics\))\.$/ },
]) {
  uiTest(`#8559 #8560 ${example}: its device's Try it runs its bench, no error`, E, async (page) => {
    const name = `Try_${device}`;
    await makeProject(env, { name, template: example });
    await page.openProject(name);
    await page.leftTab('design');
    const n = await page.eval(() => document.querySelectorAll('#console-log .ln').length);
    await page.treeRow('#hier', device);
    await runRowItem(page, '#hier', device, 'Try it');
    await page.waitFor(running, [], { what: `${example} on the bench`, timeout: 180000 });
    await page.waitFor(hasPin, [pin], { what: `its ${pin}`, timeout: 120000 });
    const lines = await page.eval((k) => [...document.querySelectorAll('#console-log .ln')].slice(k).map((l) => l.textContent.trim()), n);
    assert.ok(lines.includes(`Try it: ${device}: ${device}, bench ready, 2 board(s).`), lines.join('\n'));
    if (engine) assert.ok(lines.some((l) => engine.test(l)), lines.join('\n'));
    const problems = lines.filter((l) => /^(WARNING|ERROR)/.test(l));
    assert.ok(problems.every((l) => RATE.test(l)) && problems.length <= 1, problems.join('\n'));
    await page.eval(stop);
    assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
  }, { timeout: 420000 });
}
