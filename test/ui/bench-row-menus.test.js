// UI (#7567): Check Bench and Emulate Bench are the bench's: on the multi-device project's row (its bench, its top), once
// each; not on a device's row (its Open kept: the bench opened) nor on a module's; in Portuguese too. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
async function menu(page, label) {
  await page.treeRow('#hier', label, { right: true, exact: true });
  await page.waitForSelector('body > .menu-popup');
  const items = await page.eval(() => [...document.querySelectorAll('body > .menu-popup .mi .lbl')].map((m) => m.textContent.trim()));
  await page.closeMenus();
  return items;
}
const bench = (items, check, emulate) => items.filter((i) => i === check || i === emulate);

uiTest('#7567 Check Bench and Emulate Bench on the bench\'s row only, once each; not on a device\'s nor a module\'s; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'BenchMenus', template: 'uart-avr' });
  await page.openProject('BenchMenus');
  await page.leftTab('design');
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent.trim() === 'uart'), [], { what: 'its rows' });
  assert.deepEqual(bench(await menu(page, 'BenchMenus'), 'Check Bench', 'Emulate Bench'), ['Check Bench', 'Emulate Bench']);
  for (const row of ['fpga', 'uno', 'uart', 'button : debounce']) {
    const items = await menu(page, row);
    assert.deepEqual(bench(items, 'Check Bench', 'Emulate Bench'), [], `${row}: ${items.join(', ')}`);
  }
  // (a device's row: its bench opened still)
  assert.ok((await menu(page, 'fpga')).includes('Open'));
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    assert.deepEqual(bench(await menu(page, 'BenchMenus'), 'Verificar a Bancada', 'Emular a Bancada'), ['Verificar a Bancada', 'Emular a Bancada']);
    assert.deepEqual(bench(await menu(page, 'fpga'), 'Verificar a Bancada', 'Emular a Bancada'), []);
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
});
