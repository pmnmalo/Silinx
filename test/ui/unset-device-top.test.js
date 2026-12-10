// UI (#7533): Unset as Top Module of a device's top in a multi-device project. The FPGA board's top module (its row
// under the device, bold) has Unset as Top Module in its menu, another module of its folder Set as Top Module; unset, that
// board has none (its bench written, the Design pane's mark gone), the other device's top kept (the Arduino's program),
// the System still the project's top; the console's line; one Undo brings it back; set again by Set as Top Module; in
// Portuguese. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const OTHER = 'library ieee;\nuse ieee.std_logic_1164.all;\nentity other is port (sw : in std_logic; led : out std_logic); end other;\narchitecture r of other is begin led <= sw; end r;\n';
// (each board's top as written on its bench: an FPGA's module, a microcontroller's program)
const tops = () => JSON.parse(fs.readFileSync(path.join(env.server.workspace, 'UnsetDevTop/bench.circ.json'), 'utf8')).parts
  .filter((p) => p.label === 'fpga' || p.label === 'uno').map((p) => [p.label, p.module ?? p.firmware ?? null]);
const marked = (page) => page.eval(() => [...document.querySelectorAll('#hier .row.top-mod[data-module]')].map((r) => r.dataset.module).join());
async function rowMenu(page, label) {
  await page.treeRow('#hier', label, { right: true, exact: true });
  await page.waitForSelector('body > .menu-popup');
  const items = await page.eval(() => [...document.querySelectorAll('body > .menu-popup .mi .lbl')].map((m) => m.textContent.trim()));
  return items.filter((i) => /Top Module|Módulo de Topo/.test(i));
}
const pick = (page, text) => page.click('body > .menu-popup .mi', { text });

uiTest('#7533 Unset as Top Module on a device\'s top: that board none, the other device\'s kept; one Undo; set again; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'UnsetDevTop', template: 'uart-avr', files: { 'fpga/other.vhd': OTHER } });
  await page.openProject('UnsetDevTop');
  await page.leftTab('design');
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent.trim() === 'other'), [], { what: 'its modules' });
  const project = await page.eval(() => [window.Silinx.project.onBench.length, window.Silinx.project.top]);
  assert.deepEqual(tops(), [['uno', 'uno/build/hello.hex'], ['fpga', 'uart']]);
  assert.equal(await marked(page), 'uart');
  // the device's top: Unset; another module of its folder: Set
  assert.deepEqual(await rowMenu(page, 'other'), ['Set as Top Module']);
  await page.closeMenus();
  assert.deepEqual(await rowMenu(page, 'uart'), ['Unset as Top Module']);
  await pick(page, 'Unset as Top Module');
  await page.waitConsole(/^Unset as Top Module: 'uart' is no longer fpga's top module: fpga has none \(Set as Top Module makes one; the System uart_avr stays the project's top\)\.$/m);
  assert.deepEqual(tops(), [['uno', 'uno/build/hello.hex'], ['fpga', null]]);
  await page.waitFor(() => !document.querySelector('#hier .row.top-mod[data-module]'), [], { what: 'no top marked' });
  assert.deepEqual(await page.eval(() => [window.Silinx.project.onBench.length, window.Silinx.project.top]), project, 'the System still the project\'s top');
  assert.deepEqual(await rowMenu(page, 'uart'), ['Set as Top Module']);
  await page.closeMenus();
  // one Undo: its top back
  await page.menu('Edit', 'Undo Unset as Top Module');
  for (let t0 = Date.now(); Date.now() - t0 < 10000 && tops()[1][1] !== 'uart'; await new Promise((r) => setTimeout(r, 100)));
  assert.deepEqual(tops(), [['uno', 'uno/build/hello.hex'], ['fpga', 'uart']]);
  await page.waitFor(() => [...document.querySelectorAll('#hier .row.top-mod[data-module]')].map((r) => r.dataset.module).join() === 'uart', [], { what: 'uart marked again' });
  // in Portuguese: unset, then Set as Top Module makes it again
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  assert.deepEqual(await rowMenu(page, 'uart'), ['Retirar como Módulo de Topo']);
  await pick(page, 'Retirar como Módulo de Topo');
  // (the console's lines in Portuguese, the first one's too: this one the second)
  for (let t0 = Date.now(); Date.now() - t0 < 10000 && tops()[1][1] !== null; await new Promise((r) => setTimeout(r, 100)));
  assert.deepEqual(tops(), [['uno', 'uno/build/hello.hex'], ['fpga', null]]);
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].filter((l) => l.textContent === 'Retirar como Módulo de Topo: \'uart\' deixou de ser o módulo de topo de fpga: fpga não tem nenhum (Definir como Módulo de Topo define um; o Sistema uart_avr continua o topo do projeto).').length === 2, [], { what: 'its line in Portuguese' });
  assert.deepEqual(await rowMenu(page, 'uart'), ['Definir como Módulo de Topo']);
  await pick(page, 'Definir como Módulo de Topo');
  for (let t0 = Date.now(); Date.now() - t0 < 10000 && tops()[1][1] !== 'uart'; await new Promise((r) => setTimeout(r, 100)));
  await page.waitConsole(/^Definir como Módulo de Topo: 'uart' é agora o módulo de topo de fpga/m);
  assert.deepEqual(tops(), [['uno', 'uno/build/hello.hex'], ['fpga', 'uart']]);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR|AVISO|ERRO)/.test(l))), []);
}, { timeout: 180000 });
