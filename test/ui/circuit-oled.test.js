// UI (#5336): the graphic OLED 128×64 (SSD1306, I²C). A System: an Arduino Uno on its bench (the Uno, labelled uno, the
// OLED on its A5 and A4, a pull-up on each line; the project's System document of before moved onto it when it opens,
// #6477), the Uno's firmware writing to the OLED over its TWI; the bench's own Try it (on its drawing since #8372): the
// OLED's pixels lit as the Uno writes them, no warnings. The bench in the Circuit editor (its parts view): the OLED's row in the Parts panel's
// Outputs, drawn dark (not simulated), its Part info; Check with no warnings; Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { tryBenchItself } from './try-device.js';
import { oldSystemProject } from './old-system.js';
import { PARTS } from '../../core/circuit-parts.js';
import { avrAssemble, intelHex } from '../avr-asm.mjs';

let env;

before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const D = '.doc:not([hidden])', BAR = `${D} .try-panel`;
const CED = '.doc:not([hidden]) .circuit-editor';
const uno = (name) => { const q = PARTS['arduino-uno'].pins.find((x) => x.name === name); return [q.dx, q.dy]; };
const CIRC = { format: 'silinx-circuit', version: 1, name: 'bench', lang: 'vhdl',
  parts: [{ id: 'A1', type: 'arduino-uno', x: 0, y: 0, label: 'uno' }, { id: 'OLED1', type: 'oled-ssd1306', x: 30, y: 25 },
    { id: 'R1', type: 'pull-up', x: 36, y: 22 }, { id: 'R2', type: 'pull-up', x: 38, y: 22 }],
  wires: [{ id: 'c', points: [uno('A5'), [32, 25]], color: 'yellow' }, { id: 'd', points: [uno('A4'), [33, 25]], color: 'green' }, { id: 'v', points: [uno('5V'), [31, 25]], color: 'red' },
    { id: 'g', points: [uno('GND'), [30, 25]], color: 'black' }, { id: 'wr1', points: [[36, 22], [32, 25]], color: 'red' }, { id: 'wr2', points: [[38, 22], [33, 25]], color: 'red' }] };
// the Uno: its TWI at 100 kHz writing the OLED's init (charge pump, display on, A1, C8, horizontal mode), then 0xFF, 0x81,
// 0x3C (14 pixels at the top left); each byte written and TWINT waited for
const send = (bytes) => ['ldi r16, 0xa4', 'rcall go', ...bytes.flatMap((b) => [`ldi r16, ${b}`, 'sts 0xbb, r16', 'ldi r16, 0x84', 'rcall go']), 'ldi r16, 0x94', 'sts 0xbc, r16', 'rcall pause'];
const PROG = ['ldi r16, 72', 'sts 0xb8, r16', ...send([0x78, 0x00, 0x8d, 0x14, 0xaf, 0xa1, 0xc8, 0x20, 0x00]), ...send([0x78, 0x40, 0xff, 0x81, 0x3c]), 'end:', 'rjmp end',
  'go:', 'sts 0xbc, r16', 'wait:', 'lds r18, 0xbc', 'sbrs r18, 7', 'rjmp wait', 'ret', 'pause:', 'ldi r22, 250', 'p1:', 'dec r22', 'brne p1', 'ret'];
const BENCH = 'bench.circ.json';
const SYS = JSON.stringify({ format: 'silinx-system', version: 2, name: 'oled', nodes: [
  { id: 'uno', kind: 'mcu', board: 'arduino-uno', firmware: 'fw/oled.hex', interfaces: [], x: 0, y: 0 },
  { id: 'bench', kind: 'circuit', circuit: 'bench.circ.json', interfaces: [], x: 300, y: 0 }], links: [] }, null, 2);

uiTest('#5336 a graphic OLED: an Arduino writing to it over I²C in the whole bench\'s Try it (#8051), its pixels lit; its row, Part info, Check; Portuguese', E, async (page) => {
  // (its bench written once it is a System: an FPGA project's bench holding the Uno alone, opened, would be a single
  // device's, its files moved into the Uno's folder, #7013)
  await makeProject(env, { name: 'CoOled', template: 'uart-fpga', files: { 'oled.sys.json': SYS, 'fw/oled.hex': intelHex(avrAssemble(PROG)) } });
  oldSystemProject(env, 'CoOled');   // (a multi-device project of before format 6, its System migrated onto its bench, #7925)
  await env.server.api('PUT', `/api/projects/CoOled/file?path=${encodeURIComponent(BENCH)}`, JSON.stringify(CIRC, null, 2));
  await page.setViewport(1440, 900);
  await page.openProject('CoOled');
  await tryBenchItself(page);
  // (no "dark before the run": Try it runs as soon as it is ready, #5619)
  await page.waitFor((b) => document.querySelector(`${b} .sysemu-run`)?.textContent === '⏸ Pause', [BAR], { what: 'running once ready (#5619)', timeout: 60000 });
  await page.waitFor((d) => document.querySelector(`${d} [data-id=OLED1] .circ-oled-px`), [D], { what: 'its pixels lit', timeout: 60000 });
  // (its path, a run of lit pixels each: rows 0 and 7 one run of 2, rows 1 and 6 one pixel, rows 2..5 two runs: 14 pixels)
  const px = await page.eval((d) => document.querySelector(`${d} [data-id=OLED1] .circ-oled-px`).getAttribute('d'), D);
  assert.equal((px.match(/M/g) || []).length, 12);
  assert.equal(Math.round([...px.matchAll(/h([\d.]+)v/g)].reduce((n, m) => n + +m[1], 0) / 1.2), 14, '14 pixels lit');
  await page.click(`${BAR} .sysemu-run`);
  assert.deepEqual((await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent))).filter((l) => /^(WARNING|ERROR)/.test(l)), []);
  await page.click(`${D} .circ-sim-btn`);   // (Try it ended: the drawing as edited)
  await page.waitFor(() => !window.Silinx.active.circuitEditor.simulating(), [], { what: 'Try it ended' });
  // the bench in its editor, its parts view: its row, dark, its Part info; Check
  await page.eval((f) => window.SilinxApp.openFile(f), BENCH);
  // (its parts view: a bench of one Uno and its OLED drawn as its parts at once, format 6, #7925; as its components, left)
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-canvas`), [CED], { what: 'the bench open' });
  if (await page.eval((ed) => !!document.querySelector(`${ed} .circ-comp-btn.active`), CED)) await page.click(`${CED} .circ-comp-btn`);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-canvas [data-id=OLED1] .circ-oled-body`), [CED], { what: 'the circuit editor' });
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .circ-lib-part[data-part="oled-ssd1306"]`)?.dataset.group, CED), 'Outputs');
  assert.equal(await page.eval((ed) => !!document.querySelector(`${ed} .circ-canvas [data-id=OLED1] .circ-oled-px`), CED), false);
  await page.click(`${CED} .circ-check`);
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((l) => /^Process "Check Circuit" completed successfully$/.test(l.textContent)), [], { what: 'Check' });
  await page.eval(() => window.Silinx.active.circuitEditor.select({ kind: 'part', id: 'OLED1' }));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection .circ-info`), [CED], { what: 'OLED1 selected' });
  const about = () => page.eval((ed) => document.querySelector(`${ed} .circ-selection .circ-info .circ-note`).textContent, CED);
  assert.match(await about(), /^128 × 64 pixels, its SSD1306 controller simulated on I²C at 0x3C/);
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  await page.waitFor((ed) => /^128 × 64 píxeis/.test(document.querySelector(`${ed} .circ-selection .circ-info .circ-note`)?.textContent || ''), [CED], { what: 'Portuguese' });
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .circ-selection h3`).textContent, CED), 'OLED1: OLED gráfico 128×64 (SSD1306, I²C)');
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  assert.deepEqual((await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent))).filter((l) => /^(WARNING|ERROR)/.test(l)), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
}, { timeout: 180000 });
