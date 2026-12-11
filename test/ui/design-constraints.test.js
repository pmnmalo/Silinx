// UI (#8069): each device's constraints files in the Design pane, under the device's row after its modules: a single device
// project's (blinky-fpga's top.ucf), a multi-device project's FPGA node's (i2c-avr's fpga/i2c_leds.ucf), its processor's
// none; opened by a double-click, and by its menu's Open in I/O Pin Planning, in I/O Pin Planning with its Table, Board and
// Text views; no warnings; Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
const lang = (page, l) => page.eval(async (x) => (await import('/js/i18n.js')).setLanguage(x), l);

// the constraints file's row: its label, its device's row's label, the label of the row before it
const rowOf = (page, path) => page.waitFor((p) => {
  const r = document.querySelector(`#hier .row[data-constraints="${p}"]`);
  if (!r) return null;
  const li = r.closest('li'), dev = li.parentElement.closest('li');
  return { label: r.querySelector('.lbl').textContent, device: dev.querySelector(':scope > .row .lbl').textContent, before: li.previousElementSibling?.querySelector(':scope > .row .lbl')?.textContent ?? null, last: !li.nextElementSibling };
}, [path], { what: `the row of ${path}` });
// the document in front: its id, its title, its views' buttons
const front = (page, id) => page.waitFor((x) => {
  const d = window.Silinx.active;
  if (d?.id !== x) return null;
  const el = document.querySelector('.doc:not([hidden]) .pp-view') ? document.querySelector('.doc:not([hidden])') : null;
  return el ? { title: d.title, views: [...el.querySelectorAll('.pp-view')].map((b) => b.textContent) } : null;
}, [id], { what: `${id} in front` });
const closeFront = (page) => page.eval(async () => { const a = await import('/js/app.js'); await a.closeDoc(window.Silinx.active); });
// the row's menu: its items' labels; its first chosen
async function menuOf(page, path) {
  await page.treeRow('#hier', path.split('/').pop(), { right: true, exact: true });
  return page.waitFor(() => { const m = document.querySelector('body > .menu-popup'); return m ? [...m.querySelectorAll('[role=menuitem]')].map((i) => i.textContent.trim()) : null; }, [], { what: 'its menu' });
}

uiTest('#8069 a single device\'s constraints file in the Design pane, after its top; opened in I/O Pin Planning', E, async (page) => {
  await makeProject(env, { name: 'UcfRow', template: 'blinky-fpga' });
  await page.openProject('UcfRow');
  const path = await page.eval(() => window.Silinx.project.constraints);
  assert.deepEqual(await rowOf(page, path), { label: 'top.ucf', device: 'Basys2', before: 'top', last: true });
  await page.treeRow('#hier', 'top.ucf', { dbl: true, exact: true });
  assert.deepEqual(await front(page, 'pins'), { title: 'I/O Pin Planning', views: ['Table', 'Board', 'Text'] });
  await closeFront(page);
  assert.equal((await menuOf(page, path))[0], 'Open in I/O Pin Planning');
  await page.click('body > .menu-popup [role=menuitem]', { index: 0 });
  assert.deepEqual(await front(page, 'pins'), { title: 'I/O Pin Planning', views: ['Table', 'Board', 'Text'] });
  assert.deepEqual((await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l)), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});

uiTest('#8069 a multi-device project\'s FPGA node\'s constraints file under its node, its processor\'s none; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'UcfNode', template: 'i2c-avr' });
  await lang(page, 'pt');
  await page.openProject('UcfNode');
  const r = await rowOf(page, 'fpga/i2c_leds.ucf');
  assert.equal(r.label, 'i2c_leds.ucf');
  assert.equal(r.last, true);
  assert.match(r.device, /^fpga\b/);
  assert.equal(await page.eval(() => document.querySelectorAll('#hier .row[data-constraints]').length), 1, 'the Arduino\'s none');
  await page.treeRow('#hier', 'i2c_leds.ucf', { dbl: true, exact: true });
  assert.deepEqual(await front(page, 'pins:fpga'), { title: 'I/O Pin Planning (fpga)', views: ['Tabela', 'Placa', 'Texto'] });
  await closeFront(page);
  assert.equal((await menuOf(page, 'fpga/i2c_leds.ucf'))[0], 'Abrir no Planeamento de Pinos de E/S');
  await page.closeMenus();
  assert.deepEqual((await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l)), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
  await lang(page, 'en');
});
