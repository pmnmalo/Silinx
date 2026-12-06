// UI: the circuit editor's selection of several items (#7518, as the Schematic editor's): a box dragged on the empty canvas
// selects the half adder's switches, each highlighted, its Properties saying how many; dragged together, their wires to
// the breadboard following, one Undo; Shift + click adding and taking off an item; the LEDs turned together (R); the
// switches deleted (Delete), copied and pasted (Ctrl+C, Ctrl+V, the copies selected); live sharing's selection every item;
// in Portuguese. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { halfAdder } from '../circuit-helpers.mjs';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';
const CTRL = 2, SHIFT = 8;
const at = (page, x, y) => page.eval((ed, gx, gy) => {
  const m = document.querySelector(`${ed} .circ-world`).getScreenCTM();
  return { x: m.a * gx * 20 + m.e, y: m.d * gy * 20 + m.f };
}, ED, x, y);
// (a part's middle on the screen)
const on = (page, id) => page.eval((ed, i) => { const r = document.querySelector(`${ed} [data-kind=part][data-id="${i}"]`).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, ED, id);
// (a point of the canvas with nothing drawn there)
const empty = (page) => page.eval((ed) => {
  const svg = document.querySelector(`${ed} .circ-canvas`), r = svg.getBoundingClientRect();
  for (let y = r.top + 10; y < r.bottom; y += 15) for (let x = r.left + 10; x < r.right; x += 15) { const e = document.elementFromPoint(x, y); if (svg.contains(e) && !e.closest('[data-kind]')) return { x, y }; }
  return null;
}, ED);
const model = (page) => page.eval(() => window.Silinx.active.circuitEditor.getModel());
const where = (m, id) => { const p = m.parts.find((x) => x.id === id); return [p.x, p.y, p.rot || 0]; };
const wire = (m, id) => m.wires.find((w) => w.id === id).points;
const picked = (page) => page.eval(() => window.Silinx.active.circuitEditor.selection().map((x) => x.id));
const lit = (page) => page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-sel[data-id]`)].map((e) => e.dataset.id).sort(), ED);
const title = (page) => page.eval((ed) => document.querySelector(`${ed} .circ-selection h3`)?.textContent ?? null, ED);

uiTest('Circuit editor: a box selects several items, moved, turned, deleted, copied and pasted together, one Undo each', E, async (page) => {
  await makeProject(env, { name: 'CircMulti', top: '', files: { 'xc3s250e/src/half_adder.circ.json': JSON.stringify(halfAdder(), null, 2) } });
  await page.setViewport(1440, 900);
  await page.openProject('CircMulti');
  await page.eval(() => window.SilinxApp.openFile('xc3s250e/src/half_adder.circ.json'));
  await page.waitFor((ed) => document.querySelector(`${ed} [data-id=BB1]`), [ED], { what: 'the circuit editor' });
  await page.eval(() => { try { localStorage.removeItem('silinx.circuit.keep'); } catch { /* none */ } });
  const m0 = await model(page);
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .circ-tool`).title, ED), 'Select and move (a box dragged on the background selects several items, Shift + click adds or takes off one; wheel to zoom)');
  // a box around the two switches, from the empty canvas on their left: both selected, highlighted, counted
  await page.drag(await at(page, -9, 7.5), await at(page, -4.5, 11.5));
  await page.waitFor(() => window.Silinx.active.circuitEditor.selection().length === 2, [], { what: 'the box\'s selection' });
  assert.deepEqual(await picked(page), ['S1', 'S2']);
  assert.deepEqual(await lit(page), ['S1', 'S2']);
  assert.equal(await title(page), '2 objects selected');
  assert.deepEqual(await page.eval(() => window.Silinx.active.circuitEditor.sharedSelection()), { items: ['part:S1', 'part:S2'] });
  // dragged by one of them, 3 steps left and 2 down: both moved, their wires' ends on them following, the board's staying
  const s1 = await on(page, 'S1');
  await page.drag(s1, { x: s1.x - 3 * (await at(page, 1, 0)).x + 3 * (await at(page, 0, 0)).x, y: s1.y + 2 * ((await at(page, 0, 1)).y - (await at(page, 0, 0)).y) });
  await page.waitFor(() => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === 'S2').x === -9, [], { what: 'moved together' });
  let m = await model(page);
  assert.deepEqual([where(m, 'S1'), where(m, 'S2')], [[-9, 11, 0], [-9, 12, 0]]);
  assert.deepEqual(wire(m, 'wa1'), [[-9, 11], [4, 9]]);
  assert.deepEqual(wire(m, 'wb1'), [[-9, 12], [-5, 10], [-5, 11], [5, 11]]);
  assert.deepEqual(await picked(page), ['S1', 'S2'], 'still selected');
  await page.menu('Edit', 'Undo');
  await page.waitFor(() => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === 'S2').x === -6, [], { what: 'one Undo' });
  assert.deepEqual(await model(page), m0);
  // Shift + click: an LED added, a switch taken off; a click alone: that item only, its own Properties
  await page.click(await on(page, 'D1'), { modifiers: SHIFT });
  assert.deepEqual(await picked(page), ['S1', 'S2', 'D1']);
  assert.equal(await title(page), '3 objects selected');
  await page.click(await on(page, 'S1'), { modifiers: SHIFT });
  assert.deepEqual(await picked(page), ['S2', 'D1']);
  await page.click(await on(page, 'D1'));
  assert.deepEqual(await picked(page), ['D1']);
  assert.equal(await title(page), 'D1: LED');
  // the LEDs turned together (R) about D1's pin 1, one Undo
  await page.click(await on(page, 'D2'), { modifiers: SHIFT });
  await page.key('r');
  await page.waitFor(() => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === 'D2').rot === 1, [], { what: 'turned together' });
  m = await model(page);
  assert.deepEqual([where(m, 'D1'), where(m, 'D2')], [[24, 2, 1], [24, 4, 1]]);
  await page.menu('Edit', 'Undo');
  await page.waitFor(() => !window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === 'D2').rot, [], { what: 'unturned' });
  // the switches boxed again and deleted (Delete): both gone, their wires kept; one Undo
  await page.drag(await at(page, -9, 7.5), await at(page, -4.5, 11.5));
  await page.waitFor(() => window.Silinx.active.circuitEditor.selection().length === 2, [], { what: 'boxed again' });
  await page.key('Delete');
  await page.waitFor(() => window.Silinx.active.circuitEditor.getModel().parts.length === 6, [], { what: 'deleted together' });
  m = await model(page);
  assert.deepEqual([m.parts.some((p) => /^S/.test(p.id)), m.wires.length], [false, m0.wires.length]);
  assert.deepEqual(await picked(page), []);
  await page.menu('Edit', 'Undo');
  await page.waitFor(() => window.Silinx.active.circuitEditor.getModel().parts.length === 8, [], { what: 'back' });
  // copied and pasted: two new switches 2 steps right and down, selected together
  await page.drag(await at(page, -9, 7.5), await at(page, -4.5, 11.5));
  await page.waitFor(() => window.Silinx.active.circuitEditor.selection().length === 2, [], { what: 'boxed to copy' });
  await page.key('c', { modifiers: CTRL });
  await page.key('v', { modifiers: CTRL });
  await page.waitFor(() => window.Silinx.active.circuitEditor.getModel().parts.length === 10, [], { what: 'pasted' });
  m = await model(page);
  assert.deepEqual(m.parts.slice(8).map((p) => [p.id, p.x, p.y]), [['S3', -4, 11], ['S4', -4, 12]]);
  assert.deepEqual(await picked(page), ['S3', 'S4']);
  // a click on the empty canvas: nothing selected, the circuit's Properties again
  await page.click(await empty(page));
  assert.deepEqual(await picked(page), []);
  assert.equal(await title(page), null);
  // in Portuguese
  await page.drag(await at(page, -9, 7.5), await at(page, -4.5, 11.5));
  await page.waitFor(() => window.Silinx.active.circuitEditor.selection().length === 2, [], { what: 'boxed in Portuguese' });
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection h3`)?.textContent === '2 objetos selecionados', [ED], { what: 'Portuguese' });
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .circ-tool`).title, ED), 'Selecionar e mover (um retângulo arrastado no fundo seleciona vários objetos, Shift + clique junta ou tira um; roda para zoom)');
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 120000 });
