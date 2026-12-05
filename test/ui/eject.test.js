// UI (#7193): Eject in a drawing's module's menu (the Design pane, web/js/eject-ui.js): traffic's state diagram's HDL made a
// source of its own, src/traffic_copy.vhd, its module traffic_copy; said in the console, opened, in the project's list; a
// module written by hand has no Eject; in Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';

let env;
// (its files in the device's folder, as the product's: #7013, #7200)
process.env.SILINX_DEVICE_FOLDERS = '1';

before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const menuOf = async (page, mod) => {
  await page.eval((k) => document.querySelector(`#hier .row[data-module="${k}"]`).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 40, clientY: 40 })), mod);
  await page.waitFor(() => document.querySelector('body > .menu-popup .mi'), [], { what: 'the menu' });
  return page.eval(() => [...document.querySelectorAll('body > .menu-popup .mi')].map((m) => m.textContent.trim()));
};

uiTest('#7193 Eject: a drawing\'s HDL a source of its own, said and opened; none for a module written by hand; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'EjUi', template: 'traffic-fpga' });
  await page.openProject('EjUi');
  await page.waitFor(() => document.querySelector('#hier .row[data-module="traffic"]'), [], { what: 'traffic\'s row' });
  assert.ok((await menuOf(page, 'traffic')).includes('Eject'));
  await page.key('Escape');
  assert.ok(!(await menuOf(page, 'top')).includes('Eject'), 'its top, written by hand: none');
  await page.key('Escape');
  await menuOf(page, 'traffic');
  await page.click('body > .menu-popup .mi', { text: 'Eject' });
  await page.waitConsole(/src\/traffic\.vhd ejected as basys2\/src\/traffic_copy\.vhd: the module traffic_copy, a source of its own, no longer made from basys2\/src\/traffic\.fsm\.json \(Rename… names it\)\./);
  await page.waitFor(() => window.Silinx.active?.path === 'basys2/src/traffic_copy.vhd', [], { what: 'opened' });
  assert.match(await readWs(env, 'EjUi', 'basys2/src/traffic_copy.vhd'), /entity traffic_copy is/);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    assert.ok((await menuOf(page, 'traffic')).includes('Ejetar'));
    await page.key('Escape');
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
});
