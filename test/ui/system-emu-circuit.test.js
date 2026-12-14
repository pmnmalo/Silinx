// UI (#5322): a circuit node in the System Emulator. A multi-device project (the uart example's module on its Basys2, its
// btn on JB1 and its led<0> on JB3; a serial terminal; a circuit, the Basys2's JB1 driven by a logic switch S1, its JB3
// lighting the LED D2, in bench.circ.json: its System document migrated onto that bench, the terminal's part T1
// added): the whole bench's Try it (its own, on its drawing since #8372) runs the circuit with the board; a line typed on the
// terminal T1 echoed; S1 clicked presses the FPGA's button (its message on T1), the LED D2 lit as LD0; the console's lines,
// no warnings. Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { tryBenchItself, clickBenchPart, benchLeds } from './try-device.js';
import { oldSystemProject } from './old-system.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const D = '.doc:not([hidden])', BAR = `${D} .try-panel`;
const BENCH = { format: 'silinx-circuit', version: 1, name: 'bench', lang: 'vhdl',
  parts: [{ id: 'F1', type: 'fpga-basys2', x: 0, y: 30, label: 'fpga' }, { id: 'S1', type: 'logic-switch', x: 8, y: 25 }, { id: 'D2', type: 'led', x: 12, y: 26, color: 'green' }],
  wires: [{ id: 'w1', points: [[8, 25], [9, 30]], color: 'blue' }, { id: 'w5', points: [[11, 30], [12, 26]], color: 'blue' }, { id: 'w6', points: [[13, 26], [4, 30]], color: 'black' }] };
const SYS = JSON.stringify({ format: 'silinx-system', version: 2, name: 'emu', nodes: [
  { id: 'fpga', kind: 'fpga', module: 'uart', board: 'basys2', variant: '250', pins: { clk: 'B8', rx: 'J3', tx: 'A3', 'btn<0>': 'C6', 'led<0>': 'C5' }, interfaces: [{ name: 'uart', kind: 'uart', tx: 'tx', rx: 'rx', baud: 9600, frame: '8N1' }], x: 300, y: 0 },
  { id: 'term', kind: 'terminal', interfaces: [{ name: 'serial', kind: 'uart', baud: 9600, frame: '8N1' }], x: 0, y: 0 },
  { id: 'bench', kind: 'circuit', circuit: 'bench.circ.json', interfaces: [], x: 300, y: 200 },
], links: [{ id: 'console', kind: 'uart', a: 'term.serial', b: 'fpga.uart' }] }, null, 2);
uiTest('#5322 Try it: a circuit with the board on the bench, a line typed on its terminal, its switch clicked presses the FPGA\'s button, its LED lit as LD0; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'CoEmuCirc', template: 'uart-fpga', files: { 'emu.sys.json': SYS, 'bench.circ.json': JSON.stringify(BENCH, null, 2) } });
  oldSystemProject(env, 'CoEmuCirc');   // (a multi-device project of before format 6, its System migrated onto its bench, #7925)
  await page.openProject('CoEmuCirc');
  await tryBenchItself(page);
  // the circuit with the board on the bench's drawing: the Basys2, the switch, the LED, the terminal
  assert.deepEqual(await page.eval((d) => window.Silinx.active.circuitEditor.getModel().parts.map((p) => p.id).filter((id) => document.querySelector(`${d} .circ-canvas [data-id="${id}"]`)), D), ['F1', 'S1', 'D2', 'T1']);
  await page.waitFor((b) => document.querySelector(`${b} .sysemu-run`)?.textContent === '⏸ Pause', [BAR], { what: 'running once ready (#5619)', timeout: 60000 });
  // a line typed on T1 (its screen clicked, the line over it): echoed
  await page.click(`${D} [data-id=T1] [data-input=term]`);
  await page.waitFor(() => document.activeElement?.classList.contains('circ-term-line'), [], { what: 'T1\'s line open' });
  await page.type('A');
  await page.key('Enter');
  await page.waitFor(() => window.Silinx.active.circuitEditor.sim().boards().T1?.text === 'A\n', [], { what: 'the echo', timeout: 60000 });
  await page.waitFor((d) => [...document.querySelectorAll(`${d} [data-id=T1] .circ-term-text`)].some((t) => t.textContent === 'A'), [D], { what: 'the echo on T1\'s screen' });
  // S1 clicked: on, the FPGA's button held, its message
  await clickBenchPart(page, 'S1');
  await page.waitFor(() => /Hello from Silinx!/.test(window.Silinx.active.circuitEditor.sim().boards().T1?.text ?? ''), [], { what: 'the FPGA\'s message', timeout: 60000 });
  await page.waitFor((d) => document.querySelector(`${d} [data-id=S1] .circ-sw-knob.on`), [D], { what: 'S1 drawn on' });
  // (D2 as LD0: the last byte's bit 0, drawn so)
  await new Promise((r) => setTimeout(r, 500));
  await page.click(`${BAR} .sysemu-run`);
  await page.waitFor((b) => /Run/.test(document.querySelector(`${b} .sysemu-run`).textContent), [BAR], { what: 'paused' });
  const lit = await page.eval((d) => !!document.querySelector(`${d} [data-id=D2] .circ-led.lit`), D);
  assert.equal(lit, (await benchLeds(page, 'fpga'))[0] === 1, 'D2 as LD0');
  const lines = await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent.trim()));
  assert.ok(lines.includes('Try it: bench: fpga, term, bench ready, 2 board(s).'), lines.join('\n'));
  assert.deepEqual(lines.filter((l) => /^(WARNING|ERROR)/.test(l)), []);
  // in Portuguese: Try it's labels, the circuit's ids as they are
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor((b) => document.querySelector(`${b} .sysemu-run`)?.textContent === '▶ Executar', [BAR], { what: 'Portuguese' });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
});
