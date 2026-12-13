// UI (#7794, the maintainer's): Add Source's steps list on the left again, the wizards' look (the Silinx title, its steps,
// the one shown highlighted), so that Add Source and the wizard it opens read as one flow: New or Imported Source, a
// module's Define Module after it; the wizard it opens lists New or Imported Source first (done), then its own steps; < Back
// to Add Source, its list again. A wizard not opened by Add Source (the Clocking Wizard reopened from its module) has its own steps only.
// The one panel of #7615 kept: the File name on it, no Location, no language. In Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { pickSourceType, newSourceWizardOf, waitNewSourcePage } from './new-source-helpers.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const setLang = (page, l) => page.eval(async (x) => (await import('/js/i18n.js')).setLanguage(x), l);
// the dialog's steps list now: its title, its steps (the one shown in [ ]), and the page's title
const side = (page) => page.eval(() => {
  const d = [...document.querySelectorAll('.dlg-overlay')].pop(), s = d.querySelector('.wiz-side');
  return {
    logo: s?.querySelector('.logo')?.textContent ?? null, shown: !!s?.getClientRects().length,
    steps: [...(s?.querySelectorAll('.step') || [])].map((e) => (e.classList.contains('cur') ? `[${e.textContent}]` : e.textContent)),
    page: d.querySelector('.wiz-main h3')?.textContent,
  };
});

uiTest('#7794 Add Source\'s steps list on the left, as the wizard it opens: New or Imported Source, Define Module; the wizard\'s list after Add Source\'s step; < Back; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'AsSteps', board: 'basys2' });
  await page.openProject('AsSteps');
  await page.menu('Project', 'Add Source…');
  await page.waitDialog('Add Source');
  // a type with no page of its own: one step
  await pickSourceType(page, 'Memory Initialization File (.mem)');
  assert.deepEqual(await side(page), { logo: 'Silinx', shown: true, steps: ['[New or Imported Source]'], page: 'New or Imported Source' });
  // a module: Define Module after it, the list following the type
  await pickSourceType(page, 'Module (HDL)');
  assert.deepEqual((await side(page)).steps, ['[New or Imported Source]', 'Define Module']);
  await page.fill('.dlg-overlay .add-source-name input[type=text]', 'alu');
  await page.dialogButton('Next >');
  await waitNewSourcePage(page, 'Define Module');
  assert.deepEqual((await side(page)).steps, ['New or Imported Source', '[Define Module]']);
  await page.dialogButton('< Back');
  await waitNewSourcePage(page, 'New or Imported Source');
  // Wizard >: the Module Wizard, Add Source's step first (done), then its own, its first one shown
  await page.dialogButton('Wizard >');
  await page.waitDialog('Module Wizard');
  assert.deepEqual(await side(page), { logo: 'Silinx', shown: true, steps: ['New or Imported Source', '[Inputs and Outputs]', 'Kind of Logic', 'Summary'], page: 'Inputs and Outputs' });
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .wiz-side .step.done')?.textContent), 'New or Imported Source');
  // < Back on its first page: Add Source again, its list as before
  await page.dialogButton('< Back');
  await page.waitDialog('Add Source');
  await waitNewSourcePage(page, 'New or Imported Source');
  assert.deepEqual((await side(page)).steps, ['[New or Imported Source]', 'Define Module']);
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  // a wizard not opened by Add Source: its own steps only (the Clocking Wizard made, then reopened from its module)
  await newSourceWizardOf(page, 'Clock Manager (DCM / PLL)', 'clkgen', 'Clocking Wizard');
  assert.deepEqual((await side(page)).steps, ['New or Imported Source', '[Input Clock]', 'Output Clocks', 'Summary']);
  for (const t of ['Output Clocks', 'Summary']) {
    await page.dialogButton('Next >');
    await waitNewSourcePage(page, t);
  }
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor(() => (window.Silinx.fileTree || []).includes('basys2/src/clkgen.vhd'), [], { what: 'basys2/src/clkgen.vhd' });
  // (its text read too, which says the wizard that made it: the tree can list it first, #8319)
  await page.waitFor(async () => (await import('/js/wizard-modules.js')).wizardLabelOf('basys2/src/clkgen.vhd') === 'Clocking Wizard', [], { what: 'clkgen.vhd known as the Clocking Wizard\'s' });
  await page.eval(async () => { (await import('/js/wizard-modules.js')).openWizardModule('basys2/src/clkgen.vhd'); });
  await page.waitDialog('Clocking Wizard');
  assert.deepEqual((await side(page)).steps, ['[Name and Language]', 'Input Clock', 'Output Clocks', 'Summary']);   // (its page of the name: not named by Add Source)
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  // in Portuguese: the steps translated
  try {
    await setLang(page, 'pt');
    await page.menu('Projeto', 'Adicionar Fonte…');
    await page.waitDialog('Adicionar Fonte');
    await pickSourceType(page, 'Módulo (HDL)');
    assert.deepEqual(await side(page), { logo: 'Silinx', shown: true, steps: ['[Fonte Nova ou Importada]', 'Definir Módulo'], page: 'Fonte Nova ou Importada' });
    await page.fill('.dlg-overlay .add-source-name input[type=text]', 'alu2');
    await page.dialogButton('Assistente >');
    await page.waitDialog('Assistente de Módulo');
    assert.deepEqual((await side(page)).steps, ['Fonte Nova ou Importada', '[Entradas e Saídas]', 'Tipo de Lógica', 'Resumo']);
    await page.dialogButton('Cancelar');
    await page.waitNoDialog();
  } finally {
    await setLang(page, 'en');
  }
  assert.doesNotMatch(await page.consoleText(), /WARNING|ERROR/);
});
