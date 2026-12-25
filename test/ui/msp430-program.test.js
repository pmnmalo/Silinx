// UI: the MSP430 LaunchPads programmed (#6648, phase 4c), never a real board: mspdebug's and the USB listing's stand-ins
// (test/fixtures/mspdebug-stub, test/fixtures/usb-devices-stub). A G2ET's Program with its eZ-FET connected: the local
// server's mspdebug, its lines and the summary; neither mspdebug nor MSP430Flasher there: said, its .hex offered for
// UniFlash and downloaded; two LaunchPads connected: refused, no board asked for (#9287); the browser edition: refused (no eZ-FET from a browser), its .hex offered. Portuguese. No
// warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest } from './harness.js';
import { browserEdition } from './browser-edition.mjs';
import { ROOT } from '../server-helpers.js';
import { processorProject } from '../../core/processor-board.js';
import { writeHex } from '../../packages/silinx-cortexm/src/image.js';

const USB = path.join(ROOT, 'test/fixtures/usb-devices-stub/usb-devices');
const MSPDEBUG = path.join(ROOT, 'test/fixtures/mspdebug-stub/mspdebug');
const EZFET = { vendor: '2047', product: '0013', serial: '9A6F1E2B', name: 'MSP Tools Driver' };
let env, dir, hex;
const config = (paths) => fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ mode: 'silinx', editor: 'off', paths: { 'usb-devices': USB, ...paths } }));
before(async () => {
  env = await setupUi();
  if (!env?.server) return;
  dir = env.server.configDir;
  config({ mspdebug: MSPDEBUG });
  fs.writeFileSync(path.join(dir, 'usb-devices.json'), JSON.stringify([EZFET]));
});
after(async () => { await env?.teardown?.(); });
const E = () => env;
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
const dialogTitled = (page, title) => page.waitFor((t) => document.querySelector('.dlg .dlg-title span')?.textContent === t, [title], { what: title });
const press = (page, label) => page.eval((l) => [...document.querySelectorAll('.dlg .dlg-buttons button')].find((b) => b.textContent === l).click(), label);
const dialogText = (page) => page.eval(() => [document.querySelector('.dlg p').textContent, [...document.querySelectorAll('.dlg .dlg-buttons button')].map((b) => b.textContent)]);
// (a download's name and text, kept by the page instead of saved)
const CATCH_DOWNLOADS = () => {
  const click = HTMLAnchorElement.prototype.click, url = URL.createObjectURL, blobs = new Map();
  URL.createObjectURL = (b) => { const u = url(b); blobs.set(u, b); return u; };
  HTMLAnchorElement.prototype.click = function () {
    if (!this.download) return click.call(this);
    const d = { name: this.download };
    window.__downloads = [...(window.__downloads || []), d];
    blobs.get(this.href).text().then((t) => { d.text = t; });
  };
};
const downloads = (page) => page.waitFor(() => (window.__downloads || []).every((d) => d.text != null) && window.__downloads, [], { what: 'the download' });

// a G2ET's single device project, as New Project makes it, its .hex 16 bytes at the flash's start
async function madeG2et(name) {
  const api = env.server.api;
  await api('POST', '/api/projects', { name, template: 'empty', start: 'multi', bench: false });
  const pj = await api('GET', `/api/projects/${encodeURIComponent(name)}`);
  delete pj.fileTree;
  const r = processorProject(pj, 'msp-exp430g2et');
  for (const w of r.writes) await api('PUT', `/api/projects/${encodeURIComponent(name)}/file?path=${encodeURIComponent(w.path)}`, w.text);
  hex = writeHex([{ address: 0xc000, bytes: Uint8Array.from({ length: 16 }, (_, i) => i) }]);
  await api('PUT', `/api/projects/${encodeURIComponent(name)}/file?path=${encodeURIComponent(r.firmware)}`, hex);
  await api('PUT', `/api/projects/${encodeURIComponent(name)}`, r.project);
}
const program = (page) => page.eval(async () => (await import('/js/bench-program-ui.js')).runProgramNodes('g2et', 'Program'));

uiTest('#6648 a G2ET\'s Program: the local server\'s mspdebug; with neither tool there, its .hex offered for UniFlash; Portuguese', E, async (page) => {
  if (process.platform === 'win32') return;   // (the stand-ins are scripts run by their #! line)
  await madeG2et('LpProg');
  await page.openProject('LpProg');
  await page.eval(CATCH_DOWNLOADS);
  // (its eZ-FET connected: the local server's mspdebug)
  await program(page);
  await page.waitConsole(/^Process "Program \(g2et\)" completed successfully$/m, { timeout: 30000 });
  let all = await lines(page);
  assert.deepEqual(all.filter((l) => /^(  g2et:|NOTE|Found FET|Done|Program:)/.test(l)), [
    '  g2et: g2et/build/g2et.hex on USB 2047:0013, serial 9A6F1E2B (MSP Tools Driver), by mspdebug or MSP430Flasher over its eZ-FET',
    'NOTE: g2et: mspdebug cannot pick a LaunchPad by its serial number: it programs the first one it finds.',
    'Found FET: ttyACM0', 'Done, 160 bytes total',
    '  g2et: programmed, g2et/build/g2et.hex by mspdebug (eZ-FET) on USB 2047:0013, serial 9A6F1E2B (MSP Tools Driver)',
    'Program: 1 device(s) programmed (g2et), 0 failed, 0 not programmed.']);
  assert.deepEqual(all.filter((l) => /^(ERROR|WARNING)/.test(l)), ['WARNING: g2et: out of date (its last build left no record of its sources): its last build is programmed']);
  // (neither mspdebug nor MSP430Flasher here: said, its .hex offered and downloaded)
  config({ mspdebug: path.join(dir, 'no-mspdebug') });
  try {
    const run = program(page);
    await dialogTitled(page, 'Program the MSP430 LaunchPad');
    assert.deepEqual(await dialogText(page), ['g2et: download its g2et/build/g2et.hex to load it with UniFlash?', ['Download .hex', 'Cancel']]);
    await press(page, 'Download .hex');
    assert.equal(await run, false);
    assert.deepEqual(await downloads(page), [{ name: 'g2et.hex', text: hex }]);
    all = await lines(page);
    assert.equal(all.filter((l) => /cannot program it/.test(l)).at(-1), 'ERROR: Program (g2et): g2et: the local server cannot program it: neither mspdebug nor MSP430Flasher found (install one: on the PATH or in config.json\'s paths.mspdebug or paths.msp430flasher; Silinx installs neither)');
    // in Portuguese: its dialog
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    try {
      const again = program(page);
      await dialogTitled(page, 'Programar a LaunchPad MSP430');
      assert.deepEqual(await dialogText(page), ['g2et: descarregar o seu g2et/build/g2et.hex para o carregar com o UniFlash?', ['Descarregar .hex', 'Cancelar']]);
      await press(page, 'Cancelar');
      await again;
    } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  } finally { config({ mspdebug: MSPDEBUG }); }
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 180000 });

uiTest('#9287 two LaunchPads connected: a G2ET\'s Program refused in the console, no board asked for', E, async (page) => {
  if (process.platform === 'win32') return;   // (the stand-ins are scripts run by their #! line)
  await madeG2et('LpTwo');
  await page.openProject('LpTwo');
  const usb = path.join(dir, 'usb-devices.json');
  fs.writeFileSync(usb, JSON.stringify([EZFET, { ...EZFET, serial: '1C2D3E4F' }]));
  try {
    assert.equal(await program(page), false);   // (a Choose the Board window would hold it)
    const why = 'g2et: not programmed: 2 boards of its kind are connected (USB 2047:0013, serial 9A6F1E2B (MSP Tools Driver); USB 2047:0013, serial 1C2D3E4F (MSP Tools Driver)) and mspdebug cannot pick one by its serial number: connect only this device\'s board';
    assert.deepEqual((await lines(page)).filter((l) => /^(ERROR: g2et|NOTE|WARNING|Found FET|Program:)/.test(l)), [`ERROR: ${why}`, 'Program: 0 device(s) programmed, 0 failed, 1 not programmed (g2et).']);
  } finally { fs.writeFileSync(usb, JSON.stringify([EZFET])); }
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 180000 });

uiTest('#6648 the browser edition: a G2ET\'s Program refused (no eZ-FET from a browser), its .hex offered', E, async (page) => {
  await madeG2et('LpWeb');
  await page.openProject('LpWeb');
  await page.eval(CATCH_DOWNLOADS);
  await page.eval(() => { window.__downloads = []; });
  await page.eval(browserEdition, true);
  try {
    const run = program(page);
    await dialogTitled(page, 'Program the MSP430 LaunchPad');
    assert.deepEqual(await dialogText(page), ['g2et: download its g2et/build/g2et.hex to load it with UniFlash?', ['Download .hex', 'Cancel']]);
    await press(page, 'Download .hex');
    assert.equal(await run, false);
    assert.deepEqual(await downloads(page), [{ name: 'g2et.hex', text: hex }]);
    const all = await lines(page);
    assert.deepEqual(all.filter((l) => /^(ERROR|  g2et:|Program:)/.test(l)), [
      'ERROR: g2et: not programmed: the browser edition reaches no eZ-FET: load its g2et/build/g2et.hex with UniFlash, or program it from the local server',
      '  g2et: not programmed: the browser edition reaches no eZ-FET: load its g2et/build/g2et.hex with UniFlash, or program it from the local server',
      'Program: 0 device(s) programmed, 0 failed, 1 not programmed (g2et).']);
  } finally { await page.eval(browserEdition, false); }
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 180000 });
