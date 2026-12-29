// UI (#5488): a multi-device project's Design pane grouped by node (web/js/design-bench.js): under the System's row, one
// branch per node with its folder's rows (the FPGA node's module and its folder's other modules and packages, the
// Arduino's firmware first and then its folder's sources); the rows in no node's folder under the project's row itself, the
// project its bench (its top row, #6633, #6834). New
// Source puts a source in the selected node's folder, in its base language (an FPGA in Verilog), else in the first
// FPGA node's. A CPU node's drawing: its last badge its node's language (C), in Portuguese too. No warnings. Both interfaces.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { setupUi, uiTest, makeProject } from './harness.js';
import { pickSourceType, waitNewSourcePage } from './new-source-helpers.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const vhdl = (n) => `library ieee;\nuse ieee.std_logic_1164.all;\nentity ${n} is\n  port (a : in std_logic; y : out std_logic);\nend ${n};\narchitecture rtl of ${n} is\nbegin\n  y <= a;\nend rtl;\n`;
// (a state diagram in the Arduino's folder: a CPU node's drawing, its last badge its node's language, #5488)
const LOCK = (() => { const d = JSON.parse(fs.readFileSync(new URL('../../examples/lock-fpga/src/lock.fsm.json', import.meta.url), 'utf8')); delete d.generatedFile; return JSON.stringify(d, null, 2); })();
const PKG = 'package consts is\n  constant WIDTH : integer := 8;\nend package;\n';
// the System's rows, under the project's row, its bench, the top row (#6633, #6834): [its own rows' labels, each node's
// [label, its rows' labels]]
const groups = (page) => page.eval(() => {
  const sys = [...document.querySelectorAll('#hier li')].find((li) => li.querySelector(':scope > .row')?.dataset.key === 'project');
  const lbl = (li) => li.querySelector(':scope > .row .lbl').textContent.trim();
  const kids = [...sys.querySelectorAll(':scope > ul > li')];
  const isNode = (li) => li.querySelector(':scope > .row').dataset.key.startsWith('node:');
  const row = (li) => (isNode(li) ? [lbl(li), [...li.querySelectorAll(':scope > ul > li')].map(lbl)] : lbl(li));
  return kids.map(row);
});
const warnings = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR)/.test(l)));

// New Source of a module `name` (no Location, #7615: the place the selected row's): the folder and the extension of the file made
async function newSourcePlace(page, name) {
  await page.menu('Project', 'Add Source…');
  await page.waitDialog('Add Source');
  await pickSourceType(page, 'Module (HDL)');
  await page.fill('.dlg-overlay .add-source-name input[type=text]', name);
  await page.dialogButton('Next >');
  await waitNewSourcePage(page, 'Define Module');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor((n) => (window.Silinx.fileTree || []).some((f) => f.split('/').pop().startsWith(`${n}.`)), [name], { what: name });
  const f = await page.eval((n) => window.Silinx.fileTree.find((x) => x.split('/').pop().startsWith(`${n}.`)), name);
  return [f.slice(0, f.lastIndexOf('/')), f.slice(f.lastIndexOf('.') + 1)];
}

uiTest('#5488 the Design pane grouped by node: each node\'s folder\'s rows under it, the others under the System; New Source in the selected node\'s folder and language', E, async (page) => {
  await makeProject(env, { name: 'Groups', template: 'uart-avr', files: { 'fpga/extra.vhd': vhdl('extra'), 'fpga/consts.vhd': PKG, 'other/misc.vhd': vhdl('misc'), 'uno/lock.fsm.json': LOCK } });
  await page.openProject('Groups');
  await page.leftTab('design');
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent.trim() === 'misc'), [], { what: 'the rows' });
  // (the example on its bench, #6328: its nodes under the project's row, its bench, the top row, #6633, #6834)
  assert.deepEqual(await groups(page), [['uno', ['lock', 'hello.asm', 'hello.hex']], ['fpga', ['uart', 'extra', 'consts']], 'misc']);   // (its constraints file no row, the top's [I/O Pins] tag, #8302; no sketch made for the drawing, #7197, #7271)
  // (the Arduino's drawing: its badge first, then its node's language, C, its generated C (#5486), no schematic of it; the FPGA node's module: its HDL's)
  const badges = (label) => page.eval((l) => [...[...document.querySelectorAll('#hier .row')].find((r) => r.querySelector('.lbl')?.textContent.trim() === l).querySelectorAll('.badge')].map((b) => [b.textContent, b.title]), label);
  assert.deepEqual(await badges('lock'), [['FSM', 'Open'], ['C', 'Generated from the state diagram']]);
  assert.deepEqual((await badges('extra')).map(([t]) => t), ['VHDL-2008']);
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  await page.waitFor(() => [...document.querySelectorAll('#hier .badge')].some((b) => b.title === 'Gerado a partir do diagrama de estados'), [], { what: 'the badge in Portuguese' });
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  // New Source: the first FPGA node's src/ by default (#11291) (nothing of a node selected), then the selected node's in its language
  // (its language the project's Preferred Language, VHDL, the choice '' since the four choices, #6801)
  await page.treeRow('#hier', 'misc', { exact: true });
  assert.deepEqual(await newSourcePlace(page, 'n1'), ['fpga/src', 'vhd']);
  // (the FPGA node's language its board part's on the bench, #6477)
  const bench = JSON.parse(await env.server.api('GET', `/api/projects/Groups/file?path=${encodeURIComponent('bench.circ.json')}`, undefined, { text: true }));
  bench.parts.find((x) => x.label === 'fpga').lang = 'verilog';
  await env.server.api('PUT', `/api/projects/Groups/file?path=${encodeURIComponent('bench.circ.json')}`, JSON.stringify(bench, null, 2));
  await page.openProject('Groups');
  await page.leftTab('design');
  await page.treeRow('#hier', 'fpga', { exact: true });
  assert.deepEqual(await newSourcePlace(page, 'n2'), ['fpga/src', 'v']);
  // (a row of a file in the node's folder: its node's)
  await page.treeRow('#hier', 'extra', { exact: true });
  assert.deepEqual(await newSourcePlace(page, 'n3'), ['fpga/src', 'v']);
  assert.deepEqual(await warnings(page), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
});
