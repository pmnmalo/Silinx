// UI (#6433, the bench-only design #6431): a System's instruments on its bench. The Circuit editor's Parts panel has an
// Instruments group, the Terminal and the MQTT broker; each placed on a System's bench adds its node (`term`, `broker`),
// said in the console, drawn (a screen and its prompt, a server's case), its Part info in its Properties; the Cable tool
// joins an Uno's Serial to the Terminal. In Portuguese: the group, the console's line, the Part info. No warning once the
// cable joins them (the broker joins nothing by wire: a network).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';
const problems = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR|AVISO|ERRO)/.test(l)));
// a part placed from the Parts panel at the canvas's point (fx, fy: its fractions)
async function place(page, type, fx, fy) {
  await page.click(`${ED} .circ-lib-part[data-part="${type}"]`);
  await page.eval((ed, x, y) => { const s = document.querySelector(`${ed} .circ-canvas`), r = s.getBoundingClientRect(); s.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: r.left + r.width * x, clientY: r.top + r.height * y })); }, ED, fx, fy);
}
const groupOf = (page, type) => page.eval((ed, t) => document.querySelector(`${ed} .circ-lib-part[data-part="${t}"]`)?.dataset.group, ED, type);
const titles = (page) => page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-lib-title > span:first-child`)].map((s) => s.textContent), ED);
const press = (page, id) => page.eval((ed, i) => { const g = document.querySelector(`${ed} .circ-canvas [data-id="${i}"]`), r = g.getBoundingClientRect(); g.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 })); }, ED, id);

uiTest('#6433 a System\'s bench: the Terminal and the MQTT broker placed from the Instruments, each a node; a cable to the Terminal; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'Instr', kind: 'system' });
  await page.setViewport(1440, 900);
  await page.openProject('Instr');
  await page.leftTab('design');
  // (its one row the project's, its bench's [Circuit] badge, till a device is placed: #7547)
  await page.waitFor(() => [...document.querySelectorAll('#hier .row[data-key="project"] .badge')].some((b) => b.textContent === 'Circuit'), [], { what: 'the bench\'s row' });
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-lib-part[data-part="terminal"]`), [ED], { what: 'the Instruments' });
  // (a multi-device project's bench opens on its components, #6590: its parts and wires drawn here)
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-comp-btn.active`), [ED], { what: 'its components' });
  await page.click(`${ED} .circ-comp-btn`);
  assert.equal(await groupOf(page, 'terminal'), 'Instruments');
  assert.equal(await groupOf(page, 'mqtt-broker'), 'Instruments');
  const t0 = await titles(page);
  // (after the Boards, by its name, not its place: the Chips between them since #7661, #7679)
  assert.ok(t0.indexOf('Boards') >= 0 && t0.indexOf('Instruments') > t0.indexOf('Boards'), t0.join(', '));
  await place(page, 'arduino-uno', 0.25, 0.4);
  await page.waitConsole(/^bench\.circ\.json: uno: on the bench, its Arduino Uno \(A1, labelled uno\)$/m);
  await place(page, 'terminal', 0.6, 0.3);
  await page.waitConsole(/^bench\.circ\.json: term: on the bench, its Terminal \(T1, labelled term\)$/m);
  await place(page, 'mqtt-broker', 0.8, 0.3);
  await page.waitConsole(/^bench\.circ\.json: broker: on the bench, its MQTT broker \(MB1, labelled broker\)$/m);
  const model = await page.eval(() => window.Silinx.active.circuitEditor.getModel());
  assert.deepEqual(model.parts.map((p) => [p.id, p.type, p.label]), [['A1', 'arduino-uno', 'uno'], ['T1', 'terminal', 'term'], ['MB1', 'mqtt-broker', 'broker']]);
  // (drawn: the Terminal's screen and prompt, the broker's case and its name; each its node's id under it)
  assert.deepEqual(await page.eval((ed) => ['T1', 'MB1'].map((id) => { const g = document.querySelector(`${ed} .circ-canvas [data-id=${id}]`); return [g.querySelectorAll('.circ-node-screen').length, [...g.querySelectorAll('text')].map((t) => t.textContent)]; }), ED),
    [[1, ['>_', 'term']], [3, ['MQTT', 'broker']]]);
  // (its Part info in its Properties)
  await press(page, 'T1');
  await page.waitFor((ed) => /^A computer's serial terminal/.test(document.querySelector(`${ed} .circ-selection .circ-info .circ-note`)?.textContent ?? ''), [ED], { what: 'the Terminal\'s Part info' });
  await page.key('Escape');
  // (the Cable tool: the Uno's Serial to the Terminal's UART, once their nodes are in the System, their rows in the Design
  // pane: the Cable tool reads the System, #7776)
  await page.waitFor(() => ['uno', 'term'].every((id) => [...document.querySelectorAll('#hier .lbl')].some((e) => e.textContent === id)), [], { what: 'the Uno\'s and the terminal\'s nodes' });
  await page.click(`${ED} .circ-cable-tool`);
  const choose = async (label) => { await page.waitFor((l) => [...document.querySelectorAll('body > .menu-popup .mi')].some((x) => x.textContent.trim() === l), [label], { what: label }); await page.eval((l) => [...document.querySelectorAll('body > .menu-popup .mi')].find((x) => x.textContent.trim() === l).click(), label); };
  await press(page, 'A1'); await choose('Serial (UART)');
  await press(page, 'T1'); await choose('serial (UART)');
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-canvas [data-id=c1] .circ-cable-label`)?.textContent === 'c1 · UART · 9600 8N1', [ED], { what: 'the cable' });
  assert.deepEqual(await problems(page), []);
  // in Portuguese: the group, the line of a Terminal placed, its Part info
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await page.waitFor((ed) => [...document.querySelectorAll(`${ed} .circ-lib-title > span:first-child`)].some((s) => s.textContent === 'Instrumentos'), [ED], { what: 'the group in Portuguese' });
    await page.key('Escape');
    await place(page, 'terminal', 0.6, 0.75);
    await page.waitFor(() => /^bench\.circ\.json: term2: na bancada, o seu Terminal \(T2, com a etiqueta term2\)$/m.test(window.__console()), [], { what: 'its line in Portuguese' });
    await press(page, 'T2');
    await page.waitFor((ed) => /^O terminal série de um computador na bancada/.test(document.querySelector(`${ed} .circ-selection .circ-info .circ-note`)?.textContent ?? ''), [ED], { what: 'its Part info in Portuguese' });
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 180000 });
