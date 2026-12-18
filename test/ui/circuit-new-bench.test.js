// UI (#7745): a new Circuit project (New Project ▸ Circuit, here in Portuguese) opens on its bench, a full breadboard and its
// power supply wired to its rails (core/project-bench.js missingBench, the Breadboards template's board), ready for its parts;
// Try it: a voltmeter on the top rails' left half and one on the bottom rails' right half (past the split, through the
// bench's jumpers) read the supply's 5 V. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';
const warnings = async (page) => (await page.consoleText()).split('\n').filter((l) => /WARNING|ERROR/.test(l));
const meter = (page, id) => page.eval((ed, i) => document.querySelector(`${ed} .circ-canvas [data-id=${i}] .circ-meter-text`)?.textContent, ED, id);

uiTest('#7745 em português: a new Circuit project opens on its bench, a full breadboard and its supply wired to its rails; Try it, its rails at 5 V', E, async (page) => {
  await page.setViewport(1440, 900);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.menu('Ficheiro', 'Novo Projeto…');
    await page.waitFor(() => !!document.querySelector('.dlg-overlay .kind-cards'), [], { what: 'Novo Projeto' });
    await page.click('.dlg-overlay .kind-card[data-start=circuit] input');
    await page.dialogButton('Seguinte >');
    await page.waitFor(() => document.querySelector('.dlg-overlay .wiz-main h3')?.textContent === 'Criar Novo Projeto', [], { what: 'Criar Novo Projeto' });
    await page.fill('.dlg-overlay .wiz-main input[type=text]', 'Bancada');
    await page.dialogButton('Seguinte >');
    await page.dialogButton('Concluir');
    await page.waitNoDialog();
    // (its bench opened, its breadboard and its supply drawn)
    await page.waitFor(() => window.Silinx.project?.name === 'Bancada' && window.Silinx.active?.circuitEditor, [], { what: 'its bench open' });
    await page.waitFor((ed) => document.querySelector(`${ed} .circ-canvas [data-id=BB1]`) && document.querySelector(`${ed} .circ-canvas [data-id=P1]`), [ED], { what: 'the breadboard and the supply drawn' });
    const m = await page.eval(() => window.Silinx.active.circuitEditor.getModel());
    assert.deepEqual([m.parts.map((p) => [p.id, p.type]), m.wires.length], [[['P1', 'supply'], ['BB1', 'breadboard-full']], 8]);
    // (a voltmeter on the top rails' left half, one on the bottom rails' right half, wired to their holes)
    await page.eval(() => {
      const ed = window.Silinx.active.circuitEditor, m = ed.getModel(), w = (id, a, b, color) => ({ id, points: [a, b], color });
      ed.setModel({ ...m, parts: [...m.parts, { id: 'VM1', type: 'voltmeter', x: 2, y: -8 }, { id: 'VM2', type: 'voltmeter', x: 50, y: 20 }],
        wires: [...m.wires, w('v1', [2, -8], [2, -4], 'red'), w('v2', [3, -8], [3, -3], 'black'), w('v3', [50, 20], [50, 15], 'red'), w('v4', [51, 20], [51, 14], 'black')] });
    });
    await page.click(`${ED} .circ-sim-btn`);
    await page.waitFor((ed) => document.querySelector(ed).classList.contains('circ-simulating'), [ED], { what: 'Experimentar' });
    await page.waitFor((ed) => ['VM1', 'VM2'].every((i) => document.querySelector(`${ed} .circ-canvas [data-id=${i}] .circ-meter-text`)?.textContent === '5 V'), [ED], { what: 'the rails at 5 V' });
    assert.deepEqual([await meter(page, 'VM1'), await meter(page, 'VM2')], ['5 V', '5 V']);
    await page.click(`${ED} .circ-sim-btn`);
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(await warnings(page), []);
});
