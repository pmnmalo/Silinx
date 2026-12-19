// UI (#6610): the Spartan-3 boards in the circuit, drawn as the Board Emulator draws them: the S3E, S3A and S3 Starters, the
// Elbert V2 and the Papilio One (their PCB, their headers, their LEDs, switches, buttons and digits where it puts them;
// loaded when first drawn), each pin of the part (the S3A Starter's accessory headers', the Papilio One's wings') on a pin
// of the drawing, the board turned too; Check says each joins nothing; Part info in both languages.
// No warnings.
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
const CIRC = { ...newCircuit('s3'), parts: [{ id: 'F1', type: 'fpga-s3a-starter', x: 80, y: 75 }, { id: 'F2', type: 'fpga-papilio-one', x: 130, y: 20 },
  { id: 'F3', type: 'fpga-s3e-starter', x: 140, y: 0 }, { id: 'F4', type: 'fpga-s3-starter', x: 0, y: 95 }, { id: 'F5', type: 'fpga-elbert-v2', x: 100, y: 95 }], wires: [] };
const warnings = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR)/.test(l)));
// each pin of a board's part with no pad of the drawing under it (a square smaller than a pitch, its middle within a
// pixel of the pin's)
const unmatched = (page, id) => page.eval((ed, pid) => {
  const g = document.querySelector(`${ed} [data-id=${pid}]`);
  const mid = (e) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width, r.height]; };
  const pitch = g.querySelector('.circ-pin').getBoundingClientRect().width / 6 * 20;   // (a pin's circle: r 3 of a pitch's 20)
  const pads = [...g.querySelectorAll('.circ-board-art circle, .circ-board-art rect')].map(mid).filter(([, , w, h]) => w < pitch * 0.8 && h < pitch * 0.8);
  return [...g.querySelectorAll('.circ-pin:not(.circ-io-pin)')].map((p, i) => [i + 1, mid(p)]).filter(([, [x, y]]) => !pads.some(([a, b]) => Math.abs(a - x) < 1 && Math.abs(b - y) < 1)).map(([n]) => n);
}, ED, id);

uiTest('#6610 Circuit editor: the Spartan-3 boards drawn as the Board Emulator draws them, their headers\' pins on the drawings\'; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'CircS3', top: '', files: { 'bench.circ.json': JSON.stringify(CIRC, null, 2) } });
  await page.setViewport(1440, 900);
  await page.openProject('CircS3');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await partsView(page);   // (several boards: a multi-device project's bench, format 6, #7925)
  // (their drawings loaded when first drawn: their outlines till then)
  await page.waitFor((ed) => document.querySelectorAll(`${ed} .circ-canvas .circ-board-art`).length === 5, [ED], { what: 'the boards drawn' });
  await page.eval(() => window.Silinx.active.circuitEditor.fit());
  await page.screenshot(`${env.shotDir}/circuit-board-look-s3.png`);
  const said = ['F1 (Xilinx Spartan-3A Starter Kit)', 'F2 (Gadget Factory Papilio One)', 'F3 (Xilinx Spartan-3E Starter Kit)', 'F4 (Digilent Spartan-3 Starter Board)', 'F5 (Numato Elbert V2)'].map((b) => `WARNING: ${b} joins nothing`);
  await page.click(`${ED} .circ-check`);
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((l) => /F5 \(Numato Elbert V2\) joins nothing/.test(l.textContent)), [], { what: 'the Check' });
  assert.deepEqual(await warnings(page), said);
  // the emulator's drawings: their names, their LEDs, switches (and the power switch; the Elbert V2's DIP switch), buttons
  // (the Starter Kits' around their knob) and digits; the Papilio One its power switch alone (its name the last: the
  // FPGA's marking before it)
  const look = (id) => page.eval((ed, pid) => {
    const a = document.querySelector(`${ed} [data-id=${pid}] .circ-board-art`);
    const n = (s) => a.querySelectorAll(s).length;
    return [[...a.querySelectorAll('text')].map((t) => t.textContent).findLast((t) => /^(SPARTAN-3A|Papilio One|SPARTAN-3E|SPARTAN-3|ELBERT V2)$/.test(t)), n('rect.circ-bd-led'), n('.circ-bd-sw'), n('.circ-bd-btn'), n(':scope > svg:not(.emu-pcb-art)')];
  }, ED, id);
  assert.deepEqual([await look('F1'), await look('F2'), await look('F3'), await look('F4'), await look('F5')], [['SPARTAN-3A', 8, 5, 4, 0], ['Papilio One', 0, 1, 0, 0], ['SPARTAN-3E', 8, 5, 4, 0], ['SPARTAN-3', 8, 9, 4, 4], ['ELBERT V2', 8, 9, 6, 3]]);
  // every pin of each where the drawing has it (the S3E, S3 Starters' and the Elbert V2's: none)
  for (const id of ['F1', 'F2']) assert.deepEqual(await unmatched(page, id), [], `${id}: its pins on its drawing's`);
  // turned (R): its drawing with it, its pins still on the drawing's
  await page.click(await page.eval((ed) => { const r = document.querySelector(`${ed} [data-id=F1] .circ-board-art`).getBoundingClientRect(); return { x: r.left + r.width * 0.5, y: r.top + r.height * 0.45 }; }, ED));
  await page.waitFor((ed) => document.querySelector(`${ed} [data-id=F1]`).classList.contains('circ-sel'), [ED], { what: 'F1 selected' });
  await page.key('r');
  await page.waitFor(() => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === 'F1').rot === 1, [], { what: 'F1 turned' });
  assert.deepEqual(await unmatched(page, 'F1'), [], 'turned: its pins on its drawing\'s');
  await page.menu('Edit', 'Undo');
  await page.waitFor(() => !window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === 'F1').rot, [], { what: 'undone' });
  // its Part info, in English and in Portuguese
  const info = () => page.eval((ed) => [document.querySelector(`${ed} .circ-selection .circ-info .circ-note`)?.textContent,
    [...document.querySelectorAll(`${ed} .circ-selection .circ-info-pins tr`)].slice(0, 1).map((r) => [...r.cells].map((c) => c.textContent).join(' '))[0]], ED);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection .circ-info .circ-note`), [ED], { what: 'the Part info' });
  assert.deepEqual(await info(), ["Its accessory headers' pins (J18_1…, J20_1…, the unfitted J19's J19_1…, each its FPGA's package pin): its 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).", "1 J18_1 the board's pin"]);
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  await page.waitFor((ed) => /^Os pinos/.test(document.querySelector(`${ed} .circ-selection .circ-info .circ-note`)?.textContent), [ED], { what: 'Portuguese' });
  assert.deepEqual(await info(), ['Os pinos dos seus conectores de acessórios (J18_1…, J20_1…, J19_1… do J19 por montar, cada um com o pino do encapsulamento da FPGA): os seus 3V3 e GND alimentam a placa de ensaio; os outros pinos são do seu projeto quando a bancada é experimentada (Experimentar).', '1 J18_1 pino da placa']);
  // (the boards' silkscreen is data: as it is)
  assert.deepEqual(await look('F1'), ['SPARTAN-3A', 8, 5, 4, 0]);
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  assert.deepEqual((await warnings(page)).map((l) => l.replace('WARNING:Circuit - "bench.circ.json": ', 'WARNING: ')).filter((l) => !said.includes(l)), [], 'no other since');
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 180000 });
