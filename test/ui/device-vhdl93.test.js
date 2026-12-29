// UI (#7710, the maintainer's): a multi-device project's FPGA in VHDL-93 (its Properties' HDL language) in a VHDL-2008
// project: its modules' badges VHDL-93; a new drawing under it (its row's [Add Source], one panel, #7615) made in
// VHDL-93, its model no VHDL-2008 standard, its row's badge VHDL-93, its HDL no process(all); the device in VHDL-2008
// again: the drawing's model and badge VHDL-2008, then VHDL-93 once more. In Portuguese. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';
import { BENCH_PATH } from '../../core/bench-doc.js';
import { pickSourceType } from './new-source-helpers.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';
const SEL = `${ED} .circ-selection .circ-node-in[data-prop=lang]`;
// (its FPGA's src/, beside another device too, #11291)
const PN = 'fpga/src/ctl.pn.json';

// a row's badges, waited for (the Design pane drawn again after a change, a moment later)
const badgesBe = (page, lbl, want) => page.waitFor((l, w) => { const r = [...document.querySelectorAll('#hier .row')].find((x) => x.querySelector('.lbl')?.textContent.trim() === l); return JSON.stringify(r ? [...r.querySelectorAll('.badge')].map((b) => b.textContent) : null) === JSON.stringify(w); }, [lbl, want], { what: `${lbl}: ${want.join(' ')}`, timeout: 30000 });
const part = async () => JSON.parse(await readWs(env, 'Vhdl93', BENCH_PATH)).parts.find((x) => x.label === 'fpga');
// the FPGA's HDL language set in its Properties (the bench open on its parts, F1 selected), saved
async function deviceLanguage(page, v) {
  await page.eval((f) => import('/js/drawings.js').then((m) => m.openCircuit(f)), BENCH_PATH);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-comp-btn`), [ED], { what: 'the bench' });
  // (its default view, the boards and their cables, turned on once loaded: waited for before it is turned off, #8357)
  await page.eval(() => window.Silinx.active.circuitEditor.ready);
  if (await page.eval((ed) => document.querySelector(`${ed} .circ-comp-btn`).classList.contains('active'), ED)) await page.click(`${ED} .circ-comp-btn`);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-canvas [data-id=F1]`), [ED], { what: 'its parts' });
  await page.eval(() => window.Silinx.active.circuitEditor.select({ id: 'F1' }));
  await page.waitFor((s) => document.querySelector(s), [SEL], { what: 'its HDL language' });
  await page.eval((s, val) => { const x = document.querySelector(s); x.value = val; x.dispatchEvent(new Event('change', { bubbles: true })); }, SEL, v);
  await page.eval(() => window.SilinxApp.saveAll());
  const want = v === 'vhdl-2008' ? '2008' : undefined;
  for (let t = Date.now(); (await part()).vhdlStandard !== want || (await part()).lang !== 'vhdl'; await new Promise((r) => setTimeout(r, 100))) if (Date.now() - t > 30000) assert.fail(`the FPGA in ${v}`);
  await page.leftTab('design');
}
const model = async () => JSON.parse(await readWs(env, 'Vhdl93', PN));
const until = async (ok, what) => { for (let t = Date.now(); !(await ok()); await new Promise((r) => setTimeout(r, 100))) if (Date.now() - t > 30000) assert.fail(what); };

uiTest('#7710 a VHDL-93 FPGA in a VHDL-2008 project: its modules and a new drawing under it in VHDL-93, following it to VHDL-2008 and back; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'Vhdl93', template: 'uart-fpga-pico' });
  assert.equal(JSON.parse(await readWs(env, 'Vhdl93', 'silinx.json')).vhdlStandard, '2008');
  await page.openProject('Vhdl93');
  await page.leftTab('design');
  await page.waitFor(() => !!document.querySelector('#hier .row .badge'), [], { what: 'its rows' });
  await badgesBe(page, 'fpga', ['VHDL-2008']);
  await badgesBe(page, 'uart', ['VHDL-2008']);
  // the FPGA in VHDL-93: its module's badge VHDL-93, not the project's VHDL-2008
  await deviceLanguage(page, 'vhdl-93');
  await badgesBe(page, 'uart', ['VHDL-93']);
  await badgesBe(page, 'fpga', ['VHDL-93']);
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    // a Petri net under it, by its row's [Add Source], in Portuguese
    await page.eval(() => [...document.querySelectorAll('#hier .row')].find((x) => x.querySelector('.lbl')?.textContent.trim() === 'fpga').querySelector('.row-tag[data-tag=add]').click());
    await page.waitDialog('Adicionar Fonte');
    await pickSourceType(page, 'Rede de Petri');
    await page.fill('.dlg-overlay .add-source-name input[type=text]', 'ctl');
    await page.dialogButton('Concluir');
    await page.waitNoDialog();
    await page.waitFor((f) => (window.Silinx.fileTree || []).includes(f), [PN], { what: PN, timeout: 30000 });
    await page.waitFor(() => (window.Silinx.fileTree || []).includes('fpga/src/ctl.vhd'), [], { what: 'its HDL', timeout: 30000 });
    // (its editor, opened by Add Source and not waited for there: open before the bench is, #8591)
    await page.waitFor((f) => String(window.Silinx.active?.id || '').endsWith(`:${f}`), [PN], { what: 'its editor', timeout: 30000 });
    // (VHDL-93: no standard in its model, its badge, its HDL with no process(all))
    assert.equal((await model()).vhdlStandard, undefined);
    await page.waitFor(() => { const r = [...document.querySelectorAll('#hier .row')].find((x) => x.querySelector('.lbl')?.textContent.trim() === 'ctl'); return [...(r?.querySelectorAll('.badge') ?? [])].some((b) => b.textContent === 'VHDL-93'); }, [], { what: 'ctl\'s badge VHDL-93', timeout: 30000 });
    assert.ok(!/process\s*\(\s*all\s*\)/i.test(await readWs(env, 'Vhdl93', 'fpga/src/ctl.vhd')), 'no process(all)');
    assert.equal(JSON.parse(await readWs(env, 'Vhdl93', 'silinx.json')).sourceLanguage?.[PN], undefined, 'no language of its own: it follows its device');
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  // the FPGA in VHDL-2008: the net follows it (its model, its badge, process(all)); VHDL-93 again
  await deviceLanguage(page, 'vhdl-2008');
  await until(async () => (await model()).vhdlStandard === '2008', 'the net in VHDL-2008');
  await page.waitFor(() => { const r = [...document.querySelectorAll('#hier .row')].find((x) => x.querySelector('.lbl')?.textContent.trim() === 'ctl'); return [...(r?.querySelectorAll('.badge') ?? [])].some((b) => b.textContent === 'VHDL-2008'); }, [], { what: 'ctl\'s badge VHDL-2008', timeout: 30000 });
  await deviceLanguage(page, 'vhdl-93');
  await until(async () => (await model()).vhdlStandard === undefined, 'the net in VHDL-93 again');
  await until(async () => !/process\s*\(\s*all\s*\)/i.test(await readWs(env, 'Vhdl93', 'fpga/src/ctl.vhd')), 'its HDL VHDL-93 again');
  await badgesBe(page, 'uart', ['VHDL-93']);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 180000 });
