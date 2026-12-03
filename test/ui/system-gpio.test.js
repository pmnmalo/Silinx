// UI (#5213): a GPIO link on a multi-device project's bench. The FPGA node (the uart module on its Basys2) has a GPIO interface
// on its BTN0 port, the Arduino Uno one on its D2 (the project's System document of before, moved onto its bench when it
// opens, #6477); the Circuit editor's Cable tool joins them: saved as the format has it, Check Bench's warning (the Uno's
// 5 V output on the FPGA's 3.3 V input) in the console; Simulate Bench runs it: the Uno's program holds D2 high, the
// FPGA's debouncer sees BTN0 pressed and sends its message to the serial terminal, the link inspector the wire's
// changes. The cable's Properties in Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';
import { benchSaved } from './system-helpers.js';
import { avrAssemble, intelHex } from '../avr-asm.mjs';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const CED = '.doc:not([hidden]) .circuit-editor';
const SIM = '.doc:not([hidden])';
const BENCH = 'bench/bench.circ.json';
// (the GPIO interfaces as the System editor's + GPIO made them, their pins and direction set; no GPIO link yet)
const SYS = JSON.stringify({ format: 'silinx-system', version: 2, name: 'g', nodes: [
  { id: 'fpga', kind: 'fpga', module: 'uart', board: 'basys2', variant: '250', pins: { clk: 'B8', rx: 'J3', tx: 'A3', 'btn<0>': 'G12' }, interfaces: [{ name: 'uart', kind: 'uart', tx: 'tx', rx: 'rx', baud: 9600, frame: '8N1' }, { name: 'gpio1', kind: 'gpio', pins: ['btn'], dir: 'in' }], x: 300, y: 0 },
  { id: 'uno', kind: 'mcu', board: 'arduino-uno', firmware: 'fw/p.hex', interfaces: [{ name: 'Serial', kind: 'uart', baud: 9600, frame: '8N1' }, { name: 'gpio1', kind: 'gpio', pins: ['D2'], dir: 'out' }], x: 0, y: 0 },
  { id: 'term', kind: 'terminal', interfaces: [{ name: 'serial', kind: 'uart', baud: 9600, frame: '8N1' }], x: 300, y: 260 },
], links: [{ id: 'console', kind: 'uart', a: 'term.serial', b: 'fpga.uart' }] }, null, 2);
const PROG = ['ldi r16, 0x04', 'out 0x0a, r16', 'out 0x0b, r16', 'loop:', 'rjmp loop'];   // D2 an output, high
const W5 = "c1: uno's D2, a 5 V output, drives fpga's btn (pin G12), a 3.3 V input of the FPGA (LVCMOS33): a level shifter or a divider on the real boards";
// the console's lines of the last Check Bench
const checkRun = (page) => page.eval(() => { const ls = [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent.trim()).filter(Boolean); return ls.slice(ls.lastIndexOf('Started : "Check Bench" of bench.circ.json.')); });
const model = (page) => page.eval(() => window.Silinx.active.circuitEditor.getModel());
const partOf = (page, label) => page.eval((l) => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.label === l).id, label);
// a pointer press on a part of the canvas (the Cable tool's click), its menu, a choice in it
const pressPart = (page, id) => page.eval((ed, i) => { const g = document.querySelector(`${ed} .circ-canvas [data-id="${i}"]`), r = g.getBoundingClientRect(); g.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 })); }, CED, id);
const menu = (page) => page.waitFor(() => { const m = document.querySelector('body > .menu-popup'); return m && [...m.querySelectorAll('.mi')].map((x) => [x.textContent.trim(), x.classList.contains('disabled')]); }, [], { what: 'the menu' });
const choose = (page, label) => page.eval((l) => [...document.querySelectorAll('body > .menu-popup .mi')].find((x) => x.textContent.trim() === l).click(), label);

uiTest('#5213 a GPIO link: the Uno\'s D2 and the FPGA\'s BTN0 joined by the Cable tool, saved, its 5 V warning; Simulate Bench: D2 presses BTN0, the message in the terminal; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'CoGpio', template: 'uart-fpga', files: { 'g.sys.json': SYS, 'fw/p.hex': intelHex(avrAssemble(PROG)) } });
  const pj = await env.server.api('GET', '/api/projects/CoGpio');
  delete pj.fileTree;
  await env.server.api('PUT', '/api/projects/CoGpio', { ...pj, profile: 'system', board: null, constraints: null, top: null });
  await page.setViewport(1440, 900);
  await page.openProject('CoGpio');
  await page.eval((f) => window.SilinxApp.openFile(f), BENCH);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-cable-tool`) && !document.querySelector(`${ed} .circ-cable-tool`).hidden, [CED], { what: 'the bench in the Circuit editor' });
  await page.eval(() => window.Silinx.active.circuitEditor.fit());
  // the Cable tool: the Uno's GPIO, then the FPGA's (the UARTs not of its kind)
  await page.click(`${CED} .circ-cable-tool`);
  // (its component view drawn, its module loaded: the tool chosen meanwhile kept, #6676)
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-comp-group .active`) && document.querySelector(`${ed} .circ-canvas .circ-comp-box`), [CED], { what: 'the component view' });
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .circ-cable-tool`).classList.contains('active'), CED), true, 'the Cable tool still chosen');
  await pressPart(page, await partOf(page, 'uno'));
  assert.deepEqual(await menu(page), [['Serial (UART)', false], ['gpio1 (GPIO)', false]]);
  await choose(page, 'gpio1 (GPIO)');
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((l) => /Cable: from uno\.gpio1; now click the other board$/.test(l.textContent)), [], { what: 'its first end' });
  await pressPart(page, await partOf(page, 'fpga'));
  assert.deepEqual(await menu(page), [['uart (UART)', true], ['gpio1 (GPIO)', false]]);
  await choose(page, 'gpio1 (GPIO)');
  await page.waitFor(() => (window.Silinx.active.circuitEditor.getModel().cables ?? []).length === 2, [], { what: 'the GPIO cable' });
  assert.deepEqual((await model(page)).cables, [{ id: 'console', a: 'term.serial', b: 'fpga.uart' }, { id: 'c1', a: 'uno.gpio1', b: 'fpga.gpio1' }]);
  // (saved, as the format has it)
  await page.eval(() => window.SilinxApp.saveAll());
  for (let t = Date.now(); Date.now() - t < 15000;) { if ((await benchSaved(await readWs(env, 'CoGpio', BENCH))).links.length === 2) break; await new Promise((r) => setTimeout(r, 100)); }
  assert.deepEqual((await benchSaved(await readWs(env, 'CoGpio', BENCH))).links, [{ id: 'console', kind: 'uart', a: 'term.serial', b: 'fpga.uart' }, { id: 'c1', kind: 'gpio', a: 'uno.gpio1', b: 'fpga.gpio1' }]);
  // Check Bench: the 5 V warning, alone
  await page.eval((f) => import('/js/system-open.js').then((m) => m.checkBench(f)), BENCH);
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((l) => l.textContent.trim().startsWith('Process "Check Bench" completed')), [], { what: 'Check Bench' });
  assert.deepEqual(await checkRun(page), ['Started : "Check Bench" of bench.circ.json.', `WARNING: ${W5}`, 'Process "Check Bench" completed successfully with 1 warning(s)']);
  // Simulate Bench: D2 high presses BTN0, the FPGA's message to the terminal; the wire in the link inspector
  await page.eval((f) => import('/js/system-sim-open.js').then((m) => m.openSystemSimulation(f)), BENCH);
  await page.waitFor((d) => document.querySelector(`${d} .sys-sim-doc .sys-run-for`), [SIM], { what: 'the simulation view' });
  await page.click(`${SIM} .sys-run-for`);
  await page.waitFor((id) => { const s = window.SilinxApp.findDoc(id)?.sim?.state(); return s && !s.running && s.now >= 100e9; }, [`syssim:${BENCH}`], { what: '100 ms run', timeout: 60000 });
  const s = await page.eval((id) => window.SilinxApp.findDoc(id).sim.state(), `syssim:${BENCH}`);
  assert.equal(s.terminals.term, 'Hello from Silinx!\r\n');
  assert.deepEqual(s.traffic.filter((t) => t.kind === 'wire').map((t) => [t.wire, t.from, t.to, t.changes]), [['c1_uno', 'uno.D2', 'fpga.btn', 3]]);
  assert.match(await page.eval((d) => document.querySelector(`${d} .sys-wire[data-wire="c1_uno"] .sys-wire-cap`).textContent, SIM), /^c1_uno: uno\.D2 → fpga\.btn · 3 change\(s\)$/);
  // in Portuguese: the cable's Properties
  await page.eval((f) => window.SilinxApp.openFile(f), BENCH);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-canvas`), [CED], { what: 'the bench again' });
  await page.eval(() => window.Silinx.active.circuitEditor.select({ kind: 'cable', id: 'c1' }));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection h3`)?.textContent === 'Cable c1', [CED], { what: 'its Properties' });
  assert.deepEqual(await page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-selection .asm-field`)].map((f) => [f.querySelector('span').textContent, f.querySelector('input').value]), CED),
    [['Carries', 'GPIO · 1 wire'], ['From', 'uno.gpio1'], ['To', 'fpga.gpio1']]);
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await page.waitFor((ed) => [...document.querySelectorAll(`${ed} .circ-selection .asm-field span`)].map((x) => x.textContent).join() === 'Leva,De,Para', [CED], { what: 'Portuguese' });
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 180000 });
