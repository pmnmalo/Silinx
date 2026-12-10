// UI (#7629, the maintainer's): a multi-device project's device's HDL language, (default). Its board's Properties' HDL
// language has (default) first (as Variant has): chosen, its part has no language of its own and follows the project's
// Preferred Language, its badge in the Design pane saying it (Verilog here); its own again (VHDL-93), its badge that;
// (default) shown as it opens again. A single device's (its project's language its part's, #7191) has none. Portuguese:
// (predefinido). No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs, writeWs } from './harness.js';
import { BENCH_PATH } from '../../core/system-doc.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';
const SEL = `${ED} .circ-selection .circ-node-in[data-prop=lang]`;
// the fpga row's language badge
const badge = (page) => page.eval(() => { const r = [...document.querySelectorAll('#hier .row')].find((x) => x.querySelector('.lbl')?.textContent.trim() === 'fpga'); return [...(r?.querySelectorAll('.badge') ?? [])].map((b) => b.textContent).find((t) => /VHDL|Verilog/.test(t)) ?? null; });
const part = async () => JSON.parse(await readWs(env, 'LangDef', BENCH_PATH)).parts.find((x) => x.label === 'fpga');
// its Properties' HDL language: the bench open on its parts, F1 selected; [value, options]
async function field(page) {
  await page.eval((f) => import('/js/drawings.js').then((m) => m.openCircuit(f)), BENCH_PATH);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-comp-btn`), [ED], { what: 'the bench' });
  if (await page.eval((ed) => document.querySelector(`${ed} .circ-comp-btn`).classList.contains('active'), ED)) await page.click(`${ED} .circ-comp-btn`);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-canvas [data-id=F1]`), [ED], { what: 'its parts' });
  await page.eval(() => window.Silinx.active.circuitEditor.select({ id: 'F1' }));
  await page.waitFor((s) => document.querySelector(s), [SEL], { what: 'its HDL language' });
  return page.eval((s) => { const x = document.querySelector(s); return [x.value, [...x.options].map((o) => [o.value, o.textContent])]; }, SEL);
}
const choose = (page, v) => page.eval((s, val) => { const x = document.querySelector(s); x.value = val; x.dispatchEvent(new Event('change', { bubbles: true })); }, SEL, v);
async function saved(page, ok, what) {
  await page.eval(() => window.SilinxApp.saveAll());
  for (let t = Date.now(); !ok(await part()); await new Promise((r) => setTimeout(r, 100))) if (Date.now() - t > 15000) assert.fail(what);
}

uiTest('#7629 a device\'s HDL language (default): the project\'s, its badge following; its own again; none for a single device; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'LangDef', template: 'uart-fpga-pico' });
  // (the project's Preferred Language Verilog; its FPGA's own VHDL-2008)
  const pj = JSON.parse(await readWs(env, 'LangDef', 'silinx.json'));
  delete pj.vhdlStandard;
  await writeWs(env, 'LangDef', 'silinx.json', JSON.stringify({ ...pj, preferredLanguage: 'verilog' }, null, 2));
  await page.openProject('LangDef');
  await page.leftTab('design');
  await page.waitFor(() => !!document.querySelector('#hier .row .badge'), [], { what: 'its rows' });
  assert.equal(await badge(page), 'VHDL-2008');
  assert.deepEqual(await field(page), ['vhdl-2008', [['', '(default)'], ['vhdl-93', 'VHDL-93'], ['vhdl-2008', 'VHDL-2008'], ['verilog', 'Verilog'], ['systemverilog', 'SystemVerilog']]]);
  // (default): none of its own, the project's Verilog
  await choose(page, '');
  await saved(page, (p) => p.lang === undefined && p.vhdlStandard === undefined, 'its language taken off');
  await page.waitFor((b) => { const r = [...document.querySelectorAll('#hier .row')].find((x) => x.querySelector('.lbl')?.textContent.trim() === 'fpga'); return [...(r?.querySelectorAll('.badge') ?? [])].some((x) => x.textContent === b); }, ['Verilog'], { what: 'its badge the project\'s' });
  // (its own again: VHDL-93)
  await choose(page, 'vhdl-93');
  await saved(page, (p) => p.lang === 'vhdl' && p.vhdlStandard === undefined, 'its own VHDL-93');
  await page.waitFor((b) => { const r = [...document.querySelectorAll('#hier .row')].find((x) => x.querySelector('.lbl')?.textContent.trim() === 'fpga'); return [...(r?.querySelectorAll('.badge') ?? [])].some((x) => x.textContent === b); }, ['VHDL-93'], { what: 'its badge VHDL-93' });
  // ((default) again, shown so as the project opens again; in Portuguese)
  await choose(page, '');
  await saved(page, (p) => p.lang === undefined, 'taken off again');
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await page.openProject('LangDef');
    const [v, opts] = await field(page);
    assert.deepEqual([v, opts[0]], ['', ['', '(predefinido)']]);
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  // (a single device's: its project's language its part's, no (default))
  await makeProject(env, { name: 'LangOne', template: 'blinky-fpga' });
  await page.openProject('LangOne');
  assert.deepEqual((await field(page))[1].map(([x]) => x), ['vhdl-93', 'vhdl-2008', 'verilog', 'systemverilog']);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 180000 });
