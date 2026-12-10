// UI (#6328's third step, the bench model): a new multi-device project starts on a bench, its one node; an Arduino Uno
// placed on the bench from the Circuit editor's Parts panel adds its node to the System (`uno`, the part labelled with
// it), said in the console, the Design pane drawing it on the bench, the bench its Bench; a second Uno `uno2`; the
// Cable tool joins them. In Portuguese: the console's line. No warning once the cable joins them.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';
const problems = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR|AVISO|ERRO)/.test(l)));
const rows = (page) => page.eval(() => [...document.querySelectorAll('#hier .row .lbl')].map((l) => l.textContent.trim()));
// an Uno placed from the Parts panel at the canvas's point (fx, fy: its fractions)
async function placeUno(page, fx, fy) {
  await page.click(`${ED} .circ-lib-part[data-part="arduino-uno"]`);
  await page.eval((ed, x, y) => { const s = document.querySelector(`${ed} .circ-canvas`), r = s.getBoundingClientRect(); s.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: r.left + r.width * x, clientY: r.top + r.height * y })); }, ED, fx, fy);
}

uiTest('#6328 a new multi-device project on its bench: an Uno placed on it adds its node; a second; a cable between them; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'Bench', kind: 'system' });
  await page.setViewport(1440, 900);
  await page.openProject('Bench');
  await page.leftTab('design');
  // (its one row the project's, its bench's [Circuit] badge, till a device is placed: #7547)
  await page.waitFor(() => [...document.querySelectorAll('#hier .row[data-key="project"] .badge')].some((b) => b.textContent === 'Circuit'), [], { what: 'the bench\'s row' });
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-canvas`), [ED], { what: 'the bench open' });
  await placeUno(page, 0.3, 0.4);
  await page.waitConsole(/^bench\.circ\.json: uno: on the bench, its Arduino Uno \(A1, labelled uno\)$/m);
  // (one Uno: a single device, its row its node's, format 6, #7925)
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent.trim() === 'uno'), [], { what: 'uno in the Design pane' });
  assert.equal((await page.eval(() => window.Silinx.active.circuitEditor.getModel())).parts.find((p) => p.id === 'A1').label, 'uno');
  await page.eval(() => window.Silinx.active.circuitEditor.fit());
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await placeUno(page, 0.75, 0.4);
    await page.waitFor(() => /^bench\.circ\.json: uno2: na bancada, a sua Arduino Uno \(A2, com a etiqueta uno2\)$/m.test(window.__console()), [], { what: 'its line in Portuguese' });
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent.trim() === 'uno2'), [], { what: 'uno2 in the Design pane' });
  // (two: the bench its Bench, #6328)
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent.trim() === 'Bench'), [], { what: 'the bench its Bench' });
  // (the Cable tool joins them: uno's Serial, then uno2's)
  // (on its components, #6590: the bench began with no device, its parts view kept, format 6, #7925)
  if (!(await page.eval((ed) => !!document.querySelector(`${ed} .circ-comp-btn.active`), ED))) await page.click(`${ED} .circ-comp-btn`);
  await page.waitFor((ed) => document.querySelectorAll(`${ed} .circ-canvas .circ-comp-box`).length === 2, [ED], { what: 'its components' });
  await page.click(`${ED} .circ-cable-tool`);
  // (a real mouse click, #7799: its mousedown closed the menu, #7795; at a point of the board's box the mouse finds it, the
  // two boxes of the component view, #6590, overlapping here)
  const press = async (id) => page.click(await page.eval((ed, i) => {
    const r = document.querySelector(`${ed} .circ-canvas [data-id="${i}"] .circ-comp-box`).getBoundingClientRect();
    for (let fx = 0.1; fx < 1; fx += 0.1) for (let fy = 0.1; fy < 1; fy += 0.2) { const x = r.left + r.width * fx, y = r.top + r.height * fy; if (document.elementFromPoint(x, y)?.closest('[data-id]')?.dataset.id === i) return { x, y }; }
    return null;
  }, ED, id));
  const choose = async (label) => { await page.waitFor((l) => [...document.querySelectorAll('body > .menu-popup .mi')].some((x) => x.textContent.trim() === l), [label], { what: label }); await page.click('body > .menu-popup .mi', { text: label }); };
  await press('A1'); await choose('Serial (UART)');
  await press('A2'); await choose('Serial (UART)');
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-canvas [data-id=c1] .circ-cable-label`)?.textContent === 'c1 · UART · 9600 8N1', [ED], { what: 'the cable' });
  // (each Uno joined nothing until the cable: the circuit's warnings, said again at each change, none now)
  assert.deepEqual(await problems(page), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 180000 });
