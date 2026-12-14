// UI (#7784): an ESP32 node in the browser edition. The site built (test/ui/site-lib.js) and served over HTTP: its assets hold
// Silinx's MicroPython build for the JSPI back end (assets/vendor/micropython-jspi/<release>/, the files pinned by their
// SHA-256), and the page tells the System's worker (a Blob's, whose address resolves no path) where it is. A blinky-esp32
// project made by New Project, its board's Try it runs its ESP32 on JSPI: its console's line, no error (before, "Failed to
// resolve module specifier '/vendor/micropython-jspi/micropython.mjs'"), LD0's pin toggling; the site's files the
// page asked. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setupUi, uiTest } from './harness.js';
import { runRowItem } from './row-menu.js';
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
