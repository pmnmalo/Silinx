// UI (#8289): Part Info, a circuit part's datasheet, opened from a part's menu on the canvas (a 7408 on blinky-fpga's
// bench: its pins, its AND truth table, its TTL levels; the board: its chip and Show inside's wiring) and from a row of
// the Parts panel (a right-click: the 7400's); a 4504's two supplies (#9236), there and in
// Properties; in Portuguese, its labels translated. No errors.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const ED = '.doc:not([hidden]) .circuit-editor';
const DLG = '.pi-dlg .pi-body';
const rows = (page, sel) => page.eval((s) => [...document.querySelectorAll(s)].map((r) => [...r.cells].map((c) => c.textContent).join(' ')), sel);
const heads = (page) => page.eval((d) => [...document.querySelectorAll(`${d} h3`)].map((x) => x.textContent), DLG);
async function closeIt(page) {
  await page.click('.pi-dlg .dlg-buttons button');
  await page.waitFor((d) => !document.querySelector(d), [DLG], { what: 'Part Info closed' });
}
// the part `id`'s menu ▸ Part Info…
async function fromCanvas(page, id, label = 'Part Info…') {
  await page.eval((x) => window.Silinx.active.circuitEditor.reveal({ id: x }), id);
  await page.rightClick(`${ED} [data-kind=part][data-id=${id}]`);
  await page.waitFor(() => document.querySelector('.menu-popup'), [], { what: 'the part\'s menu' });
  await page.click('.menu-popup .mi', { text: label });
}

uiTest('#8289 Part Info: a part\'s menu and the Parts panel\'s row; a gate IC, a board; Portuguese', () => env, async (page) => {
  await makeProject(env, { name: 'PartInfo', template: 'blinky-fpga' });
  await page.openProject('PartInfo');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor(() => window.Silinx.active?.path === 'bench.circ.json' && !!window.Silinx.active.circuitEditor, [], { what: 'the bench' });
  await page.eval(() => {
    const ed = window.Silinx.active.circuitEditor, m = ed.getModel();
    ed.applyModel({ ...m, parts: [...m.parts, { id: 'U3', type: '7408', x: 80, y: 60 }] }, { mine: true });
  });
  await page.waitFor((ed) => !!document.querySelector(`${ed} [data-kind=part][data-id=U3]`), [ED], { what: 'U3 drawn' });

  // ---- a 7408: its pins, its function, its truth table, its electrical notes
  await fromCanvas(page, 'U3');
  await page.waitFor((d) => document.querySelector(d)?.dataset.part === '7408', [DLG], { what: '7408\'s Part Info' });
  assert.match(await page.eval((d) => document.querySelector(`${d} .pi-head`).textContent, DLG), /^Quad 2-input AND \(7408\) — Integrated circuit$/);
  assert.deepEqual(await heads(page), ['Pins', 'Function', 'Truth table', 'Supply and electrical']);
  const pins = await rows(page, `${DLG} .pi-pins tbody tr`);
  assert.equal(pins[0], '1 1A input Input of gate 1');
  assert.equal(pins[2], '3 1Y output Output of gate 1');
  assert.equal(pins[13], '14 VCC supply +5 V ');
  assert.deepEqual(await rows(page, `${DLG} .pi-truth tbody tr`), ['0 0 0', '0 1 0', '1 0 0', '1 1 1']);
  assert.ok((await page.eval((d) => document.querySelector(`${d} .pi-electrical`).textContent, DLG)).includes('Input levels: VIH ≥ 2.0 V (a 1), VIL ≤ 0.8 V (a 0)'));
  await closeIt(page);

  // ---- the board: its chip, Show inside's wiring, its family's datasheet
  const board = await page.eval(() => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.type === 'fpga-basys2').id);
  await fromCanvas(page, board);
  await page.waitFor((d) => document.querySelector(d)?.dataset.part === 'fpga-basys2', [DLG], { what: 'the Basys2\'s Part Info' });
  // (its simulation's notes, #5499, once its engines' modules are read; each engine's, under its name)
  await page.waitFor((d) => !!document.querySelector(`${d} .pi-fidelity`), [DLG], { what: 'its simulation' });
  assert.deepEqual(await heads(page), ['Pins', 'Its chip', 'Simulation', 'Datasheets']);
  const notes = () => page.eval((d) => ({ engines: [...document.querySelectorAll(`${d} h4`)].map((x) => x.textContent), omits: [...document.querySelectorAll(`${d} .pi-omits`)].map((x) => x.textContent) }), DLG);
  assert.deepEqual(await notes(), { engines: ['Compiled engine', 'Event-driven engine'], omits: ["Not simulated: the gates' and wires' delays; clocks other than the main one",
    "Not simulated: the board's clocks other than the main one; the speed of the board: it is for short windows"] });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor((d) => [...document.querySelectorAll(`${d} h3`)].some((x) => x.textContent === 'Simulação'), [DLG], { what: 'its simulation in Portuguese' });
  assert.deepEqual(await notes(), { engines: ['Motor compilado', 'Motor por eventos'], omits: ['Não simulado: os atrasos das portas e das ligações; os relógios além do principal',
    'Não simulado: os relógios da placa além do principal; a velocidade da placa: serve para janelas curtas'] });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.match(await page.eval((d) => document.querySelector(`${d} .pi-chip`).textContent, DLG), /^XC3S250E CP132/);
  assert.ok((await rows(page, `${DLG} .pi-wiring tbody tr`)).includes('B2 JA1 inout'));
  await closeIt(page);

  // ---- the Parts panel: a right-click on the 7400's row
  await page.fill(`${ED} .circ-search`, '7400');
  await page.eval((ed) => document.querySelector(`${ed} .circ-search`).dispatchEvent(new Event('input')), ED);
  await page.rightClick(`${ED} .circ-lib-part[data-part="7400"]`);
  await page.click('.menu-popup .mi', { text: 'Part Info…' });
  await page.waitFor((d) => document.querySelector(d)?.dataset.part === '7400', [DLG], { what: '7400\'s Part Info' });
  assert.deepEqual(await rows(page, `${DLG} .pi-truth tbody tr`), ['0 0 1', '0 1 1', '1 0 1', '1 1 0']);
  await closeIt(page);

  // ---- a sequential IC: its function table (core/ic-tables.js)
  await page.fill(`${ED} .circ-search`, '74161');
  await page.eval((ed) => document.querySelector(`${ed} .circ-search`).dispatchEvent(new Event('input')), ED);
  await page.rightClick(`${ED} .circ-lib-part[data-part="74161"]`);
  await page.click('.menu-popup .mi', { text: 'Part Info…' });
  await page.waitFor((d) => document.querySelector(d)?.dataset.part === '74161', [DLG], { what: '74161\'s Part Info' });
  assert.deepEqual(await heads(page), ['Pins', 'Function', 'Function table', 'Supply and electrical']);
  const ft = await rows(page, `${DLG} .pi-function tbody tr`);
  assert.equal(ft[2], '1 1 1 1 ↑ X count up');
  await page.waitFor((d) => /^RCO = 1 while ENT = 1/.test(document.querySelector(`${d} .pi-section:nth-of-type(3) .pi-note`)?.textContent || ''), [DLG], { what: 'its note' });

  // ---- in Portuguese, the 74161's too
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor((d) => [...document.querySelectorAll(`${d} h3`)].some((x) => x.textContent === 'Tabela de funções'), [DLG], { what: 'its table translated' });
  assert.equal((await rows(page, `${DLG} .pi-function tbody tr`))[2], '1 1 1 1 ↑ X conta para cima');
  await closeIt(page);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));

  // ---- a level shifter's two supplies (#9236), in its Part Info and under its pinout in Properties; in Portuguese
  await page.fill(`${ED} .circ-search`, '4504');
  await page.eval((ed) => document.querySelector(`${ed} .circ-search`).dispatchEvent(new Event('input')), ED);
  await page.rightClick(`${ED} .circ-lib-part[data-part="4504"]`);
  await page.click('.menu-popup .mi', { text: 'Part Info…' });
  await page.waitFor((d) => document.querySelector(d)?.dataset.part === '4504', [DLG], { what: '4504\'s Part Info' });
  const about = () => page.eval((d) => [...document.querySelectorAll(`${d} .pi-about`)].map((x) => x.textContent).join(' '), DLG);
  assert.match(await about(), /Two supplies: VCC \(pin 1\) for its inputs' level, VDD \(pin 16\) for its outputs'/);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor((d) => [...document.querySelectorAll(`${d} .pi-about`)].some((x) => x.textContent.startsWith('Duas alimentações: ')), [DLG], { what: 'its note translated' });
  await closeIt(page);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  await page.eval(() => {
    const ed = window.Silinx.active.circuitEditor, m = ed.getModel();
    ed.applyModel({ ...m, parts: [...m.parts, { id: 'U4', type: '4504', x: 100, y: 60 }] }, { mine: true });
    ed.reveal({ id: 'U4' });
  });
  await page.waitFor((ed) => [...document.querySelectorAll(`${ed} .circ-info .circ-note`)].some((x) => x.textContent.startsWith('Two supplies: ')), [ED], { what: 'the note in Properties' });

  // ---- in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await fromCanvas(page, 'U3', 'Informação da Peça…');
    await page.waitFor((d) => document.querySelector(d)?.dataset.part === '7408', [DLG], { what: '7408\'s Informação da Peça' });
    await page.waitFor((d) => document.querySelector(`${d} h3`)?.textContent === 'Pinos', [DLG], { what: 'translated' });
    assert.deepEqual(await heads(page), ['Pinos', 'Função', 'Tabela de verdade', 'Alimentação e características elétricas']);
    const pt = await rows(page, `${DLG} .pi-pins tbody tr`);
    assert.equal(pt[0], '1 1A entrada Entrada da porta 1');
    assert.equal(await page.eval(() => document.querySelector('.pi-dlg .dlg-title span').textContent), 'Informação da Peça');
    assert.ok((await page.eval((d) => document.querySelector(`${d} .pi-electrical`).textContent, DLG)).includes('Níveis de entrada: VIH ≥ 2,0 V (um 1), VIL ≤ 0,8 V (um 0)'));
    await closeIt(page);
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
});
