// UI: an FPGA board's Modules on the bench (#7197, the maintainer's choice of 2026-12-05: a module several devices use,
// each listing it): its Properties' field, the names typed and written on its part, normalized (once each); in Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const ED = '.doc:not([hidden]) .circuit-editor';
const part = () => JSON.parse(fs.readFileSync(path.join(env.server.workspace, 'DevMods', 'bench.circ.json'), 'utf8')).parts.find((p) => p.id === 'F1');

uiTest('#7197 an FPGA board\'s Modules: typed in its Properties, written on its part; Portuguese', () => env, async (page) => {
  await makeProject(env, { name: 'DevMods', template: 'uart-avr' });
  await page.openProject('DevMods');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
    await page.waitFor((ed) => document.querySelector(`${ed} [data-id=F1]`), [ED], { what: 'the FPGA board drawn', timeout: 30000 });
    await page.eval(() => window.Silinx.active.circuitEditor.select({ id: 'F1' }));
    await page.waitFor((ed) => document.querySelector(`${ed} .circ-node-in[data-prop=modules]`), [ED], { what: 'its Modules field' });
    assert.equal(await page.eval((ed) => document.querySelector(`${ed} .circ-node-in[data-prop=modules]`).closest('label').querySelector('span').textContent, ED), 'Módulos');
    // (its tip: the Library's modules, #7428)
    assert.equal(await page.eval((ed) => document.querySelector(`${ed} .circ-node-in[data-prop=modules]`).title, ED), 'Os módulos da Biblioteca (lib/) que usa, os seus nomes separados por vírgulas');
    await page.eval((ed) => { const i = document.querySelector(`${ed} .circ-node-in[data-prop=modules]`); i.value = 'debounce, Debounce, sevenseg'; i.dispatchEvent(new Event('change', { bubbles: true })); }, ED);
    await page.waitFor((ed) => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === 'F1').modules?.join() === 'debounce,sevenseg', [ED], { what: 'its modules set' });
    await page.eval(() => window.SilinxApp.saveAll());
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  for (let i = 0; i < 50 && !part().modules; i++) await new Promise((r) => setTimeout(r, 100));
  assert.deepEqual(part().modules, ['debounce', 'sevenseg']);
});

// #7193 step 3: a microcontroller's Modules, its drawn modules' code made in its build for its pins: the same field in its
// Properties, written on its part
uiTest('#7193 a microcontroller\'s Modules: typed in its Properties, written on its part', () => env, async (page) => {
  await makeProject(env, { name: 'McuMods', template: 'uart-avr' });
  await page.openProject('McuMods');
  const benchOf = () => JSON.parse(fs.readFileSync(path.join(env.server.workspace, 'McuMods', 'bench.circ.json'), 'utf8'));
  const uno = benchOf().parts.find((p) => /arduino-uno/.test(p.type)).id;
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor((ed, id) => document.querySelector(`${ed} [data-id=${id}]`), [ED, uno], { what: 'the Uno drawn', timeout: 30000 });
  await page.eval((id) => window.Silinx.active.circuitEditor.select({ id }), uno);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-node-in[data-prop=modules]`), [ED], { what: 'its Modules field' });
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .circ-node-in[data-prop=modules]`).closest('label').querySelector('span').textContent, ED), 'Modules');
  await page.eval((ed) => { const i = document.querySelector(`${ed} .circ-node-in[data-prop=modules]`); i.value = 'traffic'; i.dispatchEvent(new Event('change', { bubbles: true })); }, ED);
  await page.waitFor((id) => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === id).modules?.join() === 'traffic', [uno], { what: 'its modules set' });
  await page.eval(() => window.SilinxApp.saveAll());
  for (let i = 0; i < 50 && !benchOf().parts.find((p) => p.id === uno).modules; i++) await new Promise((r) => setTimeout(r, 100));
  assert.deepEqual(benchOf().parts.find((p) => p.id === uno).modules, ['traffic']);
});
