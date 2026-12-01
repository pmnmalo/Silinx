// UI (#6748): Cologne Chip's GateMate FPGA Evaluation Board in the circuit, alone (its breadboard kit not drawn), as the
// Board Emulator draws it: its blue PCB, its Pmods J17A and J17B, its GPIO bank connectors, D1..D8 and SW3 where it puts
// them (loaded when first drawn), each pin of the part (its Pmods') on a pin of the drawing, the board turned too; Check
// says it joins nothing; Part info in both languages. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { newCircuit } from '../../core/circuit.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';
const CIRC = { ...newCircuit('gm'), parts: [{ id: 'F1', type: 'fpga-gatemate-evb', x: 40, y: 10 }], wires: [] };
const warnings = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR)/.test(l)));
// each pin of a board's part with no pad of the drawing under it (a square smaller than a pitch, its middle within a
// pixel of the pin's)
const unmatched = (page, id) => page.eval((ed, pid) => {
  const g = document.querySelector(`${ed} [data-id=${pid}]`);
  const mid = (e) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width, r.height]; };
  const pitch = g.querySelector('.circ-pin').getBoundingClientRect().width / 6 * 20;   // (a pin's circle: r 3 of a pitch's 20)
  const pads = [...g.querySelectorAll('.circ-board-art circle, .circ-board-art rect')].map(mid).filter(([, , w, h]) => w < pitch * 0.8 && h < pitch * 0.8);
  return [...g.querySelectorAll('.circ-pin')].map((p, i) => [i + 1, mid(p)]).filter(([, [x, y]]) => !pads.some(([a, b]) => Math.abs(a - x) < 1 && Math.abs(b - y) < 1)).map(([n]) => n);
}, ED, id);

uiTest('#6748 Circuit editor: the GateMate Evaluation Board drawn alone as the Board Emulator draws it, its Pmods\' pins on the drawing\'s; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'CircGateMate', top: '', files: { 'bench/bench.circ.json': JSON.stringify(CIRC, null, 2) } });
  await page.setViewport(1440, 900);
  await page.openProject('CircGateMate');
  await page.eval(() => window.SilinxApp.openFile('bench/bench.circ.json'));
  // (its drawing loaded when first drawn: its outline till then)
  await page.waitFor((ed) => document.querySelectorAll(`${ed} .circ-canvas .circ-board-art`).length === 1, [ED], { what: 'the board drawn' });
  await page.eval(() => window.Silinx.active.circuitEditor.fit());
  await page.screenshot(`${env.shotDir}/circuit-board-look-gatemate.png`);
  const said = ['WARNING: F1 (Cologne Chip GateMate FPGA Evaluation Board) joins nothing'];
  await page.click(`${ED} .circ-check`);
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((l) => /F1 \(Cologne Chip GateMate FPGA Evaluation Board\) joins nothing/.test(l.textContent)), [], { what: 'the Check' });
  assert.deepEqual(await warnings(page), said);
  // the emulator's drawing, the board's own parts alone: its silkscreen, D1..D8, SW3, the emulator's power switch; none
  // of its kit's (no digit, no breadboard)
  const look = () => page.eval((ed) => {
    const a = document.querySelector(`${ed} [data-id=F1] .circ-board-art`);
    const n = (s) => a.querySelectorAll(s).length, texts = [...a.querySelectorAll('text')].map((t) => t.textContent);
    return [['PMODA', 'PMODB', 'J17A', 'J17B', 'J19', 'J9', 'SW3', 'D1', 'D8', 'GateMate', 'BREADBOARD'].map((t) => texts.includes(t)), n('rect.circ-bd-led'), n('.circ-bd-sw'), n('.circ-bd-btn'), n(':scope > svg:not(.emu-pcb-art)')];
  }, ED);
  assert.deepEqual(await look(), [[true, true, true, true, true, true, true, true, true, true, false], 8, 1, 1, 0]);
  // every pin where the drawing has it
  assert.deepEqual(await unmatched(page, 'F1'), [], 'its pins on its drawing\'s');
  // turned (R): its drawing with it, its pins still on the drawing's
  await page.click(await page.eval((ed) => { const r = document.querySelector(`${ed} [data-id=F1] .circ-board-art`).getBoundingClientRect(); return { x: r.left + r.width * 0.5, y: r.top + r.height * 0.6 }; }, ED));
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
  assert.deepEqual(await info(), ["Its Pmods' pins (J17A_1…J17A_12, J17B_1…J17B_12, each its FPGA's GPIO of bank NB; its GPIO bank connectors, 1.27 mm apart, drawn, not pins): its 3V3 and GND power the breadboard; its other pins are its design's, in a System (alone, they drive nothing).", "1 J17A_1 the board's pin"]);
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  await page.waitFor((ed) => /^Os pinos/.test(document.querySelector(`${ed} .circ-selection .circ-info .circ-note`)?.textContent), [ED], { what: 'Portuguese' });
  assert.deepEqual(await info(), ['Os pinos dos seus Pmods (J17A_1…J17A_12, J17B_1…J17B_12, cada um com o GPIO da FPGA do banco NB; os conectores dos bancos de GPIO, a 1,27 mm, desenhados, não pinos): os seus 3V3 e GND alimentam a placa de ensaio; os outros pinos são do seu projeto, num Sistema (sozinha, não conduzem nada).', '1 J17A_1 pino da placa']);
  // (the board's silkscreen is data: as it is)
  assert.deepEqual(await look(), [[true, true, true, true, true, true, true, true, true, true, false], 8, 1, 1, 0]);
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  assert.deepEqual((await warnings(page)).map((l) => l.replace('WARNING:Circuit - "bench/bench.circ.json": ', 'WARNING: ')).filter((l) => !said.includes(l)), [], 'no other since');
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 180000 });
