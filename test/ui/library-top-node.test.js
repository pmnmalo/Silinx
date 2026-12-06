// UI (#7526): a multi-device project's node whose top is a Library module (uart-avr's FPGA, its uart moved into lib/): its
// top's row under its node's row, as the top, tagged Library; not under the System's row; the Library's row lists it, its
// own icon. In Portuguese the same rows.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
// each row of uart: the key of the row it is under, its classes, its Library tag
const rowsOf = (page) => page.eval(() => [...document.querySelectorAll('#hier .row[data-module="uart"]')].map((r) => {
  const parent = r.parentElement.parentElement.closest('li')?.querySelector(':scope > .row');
  return [parent?.dataset.key ?? null, r.classList.contains('top-mod'), r.querySelector('.row-tag[data-tag=library]')?.textContent ?? null];
}));

uiTest('#7526 a node\'s Library top under its node, as the top; not under the System; the Library\'s row its own; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'LibTopNode', template: 'uart-avr' });
  await env.server.api('POST', '/api/projects/LibTopNode/rename', { from: 'fpga/uart.vhd', to: 'lib/uart.vhd' });
  await page.openProject('LibTopNode');
  await page.waitFor(() => document.querySelector('#hier .row[data-key="library"]') && document.querySelector('#hier .row[data-key$=":fpga"]'), [], { what: 'the Library\'s and the FPGA\'s rows', timeout: 30000 });
  const rows = await rowsOf(page);
  const fpga = await page.eval(() => document.querySelector('#hier .row[data-key$=":fpga"]').dataset.key);
  assert.deepEqual(rows.sort(), [['library', false, 'Library'], [fpga, true, 'Library']].sort(), JSON.stringify(rows));
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await page.waitFor(() => document.querySelector('#hier .row[data-module="uart"] .row-tag[data-tag=library]')?.textContent === 'Biblioteca', [], { what: 'Biblioteca' });
    assert.deepEqual((await rowsOf(page)).map(([k, t]) => [k, t]).sort(), [['library', false], [fpga, true]].sort());
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});
