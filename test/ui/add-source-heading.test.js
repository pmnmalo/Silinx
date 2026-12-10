// UI (#8036, the maintainer's): Add Source's page is "New or Imported Source", in its title and in its steps list on the
// left, the same on both its tabs (New Source, Import Files: ISE's "Select Source Type" named the first only); the list of
// source types and the File name row apart (the list's border clear of the field), the dialog's height the same on both
// tabs. In Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const setLang = (page, l) => page.eval(async (x) => (await import('/js/i18n.js')).setLanguage(x), l);
// the dialog now: its page's title, its steps, its tabs (the active one in [ ]), the gap from the list's bottom to the File
// name row's top, the dialog's height
const look = (page) => page.eval(() => {
  const d = [...document.querySelectorAll('.dlg-overlay')].pop();
  const list = d.querySelector('.src-types'), name = d.querySelector('.add-source-name');
  const shown = (e) => !!e?.getClientRects().length;
  return {
    title: d.querySelector('.wiz-main h3')?.textContent,
    steps: [...d.querySelectorAll('.wiz-side .step')].map((s) => s.textContent),
    tabs: [...d.querySelectorAll('.add-source-tabs .tab')].map((t) => (t.classList.contains('active') ? `[${t.textContent}]` : t.textContent)),
    gap: shown(list) && shown(name) ? Math.round(name.getBoundingClientRect().top - list.getBoundingClientRect().bottom) : null,
    height: Math.round(d.querySelector('.dlg').getBoundingClientRect().height),
  };
});
const tab = (page, i) => page.eval((k) => [...document.querySelectorAll('.dlg-overlay .add-source-tabs .tab')][k].click(), i);

uiTest('#8036 Add Source: its page New or Imported Source on both tabs, in its title and its steps; the File name apart from the list of types; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'AsHeading', board: 'basys2' });
  await page.openProject('AsHeading');
  await page.menu('Project', 'Add Source…');
  await page.waitDialog('Add Source');
  const a = await look(page);
  assert.deepEqual({ ...a, gap: undefined, height: undefined }, { title: 'New or Imported Source', steps: ['New or Imported Source', 'Define Module'], tabs: ['[New Source]', 'Import Files'], gap: undefined, height: undefined });
  // (a module, the type first selected: its Define Module after it)
  // the list's border clear of the File name row (it touched it: 0 px before #8036)
  assert.ok(a.gap >= 12, `the gap between the list and File name: ${a.gap} px`);
  // Import Files: the same page, the same title and step, no list, the dialog's height kept
  await tab(page, 1);
  const b = await look(page);
  assert.deepEqual({ ...b, height: undefined }, { title: 'New or Imported Source', steps: ['New or Imported Source'], tabs: ['New Source', '[Import Files]'], gap: null, height: undefined });
  assert.ok(Math.abs(b.height - a.height) <= 2, `the dialog's height: ${a.height} px on New Source, ${b.height} px on Import Files`);
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  // in Portuguese
  try {
    await setLang(page, 'pt');
    await page.menu('Projeto', 'Adicionar Fonte…');
    await page.waitDialog('Adicionar Fonte');
    const c = await look(page);
    assert.deepEqual({ ...c, gap: undefined, height: undefined }, { title: 'Fonte Nova ou Importada', steps: ['Fonte Nova ou Importada', 'Definir Módulo'], tabs: ['[Nova Fonte]', 'Importar Ficheiros'], gap: undefined, height: undefined });
    assert.ok(c.gap >= 12, `the gap between the list and Nome do ficheiro: ${c.gap} px`);
    await tab(page, 1);
    assert.equal((await look(page)).title, 'Fonte Nova ou Importada');
    await page.dialogButton('Cancelar');
    await page.waitNoDialog();
  } finally {
    await setLang(page, 'en');
  }
  assert.doesNotMatch(await page.consoleText(), /WARNING|ERROR/);
});
