// UI: the browser edition asks for the board's USB at the click itself (#4593). Chrome shows its WebUSB chooser
// (navigator.usb.requestDevice) only while the click's activation lasts (a few seconds): Program FPGA asked for it after
// its awaits (the pins, the bitstream, the project's file, getDevices, and the implementation the click may start first),
// so Chrome threw a SecurityError and showed nothing, which users of Chrome on Windows reported. The site built
// (test/ui/site-lib.js), navigator.usb a mock stricter than Chrome (the chooser only from a trusted click's handler, before
// any await), the board a Basys2 that Digilent Adept's driver holds on Windows (listed, but WebUSB cannot open it:
// "Access denied."):
//   - Program FPGA (a .bit chosen from the disk): the chooser asked for in the click, with the Adept's filter; the board
//     that cannot be opened in the console, with its next step (WinUSB with Zadig);
//   - the chooser closed with no board: "no board chosen", with its next step;
//   - a board granted before (getDevices): no chooser, the job takes it;
//   - Initialize Chain (Scan) and Back up PROM: the chooser in their click too.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { setupUi, uiTest } from './harness.js';
import { buildSite } from './site-lib.js';

let env, site;
before(async () => {
  env = await setupUi({ server: false });
  if (env.skip) return;
  site = await buildSite(env.tmp);
});
after(async () => { site?.close?.(); await env?.teardown?.(); });
const E = () => (site?.skip ? { skip: site.skip } : env);

async function boot(page) {
  await page.goto(site.url);
  await page.booted({ devices: true, what: 'site boot' });
}
async function newProject(page, name, template, board) {
  await page.menu('File', 'New Project…');
  await page.waitDialog('New Project Wizard');
  await page.dialogButton('Next >');   // (its kind: With an FPGA, #5041)
  await page.fill('.dlg-overlay .wiz-main input[type=text]', name);
  await page.fill('.dlg-overlay .wiz-main select', template, { index: 0 });
  await page.fill('.dlg-overlay .wiz-main select', board, { index: 1 });   // (its board: after Start from, the same page, #6143)
  await page.dialogButton('Next >');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor((n) => window.Silinx.project?.name === n && window.Silinx.project.top, [name]);
}
// the synchronous part of a click's handler marked (window.__inClick): the listeners added from now on (iMPACT's buttons,
// mounted after this) wrapped, so that code run after an await, even a resolved promise's, is outside the click
const markClicks = (page) => page.eval(() => {
  const add = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function (type, fn, ...rest) {
    if (!/^(click|dblclick)$/.test(type) || typeof fn !== 'function') return add.call(this, type, fn, ...rest);
    return add.call(this, type, function (e) {
      const was = window.__inClick;
      window.__inClick = e.isTrusted;
      try { return fn.call(this, e); } finally { window.__inClick = was; }
    }, ...rest);
  };
});
// navigator.usb as Chrome's, stricter: the chooser only from a click's handler before any await (else Chrome's
// SecurityError and no chooser); `granted` a board granted before; the chooser's answer `choose` (the board, or 'cancel')
const mockUsb = (page, { granted = false, choose = 'board' } = {}) => page.eval((granted, choose) => {
  const real = (window.__realUsb ||= navigator.usb || null);
  const calls = (window.__usbCalls = []);
  const board = { vendorId: 0x1443, productId: 0x0007, productName: 'Basys2', serialNumber: 'D1', configuration: null,
    open: async () => { throw new DOMException('Access denied.', 'SecurityError'); }, close: async () => {} };
  // (`granted` 2: two of its kind granted before, #8232)
  const usb = {
    getDevices: async () => (granted === 2 ? [board, { ...board, serialNumber: 'D2' }] : granted ? [board] : []),
    requestDevice(opts) {
      const inClick = !!window.__inClick;
      calls.push({ inClick, filters: opts.filters });
      if (!inClick) return Promise.reject(new DOMException('Failed to execute \'requestDevice\' on \'USB\': Must be handling a user gesture to show a permission request.', 'SecurityError'));
      return choose === 'cancel' ? Promise.reject(new DOMException('No device selected.', 'NotFoundError')) : Promise.resolve(board);
    },
    addEventListener() {},
  };
  Object.defineProperty(navigator, 'usb', { value: usb, configurable: true });
  // (the page's list of the devices granted before read again, as when a board is plugged in)
  real?.dispatchEvent(new Event('connect'));
}, granted, choose);
const problems = (text) => text.split('\n').filter((l) => /WARNING|ERROR|failed/.test(l));
const ADEPT = [{ vendorId: 0x1443 }];
const OPENED = 'the board cannot be opened (Access denied.): another program may be using it (Digilent Adept, iMPACT, the Silinx application); on Windows, Digilent Adept\'s or FTDI\'s driver holds the board unless it has the WinUSB driver: give it WinUSB with Zadig (zadig.akeo.ie) to program it from the browser (Adept then no longer sees it until its driver is put back; a board Zadig does not list: uninstall it first in Device Manager; the user\'s guide: Programming the board from the browser on Windows)';
const NOT_CHOSEN = 'no board chosen: connect the board\'s USB cable, switch it on and choose it in the browser\'s list (on Windows, a board missing from the list, in Chrome and in Edge, has Digilent Adept\'s or FTDI\'s driver: give it the WinUSB driver with Zadig, zadig.akeo.ie; a board Zadig does not list: uninstall it first in Device Manager; the user\'s guide: Programming the board from the browser on Windows)';
// View ▸ Language's item run, from the menus' definitions (the site's modules bundled: none imported; collab-paths.test.js's)
const language = (page, name) => page.eval((n) => {
  const find = (items) => {
    for (const it of Array.isArray(items) ? items : []) {
      if (!it || typeof it !== 'object') continue;
      let sub = typeof it.submenu === 'function' ? it.submenu() : it.submenu || it.items;
      if (typeof sub === 'function') sub = sub();
      if (it.label === 'Language') return (sub || []).find((x) => x.label === n);
      const r = find(sub);
      if (r) return r;
    }
    return null;
  };
  const item = find(window.SilinxApp.S.menus);
  if (!item) throw new Error('no View ▸ Language');
  item.action();
}, name);
// (#5459: their button, read with the line)
const HELP = ' Help: The Board on Windows';

uiTest('#4593 browser edition: the WebUSB chooser asked for in the click itself (Program FPGA, Scan, the PROM); its failures in the console with what to do', E, async (page) => {
  await boot(page);
  await newProject(page, 'WebUsbClick', 'blinky-fpga', 'basys2');
  // a .bit for the Basys2-250 (its header: the part, the date)
  const f = (k, v) => [k.charCodeAt(0), 0, v.length + 1, ...Buffer.from(v), 0];
  const bit = path.join(env.tmp, 'b2.bit');
  await fs.writeFile(bit, Buffer.from([0, 9, 0x0f, 0xf0, 0x0f, 0xf0, 0x0f, 0xf0, 0x0f, 0xf0, 0, 0, 1, ...f('a', 'top;UserID=0XFFFFFFFF'), ...f('b', '3s250ecp132'), ...f('c', '2026/11/19'), ...f('d', '12:00:00'), 0x65, 0, 0, 0, 4, 0xff, 0xff, 0xff, 0xff]));
  await markClicks(page);
  await page.eval(() => window.SilinxApp.openImpact());
  await page.waitFor(() => !!document.querySelector('.doc:not([hidden]) .impact-chain'), [], { what: 'iMPACT' });
  await page.setFiles('.doc:not([hidden]) input[type=file][accept=".bit"]', [bit]);
  await page.waitFor(() => [...document.querySelectorAll('.doc:not([hidden]) input[type=text]')].some((i) => i.value === 'b2.bit'), [], { what: 'b2.bit chosen' });
  const program = async (title, click, done) => {
    const from = (await page.consoleText()).length;
    await click();
    await page.waitFor((s, fl, n) => new RegExp(s, fl).test(window.__console().slice(n)), [done.source, done.flags, from], { what: `${title}: ${done}` });
    return problems((await page.consoleText()).slice(from));
  };
  const programFpga = () => program('Program FPGA', () => page.click('.doc:not([hidden]) .btn.primary', { text: 'Program FPGA' }), /Programming FPGA \(SRAM\) failed/);
  const calls = () => page.eval(() => window.__usbCalls);

  // no board granted yet: the chooser in the click (the old code asked after its awaits: Chrome's SecurityError, no chooser)
  // (the job's error said once, by the operation's "… failed:" line, #4597)
  await mockUsb(page);
  assert.deepEqual(await programFpga(), [`ERROR: Programming FPGA (SRAM) failed: ${OPENED}${HELP}`]);
  assert.deepEqual(await calls(), [{ inClick: true, filters: ADEPT }]);
  // the chooser closed with no board
  await mockUsb(page, { choose: 'cancel' });
  assert.deepEqual(await programFpga(), [`ERROR: Programming FPGA (SRAM) failed: ${NOT_CHOSEN}${HELP}`]);
  assert.deepEqual(await calls(), [{ inClick: true, filters: ADEPT }]);
  // #5459 the two lines that send the user to WinUSB: a button that opens the user's guide's section, in its language
  const helpButtons = () => page.eval(() => [...document.querySelectorAll('#console-log .ln.err')].filter((d) => /WinUSB/.test(d.textContent))
    .map((d) => [...d.querySelectorAll('.ln-action')].map((b) => b.textContent)));
  assert.deepEqual(await helpButtons(), [['Help: The Board on Windows'], ['Help: The Board on Windows']]);
  const opened = async () => page.eval(() => {
    const seen = [];
    const old = window.open;
    window.open = (url, target) => { seen.push([url, target]); return null; };
    [...document.querySelectorAll('#console-log .ln-action')].filter((b) => b.label === 'Help: The Board on Windows').at(-1).click();
    window.open = old;
    return seen;
  });
  assert.deepEqual(await opened(), [['https://pmnmalo.github.io/Silinx/docs/en/getting-started.html#programming-the-board-from-the-browser-on-windows', '_blank']]);
  await language(page, 'Português');
  assert.deepEqual(await helpButtons(), [['Ajuda: A Placa no Windows'], ['Ajuda: A Placa no Windows']]);
  assert.deepEqual(await opened(), [['https://pmnmalo.github.io/Silinx/docs/en/getting-started.html#programming-the-board-from-the-browser-on-windows', '_blank']]);   // (the guide in English only, #6132)
  await language(page, 'English');
  // a board granted before: no chooser, the job takes it
  await mockUsb(page, { granted: true });
  await page.eval(() => new Promise((r) => setTimeout(r, 100)));   // (the page's getDevices answered)
  assert.deepEqual(await programFpga(), [`ERROR: Programming FPGA (SRAM) failed: ${OPENED}${HELP}`]);
  assert.deepEqual(await calls(), []);
  // #8232 two of its kind granted before, none stored: the chooser in the click, never the first taken silently
  await mockUsb(page, { granted: 2 });
  await page.eval(() => new Promise((r) => setTimeout(r, 100)));
  assert.deepEqual(await programFpga(), [`ERROR: Programming FPGA (SRAM) failed: ${OPENED}${HELP}`]);
  assert.deepEqual(await calls(), [{ inClick: true, filters: ADEPT }]);
  // Initialize Chain (Scan), and the PROM's Back up PROM: the chooser in their click too
  await mockUsb(page);
  assert.deepEqual(await program('Scan', () => page.click('.doc:not([hidden]) .btn', { text: 'Initialize Chain (Scan)' }), /Scanning JTAG chain failed/),
    [`ERROR: Scanning JTAG chain failed: ${OPENED}${HELP}`]);
  assert.deepEqual(await calls(), [{ inClick: true, filters: ADEPT }]);
  await page.click('.doc:not([hidden]) .impact-dev', { text: 'XCF02S' });   // (the chain's PROM selected: its operations)
  await mockUsb(page);
  assert.deepEqual(await program('Back up PROM', () => page.click('.doc:not([hidden]) .btn', { text: 'Back up PROM' }), /Backing up \w+ failed/),
    [`ERROR: Backing up XCF02S failed: ${OPENED}${HELP}`]);
  assert.deepEqual(await calls(), [{ inClick: true, filters: ADEPT }]);
}, { url: () => 'about:blank', timeout: 120000 });
