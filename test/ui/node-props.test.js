// UI (#7594, the maintainer's): a device's Properties on the bench: no Top module, Constraints file, Modules nor Try it (its
// top by Set as Top Module, its constraints by I/O Pin Planning, its modules its folder's and the Library's, Try it its
// row's); its Id named Name, renaming its node and its folder as before; Variant, HDL language, USB and its interfaces kept;
// the Uno's the same; in Portuguese. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const ED = '.doc:not([hidden]) .circuit-editor';
const labels = (page) => page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-selection label > span`)].map((s) => s.textContent.trim()), ED);
const props = (page) => page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-selection .circ-node-in[data-prop]`)].map((x) => x.dataset.prop), ED);
const GONE = ['Top module', 'Constraints file', 'Modules', 'Módulo de topo', 'Ficheiro de restrições', 'Módulos'];

uiTest('#7594 a device\'s Properties: Name, no top module, constraints file, modules nor Try it; renamed by its Name; Portuguese', () => env, async (page) => {
  await makeProject(env, { name: 'NodeProps', template: 'uart-avr' });
  await page.openProject('NodeProps');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor((ed) => document.querySelector(`${ed} [data-id=F1]`), [ED], { what: 'the FPGA board drawn', timeout: 30000 });
  const select = async (id, prop) => {
    await page.eval((x) => window.Silinx.active.circuitEditor.select({ id: x }), id);
    await page.waitFor((ed, p) => !!document.querySelector(`${ed} .circ-selection .circ-node-in[data-prop=${p}]`), [ED, prop], { what: `${id}'s properties` });
  };
  // the Basys2: Name, Variant, HDL language, USB; its interfaces; none of the removed
  await select('F1', 'variant');
  assert.deepEqual(await props(page), ['id', 'variant', 'lang']);
  const l = await labels(page);
  assert.ok(['Name', 'Variant', 'HDL language', 'USB id', 'USB serial'].every((x) => l.includes(x)), l.join(', '));
  assert.ok(!l.some((x) => GONE.includes(x) || x === 'Id'), l.join(', '));
  assert.equal(await page.eval((ed) => document.querySelectorAll(`${ed} .circ-selection .circ-node-try`).length, ED), 0, 'no Try it');
  assert.ok(await page.eval((ed) => document.querySelectorAll(`${ed} .circ-selection .circ-iface-in`).length > 0, ED), 'its interfaces');
  // the Uno: Name, Firmware, Base language; no Modules
  const uno = await page.eval(() => window.Silinx.active.circuitEditor.getModel().parts.find((p) => /arduino-uno/.test(p.type)).id);
  await select(uno, 'firmware');
  assert.deepEqual(await props(page), ['id', 'firmware', 'lang']);
  assert.ok((await labels(page)).includes('Name'));
  // renamed by its Name: its folder with it, when saved
  await select('F1', 'variant');
  await page.eval((ed) => { const el = document.querySelector(`${ed} .circ-selection .circ-node-in[data-prop=id]`); el.value = 'fpga2'; el.dispatchEvent(new Event('change', { bubbles: true })); }, ED);
  await page.waitFor(() => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === 'F1').label === 'fpga2', [], { what: 'renamed' });
  await page.eval(() => window.SilinxApp.saveAll());
  const disk = (f) => fs.existsSync(path.join(env.server.workspace, 'NodeProps', f));
  for (let i = 0; i < 100 && !disk('fpga2/uart.vhd'); i++) await new Promise((r) => setTimeout(r, 100));
  assert.ok(disk('fpga2/uart.vhd') && !disk('fpga/uart.vhd'), 'its folder renamed');
  // in Portuguese: Nome, none of the removed
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await select('F1', 'variant');
    await page.waitFor((ed) => [...document.querySelectorAll(`${ed} .circ-selection label > span`)].some((s) => s.textContent.trim() === 'Nome'), [ED], { what: 'Nome' });
    const pt = await labels(page);
    assert.ok(['Nome', 'Variante'].every((x) => pt.includes(x)) && !pt.some((x) => GONE.includes(x) || x === 'Identificador'), pt.join(', '));
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
});
