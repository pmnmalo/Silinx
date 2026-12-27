// UI (#8232, phase 3): Identify in the browser edition (web/js/api-local-identify.js), never a real board: the boards this
// browser may use a fake WebUSB's in the page, two simulated ST-Links (core/stlink-sim.js) in front of emulated
// STM32F401REs (the Cortex-M emulator). The page's api takes the browser edition's Identify (its project read through the
// local server; its jobs the page's). A Nucleo's Identify lists the one board granted before, with Add a Board…; its
// click asks the browser's chooser (its Nucleos' filters) at once, and the dialog lists both; Show Sign makes board 2 blink
// LD2 twice a round (a run in the console); This One stores board 2's serial number. In Portuguese. A real Basys2's Adept
// gives WebUSB no serial number (#8482): its own, read from its EEPROM (a simulated Adept, test/fixtures/adept-sim.js),
// makes its row selectable, signalled and stored, in English and Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, ROOT } from './harness.js';
import { processorProject } from '../../core/processor-board.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
const title = (page, t) => page.waitFor((t) => document.querySelector('.dlg .dlg-title span')?.textContent === t, [t], { what: t });
const buttons = (page) => page.eval(() => [...document.querySelectorAll('.dlg:last-of-type .dlg-buttons button')].map((b) => b.textContent));
const press = (page, label) => page.eval((label) => [...document.querySelectorAll('.dlg .dlg-buttons button')].reverse().find((b) => b.textContent === label).click(), label);
const rows = (page) => page.eval(() => [...document.querySelectorAll('.dlg .identify-row label')].map((l) => l.textContent.trim()));

async function madeNucleo(name) {
  const api = env.server.api;
  await api('POST', '/api/projects', { name, template: 'empty', start: 'multi', bench: false });
  const pj = await api('GET', `/api/projects/${encodeURIComponent(name)}`);
  delete pj.fileTree;
  const r = processorProject(pj, 'nucleo-f401re');
  for (const w of r.writes) await api('PUT', `/api/projects/${encodeURIComponent(name)}/file?path=${encodeURIComponent(w.path)}`, w.text);
  await api('PUT', `/api/projects/${encodeURIComponent(name)}`, r.project);
}

// the page's WebUSB: board 1 granted before, board 2 the chooser's; the page's api the browser edition's Identify
const BROWSER = async () => {
  const { createStm32 } = await import('/packages/silinx-cortexm/src/index.js');
  const { StLinkSim } = await import('/core/stlink-sim.js');
  const { api } = await import('/js/api.js');
  const { localIdentify } = await import('/js/api-local-identify.js');
  const sim = (serial) => Object.assign(new StLinkSim(createStm32('stm32f401re')), { serialNumber: serial, productName: 'STM32 STLink' });
  window.__boards = [sim('066DFF551'), sim('066DFF552')];
  const granted = [window.__boards[0]];
  window.__asked = [];
  Object.defineProperty(navigator, 'usb', { configurable: true, value: {
    async getDevices() { return [...granted]; },
    requestDevice(o) { window.__asked.push(o.filters.map((f) => f.productId.toString(16))); granted.push(window.__boards[1]); return Promise.resolve(window.__boards[1]); },
  } });
  const jobs = new Map();
  let seq = 0;
  const load = async (name) => {
    const pj = await api.project(name);
    const files = {};
    for (const f of (pj.fileTree || []).filter((p) => /\.(circ|sys)\.json$/i.test(p))) files[f] = await api.readFile(name, f);
    for (const f of pj.fileTree || []) files[f] ??= '';
    return { json: pj, files };
  };
  const L = localIdentify({ load, serials: async () => ({ serials: {}, ask: [] }), run: null, sleep: async () => {},
    job: (kind, run) => {
      const id = `web-${++seq}`, j = { status: 'running', lines: [] };
      jobs.set(id, j);
      run((l) => j.lines.push(l)).then((r) => Object.assign(j, { status: 'ok', result: r }), (e) => { j.lines.push(`ERROR: ${e.message}`); Object.assign(j, { status: 'error', error: e.message }); });
      return { job: id };
    } });
  const job = api.job;
  Object.assign(api, { identifyCandidates: L.identifyCandidates, identify: L.identify,
    job: async (id, since = 0) => (jobs.has(id) ? { ...jobs.get(id), lines: jobs.get(id).lines.slice(since), next: jobs.get(id).lines.length } : job(id, since)) });
};

uiTest('#8232 the browser edition\'s Identify: Add a Board… asks the chooser, board 2 blinks, This One stores it; Portuguese', E, async (page) => {
  await madeNucleo('NuWeb');
  await page.openProject('NuWeb');
  await page.eval(BROWSER);
  const open = () => page.eval(() => { window.__chosen = undefined; import('/js/board-identify-ui.js').then((m) => m.identifyBoard('nucleo')).then((v) => { window.__chosen = v; }); });
  await open();
  await title(page, 'Identify the Board');
  assert.equal(await page.eval(() => document.querySelector('.dlg .dlg-body p').textContent), 'The boards of nucleo\'s kind (Nucleo-F401RE) this browser may use:');
  assert.deepEqual(await rows(page), ['1 USB 0483:374b, serial 066DFF551 (STM32 STLink)']);
  assert.deepEqual(await buttons(page), ['This One', 'Add a Board…', 'Cancel']);
  assert.equal(await page.eval(() => [...document.querySelectorAll('.dlg .dlg-body p')].pop().textContent), 'Show Sign halts that board\'s program a few seconds to blink its LED, then runs it again: its flash untouched.');
  // Add a Board…: the chooser asked at the click, for the Nucleo's ST-Links; the dialog again, with both
  await press(page, 'Add a Board…');
  await page.waitFor(() => document.querySelectorAll('.dlg .identify-row').length === 2, [], { what: 'both boards' });
  assert.deepEqual(await page.eval(() => window.__asked), [['374b', '3752']]);
  assert.deepEqual(await rows(page), ['1 USB 0483:374b, serial 066DFF551 (STM32 STLink)', '2 USB 0483:374b, serial 066DFF552 (STM32 STLink)']);
  // Signal: board 2 blinks, a run of its own
  await page.eval(() => document.querySelectorAll('.dlg .identify-signal')[1].click());
  await page.waitConsole(/^Process "Identify" completed successfully$/m, { timeout: 30000 });
  const all = await lines(page);
  assert.ok(all.includes('Identify nucleo: candidate 2 (serial 066DFF552) shows LED LD2 blinking 2 times, 3 rounds, then its program running again.'), all.join('\n'));
  assert.deepEqual(all.filter((l) => /^(WARNING|ERROR)/.test(l)), []);
  assert.equal(await page.eval(() => window.__boards[0].commands.length), 0, 'board 1 untouched');
  // This One: board 2 stored
  await page.eval(() => document.querySelectorAll('.dlg .identify-pick')[1].click());
  await press(page, 'This One');
  await page.waitFor(() => window.__chosen !== undefined, [], { what: 'the dialog closed' });
  assert.equal(await page.eval(() => window.__chosen), '066DFF552');
  assert.deepEqual((await env.server.api('GET', '/api/projects/NuWeb/board-serials')).serials, { nucleo: '066DFF552' });
  // in Portuguese
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  try {
    await open();
    await title(page, 'Identificar a Placa');
    assert.equal(await page.eval(() => document.querySelector('.dlg .dlg-body p').textContent), 'As placas do tipo de nucleo (Nucleo-F401RE) que este navegador pode usar:');
    assert.deepEqual(await buttons(page), ['Esta', 'Acrescentar uma Placa…', 'Cancelar']);
    await press(page, 'Cancelar');
  } finally { await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); }); }
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 120000 });

// the page's WebUSB: one Basys2 as Chrome lists a real one (its Adept: no USB serial number, "Digilent Adept USB Device"),
// a simulated Adept (test/fixtures/adept-sim.js, its text evaluated in the page: the server serves no test file, and the
// page's policy imports no blob); the toolchain's run a stand-in writing a bitstream
const SIM = () => `window.__SimAdeptBoard = (() => { ${fs.readFileSync(path.join(ROOT, 'test/fixtures/adept-sim.js'), 'utf8').replace(/^export /gm, '')}; return SimAdeptBoard; })();`;
const BASYS2 = async () => {
  const SimAdeptBoard = window.__SimAdeptBoard;
  const { api } = await import('/js/api.js');
  const { localIdentify } = await import('/js/api-local-identify.js');
  window.__board = Object.assign(new SimAdeptBoard({ serial: '10146A2B3C4D' }), { serialNumber: '', productName: 'Digilent Adept USB Device' });
  Object.defineProperty(navigator, 'usb', { configurable: true, value: { async getDevices() { return [window.__board]; }, requestDevice() { return Promise.reject(new DOMException('none', 'NotFoundError')); } } });
  // (a bitstream for the Basys2's XC3S250E: its header, the sync word, its data)
  const field = (k, v) => [k.charCodeAt(0), 0, v.length + 1, ...[...v].map((c) => c.charCodeAt(0)), 0];
  const head = [0, 9, 0x0f, 0xf0, 0x0f, 0xf0, 0x0f, 0xf0, 0x0f, 0xf0, 0, 0, 1, ...field('a', 'identify.ncd;UserID=0xFFFFFFFF'), ...field('b', '3s250ecp132'),
    ...field('c', '2026/12/14'), ...field('d', '02:00:00'), 0x65, 0, 0, 0x0f, 0xb0];
  const bit = Uint8Array.from([...head, 255, 255, 255, 255, 255, 255, 255, 255, 0xaa, 0x99, 0x55, 0x66, ...Array.from({ length: 4000 }, (_, i) => (i * 37 + 11) & 0xff)]);
  const jobs = new Map();
  let seq = 0;
  const load = async (name) => {
    const pj = await api.project(name);
    const files = {};
    for (const f of (pj.fileTree || []).filter((p) => /\.(circ|sys)\.json$/i.test(p))) files[f] = await api.readFile(name, f);
    for (const f of pj.fileTree || []) files[f] ??= '';
    return { json: pj, files };
  };
  // (this browser's serial numbers: the ones the server stored, as the browser edition's storage gives them back)
  const L = localIdentify({ load, serials: async () => ({ serials: window.__serials || {}, ask: [] }), sleep: async () => {},
    run: async (o) => { o.onWrite('build/identify.bit', bit); return { ok: true }; },
    job: (kind, run) => {
      const id = `web-${++seq}`, j = { status: 'running', lines: [] };
      jobs.set(id, j);
      run((l) => j.lines.push(l)).then((r) => Object.assign(j, { status: 'ok', result: r }), (e) => { j.lines.push(`ERROR: ${e.message}`); Object.assign(j, { status: 'error', error: e.message }); });
      return { job: id };
    } });
  const job = api.job;
  Object.assign(api, { identifyCandidates: L.identifyCandidates, identify: L.identify,
    job: async (id, since = 0) => (jobs.has(id) ? { ...jobs.get(id), lines: jobs.get(id).lines.slice(since), next: jobs.get(id).lines.length } : job(id, since)) });
};

uiTest('#8482 the browser edition\'s Identify: a Basys2 whose Adept gives no USB serial number selectable, signalled, stored; Portuguese', E, async (page) => {
  await env.server.api('POST', '/api/projects', { name: 'B2Web', template: 'uart-avr' });
  await page.openProject('B2Web');
  await page.eval(SIM());
  await page.eval(BASYS2);
  const open = () => page.eval(() => { window.__chosen = undefined; import('/js/board-identify-ui.js').then((m) => m.identifyBoard('fpga')).then((v) => { window.__chosen = v; }); });
  const state = () => page.eval(() => [...document.querySelectorAll('.dlg .identify-row')].map((r) => [r.querySelector('.identify-pick').disabled, r.querySelector('.identify-signal').disabled]));
  await open();
  await title(page, 'Identify the Board');
  assert.deepEqual(await rows(page), ['1 USB 1443:0007, serial 10146A2B3C4D (Digilent Adept USB Device)']);
  assert.deepEqual(await state(page), [[false, false]], 'its choice and Show Sign enabled');
  // Show Sign: its FPGA's SRAM loaded with the identifying design, a run of its own
  await page.eval(() => document.querySelector('.dlg .identify-signal').click());
  await page.waitConsole(/^Process "Identify" completed successfully$/m, { timeout: 30000 });
  const all = await lines(page);
  assert.ok(all.includes('Identify fpga: candidate 1 (serial 10146A2B3C4D) shows LEDs blinking 1 (1 in binary), display "b 1"; its FPGA holds Silinx\'s identifying design until it is programmed again.'), all.join('\n'));
  assert.deepEqual(all.filter((l) => /^(WARNING|ERROR)/.test(l)), []);
  assert.equal(await page.eval(() => window.__board.done), true, 'its FPGA configured');
  // This One: its serial number stored
  await page.eval(() => document.querySelector('.dlg .identify-pick').click());
  await press(page, 'This One');
  await page.waitFor(() => window.__chosen !== undefined, [], { what: 'the dialog closed' });
  assert.equal(await page.eval(() => window.__chosen), '10146A2B3C4D');
  assert.deepEqual((await env.server.api('GET', '/api/projects/B2Web/board-serials')).serials, { fpga: '10146A2B3C4D' });
  // in Portuguese: the same row, chosen, its controls enabled
  await page.eval((s) => { window.__serials = s; }, (await env.server.api('GET', '/api/projects/B2Web/board-serials')).serials);
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  try {
    await open();
    await title(page, 'Identificar a Placa');
    assert.deepEqual(await state(page), [[false, false]]);
    assert.equal(await page.eval(() => document.querySelector('.dlg .identify-pick').checked), true, 'its stored board chosen');
    assert.equal(await page.eval(() => document.querySelector('.dlg .identify-signal').textContent), 'Mostrar Sinal');
    assert.deepEqual(await buttons(page), ['Esta', 'Acrescentar uma Placa…', 'Cancelar']);
    await press(page, 'Cancelar');
  } finally { await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); }); }
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 120000 });
