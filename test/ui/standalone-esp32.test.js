// UI (#7784): an ESP32 node in the browser edition. The site built (test/ui/site-lib.js) and served over HTTP: its assets hold
// Silinx's MicroPython build for the JSPI back end (assets/vendor/micropython-jspi/<release>/, the files pinned by their
// SHA-256), and the page tells the System's worker (a Blob's, whose address resolves no path) where it is. A blinky-esp32
// project made by New Project, its board's Try it runs its ESP32 on JSPI: its console's line, no error (before, "Failed to
// resolve module specifier '/vendor/micropython-jspi/micropython.mjs'"), LD0's pin toggling; the site's files the
// page asked. No warnings. The examples tried on the bench (#8559, #8560): clock-esp32 on the Worker + Atomics back end (?esp32=worker, the page cross-origin isolated by
// the site's service worker from its second load), its Worker started from its embedded text and its MicroPython from the
// site's assets (before: "Failed to construct 'Worker': '/js/esp32-worker.js' is not a valid URL."); clock-pico runs, its
// firmware and the RP2040's bootrom from the site's assets (#8581; before, an error that a Pico runs with the local server,
// #8560, and before that "Failed to parse URL from /vendor/rp2040/rp2040-bootrom-b1.bin"). The warnings: the emulation's
// rate's alone, where the machine is loaded.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setupUi, uiTest, ROOT } from './harness.js';
import { runRowItem } from './row-menu.js';
import { buildSite } from './site-lib.js';
import { MICROPYTHON_JSPI_FILES, MICROPYTHON_JSPI_RELEASE } from '../../core/micropython-jspi.js';
import { RP2040_FIRMWARE_RELEASE } from '../../core/rp2040-firmware.js';

// (Silinx's MicroPython build, #5658: downloaded once into the tests' shared folder, the site's build copies it)
process.env.SILINX_MICROPYTHON_JSPI_CACHE ??= path.join(os.tmpdir(), 'silinx-micropython-jspi');
// (a Pico's firmware the same way, #8581)
process.env.SILINX_RP2040_CACHE ??= path.join(os.tmpdir(), 'silinx-rp2040');

const DIR = `assets/vendor/micropython-jspi/${MICROPYTHON_JSPI_RELEASE}/`;
const PICO_DIR = `assets/vendor/rp2040/${RP2040_FIRMWARE_RELEASE}/`;   // (a Pico's firmware, #8581)
const WASM = `assets/vendor/micropython-wasm/${JSON.parse(fs.readFileSync(path.join(ROOT, 'node_modules/@micropython/micropython-webassembly-pyscript/package.json'), 'utf8')).version}/`;
let env, site;
// (the build's module served as JavaScript, as GitHub Pages serves a .mjs: the test's site serves no .mjs)
const route = async (req, res) => {
  const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, '');
  if (!(rel.startsWith(DIR) || rel.startsWith(WASM)) || !rel.endsWith('.mjs')) return false;
  site.served.push(rel);
  res.writeHead(200, { 'Content-Type': 'text/javascript', 'Access-Control-Allow-Origin': '*' }).end(fs.readFileSync(path.join(site.site, rel)));
  return true;
};
before(async () => {
  env = await setupUi({ server: false });
  if (env.skip) return;
  site = await buildSite(env.tmp, { route });
});
after(async () => { site?.close?.(); await env?.teardown?.(); });
const E = () => (site?.skip ? { skip: site.skip } : env);
// (Try it on the bench's drawing, #8372: its run's boards, by their parts)
const BOARDS = () => { const a = window.Silinx.active; return a?.id === 'circ:bench.circ.json' && a.circuitEditor?.simulating() ? Object.values(a.circuitEditor.sim().boards()) : null; };

uiTest('#7784 regression: the browser edition\'s Try it runs an ESP32 on JSPI, its MicroPython build from the site\'s assets', E, async (page) => {
  // (the site's assets: the build's files, each its pinned SHA-256)
  for (const f of MICROPYTHON_JSPI_FILES) assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(site.site, DIR, f.file))).digest('hex'), f.sha256, f.file);
  await page.goto(site.url);
  await page.booted({ devices: true, what: 'site boot' });
  // (New Project: the ESP32 type, its DevKitC, the blinky-esp32 example)
  await page.menu('File', 'New Project…');
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .kind-cards'), [], { what: 'New Project' });
  await page.fill('.dlg-overlay .board-type', 'esp32');
  await page.dialogButton('Next >');
  await page.waitFor(() => document.querySelector('.dlg-overlay .wiz-main h3')?.textContent === 'Create New Project', [], { what: 'Create New Project' });
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'WebEsp');
  await page.fill('.dlg-overlay .wiz-main select', 'blinky-esp32', { index: 0 });
  await page.dialogButton('Next >');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project?.name === 'WebEsp' && [...document.querySelectorAll('#hier .row .lbl')].some((e) => e.textContent === 'esp32'), [], { what: 'WebEsp open' });
  const before = await page.eval(() => document.querySelectorAll('#console-log .ln').length);
  // (its board's Try it: the board with its bench, #5898; Emulate Node's before #8051 phase 5; on the bench's drawing, #8372)
  // (its run's lines the bench's, Try it: bench, #8372)
  await page.treeRow('#hier', 'esp32');
  await runRowItem(page, '#hier', 'esp32', 'Try it');   // (its row's menu's: no Try it row of its Processes, #8444)
  await page.waitFor(`(${BOARDS})()?.some((b) => b.pins)`, [], { what: 'the board', timeout: 60000 });
  // (LD0's pin, GPIO13, high then low: the knight rider runs)
  for (const level of [1, 0]) await page.waitFor(`(${BOARDS})()?.some((b) => b.pins?.GPIO13 === ${level})`, [], { what: `GPIO13 ${level ? 'high' : 'low'}`, timeout: 60000 });
  const lines = await page.eval((n) => [...document.querySelectorAll('#console-log .ln')].slice(n).map((l) => l.textContent.trim()), before);
  assert.ok(lines.includes('Try it: bench: ESP32 esp32: MicroPython on this thread (JSPI).'), lines.join('\n'));
  // (no error; a warning only the emulation's rate where the machine is loaded, #7199: the run slowed down, said once)
  const problems = lines.filter((l) => /^(WARNING|ERROR)/.test(l));
  assert.ok(problems.length <= 1 && problems.every((l) => /^WARNING: Try it: (esp32|bench): the emulation runs at [\d.]+× real time \(1 device\), slowed down to keep up: Silinx on your computer \(its release's zip, run with Node\.js\) runs it faster$/.test(l)), problems.join('\n'));
  // (the build fetched from the site's assets)
  for (const f of MICROPYTHON_JSPI_FILES) assert.ok(site.served.includes(`${DIR}${f.file}`), `${f.file}: ${site.served.filter((p) => /micropython/.test(p)).join(', ')}`);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { url: () => 'about:blank', timeout: 600000 });

// the lines a run adds to the console from `n`
const linesFrom = (page, n) => page.eval((k) => [...document.querySelectorAll('#console-log .ln')].slice(k).map((l) => l.textContent.trim()), n);
const RATE = /^WARNING: Try it: bench: the emulation runs at [\d.]+× real time \(1 device\), slowed down to keep up: Silinx on your computer \(its release's zip, run with Node\.js\) runs it faster$/;
// an example opened by its link (#2826) and its device tried on the bench: the console's lines from before
async function tryExample(page, query, example, device) {
  await page.goto(`${site.url}?${query}#open=example:${example}`);
  await page.booted({ devices: true, what: `${example} boot` });
  await page.waitFor((d) => [...document.querySelectorAll('#hier .row .lbl')].some((e) => e.textContent === d), [device], { what: `${example} open` });
  const n = await page.eval(() => document.querySelectorAll('#console-log .ln').length);
  await page.treeRow('#hier', device);
  await runRowItem(page, '#hier', device, 'Try it');
  return n;
}

uiTest('#8559 regression: the browser edition: clock-esp32\'s Try it on the Worker + Atomics back end, its Worker embedded, its MicroPython from the site\'s assets', E, async (page) => {
  // (the page cross-origin isolated by the site's service worker from its second load, #5648)
  await page.goto(`${site.url}?esp32=worker`);
  await page.booted({ devices: true, what: 'site boot' });
  await page.waitFor(() => !!navigator.serviceWorker?.controller, [], { what: 'the service worker', timeout: 30000 });
  const n = await tryExample(page, 'esp32=worker&l=1', 'clock-esp32', 'esp32');
  assert.equal(await page.eval(() => crossOriginIsolated), true);
  await page.waitFor(`(${BOARDS})()?.some((b) => b.pins && 'GPIO13' in b.pins)`, [], { what: 'the board', timeout: 60000 });
  await page.waitFor((k) => [...document.querySelectorAll('#console-log .ln')].slice(k).some((l) => /MicroPython in a Worker/.test(l.textContent)), [n], { what: 'its engine\'s line', timeout: 60000 });
  const lines = await linesFrom(page, n);
  assert.ok(lines.includes('Try it: bench: ESP32 esp32: MicroPython in a Worker (Atomics).'), lines.join('\n'));
  const problems = lines.filter((l) => /^(WARNING|ERROR)/.test(l));
  assert.ok(problems.length <= 1 && problems.every((l) => RATE.test(l)), problems.join('\n'));
  // (its MicroPython from the site's assets)
  for (const f of ['micropython.mjs', 'micropython-settrace.wasm']) assert.ok(site.served.includes(`${WASM}${f}`), `${f}: ${site.served.filter((p) => /micropython/.test(p)).join(', ')}`);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { url: () => 'about:blank', timeout: 600000 });

uiTest('#8560 #8581 regression: the browser edition: clock-pico\'s Try it runs its Pico, its firmware from the site\'s assets', E, async (page) => {
  const n = await tryExample(page, 'l=2', 'clock-pico', 'pico');
  // (the bench runs, its board's GP0 set by the program: before, "a Pico runs with Silinx on your computer", #8560)
  await page.waitFor(`(${BOARDS})()?.some((b) => b.pins && 'GP0' in b.pins)`, [], { what: 'the board\'s GP0', timeout: 180000 });
  const lines = await linesFrom(page, n);
  assert.ok(lines.includes('Try it: bench: pico, bench ready, 2 board(s).'), lines.join('\n'));
  const problems = lines.filter((l) => /^(WARNING|ERROR)/.test(l));
  assert.ok(problems.length <= 1 && problems.every((l) => RATE.test(l)), problems.join('\n'));
  // (its MicroPython and the RP2040's bootrom from the site's assets' versioned folder, #8581; no other firmware)
  const asked = site.served.filter((p) => /rp2040/.test(p));
  assert.deepEqual([...new Set(asked)].sort(), [`${PICO_DIR}micropython-rpi-pico-v1.24.1.uf2`, `${PICO_DIR}rp2040-bootrom-b1.bin`]);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { url: () => 'about:blank', timeout: 600000 });
