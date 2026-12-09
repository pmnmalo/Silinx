// UI (#7983): the selftest example, the board's switches, LEDs, display and buttons checked: New Project lists it last of
// the FPGA examples, in Portuguese too; made from it, the Design pane shows its top and its display, VHDL; its test bench
// run (Simulate Behavioral Model, run all): Simulation finished OK, no warning.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const SEL = '.dlg-overlay .wiz-main select';
const rows = (page) => page.eval(() => [...document.querySelectorAll('#hier .row')].filter((r) => r.querySelector('.badge'))
  .map((r) => `${r.querySelector('.lbl').textContent.trim()} ${[...r.querySelectorAll('.badge')].map((b) => `[${b.textContent}${b.classList.contains('base') ? '*' : ''}]`).join(' ')}`));
const setLanguage = (page, l) => page.eval(async (x) => (await import('/js/i18n.js')).setLanguage(x), l);
// the last example shown (the System examples, after it, hidden for an FPGA project, #4702)
const last = (page, text) => page.waitFor((s, t) => [...document.querySelector(s).options].filter((o) => !o.hidden).pop().textContent === t, [SEL, text], { what: text });

uiTest('#7983 New Project from the selftest example: listed last, in Portuguese too; its Design pane; its test bench passes', E, async (page) => {
  await page.menu('File', 'New Project…');
  await page.waitDialog('New Project Wizard');
  await page.dialogButton('Next >');   // (its kind: With an FPGA)
  await page.waitFor((s) => document.querySelector(s)?.options.length > 1, [SEL], { what: 'Start from' });
  await last(page, 'Example: selftest-fpga');
  await setLanguage(page, 'pt');
  await last(page, 'Exemplo: selftest-fpga');
  await setLanguage(page, 'en');
  await last(page, 'Example: selftest-fpga');
  await page.fill(SEL, 'selftest-fpga', { index: 0 });
  // (its board and language chosen, the example's own: an example follows those the user set, #7930)
  await page.eval((sets) => { for (const [l, v] of sets) { const s = [...document.querySelectorAll('.dlg-overlay .form-grid > label')].find((x) => x.textContent === l).nextElementSibling; s.value = v; s.dispatchEvent(new Event('change')); } },
    [['Evaluation Development Board:', 'basys2'], ['Preferred Language:', 'vhdl']]);
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'Selftest');
  await page.dialogButton('Next >');
  await page.waitFor(() => document.querySelector('.dlg-overlay .wiz-main h3')?.textContent === 'Project Summary');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project?.name === 'Selftest', [], { what: 'the project open' });
  await page.waitFor(() => ['selftest', 'display'].every((n) => window.SilinxApp.S.modules.some((m) => m.name === n)), [], { what: 'every module', timeout: 30000 });
  assert.deepEqual(await rows(page), ['Selftest [Circuit*]', 'Basys2 [VHDL-93]', 'selftest [VHDL-93*]', 'u_display : display [VHDL-93*]']);
  // the test bench, Simulate Behavioral Model (run all)
  await page.setView('sim');
  await page.treeRow('#hier', 'tb_selftest');
  await page.treeRow('#procs', 'Simulate Behavioral Model', { dbl: true, exact: true });
  await page.waitFor(() => /^isim:/.test(window.Silinx.active?.id || '') && window.Silinx.active.view && !window.Silinx.active.view.state.running, [], { timeout: 30000, what: 'ISim ready' });
  await page.fill('.doc:not([hidden]) .isim-cmdline input', 'run all');
  await page.key('Enter');
  const out = await page.waitFor(() => { const t = Array.from(document.querySelector('.doc:not([hidden]) .isim-console')?.children || [], (e) => e.textContent).join('\n'); return /^isim:/.test(window.Silinx.active?.id || '') && /Simulation finished OK|ERROR/.test(t) ? t : null; }, [], { timeout: 90000, what: 'the simulation' });
  assert.match(out, /Simulation finished OK/);
  assert.doesNotMatch(out, /ERROR|Warning/i);
  assert.doesNotMatch(await page.consoleText(), /WARNING|ERROR/);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
});
