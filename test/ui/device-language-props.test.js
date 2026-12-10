// UI (#7192): a device's language. The Design pane's device row shows its language as a badge (an FPGA's VHDL-93,
// VHDL-2008 or Verilog), which opens the bench; its board's Properties have one HDL language field (VHDL-93, VHDL-2008,
// Verilog) setting its part's lang and VHDL standard together; the project opened again shows the new one; in Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';
import { BENCH_PATH } from '../../core/system-doc.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';
const deviceBadges = (page) => page.eval(() => [...document.querySelectorAll('#tree [data-key="device"] .badges .badge, .tree [data-key="device"] .badges .badge')].map((b) => [b.textContent, b.title]));

uiTest('#7192 a device\'s language: its badge on its row, its Properties\' HDL language setting its part\'s; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'DevLang', template: 'blinky-fpga' });
  await page.openProject('DevLang');
  await page.waitFor(() => document.querySelector('[data-key="device"] .badge'), [], { what: 'the device row\'s badge' });
  assert.deepEqual(await deviceBadges(page), [['VHDL-2008', 'Its language: change it in its Properties, on the bench']]);
  // (the badge opens the bench; its board's Properties)
  await page.eval(() => document.querySelector('[data-key="device"] .badge').click());
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-canvas [data-id=F1]`), [ED], { what: 'the bench' });
  await page.eval(() => window.Silinx.active.circuitEditor.select({ id: 'F1' }));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection .circ-node-in[data-prop=lang]`), [ED], { what: 'its HDL language' });
  assert.deepEqual(await page.eval((ed) => { const s = document.querySelector(`${ed} .circ-selection .circ-node-in[data-prop=lang]`); return [s.value, [...s.options].map((o) => o.value)]; }, ED), ['vhdl-2008', ['vhdl-93', 'vhdl-2008', 'verilog', 'systemverilog']]);
  // (SystemVerilog, #8034: its part Verilog with its standard sv, its badge; then Verilog, the standard taken off)
  await page.eval((ed) => { const s = document.querySelector(`${ed} .circ-selection .circ-node-in[data-prop=lang]`); s.value = 'systemverilog'; s.dispatchEvent(new Event('change', { bubbles: true })); }, ED);
  await page.waitFor(() => { const p = window.Silinx.active.circuitEditor.getModel().parts.find((x) => x.id === 'F1'); return p.lang === 'verilog' && p.verilogStandard === 'sv' && p.vhdlStandard === undefined; }, [], { what: 'its part in SystemVerilog' });
  await page.waitFor(() => document.querySelector('[data-key="device"] .badge')?.textContent === 'SystemVerilog', [], { what: 'its badge SystemVerilog' });
  await page.eval((ed) => { const s = document.querySelector(`${ed} .circ-selection .circ-node-in[data-prop=lang]`); s.value = 'verilog'; s.dispatchEvent(new Event('change', { bubbles: true })); }, ED);
  await page.waitFor(() => { const p = window.Silinx.active.circuitEditor.getModel().parts.find((x) => x.id === 'F1'); return p.lang === 'verilog' && p.vhdlStandard === undefined && p.verilogStandard === undefined; }, [], { what: 'its part\'s language' });
  await page.eval(() => window.SilinxApp.saveAll());
  for (let t = Date.now(); JSON.parse(await readWs(env, 'DevLang', BENCH_PATH)).parts.find((x) => x.id === 'F1').lang !== 'verilog'; await new Promise((r) => setTimeout(r, 100))) if (Date.now() - t > 15000) assert.fail('saved');
  // (opened again: its badge Verilog; in Portuguese, its field's label)
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.openProject('DevLang');
    await page.waitFor(() => document.querySelector('[data-key="device"] .badge')?.textContent === 'Verilog', [], { what: 'its badge Verilog' });
    assert.equal(await page.eval(() => document.querySelector('[data-key="device"] .badge').title), 'A sua linguagem: mude-a nas suas Propriedades, na bancada');
    await page.eval((f) => import('/js/drawings.js').then((m) => m.openCircuit(f)), BENCH_PATH);
    await page.waitFor((ed) => document.querySelector(`${ed} .circ-canvas [data-id=F1]`), [ED], { what: 'the bench' });
    await page.eval(() => window.Silinx.active.circuitEditor.select({ id: 'F1' }));
    await page.waitFor((ed) => [...document.querySelectorAll(`${ed} .circ-selection label, ${ed} .circ-selection .circ-prop-label, ${ed} .circ-selection *`)].some((x) => x.childElementCount === 0 && x.textContent.trim() === 'Linguagem HDL'), [ED], { what: 'its label in Portuguese' });
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
});
