// UI: a project with no device (#3891, after #3780): its Toolchain Settings there as any project's (Settings, Tools, the
// toolbar's gear, #8129: nothing hidden by what the bench holds), the view named Design for Implementation, Export Project with Silinx's alone, no Xilinx library equivalents in a
// symbol's Symbol Info; its HDL's as an FPGA project's (#7892): the Language column in Files, RTL Schematic, Design Checks
// saying Check Syntax; in Portuguese; no warnings. An FPGA project keeps them all.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject, ROOT } from './harness.js';
import { newDoc } from '../../core/schdoc.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const FSM = fs.readFileSync(path.join(ROOT, 'examples/traffic-fpga/src/traffic.fsm.json'), 'utf8');
const warnings = async (page) => (await page.consoleText()).split('\n').filter((l) => /WARNING|ERROR/.test(l));
// what the interface offers: the menus' labels, the toolbar's gear, the Files tab's columns
const offered = (page) => page.eval(async () => {
  const S = window.SilinxApp.S;
  const items = (m) => S.menus.find((x) => x.label === m).items().filter((x) => x && x !== '-').map((x) => x.label);
  const settings = (await import('/js/menus.js')).settingsItems().filter((x) => x && x !== '-' && x.label).map((x) => x.label);
  const gear = document.querySelector('#toolbar .tb-btn[data-cmd=gear]');
  return { tools: items('Tools'), view: items('View'), settings, gear: !!gear && !gear.hidden,
    files: [...document.querySelectorAll('#files-page table tr:first-child th')].map((t) => t.textContent) };
});

uiTest('#3891 #7892 a project with no device: its Toolchain Settings (#8129), the Design view, Export Project with Silinx\'s alone, no Xilinx equivalents; its Language column, RTL Schematic; an FPGA project\'s', E, async (page) => {
  const sch = newDoc('board', 'vhdl');
  sch.symbols.push({ id: 'S1', type: 'fdce', x: 400, y: 300, rot: 0, mirror: false, name: 'U1', params: { init: '0' } });
  await makeProject(env, { name: 'DrawnFpga', start: 'circuit', files: { 'src/traffic.fsm.json': FSM, 'src/board.sch.json': JSON.stringify(sch) }, top: 'traffic' });
  await page.openProject('DrawnFpga');
  await page.waitFor(() => document.documentElement.dataset.noDevice != null && window.Silinx.modules.some((m) => m.name === 'traffic'), [], { what: 'the design project' });
  await page.eval(() => window.SilinxApp.renderFilesPage?.());
  const d = await offered(page);
  assert.ok(d.tools.includes('Toolchain Settings…') && d.settings.includes('Toolchain Settings…'), 'Toolchain Settings…');   // (#8129: hidden before)
  assert.ok(d.tools.includes('RTL Schematic'), d.tools.join());
  assert.ok(d.view.includes('Design') && !d.view.includes('Implementation'), d.view.join());
  assert.equal(d.gear, true);
  assert.deepEqual(d.files, ['File Name', 'Association', 'Language']);
  // a module's menu: its View RTL Schematic
  await page.treeRow('#hier', 'traffic', { right: true });
  const menu = await page.waitFor(() => { const l = [...document.querySelectorAll('body > .menu-popup .mi')].map((i) => i.textContent.trim()); return l.length ? l : null; }, [], { what: 'the module\'s menu' });
  assert.ok(menu.includes('Rename…') && menu.some((l) => /RTL/.test(l)), menu.join(' | '));
  await page.closeMenus();
  // Export Project: Silinx's, or a module's for a chip's flow (#11128, #11129); no Xilinx ISE
  page.eval(async () => (await import('/js/project-zip-dialogs.js')).exportProjectDialog()).catch(() => {});
  await page.waitDialog('Export Project');
  const exp = await page.eval(() => ({ radios: [...document.querySelectorAll('.dlg-overlay .software-row label')].map((l) => l.textContent + (l.querySelector('input').checked ? ' (checked)' : '') + (l.querySelector('input').disabled ? ' (off)' : '')), hint: document.querySelector('.dlg-overlay .form-grid + .chip-fields + .hint').textContent }));
  assert.deepEqual(exp, { radios: ['Silinx (checked)', 'LibreLane (chip)', 'Tiny Tapeout (chip)'], hint: 'The whole Silinx project: silinx.json and every project file (sources, ASM charts, schematics, constraints, simulation files). It opens in Silinx.' });
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  // a flip-flop's Symbol Info: no Xilinx library equivalents
  await page.eval(() => window.SilinxApp.openSch('src/board.sch.json'));
  await page.waitFor(() => document.querySelector('.doc:not([hidden]) .sch-editor g.sym[data-id="S1"]'), [], { what: 'the schematic' });
  await page.click('.doc:not([hidden]) .sch-editor g.sym[data-id="S1"] .hitbox');
  await page.key('F1');
  await page.waitFor(() => document.querySelector('.doc:not([hidden]) .se-symdoc'), [], { what: 'the Symbol Info' });
  assert.equal(await page.eval(() => !!document.querySelector('.doc:not([hidden]) .se-symdoc .sd-xil')), false);
  await page.click('.doc:not([hidden]) .se-symdoc [data-act=close]');
  // Design Checks: Check Syntax's
  const toastText = async () => page.waitFor(() => [...document.querySelectorAll('.toasts .toast, .toasts > *')].map((t) => t.textContent).find((t) => /^Design checks/.test(t)) || null, [], { what: 'the toast' });
  const toggle = () => page.eval(() => window.SilinxApp.S.menus.find((m) => m.label === 'Edit').items().find((x) => x?.label === 'Design Checks (Lint Warnings)').action());
  await page.eval(() => document.querySelectorAll('.toasts > *').forEach((t) => t.remove()));
  await toggle();
  let t = await toastText();
  if (!/on:/.test(t)) { await page.eval(() => document.querySelectorAll('.toasts > *').forEach((x) => x.remove())); await toggle(); t = await toastText(); await toggle(); } else await toggle();
  assert.equal(t.replace(/\s*[×✕]\s*$/, ''), 'Design checks on: Check Syntax and the editor show the lint warnings');
  // in Portuguese: the view
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    // (the menu's Design, translated as the Design pane's)
    assert.equal(await page.eval(async () => (await import('/js/i18n.js')).t('Design')), 'Projeto');
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(await warnings(page), []);

  // an FPGA project: its toolchain, its RTL Schematic, its Implementation view, its Language column
  await makeProject(env, { name: 'FpgaPj', board: 'basys2', files: { 'src/traffic.fsm.json': FSM }, top: 'traffic' });
  await page.openProject('FpgaPj');
  await page.waitFor(() => document.documentElement.dataset.noDevice == null && window.Silinx.modules.some((m) => m.name === 'traffic'), [], { what: 'the FPGA project' });
  await page.eval(() => window.SilinxApp.renderFilesPage?.());
  const f = await offered(page);
  assert.ok(f.tools.includes('RTL Schematic') && f.tools.includes('Toolchain Settings…') && f.view.includes('Implementation'), JSON.stringify(f));
  assert.deepEqual([f.gear, f.files], [true, ['File Name', 'Association', 'Language']]);
});
