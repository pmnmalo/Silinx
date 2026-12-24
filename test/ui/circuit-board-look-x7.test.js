// UI (#6602): the Digilent 7-series boards in the circuit, drawn as the Board Emulator draws them: the Basys 3, the Nexys A7
// and the Arty Z7 (their PCB, their Pmods, their LEDs, switches, buttons and digits where it puts them; loaded when first
// drawn), each pin of the part (its Pmods': on the Basys 3's and the Nexys A7's left and right edges, along the Arty Z7's
// top edge) on a pin of the drawing, the board turned too; Check says each joins nothing; Part info in both languages.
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
const CIRC = { ...newCircuit('x7'), parts: [{ id: 'F1', type: 'fpga-basys3', x: 4, y: 6 }, { id: 'F2', type: 'fpga-nexys-a7', x: 104, y: 22 },
  { id: 'F3', type: 'fpga-arty-z7', x: 140, y: 6 }], wires: [] };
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

uiTest('#6602 Circuit editor: the Basys 3, the Nexys A7 and the Arty Z7 drawn as the Board Emulator draws them, their Pmods\' pins on the drawings\'; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'CircX7', top: '', files: { 'bench.circ.json': JSON.stringify(CIRC, null, 2) } });
  await page.setViewport(1440, 900);
  await page.openProject('CircX7');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await partsView(page);   // (several boards: a multi-device project's bench, format 6, #7925)
  // (their drawings loaded when first drawn: their outlines till then)
  await page.waitFor((ed) => document.querySelectorAll(`${ed} .circ-canvas .circ-board-art`).length === 3, [ED], { what: 'the boards drawn' });
  await page.eval(() => window.Silinx.active.circuitEditor.fit());
  await page.screenshot(`${env.shotDir}/circuit-board-look-x7.png`);
  const said = ['F1 (Digilent Basys 3)', 'F2 (Digilent Nexys A7)', 'F3 (Digilent Arty Z7)'].map((b) => `WARNING: ${b} joins nothing`);
  await page.click(`${ED} .circ-check`);
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((l) => /F3 \(Digilent Arty Z7\) joins nothing/.test(l.textContent)), [], { what: 'the Check' });
  assert.deepEqual(await warnings(page), said);
  // the emulator's drawings: their names, their LEDs, switches (and the power switch), buttons (the Nexys A7's CPU RESET
  // too) and digits
  const look = (id) => page.eval((ed, pid) => {
    const a = document.querySelector(`${ed} [data-id=${pid}] .circ-board-art`);
    const n = (s) => a.querySelectorAll(s).length;
    return [[...a.querySelectorAll('text')].map((t) => t.textContent).find((t) => /^(BASYS 3|NEXYS A7|Arty Z7)$/.test(t)), n('rect.circ-bd-led'), n('.circ-bd-sw'), n('.circ-bd-btn'), n(':scope > svg:not(.emu-pcb-art)')];
  }, ED, id);
  assert.deepEqual([await look('F1'), await look('F2'), await look('F3')], [['BASYS 3', 16, 17, 5, 4], ['NEXYS A7', 16, 17, 6, 8], ['Arty Z7', 10, 3, 4, 0]]);   // (the Arty Z7's LD0–LD3 and its RGB LD4, LD5: three each, #8363)
  assert.equal(await page.eval((ed) => document.querySelectorAll(`${ed} [data-id=F2] .circ-bd-cap-red`).length, ED), 1, 'the Nexys A7\'s CPU RESET red');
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
  assert.deepEqual(await info(), ["Its Pmod connectors' pins (JA1…, JB1…, JC1…, the XADC's JXADC1…, each its FPGA's package pin): its 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).", "1 JA1 the board's pin"]);
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  await page.waitFor((ed) => /^Os pinos/.test(document.querySelector(`${ed} .circ-selection .circ-info .circ-note`)?.textContent), [ED], { what: 'Portuguese' });
  assert.deepEqual(await info(), ['Os pinos dos seus conectores Pmod (JA1…, JB1…, JC1…, o JXADC1… do XADC, cada um com o pino do encapsulamento da FPGA): os seus 3V3 e GND alimentam a placa de ensaio; os outros pinos são do seu projeto quando a bancada é experimentada (Experimentar).', '1 JA1 pino da placa']);
  // (the boards' silkscreen is data: as it is)
  assert.deepEqual(await look('F1'), ['BASYS 3', 16, 17, 5, 4]);
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  assert.deepEqual((await warnings(page)).map((l) => l.replace('WARNING:Circuit - "bench.circ.json": ', 'WARNING: ')).filter((l) => !said.includes(l)), [], 'no other since');
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 180000 });

uiTest('#9710 #10440 #10497 Circuit editor: a circuit saved when the Basys 3\'s JA1, the Zybo Z7\'s JE1 and the Nexys2\'s JA1 were drawn elsewhere: opened, its wires on them where the boards have them, no message', E, async (page) => {
  // (the format before: no `pinout`, the wires' ends where JA1 was, the top of the outer column, and JE1 and the Nexys2's JA1, the left of the outer row)
  const old = { ...newCircuit('old'), parts: [{ id: 'F1', type: 'fpga-basys3', x: 30, y: 10 }, { id: 'F2', type: 'fpga-zybo-z7', x: 100, y: 40 }, { id: 'F3', type: 'fpga-nexys2', x: 180, y: 10 }],
    wires: [{ id: 'w1', points: [[30, 10], [20, 10]], color: 'blue' }, { id: 'w2', points: [[100, 40], [100, 50]], color: 'blue' }, { id: 'w3', points: [[180, 10], [180, 0]], color: 'blue' }] };
  await makeProject(env, { name: 'CircX7old', top: '', files: { 'bench.circ.json': JSON.stringify(old, null, 2) } });
  await page.openProject('CircX7old');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await partsView(page);   // (three boards: a multi-device project's bench)
  await page.waitFor((ed) => document.querySelectorAll(`${ed} .circ-canvas .circ-board-art`).length === 3, [ED], { what: 'the boards drawn' });
  assert.deepEqual(await page.eval(() => window.Silinx.active.circuitEditor.getModel().wires.map((w) => w.points)), [[[31, 15], [20, 10]], [[105, 39], [100, 50]], [[180, 11], [180, 0]]]);
  // each wire drawn from its board's pin 1 (JA1, JE1, JA1), the pin on the drawing's pad
  for (const [board, wire] of [['F1', 'w1'], ['F2', 'w2'], ['F3', 'w3']]) {
    const [pin, end] = await page.eval((ed, f, w) => {
      const r = document.querySelector(`${ed} [data-id=${f}] .circ-pin`).getBoundingClientRect(), p = document.querySelector(`${ed} [data-id=${w}] path, ${ed} path[data-id=${w}]`);
      const q = p.getPointAtLength(0).matrixTransform(p.getScreenCTM());
      return [[r.left + r.width / 2, r.top + r.height / 2], [q.x, q.y]];
    }, ED, board, wire);
    assert.ok(Math.hypot(pin[0] - end[0], pin[1] - end[1]) < 1, `${board} ${pin} ${end}`);
    assert.deepEqual(await unmatched(page, board), []);
  }
  assert.deepEqual(await warnings(page), []);
});
