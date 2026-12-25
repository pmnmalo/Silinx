// UI: a PIC24 board programmed and identified (#8492), never a real board: MPLAB IPE's ipecmd and the USB listing's
// stand-ins (test/fixtures/ipecmd-stub, test/fixtures/usb-devices-stub). An Explorer 16/32's Program with its PKOB4
// connected (and its MCP2221A USB-UART, not a candidate): the local server's ipecmd on the PKOB4's serial number, its
// lines and the summary; no ipecmd there: said, its .hex offered for MPLAB IPE and downloaded; Portuguese. Two Explorers:
// Identify's note (a reset by the PKOB4) and signs, Show Sign resets board 2 (ipecmd on its serial number, nothing
// written); Portuguese. The browser edition: Program refused (no PKOB4 from a browser), its .hex offered (its Identify's
// refusal: test/api-local-identify.test.js). No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest } from './harness.js';
import { browserEdition } from './browser-edition.mjs';
import { ROOT } from '../server-helpers.js';
import { processorProject } from '../../core/processor-board.js';

const USB = path.join(ROOT, 'test/fixtures/usb-devices-stub/usb-devices');
const IPECMD = path.join(ROOT, 'test/fixtures/ipecmd-stub/ipecmd');
// (a PKOB4: Microchip's vendor id, its product id here made up; the board's MCP2221A USB-UART listed too)
const E1 = { vendor: '04d8', product: 'abcd', serial: 'BUR214500001', name: 'PKOB4' }, E2 = { ...E1, serial: 'BUR214500002' };
const UART = { vendor: '04d8', product: '00dd', serial: '0001234567', name: 'MCP2221 USB-I2C/UART Combo', port: '/dev/cu.usbmodem1101' };
const HEX = ':10040000000000000000000000000000000000000000EC\n:00000001FF\n';
const SIGN = 'its program started again (its PIC24 held in reset by its PKOB4, then released): its LEDs and LCD restart';
let env, dir;
const config = (paths) => fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ mode: 'silinx', editor: 'off', paths: { 'usb-devices': USB, ...paths } }));
const boards = (...list) => fs.writeFileSync(path.join(dir, 'usb-devices.json'), JSON.stringify(list));
before(async () => {
  env = await setupUi();
  if (!env?.server) return;
  dir = env.server.configDir;
  config({ ipecmd: IPECMD });
  boards(UART, E1);
});
after(async () => { await env?.teardown?.(); });
const E = () => env;
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
const dialogTitled = (page, title) => page.waitFor((t) => document.querySelector('.dlg .dlg-title span')?.textContent === t, [title], { what: title });
const press = (page, label) => page.eval((l) => [...document.querySelectorAll('.dlg .dlg-buttons button')].find((b) => b.textContent === l).click(), label);
const dialogText = (page) => page.eval(() => [document.querySelector('.dlg p').textContent, [...document.querySelectorAll('.dlg .dlg-buttons button')].map((b) => b.textContent)]);
const warnings = (page) => page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text);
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

// an Explorer 16/32's single device project, as New Project makes it, its .hex given
async function madeExplorer(name) {
  const api = env.server.api;
  await api('POST', '/api/projects', { name, template: 'empty', start: 'multi', bench: false });
  const pj = await api('GET', `/api/projects/${encodeURIComponent(name)}`);
  delete pj.fileTree;
  const r = processorProject(pj, 'explorer-1632');
  for (const w of r.writes) await api('PUT', `/api/projects/${encodeURIComponent(name)}/file?path=${encodeURIComponent(w.path)}`, w.text);
  await api('PUT', `/api/projects/${encodeURIComponent(name)}/file?path=${encodeURIComponent(r.firmware)}`, HEX);
  await api('PUT', `/api/projects/${encodeURIComponent(name)}`, r.project);
}
const program = (page) => page.eval(async () => (await import('/js/bench-program-ui.js')).runProgramNodes('pic', 'Program'));

uiTest('#8492 an Explorer\'s Program: the local server\'s ipecmd on its PKOB4; with no ipecmd there, its .hex offered for MPLAB IPE; Portuguese', E, async (page) => {
  if (process.platform === 'win32') return;   // (the stand-ins are scripts run by their #! line)
  boards(UART, E1);
  await madeExplorer('PicProg');
  await page.openProject('PicProg');
  await page.eval(CATCH_DOWNLOADS);
  await program(page);
  await page.waitConsole(/^Process "Program \(pic\)" completed successfully$/m, { timeout: 30000 });
  let all = await lines(page);
  assert.deepEqual(all.filter((l) => /^(  pic:|Connecting|Target device|Program Succeeded|Verify Succeeded|Release|Program:)/.test(l)), [
    '  pic: pic/build/pic.hex on USB 04d8:abcd, serial BUR214500001 (PKOB4), by MPLAB IPE (ipecmd) over its PKOB4',
    'Connecting to MPLAB PKOB 4...', 'Target device PIC24FJ1024GB610 found.', 'Program Succeeded.', 'Verify Succeeded.', 'Release from reset',
    '  pic: programmed, pic/build/pic.hex by MPLAB IPE (ipecmd) on USB 04d8:abcd, serial BUR214500001 (PKOB4)',
    'Program: 1 device(s) programmed (pic), 0 failed, 0 not programmed.']);
  assert.deepEqual(all.filter((l) => /^(ERROR|WARNING|NOTE)/.test(l)), ['WARNING: pic: out of date (its last build left no record of its sources): its last build is programmed']);
  // (no ipecmd here: said, its .hex offered and downloaded)
  config({ ipecmd: path.join(dir, 'no-ipecmd') });
  try {
    const run = program(page);
    await dialogTitled(page, 'Program the PIC24 Board');
    assert.deepEqual(await dialogText(page), ['pic: download its pic/build/pic.hex to load it with MPLAB IPE?', ['Download .hex', 'Cancel']]);
    await press(page, 'Download .hex');
    assert.equal(await run, false);
    assert.deepEqual(await downloads(page), [{ name: 'pic.hex', text: HEX }]);
    all = await lines(page);
    assert.equal(all.filter((l) => /cannot program it/.test(l)).at(-1), `ERROR: Program (pic): pic: the local server cannot program it: config.json's paths.ipecmd (${path.join(dir, 'no-ipecmd')}) is not MPLAB IPE's ipecmd`);
    // in Portuguese: its dialog
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    try {
      const again = program(page);
      await dialogTitled(page, 'Programar a Placa PIC24');
      assert.deepEqual(await dialogText(page), ['pic: descarregar o seu pic/build/pic.hex para o carregar com o MPLAB IPE?', ['Descarregar .hex', 'Cancelar']]);
      await press(page, 'Cancelar');
      await again;
    } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  } finally { config({ ipecmd: IPECMD }); }
  assert.deepEqual(warnings(page), []);
}, { timeout: 180000 });

uiTest('#8492 Identify: two Explorers, Show Sign resets board 2 by ipecmd over its PKOB4, its flash untouched; Portuguese', E, async (page) => {
  if (process.platform === 'win32') return;
  boards(E1, UART, E2, { ...UART, serial: '0001234568', port: '/dev/cu.usbmodem1201' });
  await madeExplorer('PicIdent');
  await page.openProject('PicIdent');
  await page.leftTab('design');
  const open = () => page.eval(() => { import('/js/board-identify-ui.js').then((m) => m.identifyBoard('pic')); });
  await open();
  await dialogTitled(page, 'Identify the Board');
  const note = () => page.eval(() => [...document.querySelectorAll('.dlg .dlg-body p')].pop().textContent);
  assert.equal(await note(), 'Show Sign holds that board\'s PIC24 in reset a moment, then releases it: its program starts again (its LEDs and LCD restart), its flash untouched.');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg .identify-sign')].map((d) => d.textContent)), [SIGN, SIGN]);
  await page.eval(() => document.querySelectorAll('.dlg .identify-signal')[1].click());
  await page.waitConsole(/^Identify pic: its PKOB4 \(serial BUR214500002\) held its PIC24 in reset, then released it\.$/m, { timeout: 30000 });
  const ide = path.join(dir, 'identify', 'ipecmd-explorer-1632', 'ipecmd-args.json');
  assert.deepEqual(JSON.parse(fs.readFileSync(ide, 'utf8')), { args: ['-TPPKOB4', '-TSBUR214500002', '-P24FJ1024GB610', '-OL'], size: null });
  await press(page, 'Cancel');
  // (in Portuguese)
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  await open();
  await dialogTitled(page, 'Identificar a Placa');
  assert.equal(await note(), 'Mostrar Sinal mantém o PIC24 dessa placa em reset por um momento e depois liberta-o: o seu programa arranca de novo (os seus LEDs e LCD reiniciam), a sua flash intacta.');
  await press(page, 'Cancelar');
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  assert.deepEqual((await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l)), []);
  assert.deepEqual(warnings(page), []);
}, { timeout: 120000 });

uiTest('#8492 the browser edition: an Explorer\'s Program refused (no PKOB4 from a browser), its .hex offered', E, async (page) => {
  await madeExplorer('PicWeb');
  await page.openProject('PicWeb');
  await page.eval(CATCH_DOWNLOADS);
  await page.eval(() => { window.__downloads = []; });
  await page.eval(browserEdition, true);
  try {
    const run = program(page);
    await dialogTitled(page, 'Program the PIC24 Board');
    assert.deepEqual(await dialogText(page), ['pic: download its pic/build/pic.hex to load it with MPLAB IPE?', ['Download .hex', 'Cancel']]);
    await press(page, 'Download .hex');
    assert.equal(await run, false);
    assert.deepEqual(await downloads(page), [{ name: 'pic.hex', text: HEX }]);
    const why = 'the browser edition reaches no PKOB4 (its protocol is Microchip\'s own): load its pic/build/pic.hex with MPLAB IPE, or program it from the local server';
    assert.deepEqual((await lines(page)).filter((l) => /^(ERROR|  pic:|Program:)/.test(l)), [
      `ERROR: pic: not programmed: ${why}`, `  pic: not programmed: ${why}`, 'Program: 0 device(s) programmed, 0 failed, 1 not programmed (pic).']);
  } finally { await page.eval(browserEdition, false); }
  assert.deepEqual(warnings(page), []);
}, { timeout: 180000 });
