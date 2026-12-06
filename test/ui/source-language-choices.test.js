// UI: a source's language, the same four choices everywhere (#6801, core/preferred-language.js SOURCE_LANGUAGES): Source
// Properties (a drawing's HDL file; a VHDL file written by hand, Verilog disabled), the Schematic editor's Properties
// (Schematic sheet ▸ Language), New Source's File Name and Location page, the Module, Schematic, Test Bench, Clocking and
// Block Memory wizards; a choice applied: the drawing's own language and its badge, a VHDL file's own standard and its
// badge, a new module's; in Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs, writeWs } from './harness.js';
import { pickSourceType, waitNewSourcePage } from './new-source-helpers.js';
import { viewHdl } from '../../core/view-hdl.js';
import { drawingBefore6820 } from '../drawing-before-6820.mjs';
import { settingsPart } from '../../core/device-settings.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
// an example as before #6820 (the examples are VHDL-2008, #6841): its drawings' models without the standard, their HDL
// with lists; its project VHDL-2008 (std '2008') or VHDL-93
const TRAFFIC = [['basys2/src/traffic.fsm.json', 'basys2/src/traffic.vhd'], ['basys2/src/lamps.bool.json', 'basys2/src/lamps.vhd']];
async function before6820(name, std, template = 'traffic-fpga', drawings = TRAFFIC) {
  await makeProject(env, { name, template });
  for (const [d, h] of drawings) {
    const b = await drawingBefore6820(d, await readWs(env, name, d));
    await writeWs(env, name, d, b.drawing);
    await writeWs(env, name, h, b.hdl);
  }
  const pj = JSON.parse(await readWs(env, name, 'silinx.json'));
  delete pj.vhdlStandard;
  await writeWs(env, name, 'silinx.json', JSON.stringify(std ? { ...pj, vhdlStandard: std } : pj, null, 2));
  // (and on its device's part of the bench, where the project's format 3 keeps it, #7191: the part's wins)
  const bench = JSON.parse(await readWs(env, name, 'bench.circ.json'));
  const part = settingsPart(bench);
  if (part) {
    delete part.vhdlStandard;
    if (std) part.vhdlStandard = std;
    await writeWs(env, name, 'bench.circ.json', JSON.stringify(bench, null, 2));
  }
}

const FOUR = ['Project Preferred Language', 'VHDL-93', 'VHDL-2008', 'Verilog'];
const FOUR_PT = ['Linguagem Preferida do Projeto', 'VHDL-93', 'VHDL-2008', 'Verilog'];
const VALUES = ['', 'vhdl-93', 'vhdl-2008', 'verilog'];
const PT_TITLE = 'Propriedades da Fonte';
// the dialog's Language field (its label's next element): its value, its options' texts, values and disabled ones
const langField = (page) => page.eval(() => {
  const l = [...document.querySelectorAll('.dlg-overlay label')].find((x) => /^(Language|Linguagem):$/.test(x.textContent.trim()));
  const e = l?.nextElementSibling;
  if (!e || e.tagName !== 'SELECT') return null;
  return { value: e.value, options: [...e.options].map((o) => o.textContent), values: [...e.options].map((o) => o.value), disabled: [...e.options].filter((o) => o.disabled).map((o) => o.value) };
});
const setLang = (page, v) => page.eval((x) => {
  const e = [...document.querySelectorAll('.dlg-overlay label')].find((l) => /^(Language|Linguagem):$/.test(l.textContent.trim())).nextElementSibling;
  e.value = x; e.dispatchEvent(new Event('change', { bubbles: true }));
}, v);
const sourceProperties = async (page, file, title = 'Source Properties') => {
  await page.eval((f) => { import('/js/wizards.js').then((w) => w.sourceProperties(f)); }, file);
  await page.waitDialog(`${title} - ${file}`);
};
const settle = (page) => page.eval(async () => { let c; do { c = window.Silinx.reloadChain; await c; } while (c !== window.Silinx.reloadChain); });
// a Design row's badges, as "name [badge] [badge]"
const badges = (page, name) => page.eval((n) => {
  const r = [...document.querySelectorAll('#hier .row')].find((x) => x.querySelector('.lbl')?.textContent === n);
  return r ? [...r.querySelectorAll('.badge')].map((b) => b.textContent) : null;
}, name);
const waitBadges = (page, name, want) => page.waitFor((n, w) => {
  const r = [...document.querySelectorAll('#hier .row')].find((x) => x.querySelector('.lbl')?.textContent === n);
  return r && [...r.querySelectorAll('.badge')].map((b) => b.textContent).join('|') === w.join('|');
}, [name, want], { what: `${name}: ${want.join(' ')}` });
const cancel = async (page, label = 'Cancel') => { await page.dialogButton(label); await page.waitNoDialog(); };

uiTest('#6801 Source Properties: the four choices; a drawing in VHDL-2008 of its own, its badge; a VHDL file by hand its standard, Verilog disabled', E, async (page) => {
  await before6820('Lang4', null, 'gates-fpga', [['basys2/src/gates.sch.json', 'basys2/src/gates.vhd']]);   // (a VHDL-93 project)
  await page.openProject('Lang4');
  await page.waitFor(() => window.Silinx.hdlToSch?.['basys2/src/gates.vhd'], [], { what: 'gates linked' });
  await settle(page);
  assert.deepEqual(await badges(page, 'gates'), ['Schematic', 'VHDL-93']);
  // a drawing's HDL file: the four, the project's chosen
  await sourceProperties(page, 'basys2/src/gates.vhd');
  assert.deepEqual(await langField(page), { value: '', options: FOUR, values: VALUES, disabled: [] });
  await setLang(page, 'vhdl-2008');
  await page.dialogButton('OK');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project.sourceLanguage?.['basys2/src/gates.sch.json'] === 'vhdl-2008', [], { what: 'its own language' });
  await waitBadges(page, 'gates', ['Schematic', 'VHDL-2008']);
  await settle(page);
  await sourceProperties(page, 'basys2/src/gates.sch.json');
  assert.equal((await langField(page)).value, 'vhdl-2008');
  await cancel(page);
  // a test bench written by hand: its standard alone (Verilog shown, disabled, its tip why)
  await sourceProperties(page, 'basys2/sim/tb_gates.vhd');
  assert.deepEqual(await langField(page), { value: '', options: FOUR, values: VALUES, disabled: ['verilog'] });
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay option[value="verilog"]').title), 'A VHDL file written by hand: its VHDL standard only');
  await setLang(page, 'vhdl-2008');
  await page.dialogButton('OK');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project.files.find((f) => f.path === 'basys2/sim/tb_gates.vhd')?.vhdlStandard === '2008', [], { what: 'its own standard' });
  await settle(page);
  // (its badge, the Simulation view's row's)
  assert.equal(await page.eval(async () => (await import('/js/design-only.js')).hdlBadge('vhdl', 'basys2/sim/tb_gates.vhd')), 'VHDL-2008');
  // back to the project's, both
  await sourceProperties(page, 'basys2/sim/tb_gates.vhd');
  await setLang(page, '');
  await page.dialogButton('OK');
  await page.waitNoDialog();
  await sourceProperties(page, 'basys2/src/gates.vhd');
  await setLang(page, '');
  await page.dialogButton('OK');
  await page.waitNoDialog();
  await page.waitFor(() => !window.Silinx.project.sourceLanguage && !('vhdlStandard' in window.Silinx.project.files.find((f) => f.path === 'basys2/sim/tb_gates.vhd')), [], { what: 'the project\'s again' });
  await waitBadges(page, 'gates', ['Schematic', 'VHDL-93']);
  await settle(page);
  assert.equal(await page.eval(async () => (await import('/js/design-only.js')).hdlBadge('vhdl', 'basys2/sim/tb_gates.vhd')), 'VHDL-93');
  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await sourceProperties(page, 'basys2/src/gates.vhd', PT_TITLE);
    await page.waitFor((o) => [...document.querySelectorAll('.dlg-overlay option')].map((x) => x.textContent).join('|') === o.join('|'), [FOUR_PT], { what: 'in Portuguese' });
    assert.equal(await page.eval(() => document.querySelector('.dlg-overlay option[value="verilog"]').title), '');
    await cancel(page, 'Cancelar');
    await sourceProperties(page, 'basys2/sim/tb_gates.vhd', PT_TITLE);
    await page.waitFor(() => document.querySelector('.dlg-overlay option[value="verilog"]')?.title === 'Um ficheiro VHDL escrito à mão: só a sua norma de VHDL', [], { what: 'its tip in Portuguese' });
    await cancel(page, 'Cancelar');
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  assert.deepEqual(await page.eval(() => (window.Silinx.lib?.errors || []).filter((e) => e.severity === 'error' || e.severity === 'warning').map((e) => e.message)), []);
});

uiTest('#6801 the Schematic editor\'s Properties: Schematic sheet ▸ Language, the four choices; VHDL-2008 there is Source Properties\' choice', E, async (page) => {
  await makeProject(env, { name: 'Lang4Sch', template: 'gates-fpga' });
  await page.openProject('Lang4Sch');
  await page.waitFor(() => window.Silinx.hdlToSch?.['basys2/src/gates.vhd'], [], { what: 'gates linked' });
  await page.eval(async () => (await import('/js/drawings.js')).openSch('basys2/src/gates.sch.json'));
  await page.waitFor(() => window.Silinx.active?.schEditor, [], { what: 'the schematic editor' });
  const sheetLang = () => page.eval(() => {
    const f = [...document.querySelectorAll('.doc:not([hidden]) .se-field')].find((x) => ['Language', 'Idioma'].includes(x.querySelector('label')?.textContent));
    const s = f?.querySelector('select');
    return s ? { value: s.value, options: [...s.options].map((o) => o.textContent) } : null;
  });
  await page.waitFor(() => document.querySelector('.doc:not([hidden]) .se-field select'), [], { what: 'the sheet\'s properties' });
  assert.deepEqual(await sheetLang(), { value: '', options: FOUR });
  await page.eval(() => {
    const s = [...document.querySelectorAll('.doc:not([hidden]) .se-field')].find((x) => x.querySelector('label')?.textContent === 'Language').querySelector('select');
    s.value = 'vhdl-2008'; s.dispatchEvent(new Event('change'));
  });
  await page.waitFor(() => window.Silinx.project.sourceLanguage?.['basys2/src/gates.sch.json'] === 'vhdl-2008', [], { what: 'its own language' });
  await waitBadges(page, 'gates', ['Schematic', 'VHDL-2008']);
  await settle(page);
  await page.waitFor(() => [...document.querySelectorAll('.doc:not([hidden]) .se-field select')].some((s) => s.value === 'vhdl-2008'), [], { what: 'the panel says it' });
  // Verilog there: its HDL file made again in it
  await page.eval(() => {
    const s = [...document.querySelectorAll('.doc:not([hidden]) .se-field')].find((x) => x.querySelector('label')?.textContent === 'Language').querySelector('select');
    s.value = 'verilog'; s.dispatchEvent(new Event('change'));
  });
  await page.waitFor(() => window.Silinx.hdlToSch?.['basys2/src/gates.v'], [], { what: 'its Verilog' });
  await waitBadges(page, 'gates', ['Schematic', 'Verilog']);
  await settle(page);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.waitFor((o) => [...document.querySelectorAll('.doc:not([hidden]) .se-field select option')].some((x) => x.textContent === o), [FOUR_PT[0]], { what: 'in Portuguese' });
    assert.deepEqual((await sheetLang()).options, FOUR_PT);
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
});

uiTest('#6801 #7592 New Source asks no language: a module in the project\'s VHDL-2008, its badge; the wizards opened alone: the four choices', E, async (page) => {
  await makeProject(env, { name: 'Lang4New', board: 'basys2' });
  // (its Preferred Language VHDL-2008: VHDL, its vhdlStandard 2008, #6147)
  await writeWs(env, 'Lang4New', 'silinx.json', JSON.stringify({ ...JSON.parse(await readWs(env, 'Lang4New', 'silinx.json')), preferredLanguage: 'vhdl', vhdlStandard: '2008' }, null, 2));
  await page.openProject('Lang4New');
  // New Source's File Name and Location page
  await page.menu('Project', 'Add Source…');
  await page.waitDialog('Add Source');
  await pickSourceType(page, 'Module (HDL)');
  await page.dialogButton('Next >');
  await waitNewSourcePage(page, 'File Name and Location');
  // (no Language asked, #7592: More options', folded, the four choices, the project's Preferred Language preset)
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .more-options-body').hidden), true);
  assert.deepEqual(await langField(page), { value: '', options: FOUR, values: VALUES, disabled: [] });
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'm08');
  await page.dialogButton('Next >');
  await page.waitFor(() => document.querySelector('.dlg-overlay .wiz-main h3')?.textContent === 'Define Module', [], { what: 'Define Module' });
  await page.dialogButton('Next >');
  await page.waitFor(() => document.querySelector('.dlg-overlay .wiz-main h3')?.textContent === 'Summary', [], { what: 'Summary' });
  assert.match(await page.eval(() => document.querySelector('.dlg-overlay .code-box').textContent), /Source Type: Module \(HDL\) \(VHDL-2008\)\nSource Name: m08\.vhd\n/);
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitConsole(/Created Module \(HDL\) \(VHDL-2008\) 'basys2\/src\/m08\.vhd'\./);
  await waitBadges(page, 'm08', ['VHDL-2008']);
  await settle(page);
  // the wizards' first pages, opened alone: each its Language, the four
  for (const [mod, fn, title] of [['modwizard', 'moduleWizard', 'Module Wizard'], ['modwizard', 'schematicWizard', 'Schematic Wizard'], ['tbwizard', 'testBenchWizard', 'Test Bench Wizard'],
    ['clock-wizard', 'clockWizard', 'Clocking Wizard'], ['bram-wizard', 'blockMemoryWizard', 'Block Memory'], ['chart-wizards', 'fsmWizard', 'FSM Wizard'], ['petri-wizard', 'petriWizard', 'Petri Net Wizard']]) {
    await page.eval((m, f) => { import(`/js/${m}.js`).then((x) => x[f]()); }, mod, fn);
    await page.waitDialog(title);
    assert.deepEqual(await langField(page), { value: '', options: FOUR, values: VALUES, disabled: [] }, title);
    await cancel(page);
  }
  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.eval(() => { import('/js/modwizard.js').then((x) => x.moduleWizard()); });
    await page.waitFor((o) => (() => { const l = [...document.querySelectorAll('.dlg-overlay label')].find((x) => x.textContent.trim() === 'Linguagem:'); return l && [...l.nextElementSibling.options].map((x) => x.textContent).join('|') === o.join('|'); })(), [FOUR_PT], { what: 'in Portuguese' });
    await cancel(page, 'Cancelar');
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
});

// a VHDL-2008 drawing's combinational processes process(all) (#6801's follow-up): its own VHDL-2008 by Source Properties,
// the project's by Design Properties (every drawing following it made again), a new drawing in a VHDL-2008 project
uiTest('#6801 a VHDL-2008 drawing generates process(all): Source Properties, Design Properties, a new state diagram', E, async (page) => {
  await before6820('Lang4All', null);   // (a VHDL-93 project)
  await page.openProject('Lang4All');
  const procs = async (f) => (await readWs(env, 'Lang4All', f)).split('\n').filter((l) => /: process \(/.test(l)).map((l) => l.trim());
  // (the file written again: waited for, 10 s at most)
  const waitProcs = async (f, want) => {
    for (let k = 0; k < 100 && JSON.stringify(await procs(f)) !== JSON.stringify(want); k++) await new Promise((r) => setTimeout(r, 100));
    assert.deepEqual(await procs(f), want, f);
  };
  const LISTS = ['state_register : process (clk)', 'next_state_logic : process (state_reg, req, done, night)', 'output_logic : process (state_reg)'];
  const ALL = ['state_register : process (clk)', 'next_state_logic : process (all)', 'output_logic : process (all)'];
  await page.waitFor(() => window.Silinx.hdlToSch?.['basys2/src/traffic.vhd'], [], { what: 'traffic linked' });
  await settle(page);
  assert.deepEqual(await procs('basys2/src/traffic.vhd'), LISTS);
  // its own VHDL-2008
  await sourceProperties(page, 'basys2/src/traffic.vhd');
  await setLang(page, 'vhdl-2008');
  await page.dialogButton('OK');
  await page.waitNoDialog();
  await waitProcs('basys2/src/traffic.vhd', ALL);
  await settle(page);
  assert.equal(await page.eval(async () => (await import('/js/design-only.js')).hdlBadge('vhdl', 'basys2/src/traffic.vhd')), 'VHDL-2008');
  // back to the project's (VHDL-93): the lists again
  await sourceProperties(page, 'basys2/src/traffic.vhd');
  await setLang(page, '');
  await page.dialogButton('OK');
  await page.waitNoDialog();
  await waitProcs('basys2/src/traffic.vhd', LISTS);
  // the project in VHDL-2008 by Design Properties: made again
  await page.menu('Project', 'Design Properties…');
  await page.waitDialog('Design Properties');
  await page.eval(() => {
    const p = [...document.querySelectorAll('.dlg-overlay label')].find((x) => x.textContent === 'Preferred Language:').nextElementSibling;
    p.value = 'vhdl-2008'; p.dispatchEvent(new Event('change'));
  });
  await page.dialogButton('OK');
  await page.waitNoDialog();
  await page.waitConsole(/Preferred Language: VHDL-2008 \(2 drawing\(s\) now in it, their HDL made again in it\)\./);
  await waitProcs('basys2/src/traffic.vhd', ALL);
  await settle(page);
  // a new state diagram there: in VHDL-2008 at once
  await page.menu('Project', 'Add Source…');
  await page.waitDialog('Add Source');
  await pickSourceType(page, 'Finite State Machine (FSM)');
  await page.dialogButton('Next >');
  await waitNewSourcePage(page, 'File Name and Location');
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'ctl');
  await page.dialogButton('Next >');
  await page.waitFor(() => document.querySelector('.dlg-overlay .wiz-main h3')?.textContent === 'Summary', [], { what: 'Summary' });
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.fileTree.includes('basys2/src/ctl.fsm.json'), [], { what: 'ctl made' });
  for (let k = 0; k < 100 && JSON.parse(await readWs(env, 'Lang4All', 'basys2/src/ctl.fsm.json')).vhdlStandard !== '2008'; k++) await new Promise((r) => setTimeout(r, 100));
  assert.equal(JSON.parse(await readWs(env, 'Lang4All', 'basys2/src/ctl.fsm.json')).vhdlStandard, '2008');
  // (an empty state diagram has no HDL yet, its errors to fix: its HDL as it will be, a state and a transition drawn)
  const m = JSON.parse(await readWs(env, 'Lang4All', 'basys2/src/ctl.fsm.json'));
  const drawn = { ...m, states: [{ id: 's0', name: 'S0', x: 100, y: 100, outputs: {} }, { id: 's1', name: 'S1', x: 300, y: 100, outputs: {} }], initial: 's0',
    transitions: [{ id: 't0', from: 's0', to: 's1', cond: '' }, { id: 't1', from: 's1', to: 's0', cond: '' }] };
  const r = viewHdl('basys2/src/ctl.fsm.json', JSON.stringify(drawn), { linked: () => false });
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.text.split('\n').filter((l) => /_logic : process \(/.test(l)).map((l) => l.trim()), ['next_state_logic : process (all)']);
  assert.deepEqual(await page.eval(() => (window.Silinx.lib?.errors || []).filter((e) => e.severity === 'error' || e.severity === 'warning').map((e) => e.message)), []);
});

// a project VHDL-2008 before #6820 (#6836): its drawings' models without the standard, their HDL with lists; opened, they
// are put in it, process(all), said in the console (in Portuguese too)
for (const [lang, said] of [['en', "basys2/src/traffic.fsm.json is in VHDL-2008, its project's: its HDL made in it (process(all))"],
  ['pt', 'basys2/src/traffic.fsm.json está em VHDL-2008, a do seu projeto: o seu HDL feito nela (process(all))']]) {
  uiTest(`#6836 an old VHDL-2008 project's drawings made process(all) as it is opened (${lang})`, E, async (page) => {
    const name = `Old2008${lang}`;
    await before6820(name, '2008');
    const procs = async () => (await readWs(env, name, 'basys2/src/traffic.vhd')).split('\n').filter((l) => /: process \(/.test(l)).map((l) => l.trim());
    assert.deepEqual(await procs(), ['state_register : process (clk)', 'next_state_logic : process (state_reg, req, done, night)', 'output_logic : process (state_reg)']);
    await page.eval(async (l) => (await import('/js/i18n.js')).setLanguage(l), lang);
    try {
      await page.openProject(name);
      await page.waitFor((s) => window.__console().includes(s), [said], { what: 'the drawing put in VHDL-2008, said' });
      await settle(page);
      assert.deepEqual(await procs(), ['state_register : process (clk)', 'next_state_logic : process (all)', 'output_logic : process (all)']);
      assert.equal(JSON.parse(await readWs(env, name, 'basys2/src/traffic.fsm.json')).vhdlStandard, '2008');
      // (no warning: the console's warnings none)
      assert.deepEqual((await page.consoleText()).split('\n').filter((l) => /WARNING|AVISO/.test(l)), []);
      assert.deepEqual(await badges(page, 'u_fsm : traffic'), ['FSM', lang === 'pt' ? 'Esquemático' : 'Schematic', 'VHDL-2008']);
    } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  });
}
