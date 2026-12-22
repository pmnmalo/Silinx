// UI: a project's Preferred Language, VHDL-93, VHDL-2008 or Verilog (#6147, core/preferred-language.js): New Project's and
// Design Properties' select; a VHDL source's badge the project's standard ([VHDL-93], [VHDL-2008]), a Verilog one's
// [Verilog]; Design Properties from VHDL-2008 to VHDL-93, its console line, the badges again, blinky's ASM chart made again
// in it (its processes' lists, not VHDL-2008's process(all), #6820, #6880). In
// English and in Portuguese, no warnings. Both interfaces.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const L = {
  en: { next: 'Next >', finish: 'Finish', ok: 'OK', file: 'File', item: 'New Project…', project: 'Project', props: 'Design Properties…', title: 'Design Properties', lang: 'Preferred Language:', board: 'Evaluation Development Board:' },
  pt: { next: 'Seguinte >', finish: 'Concluir', ok: 'OK', file: 'Ficheiro', item: 'Novo Projeto…', project: 'Projeto', props: 'Propriedades do Desenho…', title: 'Propriedades do Desenho', lang: 'Linguagem Preferida:', board: 'Placa de Desenvolvimento:' },
};
const warnings = async page => (await page.consoleText()).split('\n').filter(l => /WARNING|ERROR/.test(l));
// the Preferred Language select of the dialog open: its value and its options
const langSelect = (page, label) => page.eval((l) => {
  const s = [...document.querySelectorAll('.dlg-overlay label')].find(x => x.textContent === l).nextElementSibling;
  return { value: s.value, options: [...s.options].map(o => [o.value, o.textContent]) };
}, label);
const setLang = (page, label, v) => page.eval((l, x) => {
  const s = [...document.querySelectorAll('.dlg-overlay label')].find(y => y.textContent === l).nextElementSibling;
  s.value = x; s.dispatchEvent(new Event('change', { bubbles: true }));
}, label, v);
// the HDL badges of the Design pane, each once
const hdlBadges = page => page.eval(() => [...new Set([...document.querySelectorAll('#hier .badge')].map(b => b.textContent).filter(t => /^(VHDL|Verilog)/.test(t)))].sort());
const OPTIONS = [['vhdl-93', 'VHDL-93'], ['vhdl-2008', 'VHDL-2008'], ['verilog', 'Verilog'], ['systemverilog', 'SystemVerilog']];

async function newProject(page, l, name) {
  await page.menu(l.file, l.item).catch(() => page.menu(l.file, L.en.item));
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .kind-cards'), [], { what: 'New Project' });
  await page.dialogButton(l.next);
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .new-project-page'), [], { what: 'Create New Project' });
  await page.fill('.dlg-overlay .wiz-main input[type=text]', name);
  await page.fill('.dlg-overlay .wiz-main select', 'blinky-fpga', { index: 0 });
  // (the board and VHDL-2008 chosen, as the user does: the example leaves them as they are set, #7930)
  await setLang(page, l.board, 'basys2');
  assert.deepEqual((await langSelect(page, l.lang)).options, OPTIONS);
  await setLang(page, l.lang, 'vhdl-2008');
  await page.dialogButton(l.next);
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .wiz-main pre'), [], { what: 'Project Summary' });
  const summary = await page.eval(() => document.querySelector('.dlg-overlay .wiz-main pre').textContent);
  assert.ok(summary.endsWith(`\n  ${l.lang} VHDL-2008`), summary);   // (in the interface's language, #9399)
  await page.dialogButton(l.finish);
  await page.waitNoDialog();
  await page.waitFor((n) => window.Silinx.project?.name === n && document.querySelectorAll('#hier .badge').length > 3, [name], { what: 'the project' });
}
async function toVhdl93(page, l) {
  await page.menu(l.project, l.props).catch(() => page.menu(l.project, 'Design Properties…'));
  await page.waitDialog(l.title);
  assert.deepEqual(await langSelect(page, l.lang), { value: 'vhdl-2008', options: OPTIONS });
  await setLang(page, l.lang, 'vhdl-93');
  await page.dialogButton(l.ok);
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project?.vhdlStandard === undefined && [...document.querySelectorAll('#hier .badge')].some(b => b.textContent === 'VHDL-93'), [], { what: 'VHDL-93 saved' });
}

uiTest('#6147 New Project in VHDL-2008: its VHDL sources\' badges [VHDL-2008], its Verilog\'s [Verilog]; Design Properties to VHDL-93, its console line, the badges [VHDL-93]', E, async (page) => {
  await newProject(page, L.en, 'Std2008');
  assert.deepEqual(await page.eval(() => [window.Silinx.project.preferredLanguage, window.Silinx.project.vhdlStandard]), ['vhdl', '2008']);
  assert.deepEqual(await hdlBadges(page), ['VHDL-2008', 'Verilog']);
  await toVhdl93(page, L.en);
  assert.deepEqual(await hdlBadges(page), ['VHDL-93', 'Verilog']);
  // (the ASM chart, its HDL VHDL-2008's process(all), made again in VHDL-93: its processes' lists, #6820, #6880)
  const lines = (await page.consoleText()).split('\n');
  assert.ok(lines.some(x => /Preferred Language: VHDL-93 \(1 drawing\(s\) now in it, their HDL made again in it\)\.$/.test(x)), lines.join('\n'));
  const hdl = await env.server.api('GET', `/api/projects/Std2008/file?path=${encodeURIComponent('basys2/src/speed_ctrl.vhd')}`, undefined, { text: true });
  assert.doesNotMatch(hdl, /process\s*\(\s*all\s*\)/i);
  assert.match(hdl, /next_state_logic : process \(state_reg, deb_f, deb_s\)/);
  assert.deepEqual(await warnings(page), []);
});

uiTest('#6147 in Portuguese: New Project\'s and Design Properties\' Linguagem Preferida, VHDL-93, VHDL-2008, Verilog; the badges; no warnings', E, async (page) => {
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await newProject(page, L.pt, 'Norma2008');
    assert.deepEqual(await hdlBadges(page), ['VHDL-2008', 'Verilog']);
    await toVhdl93(page, L.pt);
    assert.deepEqual(await hdlBadges(page), ['VHDL-93', 'Verilog']);
    assert.deepEqual(await warnings(page), []);
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
});
