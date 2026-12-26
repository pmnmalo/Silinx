// UI (#6753, #6760: the GateMate's): the + VGA boards in the circuit, each its base board as the Board Emulator draws it with its VGA module
// (Digilent's PmodVGA on the iCEBreaker, a VGA board on the others' headers) over the header pins it covers: those not
// the part's, its other pins on the drawing's; Check says each joins nothing; Part info in both languages. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { partsView } from './bench-view.js';
import { newCircuit } from '../../core/circuit.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';
const CIRC = { ...newCircuit('vg'), parts: [{ id: 'F1', type: 'fpga-tangnano9k-vga', x: 5, y: 45 }, { id: 'F2', type: 'fpga-icebreaker-vga', x: 5, y: 5 },
  { id: 'F3', type: 'fpga-ulx3s-vga', x: 45, y: 5 }, { id: 'F4', type: 'fpga-step-mxo2-vga', x: 5, y: 30 }, { id: 'F5', type: 'fpga-machxo3-sk-vga', x: 60, y: 55 },
  { id: 'F6', type: 'fpga-gatemate-evb-vga', x: 100, y: 5 }], wires: [] };
const warnings = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR)/.test(l)));
// a board's VGA module: its name; its pins: how many, those under the module, those with no pad of the drawing under them
const look = (page, id) => page.eval((ed, pid) => {
  const g = document.querySelector(`${ed} [data-id=${pid}]`), vga = g.querySelector('.circ-vga'), box = vga.querySelector('.circ-vga-board').getBoundingClientRect();
  const mid = (e) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width, r.height]; };
  const pins = [...g.querySelectorAll('.circ-pin:not(.circ-io-pin)')].map(mid);   // (its headers': its own I/O's, #8931, are not on pads)
  const pitch = pins.length ? pins[0][2] / 6 * 20 : 0;
  const pads = [...g.querySelectorAll('.circ-board-art circle, .circ-board-art rect')].map(mid).filter(([, , w, h]) => w < pitch * 0.8 && h < pitch * 0.8);
  return [vga.querySelector('text').textContent, pins.length, pins.filter(([x, y]) => x > box.left && x < box.right && y > box.top && y < box.bottom).length,
    pins.filter(([x, y]) => !pads.some(([a, b]) => Math.abs(a - x) < 1 && Math.abs(b - y) < 1)).length];
}, ED, id);

uiTest('#6753 Circuit editor: the + VGA boards, their base board drawn with their VGA module over the pins it covers; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'CircVga', top: '', files: { 'bench.circ.json': JSON.stringify(CIRC, null, 2) } });
  await page.setViewport(1440, 900);
  await page.openProject('CircVga');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await partsView(page);   // (several boards: a multi-device project's bench, format 6, #7925)
  await page.waitFor((ed) => document.querySelectorAll(`${ed} .circ-canvas .circ-board-art`).length === 6, [ED], { what: 'the boards drawn' });
  await page.eval(() => window.Silinx.active.circuitEditor.fit());
  await page.screenshot(`${env.shotDir}/circuit-board-look-vga.png`);
  const said = ['F1 (Sipeed Tang Nano 9K + VGA)', 'F2 (1BitSquared iCEBreaker + PmodVGA)', 'F3 (Radiona ULX3S + VGA)', 'F4 (STEP-MXO2 V1.1 + VGA)', 'F5 (Lattice MachXO3LF Starter Kit + VGA)', 'F6 (Cologne Chip GateMate FPGA Evaluation Board + VGA)'].map((b) => `WARNING: ${b} joins nothing`);
  await page.click(`${ED} .circ-check`);
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((l) => /F6 \(Cologne Chip GateMate FPGA Evaluation Board \+ VGA\) joins nothing/.test(l.textContent)), [], { what: 'the Check' });
  assert.deepEqual(await warnings(page), said);
  // (each its module; its pins its base's but those under it, each on the drawing's; F3's and F5's 3V3 and GND beside it, 8 each, #10771; F3's whole J2, 39, #10726)
  assert.deepEqual([await look(page, 'F1'), await look(page, 'F2'), await look(page, 'F3'), await look(page, 'F4'), await look(page, 'F5'), await look(page, 'F6')],
    [['VGA', 38, 0, 0], ['PmodVGA', 0, 0, 0], ['VGA', 59, 0, 0], ['VGA', 30, 0, 0], ['VGA', 32, 0, 0], ['VGA', 0, 0, 0]]);
  // its Part info, in English and in Portuguese
  await page.eval(() => window.Silinx.active.circuitEditor.select({ kind: 'part', id: 'F1' }));
  const info = () => page.eval((ed) => document.querySelector(`${ed} .circ-selection .circ-info .circ-note`)?.textContent, ED);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection .circ-info .circ-note`), [ED], { what: 'the Part info' });
  assert.equal(await info(), "Its VGA board over J7_1…J7_10 (its 3/3/2 bits of colour and its syncs); its other J7 and J6 pins (each its FPGA's pin) are its design's: its 5V, 3V3 and GND power the breadboard; its design drives the others when the bench is tried (Try it).");
  try {
    await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
    await page.waitFor((ed) => /^A sua placa VGA/.test(document.querySelector(`${ed} .circ-selection .circ-info .circ-note`)?.textContent), [ED], { what: 'Portuguese' });
    assert.equal(await info(), 'A sua placa VGA sobre J7_1…J7_10 (os 3/3/2 bits de cor e os sincronismos); os outros pinos dos seus J7 e J6 (cada um com o pino da FPGA) são do seu projeto: os seus 5V, 3V3 e GND alimentam a placa de ensaio; o seu projeto comanda os outros quando a bancada é experimentada (Experimentar).');
    // (the module's name is data: as it is)
    assert.equal((await look(page, 'F2'))[0], 'PmodVGA');
  } finally {
    await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 180000 });
