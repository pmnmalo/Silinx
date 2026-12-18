// UI (#5347): the servo SG90. The Circuit editor: its row in the Parts panel's Outputs, placed from it, drawn with its
// arm at 90°; Check says its signal is driven by nothing; its Part info; Portuguese. Try it: bench: an Arduino Uno's
// Timer1 PWM on D9 (2 ms pulses every 20 ms) on a multi-device project's bench, the arm drawn moving to 135° in the System
// Emulator.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { tryBenchItself } from './try-device.js';
import { oldSystemProject } from './old-system.js';
import { newCircuit } from '../../core/circuit.js';
import { PARTS } from '../../core/circuit-parts.js';
import { avrAssemble, intelHex } from '../avr-asm.mjs';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';
const at = (page, x, y) => page.eval((ed, gx, gy) => {
  const m = document.querySelector(`${ed} .circ-world`).getScreenCTM();
  return { x: m.a * gx * 20 + m.e, y: m.d * gy * 20 + m.f };
}, ED, x, y);

uiTest('#5347 Circuit editor: a servo placed from the Parts panel\'s Outputs, its arm at 90°, Check, Part info; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'CircServo', start: 'circuit', top: '', files: { 'src/s.circ.json': JSON.stringify(newCircuit('s'), null, 2) } });
  await page.setViewport(1440, 900);
  await page.openProject('CircServo');
  await page.eval(() => window.SilinxApp.openFile('src/s.circ.json'));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-lib-part[data-part="servo-sg90"]`), [ED], { what: 'the Parts panel' });
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .circ-lib-part[data-part="servo-sg90"]`).dataset.group, ED), 'Outputs');
  await page.eval((ed) => document.querySelector(`${ed} .circ-lib-part[data-part="servo-sg90"]`).scrollIntoView({ block: 'center' }), ED);
  await page.click(`${ED} .circ-lib-part[data-part="servo-sg90"]`);
  await page.click(await at(page, 5, 2));
  await page.waitFor(() => window.Silinx.active.circuitEditor.getModel().parts.some((p) => p.type === 'servo-sg90'), [], { what: 'the servo placed' });
  await page.key('Escape');
  assert.deepEqual(await page.eval((ed) => { const g = document.querySelector(`${ed} [data-id=M1]`); return [g.querySelector('.circ-servo-arm').dataset.angle, g.querySelector('.circ-label').textContent]; }, ED), ['90', 'M1  90°']);
  await page.click(`${ED} .circ-check`);
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((l) => /^Process "Check Circuit" completed successfully with/.test(l.textContent)), [], { what: 'Check' });
  assert.deepEqual((await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent))).filter((l) => /^WARNING: M1/.test(l)), ['WARNING: M1 (Servo (SG90, PWM)) joins nothing']);
  // its Part info
  await page.click(await page.eval((ed) => { const r = document.querySelector(`${ed} [data-id=M1] .circ-servo-body`).getBoundingClientRect(); return { x: r.left + 12, y: r.top + 12 }; }, ED));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection .circ-info .circ-note`), [ED], { what: 'M1 selected' });
  assert.match(await page.eval((ed) => document.querySelector(`${ed} .circ-selection .circ-info .circ-note`).textContent, ED), /^Its arm at the angle its signal's pulses ask for/);
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  await page.waitFor((ed) => /^O seu braço/.test(document.querySelector(`${ed} .circ-selection .circ-info .circ-note`)?.textContent || ''), [ED], { what: 'Portuguese' });
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
}, { timeout: 180000 });

const D = '.doc:not([hidden])', BAR = `${D} .try-panel`;
const uno = (name) => { const q = PARTS['arduino-uno'].pins.find((x) => x.name === name); return [q.dx, q.dy]; };
const CIRC = { format: 'silinx-circuit', version: 1, name: 'bench', lang: 'vhdl', parts: [{ id: 'A1', type: 'arduino-uno', x: 0, y: 0, label: 'uno' }, { id: 'M1', type: 'servo-sg90', x: 30, y: 30 }],
  wires: [{ id: 'g', points: [uno('GND'), [30, 30]], color: 'black' }, { id: 'v', points: [uno('5V'), [31, 30]], color: 'red' }, { id: 's', points: [uno('D9'), [32, 30]], color: 'blue' }] };
const PROG = ['ldi r16, 0x9c', 'sts 0x87, r16', 'ldi r16, 0x3f', 'sts 0x86, r16', 'ldi r16, 0x0f', 'sts 0x89, r16', 'ldi r16, 0x9f', 'sts 0x88, r16',
  'ldi r16, 0x82', 'sts 0x80, r16', 'ldi r16, 0x1a', 'sts 0x81, r16', 'ldi r16, 0x02', 'out 0x04, r16', 'end:', 'rjmp end'];
const BENCH = 'bench.circ.json';
// (the project's System document of before, moved onto its bench when it opens, #6477)
const SYS = JSON.stringify({ format: 'silinx-system', version: 2, name: 'emu', nodes: [
  { id: 'uno', kind: 'mcu', board: 'arduino-uno', firmware: 'fw/servo.hex', interfaces: [], x: 0, y: 0 },
  { id: 'bench', kind: 'circuit', circuit: 'bench.circ.json', interfaces: [], x: 300, y: 0 }], links: [] }, null, 2);

uiTest('#5347 the bench\'s Try it: an Arduino\'s Timer1 PWM moving the bench\'s servo to 135°, its arm drawn', E, async (page) => {
  await makeProject(env, { name: 'CoServo', template: 'uart-fpga', files: { 'emu.sys.json': SYS, [BENCH]: JSON.stringify(CIRC, null, 2), 'fw/servo.hex': intelHex(avrAssemble(PROG)) } });
  oldSystemProject(env, 'CoServo');   // (a multi-device project of before format 6, its System migrated onto its bench, #7925)
  await page.openProject('CoServo');
  const from = await page.eval(() => document.querySelectorAll('#console-log .ln').length);
  await tryBenchItself(page);
  await page.waitFor((d) => document.querySelector(`${d} [data-id=M1] .circ-servo-arm`), [D], { what: 'the circuit', timeout: 60000 });
  await page.waitFor((b) => document.querySelector(`${b} .sysemu-run`)?.textContent === '⏸ Pause', [BAR], { what: 'running once ready (#5619)', timeout: 60000 });
  await page.waitFor((d) => document.querySelector(`${d} [data-id=M1] .circ-servo-arm`)?.dataset.angle === '135', [D], { what: 'the arm at 135°', timeout: 60000 });
  await page.click(`${BAR} .sysemu-run`);
  assert.equal(await page.eval((d) => document.querySelector(`${d} [data-id=M1] .circ-servo-arm`).dataset.angle, D), '135', 'still at 135° paused');
  assert.deepEqual((await page.eval((n) => [...document.querySelectorAll('#console-log .ln')].slice(n).map((l) => l.textContent), from)).filter((l) => /^(WARNING|ERROR)/.test(l)), [], 'Try it\'s lines: no warnings');
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
}, { timeout: 180000 });
