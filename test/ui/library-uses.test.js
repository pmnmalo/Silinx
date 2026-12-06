// UI (#7492): a Library module's rows where it is used, in the Design pane's one tree: a virtual chip of it on the bench a
// row under the bench (its label : its module), tagged Library; a drawing a device lists in its Modules, its program not
// instantiating it, a row under that device, tagged Library, opening the one Library file; in Portuguese Biblioteca.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { setupUi, uiTest, makeProject, ROOT } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
// a row's label and its Library tag's text, the rows `sel`'s
const tagged = (page, sel) => page.eval((s) => [...document.querySelectorAll(s)].map((r) => [r.querySelector('.lbl').textContent, r.querySelector('.row-tag[data-tag=library]')?.textContent ?? null]), sel);
const lang = (page, l) => page.eval(async (x) => (await import('/js/i18n.js')).setLanguage(x), l);

uiTest('#7492 a Library module\'s rows where it is used: a chip on the bench, a device\'s listed drawing; opened, its Library file; Portuguese', E, async (page) => {
  // (pong, its debounce the Library's, a chip of it on the bench)
  await makeProject(env, { name: 'LibUse', template: 'pong-fpga' });
  await env.server.api('POST', '/api/projects/LibUse/rename', { from: 'basys2/src/debounce.v', to: 'lib/debounce.v' });
  const path = `${env.server.workspace}/LibUse/bench.circ.json`, bench = JSON.parse(fs.readFileSync(path, 'utf8'));
  bench.parts.push({ id: 'U9', type: 'module:debounce', x: 0, y: 400 });
  fs.writeFileSync(path, JSON.stringify(bench, null, 2));
  await page.openProject('LibUse');
  await page.waitFor(() => document.querySelector('#hier .row[data-key="m:chip:U9"]'), [], { what: 'the chip\'s row', timeout: 30000 });
  assert.deepEqual(await tagged(page, '#hier .row[data-key="m:chip:U9"]'), [['U9 : debounce', 'Library']]);
  // (uart-avr's Uno lists the Library's traffic drawing, its program not instantiating it: its row under the Uno)
  await makeProject(env, { name: 'LibUno', template: 'uart-avr', files: { 'lib/traffic.fsm.json': fs.readFileSync(`${ROOT}/examples/traffic-fpga/src/traffic.fsm.json`, 'utf8') } });
  const p2 = `${env.server.workspace}/LibUno/bench.circ.json`, b2 = JSON.parse(fs.readFileSync(p2, 'utf8'));
  b2.parts.find((p) => p.label === 'uno').modules = ['traffic'];
  fs.writeFileSync(p2, JSON.stringify(b2, null, 2));
  await page.openProject('LibUno');
  await page.waitFor(() => document.querySelector('#hier .row[data-key="m:uno:traffic"]'), [], { what: 'the Uno\'s Library row', timeout: 30000 });
  assert.deepEqual(await tagged(page, '#hier .row[data-key="m:uno:traffic"]'), [['traffic', 'Library']]);
  assert.ok(await page.eval(() => !!document.querySelector('#hier .row[data-key$=":uno"]')?.closest('li').querySelector('.row[data-key="m:uno:traffic"]')), 'under the Uno');
  await page.eval(() => document.querySelector('#hier .row[data-key="m:uno:traffic"]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
  await page.waitFor(() => window.Silinx.active?.path === 'lib/traffic.fsm.json', [], { what: 'the Library file open' });
  try {
    await lang(page, 'pt');
    await page.waitFor(() => document.querySelector('#hier .row[data-key="m:uno:traffic"] .row-tag[data-tag=library]')?.textContent === 'Biblioteca', [], { what: 'Biblioteca' });
  } finally {
    await lang(page, 'en');
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});
