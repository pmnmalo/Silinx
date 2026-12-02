// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// UI (#6590, the bench-only design's phase 3, step 2): the modes as what a project's circuits may hold. A Circuit
// project's circuit: the Parts panel has no Boards, no Shields and no Instruments. A Board project's: no Boards off its bench
// (#6809), nor on its bench, which holds its board (#6834); no Instruments. A System project's bench: all. Change Mode down from a System holding two boards and a
// cable: refused, said in its note (in Portuguese too), its Change Mode off. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';
const C = JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'c', parts: [{ id: 'D1', type: 'led', x: 0, y: 0 }], wires: [] });
// the Parts panel's groups (their titles)
const groups = (page) => page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-lib-title > span:first-child`)].map((s) => s.textContent), ED);
async function openCircuit(page, name, file) {
  await page.setViewport(1440, 900);
  await page.openProject(name);
  await page.eval((f) => window.SilinxApp.openFile(f), file);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-lib-part`), [ED], { what: 'the Parts panel' });
}
const place = (page, type) => page.eval(async (ed, t) => {
  document.querySelector(`${ed} .circ-lib-part[data-part="${t}"]`).click();
  const s = document.querySelector(`${ed} .circ-canvas`), r = s.getBoundingClientRect();
  s.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: r.left + r.width * 0.3, clientY: r.top + r.height * 0.4 }));
}, ED, type);
const problems = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR|AVISO|ERRO)/.test(l)));

uiTest('#6590 the Parts panel by mode: a Circuit project\'s no boards, shields nor instruments; a Board project\'s one board; a System\'s all', E, async (page) => {
  await makeProject(env, { name: 'ModeC', kind: 'design', files: { 'src/c.circ.json': C } });
  await openCircuit(page, 'ModeC', 'src/c.circ.json');
  const c = await groups(page);
  for (const g of ['Boards', 'Shields', 'Instruments']) assert.ok(!c.includes(g), `${g}: ${c.join(', ')}`);
  assert.ok(c.includes('Breadboards'), c.join(', '));
  // (a Board project: a circuit other than its bench no Boards, its bench's alone, #6809; its bench holding its board
  // already, #6834: no Boards either, a Board project's one board; no Instruments)
  await makeProject(env, { name: 'ModeB', template: 'blinky-fpga', files: { 'src/c.circ.json': C } });
  await openCircuit(page, 'ModeB', 'src/c.circ.json');
  const b = await groups(page);
  assert.ok(!b.includes('Boards') && !b.includes('Instruments'), b.join(', '));
  await page.eval(() => window.SilinxApp.openFile('bench/bench.circ.json'));
  await page.waitFor(() => window.Silinx.active?.path === 'bench/bench.circ.json' && document.querySelector('.doc:not([hidden]) .circuit-editor .circ-lib-part'), [], { what: 'its bench' });
  assert.deepEqual(await page.eval(() => window.Silinx.active.circuitEditor.getModel().parts.map((p) => p.type)), ['fpga-basys2']);
  const bb = await groups(page);
  assert.ok(!bb.includes('Boards') && !bb.includes('Instruments'), bb.join(', '));
  // (a System project's bench: all)
  await makeProject(env, { name: 'ModeS', template: 'uart-avr' });
  await openCircuit(page, 'ModeS', 'bench/bench.circ.json');
  const s = await groups(page);
  for (const g of ['Boards', 'Instruments']) assert.ok(s.includes(g), `${g}: ${s.join(', ')}`);
  assert.deepEqual(await problems(page), []);
});

uiTest('#6590 Change Mode down from a System holding two boards and a cable: refused and said, Change Mode off; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'ModeDown', template: 'uart-avr' });
  await page.openProject('ModeDown');
  await page.menu('Project', 'Change Mode…');
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .mode-note'), [], { what: 'Change Mode' });
  await page.click('.dlg-overlay .kind-card[data-mode=board] input');
  const said = "the project 'ModeDown' cannot go down to Board: it holds 2 boards (uno, fpga): a Board project holds one, 1 link (serial), which a Board project has not; take them off its bench first (nothing is changed)";
  await page.waitFor((t) => document.querySelector('.dlg-overlay .mode-note')?.textContent.includes(t), [said], { what: 'the refusal' });
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .dlg-buttons .btn.primary').disabled), true);
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await page.waitFor(() => /^o projeto 'ModeDown' não pode descer para Placa: tem 2 placa\(s\) \(uno, fpga\): um projeto de Placa tem uma, 1 ligação\(ões\) \(serial\), que um projeto de Placa não tem; tire-os da sua bancada primeiro \(nada é alterado\)$/.test(document.querySelector('.dlg-overlay .mode-note')?.textContent.trim() ?? ''), [], { what: 'Portuguese' });
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
});
