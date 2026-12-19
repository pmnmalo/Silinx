// UI (#6755): the Terasic DE10-Lite, DE0-CV and DE0-Nano in the circuit, as the Board Emulator draws them (their PCB,
// their GPIO headers (and the DE10-Lite's Arduino header), their own LEDs, switches and keys where it puts them, their
// HEX displays the emulator's digits, #6762; loaded when first drawn), each pin of the part on a pin of the drawing, the board turned too;
// Check says each joins nothing; Part info in both languages. No warnings.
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
const CIRC = { ...newCircuit('ts'), parts: [{ id: 'F1', type: 'fpga-de10-lite', x: 10, y: 5 }, { id: 'F2', type: 'fpga-de0-cv', x: 90, y: 13 },
  { id: 'F3', type: 'fpga-de0-nano', x: 10, y: 45 }], wires: [] };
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
const NAMES = ['F1 (Terasic DE10-Lite)', 'F2 (Terasic DE0-CV)', 'F3 (Terasic DE0-Nano)'];

uiTest('#6755 Circuit editor: the DE10-Lite, the DE0-CV and the DE0-Nano drawn as the Board Emulator draws them, their headers\' pins on the drawings\'; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'CircTerasic', top: '', files: { 'bench.circ.json': JSON.stringify(CIRC, null, 2) } });
  await page.setViewport(1440, 900);
  await page.openProject('CircTerasic');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await partsView(page);   // (several boards: a multi-device project's bench, format 6, #7925)
  // (their drawings loaded when first drawn: their outlines till then)
  await page.waitFor((ed) => document.querySelectorAll(`${ed} .circ-canvas .circ-board-art`).length === 3, [ED], { what: 'the boards drawn' });
  await page.eval(() => window.Silinx.active.circuitEditor.fit());
  await page.screenshot(`${env.shotDir}/circuit-board-look-terasic.png`);
  const said = NAMES.map((b) => `WARNING: ${b} joins nothing`);
  await page.click(`${ED} .circ-check`);
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((l) => /F3 \(Terasic DE0-Nano\) joins nothing/.test(l.textContent)), [], { what: 'the Check' });
  assert.deepEqual(await warnings(page), said);
  // the emulator's drawings: their names, their LEDs, switches, keys (the DE0-CV's power button drawn, the DE10-Lite's and
  // the DE0-Nano's power switch the emulator's), their HEX displays the emulator's digits (#6762)
  const look = (id) => page.eval((ed, pid) => {
    const a = document.querySelector(`${ed} [data-id=${pid}] .circ-board-art`);
    const n = (s) => a.querySelectorAll(s).length, texts = [...a.querySelectorAll('text')].map((t) => t.textContent);
    return [texts.find((t) => /^(DE10-Lite|DE0-CV|DE0-Nano)$/.test(t)), texts.filter((t) => /^(HEX\d|JP\d|GPIO ?\d|KEY\d)$/.test(t)).join(' '), n('rect.circ-bd-led'), n('.circ-bd-sw'), n('.circ-bd-btn'), n(':scope > svg:not(.emu-pcb-art)')];
  }, ED, id);
  const LOOKS = [['DE10-Lite', 'JP1 KEY0 KEY1 HEX5 HEX4 HEX3 HEX2 HEX1 HEX0', 10, 11, 2, 6], ['DE0-CV', 'GPIO 0 GPIO 1 HEX5 HEX4 HEX3 HEX2 HEX1 HEX0 KEY3 KEY2 KEY1 KEY0 KEY4', 10, 10, 5, 6],
    ['DE0-Nano', 'GPIO0 JP1 GPIO1 JP2 JP3 KEY0 KEY1', 8, 5, 2, 0]];
  assert.deepEqual([await look('F1'), await look('F2'), await look('F3')], LOOKS);
  // every pin of each where the drawing has it
  for (const id of ['F1', 'F2', 'F3']) assert.deepEqual(await unmatched(page, id), [], `${id}: its pins on its drawing's`);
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
  assert.deepEqual(await info(), ["Its GPIO header's pins (JP1_1…JP1_40) and its Arduino header's (D0…D13, SCL, SDA, RESET; its analog inputs drawn, not pins), each its FPGA's pin: its 5V, 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).", "1 JP1_1 the board's pin"]);
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  await page.waitFor((ed) => /^Os pinos/.test(document.querySelector(`${ed} .circ-selection .circ-info .circ-note`)?.textContent), [ED], { what: 'Portuguese' });
  assert.deepEqual(await info(), ['Os pinos do seu conector GPIO (JP1_1…JP1_40) e do seu conector Arduino (D0…D13, SCL, SDA, RESET; as entradas analógicas desenhadas, não pinos), cada um com o pino da FPGA: os seus 5V, 3V3 e GND alimentam a placa de ensaio; os outros pinos são do seu projeto quando a bancada é experimentada (Experimentar).', '1 JP1_1 pino da placa']);
  // (the boards' silkscreen is data: as it is)
  assert.deepEqual([await look('F1'), await look('F2'), await look('F3')], LOOKS);
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  assert.deepEqual((await warnings(page)).map((l) => l.replace('WARNING:Circuit - "bench.circ.json": ', 'WARNING: ')).filter((l) => !said.includes(l)), [], 'no other since');
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 180000 });
