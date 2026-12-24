// UI (#10309): the browser edition, a process double-clicked right after New Project makes a project from an example on a board
// whose constraints are not a UCF: it waits until the board's file (its CST) is written, then builds with every pin. The
// writing held by the test (no delay). The code before built it at once: "27 port(s) with no pin (IO_LOC in the CST)".
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest } from './harness.js';
import { buildSite } from './site-lib.js';

let env, site;
before(async () => {
  env = await setupUi({ server: false });
  if (!env.skip) site = await buildSite(env.tmp);
});
after(async () => { site?.close?.(); await env?.teardown?.(); });

uiTest('#10309 browser edition: Generate Programming File at once on a new project waits for its board\'s pins, and builds with them', () => (site?.skip ? { skip: site.skip } : env), async (page) => {
  await page.goto(site.url);
  await page.booted({ devices: true, what: 'site boot' });
  await page.eval(() => {
    const app = window.SilinxApp, write = app.boardUcf;
    window.__pins = { asked: false };
    const gone = new Promise((r) => { window.__pins.go = r; });
    app.boardUcf = async () => { window.__pins.asked = true; await gone; return write(); };
  });
  await page.menu('File', 'New Project…');
  await page.waitDialog('New Project Wizard');
  await page.dialogButton('Next >');
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'Pins');
  await page.fill('.dlg-overlay .wiz-main select', 'blinky-fpga', { index: 0 });
  await page.fill('.dlg-overlay .wiz-main select', 'tangnano9k', { index: 1 });
  await page.dialogButton('Next >');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor(() => window.__pins.asked, [], { what: 'the board\'s pins about to be written' });
  await page.setView('impl');
  await page.treeRow('#procs', 'Generate Programming File', { dbl: true, exact: true });
  await page.eval(() => window.__pins.go());
  await page.waitConsole(/=== SILINX (DONE|FAILED)/, { timeout: 300000 });
  const lines = (await page.consoleText()).split('\n').map((l) => l.trim());
  // (blinky's 8 warnings on the Tang Nano 9K, as test/examples-gowin.test.js's, and nothing else)
  const said = lines.filter((l) => /WARNING|ERROR/.test(l));
  assert.equal(said.length, 8, said.join('\n'));
  for (const w of said) assert.match(w, /^WARNING:Place - Failed to route net '[^']+' from \S+ to \S+ using dedicated routing\.$/);
  const pins = lines.findIndex((l) => /\.cst regenerated for Sipeed Tang Nano 9K: /.test(l)), started = lines.findIndex((l) => /^Started\b.*Generate Programming File/.test(l));
  assert.ok(pins >= 0 && started > pins, `the pins (line ${pins}) before the process (line ${started}):\n${lines.slice(0, 20).join('\n')}`);
}, { url: () => 'about:blank', timeout: 400000 });
