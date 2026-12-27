// UI (#6612): the Mimas V2 and the Cmod S6 in the circuit, drawn as the Board Emulator draws them (their PCB, their headers
// and DIP pins, their LEDs, switches, buttons and digits where it puts them; loaded when first drawn), the Mimas V2 with no
// header pins (its description does not place them), the Cmod S6 with its DIP's 48 (#10748), and their own I/O's (#8931: an LED's, a switch's…); Check says each joins nothing;
// Part info in both languages. No warnings.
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
const CIRC = { ...newCircuit('np'), parts: [{ id: 'F1', type: 'fpga-mimas-v2', x: 0, y: 0 }, { id: 'F2', type: 'fpga-cmod-s6', x: 60, y: 10 }], wires: [] };
const warnings = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR)/.test(l)));

uiTest('#6612 Circuit editor: the Mimas V2 and the Cmod S6 drawn as the Board Emulator draws them, the Mimas V2 with no header pins, the Cmod S6 with its DIP\'s; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'CircNoPins', top: '', files: { 'bench.circ.json': JSON.stringify(CIRC, null, 2) } });
  await page.setViewport(1440, 900);
  await page.openProject('CircNoPins');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await partsView(page);   // (several boards: a multi-device project's bench, format 6, #7925)
  await page.waitFor((ed) => document.querySelectorAll(`${ed} .circ-canvas .circ-board-art`).length === 2, [ED], { what: 'the boards drawn' });
  await page.eval(() => window.Silinx.active.circuitEditor.fit());
  const said = ['F1 (Numato Mimas V2)', 'F2 (Digilent Cmod S6)'].map((b) => `WARNING: ${b} joins nothing`);
  await page.click(`${ED} .circ-check`);
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((l) => /F2 \(Digilent Cmod S6\) joins nothing/.test(l.textContent)), [], { what: 'the Check' });
  assert.deepEqual(await warnings(page), said);
  // the emulator's drawings: their names, their LEDs, switches (and the power switch), buttons and digits; the Cmod S6's DIP pins, their I/O's pins
  const look = (id) => page.eval((ed, pid) => {
    const g = document.querySelector(`${ed} [data-id=${pid}]`), a = g.querySelector('.circ-board-art');
    const n = (s) => a.querySelectorAll(s).length;
    return [[...a.querySelectorAll('text')].map((t) => t.textContent).findLast((t) => /^(MIMAS V2|Cmod S6)$/.test(t)), n('rect.circ-bd-led'), n('.circ-bd-sw'), n('.circ-bd-btn'), n(':scope > svg:not(.emu-pcb-art)'), g.querySelectorAll('.circ-pin:not(.circ-io-pin)').length, g.querySelectorAll('.circ-io-pin').length];
  }, ED, id);
  assert.deepEqual([await look('F1'), await look('F2')], [['MIMAS V2', 8, 9, 6, 3, 0, 79], ['Cmod S6', 4, 1, 2, 0, 48, 7]]);
  // its Part info, in English and in Portuguese
  await page.click(await page.eval((ed) => { const r = document.querySelector(`${ed} [data-id=F2] .circ-board-art`).getBoundingClientRect(); return { x: r.left + r.width * 0.5, y: r.top + r.height * 0.5 }; }, ED));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection .circ-info .circ-note`), [ED], { what: 'the Part info' });
  const note = () => page.eval((ed) => document.querySelector(`${ed} .circ-selection .circ-info .circ-note`)?.textContent, ED);
  assert.equal(await note(), "Its DIP pins (PIO1…PIO48, each its FPGA's package pin) straddle a breadboard's channel; its GND joins the breadboard's; its other pins are its design's when the bench is tried (Try it). Its VU, the input of a 5 to 15 V supply, gives none: it powers no breadboard.");
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  await page.waitFor((ed) => /^Os seus pinos DIP/.test(document.querySelector(`${ed} .circ-selection .circ-info .circ-note`)?.textContent), [ED], { what: 'Portuguese' });
  assert.equal(await note(), 'Os seus pinos DIP (PIO1…PIO48, cada um com o pino do encapsulamento da FPGA) atravessam o canal de uma placa de ensaio; o seu GND liga-se ao da placa de ensaio; os outros pinos são do seu projeto quando a bancada é experimentada (Experimentar). O seu VU, a entrada de uma alimentação de 5 a 15 V, não dá nenhuma: não alimenta a placa de ensaio.');
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  assert.deepEqual((await warnings(page)).map((l) => l.replace('WARNING:Circuit - "bench.circ.json": ', 'WARNING: ')).filter((l) => !said.includes(l)), [], 'no other since');
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 180000 });
