// UI: the browser edition programs the boards of the other families over WebUSB (#2298, core/usb-program.js). The site built
// (test/ui/site-lib.js) and served over HTTP, a simulated board as navigator.usb (test/fixtures/ftdi-jtag-sim.js: an FT2232H's
// MPSSE on a JTAG chain; never a real board):
//   - the Tang Nano 9K: blinky's .fs made in the browser (Generate Programming File), then Configure Target Device's Program FPGA
//     loads it into the GW1NR-9C's SRAM through its BL702: the FPGA's DONE, the bytes it took the .fs's; in Portuguese;
//   - the Tang Primer 25K (#7043): blinky's .fs made in the browser, loaded into the GW5A-25A's SRAM through the Dock's BL616 as
//     openFPGALoader loads it (RELOAD, the erase twice, the data, its checksum): DONE, the bytes, the checksum the log says;
//   - the Tang Nano 20K (#7134): its program page offers its BL616 over WebUSB (the GW2A-18C's path, test/usb-program.test.js; the page titled by the family, GW1N), in
//     English and in Portuguese;
//   - the Basys 3: iMPACT's Initialize Chain finds its XC7A35T, Program FPGA loads a .bit chosen from the disk through its
//     Digilent FT2232H (DONE); a .bit for the Nexys A7's part refused;
//   - the ULX3S: blinky's .bit made in the browser, loaded into the ECP5's SRAM through its FT231X in bit-bang mode (DONE);
//   - the MachXO3LF Starter Kit (#6200): blinky's .bit made in the browser, loaded into the MachXO3's SRAM through its FT2232H (DONE);
//   - the Spartan-3E Starter Kit (#8494): its USB (an embedded Platform Cable) not driven by the browser: iMPACT's Initialize
//     Chain and Program FPGA refused, said, no Digilent Adept asked for; in Portuguese;
//   - iMPACT's note by the board's USB (#8519): the Basys2's Adept, the Basys 3's FT2232H, the S3E Starter's refusal; in Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { setupUi, uiTest, ROOT } from './harness.js';
import { buildSite } from './site-lib.js';
import { xc7Bitstream } from '../fixtures/ftdi-jtag-sim.js';

let env, site;
// (the simulated board, served beside the site)
const route = async (req, res) => {
  const m = /^\/__test\/(ftdi-jtag-sim|ft231x-sim)\.js$/.exec(new URL(req.url, 'http://x').pathname);
  if (!m) return false;
  res.writeHead(200, { 'Content-Type': 'text/javascript', 'Access-Control-Allow-Origin': '*' }).end(await fs.readFile(path.join(ROOT, 'test/fixtures', `${m[1]}.js`)));
  return true;
};
before(async () => {
  env = await setupUi({ server: false });
  if (env.skip) return;
  site = await buildSite(env.tmp, { route });
});
after(async () => { site?.close?.(); await env?.teardown?.(); });
const E = () => (site?.skip ? { skip: site.skip } : env);

// File ▸ New Project… from an example on a board
async function newProject(page, name, template, board) {
  await page.menu('File', 'New Project…');
  await page.waitDialog('New Project Wizard');
  await page.dialogButton('Next >');   // (its kind: With an FPGA, #5041)
  await page.fill('.dlg-overlay .wiz-main input[type=text]', name);
  await page.fill('.dlg-overlay .wiz-main select', template, { index: 0 });
  await page.fill('.dlg-overlay .wiz-main select', board, { index: 1 });   // (its board: after Start from, the same page, #6143)
  // (both chosen: an example or a board not in the lists said here, not as a project with no top a minute later, #6421)
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg-overlay .wiz-main select')].slice(0, 2).map((s) => s.value)), [template, board]);
  await page.dialogButton('Next >');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor((n) => window.Silinx.project?.name === n && window.Silinx.project.top, [name]);
}
async function boot(page) {
  await page.goto(site.url);
  await page.booted({ devices: true, what: 'site boot' });
}
// the simulated board plugged in (granted: the browser's chooser answered)
const plug = (page, device, deviceOptions = {}) => page.eval(async (url, d, o) => {
  const { ftdiJtagBoard } = await import(url);
  window.__sim = ftdiJtagBoard({ device: d, deviceOptions: o });
  const usb = window.__sim.usb;
  Object.defineProperty(navigator, 'usb', { value: { getDevices: async () => [usb], requestDevice: async () => usb }, configurable: true });
}, `${site.url}__test/ftdi-jtag-sim.js`, device, deviceOptions);
const pageTexts = (page) => page.eval(() => ((d) => [[...d.querySelectorAll('.doc-status .ds-f')].map((f) => f.textContent).join(' · '), ...[...d.querySelectorAll('.imp-settings > *, .open-program, .note-box')].map((e) => e.textContent)])(document.querySelector('.open-program').closest('.page-doc')));
const problems = (text) => text.split('\n').filter((l) => /WARNING|ERROR/.test(l));

uiTest('#2298 browser edition: the Tang Nano 9K\'s .fs made in the browser, loaded into its SRAM through the BL702 (WebUSB); Portuguese', E, async (page) => {
  await boot(page);
  await newProject(page, 'WebTang', 'blinky-fpga', 'tangnano9k');
  await page.setView('impl');
  await page.treeRow('#procs', 'Generate Programming File', { dbl: true, exact: true });
  await page.waitConsole(/=== SILINX (DONE|FAILED)/, { timeout: 300000 }).catch(async (e) => { throw new Error(`${e.message}\n${(await page.consoleText()).slice(-3000)}`); });
  // (blinky's warnings on the Tang Nano 9K, as test/examples-gowin.test.js's: 8 nets nextpnr routed through the general routing)
  const built = problems(await page.consoleText());
  assert.equal(built.length, 8, built.join('\n'));
  for (const w of built) assert.match(w, /^WARNING:Place - Failed to route net '[^']+' from \S+ to \S+ using dedicated routing\.$/);
  await plug(page, 'gw1nr-9c');
  await page.treeRow('#procs', 'Configure Target Device', { dbl: true, exact: true });
  await page.waitFor(() => /^Configuration file: build\/\w+\.fs \(2069320 bytes\)$/.test(document.querySelector('.doc:not([hidden]) .imp-file')?.textContent || ''), [], { what: 'the program page' });
  const texts = await pageTexts(page);
  assert.deepEqual(texts.slice(0, 5), ['Gowin GW1NR-9C · SRAM · Sipeed Tang Nano 9K', 'Board:', 'Sipeed Tang Nano 9K', 'Programmer:', 'the board\'s USB (BL702), from the browser (WebUSB)']);
  const before = (await page.consoleText()).length;
  await page.click('.doc:not([hidden]) .open-program');
  await page.waitConsole(/FPGA programmed: the design runs until the board is powered off\.|Programming the FPGA failed/, { timeout: 120000 });
  const log = (await page.consoleText()).slice(before);
  assert.deepEqual(problems(log), []);
  assert.match(log, /Bitstream build\/\w+\.fs \(2069320 bytes, a Gowin's \.fs, IDCODE 0x1100481b\)\s+Programming \(SRAM, volatile\)\s+Programmer: the board's USB-JTAG \(an FT2232H, or its BL702\), from the browser \(WebUSB\)\s+JTAG chain: GW1NR-9C\s+Erasing the SRAM\s+XFER_WRITE: 258\d+ bytes/);
  assert.match(log, /DONE: the FPGA is configured in \d+\.\d s\s+FPGA programmed: the design runs until the board is powered off\./);
  // the FPGA's SRAM: the .fs's bytes (2069320 characters of 0s and 1s, a byte each 8, but its line ends)
  const sim = await page.eval(() => ({ done: window.__sim.st.dev.done, errors: window.__sim.st.dev.errors, bytes: window.__sim.st.dev.config.length, ops: window.__sim.st.dev.ops }));
  assert.deepEqual([sim.done, sim.errors, sim.ops], [true, [], [0x15, 0x05, 0x09, 0x12, 0x17, 0x3a]]);
  assert.equal(sim.bytes, (2069320 - 728) / 8);
  // in Portuguese (the page reloaded: the session's .fs gone, the store keeps no binaries)
  await page.eval(() => localStorage.setItem('silinx.lang', 'pt'));
  try {
    await boot(page);
    await page.waitFor(() => document.documentElement.lang === 'pt', [], { what: 'Portuguese' });
    await page.eval(() => window.Silinx.project?.name === 'WebTang' || window.SilinxApp.openProject('WebTang'));
    await page.waitFor(() => window.Silinx.project?.name === 'WebTang', [], { what: 'WebTang' });
    await page.eval(() => window.SilinxApp.openImpact());
    await page.waitFor(() => !!document.querySelector('.doc:not([hidden]) .open-program'), [], { what: 'the program page' });
    assert.deepEqual((await pageTexts(page)).slice(0, 7), ['Gowin GW1NR-9C · SRAM · Sipeed Tang Nano 9K', 'Placa:', 'Sipeed Tang Nano 9K', 'Programador:', 'a USB da placa (BL702), a partir do navegador (WebUSB)',
      'Ficheiro de configuração (.fs):', 'build/top.fs']);
  } finally { await page.eval(() => localStorage.removeItem('silinx.lang')); }
}, { url: () => 'about:blank', timeout: 400000 });

uiTest('#7043 browser edition: the Tang Primer 25K\'s .fs made in the browser, loaded into its GW5A-25A\'s SRAM through the Dock\'s BL616 (WebUSB) as openFPGALoader does', E, async (page) => {
  await boot(page);
  await newProject(page, 'WebTang25', 'blinky-fpga', 'tangprimer25k');
  await page.setView('impl');
  await page.treeRow('#procs', 'Generate Programming File', { dbl: true, exact: true });
  await page.waitConsole(/=== SILINX (DONE|FAILED)/, { timeout: 300000 }).catch(async (e) => { throw new Error(`${e.message}\n${(await page.consoleText()).slice(-3000)}`); });
  // (blinky's warnings on the Tang Primer 25K, as test/examples-gowin-25k.test.js's: 16 connections nextpnr routed through the general routing)
  const built = problems(await page.consoleText());
  assert.equal(built.length, 16, built.join('\n'));
  for (const w of built) assert.match(w, /^WARNING:Place - Failed to route net '[^']+' from \S+ to \S+ using dedicated routing\.$/);
  await plug(page, 'gw5a-25a');
  await page.treeRow('#procs', 'Configure Target Device', { dbl: true, exact: true });
  await page.waitFor(() => /^Configuration file: build\/\w+\.fs \(\d+ bytes\)$/.test(document.querySelector('.doc:not([hidden]) .imp-file')?.textContent || ''), [], { what: 'the program page' });
  const texts = await pageTexts(page);
  assert.deepEqual(texts.slice(0, 5), ['Gowin GW5A-25A · SRAM · Sipeed Tang Primer 25K', 'Board:', 'Sipeed Tang Primer 25K', 'Programmer:', 'the board\'s USB (BL616), from the browser (WebUSB)']);
  const before = (await page.consoleText()).length;
  await page.click('.doc:not([hidden]) .open-program');
  await page.waitConsole(/FPGA programmed: the design runs until the board is powered off\.|Programming the FPGA failed/, { timeout: 180000 });
  const log = (await page.consoleText()).slice(before);
  assert.deepEqual(problems(log), []);
  assert.match(log, /Bitstream build\/\w+\.fs \(\d+ bytes, a Gowin's \.fs, IDCODE 0x0001281b\)\s+Programming \(SRAM, volatile\)\s+Programmer: the board's USB-JTAG \(an FT2232H, or its BL702\), from the browser \(WebUSB\)\s+JTAG chain: GW5A-25A\s+Erasing the SRAM\s+XFER_WRITE: \d+ bytes/);
  const sum = parseInt(/its checksum 0x([0-9a-f]{4})/.exec(log)?.[1], 16);
  const sim = await page.eval(() => ({ done: window.__sim.st.dev.done, errors: window.__sim.st.dev.errors, got: window.__sim.st.dev.got, ops: window.__sim.st.dev.ops }));
  assert.deepEqual([sim.done, sim.errors, sim.got], [true, [], sum]);
  assert.deepEqual(sim.ops, [0x3c, 0x15, 0x05, 0x09, 0x3a, 0x15, 0x05, 0x09, 0x3a, 0x15, 0x12, 0x17, 0x0a, 0x08, 0x3a]);
  assert.match(log, /DONE: the FPGA is configured in \d+\.\d s\s+FPGA programmed: the design runs until the board is powered off\./);
}, { url: () => 'about:blank', timeout: 500000 });

uiTest('#7134 browser edition: the Tang Nano 20K\'s program page offers its BL616 over WebUSB; Portuguese', E, async (page) => {
  await boot(page);
  await newProject(page, 'WebTang20', 'blinky-fpga', 'tangnano20k');
  await page.eval(() => window.SilinxApp.openImpact());
  await page.waitFor(() => !!document.querySelector('.doc:not([hidden]) .open-program'), [], { what: 'the program page' });
  assert.deepEqual((await pageTexts(page)).slice(0, 5), ['Gowin GW2AR-18C · SRAM · Sipeed Tang Nano 20K', 'Board:', 'Sipeed Tang Nano 20K', 'Programmer:', 'the board\'s USB (BL616), from the browser (WebUSB)']);
  await page.eval(() => localStorage.setItem('silinx.lang', 'pt'));
  try {
    await boot(page);
    await page.waitFor(() => document.documentElement.lang === 'pt', [], { what: 'Portuguese' });
    await page.eval(() => window.Silinx.project?.name === 'WebTang20' || window.SilinxApp.openProject('WebTang20'));
    await page.waitFor(() => window.Silinx.project?.name === 'WebTang20', [], { what: 'WebTang20' });
    await page.eval(() => window.SilinxApp.openImpact());
    await page.waitFor(() => !!document.querySelector('.doc:not([hidden]) .open-program'), [], { what: 'the program page' });
    assert.deepEqual((await pageTexts(page)).slice(0, 5), ['Gowin GW2AR-18C · SRAM · Sipeed Tang Nano 20K', 'Placa:', 'Sipeed Tang Nano 20K', 'Programador:', 'a USB da placa (BL616), a partir do navegador (WebUSB)']);
  } finally { await page.eval(() => localStorage.removeItem('silinx.lang')); }
}, { url: () => 'about:blank', timeout: 120000 });

uiTest('#2298 browser edition: the Basys 3\'s chain scanned, a .bit loaded through its Digilent FT2232H (WebUSB); one for another part refused', E, async (page) => {
  await boot(page);
  await newProject(page, 'WebB3', 'blinky-fpga', 'basys3');
  // a .bit for the XC7A35T, and one for the Nexys A7's XC7A100T (their headers, a configuration with its IDCODE)
  const header = (part) => { const f = (k, v) => [k.charCodeAt(0), 0, v.length + 1, ...Buffer.from(v), 0]; return Buffer.from([0, 9, 0x0f, 0xf0, 0x0f, 0xf0, 0x0f, 0xf0, 0x0f, 0xf0, 0, 0, 1, ...f('a', 'top;UserID=0XFFFFFFFF'), ...f('b', part), ...f('c', '2026/11/13'), ...f('d', '12:00:00'), 0x65, 0, 0, 0x01, 0x40]); };
  const good = path.join(env.tmp, 'b3.bit'), other = path.join(env.tmp, 'a7.bit'), cfg = Buffer.from(xc7Bitstream());
  await fs.writeFile(good, Buffer.concat([header('7a35tcpg236'), cfg]));
  await fs.writeFile(other, Buffer.concat([header('7a100tcsg324'), Buffer.from(xc7Bitstream(0x03631093))]));
  await plug(page, 'xc7a35t');
  await page.eval(() => window.SilinxApp.openImpact());
  await page.waitFor(() => !!document.querySelector('.doc:not([hidden]) .impact-chain'), [], { what: 'iMPACT' });
  await page.click('.doc:not([hidden]) .btn', { text: 'Initialize Chain (Scan)' });
  await page.waitConsole(/Scan finished\./);
  assert.match(await page.consoleText(), /Programmer: the board's Digilent USB-JTAG \(FT2232H\), from the browser \(WebUSB\)\s+Position 1: XC7A35T \(IDCODE 0x0362d093\)/);
  await page.setFiles('.doc:not([hidden]) input[type=file][accept=".bit"]', [good]);
  await page.waitFor(() => [...document.querySelectorAll('.doc:not([hidden]) input[type=text]')].some((i) => i.value === 'b3.bit'), [], { what: 'b3.bit chosen' });
  let before = (await page.consoleText()).length;
  await page.click('.doc:not([hidden]) .btn.primary', { text: 'Program FPGA' });
  await page.waitConsole(/'1': Programmed successfully\.|Programming FPGA \(SRAM\) failed/, { timeout: 60000 });
  let log = (await page.consoleText()).slice(before);
  assert.deepEqual(problems(log), []);
  assert.match(log, /JTAG chain: XC7A35T\s+JPROGRAM: clearing the configuration\s+CFG_IN: \d+ bytes\s+JSTART[\s\S]*DONE: the FPGA is configured in \d+\.\d s[\s\S]*'1': Programmed successfully\./);
  assert.deepEqual(await page.eval(() => [window.__sim.st.dev.done, window.__sim.st.dev.config.length]), [true, cfg.length - 20]);
  // a .bit for the XC7A100T: refused, the FPGA left as it was
  await plug(page, 'xc7a35t');
  await page.setFiles('.doc:not([hidden]) input[type=file][accept=".bit"]', [other]);
  await page.waitFor(() => [...document.querySelectorAll('.doc:not([hidden]) input[type=text]')].some((i) => i.value === 'a7.bit'), [], { what: 'a7.bit chosen' });
  before = (await page.consoleText()).length;
  await page.click('.doc:not([hidden]) .btn.primary', { text: 'Program FPGA' });
  await page.waitConsole(/Programming FPGA \(SRAM\) failed: the board's FPGA is a XC7A35T, the bitstream is for a XC7A100T/);
  assert.equal(await page.eval(() => window.__sim.st.dev.done), false);
}, { url: () => 'about:blank', timeout: 120000 });

uiTest('#2298 browser edition: the ULX3S\'s .bit made in the browser, loaded into its SRAM through its FT231X (bit-bang JTAG, WebUSB)', E, async (page) => {
  await boot(page);
  await newProject(page, 'WebUlx', 'blinky-fpga', 'ulx3s');
  await page.setView('impl');
  await page.treeRow('#procs', 'Generate Programming File', { dbl: true, exact: true });
  await page.waitConsole(/=== SILINX (DONE|FAILED)/, { timeout: 300000 }).catch(async (e) => { throw new Error(`${e.message}\n${(await page.consoleText()).slice(-3000)}`); });
  assert.deepEqual(problems(await page.consoleText()), []);
  await page.eval(async (url) => {
    const { ft231xBoard } = await import(url);
    window.__sim = ft231xBoard({ device: 'lfe5u-85f' });
    const usb = window.__sim.usb;
    Object.defineProperty(navigator, 'usb', { value: { getDevices: async () => [usb], requestDevice: async () => usb }, configurable: true });
  }, `${site.url}__test/ft231x-sim.js`);
  await page.treeRow('#procs', 'Configure Target Device', { dbl: true, exact: true });
  await page.waitFor(() => /^Configuration file: build\/\w+\.bit \(1927725 bytes\)$/.test(document.querySelector('.doc:not([hidden]) .imp-file')?.textContent || ''), [], { what: 'the program page' });
  assert.deepEqual((await pageTexts(page)).slice(0, 5), ['ECP5 · SRAM · Radiona ULX3S', 'Board:', 'Radiona ULX3S', 'Programmer:', 'the board\'s USB (FT231X), from the browser (WebUSB)']);
  const before = (await page.consoleText()).length;
  await page.click('.doc:not([hidden]) .open-program');
  await page.waitConsole(/FPGA programmed: the design runs until the board is powered off\.|Programming the FPGA failed/, { timeout: 300000 });
  const log = (await page.consoleText()).slice(before);
  assert.deepEqual(problems(log), []);
  assert.match(log, /Bitstream build\/\w+\.bit \(1927725 bytes, an ECP5's \.bit: part LFE5U-85F-6CABGA381, IDCODE 0x41113043\)\s+Programming \(SRAM, volatile\)\s+Programmer: the board's FT231X \(JTAG, bit-bang\), from the browser \(WebUSB\)\s+JTAG chain: LFE5U-85F\s+Erasing the SRAM\s+LSC_BITSTREAM_BURST: \d+ bytes/);
  assert.match(log, /DONE: the FPGA is configured in \d+\.\d s\s+FPGA programmed: the design runs until the board is powered off\./);
  const sim = await page.eval(() => ({ done: window.__sim.st.dev.done, errors: window.__sim.st.dev.errors, overflow: window.__sim.st.overflow, bytes: window.__sim.st.dev.config.length }));
  assert.deepEqual([sim.done, sim.errors, sim.overflow], [true, [], false]);
  assert.ok(sim.bytes > 1900000 && sim.bytes < 1927725, String(sim.bytes));   // (the .bit from its preamble on)
}, { url: () => 'about:blank', timeout: 600000 });

// (#6200) the MachXO3LF Starter Kit: blinky's .bit made in the browser, loaded into its MachXO3's SRAM through its FT2232H's
// MPSSE (Lattice's sysCONFIG, as the ECP5's): the FPGA's DONE, the bytes it took the .bit's from its preamble on
uiTest('#6200 browser edition: the MachXO3LF Starter Kit\'s .bit made in the browser, loaded into its SRAM through its FT2232H (WebUSB)', E, async (page) => {
  await boot(page);
  await newProject(page, 'WebMx3', 'blinky-fpga', 'machxo3-sk');
  await page.setView('impl');
  await page.treeRow('#procs', 'Generate Programming File', { dbl: true, exact: true });
  await page.waitConsole(/=== SILINX (DONE|FAILED)/, { timeout: 300000 }).catch(async (e) => { throw new Error(`${e.message}\n${(await page.consoleText()).slice(-3000)}`); });
  assert.deepEqual(problems(await page.consoleText()), []);
  await page.eval(async (url) => {
    const { ftdiJtagBoard } = await import(url);
    window.__sim = ftdiJtagBoard({ device: 'lcmxo3lf-6900c', deviceOptions: { idcode: 0x612bd043 } });
    const usb = window.__sim.usb;
    Object.defineProperty(navigator, 'usb', { value: { getDevices: async () => [usb], requestDevice: async () => usb }, configurable: true });
  }, `${site.url}__test/ftdi-jtag-sim.js`);
  await page.treeRow('#procs', 'Configure Target Device', { dbl: true, exact: true });
  await page.waitFor(() => /^Configuration file: build\/\w+\.bit \(191836 bytes\)$/.test(document.querySelector('.doc:not([hidden]) .imp-file')?.textContent || ''), [], { what: 'the program page' });
  assert.deepEqual((await pageTexts(page)).slice(0, 5), ['MachXO3 · SRAM · Lattice MachXO3LF Starter Kit', 'Board:', 'Lattice MachXO3LF Starter Kit', 'Programmer:', 'the board\'s USB (FT2232H), from the browser (WebUSB)']);
  const before = (await page.consoleText()).length;
  await page.click('.doc:not([hidden]) .open-program');
  await page.waitConsole(/FPGA programmed: the design runs until the board is powered off\.|Programming the FPGA failed/, { timeout: 300000 });
  const log = (await page.consoleText()).slice(before);
  assert.deepEqual(problems(log), []);
  assert.match(log, /Bitstream build\/\w+\.bit \(191836 bytes, a MachXO3's \.bit: part LCMXO3LF-6900C-5BG256C, IDCODE 0x612bd043\)\s+Programming \(SRAM, volatile\)\s+Programmer: the board's USB-JTAG \(an FT2232H, or its BL702\), from the browser \(WebUSB\)\s+JTAG chain: LCMXO3LF-6900C\s+Erasing the SRAM\s+LSC_BITSTREAM_BURST: \d+ bytes/);
  assert.match(log, /DONE: the FPGA is configured in \d+\.\d s\s+FPGA programmed: the design runs until the board is powered off\./);
  const sim = await page.eval(() => ({ done: window.__sim.st.dev.done, errors: window.__sim.st.dev.errors, bytes: window.__sim.st.dev.config.length }));
  assert.deepEqual([sim.done, sim.errors], [true, []]);
  assert.ok(sim.bytes > 190000 && sim.bytes < 191836, String(sim.bytes));
}, { url: () => 'about:blank', timeout: 600000 });

// (#8494) a Xilinx board whose USB the browser does not drive (the S3E Starter's embedded Platform Cable): iMPACT's Initialize
// Chain and Program FPGA refused in the console, the browser's chooser never opened (no Adept asked for in its stead)
uiTest('#8494 browser edition: the S3E Starter\'s USB not driven: Initialize Chain and Program FPGA refused, no Adept asked for; Portuguese', E, async (page) => {
  const asked = () => page.eval(() => window.__asked);
  const unplugged = () => page.eval(() => {
    window.__asked = [];
    Object.defineProperty(navigator, 'usb', { value: { getDevices: async () => [], requestDevice: async (o) => { window.__asked.push(o); throw new DOMException('No device selected.', 'NotFoundError'); } }, configurable: true });
  });
  const bit = path.join(env.tmp, 's3e.bit');
  await fs.writeFile(bit, Buffer.from([0, 9, 0x0f, 0xf0, 0x0f, 0xf0, 0x0f, 0xf0, 0x0f, 0xf0, 0, 0, 1]));
  const NAME = 'Xilinx Spartan-3E Starter Kit (Digilent, rev D)', esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const run = async (pt) => {
    await unplugged();
    await page.eval(() => window.SilinxApp.openImpact());
    await page.waitFor(() => !!document.querySelector('.doc:not([hidden]) .impact-chain'), [], { what: 'iMPACT' });
    let before = (await page.consoleText()).length;
    await page.click('.doc:not([hidden]) .btn', { text: pt ? 'Inicializar Cadeia (Scan)' : 'Initialize Chain (Scan)' });
    const scan = pt ? `este navegador não controla o USB da ${NAME}: programe-a a partir do servidor local` : `this browser does not drive the ${NAME}'s USB: program it from the local server`;
    await page.waitConsole(new RegExp(esc(scan)));
    await page.setFiles('.doc:not([hidden]) input[type=file][accept=".bit"]', [bit]);
    await page.waitFor(() => [...document.querySelectorAll('.doc:not([hidden]) input[type=text]')].some((i) => i.value === 's3e.bit'), [], { what: 's3e.bit chosen' });
    before = (await page.consoleText()).length;
    await page.click('.doc:not([hidden]) .btn.primary', { text: pt ? 'Programar FPGA' : 'Program FPGA' });
    // (the job's error, said once in its "… failed:" line; nothing else wrong)
    const failed = new RegExp(`${pt ? 'A programação .+ falhou' : 'Programming FPGA \\(SRAM\\) failed'}: ${esc(scan)}`);
    await page.waitConsole(failed);
    const log = (await page.consoleText()).slice(before);
    assert.deepEqual(problems(log).filter((l) => !l.includes(scan)), [], log);
    assert.deepEqual(await asked(), []);
  };
  await boot(page);
  await newProject(page, 'WebS3e', 'blinky-fpga', 's3e-starter');
  await run(false);
  await page.eval(() => localStorage.setItem('silinx.lang', 'pt'));
  try {
    await boot(page);
    await page.waitFor(() => document.documentElement.lang === 'pt', [], { what: 'Portuguese' });
    await page.eval(() => window.Silinx.project?.name === 'WebS3e' || window.SilinxApp.openProject('WebS3e'));
    await page.waitFor(() => window.Silinx.project?.name === 'WebS3e', [], { what: 'WebS3e' });
    await run(true);
  } finally { await page.eval(() => localStorage.removeItem('silinx.lang')); }
}, { url: () => 'about:blank', timeout: 180000 });

// #8519: iMPACT's note by the board's USB: the Basys2's Adept (udev 1443, its PROM), the Basys 3's FT2232H (udev 0403, no
// Adept), the S3E Starter's refusal; a line each, in English and in Portuguese
uiTest('#8519 browser edition: iMPACT\'s note by the board: the Basys2\'s Adept, the Basys 3\'s FT2232H, the S3E Starter refused; Portuguese', E, async (page) => {
  // (the project's iMPACT, its note once it names what is expected: `want` its first line's)
  const note = async (name, want) => {
    await page.eval((n) => window.Silinx.project?.name === n || window.SilinxApp.openProject(n), name);
    await page.waitFor((n) => window.Silinx.project?.name === n, [name], { what: name });
    await page.eval(() => window.SilinxApp.openImpact());
    await page.waitFor((w) => new RegExp(w).test(document.querySelector('.doc:not([hidden]) .note-box div')?.textContent ?? ''), [want], { what: `${name}'s note` });
    return page.eval(() => [...document.querySelectorAll('.doc:not([hidden]) .note-box div')].map((d) => d.textContent));
  };
  const S3E = 'Xilinx Spartan-3E Starter Kit (Digilent, rev D)';
  const check = async (pt) => {
    const b2 = await note('WebNoteB2', 'Adept'), b3 = await note('WebNoteB3', 'FT2232H'), s3e = await note('WebNoteS3e', 'Spartan-3E');
    const udev = (n) => n.find((l) => l.startsWith('• Linux'))?.match(/idVendor}=="(\w+)"/)?.[1];
    assert.equal(b2[0], pt ? 'O navegador programa a FPGA pela porta USB da própria placa (o seu USB Digilent Adept), com WebUSB: Chrome ou Edge, não Firefox nem Safari, nem nenhum navegador num iPad ou iPhone (aí todos usam o motor do Safari).'
      : 'The browser programs the FPGA through the board\'s own USB port (its Digilent Adept USB), with WebUSB: Chrome or Edge, not Firefox or Safari, nor any browser on an iPad or iPhone (all run on Safari\'s engine there).');
    assert.deepEqual([b2.length, udev(b2), b3.length, udev(b3)], [6, '1443', 5, '0403']);
    assert.match(b3[0], pt ? /\(o seu FT2232H\)/ : /\(its FT2232H\)/);
    assert.ok(!b3.some((l) => /Adept|PROM/.test(l)), b3.join(' | '));
    assert.deepEqual(s3e, [pt ? `Este navegador não controla o USB da ${S3E}: programe-a a partir do servidor local.` : `This browser does not drive the ${S3E}'s USB: program it from the local server.`]);
  };
  await boot(page);
  for (const [name, b] of [['WebNoteB2', 'basys2'], ['WebNoteB3', 'basys3'], ['WebNoteS3e', 's3e-starter']]) await newProject(page, name, 'blinky-fpga', b);
  await check(false);
  await page.eval(() => localStorage.setItem('silinx.lang', 'pt'));
  try {
    await boot(page);
    await page.waitFor(() => document.documentElement.lang === 'pt', [], { what: 'Portuguese' });
    await check(true);
  } finally { await page.eval(() => localStorage.removeItem('silinx.lang')); }
  assert.deepEqual(problems(await page.consoleText()), []);
}, { url: () => 'about:blank', timeout: 240000 });
