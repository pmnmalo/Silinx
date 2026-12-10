// UI: SystemVerilog, a Preferred Language (#8034, phase 2): chosen in Design Properties, the device's badge
// [SystemVerilog]; New Source's module and test bench .sv, their badges [SystemVerilog]; a drawing's HDL SystemVerilog
// (phase 4: the drawing wizards' five choices, a new state diagram's HDL .sv, its badge); Check Syntax's warning on
// SystemVerilog in a .v file; in Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { pickSourceType } from './new-source-helpers.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const waitBadges = (page, name, want) => page.waitFor((n, w) => {
  const r = [...document.querySelectorAll('#hier .row')].find((x) => x.querySelector('.lbl')?.textContent === n);
  return r && [...r.querySelectorAll('.badge')].map((b) => b.textContent).join('|') === w.join('|');
}, [name, want], { what: `${name}: ${want.join(' ')}` });
// the dialog's Language field: its options' values, and the disabled ones
const langField = (page) => page.eval(() => {
  const l = [...document.querySelectorAll('.dlg-overlay label')].find((x) => /^(Language|Linguagem):$/.test(x.textContent.trim()));
  const e = l?.nextElementSibling;
  return e?.tagName === 'SELECT' ? { values: [...e.options].map((o) => o.value), disabled: [...e.options].filter((o) => o.disabled).map((o) => o.value) } : null;
});
const settle = (page) => page.eval(async () => { let c; do { c = window.Silinx.reloadChain; await c; } while (c !== window.Silinx.reloadChain); });

uiTest('#8034 SystemVerilog: Design Properties\' Preferred Language, the device\'s badge; New Source\'s .sv files and badges; a drawing\'s SystemVerilog; a .v file\'s SystemVerilog said', E, async (page) => {
  await makeProject(env, { name: 'Sv', board: 'basys2' });
  await page.openProject('Sv');
  // Design Properties: SystemVerilog, the fourth choice
  await page.menu('Project', 'Design Properties…');
  await page.waitDialog('Design Properties');
  const pref = await page.eval(() => {
    const p = [...document.querySelectorAll('.dlg-overlay label')].find((x) => x.textContent === 'Preferred Language:').nextElementSibling;
    const values = [...p.options].map((o) => o.value);
    p.value = 'systemverilog'; p.dispatchEvent(new Event('change'));
    return values;
  });
  assert.deepEqual(pref, ['vhdl-93', 'vhdl-2008', 'verilog', 'systemverilog']);
  await page.dialogButton('OK');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project.verilogStandard === 'sv' && window.Silinx.project.preferredLanguage === 'verilog', [], { what: 'the project in SystemVerilog' });
  await settle(page);
  await waitBadges(page, 'Basys2', ['SystemVerilog']);
  // New Source: a module, .sv, its badge
  await page.menu('Project', 'Add Source…');
  await page.waitDialog('Add Source');
  await pickSourceType(page, 'Module (HDL)');
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'msv');
  await page.dialogButton('Next >');
  await page.waitFor(() => document.querySelector('.dlg-overlay .wiz-main h3')?.textContent === 'Define Module', [], { what: 'Define Module' });
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitConsole(/Created Module \(HDL\) \(SystemVerilog\) 'basys2\/src\/msv\.sv'\./);
  await waitBadges(page, 'msv', ['SystemVerilog']);
  await settle(page);
  // a drawing's wizard: the five choices, SystemVerilog one (#8034's phase 4); the Module Wizard's five
  for (const [mod, fn, title, values] of [['modwizard', 'schematicWizard', 'Schematic Wizard', ['', 'vhdl-93', 'vhdl-2008', 'verilog', 'systemverilog']],
    ['modwizard', 'moduleWizard', 'Module Wizard', ['', 'vhdl-93', 'vhdl-2008', 'verilog', 'systemverilog']]]) {
    await page.eval((m, f) => { import(`/js/${m}.js`).then((x) => x[f]()); }, mod, fn);
    await page.waitDialog(title);
    assert.deepEqual(await langField(page), { values, disabled: [] }, title);
    await page.dialogButton('Cancel');
    await page.waitNoDialog();
  }
  // a state diagram: its HDL SystemVerilog (.sv), its badge SystemVerilog (its schematic's too, #7839)
  await page.menu('Project', 'Add Source…');
  await page.waitDialog('Add Source');
  await pickSourceType(page, 'Finite State Machine (FSM)');
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'ctl');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.fileTree.includes('basys2/src/ctl.sv'), [], { what: 'its HDL in SystemVerilog' });
  await settle(page);
  await waitBadges(page, 'ctl', ['FSM', 'Schematic', 'SystemVerilog']);
  // SystemVerilog in a .v file: Check Syntax says it, its file to be renamed .sv
  await env.server.api('PUT', `/api/projects/Sv/file?path=${encodeURIComponent('basys2/src/mv.v')}`, 'module mv(input logic a, output logic y);\n  always_comb y = a;\nendmodule\n');   // (registered)
  await page.eval(() => window.SilinxApp.reloadProject());
  await settle(page);
  await page.waitFor(() => window.Silinx.fileTree.includes('basys2/src/mv.v'), [], { what: 'mv.v in the project' });
  await page.eval(async () => (await import('/js/processes.js')).checkSyntax('mv'));
  await page.waitConsole(/WARNING:Silinx - "basys2\/src\/mv\.v" Line 1: SystemVerilog construct 'logic' in a Verilog file: rename it \.sv/);
  await page.waitConsole(/WARNING:Silinx - "basys2\/src\/mv\.v" Line 2: SystemVerilog construct 'always_comb' in a Verilog file: rename it \.sv/);
  // in Portuguese: the badge and the choice as they are (names), the Language field's label translated
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await waitBadges(page, 'msv', ['SystemVerilog']);
    await page.eval(() => { import('/js/modwizard.js').then((x) => x.moduleWizard()); });
    await page.waitFor(() => [...document.querySelectorAll('.dlg-overlay label')].some((x) => x.textContent.trim() === 'Linguagem:'), [], { what: 'in Portuguese' });
    assert.equal(await page.eval(() => document.querySelector('.dlg-overlay option[value="systemverilog"]')?.textContent), 'SystemVerilog');
    await page.dialogButton('Cancelar');
    await page.waitNoDialog();
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
});
