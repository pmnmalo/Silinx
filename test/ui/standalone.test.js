// UI: the standalone single-file edition (scripts/build-standalone.mjs -> Silinx.html, built
// here into a temp directory): it loads from file:// without a server, creates a project from an
// example and simulates it; the site (--site: the page and the assets of the Silinx toolchain, as
// GitHub Pages publishes it), served over HTTP, implements blinky in the browser down to the bitstream and programs it into a
// (simulated) Basys2 over WebUSB; it keeps the projects in a folder on the disk (File System Access
// API, through a fake folder) or, without that API, in the browser's storage; what Implement needs is kept in
// Cache Storage, downloaded when a project opens (#967).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { setupUi, uiTest, waitDownload, ROOT, chromeOnly, BROWSER } from './harness.js';
import { FILE, FOLDER, exportZip, openImport, setFolder } from './zip-helpers.js';
import { TEXTS, untranslated } from './i18n-check.js';
import { buildInfo } from '../../scripts/build-info.mjs';
import { NO_WEBUSB } from '../../core/webusb-support.js';
// the builds here are development builds of their own, also in the CI of a pushed tag, whose GITHUB_REF would make them the
// release's (#1354)
const devEnv = () => { const e = { ...process.env }; delete e.GITHUB_REF; return e; };
import { VERSION, versionLabel } from '../../core/version.js';
import zlib from 'node:zlib';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { createZip, readZip } from '../../core/zip.js';
import { TRACKER_SOURCES, WORKERS_SOURCES } from '../../server/csp.js';
import { EXAMPLE_ORDER, CIRCUIT_ORDER, SIM_ORDER, PROCESSOR_ORDER } from '../../core/examples.js';
import { SYSTEM_EXAMPLES } from '../../core/project-start.js';
import { systemPlan } from '../../core/bench-build.js';
import { normalizeSystem } from '../../core/bench-doc.js';
import { intelHex, echoProgram } from '../avr-asm.mjs';
import { echoHex } from '../pic24-node-lib.mjs';
import { MICROPYTHON_JSPI_RELEASE } from '../../core/micropython-jspi.js';
import { RP2040_FILES, RP2350_FILES, RP2040_FIRMWARE_RELEASE } from '../../core/rp2040-firmware.js';
import { UVM_RELEASE } from '../../core/uvm-lib.js';
import os from 'node:os';
import '../git-env.js';   // (git's own variables taken out, #10549)
import { BENCH_DOC } from './try-device.js';
import { runRowItem } from './row-menu.js';

// (a Pico's firmware the site publishes, #8581: downloaded once into the tests' shared folder, the build copies it)
process.env.SILINX_RP2040_CACHE ??= path.join(os.tmpdir(), 'silinx-rp2040');

// (Try it of the project's own device (the Board Emulator's until #8051 phase 6, on the bench's drawing since #8372) on
// the compiled engine, no reason nor warning of another, the board's time running: its run in its worker,
// web/js/bench-remote.js's (a Blob in the standalone edition, #427); its board part's id)
async function triedCompiled(page) {
  const start = (await page.consoleText()).length;
  // (its device row's Try it, as a person starts it: the one-file edition has no module to import)
  // (its tabs shown once the new project is read, a moment after Silinx.project is set)
  await page.waitFor(() => !!document.querySelector('#left-tabs .tab[data-page="design"]').getClientRects().length, [], { what: 'the project\'s tabs shown' });
  await page.leftTab('design');
  const dev = await page.waitFor(() => document.querySelector('#hier .row[data-key="device"] .lbl')?.textContent, [], { what: 'the device\'s row' });
  await page.rightClick('#hier .row .lbl', { text: dev });
  await page.click('body > .menu-popup .mi', { text: 'Try it' });
  const id = await page.waitFor((d) => {
    const e = window.SilinxApp.findDoc(d)?.circuitEditor, s = e?.simulating() ? e.sim() : null;
    return s?.time > 0 ? Object.entries(s.boards()).find(([, b]) => b.leds)?.[0] ?? null : null;
  }, [BENCH_DOC], { what: 'Try it running on its board', timeout: 120000 });
  assert.deepEqual((await page.consoleText()).slice(start).split('\n').map((l) => l.trim()).filter((l) => /^(WARNING|ERROR)|the event-driven engine (runs it|by default)/.test(l)), [], 'no reason, no warning');
  await page.waitFor((d) => window.SilinxApp.findDoc(d)?.circuitEditor?.sim()?.time > 1e8, [BENCH_DOC], { what: '0.1 s of the board\'s time', timeout: 60000 });
  return id;
}
// (an AVR and a terminal linked by UART, as the System's worker takes them, #4701)
const SYSTEM_RUN = (() => {
  const system = normalizeSystem({ format: 'silinx-system', version: 2, name: 'hi', links: [{ id: 'serial', kind: 'uart', a: 'uno.Serial', b: 'term.serial' }], nodes: [
    { id: 'uno', kind: 'mcu', board: 'arduino-uno', firmware: 'fw/echo.hex', interfaces: [{ name: 'Serial', kind: 'uart', baud: 9600, frame: '8N1' }] },
    { id: 'term', kind: 'terminal', interfaces: [{ name: 'serial', kind: 'uart', baud: 9600, frame: '8N1' }] }] });
  return { system, inputs: { plan: systemPlan(system), netlists: {}, firmware: { uno: { name: 'fw/echo.hex', data: intelHex(echoProgram()) } } } };
})();
// (a PIC24 and a terminal: silinx-pic24 bundled in the System's worker, the PIC24's prompt, #5484)
const PIC24_RUN = (() => {
  const system = normalizeSystem({ format: 'silinx-system', version: 2, name: 'pic', links: [{ id: 'usb', kind: 'uart', a: 'pic.UART', b: 'term.serial' }], nodes: [
    { id: 'pic', kind: 'mcu', board: 'explorer-1632', firmware: 'pic/echo.hex', interfaces: [{ name: 'UART', kind: 'uart', baud: 9600, frame: '8N1' }] },
    { id: 'term', kind: 'terminal', interfaces: [{ name: 'serial', kind: 'uart', baud: 9600, frame: '8N1' }] }] });
  return { system, inputs: { plan: systemPlan(system), netlists: {}, firmware: { pic: { name: 'pic/echo.hex', data: echoHex() } } } };
})();

let env, plain, html, site, server, siteUrl, build, skip = null;
const served = [];   // (the paths the site served, #967)
const servedAt = new Map();   // (when each was first served, #4628: Date.now())
let unreachable = false;   // (the site out of reach: its connections closed unanswered, #1051)
before(async () => {
  env = await setupUi({ server: false });
  if (env.skip) return;
  // a Chrome as a user's: without --allow-file-access-from-files, which the harness's has (#512)
  if (BROWSER === 'chrome') plain = await setupUi({ server: false, fileAccess: false });
  // the build script writes <its root>/dist: give it a root of its own (links to web, core, server,
  // examples and the installed packages) so that the repository's dist/ is not touched
  const require = createRequire(path.join(ROOT, 'package.json'));
  let modules;
  try {
    // (the node_modules folder of the editor's CodeMirror packages)
    const cm = require.resolve('@codemirror/view');
    modules = cm.slice(0, cm.lastIndexOf(`${path.sep}node_modules${path.sep}`) + `${path.sep}node_modules`.length);
    require.resolve('esbuild');
    require.resolve('elkjs/package.json');
  } catch { skip = 'esbuild / @codemirror / elkjs not installed (npm install): standalone build test skipped'; return; }
  const root = path.join(env.tmp, 'standalone');
  await fs.mkdir(path.join(root, 'scripts'), { recursive: true });
  // (changelog-release.mjs: the changes/ fragments of the development build's Development menu, #707)
  for (const f of ['build-standalone.mjs', 'build-info.mjs', 'changelog-release.mjs', 'pwa.mjs', 'inline-scripts.mjs']) await fs.copyFile(path.join(ROOT, 'scripts', f), path.join(root, 'scripts', f));
  // a git checkout of its own, its commit untagged: a development build, labelled with it (#135)
  const git = (...a) => spawnSync('git', a, { cwd: root, encoding: 'utf8' });
  git('init', '-q'); git('-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', 'commit', '-q', '--allow-empty', '-m', 'build');
  build = buildInfo(root, VERSION, devEnv());
  for (const d of ['web', 'core', 'packages', 'server', 'examples', 'test-designs', 'research', 'changes']) await fs.symlink(path.join(ROOT, d), path.join(root, d), 'dir');
  for (const f of ['LICENSE', 'NOTICE', 'THIRD-PARTY-NOTICES.md', 'package-lock.json']) await fs.copyFile(path.join(ROOT, f), path.join(root, f));   // the embedded notices; the iCE40's package (#2444)
  await fs.symlink(modules, path.join(root, 'node_modules'), 'dir');
  site = path.join(root, 'site');
  // the site over HTTP, as GitHub Pages serves it (no Content-Encoding: the .json.gz are fetched as bytes)
  const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm', '.gz': 'application/gzip',
    '.webmanifest': 'application/manifest+json', '.png': 'image/png' };
  server = http.createServer(async (req, res) => {
    if (unreachable) { served.push(`unreachable ${req.url}`); req.socket.destroy(); return; }
    // (dev/: the same site as the development edition of GitHub Pages, https://pmnmalo.github.io/Silinx/dev/)
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, '').replace(/^dev\//, '').replace(/^$/, 'index.html') || 'index.html';
    // (the simulated Digilent board of the programming test, the fake folder of the workspace folder tests)
    const TEST = { '__test/adept-sim.js': 'adept-sim.js', '__test/fs-access-fake.js': 'fs-access-fake.js' };
    served.push(rel);
    if (!servedAt.has(rel)) servedAt.set(rel, Date.now());
    const f = TEST[rel] ? path.join(ROOT, 'test/fixtures', TEST[rel]) : path.join(site, rel);
    if (!f.startsWith(site + path.sep) && !rel.startsWith('__test/')) { res.writeHead(403).end(); return; }
    try {
      const data = await fs.readFile(f);
      // (as GitHub Pages: readable from any page, the single file's too, #418)
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Access-Control-Allow-Origin': '*' }).end(data);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  siteUrl = `http://127.0.0.1:${server.address().port}/`;
  // built once the site's address is known: the single file fetches its assets from this site, which
  // its Content-Security-Policy names (--assets-url, #487)
  const r = spawnSync(process.execPath, [path.join(root, 'scripts/build-standalone.mjs'), '--site', site, '--assets-url', siteUrl], { cwd: root, encoding: 'utf8', timeout: 180000, env: devEnv() });
  if (r.status !== 0) throw new Error(`standalone build failed: ${r.stderr || r.stdout}`);
  html = path.join(root, 'dist', 'Silinx.html');
});
after(async () => { server?.close(); await env?.teardown?.(); await plain?.teardown?.(); });
const E = () => (skip ? { skip } : env);
// (Firefox and WebKit as Playwright starts them: as a user's, a file:// page an opaque origin, #556)
const PLAIN = () => (skip ? { skip } : plain || (BROWSER === 'firefox' || BROWSER === 'webkit' ? env : { skip: chromeOnly }));

uiTest('standalone edition (dist build): loads from file://, creates a project from an example, simulates it', E, async (page) => {
  const stat = await fs.stat(html);
  assert.ok(stat.size > 500_000, `single file of ${stat.size} bytes`);
  const text = await fs.readFile(html, 'utf8');
  assert.doesNotMatch(text, /<script[^>]+src=/, 'no external scripts');
  assert.doesNotMatch(text, /<link[^>]+stylesheet/, 'no external stylesheets');
  await page.goto(pathToFileURL(html).href);
  await page.booted({ devices: true, what: 'standalone boot' });
  // the version: a development build's (#135), with its date and time, not its commit (#204)
  assert.match(build?.commit || '', /^[0-9a-f]{7,}$/);
  assert.match(versionLabel(build), /^dev:[0-9a-f]{7,} \(\d{4}-\d\d-\d\d \d\d:\d\d\)$/);
  assert.equal(await page.eval(() => document.title), `Silinx ${versionLabel(build)}`);
  assert.equal(await page.eval(() => document.querySelector('#titlebar .app-logo').title), `Silinx ${versionLabel(build)}`);   // (not in the header, #987)
  await page.waitConsole(/Browser edition: projects are stored in this browser/);
  // File menu: a project moved with the Silinx zip, no project bundle (#3548; one import and one export, #3703)
  const file = (await page.openMenu('File')).map((i) => i.label);
  assert.ok(file.includes('Import Project…') && file.includes('Export Project (.zip)…'), file.join(' | '));
  assert.deepEqual(file.filter((l) => /Silinx Project|Xilinx ISE Project/.test(l)), []);
  assert.deepEqual(file.filter((l) => /bundle/i.test(l)), []);
  await page.closeMenus();
  // no Toolchain Settings (#8556): the Silinx toolchain the browser edition's only one, nothing to set; neither the Tools
  // menu nor the toolbar (the Settings menu's: test/ui/toolchain-settings.test.js)
  assert.ok(!(await page.openMenu('Tools')).some((i) => /^Toolchain Settings/.test(i.label)));
  await page.closeMenus();
  assert.equal(await page.eval(() => !!document.querySelector('#toolbar [data-cmd=gear]')), false, 'no gear in the toolbar');
  // Share Project… (#3227, #3698): here, from a file, its copy only, Live disabled with its reason (the site's hosts the
  // room in the page)
  assert.ok(file.includes('Share Project…'), file.join(' | '));
  // New Project wizard from the embedded blinky example
  // (what Implement needs would be fetched as soon as the project opens: not from a file, #1450)
  await page.eval(() => { window.SILINX_PREPARE_DELAY = 0; });
  served.length = 0;
  await page.menu('File', 'New Project…');
  await page.waitDialog('New Project Wizard');
  await page.dialogButton('Next >');   // (its kind: With an FPGA, #5041)
  // where the project goes: this browser's storage, not the full application's workspace folder (#125)
  assert.match(await page.eval(() => document.querySelector('.dlg-overlay .wiz-main .form-grid + .hint').textContent), /^Projects are kept in this browser's storage \(/);
  // the templates: the examples, embedded too, and nothing else (not the test designs, #5108); the System one last
  // (#4702)
  assert.deepEqual(await page.eval(() => [...document.querySelector('.dlg-overlay .wiz-main select').options].map((o) => o.value)), ['empty', ...EXAMPLE_ORDER, ...CIRCUIT_ORDER, ...SIM_ORDER, ...PROCESSOR_ORDER, ...SYSTEM_EXAMPLES]);
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'Solo');
  await page.fill('.dlg-overlay .wiz-main select', 'blinky-fpga', { index: 0 });
  await page.fill('.dlg-overlay .wiz-main select', 'basys2', { index: 1 });   // (its board: after Start from, the same page, #6143)
  await page.dialogButton('Next >');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project?.name === 'Solo' && [...document.querySelectorAll('#hier .lbl')].some((e) => e.textContent === 'u_knight : knight'));
  // the project lives in localStorage
  assert.ok(await page.eval(() => Object.keys(localStorage).some((k) => (localStorage.getItem(k) || '').includes('"Solo"'))));
  await page.menu('File', 'Share Project…');
  await page.waitDialog('Share Project');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg-overlay .share-how input')].map((r) => [r.value, r.checked, r.disabled, r.closest('label').title])),
    // (#4640: the browser edition's three ways, both live ones disabled, why their tip)
    [['copy', true, false, ''], ...['live-peer', 'live-relay'].map((v) => [v, false, true, 'A Silinx opened from a file has no address that others can open: open Silinx from its site to share a project live.'])]);
  await page.dialogButton('Close');
  await page.waitNoDialog();
  // nothing of what Implement needs downloaded in the background from a page opened from a file (#1450): WebKit and
  // Firefox give it a Cache Storage, and the download, cancelled by the reload below, was a console error in WebKit
  const fetched = () => served.filter((p) => /^assets\//.test(p));
  for (let t = Date.now(); Date.now() - t < 3000 && !fetched().length;) await new Promise((r) => setTimeout(r, 100));
  assert.deepEqual(fetched(), [], 'no assets fetched when the project opens');
  // behavioural simulation of the test bench in the ISim view
  await page.setView('sim');
  await page.treeRow('#hier', 'tb_top');
  await page.treeRow('#procs', 'Simulate Behavioral Model', { dbl: true, exact: true });
  await page.waitFor(() => /^isim:/.test(window.Silinx.active?.id || '') && /Sim Time: 1,000,000 ps/.test(document.querySelector('.isim-st-time')?.textContent || ''), [], { what: 'simulation ran', timeout: 30000 });
  assert.ok(await page.eval(() => window.Silinx.active.view.state.rows.find((r) => r.name === 'clk').sig.wave.t.length) > 50);
  // (a project that synthesized with XST builds with the Silinx toolchain here too since #6940: its Processes the Silinx toolchain's)
  await page.eval(async () => { window.Silinx.project.synthTool = 'xst'; await window.SilinxApp.saveProjectJson(); });
  await page.setView('impl');
  assert.ok(await page.eval(() => window.SilinxApp.openMode()), 'the Silinx toolchain\'s');
  await page.eval(async () => { window.Silinx.project.synthTool = 'silinx'; await window.SilinxApp.saveProjectJson(); });
  // programming with no bitstream yet: Program FPGA asks whether to implement the design first (#1024), No programs
  // nothing; no "install openFPGALoader…" at startup
  assert.doesNotMatch(await page.consoleText(), /Programmers found/);
  await page.eval(() => window.SilinxApp.openImpact());
  if (await page.eval(() => !navigator.usb)) {
    // (Firefox, WebKit: no WebUSB; Program FPGA says so at once, no implementation offered, #4592)
    await page.click('.doc:not([hidden]) .btn.primary', { text: 'Program FPGA' });
    await page.waitConsole(/Programming FPGA \(SRAM\) failed: programming from the browser needs Chrome or Edge/);
    assert.equal(await page.eval(() => !!document.querySelector('.dlg-overlay')), false);
    assert.deepEqual((await page.consoleText()).split('\n').slice(-2), ['Programming FPGA (SRAM)...', `ERROR: Programming FPGA (SRAM) failed: ${NO_WEBUSB}`]);
  } else {
    await page.click('.doc:not([hidden]) .btn.primary', { text: 'Program FPGA' });
    await page.waitDialog('Program FPGA');
    assert.match(await page.eval(() => document.querySelector('.dlg-overlay .msg-text').innerText), /Implement the design first\? When it ends without errors, the FPGA is programmed\./);
    await page.dialogButton('No');
    await page.waitNoDialog();
    assert.doesNotMatch(await page.consoleText(), /Programming FPGA/);
    // a build said done whose bitstream this browser does not have (its files were in the memory of a page since
    // reloaded): asked again, with the reason (#1084, #1104); No programs nothing
    await page.eval(() => { window.Silinx.status.bitgen = 'ok'; });
    await page.click('.doc:not([hidden]) .btn.primary', { text: 'Program FPGA' });
    await page.waitDialog('Program FPGA');
    assert.match(await page.eval(() => document.querySelector('.dlg-overlay .msg-text').innerText),
      /^The programming file of 'top' is not in this browser any more \(a build is kept for the browser session only\)\.\s+Implement the design first\? When it ends without errors, the FPGA is programmed\.$/);
    await page.dialogButton('No');
    await page.waitNoDialog();
    assert.doesNotMatch(await page.consoleText(), /Programming FPGA|see log/);
  }
  // edits are kept across a reload (localStorage)
  await page.eval(() => window.SilinxApp.openFile('basys2/src/top.vhd'));
  await page.waitFor(() => window.Silinx.active?.id === 'file:basys2/src/top.vhd' && window.Silinx.active.editor);
  await page.eval(() => { const ed = window.Silinx.active.editor; ed.focus(); ed.setCursor({ line: 0, ch: 0 }); ed.replaceSelection('-- kept in the browser\n'); });
  await page.waitFor(() => !window.Silinx.active.tab.classList.contains('dirty'));
  await page.goto(pathToFileURL(html).href);
  await page.waitFor(() => window.Silinx?.project?.name === 'Solo', [], { what: 'reopened after reload' });
  await page.eval(() => window.SilinxApp.openFile('basys2/src/top.vhd'));
  await page.waitFor(() => window.Silinx.active?.editor && window.Silinx.active.editor.getValue().startsWith('-- kept in the browser\n'));
  // the check as one types in its embedded Web Worker (#4773): an undeclared name marked, then the text as it was
  assert.deepEqual(await page.eval(() => new Promise((resolve) => {
    const w = new Worker(__tt.url(URL.createObjectURL(new Blob([window.SILINX_HDL_WORKER_SRC], { type: 'text/javascript' }))));
    w.onmessage = ({ data }) => { w.terminate(); resolve(data.diags.map((d) => d.message)); };
    w.onerror = (e) => resolve(`failed: ${e.message}`);
    w.postMessage({ id: 1, job: { path: 'a.v', sources: [{ path: 'a.v', lang: 'verilog', role: 'design', text: 'module a(output y); assign y = z; endmodule\n' }] } });
  })), ["'z' is not declared"], 'the embedded worker, from file://');
  // every embedded worker a classic script (#7963: the compilers' drivers' import.meta, a syntax error there, stopped
  // XC16's, avr-gcc's and msp430-gcc's workers: a PIC24's, an Arduino's, an MSP430's C never built; mips-gcc's too, #11103): each parses as one,
  // and the compilers' workers start from their Blobs, no error
  const srcs = await page.eval(() => Object.fromEntries(Object.keys(window).filter((k) => /^SILINX_\w+_WORKER_SRC$/.test(k)).map((k) => [k, window[k]])));
  assert.deepEqual(Object.keys(srcs).sort(), ['SILINX_AVRGCC_WORKER_SRC', 'SILINX_FLOW_WORKER_SRC', 'SILINX_HDL_WORKER_SRC', 'SILINX_MIPSGCC_WORKER_SRC', 'SILINX_MSP430GCC_WORKER_SRC', 'SILINX_SYSTEM_WORKER_SRC', 'SILINX_XC16_WORKER_SRC']);
  for (const [k, src] of Object.entries(srcs)) assert.doesNotThrow(() => new vm.Script(src), k);
  assert.deepEqual(await page.eval((keys) => Promise.all(keys.map((k) => new Promise((resolve) => {
    const w = new Worker(__tt.url(URL.createObjectURL(new Blob([window[k]], { type: 'text/javascript' }))));
    w.onerror = (e) => { w.terminate(); resolve(`${k}: ${e.message}`); };
    setTimeout(() => { w.terminate(); resolve(`${k}: started`); }, 1500);
  }))), ['SILINX_XC16_WORKER_SRC', 'SILINX_AVRGCC_WORKER_SRC', 'SILINX_MSP430GCC_WORKER_SRC', 'SILINX_MIPSGCC_WORKER_SRC']),
  ['SILINX_XC16_WORKER_SRC: started', 'SILINX_AVRGCC_WORKER_SRC: started', 'SILINX_MSP430GCC_WORKER_SRC: started', 'SILINX_MIPSGCC_WORKER_SRC: started'], 'the compilers\' embedded workers, from file://');
  // a System's run in its embedded Web Worker (#4701): an AVR (avr8js, bundled) sending "Hi" to a terminal (its first
  // state's text, what is new since none, #6247)
  assert.equal(await page.eval((system, inputs) => new Promise((resolve) => {
    const w = new Worker(__tt.url(URL.createObjectURL(new Blob([window.SILINX_SYSTEM_WORKER_SRC], { type: 'text/javascript' }))));
    w.onerror = (e) => resolve(`failed: ${e.message}`);
    w.onmessage = ({ data }) => {
      if (data.type === 'ready') w.postMessage({ type: 'run', id: 1, until: 5e9 });
      else { w.terminate(); resolve(data.type === 'state' ? data.report.terminals.term.text : `${data.type}: ${data.error || data.message}`); }
    };
    w.postMessage({ type: 'init', system, inputs });
  }), SYSTEM_RUN.system, SYSTEM_RUN.inputs), 'Hi', 'the embedded System worker, from file://');
  // (a PIC24 too, #5484: silinx-pic24 in the worker's bundle, no server)
  assert.equal(await page.eval((system, inputs) => new Promise((resolve) => {
    const w = new Worker(__tt.url(URL.createObjectURL(new Blob([window.SILINX_SYSTEM_WORKER_SRC], { type: 'text/javascript' }))));
    w.onerror = (e) => resolve(`failed: ${e.message}`);
    w.onmessage = ({ data }) => {
      if (data.type === 'ready') w.postMessage({ type: 'run', id: 1, until: 5e9 });
      else { w.terminate(); resolve(data.type === 'state' ? data.report.terminals.term.text : `${data.type}: ${data.error || data.message}`); }
    };
    w.postMessage({ type: 'init', system, inputs });
  }), PIC24_RUN.system, PIC24_RUN.inputs), '>', 'the PIC24 in the embedded System worker, from file://');
  const kept = await page.eval(() => window.Silinx.active.editor.getValue());
  await page.eval((t) => window.Silinx.active.editor.setValue(t.replace('\nbegin\n', "\nbegin\n  nope_x <= '0';\n")), kept);
  await page.waitFor(() => document.querySelectorAll('.doc:not([hidden]) .cm-lint-marker-error').length === 1, [], { what: 'live check (embedded worker)' });
  await page.eval((t) => window.Silinx.active.editor.setValue(t), kept);
  await page.waitFor(() => !document.querySelector('.doc:not([hidden]) .cm-lint-marker-error') && !window.Silinx.active.tab.classList.contains('dirty'), [], { what: 'as it was' });
  // live schematic simulation without a server: knight converted to a schematic (linked to knight.vhd)
  await page.treeRow('#hier', 'u_knight : knight', { right: true });
  await page.click('body > .menu-popup .mi', { text: 'Convert to Schematic (editable)…' });
  const ED = '.doc:not([hidden]) .sch-editor';
  await page.waitFor((sel) => window.Silinx.active?.id === 'sch:basys2/src/knight.sch.json' && document.querySelector(`${sel} .se-btn[data-act=sim]`), [ED], { what: 'converted schematic open' });
  await page.click(`${ED} .se-btn[data-act=sim]`);
  await page.waitFor((sel) => document.querySelector(sel).classList.contains('sim-mode'), [ED], { what: 'standalone live simulation' });
  const leds = () => page.eval(() => { const ed = window.Silinx.active.schEditor, p = ed.getDoc().ports.find((q) => q.name === 'leds'); return ed.liveSim.portValue(p.id).v.toString(2); });
  assert.equal(await leds(), '1');
  const stepId = await page.eval(() => window.Silinx.active.schEditor.getDoc().ports.find((q) => q.name === 'step').id);
  await page.click(`${ED} .lv-ctl[data-port="${stepId}"]`);
  await page.click(`${ED} .se-simbar .lv-step`);
  assert.equal(await leds(), '10', 'one LED step after a clock cycle with step = 1');
  // Edit ▸ Undo / Redo of the conversion: the schematic and its link go and come back (browser storage)
  await page.eval(() => window.SilinxApp.openFile('basys2/src/top.vhd'));
  await page.waitFor(() => window.Silinx.active?.id === 'file:basys2/src/top.vhd');
  await page.menu('Edit', 'Undo Convert to Schematic (editable)');
  await page.waitFor(() => !window.Silinx.hdlToSch?.['basys2/src/knight.vhd'], [], { what: 'undo: schematic removed' });
  await page.menu('Edit', 'Redo Convert to Schematic (editable)');
  await page.waitFor(() => window.Silinx.hdlToSch?.['basys2/src/knight.vhd'] === 'basys2/src/knight.sch.json', [], { what: 'redo: schematic back' });
  await page.menu('Edit', 'Undo Convert to Schematic (editable)');
  await page.waitFor(() => !window.Silinx.hdlToSch?.['basys2/src/knight.vhd'], [], { what: 'undo again' });
}, { url: () => 'about:blank' });

uiTest('browser edition (the site over HTTP): Generate Programming File runs the Silinx toolchain in the browser', E, async (page) => {
  await page.goto(siteUrl);
  await page.booted({ devices: true, what: 'site boot' });
  // the site's usage counter (GoatCounter on the published site): a stand-in recording the events
  await page.eval(() => { window.goatcounter = { count: (e) => (window.__gc ||= []).push(e.path) }; });
  await page.menu('File', 'New Project…');
  await page.waitDialog('New Project Wizard');
  await page.dialogButton('Next >');   // (its kind: With an FPGA, #5041)
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'Web');
  await page.fill('.dlg-overlay .wiz-main select', 'blinky-fpga', { index: 0 });
  await page.fill('.dlg-overlay .wiz-main select', 'basys2', { index: 1 });   // (its board: after Start from, the same page, #6143)
  await page.dialogButton('Next >');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project?.name === 'Web' && window.Silinx.project.top);
  assert.ok(await page.eval(() => window.SilinxApp.openMode()), 'the browser edition synthesizes with Silinx');
  await page.setView('impl');
  await page.treeRow('#procs', 'Generate Programming File', { dbl: true, exact: true });
  await page.waitConsole(/=== SILINX DONE ===/, { timeout: 120000 });
  await page.waitFor(() => !window.Silinx.busy, [], { what: 'flow finished', timeout: 30000 });
  const log = await page.consoleText();
  // (the synthesis's and MAP's resources used of the XC3S250E's, #795)
  for (const re of [/=== SILINX STEP synth ===/, / {2}Number of 4 input LUTs: \d+ out of 4896 \d+%\n {2}Number of Slice Flip Flops: \d+ out of 4896 \d+%/, / {2}Number of RAMB16s: 0 out of 12 0%/,
    /=== SILINX STEP par ===/, /=== SILINX STEP bitgen ===/, /Bitstream: build\/top\.bit/, /Bitstream downloaded: top\.bit/])
    assert.match(log, re);
  assert.doesNotMatch(log, /SILINX FAILED|Process failed/);
  // the bitstream is downloaded
  assert.deepEqual(await page.eval(() => window.__gc), ['event/new-project', 'event/bitstream'], 'what was used, counted once');
  // Help ▸ About says that this page counts (the site's counter there)
  await page.menu('Help', 'About Silinx');
  await page.waitDialog('About');
  assert.match(await page.eval(() => document.querySelector('.dlg-overlay .about-counts').innerText),
    /^Usage counts:\s+This page counts its visits and what is used \(a new project, a simulation, a bitstream…\) with GoatCounter: no cookies, no personal data, never the content of a project\.$/);
  await page.key('Enter');
  await page.waitNoDialog();
  const bitFile = await waitDownload(page, 'top.bit');
  const bit = await fs.readFile(bitFile);
  assert.ok(bit.length > 100_000, `top.bit downloaded (${bit.length} bytes)`);

  // Configure Target Device: Program FPGA over WebUSB. Without WebUSB (Firefox, Safari, a file): why not
  await page.eval(() => Object.defineProperty(navigator, 'usb', { value: undefined, configurable: true }));
  await page.eval(() => window.SilinxApp.openImpact());
  await page.waitFor(() => /WebUSB/.test(document.querySelector('.doc:not([hidden])')?.innerText || ''), [], { what: 'iMPACT, browser edition' });
  await page.click('.doc:not([hidden]) .btn.primary', { text: 'Program FPGA' });
  await page.waitConsole(/Programming FPGA \(SRAM\) failed: programming from the browser needs Chrome or Edge \(WebUSB\)/);
  // an iPad (#1079): no browser there has WebUSB (all run on Safari's engine, Chrome too): not "use Chrome or Edge";
  // iMPACT's help says it too. (An iPad says it is a Mac with a touch screen.)
  assert.match(await page.eval(() => document.querySelector('.doc:not([hidden])').innerText), /not Firefox or Safari, nor any browser on an iPad or iPhone \(all run on Safari's engine there\)/);
  const ua = await page.eval(() => navigator.userAgent);
  await page.eval(() => {
    Object.defineProperty(navigator, 'userAgent', { value: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/130.0 Mobile/15E148 Safari/604.1', configurable: true });
    Object.defineProperty(navigator, 'maxTouchPoints', { value: 5, configurable: true });
  });
  await page.click('.doc:not([hidden]) .btn.primary', { text: 'Program FPGA' });
  await page.waitConsole(/Programming FPGA \(SRAM\) failed: an iPad or iPhone cannot program the board: every browser there, Chrome and Edge too, runs on Safari's engine, which has no WebUSB; program the downloaded \.bit from a computer \(Chrome or Edge, the full Silinx application, Digilent Adept or iMPACT\) or from an Android tablet in Chrome/);
  await page.eval((u) => { Object.defineProperty(navigator, 'userAgent', { value: u, configurable: true }); Object.defineProperty(navigator, 'maxTouchPoints', { value: 0, configurable: true }); }, ua);
  // a Basys2 (simulated: its Adept USB firmware and JTAG chain) plugged in
  await page.eval(async (url) => {
    const { SimAdeptBoard, simUsb } = await import(url);
    window.__board = new SimAdeptBoard({ fpga: 'xc3s250e', prom: 'xcf02s' });
    Object.defineProperty(navigator, 'usb', { value: simUsb(window.__board), configurable: true });
  }, `${siteUrl}__test/adept-sim.js`);
  await page.click('.doc:not([hidden]) .btn', { text: 'Initialize Chain (Scan)' });
  await page.waitConsole(/Scan finished\./);
  const log2 = await page.consoleText();
  assert.match(log2, /Position 1: XC3S250E \(IDCODE 0x11c1a093\)\s+Position 2: XCF02S \(IDCODE 0xd5045093\)/);
  await page.click('.doc:not([hidden]) .btn.primary', { text: 'Program FPGA' });
  await page.waitConsole(/'1': Programmed successfully\./, { timeout: 60000 });
  assert.match(await page.consoleText(), /JTAG chain: XC3S250E → XCF02S\s+JPROGRAM: clearing the configuration\s+CFG_IN: \d+ bytes\s+JSTART\s+ {2}bitstream: \d+ bits in \d+\.\d s(?: \(\d+\.\d\d MHz TCK over USB\))?; INIT after \d+ polls?, DONE after \d+\s+ {2}USB: data shifts 1 x \d+\.\d KB in \d+\.\d s(?: \(\d+ KB\/s\))?; TAP moves \d+ x \d+\.\d KB in \d+\.\d s(?: \(\d+ KB\/s\))?\s+DONE: the FPGA is configured in \d+\.\d s/);
  // the FPGA took the downloaded bitstream, from its sync word
  assert.ok(await page.eval(() => window.__board.done));
  const sync = bit.indexOf(Buffer.from([0xaa, 0x99, 0x55, 0x66]));
  assert.ok(sync > 0);
  assert.equal(await page.eval(() => btoa(String.fromCharCode(...window.__board.config.subarray(0, 4096))) + window.__board.config.length),
    bit.subarray(sync, sync + 4096).toString('base64') + (bit.length - sync));
  // a .bit chosen from the disk (Choose .bit…), into another board (a Nexys2-500 would refuse it)
  await page.eval(async (url) => {
    const { SimAdeptBoard, simUsb } = await import(url);
    window.__board = Object.assign(new SimAdeptBoard({ fpga: 'xc3s500e', prom: 'xcf04s', product: 'Nexys2' }), { granted: true });
    Object.defineProperty(navigator, 'usb', { value: simUsb(window.__board), configurable: true });
  }, `${siteUrl}__test/adept-sim.js`);
  await page.setFiles('.doc:not([hidden]) input[type=file][accept=".bit"]', [bitFile]);
  await page.waitFor(() => [...document.querySelectorAll('.doc:not([hidden]) input[type=text]')].some((i) => i.value === 'top.bit'), [], { what: 'top.bit chosen' });
  await page.click('.doc:not([hidden]) .btn.primary', { text: 'Program FPGA' });
  await page.waitConsole(/Programming FPGA \(SRAM\) failed: the board's FPGA is a XC3S500E, the bitstream is for a XC3S250E/);
  assert.equal(await page.eval(() => window.__board.done), false);

  // the Platform Flash (#271): Program PROM over WebUSB (core/xcf.js) with build/top_prom.bit, verified,
  // then the FPGA reloaded from it; the lines of the full application's
  await page.eval(async (url) => {
    const { SimAdeptBoard, simUsb } = await import(url);
    window.__board = Object.assign(new SimAdeptBoard({ fpga: 'xc3s250e', prom: 'xcf02s' }), { granted: true });
    Object.defineProperty(navigator, 'usb', { value: simUsb(window.__board), configurable: true });
  }, `${siteUrl}__test/adept-sim.js`);
  await page.click('.doc:not([hidden]) .impact-dev', { text: 'XCF02S' });
  await page.waitFor(() => [...document.querySelectorAll('.doc:not([hidden]) input[type=text]')].some((i) => i.value === 'build/top_prom.bit'), [], { what: 'the PROM\'s file' });
  await page.eval(() => document.querySelectorAll('.doc:not([hidden]) .prom-box input[type=checkbox]')[1].click());   // reload the FPGA from it
  await page.click('.doc:not([hidden]) .btn.primary', { text: 'Program PROM' });
  await page.waitDialog('Program PROM');
  await page.dialogButton('Yes');
  await page.waitConsole(/'2': XCF02S programmed and verified; FPGA loaded from the PROM \(DONE\)\./, { timeout: 120000 });
  const promLog = (await page.consoleText()).split('Programming XCF02S...')[1].trim().split('\n').map((l) => l.trimEnd());
  const blocks = promLog.filter((l) => /^ {2}programmed block/.test(l));
  const n = +blocks.at(-1).match(/\/(\d+)$/)[1];
  // (each phase's time, #287, the browser's: T)
  // (each phase's USB commands, #289: the browser's times, the counts of the data shifts kept)
  assert.deepEqual(promLog.map((l) => l.replace(/built \S+ \S+$/, 'built D T').replace(/(part 3s250ecp132) \S+ \S+, \d+ bytes$/, '$1 D T, N bytes').replace(/ in \d+\.\d s$/, ' in T s')
    .replace(/^ {2}USB: data shifts (\d+) x \d+\.\d KB in \d+\.\d s(?: \(\d+ KB\/s\))?; TAP moves \d+ x \d+\.\d KB in \d+\.\d s(?: \(\d+ KB\/s\))?(; waits \d+ x in T s)?$/, (m, k, w) => `  USB: data shifts ${k} x…${w ? '; waits' : ''}`)
    // (#291: the TCK measured in the browser's time, and so the times in clocks converted)
    .replace(/^TCK: 4\.00 MHz said, \d+\.\d\d MHz measured: the waits counted at \d+\.\d\d MHz$/, 'TCK: 4.00 MHz said, …')
    .replace(/^ {2}block program time \(ISCTESTSTATUS, every block\): \d+\.\d\d to \d+\.\d\d ms, mean \d+\.\d\d ms of TCK; \d+ polls; \d+\.\d\d to \d+\.\d\d ms, mean \d+\.\d\d ms a block in all$/, '  block program time (ISCTESTSTATUS, every block): …')), [
    'PROM image build/top_prom.bit: design top.ncd, part 3s250ecp132, built D T',
    'Platform Flash: program + reload FPGA from PROM',
    'Programmer: Digilent Basys2 (serial 10146A2B3C4D)',
    'JTAG chain: xcf02s(d5045093), xc3s250e(11c1a093)',
    'PROM xcf02s: 2048 Kbit, 4096-bit blocks',
    'TCK: 4.00 MHz said, …',
    'bitstream: design top.ncd part 3s250ecp132 D T, N bytes',
    'erasing...', 'erased in T s', 'programming...',
    ...Array.from({ length: n }, (_, i) => i).filter((i) => i % 16 === 0 || i === n - 1).map((i) => `  programmed block ${i + 1}/${n}`),
    '  block program time (ISCTESTSTATUS, every block): …', `  USB: data shifts ${n} x…`, `programmed ${n} blocks in T s`,
    'verifying...', `  USB: data shifts ${n} x…`, 'verify OK in T s', 'reconfiguring the FPGA from the PROM...',
    // #521: this board's FPGA was never configured (a power-up with an empty PROM): the verify left the
    // PROM's address counter past the image, so CONFIG loads nothing and the FPGA is reset instead
    'the FPGA did not start after CONFIG: JPROGRAM (the FPGA reset, it loads from the PROM)', 'STATUS: DONE', 'program done in T s',
    'Platform Flash program finished.',
    "'2': XCF02S programmed and verified; FPGA loaded from the PROM (DONE).",
  ]);
  assert.doesNotMatch(await page.consoleText(), /programmed by the full Silinx application/);
  assert.doesNotMatch(promLog.join('\n'), /WARNING|ERROR|failed/);
  // the PROM holds the PROM bitstream (StartUpClk:Cclk), and the FPGA took it from the PROM
  assert.deepEqual(await page.eval(() => window.__board.promDev.errors), []);
  assert.ok(await page.eval(() => window.__board.done));
  // (the PROM's whole memory: the configuration from the sync word, as long as the .bit's at least, then the erased cells)
  const cfg = await page.eval(() => [window.__board.config.length, ...window.__board.config.subarray(0, 4)]);
  assert.deepEqual(cfg.slice(1), [0xaa, 0x99, 0x55, 0x66]);
  assert.ok(cfg[0] >= bit.length - sync, `${cfg[0]} bytes from the PROM`);
  // Back up PROM: the whole PROM read and downloaded (prom-<date>.bin, in the .bit's bit order)
  await page.click('.doc:not([hidden]) .btn', { text: 'Back up PROM' });
  await page.waitConsole(/PROM backup downloaded\./, { timeout: 120000 });
  const backup = (await page.consoleText()).split('Backing up XCF02S...')[1].trim().split('\n').map((l) => l.trimEnd());
  const name = backup.find((l) => /^PROM backup: /.test(l)).match(/^PROM backup: (prom-[\dTZ-]+\.bin) \(262144 bytes\)$/)?.[1];
  assert.ok(name, backup.join('\n'));
  assert.deepEqual(backup.map((l) => l.replace(/\(\d+ bytes before/, '(N bytes before').replace(name, 'F').replace(/ in \d+\.\d s$/, ' in T s')
    .replace(/^TCK: 4\.00 MHz said, .*$/, 'TCK: 4.00 MHz said, …')), [
    'Platform Flash: read', 'Programmer: Digilent Basys2 (serial 10146A2B3C4D)', 'JTAG chain: xcf02s(d5045093), xc3s250e(11c1a093)',
    'PROM xcf02s: 2048 Kbit, 4096-bit blocks', 'TCK: 4.00 MHz said, …', 'read 262144 bytes (N bytes before the erased tail)', 'read done in T s', 'PROM backup: F (262144 bytes)',
    'Platform Flash read finished.', 'PROM backup downloaded.',
  ]);
  const saved = await fs.readFile(await waitDownload(page, name));
  assert.equal(saved.length, 262144);
  assert.equal(saved.indexOf(Buffer.from([0xaa, 0x99, 0x55, 0x66])) >= 0, true, 'the sync word, in the .bit\'s bit order');
}, { url: () => 'about:blank', timeout: 300000 });

// ---- projects in a folder on the disk (File System Access API, Chrome / Edge). The real folder
// picker cannot be driven headless: the page gets a fake one (test/fixtures/fs-access-fake.js),
// its folder kept in IndexedDB across reloads (with a build's files), and the folder's handle "remembered" through
// window.SILINX_WORKSPACE_HANDLES (a fake handle cannot be stored in IndexedDB).
const FAKE_FOLDER = (url) => `(() => {
  const fake = () => import(${JSON.stringify(url)});
  const open = async () => (window.__fakeRoot = await (await fake()).fakeDirectoryIdb('Silinx-projects',
    { db: '__fakefs', permission: localStorage.getItem('__fakefs.permission') || 'granted', answerAfter: Number(localStorage.getItem('__fakefs.answerAfter')) || 0 }));
  if (localStorage.getItem('__fakefs.noAnswer')) window.SILINX_FOLDER_NO_ANSWER = Number(localStorage.getItem('__fakefs.noAnswer'));
  window.showDirectoryPicker = async (opts) => { window.__picker = opts; return open(); };
  window.SILINX_WORKSPACE_HANDLES = {
    load: async () => (localStorage.getItem('__fakefs.remembered') ? open() : null),
    save: async (h) => { localStorage.setItem('__fakefs.remembered', h.name); },
  };
})();`;
const NO_FOLDER_API = 'Object.defineProperty(window, "showDirectoryPicker", { value: undefined, configurable: true, writable: true });';
const startEntries = (page) => page.eval(() => [...document.querySelectorAll('#start-page .start-storage .entry')]
  .map((e) => ({ text: e.textContent.trim(), link: !!e.querySelector('a'), title: e.title || '' })));
// where the projects are kept, as the Start page's Where Projects Are Kept says it (no status bar since #6413): the page
// rendered as it is when shown
const statusStorage = (page) => page.eval(async () => {
  await window.SilinxApp.renderStartPage();
  const t = document.querySelector('#start-page .start-storage .entry')?.textContent.trim() ?? '';
  const m = /^In the folder (.+) on the disk\.$/.exec(t);
  return m ? `Storage: folder ${m[1]}` : t === 'In this browser\'s storage.' ? 'Storage: this browser' : t;
});
// the File menu's storage items, as its definition has them (the Silinx interface shows no menu bar, #1321: the
// commands its header and the harness's page.menu run)
const fileMenu = (page) => page.eval(() => {
  const m = window.SilinxApp.S.menus.find((x) => x.label === 'File');
  return (typeof m.items === 'function' ? m.items() : m.items).filter((x) => x && x !== '-' && /Workspace Folder|Reopen|Browser Storage|Browser Projects/.test(x.label))
    .map((x) => ({ label: x.label, disabled: !!(typeof x.disabled === 'function' ? x.disabled() : x.disabled), title: x.title || '' }));
});
const newProject = async (page, name, template) => {
  await page.menu('File', 'New Project…');
  await page.waitDialog('New Project Wizard');
  await page.dialogButton('Next >');   // (its kind: With an FPGA, #5041)
  await page.fill('.dlg-overlay .wiz-main input[type=text]', name);
  await page.fill('.dlg-overlay .wiz-main select', template, { index: 0 });
  await page.fill('.dlg-overlay .wiz-main select', 'basys2', { index: 1 });   // (its board: after Start from, the same page, #6143)
  // (the examples' own language, VHDL-2008, chosen: the example made as it ships, #7930)
  await page.eval(() => { const s = [...document.querySelectorAll('.dlg-overlay .form-grid > label')].find((l) => l.textContent === 'Preferred Language:').nextElementSibling; s.value = 'vhdl-2008'; s.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.dialogButton('Next >');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor((n) => window.Silinx.project?.name === n && window.Silinx.project.top, [name]);
};
const UNSUPPORTED = 'This browser cannot give a page a folder on the disk (File System Access API: Chrome or Edge); the projects are kept in the browser\'s storage';

// #397: Stop during the browser flow stops it: the worker is terminated, no bitstream is written, the
// process is marked stopped; a run after it works
uiTest('browser edition: Stop during Generate Programming File stops the flow, and writes nothing of it (#397)', E, async (page) => {
  await page.goto(siteUrl);
  await page.booted({ devices: true, what: 'site boot' });
  await page.menu('File', 'New Project…');
  await page.waitDialog('New Project Wizard');
  await page.dialogButton('Next >');   // (its kind: With an FPGA, #5041)
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'Stop');
  await page.fill('.dlg-overlay .wiz-main select', 'blinky-fpga', { index: 0 });
  await page.fill('.dlg-overlay .wiz-main select', 'basys2', { index: 1 });   // (its board: after Start from, the same page, #6143)
  await page.dialogButton('Next >');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project?.name === 'Stop' && window.Silinx.project.top);
  await page.setView('impl');
  await page.treeRow('#procs', 'Generate Programming File', { dbl: true, exact: true });
  await page.waitConsole(/=== SILINX STEP synth ===/, { timeout: 60000 });
  await page.menu('Process', 'Stop');
  await page.waitConsole(/Process stopped by the user\./, { timeout: 30000 });
  await page.waitFor(() => !window.Silinx.busy && !window.Silinx.currentJob, [], { what: 'the flow stopped', timeout: 30000 });
  // (a stopped worker writes nothing more: give a late message the time to come)
  await new Promise((r) => setTimeout(r, 1500));
  const log = await page.consoleText();
  assert.match(log, /\*\*\* cancel requested \*\*\*/);
  assert.doesNotMatch(log, /=== SILINX STEP par ===|Bitstream: build\/top\.bit|Bitstream downloaded|ERROR:Silinx - cancelled by user/);
  // the next run is a full one, on a new worker
  await page.treeRow('#procs', 'Generate Programming File', { dbl: true, exact: true });
  await page.waitConsole(/=== SILINX DONE ===/, { timeout: 120000 });
  await page.waitFor(() => !window.Silinx.busy, [], { what: 'flow finished', timeout: 30000 });
  assert.match(await page.consoleText(), /Bitstream: build\/top\.bit/);
}, { url: () => 'about:blank', timeout: 300000 });

// #280: a second Generate Programming File with the design unchanged (only the pins may have changed) starts
// at Translate, from the netlist of the first: the browser's flow worker as the server's
// #418: the single file (file://) compiles the design with the site's Yosys (here the test's site, which
// the build named: --assets-url)
uiTest('standalone edition (file://): Try it runs blinky on the compiled engine, Yosys from the site', E, async (page) => {
  await page.goto(pathToFileURL(html).href);
  await page.booted({ devices: true, what: 'standalone boot' });
  assert.equal(await page.eval(() => window.SILINX_ASSET_LAYOUT.site), siteUrl, 'the assets from the site the build named');
  await page.menu('File', 'New Project…');
  await page.waitDialog('New Project Wizard');
  await page.dialogButton('Next >');   // (its kind: With an FPGA, #5041)
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'SoloEmu');
  await page.fill('.dlg-overlay .wiz-main select', 'blinky-fpga', { index: 0 });
  await page.fill('.dlg-overlay .wiz-main select', 'basys2', { index: 1 });   // (its board: after Start from, the same page, #6143)
  await page.dialogButton('Next >');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project?.name === 'SoloEmu' && window.Silinx.project.top);
  // (#427: its run in its worker, started from the page's embedded text, a Blob)
  await triedCompiled(page);
}, { url: () => 'about:blank', timeout: 240000 });

// #512: the single file opened from the disk in a user's Chrome (no --allow-file-access-from-files: the
// page an opaque origin, from which a module worker cannot start from a Blob): the Silinx toolchain's
// worker and the compiled engine's, embedded in the page, start as classic workers, and Yosys's too
// #556: in Firefox and WebKit too; WebKit's workers of such a page read no Blob (Yosys could not start:
// Generate Programming File failed, the emulator fell back to the event-driven engine), and its workers
// start none of their own (the flow worker runs Yosys in its own thread)
uiTest('#3530 regression, standalone edition (file://): Sign in with GitHub… keeps the token in this tab only, Remember me unticked and disabled, its reason its tip; nothing written to localStorage; in Portuguese', E, async (page) => {
  // (GitHub a stand-in inside the page: the made-up token's user)
  const TOKEN = 'github_pat_11FAKEFAKE0_madeupmadeupmadeup';
  const boot = async () => {
    await page.booted({ devices: true, what: 'standalone boot' });
    await page.eval((t) => {
      window.SILINX_GITHUB = { api: 'https://fake.github.test' };
      const real = window.fetch;
      window.fetch = (url, opts = {}) => (String(url).startsWith('https://fake.github.test/')
        ? Promise.resolve(new Response(JSON.stringify(opts.headers?.Authorization === `Bearer ${t}` || opts.headers?.authorization === `Bearer ${t}` ? { login: 'student' } : { message: 'Bad credentials' }), { status: 200, headers: { 'content-type': 'application/json' } }))
        : real(url, opts));
    }, TOKEN);
  };
  await page.goto(pathToFileURL(html).href);
  await boot();
  await page.menu('File', 'New Project…');
  await page.waitDialog('New Project Wizard');
  await page.dialogButton('Next >');   // (its kind: With an FPGA, #5041)
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'SoloGit');
  await page.fill('.dlg-overlay .wiz-main select', 'gates-fpga', { index: 0 });
  await page.dialogButton('Next >');
  await page.eval(() => addEventListener('silinx:project-opened', () => { window.__opened = true; }, { once: true }));
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  // (its opening over, and what the app keeps of it written: its first sight for the back-up reminder, its view. The
  // project is there as its opening starts, and a slow browser wrote these two after the keys were read, #9206)
  await page.waitFor(() => window.__opened && window.Silinx.project?.name === 'SoloGit' && ['backups', 'view.SoloGit'].every((k) => Object.keys(localStorage).some((x) => x.replace('silinx.dev.', 'silinx.') === `silinx.${k}`)), [], { what: 'SoloGit open, its keys kept', timeout: 60000 });
  // (the keys but the tasks' arrangement, kept whenever a document comes to the front: the new project's open
  // asynchronously, before or after this, web/js/tasks.js TASKS_KEY)
  const keys = () => page.eval(() => Object.keys(localStorage).filter((k) => !/^silinx\.(dev\.)?tasks$/.test(k)).sort());
  const before = await keys();
  await page.menu('File', 'Sign in with GitHub…');
  await page.waitDialog('Sign in with GitHub');
  assert.deepEqual(await page.eval(() => { const b = document.querySelector('.dlg-overlay .git-remember'); return [b.checked, b.disabled, b.title]; }),
    [false, true, 'A Silinx opened from a file keeps the sign-in in this tab only: every page opened from the disk can read what this browser keeps for files.']);
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .git-remember').parentElement.nextElementSibling.textContent),
    'The sign-in is sent only to GitHub, and kept in this tab until it is closed (a Silinx opened from a file does not remember it).');
  await page.fill('.dlg-overlay .git-token', TOKEN);
  await page.dialogButton('Sign In');
  await page.waitNoDialog();
  await page.waitConsole(/Signed in to GitHub as student: the sign-in is kept in this tab until it is closed \(Sign out of GitHub forgets it\)\./);
  // nothing written to localStorage; the token in this tab's storage only
  assert.deepEqual(await keys(), before);
  assert.ok(!(await page.eval(() => Object.values(localStorage).join('\n'))).includes(TOKEN));
  assert.equal(await page.eval(() => sessionStorage.getItem('silinx.github-token')), TOKEN);
  assert.ok(!(await page.eval(() => window.__console())).includes(TOKEN));
  await page.menu('File', 'Sign out of GitHub');
  await page.waitDialog('Sign out of GitHub');
  await page.dialogButton('Sign Out');
  await page.waitConsole(/Signed out of GitHub: this browser no longer keeps the personal access token, which stays valid on GitHub until it is deleted at https:\/\/github\.com\/settings\/personal-access-tokens\./);
  assert.equal(await page.eval(() => sessionStorage.getItem('silinx.github-token')), null);
  // in Portuguese: the tip and the hint translated
  await page.eval(() => localStorage.setItem('silinx.lang', 'pt'));
  await page.goto(pathToFileURL(html).href);
  await boot();
  await page.waitFor(() => document.documentElement.lang === 'pt' && window.Silinx.project?.name === 'SoloGit', [], { what: 'Portuguese, SoloGit' });
  // (by its English label: the harness runs it from the menus' definitions)
  await page.menu('Ficheiro', 'Sign in with GitHub…');
  await page.waitDialog('Iniciar sessão no GitHub');
  assert.deepEqual(await page.eval(() => { const b = document.querySelector('.dlg-overlay .git-remember'); return [b.checked, b.disabled, b.title, b.parentElement.nextElementSibling.textContent]; }),
    [false, true, 'Um Silinx aberto de um ficheiro guarda a sessão só neste separador: todas as páginas abertas do disco podem ler o que este navegador guarda para ficheiros.',
      'A sessão é enviada só ao GitHub, e fica guardada neste separador até ser fechado (um Silinx aberto de um ficheiro não a lembra).']);
  await page.dialogButton('Cancelar').catch(() => page.dialogButton('Cancel'));
  await page.waitNoDialog();
  await page.eval(() => localStorage.removeItem('silinx.lang'));
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { url: () => 'about:blank', timeout: 240000 });

uiTest('standalone edition (file://) in a user\'s browser (Chrome without --allow-file-access-from-files, Firefox, WebKit): Generate Programming File and Try it run in their workers (#512, #556)', PLAIN, async (page) => {
  await page.goto(pathToFileURL(html).href);
  await page.booted({ devices: true, what: 'standalone boot' });
  assert.equal(await page.eval(() => location.protocol), 'file:');
  assert.equal(await page.eval(() => window.SILINX_ASSET_LAYOUT.site), siteUrl, 'the assets from the site the build named');
  await page.menu('File', 'New Project…');
  await page.waitDialog('New Project Wizard');
  await page.dialogButton('Next >');   // (its kind: With an FPGA, #5041)
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'SoloPlain');
  await page.fill('.dlg-overlay .wiz-main select', 'blinky-fpga', { index: 0 });
  await page.fill('.dlg-overlay .wiz-main select', 'basys2', { index: 1 });   // (its board: after Start from, the same page, #6143)
  await page.dialogButton('Next >');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project?.name === 'SoloPlain' && window.Silinx.project.top);
  // the flow in its worker, down to the bitstream (the old code: "the Silinx toolchain could not start in
  // this browser: the worker failed")
  await page.setView('impl');
  await page.treeRow('#procs', 'Generate Programming File', { dbl: true, exact: true });
  await page.waitConsole(/=== SILINX DONE ===|could not start in this browser/, { timeout: 120000 });
  await page.waitFor(() => !window.Silinx.busy, [], { what: 'flow finished', timeout: 30000 });
  const log = await page.consoleText();
  assert.doesNotMatch(log, /could not start in this browser|the Yosys worker failed|SILINX FAILED|Process failed/);
  for (const re of [/=== SILINX STEP synth ===/, /=== SILINX STEP bitgen ===/, /Bitstream: build\/top\.bit/, /=== SILINX DONE ===/]) assert.match(log, re);
  assert.ok((await fs.readFile(await waitDownload(page, 'top.bit'))).length > 100_000, 'top.bit downloaded');
  // Try it (the Board Emulator's until #8051 phase 6): the compiled engine, its run in its worker, Yosys in its own
  await triedCompiled(page);
}, { url: () => 'about:blank', timeout: 300000 });

// #418: Try it (the Board Emulator's until #8051 phase 6) in the browser edition compiles the design with the site's Yosys (its assets)
uiTest('#3227 browser edition: Share Project… hosts the room in the page (its link …#view=<room>.<key>.host.<owner\'s key>), the follower in with no code (#5868)', E, async (page) => {
  await page.goto(siteUrl);
  await page.booted({ devices: true, what: 'site boot' });
  await page.menu('File', 'New Project…');
  await page.waitDialog('New Project Wizard');
  await page.dialogButton('Next >');   // (its kind: With an FPGA, #5041)
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'WebShare');
  await page.fill('.dlg-overlay .wiz-main select', 'gates-fpga', { index: 0 });
  await page.fill('.dlg-overlay .wiz-main select', 'basys2', { index: 1 });   // (its board: after Start from, the same page, #6143)
  await page.dialogButton('Next >');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project?.name === 'WebShare');
  // (the meeting point between this browser's pages: the tests never reach the public trackers)
  await page.eval(() => { localStorage.setItem('silinx.collab.meeting', 'local'); localStorage.setItem('silinx.dev.collab.meeting', 'local'); });
  await page.menu('File', 'Share Project…');
  await page.waitDialog('Share Project');
  // (Live chosen in its window: the copy its default, #3698)
  await page.click('.dlg-overlay input[data-field=how-live-peer]');   // (#4640: one of the Share: row's three)
  await page.waitFor(() => !!document.querySelector('.dlg-overlay input[data-field=name]'), [], { what: 'the live window' });
  // (#4543, #4634: no Cloudflare relay set up: peer to peer chosen, Start Sharing enabled; this page hosts it, met at
  // the meeting point)
  assert.deepEqual(await page.eval(() => [document.querySelector('.dlg-overlay input[name=share-how]:checked')?.value, [...document.querySelectorAll('.dlg-overlay .share-about > p')].find((p) => getComputedStyle(p).visibility !== 'hidden')?.dataset.way === 'live-peer', document.querySelector('.dlg-overlay .dlg-buttons button.primary').disabled]), ['live-peer', true, false]);
  await page.fill('.dlg-overlay input[data-field=name]', 'Ana');
  await page.dialogButton('Start Sharing');
  const link = await page.waitFor(() => (document.querySelector('.dlg-overlay .link-field:has([data-field=link]) .link-generate:not(:disabled)')?.click(), document.querySelector('.dlg-overlay input[data-field=link]')?.value) || null, [], { what: 'the link' });
  assert.ok(link.startsWith(siteUrl) && /#view=[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}\.host\.[A-Za-z0-9_-]{86}&owner=[A-Za-z0-9_-]{86}$/.test(link), link);
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg-overlay .dlg-buttons .btn')].map((b) => b.textContent)), ['Start Sharing', 'Stop Sharing', 'Close']);
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .collab-hosted').hidden), false);
  await page.waitConsole(/^This page hosts the shared project: its followers find it at the meeting point when they open the link; it lasts while this page is open\.$/m);
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .collab-hosted').textContent), 'This page hosts it: its followers find it when they open the link.');
  // (the meeting point's Trystero in the site's bundle, #3227)
  assert.ok((await fs.readFile(path.join(site, 'index.html'), 'utf8')).includes('Trystero'), 'Trystero bundled');
  // a follower opens the link in the site: the project opened, read only (#3320: the start-up's storage refused it)
  await page.eval(() => { localStorage.setItem('silinx.collab.stun', '[]'); localStorage.setItem('silinx.dev.collab.stun', '[]'); });
  const fp = await env.newPage(siteUrl, { sibling: page });
  try {
    await fp.waitFor(() => window.SilinxApp && window.Silinx?.devices, [], { what: 'the follower\'s site boot' });
    await fp.goto(`${siteUrl}?f=1${new URL(link).hash}`);
    await fp.waitDialog('Follow a Shared Project');
    await fp.fill('.dlg-overlay input[data-field=name]', 'Rui');
    await fp.dialogButton('Follow');
    await fp.waitFor(() => window.Silinx?.project?.name === 'WebShare' && window.Silinx.startupChecked, [], { what: 'the shared project open', timeout: 30000 });
    await page.waitConsole(/^Rui follows your project "WebShare"\.$/m);
    assert.doesNotMatch(await fp.consoleText(), /^(WARNING|ERROR)/m);
    assert.deepEqual(fp.errors, []);
  } finally { await fp.close(); }
  await page.dialogButton('Stop Sharing');
  await page.waitConsole(/^Stopped sharing "WebShare": its followers no longer see it\.$/m);
  // (the window kept, #3996: Start Sharing again offered)
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .collab-links').hidden), true);
  await page.dialogButton('Close');
  await page.waitNoDialog();
  assert.doesNotMatch(await page.consoleText(), /^(WARNING|ERROR)/m);
}, { url: () => 'about:blank', timeout: 120000 });

uiTest('browser edition: Try it runs blinky on the compiled engine, Yosys from the site\'s assets', E, async (page) => {
  await page.goto(siteUrl);
  await page.booted({ devices: true, what: 'site boot' });
  await page.menu('File', 'New Project…');
  await page.waitDialog('New Project Wizard');
  await page.dialogButton('Next >');   // (its kind: With an FPGA, #5041)
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'WebEmu');
  await page.fill('.dlg-overlay .wiz-main select', 'blinky-fpga', { index: 0 });
  await page.fill('.dlg-overlay .wiz-main select', 'basys2', { index: 1 });   // (its board: after Start from, the same page, #6143)
  await page.dialogButton('Next >');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project?.name === 'WebEmu' && window.Silinx.project.top);
  // (its run in its worker, #427) the board's time runs at the clock's rate (real time): blinky's knight rider moves
  const id = await triedCompiled(page);
  assert.ok(await page.eval((d, n) => window.SilinxApp.findDoc(d).circuitEditor.sim().boards()[n].leds.some((v) => v > 0), BENCH_DOC, id), 'an LED lit');
}, { url: () => 'about:blank', timeout: 240000 });

uiTest('#280 browser edition: Generate Programming File again, the design unchanged: the synthesis up to date, not run again', E, async (page) => {
  await page.goto(siteUrl);
  await page.booted({ devices: true, what: 'site boot' });
  await page.menu('File', 'New Project…');
  await page.waitDialog('New Project Wizard');
  await page.dialogButton('Next >');   // (its kind: With an FPGA, #5041)
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'Again');
  await page.fill('.dlg-overlay .wiz-main select', 'blinky-fpga', { index: 0 });
  await page.fill('.dlg-overlay .wiz-main select', 'basys2', { index: 1 });   // (its board: after Start from, the same page, #6143)
  await page.dialogButton('Next >');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project?.name === 'Again' && window.Silinx.project.top);
  await page.setView('impl');
  const run = async () => {
    const before = (await page.consoleText()).length;
    await page.treeRow('#procs', 'Generate Programming File', { dbl: true, exact: true });
    await page.waitFor((b) => /Process "Generate Programming File" (completed successfully|failed)/.test(window.__console().slice(b)), [before], { what: 'the flow', timeout: 120000 });
    return (await page.consoleText()).slice(before);
  };
  let log = await run();
  assert.match(log, /=== SILINX STEP synth ===/);
  assert.match(log, /Process "Generate Programming File" completed successfully(?! with)/);
  log = await run();
  assert.doesNotMatch(log, /=== SILINX STEP synth ===/);
  assert.match(log, /Process "Synthesize - Yosys" is up to date: its netlist build\/open\/top\.json is used\./);
  assert.match(log, /=== SILINX STEP translate ===[\s\S]*=== SILINX STEP bitgen ===/);
  assert.match(log, /Process "Generate Programming File" completed successfully(?! with)/);
  const st = await page.eval(() => window.SilinxApp.S.status);
  for (const id of ['synth', 'translate', 'map', 'par', 'impl', 'bitgen']) assert.equal(st[id], 'ok', id);   // (no warnings, #6289)
}, { url: () => 'about:blank', timeout: 240000 });

// (#2497: on CI only, this test's and Open Workspace Folder's reload timed out waiting for the load event: the harness's
// goto / reload now name the requests the page still waits for)
uiTest('#967 #4628 browser edition: what Implement needs is downloaded once the page is idle after a project opens (not while it opens) and kept in Cache Storage, by their content; Implement then fetches none of it, after a reload too; with none kept, the first Implement downloads it, saying so', E, async (page) => {
  const assets = `${siteUrl}assets/`;
  // (nextpnr's too, its WebAssembly and its chip databases, #2792; the bundles' bundle.js is an import, not assetFetch's)
  const versioned = () => served.filter((p) => /^assets\/(vendor\/(yowasp-yosys|nextpnr-spartan6?)\/[^/]+\/(gen\/(?!bundle\.js)|chipdb\/)|dev-[0-9a-f]+\/(devices|bitdb)\/)/.test(p));
  const boot = async () => {
    await page.goto(siteUrl);
    await page.booted({ devices: true, what: 'site boot' });
  };
  const cached = () => page.eval(async () => (await (await caches.open('silinx-assets')).keys()).map((r) => r.url));
  const run = async () => {
    const before = (await page.consoleText()).length;
    await page.treeRow('#procs', 'Generate Programming File', { dbl: true, exact: true });
    await page.waitFor((b) => /Process "Generate Programming File" (completed successfully|failed)/.test(window.__console().slice(b)), [before], { what: 'the flow', timeout: 120000 });
    await page.waitFor(() => !window.Silinx.busy, [], { what: 'flow finished' });
    return (await page.consoleText()).slice(before);
  };
  await boot();
  // an empty cache, but for an older version's device description and the development edition's (dev/ beside the site)
  await page.eval(async (a) => {
    await caches.delete('silinx-assets');
    const c = await caches.open('silinx-assets');
    await c.put(`${a}0.0.1/devices/xc3s250ecp132-4.json.gz`, new Response('old'));
    await c.put(`${a.replace(/assets\/$/, 'dev/assets/')}dev-0000000/devices/xc3s250ecp132-4.json.gz`, new Response('the dev edition\'s'));
  }, assets);
  // (#4628: the background download 3 s after the project opened here, the page loaded long before, then when the browser is
  // idle: its idle callbacks noted)
  await page.eval(() => {
    window.SILINX_PREPARE_DELAY = 3000;
    const ric = window.requestIdleCallback.bind(window);
    window.__idle = [];
    window.requestIdleCallback = (f, o) => ric((d) => { window.__idle.push(o?.timeout); f(d); }, o);
  });
  served.length = 0;
  servedAt.clear();
  await page.menu('File', 'New Project…');
  await page.waitDialog('New Project Wizard');
  await page.dialogButton('Next >');   // (its kind: With an FPGA, #5041)
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'Kept');
  await page.fill('.dlg-overlay .wiz-main select', 'blinky-fpga', { index: 0 });
  await page.fill('.dlg-overlay .wiz-main select', 'basys2', { index: 1 });   // (its board: after Start from, the same page, #6143)
  await page.dialogButton('Next >');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project?.name === 'Kept' && window.Silinx.project.top);
  // (a fast connection, as the harness gives Chrome whatever the machine's network: on a slow one the download waits for
  // the first Implement, #8833)
  assert.equal(await page.eval(() => navigator.connection?.effectiveType ?? '4g'), '4g', 'the connection the harness pins');
  const opened = Date.now();
  // not while the project opens: none of it asked for in the next second and a half
  await new Promise((ok) => setTimeout(ok, 1500));
  assert.deepEqual(versioned(), [], 'nothing downloaded while the project opens');
  // in the background, once the browser is idle after the delay: Yosys, the XC3S250E's device description and its bit database,
  // nextpnr and the XC3S250E's chip database (the default engine's, #2136)
  const want = [...['bundle.js', 'yosys.core.wasm', 'yosys.core2.wasm', 'yosys.core3.wasm', 'yosys.core4.wasm', 'yosys-resources.0.tar'].map((f) => `vendor/yowasp-yosys/[^/]+/gen/${f}`),
    ...['bundle.js', ...['', '2', '3', '4'].map((n) => `nextpnr-himbaechel-spartan3e.core${n}.wasm`), 'nextpnr-himbaechel-spartan3e-resources.0.tar'].map((f) => `vendor/nextpnr-spartan/[^/]+/gen/${f}`),
    'vendor/nextpnr-spartan/[^/]+/chipdb/chipdb-xc3s250e.bin.gz',
    // (the device description and the bit database by their content, #4628)
    'sha256/[A-Za-z0-9_-]{43}/xc3s250ecp132-4.json.gz', ...['s3e-tiles', 'xc3s250e-tiles', 'xc3s250e-layout', 'xc3s250e-lut', 'xc3s250e-bram', 'xc3s250e-cp132-pads'].map((f) => `sha256/[A-Za-z0-9_-]{43}/${f}.json`)];
  await page.waitFor((a, w) => caches.open('silinx-assets').then((c) => c.keys()).then((ks) => w.every((p) => ks.some((k) => new RegExp(`^${a}${p}$`).test(k.url)))), [assets.replace(/[.]/g, '\\.'), want], { what: 'the assets prefetched', timeout: 60000 });
  // (and the download ended: its files are in the cache a moment before it says so, and a run started in between joins it,
  // its lines, "Downloading the Silinx toolchain…", in the run's, #4658)
  await page.waitFor(() => window.SILINX_PREPARING === 0, [], { what: 'the prefetch ended' });
  const keys = await cached();
  assert.equal(keys.length, want.length + 1, keys.join('\n'));
  // the older version's entry pruned, the development edition's kept
  assert.ok(!keys.some((k) => k.includes('/0.0.1/')));
  assert.ok(keys.some((k) => k.includes('/dev/assets/dev-0000000/')));
  assert.equal(versioned().filter((p) => p.endsWith('yosys.core.wasm')).length, 1, 'Yosys downloaded once');
  // asked for 3 s after the opening at the earliest, from an idle callback (its timeout, 10 s)
  const first = Math.min(...[...servedAt].filter(([p]) => versioned().includes(p)).map(([, t]) => t));
  assert.ok(first >= opened + 1500, `the first asset ${first - opened} ms after the project opened`);
  assert.ok((await page.eval(() => window.__idle)).includes(10000), 'from an idle callback');
  // the first Implement: nothing of them fetched, Yosys said kept
  await page.setView('impl');
  served.length = 0;
  let log = await run();
  assert.match(log, /Loading Yosys \(WebAssembly, kept by this browser\)…/);
  assert.match(log, /Placed and routed by nextpnr in \d/);
  assert.match(log, /=== SILINX STEP synth ===[\s\S]*=== SILINX DONE ===/);
  assert.match(log, /Process "Generate Programming File" completed successfully(?! with)/);
  assert.doesNotMatch(log, /WARNING|ERROR|Downloading/);
  assert.deepEqual(versioned(), []);
  // a reload (a new flow worker, new Yosys workers): still from the cache
  await boot();
  await page.waitFor(() => window.Silinx.project?.name === 'Kept');
  await page.eval(() => { window.Silinx.synthDone = null; });   // (the synthesis run again: Yosys loaded)
  await page.setView('impl');
  served.length = 0;
  log = await run();
  assert.match(log, /Loading Yosys \(WebAssembly, kept by this browser\)…/);
  assert.match(log, /=== SILINX STEP synth ===/);
  assert.match(log, /Process "Generate Programming File" completed successfully(?! with)/);
  assert.deepEqual(versioned(), []);
  // an empty cache and no prefetch: the run says what it waits for, downloads them and keeps them
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.SILINX_PREPARE_DELAY = 1e9;' });
  await page.eval(() => caches.delete('silinx-assets'));
  await boot();
  await page.waitFor(() => window.Silinx.project?.name === 'Kept');
  await page.eval(() => { window.Silinx.synthDone = null; });
  await page.setView('impl');
  served.length = 0;
  log = await run();
  // (#4628: the toolchain first, its size the build's, its progress by quarters; then Yosys, kept)
  const sizes = await page.eval(() => window.SILINX_ASSET_LAYOUT.sizes);
  const total = Object.entries(sizes).filter(([p]) => want.some((w) => new RegExp(`^${w.replace('sha256/[A-Za-z0-9_-]{43}', 'dev-[0-9a-f]+/(devices|bitdb)')}$`).test(p))).reduce((n, [, b]) => n + b, 0);
  assert.ok(total > 50e6, `${total} bytes`);
  const mb = (n) => (n / 1e6).toFixed(1);
  assert.deepEqual(log.match(/^.*(Downloading the Silinx toolchain|Downloaded [\d.]+ of).*$/gm).map((l) => l.replace(/^.*?(?=Download)/, '')), [
    `Downloading the Silinx toolchain for the xc3s250ecp132-4 (${mb(total)} MB: once, then kept by this browser)…`,
    ...[1, 2, 3, 4].map((q) => `Downloaded ${mb(total * q / 4)} of ${mb(total)} MB (${q * 25}%)`)]);
  assert.ok(log.indexOf('(100%)') < log.indexOf('Loading Yosys (WebAssembly, kept by this browser)…'), 'downloaded before the run');
  assert.doesNotMatch(log, /Downloading Yosys/);
  assert.doesNotMatch(log, /WARNING|ERROR/);
  assert.match(log, /Process "Generate Programming File" completed successfully(?! with)/);
  assert.ok(versioned().some((p) => p.endsWith('yosys.core.wasm')) && versioned().some((p) => p.endsWith('.json.gz')));
  assert.ok(versioned().some((p) => p.endsWith('nextpnr-himbaechel-spartan3e.core.wasm')) && versioned().some((p) => p.endsWith('chipdb-xc3s250e.bin.gz')), versioned().join('\n'));
  await page.waitFor(() => caches.open('silinx-assets').then((c) => c.keys()).then((ks) => ks.length >= 8), [], { what: 'kept by the run' });
}, { url: () => 'about:blank', timeout: 300000, skip: chromeOnly });   // (Page.addScriptToEvaluateOnNewDocument)

uiTest('#1051 the site installable as an app: its manifest, icons and service worker; with the site out of reach the page opens and Generate Programming File runs', E, async (page) => {
  const boot = async (url = siteUrl) => {
    await page.goto(url);
    await page.booted({ devices: true, what: `boot of ${url}` });
  };
  await boot();
  // the page links its manifest; the manifest names the edition's folder and its icons, which the site serves at their sizes
  const manifest = await page.eval(async () => {
    const link = document.querySelector('link[rel="manifest"]');
    const m = await (await fetch(link.href)).json();
    const icons = await Promise.all(m.icons.map((i) => new Promise((ok) => { const im = new Image(); im.onload = () => ok(`${i.src} ${im.naturalWidth}x${im.naturalHeight} ${i.purpose}`); im.onerror = () => ok(`${i.src} not loaded`); im.src = new URL(i.src, link.href).href; })));
    return { href: link.href, theme: document.querySelector('meta[name="theme-color"]')?.content, m, icons };
  });
  assert.equal(manifest.href, `${siteUrl}manifest.webmanifest`);
  assert.equal(manifest.theme, '#a5121a');
  assert.deepEqual([manifest.m.id, manifest.m.start_url, manifest.m.scope, manifest.m.display, manifest.m.name, manifest.m.short_name], ['./', './', './', 'standalone', 'Silinx (development)', 'Silinx dev']);
  assert.deepEqual(manifest.icons, ['icons/silinx-192.png 192x192 any', 'icons/silinx-512.png 512x512 any', 'icons/silinx-maskable-512.png 512x512 maskable']);
  // its service worker, scoped to the edition's folder, controls the page once reloaded
  const scope = await page.eval(async () => (await navigator.serviceWorker.ready).scope);
  assert.equal(scope, siteUrl);
  await boot();
  assert.equal(await page.eval(() => navigator.serviceWorker.controller?.scriptURL ?? null), `${siteUrl}sw.js`);
  if (BROWSER === 'chrome') {
    // installable, as Chrome sees it: no error in the manifest, none against installing it
    const { errors } = await page.send('Page.getAppManifest', {});
    assert.deepEqual(errors, []);
    // (the test's browser context is an incognito one, where Chrome installs nothing: that reason only)
    const { installabilityErrors } = await page.send('Page.getInstallabilityErrors');
    assert.deepEqual(installabilityErrors.map((e) => e.errorId), ['in-incognito']);
  }
  // the development edition (dev/ beside it): a worker of its own, which the root's does not take over
  await boot(`${siteUrl}dev/`);
  assert.equal(await page.eval(async () => (await navigator.serviceWorker.ready).scope), `${siteUrl}dev/`);
  // the downloaded file's copy on the site: no manifest
  await boot(`${siteUrl}Silinx.html`);
  assert.equal(await page.eval(() => document.querySelector('link[rel="manifest"]')), null);
  // a project: what Implement needs is kept when it opens (#967), once the page is idle (#4628)
  await boot();
  await page.eval(() => { window.SILINX_PREPARE_DELAY = 0; });
  await page.menu('File', 'New Project…');
  await page.waitDialog('New Project Wizard');
  await page.dialogButton('Next >');   // (its kind: With an FPGA, #5041)
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'Away');
  await page.fill('.dlg-overlay .wiz-main select', 'blinky-fpga', { index: 0 });
  await page.fill('.dlg-overlay .wiz-main select', 'basys2', { index: 1 });   // (its board: after Start from, the same page, #6143)
  await page.dialogButton('Next >');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project?.name === 'Away' && window.Silinx.project.top);
  // (a fast connection, as the harness gives Chrome whatever the machine's network: on a slow one the download waits for
  // the first Implement, #8833)
  assert.equal(await page.eval(() => navigator.connection?.effectiveType ?? '4g'), '4g', 'the connection the harness pins');
  // (nextpnr's bundle and the device's chip database too, the default engine's, #2136)
  await page.waitFor(() => caches.open('silinx-assets').then((c) => c.keys()).then((ks) => ks.length >= 20 && ks.some((k) => k.url.endsWith('/chipdb/chipdb-xc3s250e.bin.gz'))), [], { what: 'the assets prefetched', timeout: 90000 });
  // the site out of reach: the page opens from the worker's copy, the project with it, and the flow runs to the bitstream
  unreachable = true;
  try {
    served.length = 0;
    await boot();
    await page.waitFor(() => window.Silinx.project?.name === 'Away');
    // (the tab's title once the project is shown: its name set first, #8320)
    await page.waitFor((x) => document.title === x, [`Away — Silinx ${versionLabel(build)}`], { what: 'the project\'s title' });
    await page.setView('impl');
    await page.treeRow('#procs', 'Generate Programming File', { dbl: true, exact: true });
    await page.waitFor(() => /Process "Generate Programming File" (completed successfully|failed)/.test(window.__console()), [], { what: 'the flow', timeout: 120000 });
    await page.waitFor(() => !window.Silinx.busy, [], { what: 'flow finished' });
    const log = await page.consoleText();
    assert.match(log, /Loading Yosys \(WebAssembly, kept by this browser\)…/);
    assert.match(log, /Process "Generate Programming File" completed successfully(?! with)/);
    assert.match(log, /Placed and routed by nextpnr in \d/);   // (the default engine, from the cache too, #2136)
    assert.doesNotMatch(log, /WARNING|ERROR|Downloading/);
    // a first drawing laid out with ELK, never used on this page before: the worker's copy (#9577)
    assert.equal(await page.eval(() => typeof window.ELK), 'undefined');
    await page.treeRow('#hier', 'top', { right: true, exact: true });
    await page.click('body > .menu-popup .mi', { text: 'Convert to Schematic (editable)…' });
    await page.waitFor(() => /^sch:.*top\.sch\.json$/.test(window.Silinx.active?.id) && window.Silinx.active.schEditor?.getDoc().symbols.length > 0, [], { what: 'top converted' });
    assert.equal(await page.eval(() => typeof window.ELK), 'function');
    assert.doesNotMatch(await page.consoleText(), /WARNING|ERROR/);
    // asked, unanswered: the page (the network first) and the browser's check for a newer worker; nothing of the flow's
    assert.deepEqual([...new Set(served)].sort(), ['unreachable /', 'unreachable /sw.js'], 'what was asked of the site');
  } finally { unreachable = false; }
}, { url: () => 'about:blank', timeout: 300000 });

uiTest('#4694 browser edition: a reload reopens the project where it was at once, waiting neither for the toolchain\'s download nor for the network', E, async (page) => {
  const boot = async () => {
    await page.goto(siteUrl);
    await page.booted({ devices: true, what: 'site boot' });
  };
  await boot();
  await page.eval(async () => { await navigator.serviceWorker.ready; });
  await boot();   // (the page under its service worker)
  await page.eval(async () => { await caches.delete('silinx-assets'); });
  await page.menu('File', 'New Project…');
  await page.waitDialog('New Project Wizard');
  await page.dialogButton('Next >');   // (its kind: With an FPGA, #5041)
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'Back');
  await page.fill('.dlg-overlay .wiz-main select', 'blinky-fpga', { index: 0 });
  await page.fill('.dlg-overlay .wiz-main select', 'basys2', { index: 1 });   // (its board: after Start from, the same page, #6143)
  await page.dialogButton('Next >');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project?.name === 'Back' && window.Silinx.project.top);
  // (its bench opened first, its toast after it, web/js/wizards.js: knight.vhd opened before it was put behind the bench,
  // which then was in front after the reload, #7114)
  await page.waitFor(() => [...document.querySelectorAll('.toast')].some((t) => t.textContent.includes('Project Back created')), [], { what: 'made and opened', timeout: 30000 });
  await page.eval(() => window.SilinxApp.openFile('basys2/src/knight.vhd'));
  await page.waitFor(() => window.Silinx.active?.id === 'file:basys2/src/knight.vhd');
  // the site out of reach and nothing of the toolchain kept: the page from the worker, the project from the browser's
  // storage, its file in front, at once (the toolchain's download comes 15 s after at the earliest, #4628)
  unreachable = true;
  try {
    served.length = 0;
    const t0 = Date.now();
    await boot();
    await page.waitFor(() => window.Silinx.project?.name === 'Back' && window.Silinx.active?.id === 'file:basys2/src/knight.vhd' && !('restoring' in document.documentElement.dataset), [], { what: 'the project reopened where it was' });
    const took = Date.now() - t0;
    assert.ok(took < 5000, `reopened in ${took} ms`);
    assert.deepEqual(await page.eval(async () => (await caches.keys()).includes('silinx-assets') ? (await (await caches.open('silinx-assets')).keys()).length : 0), 0, 'no toolchain downloaded');
    assert.deepEqual([...new Set(served)].filter((p) => !/^unreachable \/(sw\.js)?$/.test(p)), [], 'nothing but the page and its worker asked of the site');
    assert.doesNotMatch(await page.consoleText(), /WARNING|ERROR|Downloading/);
  } finally { unreachable = false; }
}, { url: () => 'about:blank', timeout: 300000 });

uiTest('browser edition: File ▸ Open Workspace Folder… keeps the projects in a folder on the disk, in the full application\'s format', E, async (page) => {
  const fakeUrl = `${siteUrl}__test/fs-access-fake.js`;
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: FAKE_FOLDER(fakeUrl) });
  const boot = async () => {
    await page.eval(async (url) => window.__fakeRoot && (await import(url)).flushFake(window.__fakeRoot), fakeUrl).catch(() => {});   // the fake folder written
    await page.goto(siteUrl);
    await page.waitFor(() => window.SilinxApp?.S.menus?.length && window.Silinx.devices
      && document.querySelector('#start-page .start-storage .entry, #hier .lbl'), [], { what: 'site boot' });
  };
  const files = () => page.eval(async (url) => (await import(url)).dump(window.__fakeRoot), fakeUrl);
  await boot();
  await page.waitConsole(/Browser edition: projects are stored in this browser \(File > Export Project \(\.zip\)… to keep a copy; File > Open Workspace Folder… keeps them in a folder on the disk\)\. Implement Design/);
  assert.equal(await statusStorage(page), 'Storage: this browser');
  assert.deepEqual(await fileMenu(page), [{ label: 'Open Workspace Folder…', disabled: false, title: '' }]);
  assert.deepEqual(await startEntries(page), [
    { text: 'In this browser\'s storage.', link: false, title: '' },
    { text: 'Open Workspace Folder…', link: true, title: '' },
  ]);
  // a project in the browser's storage, then the folder
  await newProject(page, 'InBrowser', 'blinky-fpga');
  await page.menu('File', 'Open Workspace Folder…');
  await page.waitConsole(/Projects are now kept in the folder 'Silinx-projects' on the disk: each project is a folder in the format of the full Silinx application\./);
  assert.deepEqual(await page.eval(() => window.__picker), { id: 'silinx-workspace', mode: 'readwrite' });
  assert.equal(await page.eval(() => window.Silinx.project), null, 'the browser storage\'s project is closed');
  assert.equal(await statusStorage(page), 'Storage: folder Silinx-projects');
  // the New Project wizard names the folder (#125)
  await page.menu('File', 'New Project…');
  await page.waitDialog('New Project Wizard');
  await page.dialogButton('Next >');   // (its kind: With an FPGA, #5041)
  assert.deepEqual(await page.eval(() => [document.querySelector('.dlg-overlay .wiz-main .form-grid input[disabled]').value, document.querySelector('.dlg-overlay .wiz-main .form-grid + .hint').textContent]),
    ['Silinx-projects/…', 'Projects are kept in the folder Silinx-projects on the disk (File ▸ Open Workspace Folder… to change it).']);
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  assert.deepEqual(await fileMenu(page), [{ label: 'Open Workspace Folder…', disabled: false, title: '' },
    { label: 'Copy Browser Projects to the Folder', disabled: false, title: '' }, { label: 'Use Browser Storage', disabled: false, title: '' }]);
  await page.waitFor(() => /In the folder/.test(document.querySelector('#start-page .start-storage')?.textContent || ''));
  assert.deepEqual((await startEntries(page)).map((e) => e.text), ['In the folder Silinx-projects on the disk.', 'Open Workspace Folder…', 'Copy Browser Projects to the Folder', 'Use Browser Storage']);
  // a project created and edited in the folder: a project folder as the full application's
  await newProject(page, 'Disk', 'stopwatch-fpga');
  // (New Project opens it on its bench, #6834: waited for, the file then opened over it)
  await page.waitFor(() => window.Silinx.active?.path === 'bench.circ.json', [], { what: 'its bench open' });
  await page.eval(() => window.SilinxApp.openFile('basys2/src/stopwatch.vhd'));
  await page.waitFor(() => window.Silinx.active?.id === 'file:basys2/src/stopwatch.vhd' && window.Silinx.active.editor);
  await page.eval(() => { const ed = window.Silinx.active.editor; ed.focus(); ed.setCursor({ line: 0, ch: 0 }); ed.replaceSelection('-- kept in the folder\n'); });
  await page.waitFor(() => !window.Silinx.active.tab.classList.contains('dirty'));
  let tree = await files();
  assert.ok(tree['Disk/basys2/src/stopwatch.vhd'].startsWith('-- kept in the folder\n'));
  const example = JSON.parse(await fs.readFile(path.join(ROOT, 'examples/stopwatch-fpga/silinx.json'), 'utf8'));
  const pj = JSON.parse(tree['Disk/silinx.json']);
  assert.equal(tree['Disk/silinx.json'], `${JSON.stringify(pj, null, 2)}\n`);
  // (its top and constraints on its bench's part, #7191, its board too, #7892: read as the project is)
  const pjRead = (await import('../../core/device-settings.js')).projectFromBench(pj, tree['Disk/bench.circ.json'] ?? null);
  assert.equal(pj.board, undefined);
  assert.deepEqual({ name: pj.name, board: pjRead.board, top: pjRead.top, files: pj.files, constraints: pjRead.constraints },
    // (the example's files at its root, the project's in basys2/: #7013)
    { name: 'Disk', board: 'basys2', top: example.top, files: example.files.map((f) => ({ ...f, path: `basys2/${f.path}` })), constraints: `basys2/constraints/${example.top}.ucf` });   // (named after its top, #8302)
  for (const f of await fs.readdir(path.join(ROOT, 'examples/stopwatch-fpga/src'))) assert.ok(`Disk/basys2/src/${f}` in tree, f);
  assert.equal(Object.keys(tree).some((k) => k.startsWith('InBrowser/')), false);
  // the browser storage's projects copied into the folder (once: then they are there), asked first (#6148): Cancel copies none
  const ask = "Copy the 1 project(s) of this browser's storage into the folder 'Silinx-projects'? A project the folder already has is not replaced.";
  await page.menu('File', 'Copy Browser Projects to the Folder');
  await page.waitDialog('Copy Browser Projects to the Folder');
  assert.deepEqual(await page.eval(() => [document.querySelector('.dlg-overlay .msg-text').textContent, ...[...document.querySelectorAll('.dlg-overlay .dlg-buttons .btn')].map((b) => b.textContent.trim())]),
    [ask, 'Copy', 'Cancel']);
  // (in Portuguese: the question and its answers, by the app's translations: the standalone build serves no /js/i18n.js)
  const PT = (await import('../../web/js/i18n.js')).LOCALES.pt;
  const inPt = (q) => { if (q in PT.strings) return PT.strings[q]; const p = PT.patterns.find(([re]) => re.test(q)); return p ? q.replace(p[0], p[1]) : q; };
  assert.deepEqual([ask, 'Copy', 'Cancel', 'Copy Browser Projects to the Folder'].map(inPt),
    ["Copiar o(s) 1 projeto(s) do armazenamento deste navegador para a pasta 'Silinx-projects'? Um projeto que a pasta já tenha não é substituído.", 'Copiar', 'Cancelar', 'Copiar os Projetos do Navegador para a Pasta']);
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  assert.equal(Object.keys(await files()).some((k) => k.startsWith('InBrowser/')), false, 'nothing copied on Cancel');
  await page.menu('File', 'Copy Browser Projects to the Folder');
  await page.waitDialog('Copy Browser Projects to the Folder');
  await page.dialogButton('Copy');
  await page.waitConsole(/Copied 1 project\(s\) from the browser's storage into the folder 'Silinx-projects': InBrowser\./);
  tree = await files();
  assert.equal(JSON.parse(tree['InBrowser/silinx.json']).name, 'InBrowser');
  assert.ok(tree['InBrowser/basys2/src/top.vhd']);
  await page.menu('File', 'Copy Browser Projects to the Folder');
  await page.waitDialog('Copy Browser Projects to the Folder');
  await page.dialogButton('Copy');
  await page.waitConsole(/No project copied into the folder 'Silinx-projects'\.\s+WARNING: project 'InBrowser' was not copied: the folder 'Silinx-projects' already has a project of that name\./);
  // reloaded: the folder again (the browser still gives the permission), the project open, the edit kept
  await boot();
  await page.waitFor(() => window.Silinx.project?.name === 'Disk', [], { what: 'reopened from the folder' });
  await page.waitConsole(/Browser edition: projects are stored in the folder 'Silinx-projects' on the disk \(File > Use Browser Storage to keep them in this browser\)\. Implement Design/);
  assert.equal(await statusStorage(page), 'Storage: folder Silinx-projects');
  await page.eval(() => window.SilinxApp.openFile('basys2/src/stopwatch.vhd'));
  await page.waitFor(() => window.Silinx.active?.editor && window.Silinx.active.editor.getValue().startsWith('-- kept in the folder\n'));
  // the browser's answer late (#4656: Chrome's took 10 s): the app up at once on the browser's storage, saying it waits; the
  // answer, granted, then reopens the folder and the project where it was (its file's editor in front)
  await page.eval(() => localStorage.setItem('__fakefs.answerAfter', '4000'));
  const booted = Date.now();
  await boot();
  await page.waitFor(() => !('starting' in document.documentElement.dataset), [], { what: 'the app up' });
  assert.ok(Date.now() - booted < 3500, `up in ${Date.now() - booted} ms, not waiting for the answer`);
  assert.equal(await page.eval(() => window.Silinx.project), null);
  await page.waitConsole(/Waiting for the browser's permission to the workspace folder 'Silinx-projects'…/);
  await page.waitFor(() => window.Silinx.project?.name === 'Disk' && window.Silinx.active?.id === 'file:basys2/src/stopwatch.vhd', [], { what: 'reopened where it was once the answer came', timeout: 20000 });
  assert.ok(Date.now() - booted >= 4000);
  await page.waitConsole(/Projects are kept in the folder 'Silinx-projects' on the disk \(the browser's permission came late\)\./);
  assert.equal(await statusStorage(page), 'Storage: folder Silinx-projects');
  assert.doesNotMatch(await page.consoleText(), /needs the browser's permission again|has not answered|WARNING|ERROR/);
  // no answer at all (#4694: Chrome stuck on the folder until it was restarted): said once, with the remedy, the deadline
  // passed (2 s here, 10 s in use); the app on the browser's storage meanwhile
  await page.eval(() => { localStorage.setItem('__fakefs.answerAfter', '-1'); localStorage.setItem('__fakefs.noAnswer', '2000'); });
  await boot();
  await page.waitConsole(/Waiting for the browser's permission to the workspace folder 'Silinx-projects'…/);
  const silent = 'WARNING: The browser has not answered about the workspace folder \'Silinx-projects\' for 2 s: quit it completely (Cmd+Q on a Mac, ⋮ ▸ Exit on Windows and Linux; closing its window is not enough) and open it again.';
  await page.waitFor((w) => window.__console().includes(w), [silent], { what: 'the warning', timeout: 20000 });
  await new Promise((ok) => setTimeout(ok, 4000));
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#console-log .ln.warn, #console-log .ln.err')].map((l) => l.textContent)), [silent], 'that warning, once');
  assert.equal(await page.eval(() => window.Silinx.project), null);
  assert.equal(await statusStorage(page), 'Storage: this browser');
  await page.eval(() => { localStorage.setItem('__fakefs.answerAfter', '4000'); localStorage.removeItem('__fakefs.noAnswer'); });
  // late and not granted: as without it, said once it came
  await page.eval(() => localStorage.setItem('__fakefs.permission', 'prompt'));
  await boot();
  await page.waitConsole(/Waiting for the browser's permission to the workspace folder 'Silinx-projects'…/);
  await page.waitConsole(/The workspace folder 'Silinx-projects' needs the browser's permission again: Start page > Reopen Silinx-projects\./, { timeout: 20000 });
  assert.equal(await page.eval(() => window.Silinx.project), null);
  assert.equal(await statusStorage(page), 'Storage: this browser');
  await page.eval(() => localStorage.removeItem('__fakefs.answerAfter'));
  // after a browser restart the permission is asked again (a click: Reopen <folder>)
  await page.eval(() => localStorage.setItem('__fakefs.permission', 'prompt'));
  await boot();
  await page.waitConsole(/The workspace folder 'Silinx-projects' needs the browser's permission again: Start page > Reopen Silinx-projects\./);
  assert.equal(await page.eval(() => window.Silinx.project), null);
  assert.equal(await statusStorage(page), 'Storage: this browser');
  assert.deepEqual(await startEntries(page), [
    { text: 'In this browser\'s storage.', link: false, title: '' },
    { text: 'Reopen Silinx-projects', link: true, title: '' },
    { text: 'Open Workspace Folder…', link: true, title: '' },
  ]);
  assert.deepEqual((await fileMenu(page)).map((i) => i.label), ['Open Workspace Folder…', 'Reopen Silinx-projects']);
  await page.click('#start-page .start-storage a', { text: 'Reopen Silinx-projects' });
  await page.waitConsole(/Projects are now kept in the folder 'Silinx-projects' on the disk/);
  assert.equal(await page.eval(() => window.__fakeRoot.queryPermission({ mode: 'readwrite' })), 'granted');
  // (#4667: the project the reload left closed for want of the permission, reopened where it was: its file in front)
  await page.waitFor(() => window.Silinx.project?.name === 'Disk' && window.Silinx.active?.id === 'file:basys2/src/stopwatch.vhd', [], { what: 'the project reopened where it was' });
  assert.ok((await page.eval(() => window.Silinx.active.editor.getValue())).startsWith('-- kept in the folder\n'));
  assert.equal(await statusStorage(page), 'Storage: folder Silinx-projects');
  await page.menu('File', 'Open Project…');
  await page.waitDialog('Open Project');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg-overlay table.grid tr td:first-child')].map((td) => td.textContent)), ['Disk', 'InBrowser']);
  // (Stored In: the folder opened, #4314)
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg-overlay table.grid td.pj-place')].map((td) => [td.textContent, td.title])),
    [['Workspace Folder', 'Kept in the workspace folder.'], ['Workspace Folder', 'Kept in the workspace folder.']]);
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  // the build's files go into the project's build/ folder, as the full application writes them
  await page.eval(() => window.SilinxApp.openProject('InBrowser').then(() => window.SilinxApp.showLeftPage('design')));
  await page.waitFor(() => window.Silinx.project?.name === 'InBrowser' && window.Silinx.project.top);
  await page.setView('impl');
  await page.treeRow('#procs', 'Generate Programming File', { dbl: true, exact: true });
  await page.waitConsole(/Bitstream downloaded: top\.bit/, { timeout: 120000 });
  await page.waitFor(() => !window.Silinx.busy, [], { what: 'flow finished', timeout: 30000 });
  assert.doesNotMatch(await page.consoleText(), /was not written into the workspace folder/);
  tree = await files();
  assert.ok(tree['InBrowser/build/top.bit']?.length > 100_000, Object.keys(tree).filter((k) => k.includes('/build/')).join(' '));
  assert.deepEqual((await page.eval(() => window.Silinx.fileTree)).filter((f) => f.startsWith('build/')), []);
  // with the Design Summary's reports and the FPGA view's model (build/reports.json, build/open/fpga-view.json, #126)
  const saved = JSON.parse(tree['InBrowser/build/reports.json']);
  assert.deepEqual([saved.source, saved.top, saved.summary.routed, saved.summary.bitstream], ['open', 'top', true, true]);
  assert.equal(JSON.parse(tree['InBrowser/build/open/fpga-view.json']).key, 'browser:2');
  assert.ok(tree['InBrowser/build/open/routed.xdl'] && tree['InBrowser/build/silinx-status.json']);
  const SUMMARY = '.doc:not([hidden]) .page';
  const summary = async () => {
    await page.eval(() => window.SilinxApp.openSummary());
    await page.waitFor((s) => /Device Utilization Summary \(Silinx toolchain\)/.test(document.querySelector(s)?.textContent || ''), [SUMMARY], { what: 'Design Summary with the reports' });
    // (its text as written: the Silinx interface's cards put their titles in capitals, #1149)
    // (a constructed sheet: the page's policy applies no <style> of the test's, #6926)
    return page.eval((s) => {
      const st = new CSSStyleSheet();
      st.replaceSync('* { text-transform: none !important; }');
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, st];
      const t = document.querySelector(s).innerText;
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter((x) => x !== st);
      return t;
    }, SUMMARY);
  };
  const built = await summary();
  for (const re of [/Number of occupied Slices\s+\d+\s+2448\s+\d+%/, /Timing \(post Place & Route, Silinx toolchain estimate\)/, /All constraints met/, /Bitstream\s+build\/top\.bit/, /Routed Design \(XDL\)\s+Current/])
    assert.match(built, re);
  const IMPL = ['synth', 'translate', 'map', 'par', 'impl', 'bitgen'];
  const status = () => page.eval((ids) => ids.map((id) => window.SilinxApp.S.status[id]), IMPL);
  const builtStatus = await status();
  assert.deepEqual(builtStatus, IMPL.map(() => 'ok'), 'no warnings (#6289)');
  // reloaded (the browser still gives the permission): the same Design Summary and process states,
  // read back from build/ (no new run)
  await page.eval(() => localStorage.setItem('__fakefs.permission', 'granted'));
  await boot();
  await page.waitFor(() => window.Silinx.project?.name === 'InBrowser' && window.Silinx.project.top, [], { what: 'reopened from the folder' });
  await page.setView('impl');
  await page.waitFor((ids) => ids.every((id) => window.SilinxApp.S.status[id]), [IMPL], { what: 'process states restored' });
  assert.deepEqual(await status(), builtStatus);
  assert.equal(await summary(), built);
  // the Detailed Reports: the routed design opens from build/ (not among the project's files)
  await page.click(await page.eval((s) => {
    const a = [...document.querySelectorAll(`${s} tr`)].find((r) => r.cells[0]?.textContent === 'Routed Design (XDL)')?.querySelector('a');
    a.scrollIntoView({ block: 'nearest' });
    const r = a.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, SUMMARY));
  await page.waitFor(() => window.Silinx.active?.path === 'build/open/routed.xdl' && window.Silinx.active.editor?.getValue().length > 1000, [], { what: 'routed.xdl open' });
  assert.equal(await page.eval(() => window.Silinx.active.editor.getValue()), tree['InBrowser/build/open/routed.xdl']);
  // View Implemented Design (FPGA): opens at once, without building again
  await page.treeRow('#procs', 'View Implemented Design (FPGA)', { dbl: true, exact: true });
  await page.waitFor(() => window.SilinxApp.findDoc('fpgaview') && document.querySelector('.doc:not([hidden]) .fv-site'), [], { what: 'FPGA view', timeout: 60000 });
  assert.equal(await page.eval(() => window.Silinx.active.title), 'FPGA (top)');
  assert.equal(await page.eval(() => !!document.querySelector('.dlg-overlay')), false, 'no offer to run Implement Design');
  // View Technology Schematic: the netlist of the synthesis read back from build/open/top.json (no Synthesize again)
  await page.treeRow('#procs', 'View Technology Schematic', { dbl: true, exact: true });
  await page.waitFor(() => window.Silinx.active?.id === 'tech:top' && window.Silinx.active.viewer?.getDoc().symbols.length > 10, [], { what: 'technology schematic from build/', timeout: 60000 });
  let log = await page.consoleText();
  assert.match(log, /Technology Schematic of 'top': the netlist of the Silinx toolchain's synthesis \(build\/open\/top\.json\), \d+ cells in \d+ block\(s\): /);
  assert.doesNotMatch(log, /=== SILINX STEP|Sources changed since the last implementation run|WARNING|ERROR/);
  // the sources changed since: the processes out of date (as the full application), the reports still shown
  await page.eval(async () => {
    const f = await (await (await (await window.__fakeRoot.getDirectoryHandle('InBrowser')).getDirectoryHandle('basys2')).getDirectoryHandle('src')).getFileHandle('top.vhd');
    const text = await (await f.getFile()).text();
    const w = await f.createWritable();
    await w.write(`-- changed on the disk\n${text}`);
    await w.close();
  });
  await boot();
  await page.waitFor(() => window.Silinx.project?.name === 'InBrowser' && window.Silinx.project.top, [], { what: 'reopened after the change' });
  await page.waitConsole(/Sources changed since the last implementation run: processes marked out of date\./);
  assert.deepEqual(await status(), IMPL.map(() => 'stale'));
  assert.equal(await summary(), built);
  log = await page.consoleText();
  assert.doesNotMatch(log, /=== SILINX STEP|WARNING|ERROR/);
  // back to the browser's storage: its own projects; the next visit stays there (the folder offered again)
  await page.menu('File', 'Use Browser Storage');
  await page.waitConsole(/Projects are now kept in this browser's storage\./);
  assert.equal(await statusStorage(page), 'Storage: this browser');
  await boot();
  await page.waitConsole(/Browser edition: projects are stored in this browser/);
  assert.doesNotMatch(await page.consoleText(), /needs the browser's permission again/);
  assert.deepEqual((await startEntries(page)).map((e) => e.text), ['In this browser\'s storage.', 'Reopen Silinx-projects', 'Open Workspace Folder…']);
  // in Portuguese: the Start page (texts and tooltips) translated (the Silinx interface: no status bar, #1039, no menu bar, #1321)
  const texts = async () => {
    await page.leftTab('start');
    await page.eval(TEXTS);
    return page.eval(() => window.__uiTexts(document.getElementById('start-page')));
  };
  const en = await texts();
  await page.eval(() => localStorage.setItem('silinx.lang', 'pt'));
  await boot();
  const pt = await texts();
  assert.ok(pt.includes('Reabrir Silinx-projects') && pt.includes('Onde Ficam os Projetos'), pt.join(' | '));
  assert.deepEqual(untranslated(en, pt, [/^(InBrowser|Disk|Silinx-projects)$/]), []);
}, { url: () => 'about:blank', skip: chromeOnly, timeout: 120000 });

uiTest('browser edition without the File System Access API (Firefox, Safari): Open Workspace Folder… disabled, and why', E, async (page) => {
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: NO_FOLDER_API });
  await page.goto(siteUrl);
  await page.waitFor(() => window.SilinxApp?.S.menus?.length && document.querySelector('#start-page .start-storage'), [], { what: 'site boot' });
  await page.waitConsole(/Browser edition: projects are stored in this browser \(File > Export Project \(\.zip\)… to keep a copy\)\. Implement Design/);
  assert.equal(await statusStorage(page), 'Storage: this browser');
  assert.deepEqual(await fileMenu(page), [{ label: 'Open Workspace Folder…', disabled: true, title: UNSUPPORTED }]);
  assert.deepEqual(await startEntries(page), [
    { text: 'In this browser\'s storage.', link: false, title: '' },
    { text: 'Open Workspace Folder…', link: false, title: UNSUPPORTED },
    { text: 'A folder on the disk needs Chrome or Edge.', link: false, title: '' },
  ]);
  // the browser's storage works as before
  await newProject(page, 'NoFolder', 'blinky-fpga');
  assert.ok(await page.eval(() => JSON.parse(localStorage.getItem('silinx.standalone.project:NoFolder')).json.name === 'NoFolder'));
}, { url: () => 'about:blank', skip: chromeOnly });

// a new project from an example in the browser edition (the site): the New Project wizard
async function newSiteProject(page, name, example) {
  await page.goto(siteUrl);
  await page.booted({ devices: true, what: 'site boot' });
  await page.menu('File', 'New Project…');
  await page.waitDialog('New Project Wizard');
  await page.dialogButton('Next >');   // (its kind: With an FPGA, #5041)
  await page.fill('.dlg-overlay .wiz-main input[type=text]', name);
  await page.fill('.dlg-overlay .wiz-main select', example, { index: 0 });
  await page.fill('.dlg-overlay .wiz-main select', 'basys2', { index: 1 });   // (its board: after Start from, the same page, #6143)
  await page.dialogButton('Next >');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor((n) => window.Silinx.project?.name === n && window.Silinx.project.top, [name]);
  await page.setView('impl');
}

uiTest('browser edition: Back-annotate Pin Locations runs the Silinx toolchain in the browser and writes the placer\'s pins into the UCF (#118)', E, async (page) => {
  await newSiteProject(page, 'WebPins', 'blinky-fpga');
  // no board (its pins would be required), the UCF without the LOCs of four LEDs and a switch
  const ucf = (await fs.readFile(path.join(ROOT, 'examples/blinky-fpga/constraints/top.ucf'), 'utf8'))
    .split('\n').map((l) => (/"(led<[4-7]>|sw<3>)"/.test(l) ? l.replace(/LOC = "\w+" \| /, '') : l)).join('\n');
  await page.eval(async (text) => {
    window.Silinx.project.board = null;
    await window.SilinxApp.saveProjectJson();
    const d = await window.SilinxApp.openFile('basys2/constraints/top.ucf');
    d.editor.setValue(text);
    await window.SilinxApp.saveAll();
  }, ucf);
  await page.treeRow('#procs', 'Back-annotate Pin Locations', { dbl: true, exact: true });
  await page.waitDialog('Back-annotate Pin Locations', { timeout: 120000 });
  // the pads the placer chose in this run, in the dialog: five different ones, none of them one the UCF gives (a change of
  // the placer moves them, #1840)
  const nets = ['led<4>', 'led<5>', 'led<6>', 'led<7>', 'sw<3>'];
  const taken = new Set([...ucf.matchAll(/LOC = "(\w+)"/g)].map((m) => m[1]));
  const msg = await page.eval(() => document.querySelector('.dlg-overlay .msg-text').textContent);
  const pads = nets.map((n) => msg.match(new RegExp(`NET "${n.replace(/[<>]/g, '\\$&')}" LOC = "(\\w+)";`))?.[1]);
  assert.ok(pads.every(Boolean), msg);
  assert.equal(new Set(pads).size, 5);
  assert.deepEqual(pads.filter((p) => taken.has(p)), []);
  const pins = nets.map((n, k) => `NET "${n}" LOC = "${pads[k]}";`);
  assert.equal(msg, `Add the 5 pin location(s) chosen by the tools to basys2/constraints/top.ucf?\n\n${pins.join('\n')}`);
  const log = await page.consoleText();
  for (const re of [/=== SILINX STEP par ===/, /=== SILINX STEP pin2ucf ===/, /Pin locations of 27 port bit\(s\), 5 of them chosen by the placer \(no LOC in the constraints\): build\/top_pins\.ucf/])
    assert.match(log, re);
  assert.deepEqual(log.split('\n').filter((l) => /warning/i.test(l)),
    ['WARNING:ConstraintSystem - "basys2/constraints/top.ucf" Line 34: 5 port bit(s) of \'top\' have no LOC: sw<3>, led<4>, led<5>, led<6>, led<7>',
      'WARNING:Silinx - 5 port bit(s) have no LOC constraint (sw<3>, led<4>, led<5>, led<6>, led<7>): the Silinx toolchain chooses their pins - do NOT program real hardware with this bitstream',
      'Process "Back-annotate Pin Locations" completed successfully with 2 warning(s)']);
  // the constraints' warning: the process's own (after its Started line), counted with the others,
  // in the Warnings tab once; the process's icon a warning (#129)
  const run = log.slice(log.lastIndexOf('Started : "Back-annotate Pin Locations"'));
  assert.match(run, /^Started : "Back-annotate Pin Locations"\.\n+WARNING:ConstraintSystem - "basys2\/constraints\/top\.ucf" Line 34: 5 port bit\(s\) of 'top' have no LOC/);
  assert.equal(await page.eval(() => document.querySelectorAll('#console-warnings .diag').length), 2);
  assert.equal(await page.eval(() => document.getElementById('warn-count').textContent), '(2)');
  await page.dialogButton('Yes');
  await page.waitConsole(/Back-annotated 5 pin location\(s\) into basys2\/constraints\/top\.ucf\./);
  const saved = await page.eval(async () => (await window.SilinxApp.openFile('basys2/constraints/top.ucf')).editor.getValue());
  assert.equal(saved, `${ucf.replace(/\s*$/, '\n')}\n# Back-annotated pin locations (Silinx toolchain, ${new Date().toISOString().slice(0, 10)})\n${pins.join('\n')}\n`);
  // built again from it: nothing more to add, no warning
  await page.treeRow('#procs', 'Back-annotate Pin Locations', { dbl: true, exact: true });
  await page.waitConsole(/every port already has a LOC in the UCF \(nothing to add\)\./, { timeout: 120000 });
  assert.deepEqual((await page.consoleText()).split('Back-annotated 5 pin location(s)').pop().split('\n').filter((l) => /warning/i.test(l)), []);
}, { url: () => 'about:blank', timeout: 240000 });

// (the names as the netlist writes them, like ISE's: IBUF, FDRE, LUT4, dbL; #131)
uiTest('browser edition: View Technology Schematic of blinky and pong: the netlist of the Silinx toolchain\'s synthesis in the browser, by instance (#119)', E, async (page) => {
  const view = () => page.eval(() => {
    const ed = window.Silinx.active?.viewer;
    return ed ? { id: window.Silinx.active.id, up: !document.querySelector('.doc:not([hidden]) .se-toolbar .rtl-nav[data-nav="up"]')?.disabled, syms: ed.getDoc().symbols.map((x) => ({ id: x.id, module: x.params?.module || null })) } : null;
  });
  for (const [name, top, blocks, inside] of [['blinky-fpga', 'top', ['u_pre', 'u_speed', 'u_knight'], 'u_knight'], ['pong-fpga', 'pong', ['display', 'dbL', 'dbR', 'db1', 'db2', 'timer_logic'], 'display']]) {
    await newSiteProject(page, `WebTech_${name}`, name);
    await page.treeRow('#procs', 'View Technology Schematic', { dbl: true, exact: true });
    await page.waitFor((t) => window.Silinx.active?.id === `tech:${t}` && window.Silinx.active.viewer?.getDoc().symbols.length > 10, [top], { what: `technology schematic of ${name}`, timeout: 180000 });
    const log = await page.consoleText();
    assert.match(log, /=== SILINX STEP synth ===/);
    assert.match(log, new RegExp(`Technology Schematic of '${top}': the netlist of the Silinx toolchain's synthesis \\(build/open/${top}\\.json\\), \\d+ cells in \\d+ block\\(s\\): `));
    assert.doesNotMatch(log, /SILINX FAILED|ERROR/);
    let v = await view();
    assert.equal(v.up, false, 'at the top: Up off');
    const mods = new Set(v.syms.map((x) => x.module));
    for (const m of ['IBUF', 'OBUF', 'BUFG', ...blocks]) assert.ok(mods.has(m), `${name}: ${m} (${[...mods].join(' ')})`);
    // push into an instance: LUTs and flip-flops; a LUT's function on demand
    await page.dblclick(`.doc:not([hidden]) .se-svg [data-kind=sym][data-id="${v.syms.find((x) => x.module === inside).id}"]`);
    // (Up on once the instance's drawing is shown, #346: a click before then went to the drawing left; #2667)
    await page.waitFor(() => !document.querySelector('.doc:not([hidden]) .se-toolbar .rtl-nav[data-nav="up"]').disabled, [], { what: `inside ${inside}`, timeout: 60000 });
    v = await view();
    assert.ok(!v.syms.some((x) => x.module === inside), `${name}/${inside}: the instance's drawing`);
    assert.ok(v.syms.some((x) => x.module === 'FDRE'), `${name}/${inside}: flip-flops`);
    const lut = v.syms.find((x) => /^LUT[1-4]$/.test(x.module));
    await page.click(`.doc:not([hidden]) .se-svg [data-kind=sym][data-id="${lut.id}"]`);
    await page.waitFor(() => document.querySelector('.doc:not([hidden]) .se-lutfn .se-lut-eq')?.getClientRects().length, [], { what: 'the LUT equation' });
    assert.match(await page.eval(() => document.querySelector('.doc:not([hidden]) .se-lut-eq').textContent), /^O = (0|1|!?I\d)/);
  }
}, { url: () => 'about:blank', timeout: 400000 });

uiTest('the site\'s development edition (dev/): says so, and keeps its projects apart from the stable edition\'s', E, async (page) => {
  // a project in the stable edition's storage (in the one entry of the versions before #4725: moved to its own)
  await page.goto(siteUrl);
  await page.booted({ what: 'stable boot' });
  await page.eval(() => localStorage.setItem('silinx.standalone.fs', JSON.stringify({ Stable: { json: { name: 'Stable', version: 1, device: { family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' }, files: [], top: '' }, files: {} } })));
  // the development edition: its own storage (no Stable), a warning at start-up
  await page.goto(`${siteUrl}dev/`);
  await page.booted({ what: 'dev boot' });
  await page.waitConsole(/Development edition \(built from main, not a release\): its projects are kept apart from the stable edition's, http:\/\/127\.0\.0\.1:\d+\/ /);
  await page.menu('File', 'New Project…');
  await page.waitDialog('New Project Wizard');
  await page.dialogButton('Next >');   // (its kind: With an FPGA, #5041)
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'DevOnly');
  await page.fill('.dlg-overlay .wiz-main select', 'blinky-fpga', { index: 0 });
  await page.dialogButton('Next >');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project?.name === 'DevOnly');
  const projects = (prefix) => page.eval((x) => Object.keys(localStorage).filter((k) => k.startsWith(x)).map((k) => k.slice(x.length)).sort(), prefix);
  assert.deepEqual(await projects('silinx.dev.standalone.project:'), ['DevOnly']);
  assert.ok(!(await projects('silinx.standalone.project:')).includes('DevOnly'));
  // the stable edition: no warning, its own project only
  await page.goto(siteUrl);
  await page.booted({ what: 'stable boot again' });
  assert.doesNotMatch(await page.consoleText(), /Development edition/);
  await page.waitFor(() => localStorage.getItem('silinx.standalone.fs') === null, [], { what: 'the old entry moved out' });
  assert.deepEqual(await projects('silinx.standalone.project:'), ['Stable']);
}, { url: () => 'about:blank' });

// View ▸ Interface, View ▸ Language: a submenu's entry chosen
async function subMenu(page, menu, item, sub) {
  // (the Silinx interface: View's Interface and Language are the header's Settings', #1314; no menu bar, #1321)
  let items;
  if (await page.eval(() => !!document.getElementById('settings-btn')?.getClientRects().length)) {
    await page.click('#settings-btn');
    await page.waitForSelector('body > .menu-popup .mi');
    items = await page.eval(() => [...document.querySelectorAll('body > .menu-popup > .mi .lbl')].map((l) => ({ label: l.textContent })));
  } else items = await page.openMenu(menu);
  await page.hover(await page.point('body > .menu-popup > .mi', { index: items.findIndex((x) => x.label === item) }));
  await page.waitForSelector('.menu-popup.sub .mi');
  const subs = await page.eval(() => [...document.querySelectorAll('.menu-popup.sub .mi .lbl')].map((l) => l.textContent));
  await page.click('.menu-popup.sub .mi', { index: subs.indexOf(sub) });
}

uiTest('the site\'s development edition (dev/) keeps its own settings (#1243): its theme and language are not the stable edition\'s', E, async (page) => {
  const boot = async (url, what) => {
    await page.goto(url);
    await page.booted({ what });
    return page.eval(() => ({ ui: document.documentElement.dataset.ui, theme: document.documentElement.dataset.theme, lang: document.documentElement.lang }));
  };
  // (the interface is the same, the Silinx one, the only one since #6331: the theme is the setting that differs)
  const first = await boot(siteUrl, 'stable boot');
  assert.deepEqual([first.ui, first.theme], ['silinx', 'light']);
  await subMenu(page, 'View', 'Theme', 'Dark');
  await page.waitFor(() => document.documentElement.dataset.theme === 'dark', [], { what: 'the stable edition\'s theme changed' });
  // the development edition: still its own theme; its language changed there
  let dev = await boot(`${siteUrl}dev/`, 'dev boot');
  assert.equal(dev.theme, 'light', 'the development edition\'s theme');
  await subMenu(page, 'View', 'Language', 'Português');
  await page.waitFor(() => document.documentElement.lang === 'pt', [], { what: 'Portuguese' });
  // the stable edition: the theme it chose, in English
  const stable = await boot(siteUrl, 'stable boot again');
  assert.equal(stable.theme, 'dark');
  assert.equal(stable.lang, 'en');
  // each edition's keys: the development edition's under silinx.dev.*
  const keys = await page.eval(() => ({ theme: localStorage.getItem('silinx.theme'), devTheme: localStorage.getItem('silinx.dev.theme'), lang: localStorage.getItem('silinx.lang'), devLang: localStorage.getItem('silinx.dev.lang') }));
  assert.deepEqual(keys, { theme: 'dark', devTheme: null, lang: null, devLang: 'pt' });
  // and back in the development edition: its own again, after a reload
  dev = await boot(`${siteUrl}dev/`, 'dev boot again');
  assert.equal(dev.theme, 'light');
  assert.equal(dev.lang, 'pt');
}, { url: () => 'about:blank' });

uiTest('the site\'s Check for Updates (#198): the page open against the one the site serves (version.json), never GitHub\'s latest release; a newer page served: reload', E, async (page) => {
  // the site's build says what it serves
  const vfile = path.join(site, 'version.json');
  const served = JSON.parse(await fs.readFile(vfile, 'utf8'));
  assert.deepEqual(served, { version: VERSION, build });
  const label = versionLabel(build);
  // GitHub stubbed with a newer release: the site must not offer it
  const stubGitHub = `window.__gh = 0; (() => { const f = window.fetch; window.fetch = (u, o) => (String(u).includes('github') ? (window.__gh++, Promise.resolve(new Response(JSON.stringify({ tag_name: 'v99.9.9', name: 'v99.9.9', html_url: 'https://github.com/x/y', assets: [] }), { status: 200, headers: { 'content-type': 'application/json' } }))) : f(u, o)); })();`;
  const s1 = await page.send('Page.addScriptToEvaluateOnNewDocument', { source: stubGitHub });
  try {
    await page.goto(siteUrl);
    await page.booted({ devices: true, what: 'site boot' });
    // the same build: up to date, the development edition said so, no Reload, GitHub not asked
    await page.menu('Help', 'Check for Updates…');
    await page.waitDialog('Check for Updates');
    await page.waitFor(() => /is up to date/.test(document.querySelector('.dlg-overlay')?.innerText || ''), [], { what: 'up to date' });
    const text = await page.eval(() => document.querySelector('.dlg-overlay .dlg-body, .dlg-overlay').innerText);
    assert.match(text, new RegExp(`Silinx ${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} is up to date\\.\\s+It is the version this site serves\\.`));
    assert.match(text, /This is the development edition, built from the latest code \(main\)/);
    assert.doesNotMatch(text, /A new version is available|99\.9\.9/);
    assert.equal(await page.eval(() => [...document.querySelectorAll('.dlg-overlay button')].some((b) => b.textContent === 'Reload')), false);
    await page.key('Escape');
    await page.waitNoDialog();
    assert.equal(await page.eval(() => window.__gh), 0, 'GitHub not asked on the site');
    // the site rebuilt with a newer version: reload to get it
    await fs.writeFile(vfile, `${JSON.stringify({ version: '99.0.0', build: null })}\n`);
    await page.menu('Help', 'Check for Updates…');
    await page.waitDialog('Check for Updates');
    await page.waitFor(() => /This site now serves/.test(document.querySelector('.dlg-overlay')?.innerText || ''), [], { what: 'newer page served' });
    const text2 = await page.eval(() => document.querySelector('.dlg-overlay').innerText);
    assert.match(text2, /This site now serves Silinx 99\.0\.0\./);
    assert.match(text2, new RegExp(`This page is ${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}: reload the page to get the new version \\(your projects are kept\\)\\.`));
    await page.eval(() => { window.__before = true; });
    await page.dialogButton('Reload');
    await page.waitFor(() => !window.__before && window.SilinxApp?.S.menus?.length, [], { what: 'the page reloaded', timeout: 30000 });
    // at start-up (the check on): the newer page served opens the same dialog by itself
    const s2 = await page.send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.SILINX_NO_UPDATE_CHECK = false;' });
    await page.reload();
    await page.waitDialog('Check for Updates');
    await page.waitFor(() => /This site now serves Silinx 99\.0\.0\./.test([...document.querySelectorAll('.dlg-overlay')].pop()?.innerText || ''), [], { what: 'the start-up dialog' });
    await page.dialogButton('OK');
    await page.waitNoDialog();
    // the same build served again: at start-up only a line in the console
    await fs.writeFile(vfile, `${JSON.stringify(served)}\n`);
    await page.reload();
    await page.waitConsole(new RegExp(`Silinx ${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} is the version this site serves\\.`));
    assert.equal(await page.dialogCount(), 0);
    assert.equal(await page.eval(() => window.__gh), 0, 'GitHub never asked on the site');
    await page.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: s2.identifier });
  } finally {
    await fs.writeFile(vfile, `${JSON.stringify(served)}\n`);
    await page.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: s1.identifier });
  }
}, { url: () => 'about:blank', skip: chromeOnly });   // (Page.addScriptToEvaluateOnNewDocument)

uiTest('browser edition: Simulate Post-Synthesis Model with no model: "Generate and Simulate" generates it in the browser and the simulation starts (#490); the test bench passes on the netlist (#120)', E, async (page) => {
  await newSiteProject(page, 'WebGenSim', 'blinky-fpga');
  await page.setView('sim');
  await page.treeRow('#hier', 'tb_top');
  const start = (await page.consoleText()).length;
  await page.treeRow('#procs', 'Simulate Post-Synthesis Model', { dbl: true, exact: true });
  await page.waitDialog('Simulate Post-Synthesis Model');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg-overlay .dlg-buttons .btn')].map((b) => b.textContent)), ['Generate and Simulate', 'Cancel']);
  await page.dialogButton('Generate and Simulate');
  await page.waitNoDialog();
  await page.waitFor(() => /^isim:/.test(window.Silinx.active?.id || '') && window.Silinx.active.view && !window.Silinx.active.view.state.running, [], { timeout: 180000, what: 'ISim ready' });
  const lines = (await page.consoleText()).slice(start).split('\n').map((l) => l.trim()).filter(Boolean);
  const done = 'Process "Generate Post-Synthesis Simulation Model" completed successfully';
  assert.ok(lines.includes('=== SILINX STEP postsynth ==='), lines.join('\n'));
  assert.ok(lines.includes(done), lines.join('\n'));
  assert.ok(lines.indexOf(done) < lines.indexOf('Started : "Simulate Post-Synthesis Model".'), lines.join('\n'));
  assert.ok(lines.some((l) => /^Synthesizing 'top' with the generics the test bench 'tb_top' gives: div = 2, debounce = 2\b/.test(l)), lines.join('\n'));
  assert.ok(lines.some((l) => /^Post-Synthesis simulation model: build\/netgen\/synthesis\/top_synthesis\.vhd/.test(l)), lines.join('\n'));
  assert.deepEqual(lines.filter((l) => /^(WARNING|ERROR)/i.test(l)), []);
  assert.equal(await page.eval(() => window.Silinx.active.title), 'SSim (tb_top, Post-Synthesis)');
  // the test bench passes on the netlist (#120)
  for (let k = 0; ; k++) {
    await page.fill('.doc:not([hidden]) .isim-cmdline input', 'run all');
    await page.key('Enter');
    try { await page.waitFor(() => window.Silinx.active.view.state.running || /Simulation finished OK/.test(Array.from(document.querySelector('.doc:not([hidden]) .isim-console')?.children || [], (e) => e.textContent).join('\n')), [], { what: 'run all started', timeout: 5000 }); break; } catch (e) { if (k >= 3) throw e; }
  }
  const out = await page.waitFor(() => { const t = Array.from(document.querySelector('.doc:not([hidden]) .isim-console')?.children || [], (e) => e.textContent).join('\n'); return /Simulation finished OK|ERROR/.test(t) ? t : null; }, [], { timeout: 120000, what: 'the simulation of the model' });
  assert.match(out, /Simulation finished OK/);
  assert.doesNotMatch(out, /ERROR/);
}, { url: () => 'about:blank', timeout: 300000 });

// #625, #8118: a simulation model stays generated after another run of the flow (its report has only its own), and a lone
// FPGA's Try it runs on it, not made again
uiTest('#625 #8118 browser edition: a Post-Synthesis model stays generated after another run of the flow; Try it runs on it, made once', E, async (page) => {
  await newSiteProject(page, 'WebTryModel', 'blinky-fpga');
  // (New Project ended, its last word its toast: its tree is drawn while the side panel is still the Start page's, hidden)
  await page.waitFor(() => [...document.querySelectorAll('.toast')].some((t) => t.textContent.includes('Project WebTryModel created')), [], { what: 'made and opened', timeout: 30000 });
  await page.leftTab('design');
  const dev = await page.waitFor(() => document.querySelector('#hier .row[data-key="device"] .lbl')?.textContent, [], { what: 'the device\'s row' });
  await runRowItem(page, '#hier', dev, 'Try it Properties…');
  await page.waitFor(() => document.querySelector('.dlg .sys-emu-model'), [], { what: 'its model\'s choice' });
  await page.eval(() => { document.querySelector('.dlg .sys-emu-model').value = 'postsynth'; });
  await page.dialogButton('OK');
  await page.waitNoDialog();
  const runs = async () => (await page.consoleText()).split('\n').filter((l) => l.trim() === 'Process "Generate Post-Synthesis Simulation Model" completed successfully').length;
  // (its device row's Try it, as a person starts it)
  const tryIt = async () => {
    await page.leftTab('design');
    await runRowItem(page, '#hier', dev, 'Try it');
    await page.waitFor((d) => { const e = window.SilinxApp.findDoc(d)?.circuitEditor; return !!e?.simulating() && (e.sim()?.time ?? 0) > 0 && /Post-Synthesis/.test(document.querySelector('.doc:not([hidden]) .sysemu-model')?.textContent ?? ''); }, [BENCH_DOC], { what: 'Try it on its model', timeout: 240000 });
  };
  await tryIt();
  assert.equal(await runs(), 1);
  await page.eval((d) => window.SilinxApp.findDoc(d).circuitEditor.toggleSim(), BENCH_DOC);
  // another run of the flow, no model of its own: the model still there
  await page.setView('impl');
  await page.treeRow('#procs', 'Implement Design', { dbl: true, exact: true });
  await page.waitConsole(/Process "Implement Design" completed successfully$/m, { timeout: 240000 });
  await tryIt();
  assert.equal(await runs(), 1, 'its model made once');
}, { url: () => 'about:blank', timeout: 480000 });

// #483: the browser edition keeps every path inside the project by itself (project-store.js safePath),
// not by the platform's refusal: a hostile zip (entries and a silinx.json with '..', absolute, Windows
// paths; fields of the wrong type) imports what is sound, says what was dropped, and the project opens
uiTest('#483 browser edition: a hostile zip (paths leaving the project, a broken silinx.json) imports what is sound and says what was dropped', E, async (page) => {
  const pj = { name: 'Evil', top: 'top', files: [{ path: 'src/top.vhd', lang: 'vhdl', role: 'design' }, { path: '../../etc/passwd', lang: 'vhdl', role: 'design' }, 'junk', { path: 'C:\\win\\x.v' }, { path: 'src/gone.vhd', lang: 'vhdl', role: 'design' }],
    constraints: ['not', 'a', 'string'], device: 'nope', stimuli: 5, impl: 'fast' };
  const top = 'library ieee;\nuse ieee.std_logic_1164.all;\nentity top is port (a : in std_logic; y : out std_logic); end;\narchitecture rtl of top is begin y <= a; end;\n';
  const codec = { deflate: (d) => zlib.deflateRawSync(d), inflate: (d) => zlib.inflateRawSync(d) };
  const zip = await createZip([{ path: 'silinx.json', data: JSON.stringify(pj) }, { path: 'src/top.vhd', data: top }, { path: '../escape.txt', data: 'x' }, { path: '/abs.txt', data: 'x' },
    { path: 'sub\\win.v', data: 'module m; endmodule\n' }, { path: 'a/./b.txt', data: 'b' }, { path: 'build/top.bit', data: 'bits' }], codec);
  const zipFile = path.join(env.tmp, 'hostile-silinx.zip');
  await fs.writeFile(zipFile, zip);
  await page.goto(siteUrl);
  await page.booted({ devices: true, what: 'site boot' });
  await openImport(page);
  await page.setFiles(FILE, [zipFile]);
  await page.fill('.dlg-overlay input[type=text]', 'Hostile');
  await page.dialogButton('Import');
  await page.waitFor(() => window.Silinx.project?.name === 'Hostile' && document.querySelector('#hier .row'), [], { what: 'the imported project open', timeout: 30000 });   // (an import, slow on CI, #4462)
  await page.waitConsole(/Imported Silinx project 'Hostile' \(2 source file\(s\)\)\./);
  // a project from outside (#2830): the browser edition says what waits for the user's trust, with its button
  assert.equal(await page.eval(() => document.querySelector('#console-log .ln .ln-trust')?.textContent), 'Trust Project');
  assert.equal(await page.eval(() => window.Silinx.project.trusted), false);
  // what was dropped, in the order found: the zip's entries, then silinx.json's fields; the files it
  // lists that the zip has not
  const warnings = (await page.consoleText()).split('\n').filter((l) => /^WARNING/.test(l));
  assert.deepEqual(warnings, [
    "WARNING: files listed in silinx.json but not in the zip: src/gone.vhd",
    // (the import gate's refusals, #2830)
    "WARNING: ../escape.txt: not imported: path leaves the project ('..')",
    'WARNING: /abs.txt: not imported: absolute path',
    "WARNING: build/top.bit: not imported: the project's build folder (build/) is Silinx's own",
    'WARNING: silinx.json: file path outside the project dropped (../../etc/passwd)',
    'WARNING: silinx.json: file path outside the project dropped ("junk")',
    'WARNING: silinx.json: file path outside the project dropped (C:\\win\\x.v)',
    'WARNING: silinx.json: constraints path outside the project dropped (["not","a","string"])',
  ]);
  // the project as stored: the sound files with normalised paths, the description in shape
  const got = await page.eval(() => { const p = window.Silinx.project; return { tree: window.Silinx.diskTree, files: p.files, constraints: p.constraints, device: p.device, top: p.top, stimuli: p.stimuli, impl: p.impl, board: p.board }; });
  assert.deepEqual(got, {
    tree: ['a/b.txt', 'src/top.vhd', 'sub/win.v'],
    files: [{ path: 'src/top.vhd', lang: 'vhdl', role: 'design' }, { path: 'src/gone.vhd', lang: 'vhdl', role: 'design' }],
    constraints: null, device: { family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' }, top: 'top', stimuli: {}, impl: { optMode: 'Speed', optLevel: 1, startupClk: 'JtagClk' }, board: null,
  });
  assert.equal(await page.eval(() => [...document.querySelectorAll('#hier .lbl')].some((e) => /^top\b/.test(e.textContent))), true, 'the top module in the hierarchy');
  assert.equal(await page.eval(() => document.getElementById('err-count').textContent), '', 'no error');
}, { url: () => 'about:blank' });

// #4205: the browser edition's copies: Import Project… of a copy (its origin, its ancestor) gives it an id of its own,
// keeps its origin and its ancestor apart (the browser's storage, no project file); Export Project (.zip) as Silinx of
// it carries its first origin and ancestor; a project of the browser's own given out: its id made, its origin, its
// ancestor carried and kept. No warning.
uiTest('#4205 browser edition: a copy imported keeps its origin and ancestor apart; given out again, the first origin; a project of its own given out, its id and ancestor', E, async (page) => {
  const { giveCopy, snapshotText } = await import('../../core/project-rev.js');
  const top = 'library ieee;\nuse ieee.std_logic_1164.all;\nentity top is port (a : in std_logic; y : out std_logic); end;\narchitecture rtl of top is begin y <= a; end;\n';
  const c = await giveCopy({ name: 'Teacher', top: 'top', files: [{ path: 'src/top.vhd', lang: 'vhdl', role: 'design' }] }, { 'src/top.vhd': top });
  const codec = { deflate: (d) => zlib.deflateRawSync(d), inflate: (d) => zlib.inflateRawSync(d) };
  const zipFile = path.join(env.tmp, 'teacher-silinx.zip');
  await fs.writeFile(zipFile, await createZip([{ path: 'silinx.json', data: JSON.stringify(c.copy) }, { path: 'src/top.vhd', data: top }, { path: 'silinx.base.json', data: snapshotText(c.snapshot) }], codec));
  const unzip = async (f) => Object.fromEntries((await readZip(new Uint8Array(await fs.readFile(f)), codec)).map((e) => [e.path, Buffer.from(e.data).toString('utf8')]));
  await page.goto(siteUrl);
  await page.booted({ devices: true, what: 'site boot' });
  await openImport(page);
  await page.setFiles(FILE, [zipFile]);
  await page.fill('.dlg-overlay input[type=text]', 'Student');
  await page.dialogButton('Import');
  await page.waitFor(() => window.Silinx.project?.name === 'Student' && document.querySelector('#hier .row'), [], { what: 'the copy open', timeout: 30000 });   // (an import, slow on CI, #4462)
  await page.waitConsole(/Imported Silinx project 'Student'/);
  const got = await page.eval(() => ({ id: window.Silinx.project.id, origin: window.Silinx.project.origin, tree: window.Silinx.diskTree }));
  assert.ok(got.id && got.id !== c.base.id);
  assert.deepEqual([got.origin, got.tree], [c.copy.origin, ['src/top.vhd']]);
  await exportZip(page, 'silinx');
  const back = await unzip(await waitDownload(page, 'Student-silinx.zip'));
  assert.deepEqual(JSON.parse(back['silinx.json']).origin, c.copy.origin);
  assert.equal(back['silinx.base.json'], snapshotText(c.snapshot));
  // a project of the browser's own (no origin): its id made, its copy's origin, its ancestor carried
  const own = { name: 'Mine', top: 'top', files: [{ path: 'src/top.vhd', lang: 'vhdl', role: 'design' }] };
  const ownZip = path.join(env.tmp, 'mine-plain.zip');
  await fs.writeFile(ownZip, await createZip([{ path: 'silinx.json', data: JSON.stringify(own) }, { path: 'src/top.vhd', data: top }], codec));
  await openImport(page);
  await page.setFiles(FILE, [ownZip]);
  await page.fill('.dlg-overlay input[type=text]', 'Mine');
  await page.dialogButton('Import');
  await page.waitFor(() => window.Silinx.project?.name === 'Mine' && document.querySelector('#hier .row'), [], { what: 'the project open', timeout: 30000 });   // (an import, slow on CI, #4462)
  await exportZip(page, 'silinx');
  const mine = await unzip(await waitDownload(page, 'Mine-silinx.zip'));
  const pj = JSON.parse(mine['silinx.json']), anc = JSON.parse(mine['silinx.base.json']);
  assert.match(pj.id, /^[0-9a-f-]{36}$/);
  assert.deepEqual([pj.origin.id, anc.id, anc.rev], [pj.id, pj.id, pj.origin.rev]);
  assert.equal(await page.eval(() => Object.keys(localStorage).filter((k) => /snapshots:/.test(k)).length), 2);
  assert.deepEqual((await page.consoleText()).split('\n').filter((l) => /^(WARNING|ERROR)/.test(l)), []);
}, { url: () => 'about:blank' });

// #4276 regression, browser edition: a project whose constraints file is not written yet (a new project's) exported to
// Xilinx ISE: the .xise lists none; imported back with no warnings
uiTest('#4276 browser edition: Export Project (.zip)… to Xilinx ISE with no constraints file: the .xise lists none, imported back with no warnings', E, async (page) => {
  const top = 'entity top is end top;\narchitecture a of top is begin end a;\n';
  const pj = { name: 'NoUcf', top: 'top', files: [{ path: 'src/top.vhd', lang: 'vhdl', role: 'design' }], constraints: 'constraints/top.ucf' };
  const codec = { deflate: (d) => zlib.deflateRawSync(d), inflate: (d) => zlib.inflateRawSync(d) };
  const src = path.join(env.tmp, 'noucf-silinx.zip');
  await fs.writeFile(src, await createZip([{ path: 'silinx.json', data: JSON.stringify(pj) }, { path: 'src/top.vhd', data: top }], codec));
  await page.goto(siteUrl);
  await page.booted({ devices: true, what: 'site boot' });
  await openImport(page);
  await page.setFiles(FILE, [src]);
  await page.fill('.dlg-overlay input[type=text]', 'NoUcf');
  await page.dialogButton('Import');
  await page.waitFor(() => window.Silinx.project?.name === 'NoUcf' && document.querySelector('#hier .row'), [], { what: 'the project open', timeout: 30000 });   // (an import, slow on CI, #4462)
  assert.equal(await page.eval(() => window.Silinx.project.constraints), 'constraints/top.ucf');
  // (the Silinx zip's own import: its constraints file not there is not missing, #4288)
  const warnings = async () => (await page.consoleText()).split('\n').filter((l) => /^(WARNING|ERROR)/.test(l));
  const SETUP = [];
  assert.deepEqual(await warnings(), SETUP, '#4288: no warnings');
  await exportZip(page, 'xilinx');
  const zip = await waitDownload(page, 'NoUcf.zip');
  const entries = await readZip(new Uint8Array(await fs.readFile(zip)), codec);
  assert.deepEqual(entries.map((e) => e.path).sort(), ['NoUcf.xise', 'src/top.vhd']);
  assert.doesNotMatch(Buffer.from(entries.find((e) => e.path === 'NoUcf.xise').data).toString('utf8'), /FILE_UCF/);
  await openImport(page);
  await page.setFiles(FILE, [zip]);
  await page.fill('.dlg-overlay input[type=text]', 'NoUcfBack');
  await page.dialogButton('Import');
  await page.waitFor(() => window.Silinx.project?.name === 'NoUcfBack' && document.querySelector('#hier .row'), [], { what: 'the import open', timeout: 30000 });   // (an import, slow on CI, #4462)
  await page.waitConsole(/Imported Xilinx ISE project 'NoUcfBack'/);
  assert.deepEqual(await warnings(), SETUP, 'the export and the import back: no warnings');
  assert.deepEqual(await page.eval(() => window.Silinx.diskTree), ['src/top.vhd']);
}, { url: () => 'about:blank' });

// #6870: the browser edition's Export Project (.zip)… to Xilinx ISE of a VHDL-2008 project: its process(all), which
// XST does not parse, with its sensitivity list written out on the same line; the project's file as it is; no warnings
uiTest('#6870 browser edition: Export Project (.zip)… to Xilinx ISE of a VHDL-2008 project: no process(all), its list written out', E, async (page) => {
  const top = 'library ieee;\nuse ieee.std_logic_1164.all;\nentity top is port (a, b : in std_logic; y : out std_logic); end;\narchitecture rtl of top is\nbegin\n  comb : process (all)\n  begin\n    y <= a and b;\n  end process;\nend;\n';
  const pj = { name: 'Std2008', top: 'top', preferredLanguage: 'vhdl', vhdlStandard: '2008', files: [{ path: 'src/top.vhd', lang: 'vhdl', role: 'design' }] };
  const codec = { deflate: (d) => zlib.deflateRawSync(d), inflate: (d) => zlib.inflateRawSync(d) };
  const src = path.join(env.tmp, 'std2008-silinx.zip');
  await fs.writeFile(src, await createZip([{ path: 'silinx.json', data: JSON.stringify(pj) }, { path: 'src/top.vhd', data: top }], codec));
  await page.goto(siteUrl);
  await page.booted({ devices: true, what: 'site boot' });
  await openImport(page);
  await page.setFiles(FILE, [src]);
  await page.fill('.dlg-overlay input[type=text]', 'Std2008');
  await page.dialogButton('Import');
  await page.waitFor(() => window.Silinx.project?.name === 'Std2008' && document.querySelector('#hier .row'), [], { what: 'the project open', timeout: 30000 });   // (an import, slow on CI, #4462)
  await exportZip(page, 'xilinx');
  const entries = await readZip(new Uint8Array(await fs.readFile(await waitDownload(page, 'Std2008.zip'))), codec);
  assert.equal(Buffer.from(entries.find((e) => e.path === 'src/top.vhd').data).toString('utf8'), top.replace('process (all)', 'process (a, b)'));
  assert.match(Buffer.from(entries.find((e) => e.path === 'Std2008.xise').data).toString('utf8'), /VHDL-200X/);
  // (the project's own file as it was: its Silinx zip's)
  await exportZip(page, 'silinx');
  const own = await readZip(new Uint8Array(await fs.readFile(await waitDownload(page, 'Std2008-silinx.zip'))), codec);
  assert.equal(Buffer.from(own.find((e) => e.path === 'src/top.vhd').data).toString('utf8'), top);
  assert.deepEqual((await page.consoleText()).split('\n').filter((l) => /^(WARNING|ERROR)/.test(l)), []);
}, { url: () => 'about:blank' });

// #4206: the browser edition's Merge Contribution… (its back end: web/js/merge-local.js): a project given out, the copy
// changed (a file changed, one added) and merged back three-way through the ancestor it carries; Undo Merge. No warning.
uiTest('#4206 browser edition: Merge Contribution… of a copy changed, three-way, then Undo Merge', E, async (page) => {
  const top = 'library ieee;\nuse ieee.std_logic_1164.all;\nentity top is port (a : in std_logic; y : out std_logic); end;\narchitecture rtl of top is begin y <= a; end;\n';
  const codec = { deflate: (d) => zlib.deflateRawSync(d), inflate: (d) => zlib.inflateRawSync(d) };
  const plain = path.join(env.tmp, 'merge-base.zip');
  await fs.writeFile(plain, await createZip([{ path: 'silinx.json', data: JSON.stringify({ name: 'Base', top: 'top', files: [{ path: 'src/top.vhd', lang: 'vhdl', role: 'design' }] }) }, { path: 'src/top.vhd', data: top }], codec));
  await page.goto(siteUrl);
  await page.booted({ devices: true, what: 'site boot' });
  await openImport(page);
  await page.setFiles(FILE, [plain]);
  await page.fill('.dlg-overlay input[type=text]', 'MBase');
  await page.dialogButton('Import');
  await page.waitFor(() => window.Silinx.project?.name === 'MBase' && document.querySelector('#hier .row'), [], { what: 'the project open', timeout: 30000 });   // (an import, slow on CI, #4462)
  await exportZip(page, 'silinx');
  const given = Object.fromEntries((await readZip(new Uint8Array(await fs.readFile(await waitDownload(page, 'MBase-silinx.zip'))), codec)).map((e) => [e.path, Buffer.from(e.data).toString('utf8')]));
  // the copy's work: a comment in top.vhd, a new file listed
  const pj = JSON.parse(given['silinx.json']);
  pj.files.push({ path: 'src/extra.vhd', lang: 'vhdl', role: 'design' });
  const extra = 'library ieee;\nuse ieee.std_logic_1164.all;\nentity extra is port (a : in std_logic; y : out std_logic); end;\narchitecture rtl of extra is begin y <= not a; end;\n';
  const work = path.join(env.tmp, 'merge-work.zip');
  await fs.writeFile(work, await createZip([{ path: 'silinx.json', data: JSON.stringify(pj) }, { path: 'src/top.vhd', data: `${top}-- the copy's\n` }, { path: 'src/extra.vhd', data: extra }, { path: 'silinx.base.json', data: given['silinx.base.json'] }], codec));
  const start = (await page.consoleText()).length;
  await page.menu('Project', 'Merge Contribution…');
  await page.waitDialog('Merge Contribution');
  await page.setFiles(FILE, [work]);
  await page.dialogButton('Compare');
  await page.waitFor(() => document.querySelector('.dlg-overlay .merge-files'), [], { what: 'the comparison' });
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg-overlay .merge-file')].map((r) => [r.dataset.path, r.querySelector('.merge-state').textContent])),
    [['src/extra.vhd', 'Added there: taken'], ['src/top.vhd', 'Changed there: taken']]);
  await page.dialogButton('Merge');
  await page.waitNoDialog();
  await page.waitConsole(/^Merged merge-work\.zip into 'MBase' \(three-way, through the ancestor the contribution carries\): 2 file\(s\) written\. Undo Merge$/m);
  await page.waitFor(() => window.Silinx.diskTree?.includes('src/extra.vhd') && window.Silinx.project.files.some((f) => f.path === 'src/extra.vhd'), [], { what: 'the merged file listed' });
  // (imported, it was untrusted already: as it was, who made it said as before)
  assert.deepEqual(await page.eval(() => [window.Silinx.project.trusted, window.Silinx.project.madeBy ?? null]), [false, null]);
  await page.menu('Project', 'Undo Merge');
  await page.waitConsole(/^Undid the last merge of 'MBase': 1 file\(s\) put back, 1 removed\.$/m);
  await page.waitFor(() => !window.Silinx.diskTree?.includes('src/extra.vhd'), [], { what: 'the merged file gone' });
  assert.deepEqual((await page.consoleText()).slice(start).split('\n').filter((l) => /^(WARNING|ERROR)/.test(l.trim())), []);
}, { url: () => 'about:blank' });

// #3965: the browser edition imports a Silinx project from its folder (the folder picker, as an ISE project's), as the
// .zip of the same project: its build folder and hidden files left out, no warning; the project as stored, and open
uiTest('#3965 browser edition: a Silinx project imported from its folder, its build folder and hidden files left out, no warnings', E, async (page) => {
  const top = 'library ieee;\nuse ieee.std_logic_1164.all;\nentity top is port (a : in std_logic; y : out std_logic); end;\narchitecture rtl of top is begin y <= a; end;\n';
  const pj = { name: 'Elsewhere', top: 'top', files: [{ path: 'src/top.vhd', lang: 'vhdl', role: 'design' }] };
  const dir = path.join(env.tmp, 'folder-import');
  for (const [f, t] of Object.entries({ 'silinx.json': JSON.stringify(pj), 'src/top.vhd': top, 'notes.txt': 'notes\n', 'build/top.bit': 'bits', '.DS_Store': 'x' })) {
    await fs.mkdir(path.dirname(path.join(dir, f)), { recursive: true });
    await fs.writeFile(path.join(dir, f), t);
  }
  await page.goto(siteUrl);
  await page.booted({ devices: true, what: 'site boot' });
  await openImport(page);
  await setFolder(page, dir);
  // (the folder's format found and said, #8837; its name the project's)
  await page.waitFor(() => [...document.querySelectorAll('.dlg-overlay .dlg-body .hint')].at(-1).textContent === 'Silinx project: silinx.json', [], { what: 'the Silinx project found' });
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay input[type=text]').value), 'folder-import');
  await page.fill('.dlg-overlay input[type=text]', 'FromFolder');
  await page.dialogButton('Import');
  await page.waitFor(() => window.Silinx.project?.name === 'FromFolder' && document.querySelector('#hier .row'), [], { what: 'the imported project open', timeout: 30000 });   // (an import, slow on CI, #4462)
  await page.waitConsole(/Imported Silinx project 'FromFolder'/);
  const lines = (await page.consoleText()).split('\n');
  assert.ok(lines.includes("Imported Silinx project 'FromFolder' (1 source file(s))."), lines.join('\n'));
  // (build/top.bit, and .DS_Store where the browser's picker gives it: WebKit's leaves hidden files out itself)
  assert.ok(lines.some((l) => /^Importing folder 'folder-import': 3 file\(s\), [12] build\/hidden file\(s\) skipped\.$/.test(l)), lines.join('\n'));
  assert.deepEqual(lines.filter((l) => /^(WARNING|ERROR)/.test(l)), [], 'no warnings');
  const got = await page.eval(() => ({ tree: window.Silinx.diskTree, files: window.Silinx.project.files, top: window.Silinx.project.top, trusted: window.Silinx.project.trusted }));
  assert.deepEqual(got, { tree: ['notes.txt', 'src/top.vhd'], files: pj.files, top: 'top', trusted: false });
  assert.equal(await page.eval(() => document.getElementById('err-count').textContent), '', 'no error');
}, { url: () => 'about:blank' });

// #3548: one way to move a project, the Silinx zip: the File menu has no project bundle, in English and in Portuguese;
// an old bundle (a .silinx.json of File ▸ Download Project Bundle, before) opens through Import Project, as a zip's
// silinx.json and files: its name from the file's, through the import gate (#2830), with the zip import's warnings
uiTest('#3548 browser edition: no project bundle in the File menu (English, Portuguese); an old .silinx.json opens through Import Project, with its warnings', E, async (page) => {
  const top = 'library ieee;\nuse ieee.std_logic_1164.all;\nentity top is port (a : in std_logic; y : out std_logic); end;\narchitecture rtl of top is begin y <= a; end;\n';
  const bundle = { format: 'silinx-bundle', version: 1,
    project: { name: 'Elsewhere', top: 'top', files: [{ path: 'src/top.vhd', lang: 'vhdl', role: 'design' }, { path: 'src/gone.vhd', lang: 'vhdl', role: 'design' }] },
    files: { 'src/top.vhd': top, 'notes.txt': 'notes\n', '../escape.txt': 'x', 'build/top.bit': 'bits', 'src/odd.bin': 5 } };
  const file = path.join(env.tmp, 'OldLab.silinx.json');
  await fs.writeFile(file, JSON.stringify(bundle, null, 1));
  const boot = () => page.booted({ devices: true, what: 'site boot' });
  // (by its name: the Silinx interface shows no menu bar, #1321; 'Ficheiro' in Portuguese)
  const fileMenu = async (m = 'File') => { const l = (await page.openMenu(m)).map((i) => i.label); await page.closeMenus(); return l; };
  await page.goto(siteUrl);
  await boot();
  const en = await fileMenu();
  assert.ok(en.includes('Import Project…') && en.includes('Export Project (.zip)…'), en.join(' | '));
  assert.deepEqual(en.filter((l) => /bundle/i.test(l)), []);
  await openImport(page);
  assert.equal(await page.eval((f) => document.querySelector(f).accept, FILE), '.zip,.xise,.v,.vhd,.vhdl,.ucf,.pcf,.lpf,.cst,.json');
  // (no line about a bundle in the hint, #4003: a bundle opens all the same)
  const bundleLines = () => page.eval(() => [...document.querySelectorAll('.dlg-overlay .hint')].map((e) => e.textContent).filter((t) => /bundle|pacote/i.test(t)));
  assert.deepEqual(await bundleLines(), []);
  await page.setFiles(FILE, [file]);
  await page.waitFor(() => [...document.querySelectorAll('.dlg-overlay .dlg-body .hint')].at(-1).textContent === 'Silinx project: OldLab.silinx.json', [], { what: 'the bundle found' });
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay input[type=text]').value), 'OldLab', 'the name the file\'s, as a zip\'s');
  await page.dialogButton('Import');
  await page.waitFor(() => window.Silinx.project?.name === 'OldLab' && document.querySelector('#hier .row'), [], { what: 'the imported project open', timeout: 30000 });   // (an import, slow on CI, #4462)
  await page.waitConsole(/Imported Silinx project 'OldLab' \(2 source file\(s\)\)\./);
  assert.deepEqual((await page.consoleText()).split('\n').filter((l) => /^(WARNING|ERROR)/.test(l)), [
    'WARNING: files listed in silinx.json but not in the zip: src/gone.vhd',
    // (the import gate's refusals, #2830)
    "WARNING: ../escape.txt: not imported: path leaves the project ('..')",
    "WARNING: build/top.bit: not imported: the project's build folder (build/) is Silinx's own",
  ]);
  // a project from outside (#2830): untrusted until the user says so
  assert.equal(await page.eval(() => window.Silinx.project.trusted), false);
  assert.deepEqual(await page.eval(() => ({ tree: window.Silinx.diskTree, top: window.Silinx.project.top })), { tree: ['notes.txt', 'src/top.vhd'], top: 'top' });
  assert.equal(await page.eval(() => document.getElementById('err-count').textContent), '', 'no error');
  // replaced by a .json that is no bundle: the zip's error, and the project before it back from its snapshot, a Silinx
  // zip (api.exportZip, the bundle's before)
  const bad = path.join(env.tmp, 'OldLab.json');
  await fs.writeFile(bad, '{"format":"other"}');
  await openImport(page);
  await page.setFiles(FILE, [bad]);
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay input[type=text]').value), 'OldLab');
  await page.dialogButton('Import');
  await page.waitDialog('Replace Project');
  await page.dialogButton('Yes');
  await page.waitConsole(/^ERROR: Import Project: .*cannot read zip/m);   // (in the console, no box, #4747)
  await page.waitNoDialog();
  await page.waitConsole(/The previous project 'OldLab' was restored\./);
  await page.waitFor(() => window.Silinx.project?.name === 'OldLab' && document.querySelector('#hier .row'), [], { what: 'the project open again' });
  assert.deepEqual(await page.eval(() => window.Silinx.diskTree), ['notes.txt', 'src/top.vhd']);
  // in Portuguese: the same File menu, translated, and the dialog's hint
  await page.eval(() => localStorage.setItem('silinx.lang', 'pt'));
  await page.goto(siteUrl);
  await boot();
  const pt = await fileMenu('Ficheiro');
  // (the Silinx interface's items are its definition's: in English)
  const [imp, exp] = ['Import Project…', 'Export Project (.zip)…'];
  assert.ok(pt.includes(imp) && pt.includes(exp), pt.join(' | '));
  assert.deepEqual(pt.filter((l) => /bundle|pacote/i.test(l)), []);
  assert.equal(pt.length, en.length);
  await page.menu('Ficheiro', imp);
  await page.waitDialog('Importar Projeto');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg-overlay .hint')].map((e) => e.textContent).filter((t) => /bundle|pacote/i.test(t))), []);
  await page.dialogButton('Cancelar');
}, { url: () => 'about:blank' });

uiTest('#2826 browser edition (the Pages site): a design\'s link and an example\'s, opened again unchanged with no question', E, async (page) => {
  const boot = () => page.waitFor(() => window.SilinxApp && window.Silinx.linkOpened, [], { what: 'the link opened', timeout: 60000 });
  await page.goto(`${siteUrl}?l=1#open=example:gates-fpga&view=try`);
  await boot();
  await page.waitFor(() => window.SilinxApp.findDoc('sch:basys2/src/gates.sch.json')?.schEditor?.simulating, [], { what: 'Try it running', timeout: 60000 });
  await page.waitConsole(/Opened 'gates-fpga' from a link \(a new project\): Try it\./);
  // the example's link again: the same files (api-local.js exampleFiles), no question
  await page.goto(`${siteUrl}?l=2#open=example:gates-fpga`);
  await boot();
  await page.waitConsole(/Opened 'gates-fpga' from a link\./);
  assert.equal(await page.dialogCount(), 0);
  // the project's own link (Share Project…'s), opened: the same project
  await page.menu('File', 'Share Project…');
  await page.waitDialog('Share Project');
  await page.eval(() => { const v = document.querySelector('.dlg-overlay select[data-field=view]'); v.value = 'simulate'; v.dispatchEvent(new Event('change')); });
  const link = await page.waitFor(() => /^https?:.*#design=[\w-]+&view=simulate(&ui=[\w-]+)?$/.test((document.querySelector('.dlg-overlay .link-generate:not(:disabled)')?.click(), document.querySelector('.dlg-overlay .link-out').value)) && (document.querySelector('.dlg-overlay .link-generate:not(:disabled)')?.click(), document.querySelector('.dlg-overlay .link-out').value), [], { what: 'the link' });
  await page.dialogButton('Close');
  await page.goto(link.replace('#', '?l=3#'));
  await boot();
  await page.waitConsole(/Opened 'gates-fpga' from a link: the simulation\./);
  assert.equal(await page.dialogCount(), 0);
  assert.deepEqual((await page.consoleText()).split('\n').filter((l) => /WARNING|ERROR/.test(l)), []);
}, { url: () => 'about:blank', timeout: 180000 });

uiTest('#2894 regression, browser edition (the Pages site): a link opened in a new browser keeps constraints/top.ucf: the project only and a module\'s link, the emulator with every top port on its pin, Generate Programming File with no warnings', E, async (page) => {
  const boot = () => page.waitFor(() => window.SilinxApp && window.Silinx.linkOpened, [], { what: 'the link opened', timeout: 60000 });
  const ucf = await fs.readFile(path.join(ROOT, 'examples/pong-fpga/constraints/pong.ucf'), 'utf8');
  const pj = JSON.parse(await fs.readFile(path.join(ROOT, 'examples/pong-fpga/silinx.json'), 'utf8'));
  await page.goto(`${siteUrl}?l=1#open=example:pong-fpga`);
  await boot();
  // Share Project…'s links: the project only, a module's (debounce, chosen in its window), Try it (its top on its board, #8051 phase 5)
  const copy = async (view, module) => {
    // (a module's link: Share Project…'s window with the module chosen, its Share Module… out of its menu since #5897)
    await page.menu('File', 'Share Project…');
    await page.waitDialog('Share Project');
    if (module) await page.eval((m) => { const s = document.querySelector('.dlg-overlay select[data-field=module]'); s.value = m; s.dispatchEvent(new Event('change')); }, module);
    await page.eval((v) => { const s = document.querySelector('.dlg-overlay select[data-field=view]'); s.value = v; s.dispatchEvent(new Event('change')); }, view);
    const link = await page.waitFor(() => /#design=[\w-]+/.test((document.querySelector('.dlg-overlay .link-generate:not(:disabled)')?.click(), document.querySelector('.dlg-overlay .link-out').value)) && (document.querySelector('.dlg-overlay .link-generate:not(:disabled)')?.click(), document.querySelector('.dlg-overlay .link-out').value), [], { what: 'the link' });
    await page.dialogButton('Close');
    await page.waitNoDialog();
    return link;
  };
  const links = { only: await copy(''), module: await copy('', 'debounce'), try: await copy('try') };
  // each opened in a browser that has none of it (a student's): imported, its constraints with it
  let n = 2;
  for (const [what, link] of Object.entries(links)) {
    await page.eval(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('silinx.standalone.project:')) localStorage.removeItem(k); });
    await page.goto(link.replace('#', `?l=${n++}#`));
    await boot();
    await page.waitConsole(/Opened 'pong-fpga' from a link \(a new project\)/);
    const got = await page.eval(() => ({ constraints: window.Silinx.project.constraints, board: window.Silinx.project.board, device: window.Silinx.project.device, top: window.Silinx.project.top, ucf: window.Silinx.fileTree.includes('basys2/constraints/pong.ucf') }));
    assert.deepEqual(got, { constraints: 'basys2/constraints/pong.ucf', board: pj.board,   // (named after its top, #8302)
      device: pj.device, top: pj.top, ucf: true }, what);
  }
  // Try it's: the device on its board, every top port on its pin (no warning of a port with none), the .ucf's text
  await page.waitFor(() => window.Silinx.active?.id === 'circ:bench.circ.json' && window.Silinx.active.circuitEditor?.simulating(), [], { what: 'its Try it, on the bench\'s drawing (#8372)', timeout: 120000 });
  assert.equal(await page.eval(() => window.Silinx.ucfText), ucf);
  // implemented to the bitstream, its pins the .ucf's
  await page.setView('impl');
  const before = (await page.consoleText()).length;
  await page.treeRow('#procs', 'Generate Programming File', { dbl: true, exact: true });
  await page.waitFor((b) => /Process "Generate Programming File" (completed successfully|failed)/.test(window.__console().slice(b)), [before], { what: 'the flow', timeout: 180000 });
  const log = (await page.consoleText()).slice(before);
  assert.match(log, /Process "Generate Programming File" completed successfully(?! with)/);
  // (Try it's run slowed down to keep up, #7199: the machine's load, not the design's; the rest none)
  assert.deepEqual((await page.consoleText()).split('\n').filter((l) => /WARNING|ERROR/.test(l) && !/: the emulation runs at [\d.]+× real time \(1 device\), slowed down to keep up/.test(l)), []);
}, { url: () => 'about:blank', timeout: 360000 });

uiTest('#2320 browser edition: Export Project (.zip)… to Xilinx ISE writes a C source as its HDL, in the zip and the .xise, not the C', E, async (page) => {
  const codec = { deflate: (d) => zlib.deflateRawSync(d), inflate: (d) => zlib.inflateRawSync(d) };
  const pj = { name: 'CMod', top: 'twice', preferredLanguage: 'vhdl', files: [] };
  const zipFile = path.join(env.tmp, 'c-module-silinx.zip');
  await fs.writeFile(zipFile, await createZip([{ path: 'silinx.json', data: JSON.stringify(pj) }, { path: 'src/twice.c', data: 'int twice(int a) {\n  return a + a;\n}\n' }], codec));
  await page.goto(siteUrl);
  await page.booted({ devices: true, what: 'site boot' });
  await openImport(page);
  await page.setFiles(FILE, [zipFile]);
  await page.fill('.dlg-overlay input[type=text]', 'CMod');
  await page.dialogButton('Import');
  await page.waitFor(() => window.Silinx.project?.name === 'CMod' && document.querySelector('#hier .row'), [], { what: 'the imported project open', timeout: 30000 });   // (an import, slow on CI, #4462)
  await exportZip(page, 'xilinx');
  const entries = await readZip(new Uint8Array(await fs.readFile(await waitDownload(page, 'CMod.zip'))), codec);
  const text = (p) => Buffer.from(entries.find((e) => e.path === p).data).toString('utf8');
  assert.deepEqual(entries.map((e) => e.path).sort(), ['CMod.xise', 'src/twice.c.vhd']);
  assert.match(text('src/twice.c.vhd'), /entity twice is/i);
  assert.match(text('CMod.xise'), /xil_pn:name="src\/twice\.c\.vhd" xil_pn:type="FILE_VHDL"/);
  assert.equal((await page.consoleText()).split('\n').filter((l) => /^WARNING/.test(l)).length, 0);
}, { url: () => 'about:blank' });

// #487: the static editions carry a Content-Security-Policy (a <meta>: the page's inline scripts by their
// hashes, scripts and fetches from the page's origin and the assets' site only) and fetch versioned
// assets (assets/<version or dev-commit>/, Yosys under its own version); a script injected into the page
// does not run, in the single file and on the site. (Every other test of this file runs under the same
// policy: a violation is a console error, which fails it: test/ui/harness.js.)
const directives = (csp) => Object.fromEntries(csp.split(/;\s*/).map((d) => d.trim().split(/\s+/)).map(([k, ...v]) => [k, v]));
uiTest('#487 static editions: a Content-Security-Policy with the inline scripts\' hashes, versioned assets; an injected script does not run', E, async (page) => {
  const yosysVersion = JSON.parse(await fs.readFile(path.join(ROOT, 'node_modules/@yowasp/yosys/package.json'), 'utf8')).version;
  const nextpnrVersion = JSON.parse(await fs.readFile(path.join(ROOT, 'node_modules/@silinx/nextpnr-himbaechel-spartan3e/package.json'), 'utf8')).version;
  const nextpnrS6Version = JSON.parse(await fs.readFile(path.join(ROOT, 'node_modules/@silinx/nextpnr-himbaechel-spartan6/package.json'), 'utf8')).version;
  const nextpnrXc7Version = JSON.parse(await fs.readFile(path.join(ROOT, 'node_modules/@silinx/nextpnr-himbaechel-xc7/package.json'), 'utf8')).version;
  // (MicroPython's WebAssembly port, an ESP32's Worker + Atomics back end's engine, #8559)
  const micropythonWasmVersion = JSON.parse(await fs.readFile(path.join(ROOT, 'node_modules/@micropython/micropython-webassembly-pyscript/package.json'), 'utf8')).version;
  const elkVersion = JSON.parse(await fs.readFile(path.join(ROOT, 'node_modules/elkjs/package.json'), 'utf8')).version;   // (#9577)
  const xc7Parts = (await fs.readdir(path.join(ROOT, 'packages/silinx-fpga/bitdb/xc7'))).filter((f) => f.endsWith('.json.gz')).map((f) => f.slice(0, -8)).sort();
  const dir = `dev-${build.commit}/`;
  // (the assets' site by its folder, a path source: never its origin alone, which other sites may share)
  const origin = new URL('./', siteUrl).href;
  let layout;
  for (const file of [html, path.join(site, 'index.html'), path.join(site, 'Silinx.html')]) {
    const text = await fs.readFile(file, 'utf8');
    const metas = [...text.matchAll(/<meta http-equiv="Content-Security-Policy" content="([^"]*)">/g)];
    assert.equal(metas.length, 1, `${file}: one policy`);
    // first in <head>, before any script (a policy applies to what follows it)
    assert.ok(text.indexOf(metas[0][0]) < text.indexOf('<script'), 'before the scripts');
    const d = directives(metas[0][1].replace(/&quot;/g, '"').replace(/&amp;/g, '&'));
    // every inline script by its hash, computed here independently
    const hashes = [...text.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => `'sha256-${crypto.createHash('sha256').update(m[1]).digest('base64')}'`);
    assert.ok(hashes.length >= 4, `${hashes.length} inline scripts`);
    assert.deepEqual(d['script-src'], ["'self'", "'unsafe-eval'", "'wasm-unsafe-eval'", origin, ...hashes]);
    // (#7168: Trusted Types enforced by the <meta>, the policy silinx alone; its Blob workers under it too)
    assert.deepEqual([d['require-trusted-types-for'], d['trusted-types']], [["'script'"], ['silinx']]);
    assert.deepEqual(d['connect-src'], ["'self'", 'https://api.github.com', 'https://raw.githubusercontent.com', 'https://registry.npmjs.org', 'https://gitlab.com', ...TRACKER_SOURCES, origin, ...WORKERS_SOURCES]);
    // the iCE40's nextpnr from npm's registry at package-lock.json's SHA-512 (#2444)
    const ice40 = JSON.parse(await fs.readFile(path.join(ROOT, 'package-lock.json'), 'utf8')).packages['node_modules/@yowasp/nextpnr-ice40'];
    const ecp5 = JSON.parse(await fs.readFile(path.join(ROOT, 'package-lock.json'), 'utf8')).packages['node_modules/@yowasp/nextpnr-ecp5'];
    const gowin = JSON.parse(await fs.readFile(path.join(ROOT, 'package-lock.json'), 'utf8')).packages['node_modules/@yowasp/nextpnr-himbaechel-gowin'];
    const gatemate = JSON.parse(await fs.readFile(path.join(ROOT, 'package-lock.json'), 'utf8')).packages['node_modules/@yowasp/nextpnr-himbaechel-gatemate'];
    const mistral = JSON.parse(await fs.readFile(path.join(ROOT, 'package-lock.json'), 'utf8')).packages['node_modules/@silinx/nextpnr-mistral'];   // (the Cyclone V's, #5377)
    const clang = JSON.parse(await fs.readFile(path.join(ROOT, 'package-lock.json'), 'utf8')).packages['node_modules/@silinx/clang-arm'];   // (a Zynq's PS programs', #5904)
    const clangRiscv = JSON.parse(await fs.readFile(path.join(ROOT, 'package-lock.json'), 'utf8')).packages['node_modules/@silinx/clang-riscv'];   // (an ESP32-C3's C, #9232)
    const machxo2 = JSON.parse(await fs.readFile(path.join(ROOT, 'package-lock.json'), 'utf8')).packages['node_modules/@yowasp/nextpnr-machxo2'];   // (the MachXO2's and MachXO3's, #6184)
    const nexus = JSON.parse(await fs.readFile(path.join(ROOT, 'package-lock.json'), 'utf8')).packages['node_modules/@yowasp/nextpnr-nexus'];   // (the Lattice Nexus's, #9212)
    assert.ok(text.includes(JSON.stringify({ url: ice40.resolved, integrity: ice40.integrity })), 'the page has the package\'s URL and SHA-512');
    assert.deepEqual(d['worker-src'], ["'self'", 'blob:']);
    assert.deepEqual(d['object-src'], ["'none'"]);
    assert.deepEqual(d['base-uri'], ["'none'"]);
    assert.equal(d['frame-ancestors'], undefined, 'not in a <meta> (the browser reports it as an error)');
    // ELK inlined in the single file, left out of the site's page, which loads it at its first drawing (#9577)
    assert.equal(text.includes('g.ELK = f()'), !file.endsWith('index.html'), `${file}: ELK`);
    layout = JSON.parse(text.match(/window\.SILINX_ASSET_LAYOUT = (\{.*?\});\n/)[1]);
    assert.deepEqual({ ...layout, integrity: undefined, sizes: undefined }, { dir, yosys: `../vendor/yowasp-yosys/${yosysVersion}/gen/bundle.js`, nextpnr: `../vendor/nextpnr-spartan/${nextpnrVersion}/gen/bundle.js`, nextpnrS6: `../vendor/nextpnr-spartan6/${nextpnrS6Version}/gen/bundle.js`, nextpnrXc7: `../vendor/nextpnr-xc7/${nextpnrXc7Version}/gen/bundle.js`, xc7Parts, nextpnrIce40Package: { url: ice40.resolved, integrity: ice40.integrity }, nextpnrEcp5Package: { url: ecp5.resolved, integrity: ecp5.integrity }, nextpnrGowinPackage: { url: gowin.resolved, integrity: gowin.integrity }, nextpnrGatematePackage: { url: gatemate.resolved, integrity: gatemate.integrity }, nextpnrMachxo2Package: { url: machxo2.resolved, integrity: machxo2.integrity }, nextpnrNexusPackage: { url: nexus.resolved, integrity: nexus.integrity }, nextpnrMistralPackage: { url: mistral.resolved, integrity: mistral.integrity }, clangArmPackage: { url: clang.resolved, integrity: clang.integrity }, clangRiscvPackage: { url: clangRiscv.resolved, integrity: clangRiscv.integrity },
      micropythonJspi: `vendor/micropython-jspi/${MICROPYTHON_JSPI_RELEASE}/`, micropythonWasm: `vendor/micropython-wasm/${micropythonWasmVersion}/`, rp2040: `vendor/rp2040/${RP2040_FIRMWARE_RELEASE}/`, uvm: `vendor/uvm/${UVM_RELEASE}/`, elk: `vendor/elk/${elkVersion}/`, site: siteUrl, integrity: undefined, sizes: undefined });   // (an ESP32's JSPI build, #7784; its Worker's MicroPython, #8559; a Pico's firmware, #8581; Accellera's UVM, #8665)
    // (each asset's size beside its SHA-256, the first Implement's download said with it, #4628)
    assert.deepEqual(Object.keys(layout.sizes).sort(), Object.keys(layout.integrity).sort());
    for (const p of [`${dir}devices/xc3s250ecp132-4.json.gz`, `vendor/yowasp-yosys/${yosysVersion}/gen/yosys.core.wasm`]) assert.equal(layout.sizes[p], (await fs.stat(path.join(site, 'assets', p))).size, p);
  }
  // the site's assets, versioned; none at the unversioned paths of before
  const ls = async (p) => (await fs.readdir(path.join(site, p))).sort();
  assert.deepEqual(await ls('assets'), [dir.slice(0, -1), 'vendor']);
  assert.deepEqual(await ls(`assets/${dir}`), ['bitdb', 'devices']);
  assert.deepEqual(await ls(`assets/${dir}devices`), ['xc3s100ecp132-4.json.gz', 'xc3s1200efg320-4.json.gz', 'xc3s1600efg320-4.json.gz', 'xc3s250ecp132-4.json.gz', 'xc3s500efg320-4.json.gz',
    'xc6slx16csg324-3.json.gz', 'xc6slx45csg324-3.json.gz', 'xc6slx9csg324-3.json.gz', 'xc6slx9tqg144-3.json.gz']);   // (the Spartan-6 ones too: #723, #817; the Mimas V2's, #7066; the EDGE Spartan 6's, #7364, #7419)
  assert.ok((await ls(`assets/${dir}bitdb`)).length >= 20);
  assert.deepEqual(await ls('assets/vendor/yowasp-yosys'), [yosysVersion]);
  assert.ok((await ls(`assets/vendor/yowasp-yosys/${yosysVersion}/gen`)).includes('bundle.js'));
  assert.ok((await ls(`assets/vendor/yowasp-yosys/${yosysVersion}`)).includes('package.json'), 'its licence and package.json with it');
  // (nextpnr in WebAssembly, #2136: its bundle, each device's chip database, its package.json with its licence's terms)
  assert.deepEqual(await ls(`assets/vendor/nextpnr-spartan/${nextpnrVersion}`), ['chipdb', 'gen', 'package.json']);
  assert.deepEqual(await ls(`assets/vendor/nextpnr-spartan/${nextpnrVersion}/chipdb`), ['chipdb-xc3s100e.bin.gz', 'chipdb-xc3s1200e.bin.gz', 'chipdb-xc3s1600e.bin.gz', 'chipdb-xc3s250e.bin.gz', 'chipdb-xc3s500e.bin.gz']);
  // (the Spartan-6's, nextpnr-himbaechel-spartan6, in a folder of its own: #2288)
  assert.deepEqual(await ls(`assets/vendor/nextpnr-spartan6/${nextpnrS6Version}`), ['chipdb', 'gen', 'package.json']);
  assert.deepEqual(await ls(`assets/vendor/nextpnr-spartan6/${nextpnrS6Version}/chipdb`), ['chipdb-xc6slx16.bin.gz', 'chipdb-xc6slx45.bin.gz', 'chipdb-xc6slx9.bin.gz']);   // (the XC6SLX9's since 0.6.0, #7281)
  // (the 7-series', nextpnr-himbaechel-xc7, and its bit databases, gzipped, in bitdb/xc7: #3143)
  assert.deepEqual(await ls(`assets/vendor/nextpnr-xc7/${nextpnrXc7Version}`), ['chipdb', 'gen', 'package.json']);
  // (the Zynq-7000's xc7z010 and xc7z020 too, their programmable logic: 0.4.0, #4680; the Spartan-7's xc7s50: 0.6.0, #6842)
  assert.deepEqual(await ls(`assets/vendor/nextpnr-xc7/${nextpnrXc7Version}/chipdb`), ['chipdb-xc7a100t.bin.gz', 'chipdb-xc7a50t.bin.gz', 'chipdb-xc7s50.bin.gz', 'chipdb-xc7z010.bin.gz', 'chipdb-xc7z020.bin.gz']);
  assert.ok(xc7Parts.includes('xc7a35tcpg236-1'), xc7Parts.join());
  assert.deepEqual(await ls(`assets/${dir}bitdb/xc7`), xc7Parts.map((p) => `${p}.json.gz`));
  // (an ESP32's Worker's MicroPython, its settrace build and its module, with its package.json's licence, #8559)
  assert.deepEqual(await ls(`assets/vendor/micropython-wasm/${micropythonWasmVersion}`), ['micropython-settrace.wasm', 'micropython.mjs', 'package.json']);
  // (a Pico's and a Pico 2's firmware and the RP2040's bootrom, with a NOTICE.txt of their licences, #8581: the .uf2s their
  // pinned SHA-256, the bootrom its 16 KB; about 5 MB, read only by a Pico's run)
  const picoDir = `assets/vendor/rp2040/${RP2040_FIRMWARE_RELEASE}`, picoFiles = [...RP2040_FILES, ...RP2350_FILES];
  assert.deepEqual(await ls(picoDir), ['NOTICE.txt', ...picoFiles.map((f) => f.file)].sort());
  for (const f of picoFiles.filter((x) => !x.words)) assert.equal(crypto.createHash('sha256').update(await fs.readFile(path.join(site, picoDir, f.file))).digest('hex'), f.sha256, f.file);
  assert.equal((await fs.stat(path.join(site, picoDir, 'rp2040-bootrom-b1.bin'))).size, 16384);
  const picoBytes = (await Promise.all(picoFiles.map((f) => fs.stat(path.join(site, picoDir, f.file))))).reduce((n, st) => n + st.size, 0);
  assert.ok(picoBytes < 8 * 1024 * 1024, `${picoBytes} bytes`);
  const picoNotice = await fs.readFile(path.join(site, picoDir, 'NOTICE.txt'), 'utf8');
  for (const k of ['## micropython v1.29.0 ', '## circuitpython 11.0.1 ', '## pico-bootrom-rp2040 b1 ', 'Mark Owen']) assert.ok(picoNotice.includes(k), k);
  // (ELK, with its licence, #9577)
  assert.deepEqual(await ls(`assets/vendor/elk/${elkVersion}`), ['LICENSE.md', 'elk.bundled.js']);
  // #1237: each published asset's SHA-256 in the page (the cache checks it), and no other
  const { createHash } = await import('node:crypto');
  const published = [`vendor/elk/${elkVersion}/elk.bundled.js`, ...(await ls(`assets/${dir}devices`)).map((f) => `${dir}devices/${f}`), ...(await ls(`assets/${dir}bitdb`)).filter((f) => f !== 's6' && f !== 'xc7').map((f) => `${dir}bitdb/${f}`), ...(await ls(`assets/${dir}bitdb/s6`)).map((f) => `${dir}bitdb/s6/${f}`),   // (the Spartan-6's folder, #2103)
    ...(await ls(`assets/${dir}bitdb/xc7`)).map((f) => `${dir}bitdb/xc7/${f}`),   // (the 7-series', #3143)
    ...(await ls(`assets/vendor/yowasp-yosys/${yosysVersion}/gen`)).map((f) => `vendor/yowasp-yosys/${yosysVersion}/gen/${f}`),
    ...(await ls(`assets/vendor/nextpnr-spartan/${nextpnrVersion}/gen`)).map((f) => `vendor/nextpnr-spartan/${nextpnrVersion}/gen/${f}`),
    ...(await ls(`assets/vendor/nextpnr-spartan/${nextpnrVersion}/chipdb`)).map((f) => `vendor/nextpnr-spartan/${nextpnrVersion}/chipdb/${f}`),
    ...(await ls(`assets/vendor/nextpnr-spartan6/${nextpnrS6Version}/gen`)).map((f) => `vendor/nextpnr-spartan6/${nextpnrS6Version}/gen/${f}`),
    ...(await ls(`assets/vendor/nextpnr-spartan6/${nextpnrS6Version}/chipdb`)).map((f) => `vendor/nextpnr-spartan6/${nextpnrS6Version}/chipdb/${f}`),
    ...(await ls(`assets/vendor/nextpnr-xc7/${nextpnrXc7Version}/gen`)).map((f) => `vendor/nextpnr-xc7/${nextpnrXc7Version}/gen/${f}`),
    ...(await ls(`assets/vendor/nextpnr-xc7/${nextpnrXc7Version}/chipdb`)).map((f) => `vendor/nextpnr-xc7/${nextpnrXc7Version}/chipdb/${f}`),
    ...(await ls(`assets/vendor/micropython-wasm/${micropythonWasmVersion}`)).map((f) => `vendor/micropython-wasm/${micropythonWasmVersion}/${f}`)];   // (#8559)
  assert.deepEqual(Object.keys(layout.integrity).sort(), published.sort());
  for (const f of published) assert.equal(layout.integrity[f], `sha256-${createHash('sha256').update(await fs.readFile(path.join(site, 'assets', f))).digest('base64')}`, f);
  // #1445: Yosys's bundle.js, which the page imports from the site, is among them (the Yosys workers check it
  // before they import it: packages/silinx-fpga/src/synth-open-yosys.js verifiedYosysUrl), and so is ELK, the <script> of
  // the site's page (its integrity attribute: web/js/elk.js, #9577)
  assert.match(layout.integrity[`vendor/yowasp-yosys/${yosysVersion}/gen/bundle.js`] || '', /^sha256-[A-Za-z0-9+/]{43}=$/);
  // --assets-only: the same assets alone, into a site's assets folder (the Pages build keeps the last
  // releases' with it)
  const only = path.join(env.tmp, 'assets-only');
  const r = spawnSync(process.execPath, [path.join(path.dirname(html), '..', 'scripts/build-standalone.mjs'), '--assets-only', only], { cwd: path.join(path.dirname(html), '..'), encoding: 'utf8', timeout: 120000, env: devEnv() });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual((await fs.readdir(only)).sort(), [dir.slice(0, -1), 'vendor']);
  assert.deepEqual((await fs.readdir(path.join(only, dir))).sort(), ['bitdb', 'devices']);
  // in the browser: the page runs, an injected inline script is blocked (and reported)
  // (the violation as the harness reports it, and as each browser logs it itself: Firefox, WebKit)
  page.allowErrors.push(/Content-Security-Policy violation: script-src(-elem)? blocked (inline|an inline script)/,
    /Content-Security-Policy violation: require-trusted-types-for|TrustedScript|trusted-types|Trusted Type/i,
    /Content-Security-Policy: The page’s settings blocked an inline script \(script-src-elem\)/,
    /Refused to execute a script because its hash, its nonce, or 'unsafe-inline' does not appear in the script-src directive/);
  for (const url of [pathToFileURL(html).href, siteUrl]) {
    await page.goto(url);
    await page.booted({ devices: true, what: `boot of ${url}` });
    assert.equal(await page.eval(() => window.SILINX_ASSET_LAYOUT.site), siteUrl);
    const before = page.errors.length;
    // (#7168: Trusted Types refuse the script's text itself, a string; its element, appended, then has none to run)
    const refused = await page.eval(() => {
      const sc = document.createElement('script');
      let how = 'taken';
      try { sc.textContent = 'window.__injected = 1;'; } catch (e) { how = e.name; }
      document.body.append(sc);
      return how;
    });
    await new Promise((ok) => setTimeout(ok, 300));
    assert.equal(refused, 'TypeError', `${url}: Trusted Types refuse the injected script's text`);
    assert.equal(await page.eval(() => window.__injected ?? null), null, `${url}: the injected script did not run`);
    assert.ok(page.errors.slice(before).some((e) => /Content-Security-Policy violation: (script-src|require-trusted-types-for)/.test(e)), `${url}: the violation reported (${page.errors.slice(before).join(' | ')})`);
  }
}, { url: () => 'about:blank' });

// #2136: the browser edition's nextpnr engine: nextpnr in WebAssembly in the flow's worker, its chip database fetched from
// the site's assets (vendor/nextpnr-spartan/<version>/); a project saved with the Silinx engine (#2136's choice) too: nextpnr, the
// one engine since #2137
uiTest('#2136 browser edition: the nextpnr engine places and routes in the browser', E, async (page) => {
  await page.goto(siteUrl);
  await page.booted({ devices: true, what: 'site boot' });
  await page.menu('File', 'New Project…');
  await page.waitDialog('New Project Wizard');
  await page.dialogButton('Next >');   // (its kind: With an FPGA, #5041)
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'WebNextpnr');
  await page.fill('.dlg-overlay .wiz-main select', 'blinky-fpga', { index: 0 });
  await page.fill('.dlg-overlay .wiz-main select', 'basys2', { index: 1 });   // (its board: after Start from, the same page, #6143)
  await page.dialogButton('Next >');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project?.name === 'WebNextpnr' && window.Silinx.project.top);
  await page.eval(async () => { window.Silinx.project.impl = { ...window.Silinx.project.impl, engine: 'silinx' }; await window.SilinxApp.saveProjectJson(); });
  await page.setView('impl');
  const before = (await page.consoleText()).length;
  await page.treeRow('#procs', 'Implement Design', { dbl: true, exact: true });
  await page.waitConsole(/=== SILINX (DONE|FAILED)/, { timeout: 180000 });
  await page.waitFor(() => !window.Silinx.busy, [], { what: 'flow finished', timeout: 30000 });
  const log = (await page.consoleText()).slice(before);
  assert.doesNotMatch(log, /SILINX FAILED|Process failed/, log.slice(-3000));
  for (const re of [/Loading nextpnr and the chip database of xc3s250ecp132 \(WebAssembly, about 7 MB: once, then kept by this browser\)…/,
    /Map: nextpnr packs the design itself, at Place & Route \(the nextpnr engine\)\./, /Placed and routed by nextpnr in \d/, /All signals are completely routed\./]) assert.match(log, re);
  // its chip database and bundle from this version's assets
  assert.ok(served.some((r) => /^assets\/vendor\/nextpnr-spartan\/[\d.]+\/chipdb\/chipdb-xc3s250e\.bin\.gz$/.test(r)), served.filter((r) => /nextpnr/.test(r)).join('\n'));
}, { url: () => 'about:blank', timeout: 300000 });

// #2288: the Spartan-6's nextpnr engine in the browser edition: nextpnr-himbaechel-spartan6 in the flow's worker, its chip
// database from the site's assets (vendor/nextpnr-spartan6/<version>/), the Spartan-6's engine since #2137 (no choice to make)
uiTest('#2288 browser edition: the nextpnr engine places and routes a design of the Nexys3 in the browser', E, async (page) => {
  await page.goto(siteUrl);
  await page.booted({ devices: true, what: 'site boot' });
  await page.menu('File', 'New Project…');
  await page.waitDialog('New Project Wizard');
  await page.dialogButton('Next >');   // (its kind: With an FPGA, #5041)
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'WebNextpnrS6');
  await page.fill('.dlg-overlay .wiz-main select', 'traffic-fpga', { index: 0 });
  await page.fill('.dlg-overlay .wiz-main select', 'nexys3', { index: 1 });   // (its board: after Start from, the same page, #6143)
  await page.dialogButton('Next >');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project?.name === 'WebNextpnrS6' && window.Silinx.project.top);
  assert.equal(await page.eval(() => window.Silinx.project.device.part), 'xc6slx16');
  await page.setView('impl');
  const before = (await page.consoleText()).length;
  await page.treeRow('#procs', 'Implement Design', { dbl: true, exact: true });
  await page.waitConsole(/=== SILINX (DONE|FAILED)/, { timeout: 180000 });
  await page.waitFor(() => !window.Silinx.busy, [], { what: 'flow finished', timeout: 30000 });
  const log = (await page.consoleText()).slice(before);
  assert.doesNotMatch(log, /SILINX FAILED|Process failed|not available here/, log.slice(-3000));
  assert.doesNotMatch(log, /WARNING|ERROR/, log.slice(-3000));
  for (const re of [/Loading nextpnr and the chip database of xc6slx16csg324 \(WebAssembly, about 5 MB: once, then kept by this browser\)…/,
    /nextpnr, seed 1: minimum period [\d.]+ ns\./, /Packed and placed \d+ sites by nextpnr in /, /Routed \d+ nets \(\d+ PIPs\) by nextpnr/, /All signals are completely routed\./]) assert.match(log, re);
  // its chip database and bundle from this version's assets, not the Spartan-3E's
  assert.ok(served.some((r) => /^assets\/vendor\/nextpnr-spartan6\/[\d.]+\/chipdb\/chipdb-xc6slx16\.bin\.gz$/.test(r)), served.filter((r) => /nextpnr/.test(r)).join('\n'));
  assert.ok(served.some((r) => /^assets\/vendor\/nextpnr-spartan6\/[\d.]+\/gen\/nextpnr-himbaechel-spartan6\.core\.wasm$/.test(r)), served.filter((r) => /nextpnr/.test(r)).join('\n'));
}, { url: () => 'about:blank', timeout: 300000 });

