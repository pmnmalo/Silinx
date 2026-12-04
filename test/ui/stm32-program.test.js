// UI: the STM32 boards programmed (#6647, phase 5b), never a real board: OpenOCD's and the USB listing's stand-ins
// (test/fixtures/openocd-stub, test/fixtures/usb-devices-stub), a simulated ST-Link behind a fake WebUSB in the page
// (core/stlink-sim.js in front of the Cortex-M emulator) and a simulated bootloader behind a fake Web Serial
// (core/stm32-uart-boot-sim.js). A Nucleo's Program with its ST-Link connected: the local server's OpenOCD, its lines;
// its ST-Link not seen: the page offers this browser, ST-Link (WebUSB) chosen, the simulated part's flash the .hex's;
// the browser edition: a Blue Pill through its serial bootloader (Web Serial at 8E1), its flash the .hex's. Each run's
// lines and summary. Portuguese. No warnings. The browser edition's API played with its GitHub sign-in stubbed (#7174).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest } from './harness.js';
import { ROOT } from '../server-helpers.js';
import { processorProject } from '../../core/processor-board.js';
import { writeHex } from '../../packages/silinx-cortexm/src/image.js';

const USB = path.join(ROOT, 'test/fixtures/usb-devices-stub/usb-devices');
const OPENOCD = path.join(ROOT, 'test/fixtures/openocd-stub/openocd');
const STLINK = { vendor: '0483', product: '374b', serial: '066DFF555', name: 'STM32 STLink' };
const BYTES = Array.from({ length: 16 }, (_, i) => (i * 17) & 0xff);
let env, dir;
before(async () => {
  env = await setupUi();
  if (!env?.server) return;
  dir = env.server.configDir;
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ mode: 'silinx', editor: 'off', paths: { openocd: OPENOCD, 'usb-devices': USB } }));
  fs.writeFileSync(path.join(dir, 'usb-devices.json'), JSON.stringify([STLINK]));
});
after(async () => { await env?.teardown?.(); });
const E = () => env;
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
const dialogTitled = (page, title) => page.waitFor((t) => document.querySelector('.dlg .dlg-title span')?.textContent === t, [title], { what: title });
const press = (page, label) => page.eval((l) => [...document.querySelectorAll('.dlg .dlg-buttons button')].find((b) => b.textContent === l).click(), label);

// an STM32 board's single device project, as New Project makes it, its .hex the 16 bytes BYTES at the flash's start
async function madeStm32(name, board) {
  const api = env.server.api;
  await api('POST', '/api/projects', { name, template: 'empty', kind: 'embedded', bench: false });
  const pj = await api('GET', `/api/projects/${encodeURIComponent(name)}`);
  delete pj.fileTree;
  const r = processorProject(pj, board);
  for (const w of r.writes) await api('PUT', `/api/projects/${encodeURIComponent(name)}/file?path=${encodeURIComponent(w.path)}`, w.text);
  await api('PUT', `/api/projects/${encodeURIComponent(name)}/file?path=${encodeURIComponent(r.firmware)}`, writeHex([{ address: 0x08000000, bytes: Uint8Array.from(BYTES) }]));
  await api('PUT', `/api/projects/${encodeURIComponent(name)}`, r.project);
  return r;
}

// a fake WebUSB in the page: a simulated ST-Link (V2-1, the Nucleo's) in front of an emulated part (window.__soc)
const FAKE_USB = async (part) => {
  const { createStm32 } = await import('/packages/silinx-cortexm/src/index.js');
  const { StLinkSim } = await import('/core/stlink-sim.js');
  window.__soc = createStm32(part);
  const sim = new StLinkSim(window.__soc, { product: 0x374b });
  Object.defineProperty(navigator, 'usb', { configurable: true, value: { async requestDevice(o) { window.__usbAsked = o.filters.length; return sim; } } });
};
// a fake Web Serial in the page: a simulated STM32 bootloader (the Blue Pill's) on a simulated port (window.__port)
const FAKE_SERIAL = async (part) => {
  const { createStm32 } = await import('/packages/silinx-cortexm/src/index.js');
  const { UartBootSim } = await import('/core/stm32-uart-boot-sim.js');
  const { simulatedPort } = await import('/core/stk500-sim.js');
  window.__soc = createStm32(part);
  window.__boot = new UartBootSim(window.__soc);
  window.__port = simulatedPort(window.__boot, { usbVendorId: 0x1a86, usbProductId: 0x7523 });
  Object.defineProperty(navigator, 'serial', { configurable: true, value: { async requestPort() { return window.__port; } } });
};
// the browser edition's path taken by the server edition's page (#7174): api.standalone set, and the GitHub sign-in the
// browser edition's API adds (web/js/git-browser.js) stubbed while it is, as the Git menu reads them then (its status
// read may come meanwhile: git.js gitMenuItems); undone after
const BROWSER_EDITION = async (on) => {
  const { api } = await import('/js/api.js');
  if (on) {
    window.__added = ['githubSignedIn', 'githubSignedInWay', 'githubSignInWay'].filter((k) => !(k in api));
    Object.assign(api, Object.fromEntries(window.__added.map((k) => [k, k === 'githubSignedIn' ? () => false : () => 'token'])));
    api.standalone = true;
  } else {
    delete api.standalone;
    for (const k of window.__added ?? []) delete api[k];
  }
};
const flashed = (page) => page.eval((n) => [...window.__soc.mcu.flash.bytes.subarray(0, n)], BYTES.length);

uiTest('#6647 a Nucleo\'s Program: its ST-Link connected, the local server\'s OpenOCD; not seen, this browser over WebUSB; Portuguese', E, async (page) => {
  if (process.platform === 'win32') return;   // (the stand-ins are scripts run by their #! line)
  await madeStm32('NuProg', 'nucleo-f401re');
  await page.openProject('NuProg');
  const program = () => page.eval(async () => (await import('/js/system-program-ui.js')).runProgramNodes('nucleo', 'Program'));
  // (its ST-Link connected: the local server's OpenOCD)
  await program();
  await page.waitConsole(/^Process "Program \(System node nucleo\)" completed successfully$/m, { timeout: 30000 });
  let all = await lines(page);
  assert.ok(all.includes('  nucleo: nucleo/nucleo.hex on USB 0483:374b, serial 066DFF555 (STM32 STLink), by OpenOCD over its ST-Link'), all.join('\n'));
  assert.ok(all.includes('** Verified OK **'));
  assert.ok(all.includes('  nucleo: programmed, nucleo/nucleo.hex by OpenOCD (ST-Link) on USB 0483:374b, serial 066DFF555 (STM32 STLink)'));
  // (its ST-Link not seen by the local server: this browser offered, ST-Link (WebUSB) chosen, a simulated part programmed)
  fs.writeFileSync(path.join(dir, 'usb-devices.json'), '[]');
  await page.eval(FAKE_USB, 'stm32f401re');
  const run = program();
  await dialogTitled(page, 'Program the STM32 Board');
  assert.equal(await page.eval(() => document.querySelector('.dlg p').textContent), 'nucleo: the local server does not see its board: program it from this browser?');
  await press(page, 'From This Browser…');
  await page.waitFor(() => [...document.querySelectorAll('.dlg .dlg-buttons button')].map((b) => b.textContent).join('|') === 'ST-Link (WebUSB)…|Skip', [], { what: 'the ways: the Nucleo\'s ST-Link only' });
  await press(page, 'ST-Link (WebUSB)…');
  await run;
  await page.waitConsole(/^Process "Program \(System node nucleo\)" completed successfully$/m, { timeout: 30000 });
  all = await lines(page);
  const said = all.slice(all.lastIndexOf('System node nucleo: programming nucleo/nucleo.hex on the Nucleo-F401RE\'s STM32F401RE through its ST-Link (WebUSB).'));
  assert.deepEqual(said.filter((l) => /^(System node nucleo|Program:|  nucleo:)/.test(l)), [
    'System node nucleo: programming nucleo/nucleo.hex on the Nucleo-F401RE\'s STM32F401RE through its ST-Link (WebUSB).',
    'System node nucleo: ST-Link/V2-1 (firmware V2J37)',
    'System node nucleo: STM32F401RE found (DP IDCODE 0x2BA01477, DEV_ID 0x433, revision 0x1001), 512 KB of flash',
    'System node nucleo: erased.', 'System node nucleo: written.', 'System node nucleo: verified.',
    'System node nucleo: 16 bytes programmed and verified (1 sector erased)',
    'System node nucleo: programmed (16 bytes, verified); its program runs.',
    '  nucleo: programmed, nucleo/nucleo.hex by ST-Link (WebUSB)',
    'Program: 1 node(s) programmed (nucleo), 0 failed, 0 not programmed.']);
  assert.deepEqual(await flashed(page), BYTES, 'the part\'s flash: the .hex\'s bytes');
  assert.equal(await page.eval(() => window.__usbAsked), 7, 'the ST-Links\' USB ids offered');
  // in Portuguese: its dialog
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    const again = program();
    await dialogTitled(page, 'Programar a Placa STM32');
    assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg .dlg-buttons button')].map((b) => b.textContent)), ['A Partir Deste Navegador…', 'Cancelar']);
    await press(page, 'Cancelar');
    await again;
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  fs.writeFileSync(path.join(dir, 'usb-devices.json'), JSON.stringify([STLINK]));
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 180000 });

uiTest('#6647 the browser edition: a Blue Pill through its serial bootloader (Web Serial, 8E1), its flash the .hex\'s', E, async (page) => {
  await madeStm32('BpProg', 'bluepill');
  await page.openProject('BpProg');
  await page.eval(FAKE_SERIAL, 'stm32f103c8');
  await page.eval(BROWSER_EDITION, true);
  try {
    // (regression, #7174: the Git menu as it reads it while api.standalone is set: no TypeError)
    assert.deepEqual(await page.eval(async () => (await import('/js/git.js')).gitMenuItems().filter((i) => i !== '-').at(-1).label), 'Sign in with GitHub…');
    const run = page.eval(async () => (await import('/js/system-program-ui.js')).runProgramNodes('bluepill', 'Program'));
    await dialogTitled(page, 'Program the STM32 Board');
    assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg .dlg-buttons button')].map((b) => b.textContent)), ['ST-Link (WebUSB)…', 'its serial bootloader (Web Serial)…', 'Skip']);
    await press(page, 'its serial bootloader (Web Serial)…');
    await run;
    await page.waitConsole(/^Process "Program \(System node bluepill\)" completed successfully$/m, { timeout: 30000 });
    const all = await lines(page);
    assert.deepEqual(all.filter((l) => /^(System node bluepill|  bluepill:|Program:)/.test(l)), [
      'System node bluepill: programming bluepill/bluepill.hex on the Blue Pill\'s STM32F103C8 through its bootloader on USART1 (USB 1a86:7523, 115200 baud 8E1, Web Serial): its BOOT0 at 1, its reset pressed.',
      'System node bluepill: the STM32 bootloader 2.2 answered (PID 0x410)',
      'System node bluepill: erased.', 'System node bluepill: written.', 'System node bluepill: verified.',
      'System node bluepill: 16 bytes loaded and verified (1 page erased), the program started: set BOOT0 back to 0 for it to start at the next reset',
      'System node bluepill: programmed (16 bytes, verified); its program runs.',
      '  bluepill: programmed, bluepill/bluepill.hex by its serial bootloader (Web Serial)',
      'Program: 1 node(s) programmed (bluepill), 0 failed, 0 not programmed.']);
    assert.deepEqual(await flashed(page), BYTES);
    assert.deepEqual(await page.eval(() => window.__port.opens[0]), { baudRate: 115200, dataBits: 8, parity: 'even', stopBits: 1 });
  } finally { await page.eval(BROWSER_EDITION, false); }
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 180000 });
