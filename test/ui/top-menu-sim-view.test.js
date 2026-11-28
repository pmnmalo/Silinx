// UI: Set as Top Module on a module's menu, as the Design pane's view is (#6161): the Silinx interface's Tasks layout has
// one design tree whatever the view, and a test bench made (New Source ▸ Test Bench) leaves the view Simulation: its
// modules' and drawings' menus keep Set as Top Module there (it went missing); the ISE style's Simulation view has none,
// its Implementation view has it. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const warnings = async page => (await page.consoleText()).split('\n').filter(l => /WARNING|ERROR/.test(l));
const menuOf = async (page, label) => {
  await page.treeRow('#hier', label, { right: true, exact: true });
  const m = await page.waitFor(() => { const x = [...document.querySelectorAll('body > .menu-popup .mi')].map(i => i.textContent.trim()); return x.length ? x : null; }, [], { what: 'the context menu' });
  await page.closeMenus();
  return m;
};
const setView = (page, v) => page.eval(async (x) => (await import('/js/app.js')).setView(x), v);
const A = 'library ieee;\nuse ieee.std_logic_1164.all;\nentity alu is port (a : in std_logic; y : out std_logic); end alu;\narchitecture rtl of alu is begin y <= not a; end rtl;\n';

uiTest('#6161 a module\'s menu after the view became Simulation: Set as Top Module in the Silinx interface\'s one tree; none in the ISE style\'s Simulation view', E, async (page) => {
  await makeProject(env, { name: 'TopSim', files: { 'src/alu.vhd': A }, roles: {} });
  await page.openProject('TopSim');
  await page.leftTab('design').catch(() => {});
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some(l => l.textContent === 'alu'), [], { what: 'the module alu' });
  const tasks = await page.eval(() => document.documentElement.dataset.layout === 'tasks');
  assert.ok((await menuOf(page, 'alu')).includes('Set as Top Module'));
  // (as New Source ▸ Test Bench leaves it)
  await setView(page, 'sim');
  if (tasks) assert.ok((await menuOf(page, 'alu')).includes('Set as Top Module'), 'the Tasks layout\'s one tree');
  else assert.ok(!(await menuOf(page, 'alu')).includes('Set as Top Module'), 'the ISE style\'s Simulation view');
  await setView(page, 'impl');
  assert.ok((await menuOf(page, 'alu')).includes('Set as Top Module'));
  assert.deepEqual(await warnings(page), []);
});
