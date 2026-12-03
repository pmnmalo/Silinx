// UI (#5214): an I²C link on a multi-device project's bench, in the i2c-avr example's project. The Uno's I²C (its board's Wire:
// SCL A5, SDA A4) and the FPGA's (its i2c_leds module's scl and sda, its SDA an inout port), in the project's System
// document of before, moved onto its bench when it opens (#6477); the Circuit editor's Cable tool joins them: saved as the
// format has it, Check Bench's two 5 V warnings in the console; Simulate Bench runs it: the Uno's counts written, the
// FPGA's switches read back, the I²C transfers in the run's report and its three wires. The cable's Properties in
// Portuguese. (The interfaces' ports found by their names and their Properties were the System editor's, gone.)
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
const BENCH = 'bench/bench.circ.json';
// the example's System with no I²C link yet: the Uno, the FPGA node on i2c_leds with its pins, their I²C interfaces (as
// the System editor's + I²C made them)
const SYS = JSON.stringify({ format: 'silinx-system', version: 2, name: 'i2c_avr', nodes: [
  { id: 'uno', kind: 'mcu', board: 'arduino-uno', firmware: 'uno/i2c.hex', interfaces: [{ name: 'Wire', kind: 'i2c', hz: 100000 }], x: 0, y: 0 },
  { id: 'fpga', kind: 'fpga', module: 'i2c_leds', board: 'basys2', variant: '250', pins: { clk: 'B8', scl: 'B2', sda: 'A3' }, interfaces: [{ name: 'i2c1', kind: 'i2c', scl: 'scl', sda: 'sda', hz: 100000 }], x: 320, y: 0 },
], links: [] }, null, 2);
const W5 = (pin, port, loc) => `c1: uno's ${pin}, a 5 V output, drives fpga's ${port} (pin ${loc}), a 3.3 V input of the FPGA (LVCMOS33): a level shifter or a divider on the real boards`;
// the console's lines of the last Check Bench
const checkRun = (page) => page.eval(() => { const ls = [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent.trim()).filter(Boolean); return ls.slice(ls.lastIndexOf('Started : "Check Bench" of bench.circ.json.')); });
const model = (page) => page.eval(() => window.Silinx.active.circuitEditor.getModel());
const partOf = (page, label) => page.eval((l) => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.label === l).id, label);
// a pointer press on a part of the canvas (the Cable tool's click), its menu, a choice in it
const pressPart = (page, id) => page.eval((ed, i) => { const g = document.querySelector(`${ed} .circ-canvas [data-id="${i}"]`), r = g.getBoundingClientRect(); g.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 })); }, CED, id);
const menu = (page) => page.waitFor(() => { const m = document.querySelector('body > .menu-popup'); return m && [...m.querySelectorAll('.mi')].map((x) => [x.textContent.trim(), x.classList.contains('disabled')]); }, [], { what: 'the menu' });
const choose = (page, label) => page.eval((l) => [...document.querySelectorAll('body > .menu-popup .mi')].find((x) => x.textContent.trim() === l).click(), label);

uiTest('#5214 an I²C link: the Uno\'s Wire and the FPGA\'s I²C joined by the Cable tool, saved, its 5 V warnings; Simulate Bench: the counts written, the switches read; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'CoI2c', template: 'i2c-avr', files: { 'i2c_avr.sys.json': SYS } });
  await page.setViewport(1440, 900);
  await page.openProject('CoI2c');
  await page.eval((f) => window.SilinxApp.openFile(f), BENCH);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-cable-tool`) && !document.querySelector(`${ed} .circ-cable-tool`).hidden, [CED], { what: 'the bench in the Circuit editor' });
  await page.eval(() => window.Silinx.active.circuitEditor.fit());
  assert.equal('cables' in await model(page), false);
  // the Cable tool: the Uno's I²C, then the FPGA's
  await page.click(`${CED} .circ-cable-tool`);
  await pressPart(page, await partOf(page, 'uno'));
  assert.deepEqual(await menu(page), [['Wire (I2C)', false]]);
  await choose(page, 'Wire (I2C)');
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((l) => /Cable: from uno\.Wire; now click the other board$/.test(l.textContent)), [], { what: 'its first end' });
  await pressPart(page, await partOf(page, 'fpga'));
  assert.deepEqual(await menu(page), [['i2c1 (I2C)', false]]);
  await choose(page, 'i2c1 (I2C)');
  await page.waitFor(() => (window.Silinx.active.circuitEditor.getModel().cables ?? []).length === 1, [], { what: 'the I²C cable' });
  assert.deepEqual((await model(page)).cables, [{ id: 'c1', a: 'uno.Wire', b: 'fpga.i2c1' }]);
  // (saved, as the format has it)
  await page.eval(() => window.SilinxApp.saveAll());
  for (let t = Date.now(); Date.now() - t < 15000;) { if ((await benchSaved(await readWs(env, 'CoI2c', BENCH))).links.length === 1) break; await new Promise((r) => setTimeout(r, 100)); }
  assert.deepEqual((await benchSaved(await readWs(env, 'CoI2c', BENCH))).links, [{ id: 'c1', kind: 'i2c', a: 'uno.Wire', b: 'fpga.i2c1' }]);
  // Check Bench: the two 5 V warnings
  await page.eval((f) => import('/js/system-open.js').then((m) => m.checkBench(f)), BENCH);
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((l) => l.textContent.trim().startsWith('Process "Check Bench" completed')), [], { what: 'Check Bench' });
  assert.deepEqual(await checkRun(page), ['Started : "Check Bench" of bench.circ.json.', `WARNING: ${W5('A5', 'scl', 'B2')}`, `WARNING: ${W5('A4', 'sda', 'A3')}`, 'Process "Check Bench" completed successfully with 2 warning(s)']);
  // Simulate Bench: in 100 ms the counts 00, 01, 02 written, the switches (00) read after each; its three wires in the link inspector
  await page.eval((f) => import('/js/system-sim-open.js').then((m) => m.openSystemSimulation(f)), BENCH);
  await page.waitFor((d) => document.querySelector(`${d} .sys-sim-doc .sys-run-for`), [SIM], { what: 'the simulation view' });
  await page.click(`${SIM} .sys-run-for`);
  await page.waitFor((id) => { const s = window.SilinxApp.findDoc(id)?.sim?.state(); return s && !s.running && s.now >= 100e9; }, [`syssim:${BENCH}`], { what: '100 ms run', timeout: 60000 });
  const s = await page.eval((id) => window.SilinxApp.findDoc(id).sim.state(), `syssim:${BENCH}`);
  assert.deepEqual(s.i2c.map((x) => x.transfers.map((t) => [t.read ? 'R' : 'W', t.addr, t.data.map((d) => d.byte)])), [[['W', 0x42, [0]], ['R', 0x42, [0]], ['W', 0x42, [1]], ['R', 0x42, [0]], ['W', 0x42, [2]], ['R', 0x42, [0]]]]);
  assert.deepEqual(await page.eval((d) => [...document.querySelectorAll(`${d} .sys-wire`)].map((w) => w.dataset.wire), SIM), ['c1_scl', 'c1_sda', 'c1_sda_back']);
  assert.deepEqual([s.warnings, s.errors], [[], []]);
  // in Portuguese: the cable's Properties
  await page.eval((f) => window.SilinxApp.openFile(f), BENCH);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-canvas`), [CED], { what: 'the bench again' });
  await page.eval(() => window.Silinx.active.circuitEditor.select({ kind: 'cable', id: 'c1' }));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection h3`)?.textContent === 'Cable c1', [CED], { what: 'its Properties' });
  assert.deepEqual(await page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-selection .asm-field`)].map((f) => [f.querySelector('span').textContent, f.querySelector('input').value]), CED),
    [['Carries', 'I²C · 100 kHz'], ['From', 'uno.Wire'], ['To', 'fpga.i2c1']]);
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await page.waitFor((ed) => [...document.querySelectorAll(`${ed} .circ-selection .asm-field span`)].map((x) => x.textContent).join() === 'Leva,De,Para', [CED], { what: 'Portuguese' });
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 180000 });
