// UI (#7615, the maintainer's): Add Source's New Source one panel (its steps list on the left again, #7794: add-source-steps.test.js): the type list and the File name under it,
// no Location, no language, no Summary; Finish makes the source where Add Source was asked from: the device's (the
// selected row's, the project's default place: its src/), the bench's [Add Source] the root's src/, the Library's lib/;
// a module's Define Module page and a test bench's unit under test after the panel. In Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';
import { pickSourceType } from './new-source-helpers.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const setLang = (page, l) => page.eval(async (x) => (await import('/js/i18n.js')).setLanguage(x), l);
// the dialog now: its steps list, its page's title, its fields' labels, its selects, its buttons
const panel = (page) => page.eval(() => {
  const d = [...document.querySelectorAll('.dlg-overlay')].pop();
  return {
    steps: [...d.querySelectorAll('.wiz-side .step')].map((s) => s.textContent), title: d.querySelector('.wiz-main h3')?.textContent,
    labels: [...d.querySelectorAll('.wiz-main .add-source-name label')].map((l) => l.textContent), selects: d.querySelectorAll('.wiz-main select').length,
    buttons: [...d.querySelectorAll('.dlg-buttons .btn')].filter((b) => b.getClientRects().length).map((b) => `${b.textContent.trim()}${b.disabled ? ' (disabled)' : ''}`),
  };
});
// a source `type` named `name` from the dialog open: its panel's Finish (a module: Next >, Define Module, Finish)
async function make(page, type, name, { next = 'Next >', finish = 'Finish' } = {}) {
  await pickSourceType(page, type);
  await page.fill('.dlg-overlay .add-source-name input[type=text]', name);
  if (/^(Module|Módulo)/.test(type)) { await page.dialogButton(next); await page.waitFor(() => document.querySelectorAll('.dlg-overlay .wiz-main table.grid').length === 1, [], { what: 'Define Module' }); }
  await page.dialogButton(finish);
  await page.waitNoDialog();
}

uiTest('#7615 Add Source one panel: the type and its file name, Finish makes it at its place; a module\'s Define Module after it; the bench\'s and the Library\'s places; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'NsPanel', board: 'basys2' });
  await page.openProject('NsPanel');
  await page.menu('Project', 'Add Source…');
  await page.waitDialog('Add Source');
  await pickSourceType(page, 'Memory Initialization File (.mem)');
  assert.deepEqual(await panel(page), { steps: ['New or Imported Source'], title: 'New or Imported Source', labels: ['File name:'], selects: 0, buttons: ['Wizard > (disabled)', '< Back (disabled)', 'Finish', 'Cancel'] });
  // (an invalid name: said beside its fields, the panel kept)
  await page.dialogButton('Finish');
  await page.waitFor(() => /Enter a valid file name/.test(document.querySelector('.dlg-overlay').innerText), [], { what: 'the name refused' });
  await make(page, 'Memory Initialization File (.mem)', 'm1');
  await page.waitConsole(/^Created Memory Initialization File \(\.mem\) 'basys2\/src\/m1\.mem'\.$/m);
  assert.equal(typeof await readWs(env, 'NsPanel', 'basys2/src/m1.mem'), 'string');
  // a module: Next > to its Define Module, then Finish; in the project's language
  await page.menu('Project', 'Add Source…');
  await page.waitDialog('Add Source');
  await pickSourceType(page, 'Module (HDL)');
  assert.deepEqual((await panel(page)).buttons, ['Wizard >', '< Back (disabled)', 'Next >', 'Cancel']);
  await make(page, 'Module (HDL)', 'alu');
  await page.waitConsole(/^Created Module \(HDL\) \(VHDL-93\) 'basys2\/src\/alu\.vhd'\.$/m);
  // the bench's [Add Source]: the root's src/
  await page.leftTab('design');
  await page.eval(() => document.querySelector('#hier .row[data-key="project"] .row-tag[data-tag=add]').click());
  await page.waitDialog('Add Source');
  await make(page, 'Module (HDL)', 'glue');
  await page.waitConsole(/^Created Module \(HDL\) \(VHDL-93\) 'src\/glue\.vhd'\.$/m);
  // the Library's: lib/
  await page.eval(async () => { (await import('/js/wizards.js')).newSourceWizard({ node: 'lib' }); });
  await page.waitDialog('Add Source');
  await make(page, 'Boolean Algebra', 'common');
  await page.waitFor(() => (window.Silinx.fileTree || []).includes('lib/common.bool.json'), [], { what: 'lib/common.bool.json' });
  // in Portuguese: the panel's hint, its label and its buttons
  try {
    await setLang(page, 'pt');
    await page.menu('Projeto', 'Adicionar Fonte…');
    await page.waitDialog('Adicionar Fonte');
    await pickSourceType(page, 'Ficheiro de Inicialização de Memória (.mem)');
    assert.deepEqual(await panel(page), { steps: ['Fonte Nova ou Importada'], title: 'Fonte Nova ou Importada', labels: ['Nome do ficheiro:'], selects: 0, buttons: ['Assistente > (disabled)', '< Anterior (disabled)', 'Concluir', 'Cancelar'] });
    assert.match(await page.eval(() => document.querySelector('.dlg-overlay .add-source-new .hint').textContent), /^Selecione o tipo da nova fonte e dê nome ao seu ficheiro\.$/);
    await make(page, 'Ficheiro de Inicialização de Memória (.mem)', 'm2', { finish: 'Concluir' });
    await page.waitFor(() => (window.Silinx.fileTree || []).includes('basys2/src/m2.mem'), [], { what: 'basys2/src/m2.mem' });
  } finally {
    await setLang(page, 'en');
  }
  assert.doesNotMatch(await page.consoleText(), /WARNING|ERROR/);
});
