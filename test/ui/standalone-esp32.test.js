// UI (#7784): an ESP32 node in the browser edition. The site built (test/ui/site-lib.js) and served over HTTP: its assets hold
// Silinx's MicroPython build for the JSPI back end (assets/vendor/micropython-jspi/<release>/, the files pinned by their
// SHA-256), and the page tells the System's worker (a Blob's, whose address resolves no path) where it is. A blinky-esp32
// project made by New Project, its board's Emulate Node (Emulate Bench's run) runs its ESP32 on JSPI: its console's line, no error (before, "Failed to
// resolve module specifier '/vendor/micropython-jspi/micropython.mjs'"), LD0's pin toggling; the site's files the
// page asked. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setupUi, uiTest } from './harness.js';
import { buildSite } from './site-lib.js';
import { MICROPYTHON_JSPI_FILES, MICROPYTHON_JSPI_RELEASE } from '../../core/micropython-jspi.js';

// (Silinx's MicroPython build, #5658: downloaded once into the tests' shared folder, the site's build copies it)
process.env.SILINX_MICROPYTHON_JSPI_CACHE ??= path.join(os.tmpdir(), 'silinx-micropython-jspi');

const DIR = `assets/vendor/micropython-jspi/${MICROPYTHON_JSPI_RELEASE}/`;
let env, site;
// (the build's module served as JavaScript, as GitHub Pages serves a .mjs: the test's site serves no .mjs)
const route = async (req, res) => {
  const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, '');
  if (!rel.startsWith(DIR) || !rel.endsWith('.mjs')) return false;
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
const EMU = '.doc:not([hidden]) .sys-emu';

uiTest('#7784 regression: the browser edition\'s Emulate Bench runs an ESP32 on JSPI, its MicroPython build from the site\'s assets', E, async (page) => {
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
  // (its board's Emulate Node: the board with its bench, the run Emulate Bench's, #5898)
  await page.treeRow('#hier', 'esp32');
  await page.treeRow('#procs', 'Emulate Node', { dbl: true, exact: true });
  await page.waitFor((e) => document.querySelector(`${e} [data-node=esp32] .emu-pcb`), [EMU], { what: 'the board', timeout: 60000 });
  // (LD0's pin, GPIO13, high then low: the knight rider runs)
  for (const level of ['high', 'low']) await page.waitFor((e, l) => document.querySelector(`${e} [data-node=esp32] .sys-pin[data-pin=GPIO13]`)?.classList.contains(l), [EMU, level], { what: `GPIO13 ${level}`, timeout: 60000 });
  const lines = await page.eval((n) => [...document.querySelectorAll('#console-log .ln')].slice(n).map((l) => l.textContent.trim()), before);
  assert.ok(lines.includes('Emulate Bench: ESP32 esp32: MicroPython on this thread (JSPI).'), lines.join('\n'));
  // (no error; a warning only the emulation's rate where the machine is loaded, #7199: the run slowed down, said once)
  const problems = lines.filter((l) => /^(WARNING|ERROR)/.test(l));
  assert.ok(problems.length <= 1 && problems.every((l) => /^WARNING: Emulate Bench: the emulation runs at [\d.]+× real time \(1 device\), slowed down to keep up: Silinx on your computer \(its release's zip, run with Node\.js\) runs it faster$/.test(l)), problems.join('\n'));
  const s = await page.eval(() => window.Silinx.active?.emulator?.state?.() ?? null);
  assert.deepEqual([s?.warnings, s?.errors], [[], []]);
  // (the build fetched from the site's assets)
  for (const f of MICROPYTHON_JSPI_FILES) assert.ok(site.served.includes(`${DIR}${f.file}`), `${f.file}: ${site.served.filter((p) => /micropython/.test(p)).join(', ')}`);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { url: () => 'about:blank', timeout: 600000 });
