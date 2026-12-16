// UI (#5111): the lock example, every kind of source in one project: New Project lists it last but one of the examples (selftest-fpga last, #7983), in
// Portuguese too; made from it, the Design pane shows each module once, its drawing first (the schematic, the state
// diagram, the truth table, the Petri net, the ASM chart; the C and the C++; no circuit in an FPGA, #8042), its HDL's badge last; its
// test bench run (Simulate Behavioral Model, run all): Simulation finished OK. Both interfaces. No warnings.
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
// the Design pane's rows once they are what is expected (drawn after the project's modules are known), else as they are after 15 s
async function rowsSettled(page, want) {
  for (let t = Date.now(); Date.now() - t < 15000; await new Promise((r) => setTimeout(r, 200))) {
    const got = await rows(page);
    if (JSON.stringify(got) === JSON.stringify(want)) return got;
  }
  return rows(page);
}
const setLanguage = (page, l) => page.eval(async (x) => (await import('/js/i18n.js')).setLanguage(x), l);

uiTest('#5111 New Project from the lock example: every kind of source in the Design pane, its test bench passes; Portuguese', E, async (page) => {
  await page.menu('File', 'New Project…');
  await page.waitDialog('New Project Wizard');
  await page.dialogButton('Next >');   // (its kind: With an FPGA)
  await page.waitFor((s) => document.querySelector(s)?.options.length > 1, [SEL], { what: 'Start from' });
  // (the last one shown but one, selftest-fpga after it, #7983: the System examples, after them, hidden for an FPGA project, #4702)
  const last = () => page.eval((s) => [...document.querySelector(s).options].filter((o) => !o.hidden).at(-2).textContent, SEL);
  assert.equal(await last(), 'Example: lock-fpga');
  await setLanguage(page, 'pt');
  await page.waitFor((s) => [...document.querySelector(s).options].filter((o) => !o.hidden).at(-2).textContent === 'Exemplo: lock-fpga', [SEL], { what: 'Portuguese' });
  await setLanguage(page, 'en');
  await page.waitFor((s) => [...document.querySelector(s).options].filter((o) => !o.hidden).at(-2).textContent === 'Example: lock-fpga', [SEL], { what: 'English again' });
  await page.fill(SEL, 'lock-fpga', { index: 0 });
  // (its board and language chosen, the example's own: an example follows those the user set, #7930)
  await page.eval((sets) => { for (const [l, v] of sets) { const s = [...document.querySelectorAll('.dlg-overlay .form-grid > label')].find((x) => x.textContent === l).nextElementSibling; s.value = v; s.dispatchEvent(new Event('change')); } },
    [['Evaluation Development Board:', 'basys2'], ['Preferred Language:', 'vhdl-2008']]);
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'Lock');
  await page.dialogButton('Next >');
  await page.waitFor(() => document.querySelector('.dlg-overlay .wiz-main h3')?.textContent === 'Project Summary');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project?.name === 'Lock', [], { what: 'the project open' });
  await page.waitFor(() => ['top', 'control', 'lock', 'digit_ok', 'alarm', 'timer', 'sync', 'penalty', 'typed', 'debounce', 'sevenseg'].every((n) => window.SilinxApp.S.modules.some((m) => m.name === n)), [], { what: 'every module', timeout: 30000 });
  // (the wizard's last step, the example's first document, its bench, opened: opened after ISim it would hide ISim's tab, #8727)
  await page.waitFor(() => !!window.SilinxApp.findDoc('circ:bench.circ.json')?.circuitEditor, [], { what: 'the bench open' });
  // (the project's row first, its bench, #6834; sync a schematic: an FPGA takes no circuit, #8042; its rows once drawn)
  const want = ['Lock [Circuit*]', 'Basys2 [VHDL-2008]', 'top [VHDL-2008*]', 'u_clear : debounce [VHDL-2008*]', 'u_control : control [Schematic*] [VHDL-2008]', 'u_alarm : alarm [Petri*] [FSM] [VHDL-2008]',
    'u_check : digit_ok [Algebra*] [Schematic] [VHDL-2008]', 'u_lock : lock [FSM*] [Schematic] [VHDL-2008]', 'u_timer : timer [ASM*] [VHDL-2008]', 'u_display : sevenseg [Verilog*] [VHDL-2008]',
    'u_enter : debounce [VHDL-2008*]', 'u_penalty : penalty [C*] [VHDL-2008]', 'u_sync : sync [Schematic*] [VHDL-2008]',
    'u_typed : typed [C++*] [ASM] [VHDL-2008]'];
  assert.deepEqual(await rowsSettled(page, want), want);
  // the test bench, Simulate Behavioral Model (longer than ISim's first run: run all)
  await page.setView('sim');
  await page.treeRow('#hier', 'tb_lock');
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
