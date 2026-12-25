// UI (#5402): the bench as the project's top. The Files view offers no Set as Top Module on a System document of before (#7925:
// only the migration of a project of before reads one; #6714: a multi-device project is made by a second device on its bench,
// #6906), the project unchanged, in English and in Portuguese; Design Properties has no Top-Level Source Type since #5786.
// #5583: Set as Top Module on a module of a multi-device project sets the top module of the FPGA node whose folder holds it
// (the Design pane marks it), the bench still the project's top; a module in no node's folder is refused. The console's
// lines; in Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const BLINK = 'library ieee;\nuse ieee.std_logic_1164.all;\nentity blink is port (sw : in std_logic; led : out std_logic); end blink;\narchitecture r of blink is begin led <= sw; end r;\n';
const warnings = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR)/.test(l)));
// (what its bench holds, #7925 A3: no profile)
const project = (page) => page.eval(() => { const p = window.Silinx.project; return [(p.onBench ?? []).map((d) => d.kind).join(), p.board, p.top]; });

uiTest('#5402 #6714 #7925 the Files view\'s menu of a System document of before in an FPGA project: no Set as Top Module, in Portuguese too; Design Properties with no Top-Level Source Type (#5786)', E, async (page) => {
  await makeProject(env, { name: 'SysTop', board: 'basys2', top: 'blink', files: { 'basys2/src/blink.vhd': BLINK, 'lab.sys.json': JSON.stringify({ format: 'silinx-system', version: 2, name: 'lab', nodes: [], links: [] }) } });
  await page.openProject('SysTop');
  await page.waitFor(() => window.Silinx.modules.some((m) => m.name === 'blink'), [], { what: 'its module' });
  await page.leftTab('files');
  const before = await project(page);
  for (const [lang, item, open] of [['en', 'Set as Top Module', 'Open'], ['pt', 'Definir como Módulo de Topo', 'Abrir']]) {
    await page.eval(async (l) => { (await import('/js/i18n.js')).setLanguage(l); }, lang);
    const i = await page.waitFor(() => [...document.querySelectorAll('#files-page tr')].findIndex((tr) => tr.dataset.file === 'lab.sys.json') + 1) - 1;
    await page.rightClick('#files-page tr', { index: i });
    await page.waitForSelector('body > .menu-popup');
    const items = await page.eval(() => [...document.querySelectorAll('body > .menu-popup .mi')].map((m) => m.textContent.trim()));
    assert.deepEqual([items.includes(open), items.includes(item)], [true, false], items.join());
    await page.key('Escape');
    await page.waitFor(() => !document.querySelector('body > .menu-popup'), [], { what: 'the menu closed' });
  }
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  // (#6714 regression: the project not made a multi-device project, nothing written)
  assert.deepEqual(await project(page), before);
  assert.deepEqual(before, ['fpga', 'basys2', 'blink']);
  // Design Properties, in Portuguese too: no Top-Level Source Type field (#5786)
  for (const [lang, menu, item, title, cancel] of [['en', 'Project', 'Design Properties…', 'Design Properties', 'Cancel'], ['pt', 'Projeto', 'Propriedades do Desenho…', 'Propriedades do Desenho', 'Cancelar']]) {
    await page.eval(async (l) => { (await import('/js/i18n.js')).setLanguage(l); }, lang);
    await page.menu(menu, item);
    await page.waitDialog(title);
    assert.equal(await page.eval(() => [...document.querySelectorAll('.dlg-overlay .form-grid > label')].some((l) => /Top-Level Source Type|Tipo de Fonte de Topo/.test(l.textContent))), false);
    await page.dialogButton(cancel);
    await page.waitNoDialog();
  }
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  assert.deepEqual(await warnings(page), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 180000 });

// a module's row of the Design pane: whether it is marked as a top (the top module's icon and class)
const marked = (page, name) => page.eval((n) => document.querySelector(`#hier .row[data-module="${n}"]`)?.classList.contains('top-mod') ?? null, name);
// (its node's settings its board part's on its bench, #6477)
const nodeModule = () => JSON.parse(fs.readFileSync(path.join(env.server.workspace, 'SysNodeTop/bench.circ.json'), 'utf8')).parts.find((p) => p.label === 'fpga').module;

uiTest('#5583 Set as Top Module on a module of an FPGA node\'s folder: that node\'s top module, the System still the project\'s top; marked in the Design pane; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'SysNodeTop', template: 'uart-avr', files: { 'fpga/other.vhd': BLINK.replace(/blink/g, 'other'), 'lone.vhd': BLINK.replace(/blink/g, 'lone') } });
  await page.openProject('SysNodeTop');
  await page.leftTab('design');
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent.trim() === 'other'), [], { what: 'its modules' });
  const before = await project(page);
  assert.equal(await marked(page, 'uart'), true, 'the node\'s top marked');
  assert.equal(await marked(page, 'other'), false);
  // its row's menu: Set as Top Module
  await page.treeRow('#hier', 'other', { exact: true, right: true });
  await page.waitForSelector('body > .menu-popup');
  await page.click('body > .menu-popup .mi', { text: 'Set as Top Module' });
  // (before #5583: an FPGA project again, the System gone from its top)
  await page.waitConsole(/^Set as Top Module: 'other' is now fpga's top module \(the bench stays the project's top\)\.$/m);
  assert.deepEqual(await project(page), before);
  assert.equal(nodeModule(), 'other');
  await page.waitFor(() => [...document.querySelectorAll('#hier .row.top-mod[data-module]')].map((r) => r.dataset.module).join() === 'other', [], { what: 'other marked, uart not' });
  // (its Bench its top row, #6633: no System row)
  assert.ok(await page.eval(() => [...document.querySelectorAll('#hier .badge')].every((b) => b.textContent !== 'System')), 'no System row');
  // its bench open in the Circuit editor (the System editor gone, #6678): opened again on what is written
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor(() => window.SilinxApp.findDoc('circ:bench.circ.json')?.circuitEditor, [], { what: 'the bench' });
  // in Portuguese: uart its top again
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  await page.eval(() => window.SilinxApp.setTop('uart', false));
  await page.waitConsole(/^Definir como Módulo de Topo: 'uart' é agora o módulo de topo de fpga \(a bancada continua o topo do projeto\)\.$/m);
  assert.equal(nodeModule(), 'uart');
  await page.waitFor(() => window.SilinxApp.findDoc('circ:bench.circ.json')?.circuitEditor?.getModel().parts.find((p) => p.label === 'fpga')?.module === 'uart', [], { what: 'the bench open on it' });
  assert.equal(await page.eval(() => !!window.SilinxApp.findDoc('circ:bench.circ.json').dirty), false);
  await page.eval(() => window.SilinxApp.setTop('uart', false));
  await page.waitConsole(/^Definir como Módulo de Topo: 'uart' já é o módulo de topo de fpga\.$/m);
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  assert.deepEqual(await project(page), before);
  // a module in no node's folder: refused, the System still its top
  // (the move into the FPGA offered, #10770: not taken)
  await page.eval(() => { window.SilinxApp.setTop('lone', false); });
  await page.waitFor(() => [...document.querySelectorAll('.msg-text')].some((x) => x.textContent === 'lone is a module of the bench. Move it into fpga and make it its top module?'), [], { what: 'the question' });
  await page.dialogButton('Cancel');
  await page.waitConsole(/^ERROR: Set as Top Module: 'lone' is in no board's folder of the bench: with several devices on the bench the project's top is its bench, and an FPGA board's top module is a module of its folder; move it into fpga first \(its row's Move to ▸ fpga; the MCP's move_module\)$/m);
  assert.deepEqual(await project(page), before);
  assert.deepEqual(await warnings(page), ['ERROR: Set as Top Module: \'lone\' is in no board\'s folder of the bench: with several devices on the bench the project\'s top is its bench, and an FPGA board\'s top module is a module of its folder; move it into fpga first (its row\'s Move to ▸ fpga; the MCP\'s move_module)']);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 180000 });
