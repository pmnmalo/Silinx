// UI (#9232, phase 4): an ESP32-C3's program in C on the local server: a new project's device in C, its bench checked, its row's
// Try it building its firmware first (clang for the RISC-V) and running it on the bench (silinx-riscv's modules, asked of the
// server): its LED on GPIO2 blinking, its hello in its terminal; then its Build by the local server and by the browser
// edition, the same .hex. No warnings but
// a slow machine's, nothing in the browser's console.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { processorProject } from '../../core/processor-board.js';
import { setupUi, uiTest, makeProject } from './harness.js';
import { browserEdition } from './browser-edition.mjs';
import { runRowItem } from './row-menu.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });

// (the emulation slowed down to keep up: this computer's speed, not the design's, as test/ui/bench-firmware-trust.test.js)
const RATE = /^WARNING: Try it: esp32c3: the emulation runs at [\d.]+× real time \(1 device\), slowed down to keep up$/;
const TERM = '.doc:not([hidden]) .circ-simbar .circ-run-panels .sys-term-out';
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent.trim()));
const led = (v) => Object.values(window.Silinx.active?.circuitEditor?.sim()?.boards() ?? {}).some((b) => b?.pins?.GPIO2 === v);
const build = async (page, n) => {
  await page.waitFor(async (m) => !(await import(m)).procState.busy, ['/js/state-proc.js'], { what: 'no process running' });
  await page.treeRow('#procs', 'Build', { exact: true, dbl: true });
  await page.waitFor((k) => [...document.querySelectorAll('#console-log .ln')].filter((l) => l.textContent.trim() === 'Process "Build (esp32c3)" completed successfully').length >= k, [n], { what: `Build ${n}`, timeout: 120000 })
    .catch(async (e) => { throw new Error(`${e.message}\n${(await lines(page)).slice(-14).join('\n')}`); });
};

uiTest('#9232 an ESP32-C3 in C: its bench checked, its Try it builds it and runs it, its LED and its hello; the browser edition the same .hex', () => env, async (page) => {
  const made = processorProject({ name: 'EspC3C', files: [] }, 'esp32-c3-devkitm', { languages: { python: 'c' } });
  await makeProject(env, { name: 'EspC3C', template: 'empty', files: Object.fromEntries(made.writes.map((w) => [w.path, w.text])) });
  const pj = await env.server.api('GET', '/api/projects/EspC3C');
  await env.server.api('PUT', '/api/projects/EspC3C', { ...pj, fileTree: undefined, board: 'esp32-c3-devkitm', constraints: null, top: '', devices: made.project.devices });
  await page.openProject('EspC3C');
  await page.leftTab('design');
  await page.treeRow('#hier', 'esp32c3', { exact: true });
  await page.eval(async () => (await import('/js/bench-open.js')).checkBench('bench.circ.json'));
  assert.ok((await lines(page)).includes('Process "Check Bench" completed successfully'), (await lines(page)).join('\n'));

  await runRowItem(page, '#hier', 'esp32c3', 'Try it');
  await page.waitFor(led, [1], { what: 'its LED on', timeout: 180000 }).catch(async (e) => { throw new Error(`${e.message}\n${(await lines(page)).slice(-14).join('\n')}`); });
  await page.waitFor(led, [0], { what: 'its LED off', timeout: 120000 });
  await page.waitFor(led, [1], { what: 'its LED on again', timeout: 120000 });
  assert.deepEqual(await page.eval((s) => [...document.querySelectorAll(s)].map((t) => [t.dataset.term, t.textContent.trim()]), TERM), [['esp32c3.usb', 'Hello from the ESP32-C3-DevKitM-1']]);
  const said = await lines(page);
  for (const l of ["Building esp32c3's firmware first (no esp32c3/build/esp32c3.hex yet)", 'Try it: esp32c3: esp32c3 ready, 1 board(s).']) assert.ok(said.includes(l), `${l}\n${said.join('\n')}`);
  await page.eval(() => { const ed = window.Silinx.active?.circuitEditor; if (ed?.simulating()) ed.toggleSim(); });

  const hex = path.join(env.server.workspace, 'EspC3C/esp32c3/build/esp32c3.hex');
  await page.leftTab('design');
  await page.treeRow('#hier', 'esp32c3', { exact: true });
  fs.rmSync(hex);
  await build(page, 2);   // (Try it's own the first)
  const server = fs.readFileSync(hex, 'utf8');
  fs.rmSync(hex);
  await page.eval(browserEdition, true);
  await page.eval(() => { globalThis.SILINX_ASSETS = new URL('/', location.href).href; });   // (clang-riscv served here, as the editions' LAYOUT says)
  try {
    await page.eval(async () => { await (await import('/js/project.js')).reloadProject(); });
    await build(page, 3);
    assert.equal(fs.readFileSync(hex, 'utf8'), server, 'the same firmware');
  } finally {
    await page.eval(browserEdition, false);
    await page.eval(() => { delete globalThis.SILINX_ASSETS; });
  }
  const problems = (await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l));
  assert.ok(problems.every((l) => RATE.test(l)) && problems.length <= 1, problems.join('\n'));
  assert.deepEqual(page.console.filter((c) => /^(error|warn)/.test(c.type)).map((c) => c.text), []);
}, { timeout: 420000 });
