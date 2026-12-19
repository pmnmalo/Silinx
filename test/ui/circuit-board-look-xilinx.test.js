// UI (#6750): the Arty S7 and the EDGE Spartan 6 in the circuit, drawn as the Board Emulator draws them (their PCB, the
// Arty S7's Pmods and shield headers, the EDGE's J5, their LEDs, switches, buttons and digits where it puts them; loaded
// when first drawn), each pin of the part (the Arty S7's Pmods' along its top edge, the EDGE's J5's upright on its right
// edge) on a pin of the drawing, the board turned too; Check says each joins nothing; Part info in both languages.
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
const CIRC = { ...newCircuit('xl'), parts: [{ id: 'F1', type: 'fpga-arty-s7', x: 8, y: 6 }, { id: 'F2', type: 'fpga-edge-spartan6', x: 104, y: 24 }], wires: [] };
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

uiTest('#6750 Circuit editor: the Arty S7 and the EDGE Spartan 6 drawn as the Board Emulator draws them, their headers\' pins on the drawings\'; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'CircXl', top: '', files: { 'bench.circ.json': JSON.stringify(CIRC, null, 2) } });
  await page.setViewport(1440, 900);
  await page.openProject('CircXl');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await partsView(page);   // (several boards: a multi-device project's bench, format 6, #7925)
  // (their drawings loaded when first drawn: their outlines till then)
  await page.waitFor((ed) => document.querySelectorAll(`${ed} .circ-canvas .circ-board-art`).length === 2, [ED], { what: 'the boards drawn' });
  await page.eval(() => window.Silinx.active.circuitEditor.fit());
  await page.screenshot(`${env.shotDir}/circuit-board-look-xilinx.png`);
  const said = ['F1 (Digilent Arty S7)', 'F2 (EDGE Spartan 6)'].map((b) => `WARNING: ${b} joins nothing`);
  await page.click(`${ED} .circ-check`);
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((l) => /F2 \(EDGE Spartan 6\) joins nothing/.test(l.textContent)), [], { what: 'the Check' });
  assert.deepEqual(await warnings(page), said);
  // the emulator's drawings: their names, their LEDs (the Arty S7's LD5..LD2, the EDGE's D9..D2), switches (the Arty
  // S7's SW2..SW0 and the emulator's power switch, the EDGE's 16 and SW3), buttons and digits
  const look = (id) => page.eval((ed, pid) => {
    const a = document.querySelector(`${ed} [data-id=${pid}] .circ-board-art`);
    const n = (s) => a.querySelectorAll(s).length;
    return [[...a.querySelectorAll('text')].map((t) => t.textContent).filter((t) => /^(ARTY|S7|EDGE)$/.test(t)), n('rect.circ-bd-led'), n('.circ-bd-sw'), n('.circ-bd-btn'), n(':scope > svg:not(.emu-pcb-art)')];
  }, ED, id);
  assert.deepEqual([await look('F1'), await look('F2')], [[['ARTY', 'S7'], 10, 4, 4, 0], [['EDGE'], 8, 17, 5, 4]]);   // (the Arty S7's LD2–LD5 and its RGB LD0, LD1: three each, #8363)
  // the Arty S7's names dark on its white board, the EDGE's buttons blue
  assert.deepEqual(await page.eval((ed) => [document.querySelectorAll(`${ed} [data-id=F1] .circ-bd-silk-dark`).length, document.querySelectorAll(`${ed} [data-id=F2] .circ-bd-cap-blue`).length,
    document.querySelectorAll(`${ed} [data-id=F2] .circ-bd-silk-dark`).length], ED), [8, 5, 0]);
  // every pin of each where the drawing has it
  for (const id of ['F1', 'F2']) assert.deepEqual(await unmatched(page, id), [], `${id}: its pins on its drawing's`);
  // turned (R): its drawing with it, its pins still on the drawing's
  for (const id of ['F1', 'F2']) {
    await page.click(await page.eval((ed, pid) => { const r = document.querySelector(`${ed} [data-id=${pid}] .circ-board-art`).getBoundingClientRect(); return { x: r.left + r.width * 0.5, y: r.top + r.height * 0.45 }; }, ED, id));
    await page.waitFor((ed, pid) => document.querySelector(`${ed} [data-id=${pid}]`).classList.contains('circ-sel'), [ED, id], { what: `${id} selected` });
    await page.key('r');
    await page.waitFor((pid) => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === pid).rot === 1, [id], { what: `${id} turned` });
    assert.deepEqual(await unmatched(page, id), [], `${id} turned: its pins on its drawing's`);
    await page.menu('Edit', 'Undo');
    await page.waitFor((pid) => !window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === pid).rot, [id], { what: 'undone' });
  }
  // the EDGE's Part info (selected last), in English and in Portuguese
  const info = () => page.eval((ed) => [document.querySelector(`${ed} .circ-selection .circ-info .circ-note`)?.textContent,
    [...document.querySelectorAll(`${ed} .circ-selection .circ-info-pins tr`)].slice(0, 5).map((r) => [...r.cells].map((c) => c.textContent).join(' '))], ED);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection .circ-info .circ-note`), [ED], { what: 'the Part info' });
  const en = "Its J5's pins (J5_5…J5_20, its GPIO0…15, each its FPGA's pin): its 5V, 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).";
  assert.deepEqual(await info(), [en, ['1 5V supply +5 V', '2 GND supply GND', '3 3V3 supply 3.3 V', '4 GND supply GND', "5 J5_5 the board's pin"]]);
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  await page.waitFor((ed) => /^Os pinos/.test(document.querySelector(`${ed} .circ-selection .circ-info .circ-note`)?.textContent), [ED], { what: 'Portuguese' });
  assert.deepEqual((await info())[0], 'Os pinos do seu J5 (J5_5…J5_20, os seus GPIO0…15, cada um com o pino da FPGA): os seus 5V, 3V3 e GND alimentam a placa de ensaio; os outros pinos são do seu projeto quando a bancada é experimentada (Experimentar).');
  // (the boards' silkscreen is data: as it is)
  assert.deepEqual(await look('F2'), [['EDGE'], 8, 17, 5, 4]);
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  assert.deepEqual((await warnings(page)).map((l) => l.replace('WARNING:Circuit - "bench.circ.json": ', 'WARNING: ')).filter((l) => !said.includes(l)), [], 'no other since');
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 180000 });
