// UI (#7522): a device's row's menu in the Design tree, its Properties…: the bench opened in the Circuit editor, the
// device's part selected, its side panel the device's properties: its language (an FPGA's VHDL-93, VHDL-2008 or Verilog;
// a microcontroller's base language) and, a multi-device project's device, its Id (its name, its folder's; a single
// device's folder follows its board, #7410). In Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const CED = '.doc:not([hidden]) .circuit-editor';
// the row `sel`'s menu item `item` chosen
async function choose(page, sel, item) {
  await page.eval((s) => { const r = document.querySelector(s); r.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 40, clientY: 40 })); }, sel);
  await page.waitForSelector('body > .menu-popup');
  const items = await page.eval(() => [...document.querySelectorAll('body > .menu-popup .mi')].map((x) => x.textContent));
  await page.click('body > .menu-popup .mi', { text: item });
  return items;
}
// the side panel's node fields: its Id's value, its language's choice
const fields = (page) => page.eval((ed) => ({ id: document.querySelector(`${ed} .circ-node-in[data-prop=id]`)?.value ?? null, lang: document.querySelector(`${ed} .circ-node-in[data-prop=lang]`)?.value ?? null }), CED);

uiTest('#7522 a device\'s Properties…: its part selected on the bench, its Id and its language; a microcontroller\'s too; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'DevProps', board: 'basys2', top: '' });
  await page.openProject('DevProps');
  await page.waitFor(() => document.querySelector('#hier .row[data-key="device"]'), [], { what: 'the device\'s row' });
  const items = await choose(page, '#hier .row[data-key="device"]', 'Properties…');
  assert.ok(items.includes('Properties…') && items.includes('Design Properties…'), items.join(', '));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-node-in[data-prop=lang]`), [CED], { what: 'its Properties', timeout: 30000 });
  assert.deepEqual(await fields(page), { id: null, lang: 'vhdl-93' });   // (a single device's name its board's folder's, #7410)
  // (a multi-device project's microcontroller: its base language)
  await makeProject(env, { name: 'DevPropsUno', template: 'uart-avr' });
  await page.openProject('DevPropsUno');
  await page.waitFor(() => document.querySelector('#hier .row[data-key$=":uno"]'), [], { what: 'the Uno\'s row', timeout: 30000 });
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    const pt = await choose(page, '#hier .row[data-key$=":uno"]', 'Propriedades…');
    assert.ok(pt.includes('Propriedades…'), pt.join(', '));
    await page.waitFor((ed) => document.querySelector(`${ed} .circ-node-in[data-prop=lang]`), [CED], { what: 'the Uno\'s Properties', timeout: 30000 });
    assert.deepEqual(await fields(page), { id: 'uno', lang: 'c' });
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});
