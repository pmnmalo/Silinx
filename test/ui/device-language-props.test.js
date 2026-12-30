// UI (#7192): a device's language. The Design pane's device row shows its language as a badge (an FPGA's VHDL-93,
// VHDL-2008 or Verilog), which opens the bench; its board's Properties have one HDL language field (VHDL-93, VHDL-2008,
// Verilog) setting its part's lang and VHDL standard together; the project opened again shows the new one; in Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs, writeWs } from './harness.js';
import { BENCH_PATH } from '../../core/bench-doc.js';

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

// the board's language set in its Properties, and its drawings' HDL made in it; the bench's file then in it
const setLang = async (page, value) => {
  await page.eval((ed, v) => { const s = document.querySelector(`${ed} .circ-selection .circ-node-in[data-prop=lang]`); s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); }, ED, value);
};
const settled = (page) => page.waitFor(async (f) => {
  await (await import('/js/design.js')).projectSaved();
  const d = window.SilinxApp.findDoc(`circ:${f}`);
  return !!d && !d.dirty && !d._saving && !d._diskHeld && !window.Silinx.actions && window.SilinxApp.history.settled();   // (its command ended too, which reads the bench again)
}, [BENCH_PATH], { what: 'the bench saved' });
const asked = (page) => page.eval(() => [...document.querySelectorAll('.dlg')].map((d) => d.textContent));
for (const [name, before, after] of [['DevLangNow', 0, 0], ['DevLangLate', 600, 0], ['DevLangSlow', 0, 600]]) {
  uiTest(`#9474 the language changed twice on the open bench: its save never taken for another program's change (the project's save ${before ? 'sent late' : after ? 'answered late' : 'as it is'})`, E, async (page) => {
    await makeProject(env, { name, template: 'blinky-fpga' });
    await page.openProject(name);
    await page.eval((f) => import('/js/drawings.js').then((m) => m.openCircuit(f)), BENCH_PATH);
    await page.waitFor((ed) => document.querySelector(`${ed} .circ-canvas [data-id=F1]`), [ED], { what: 'the bench' });
    await page.eval(() => window.Silinx.active.circuitEditor.select({ id: 'F1' }));
    await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection .circ-node-in[data-prop=lang]`), [ED], { what: 'its HDL language' });
    await page.eval(async (b, a) => {
      const { api } = await import('/js/api.js'), save = api.saveProject, wait = (ms) => new Promise((r) => setTimeout(r, ms));
      api.saveProject = async (...x) => { if (b) await wait(b); const r = await save(...x); if (a) await wait(a); return r; };
    }, before, after);
    await setLang(page, 'systemverilog');
    await page.waitFor(() => document.querySelector('[data-key="device"] .badge')?.textContent === 'SystemVerilog', [], { what: 'its badge SystemVerilog' });
    await setLang(page, 'verilog');
    await page.waitFor(() => document.querySelector('[data-key="device"] .badge')?.textContent === 'Verilog', [], { what: 'its badge Verilog' });
    await page.eval(() => window.SilinxApp.saveAll());
    await settled(page);
    assert.deepEqual(await asked(page), []);
    const part = JSON.parse(await readWs(env, name, BENCH_PATH)).parts.find((x) => x.id === 'F1');
    assert.deepEqual([part.lang, part.verilogStandard, part.vhdlStandard], ['verilog', undefined, undefined]);
    // another program's change, the page not told: still asked about, not written over
    await page.eval(async () => (await import('/js/project-watch.js')).stopWatching());
    const theirs = `${await readWs(env, name, BENCH_PATH)}\n`;
    await writeWs(env, name, BENCH_PATH, theirs);
    await page.eval(async (f) => (await import('/js/app.js')).setDirty(window.SilinxApp.findDoc(`circ:${f}`), true, { user: true }), BENCH_PATH);
    assert.equal(await page.waitDialog('File Changed on Disk'), 'File Changed on Disk');
    assert.equal(await readWs(env, name, BENCH_PATH), theirs);
    await page.dialogButton('Load from Disk');
    await page.waitNoDialog();
    assert.deepEqual(page.console.filter((c) => ['warning', 'warn', 'error'].includes(c.type)).map((c) => c.text), []);
  });
}

uiTest('#9670 a Zynq board with a PS program: its HDL language changed in its Properties, nothing said against it; its program kept', E, async (page) => {
  await makeProject(env, { name: 'DevLangZynq', template: 'uart-zynq' });
  await page.openProject('DevLangZynq');
  await page.eval((f) => import('/js/drawings.js').then((m) => m.openCircuit(f)), BENCH_PATH);
  await page.waitFor((ed) => document.querySelector(ed) && window.Silinx.active.circuitEditor?.getModel().parts.some((p) => p.label === 'zybo'), [ED], { what: 'the bench' });
  await page.eval(() => { const c = window.Silinx.active.circuitEditor; c.select({ id: c.getModel().parts.find((p) => p.label === 'zybo').id }); });
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection .circ-node-in[data-prop=lang]`), [ED], { what: 'its HDL language' });
  const said = page.console.length;
  await setLang(page, 'verilog');
  await page.waitFor(() => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.label === 'zybo').lang === 'verilog', [], { what: 'its part Verilog' });
  await page.eval(() => window.SilinxApp.saveAll());
  await settled(page);
  const part = JSON.parse(await readWs(env, 'DevLangZynq', BENCH_PATH)).parts.find((p) => p.label === 'zybo');
  assert.deepEqual([part.lang, part.ps], ['verilog', 'zybo/ps/main.c']);
  assert.deepEqual(page.console.slice(said).filter((c) => /^(warn|error)/.test(c.type)).map((c) => c.text), []);
  assert.equal(await page.eval(() => /cannot run in/.test(document.body.textContent)), false);
});
