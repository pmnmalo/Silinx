// UI: Project Properties (#6808), the project's own properties out of Design Properties (the device's): opened from the
// project's row's menu in the Design pane (where it replaces Design Properties…) and from the Project menu; its Name renamed
// as Rename Project… does (a name refused said under it, OK refused), its Project Mode as Change Mode… does
// (test/ui/design-properties-mode.test.js); Design Properties without them. In Portuguese. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const labels = (page) => page.eval(() => [...document.querySelectorAll('.dlg-overlay .form-grid > label')].filter((l) => l.style.display !== 'none').map((l) => l.textContent));
const setName = (page, v) => page.eval((x) => { const i = document.querySelector('.dlg-overlay input.project-name'); i.value = x; i.dispatchEvent(new Event('input')); }, v);
const warnings = async (page) => (await page.consoleText()).split('\n').filter((l) => /WARNING|ERROR/.test(l));
const rowMenu = async (page, label) => {
  await page.rightClick('#hier .row .lbl', { text: label });
  const items = await page.waitFor(() => { const m = [...document.querySelectorAll('body > .menu-popup .mi')].map((i) => i.textContent.trim()); return m.length ? m : null; }, [], { what: 'the menu' });
  return items;
};

uiTest('#6808 Project Properties from the project\'s row: its name and mode; renamed; a name refused; Design Properties the device\'s', E, async (page) => {
  await makeProject(env, { name: 'PropsA', template: 'gates-fpga' });
  await makeProject(env, { name: 'PropsTaken' });
  await page.openProject('PropsA');
  await page.leftTab('design');
  const items = await rowMenu(page, 'PropsA');
  assert.ok(items.includes('Project Properties…') && !items.includes('Design Properties…'), items.join(', '));
  await page.click('body > .menu-popup .mi', { text: 'Project Properties…' });
  await page.waitDialog('Project Properties');
  await page.waitFor(() => !document.querySelector('.dlg-overlay .mode-note')?.dataset.busy, [], { what: 'the note' });
  assert.deepEqual(await labels(page), ['Name:', 'Project Mode:']);
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay input.project-name').value), 'PropsA');
  // a name taken: said, OK refused
  await setName(page, 'PropsTaken');
  await page.dialogButton('OK');
  await page.waitFor(() => document.querySelector('.dlg-overlay .rename-project-error')?.textContent, [], { what: 'the refusal' });
  assert.match(await page.eval(() => document.querySelector('.dlg-overlay .rename-project-error').textContent), /PropsTaken/);
  assert.equal(await page.dialogCount(), 1);
  // another: renamed, kept open
  await setName(page, 'PropsB');
  await page.dialogButton('OK');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project?.name === 'PropsB', [], { what: 'renamed' });
  const list = (await env.server.api('GET', '/api/projects')).map((p) => p.name);
  assert.ok(list.includes('PropsB') && !list.includes('PropsA'));
  // the Project menu has it too; Design Properties there: the device's, no name nor mode
  await page.menu('Project', 'Project Properties…');
  await page.waitDialog('Project Properties');
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  await page.menu('Project', 'Design Properties…');
  await page.waitDialog('Design Properties');
  const dp = await labels(page);
  assert.ok(!dp.includes('Name:') && !dp.includes('Project Mode:') && dp.includes('Toolchain:'), dp.join(', '));
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  assert.deepEqual(await warnings(page), []);
});

uiTest('#6808 in Portuguese: Propriedades do Projeto, its labels; Propriedades do Desenho the device\'s', E, async (page) => {
  await makeProject(env, { name: 'PropsPt', template: 'gates-fpga' });
  await page.openProject('PropsPt');
  await page.leftTab('design');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    const items = await rowMenu(page, 'PropsPt');
    assert.ok(items.includes('Propriedades do Projeto…') && !items.includes('Propriedades do Desenho…'), items.join(', '));
    await page.click('body > .menu-popup .mi', { text: 'Propriedades do Projeto…' });
    await page.waitDialog('Propriedades do Projeto');
    assert.deepEqual(await labels(page), ['Nome:', 'Modo do Projeto:']);
    await page.dialogButton('Cancelar');
    await page.waitNoDialog();
    await page.menu('Projeto', 'Propriedades do Desenho…');
    await page.waitDialog('Propriedades do Desenho');
    assert.ok((await labels(page)).includes('Cadeia de ferramentas:'));
    await page.dialogButton('Cancelar');
    await page.waitNoDialog();
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  assert.deepEqual(await warnings(page), []);
});
