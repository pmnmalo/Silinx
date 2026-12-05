// UI: the Design pane's context menus (#7198: web/js/design-menus.js, out of web/js/design.js, loaded when one opens): the
// project's row, a module's and a file's (the Files page's) right-clicked, each its menu with its items as before; in
// Portuguese. No console error.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const items = (page) => page.eval(() => [...document.querySelectorAll('body > .menu-popup .mi')].map((x) => x.textContent.trim()));
const close = (page) => page.eval(() => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
async function menuOf(page, sel, index = 0) {
  await page.rightClick(sel, { index });
  await page.waitForSelector('body > .menu-popup');
  const r = await items(page);
  await close(page);
  await page.waitFor(() => !document.querySelector('body > .menu-popup'), [], { what: 'the menu closed' });
  return r;
}

uiTest('#7198 the Design pane\'s menus: the project\'s, a module\'s, a file\'s, as before; Portuguese', () => env, async (page) => {
  await makeProject(env, { name: 'MenusPj', template: 'blinky-fpga' });
  await page.openProject('MenusPj');
  await page.leftTab('design');
  await page.waitFor(() => document.querySelector('#hier .row[data-key^="m:"]'), [], { what: 'the module\'s row' });
  const proj = await menuOf(page, '#hier .row[data-key="project"]');
  for (const x of ['Rename Project…', 'Close Project']) assert.ok(proj.includes(x), `${x} in ${proj}`);
  const mod = await menuOf(page, '#hier .row[data-key^="m:"]');
  for (const x of ['Open', 'Rename…', 'Check Syntax']) assert.ok(mod.includes(x), `${x} in ${mod}`);
  await page.leftTab('files');
  const i = await page.waitFor(() => [...document.querySelectorAll('#files-page tr')].findIndex((tr) => /\.vhd$/.test(tr.cells[0]?.textContent ?? '')) + 1, [], { what: 'an HDL file' }) - 1;
  const file = await menuOf(page, '#files-page tr', i);
  for (const x of ['Open', 'Rename…', 'Duplicate…', 'Remove from Project', 'Remove and Delete Files…', 'Check Syntax', 'Source Properties…', 'Add to Project…']) assert.ok(file.includes(x), `${x} in ${file}`);
  assert.ok(!file.includes('Delete File…'), file.join(' | '));   // (a file of the project: its two removals, #7399)
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    const pt = await menuOf(page, '#files-page tr', i);
    assert.ok(pt.includes('Remover e Apagar Ficheiros…') && pt.includes('Propriedades da Fonte…') && !pt.includes('Apagar Ficheiro…'), pt.join(', '));
    assert.ok(!pt.includes('Remove and Delete Files…'));
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});
