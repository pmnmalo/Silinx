// UI (#5214): an SPI link on a multi-device project's bench, in the spi-avr example's project. The Uno's SPI (its board's SPI:
// D13, D11, D12, D10) and the FPGA's (its spi_echo module's sck, mosi, miso and ss), in the project's System document of
// before, moved onto its bench when it opens (#6477); the Circuit editor's Cable tool joins them: saved as the format has
// it, Check Bench's three 5 V warnings in the console; Simulate Bench runs it: the Uno's counts sent, each answered by the
// FPGA, the SPI transfers in the run's report. The cable's Properties in Portuguese. (The interfaces' ports found by their
// names and their Properties were the System editor's, gone.)
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';
import { benchSaved } from './system-helpers.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const CED = '.doc:not([hidden]) .circuit-editor';
const SIM = '.doc:not([hidden])';
const BENCH = 'bench.circ.json';
// the example's System with no SPI link yet: the Uno, the FPGA node on spi_echo with its pins, their SPI interfaces (as
// the System editor's + SPI made them)
const SYS = JSON.stringify({ format: 'silinx-system', version: 2, name: 'spi_avr', nodes: [
  { id: 'uno', kind: 'mcu', board: 'arduino-uno', firmware: 'uno/build/spi.hex', interfaces: [{ name: 'Serial', kind: 'uart', baud: 9600, frame: '8N1' }, { name: 'SPI', kind: 'spi', hz: 125000, mode: 0 }], x: 0, y: 0 },
  { id: 'fpga', kind: 'fpga', module: 'spi_echo', board: 'basys2', variant: '250', pins: { clk: 'B8', sck: 'B2', mosi: 'A3', miso: 'J3', ss: 'B5' }, interfaces: [{ name: 'spi1', kind: 'spi', sck: 'sck', mosi: 'mosi', miso: 'miso', ss: 'ss', hz: 125000, mode: 0 }], x: 320, y: 0 },
], links: [] }, null, 2);
const W5 = (pin, port, loc) => `c1: uno's ${pin}, a 5 V output, drives fpga's ${port} (pin ${loc}), a 3.3 V input of the FPGA (LVCMOS33): the real board may be damaged; use a level shifter or a divider`;
// (and the FPGA's miso, too low for the Uno, #5498)
const LOW = "c1: fpga's miso (pin J3), a 3.3 V output, drives uno's D12, a 5 V input of the Arduino Uno: the input may not read it high (at least 2.9 V, it needs 3 V); use a level shifter";
// the console's lines of the last Check Bench
const checkRun = (page) => page.eval(() => { const ls = [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent.trim()).filter(Boolean); return ls.slice(ls.lastIndexOf('Started : "Check Bench" of bench.circ.json.')); });
const model = (page) => page.eval(() => window.Silinx.active.circuitEditor.getModel());
const partOf = (page, label) => page.eval((l) => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.label === l).id, label);
// a pointer press on a part of the canvas (the Cable tool's click), its menu, a choice in it
const pressPart = (page, id) => page.click(`${CED} .circ-canvas [data-id="${id}"]`);   // (a real mouse click: its mousedown closed the menu, #7795, #7799)
const menu = (page) => page.waitFor(() => { const m = document.querySelector('body > .menu-popup'); return m && [...m.querySelectorAll('.mi')].map((x) => [x.textContent.trim(), x.classList.contains('disabled')]); }, [], { what: 'the menu' });
const choose = (page, label) => page.click('body > .menu-popup .mi', { text: label });

uiTest('#5214 an SPI link: the Uno\'s SPI and the FPGA\'s joined by the Cable tool, saved, its 5 V warnings; Simulate Bench: the counts answered; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'CoSpi', template: 'spi-avr', files: { 'spi_avr.sys.json': SYS } });
  await page.setViewport(1440, 900);
  await page.openProject('CoSpi');
  await page.eval((f) => window.SilinxApp.openFile(f), BENCH);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-cable-tool`) && !document.querySelector(`${ed} .circ-cable-tool`).hidden, [CED], { what: 'the bench in the Circuit editor' });
  await page.eval(() => window.Silinx.active.circuitEditor.fit());
  assert.equal('cables' in await model(page), false);
  // the Cable tool: the Uno's SPI, then the FPGA's
  await page.click(`${CED} .circ-cable-tool`);
  await pressPart(page, await partOf(page, 'uno'));
  assert.deepEqual(await menu(page), [['Serial (UART)', false], ['SPI (SPI)', false]]);
  await choose(page, 'SPI (SPI)');
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((l) => /Cable: from uno\.SPI; now click the other board$/.test(l.textContent)), [], { what: 'its first end' });
  await pressPart(page, await partOf(page, 'fpga'));
  assert.deepEqual(await menu(page), [['spi1 (SPI)', false]]);
  await choose(page, 'spi1 (SPI)');
  await page.waitFor(() => (window.Silinx.active.circuitEditor.getModel().cables ?? []).length === 1, [], { what: 'the SPI cable' });
  assert.deepEqual((await model(page)).cables, [{ id: 'c1', a: 'uno.SPI', b: 'fpga.spi1' }]);
  // (saved, as the format has it)
  await page.eval(() => window.SilinxApp.saveAll());
  for (let t = Date.now(); Date.now() - t < 15000;) { if ((await benchSaved(await readWs(env, 'CoSpi', BENCH))).links.length === 1) break; await new Promise((r) => setTimeout(r, 100)); }
  assert.deepEqual((await benchSaved(await readWs(env, 'CoSpi', BENCH))).links, [{ id: 'c1', kind: 'spi', a: 'uno.SPI', b: 'fpga.spi1' }]);
  // Check Bench: the three 5 V warnings, and its miso's
  await page.eval((f) => import('/js/bench-open.js').then((m) => m.checkBench(f)), BENCH);
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((l) => l.textContent.trim().startsWith('Process "Check Bench" completed')), [], { what: 'Check Bench' });
  assert.deepEqual(await checkRun(page), ['Started : "Check Bench" of bench.circ.json.', `WARNING: ${W5('D13', 'sck', 'B2')}`, `WARNING: ${W5('D11', 'mosi', 'A3')}`, `WARNING: ${LOW}`, `WARNING: ${W5('D10', 'ss', 'B5')}`, 'Process "Check Bench" completed successfully with 4 warning(s)']);
  // Simulate Bench: in 100 ms 00, 01, 02 sent, each answered; its SPI wires in the link inspector
  await page.eval((f) => import('/js/bench-sim-open.js').then((m) => m.openSystemSimulation(f)), BENCH);
  await page.waitFor((d) => document.querySelector(`${d} .sys-sim-doc .sys-run-for`), [SIM], { what: 'the simulation view' });
  await page.click(`${SIM} .sys-run-for`);
  await page.waitFor((id) => { const s = window.SilinxApp.findDoc(id)?.sim?.state(); return s && !s.running && s.now >= 100e9; }, [`syssim:${BENCH}`], { what: '100 ms run', timeout: 60000 });
  const s = await page.eval((id) => window.SilinxApp.findDoc(id).sim.state(), `syssim:${BENCH}`);
  assert.deepEqual(s.spi.map((x) => x.transfers.map((t) => [t.mosi, t.miso])), [[[0, 0], [1, 1], [2, 2]]]);
  assert.deepEqual(await page.eval((d) => [...document.querySelectorAll(`${d} .sys-wire`)].map((w) => w.dataset.wire), SIM), ['c1_sck', 'c1_mosi', 'c1_ss', 'c1_miso']);
  assert.deepEqual([s.warnings, s.errors], [[], []]);
  // in Portuguese: the cable's Properties
  await page.eval((f) => window.SilinxApp.openFile(f), BENCH);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-canvas`), [CED], { what: 'the bench again' });
  await page.eval(() => window.Silinx.active.circuitEditor.select({ kind: 'cable', id: 'c1' }));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection h3`)?.textContent === 'Cable c1', [CED], { what: 'its Properties' });
  assert.deepEqual(await page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-selection .asm-field`)].map((f) => { const i = f.querySelector('input'); return [f.querySelector('span').textContent, i.type === 'checkbox' ? i.checked : i.value]; }), CED),
    [['Carries', 'SPI · mode 0 · 125 kHz'], ['From', 'uno.SPI'], ['To', 'fpga.spi1'], ['Level shifter', false]]);
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await page.waitFor((ed) => [...document.querySelectorAll(`${ed} .circ-selection .asm-field span`)].map((x) => x.textContent).join() === 'Leva,De,Para,Conversor de nível', [CED], { what: 'Portuguese' });
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 180000 });
