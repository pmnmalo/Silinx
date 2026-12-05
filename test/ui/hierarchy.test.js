// UI: the Design pane's hierarchy (#207, #220): one row per module / instance, its base's icon on the
// left and a badge for each of its views after its name: the drawing's first ([Schematic] [ASM] [FSM]
// [Algebra] [Petri], the base, marked; a Petri net's [FSM] after it, #2696), its HDL's last, named by its
// language ([VHDL] / [Verilog]: first only when the module is only HDL); no child rows for the views. The
// examples; a badge opens its view, its right-click shows that view's commands
// (no Convert to HDL / HDL as base / Remove Synchronized …, #220); the module's menu (no truth table
// of the module, no Export as ISE Schematic); a schematic's block (#175) is a plain HDL module; every
// source has its HDL: a new drawing of every kind gets its HDL file at once (in the project's
// preferred language), a project with a drawing without one gets it when it is opened; a project
// whose drawing had its HDL as the base (before #220) gets the drawing as the base without losing
// anything; the keyboard; Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { setupUi, uiTest, makeProject, readWs, tick } from './harness.js';
import { readStamp } from '../../core/hdl-cache.js';   // (the HDL files' silinx-sync line aside, #5872)
import { newDoc, normalizeDoc, symbolPins } from '../../core/schdoc.js';
import { viewHdl } from '../../core/view-hdl.js';
import { newModel } from '../../core/asm.js';
import { newFsm } from '../../core/fsm.js';
import { newPetri } from '../../core/petri.js';

let env;
// (its files in the device's folder, as the product's: #7013, #7200)
process.env.SILINX_DEVICE_FOLDERS = '1';
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

// every row of the tree (the collapsed ones too), indented by its depth: "icon label [base*] [badge] (meta)"
const rows = (page) => page.eval(() => [...document.querySelectorAll('#hier .row')].map((r) => {
  let d = 0;
  for (let u = r.parentElement.parentElement; u && u.id !== 'hier'; u = u.parentElement) if (u.tagName === 'UL') d++;
  const b = [...r.querySelectorAll('.badge')].map((x) => `[${x.textContent}${x.classList.contains('base') ? '*' : ''}]`);
  return `${'  '.repeat(d - 1)}${r.querySelector('.ico')?.dataset.ico} ${r.querySelector('.lbl').textContent}${b.length ? ` ${b.join(' ')}` : ''}${r.querySelector('.meta') ? ` ${r.querySelector('.meta').textContent}` : ''}`;
}));
// the badges' tips of the rows that have badges: "label: badge (tip) badge (tip)"
const tips = (page) => page.eval(() => [...document.querySelectorAll('#hier .row')].filter((r) => r.querySelector('.badge'))
  .map((r) => `${r.querySelector('.lbl').textContent}: ${[...r.querySelectorAll('.badge')].map((b) => `${b.textContent} (${b.title})`).join(' ')}`));
// the badge `text` of the row `label` (a click, a right-click)
const badge = async (page, label, text, opts = {}) => {
  const at = await page.waitFor((l, t) => {
    const r = [...document.querySelectorAll('#hier .row')].find((x) => x.querySelector('.lbl').textContent === l && x.getClientRects().length);
    const b = r && [...r.querySelectorAll('.badge')].find((x) => x.textContent === t);
    if (!b) return null;
    // (a narrow pane scrolls sideways to it: the name and the badges stay whole, #207)
    b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const k = b.getBoundingClientRect();
    return { x: k.left + k.width / 2, y: k.top + k.height / 2 };
  }, [label, text], { what: `badge ${text} of ${label}` });
  return page.click(at, opts);
};
const menuLabels = (page) => page.waitFor(() => { const m = [...document.querySelectorAll('body > .menu-popup .mi')].map((i) => i.textContent.trim()); return m.length ? m : null; }, [], { what: 'the context menu' });
// a row's own menu (a right-click on its name)
const rowMenu = async (page, label) => { await page.treeRow('#hier', label, { right: true, exact: true }); const m = await menuLabels(page); await page.closeMenus(); return m; };
// a module's menu with its drawing's commands (#2872: before New Source…, no Share Module… since #5897)
const withDrawing = (menu, ...items) => { const i = menu.indexOf('Add Source…'); return [...menu.slice(0, i), ...items, ...menu.slice(i)]; };
const badgeMenu = async (page, label, text) => { await badge(page, label, text, { button: 'right' }); const m = await menuLabels(page); await page.closeMenus(); return m; };
// what the last opening of a project logged about its sources (before its "Project … opened" line):
// the lines on its files, the warnings and the errors
const consoleAfterOpen = async (page) => {
  const lines = (await page.consoleText()).split('\n');
  const opened = lines.flatMap((l, i) => (/^Project ".*" opened/.test(l) ? [i] : []));
  return lines.slice(opened.length > 1 ? opened.at(-2) + 1 : 0, opened.at(-1)).filter((l) => /^(WARNING|ERROR)\b|^basys2\/src\//.test(l));
};

const EXAMPLES = {
  'gates-fpga': {
    rows: [
      'circuit H_gates-fpga [Circuit*] (bench.circ.json)',
      '  chip Basys2 [VHDL-2008] (xc3s250e-4-cp132)',
      '    moduleTop gates [Schematic*] [VHDL-2008] (gates.sch.json)',
    ],
    tips: ['H_gates-fpga: Circuit (Open)', 'Basys2: VHDL-2008 (Its language: change it in its Properties, on the bench)', 'gates: Schematic (Base: its HDL is generated from it) VHDL-2008 (Generated from the schematic)'],
  },
  'traffic-fpga': {
    rows: [
      'circuit H_traffic-fpga [Circuit*] (bench.circ.json)',
      '  chip Basys2 [VHDL-2008] (xc3s250e-4-cp132)',
      '    moduleTop top [VHDL-2008*] (top.vhd)',
      '      verilog u_display : sevenseg [Verilog*] [VHDL-2008] (sevenseg.v)',
      '      fsm u_fsm : traffic [FSM*] [Schematic] [VHDL-2008] (traffic.fsm.json)',
      '      algebra u_lamps : lamps [Algebra*] [Schematic] [VHDL-2008] (lamps.bool.json)',
      '      vhdl u_timer : timer [VHDL-2008*] (timer.vhd)',
    ],
    tips: [
      'H_traffic-fpga: Circuit (Open)',   // (the project's row: its bench, #6834)
      'Basys2: VHDL-2008 (Its language: change it in its Properties, on the bench)',   // (its device's language, #7192)
      'top: VHDL-2008 (Open)',
      'u_display : sevenseg: Verilog (Open) VHDL-2008 (Translated to VHDL (read-only))',
      'u_fsm : traffic: FSM (Base: its HDL is generated from it) Schematic (Its gate-level implementation: the state flip-flops and the logic in gates) VHDL-2008 (Generated from the state diagram)',
      'u_lamps : lamps: Algebra (Base: its HDL is generated from it) Schematic (Generated from the Boolean algebra, in its HDL logic form) VHDL-2008 (Generated from the Boolean algebra)',
      'u_timer : timer: VHDL-2008 (Open)',
    ],
  },
  'blinky-fpga': {
    rows: [
      'circuit H_blinky-fpga [Circuit*] (bench.circ.json)',
      '  chip Basys2 [VHDL-2008] (xc3s250e-4-cp132)',
      '    moduleTop top [VHDL-2008*] (top.vhd)',
      '      vhdl u_count : bcd_counter [VHDL-2008*] (bcd_counter.vhd)',
      '      verilog u_display : sevenseg [Verilog*] [VHDL-2008] (sevenseg.v)',
      '      vhdl u_knight : knight [VHDL-2008*] (knight.vhd)',
      '      verilog u_pre : prescaler [Verilog*] [VHDL-2008] (counter.v)',
      '      asm u_speed : speed_ctrl [ASM*] [VHDL-2008] (speed_ctrl.asm.json)',
    ],
    tips: [
      'H_blinky-fpga: Circuit (Open)',   // (the project's row: its bench, #6834)
      'Basys2: VHDL-2008 (Its language: change it in its Properties, on the bench)',   // (its device's language, #7192)
      'top: VHDL-2008 (Open)',
      'u_count : bcd_counter: VHDL-2008 (Open)',
      'u_display : sevenseg: Verilog (Open) VHDL-2008 (Translated to VHDL (read-only))',
      'u_knight : knight: VHDL-2008 (Open)',
      'u_pre : prescaler: Verilog (Open) VHDL-2008 (Translated to VHDL (read-only))',
      'u_speed : speed_ctrl: ASM (Base: its HDL is generated from it) VHDL-2008 (Generated from the state machine)',
    ],
  },
};

for (const [ex, want] of Object.entries(EXAMPLES)) {
  // (the Design task's tree; the Simulate task's, the test bench at its root: test/ui/task-hierarchy.test.js)
  uiTest(`Design pane (#207, #220), the example ${ex}: one row per module, its views as badges after its name (the drawing's first, its HDL's last)`, E, async (page) => {
    await makeProject(env, { name: `H_${ex}`, template: ex });
    await page.openProject(`H_${ex}`);
    await page.waitFor((n) => document.querySelectorAll('#hier .row').length === n, [want.rows.length], { what: 'the hierarchy' });
    assert.deepEqual(await rows(page), want.rows);
    // the constraints not in the design's tree (#1250): on the Files page
    await page.leftTab('files');
    await page.waitFor(() => [...document.querySelectorAll('#files-page tr')].some((tr) => /^basys2\/constraints\/\w+\.ucf$/.test(tr.dataset.file || '')), [], { what: 'the UCF on the Files page' });
    await page.leftTab('design');
    // the badges tell what they are: the drawing the base, its HDL generated from it
    assert.deepEqual(await tips(page), want.tips);
    // (no message of a drawing's base: the word alone, the welcome's "bit database" not one, #7031)
    assert.doesNotMatch(await page.consoleText(), /WARNING|ERROR|generated from|made again|\bbase\b/);
  });
}

// #1303: a module defined again in another file: the library uses the last one, the first file's row stays, marked
uiTest('Design pane (#1303): a module defined again in another file keeps the first file\'s row, marked "redefined in", opening its source', E, async (page) => {
  const ent = (n, w) => `library ieee; use ieee.std_logic_1164.all;\nentity ${n} is port (a : in std_logic; y : out std_logic); end ${n};\narchitecture r of ${n} is begin y <= ${w}; end r;\n`;
  await makeProject(env, { name: 'H_dup', top: '', files: { 'xc3s250e/src/first.vhd': ent('xxx', 'a'), 'xc3s250e/src/second.vhd': ent('xxx', 'not a') } });
  await page.openProject('H_dup');
  await page.waitFor(() => [...document.querySelectorAll('#hier .row')].some((r) => r.querySelector('.ico')?.dataset.ico === 'warn'), [], { what: 'the redefined row' });
  const r = (await rows(page)).filter((x) => /xxx/.test(x));
  assert.equal(r.length, 2, r.join(' | '));
  assert.ok(r.some((x) => /^\s*vhdl xxx \[VHDL-93\*\] \(second\.vhd\)$/.test(x)), r.join(' | '));
  assert.ok(r.some((x) => /^\s*warn xxx \(first\.vhd, redefined in second\.vhd\)$/.test(x)), r.join(' | '));
  // (the library's warning, as before)
  assert.deepEqual(await page.eval(() => window.SilinxApp.S.lib.errors.map((e) => `${e.severity} ${e.file}: ${e.message}`)), ["warning xc3s250e/src/second.vhd: module 'xxx' redefined (previous in xc3s250e/src/first.vhd)"]);
  // its row opens the first file's source
  await page.eval(() => { const row = [...document.querySelectorAll('#hier .row')].find((x) => x.querySelector('.ico')?.dataset.ico === 'warn'); row.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); });
  await page.waitFor(() => window.Silinx.active?.id === 'file:xc3s250e/src/first.vhd', [], { what: 'the first source' });
  // a drawing's module (gates' schematic) declared again in an HDL file: the schematic's row kept, opening the schematic
  await makeProject(env, { name: 'H_dup_sch', template: 'gates-fpga', files: { 'basys2/src/zz_other.vhd': ent('gates', 'a') } });
  await page.openProject('H_dup_sch');
  await page.waitFor(() => [...document.querySelectorAll('#hier .row')].some((x) => x.querySelector('.ico')?.dataset.ico === 'warn'), [], { what: 'the schematic\'s row' });
  const g = (await rows(page)).filter((x) => /gates/.test(x) && !/tb_/.test(x));
  assert.ok(g.some((x) => /^\s*warn gates \(gates\.sch\.json, redefined in zz_other\.vhd\)$/.test(x)), g.join(' | '));
  await page.eval(() => { const row = [...document.querySelectorAll('#hier .row')].find((x) => x.querySelector('.ico')?.dataset.ico === 'warn'); row.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); });
  await page.waitFor(() => window.Silinx.active?.id === 'sch:basys2/src/gates.sch.json', [], { what: 'the schematic' });
});

// the menus of every module's row and badge in the examples: none of the commands removed by #220
uiTest('Design pane (#220, #2872): a badge opens its view; a right-click shows the row\'s menu on its name and on every badge, the drawing\'s commands in it; its Open opens the drawing; no Convert to HDL, HDL as base, Remove Synchronized, truth table of a module', E, async (page) => {
  await makeProject(env, { name: 'H_badges', template: 'gates-fpga' });
  await page.openProject('H_badges');
  await badge(page, 'gates', 'VHDL-2008');
  await page.waitFor(() => window.Silinx.active?.id === 'file:basys2/src/gates.vhd', [], { what: 'the HDL opened by its badge' });
  // its banner: read-only, generated from the schematic (#1176)
  await page.waitFor(() => document.querySelector('.doc:not([hidden]) [data-sync-banner]')?.textContent === 'Read-only, generated from gates.sch.json', [], { what: 'the HDL editor\'s banner' });
  await badge(page, 'gates', 'Schematic');
  await page.waitFor(() => window.Silinx.active?.id === 'sch:basys2/src/gates.sch.json', [], { what: 'the schematic opened by its badge' });
  // the row stays selected: its processes, the drawing's first (none to convert it or move its base)
  assert.equal(await page.eval(() => document.querySelector('#hier .row.sel .lbl').textContent), 'gates');
  const procs = await page.eval(() => [...document.querySelectorAll('#procs .lbl')].map((l) => l.textContent));
  assert.deepEqual(procs.slice(0, 2), ['View/Edit Schematic', 'Design Summary/Reports']);
  assert.ok(!procs.some((p) => /Convert to HDL|as base|Generate HDL/.test(p)), procs.join(' | '));
  // one menu on the name and on every badge (#2872): the module's, the schematic's commands in it
  const MODULE = ['Set as Top Module', 'Open', 'Rename…', 'Duplicate…', 'Eject', 'Remove from Project', 'Remove and Delete Files…', 'Check Syntax', 'View RTL Schematic', 'Edit Symbol', 'Verify Equivalence…', 'Verify Assertions…', 'Add Source…', 'Versions…', 'Source Properties…'];   // (Versions…, #6529; Remove… after Duplicate…, #5897; a drawing's Eject, #7193)
  // (gates the top: Unset as Top Module, #1220)
  // (no Export as ISE Schematic (.sch)…, #3313: no drawing commands for a schematic)
  const GATES = ['Unset as Top Module', ...MODULE.slice(1)];
  assert.deepEqual(await rowMenu(page, 'gates'), GATES);
  assert.deepEqual(await badgeMenu(page, 'gates', 'Schematic'), GATES);
  assert.deepEqual(await badgeMenu(page, 'gates', 'VHDL-2008'), GATES);
  // its Open: the drawing, as a double-click (not the HDL generated from it)
  await page.eval(() => window.SilinxApp.closeDoc(window.SilinxApp.findDoc('sch:basys2/src/gates.sch.json')));
  await badge(page, 'gates', 'VHDL-2008', { button: 'right' });
  await page.click('body > .menu-popup .mi', { text: 'Open' });
  await page.waitFor(() => window.Silinx.active?.id === 'sch:basys2/src/gates.sch.json', [], { what: 'the schematic opened by the menu\'s Open' });
  // the HDL editor's menu opens the schematic
  await page.eval(() => window.SilinxApp.openFile('basys2/src/gates.vhd'));
  await page.waitFor(() => window.Silinx.active?.id === 'file:basys2/src/gates.vhd' && window.Silinx.active.editor);
  const at = await page.eval(() => { const r = document.querySelector('.doc:not([hidden]) .cm-editor').getBoundingClientRect(); return { x: r.left + 80, y: r.top + 40 }; });
  await page.click(at, { button: 'right' });
  const ed = await menuLabels(page);
  await page.closeMenus();
  assert.equal(ed.at(-1), 'Open Schematic', ed.join(' | '));
  assert.ok(!ed.some((l) => /Synchronized/.test(l)), ed.join(' | '));

  // the other drawings: the same on the name and on every badge, the drawing's commands in it
  await makeProject(env, { name: 'H_badges2', template: 'traffic-fpga' });
  await page.openProject('H_badges2');
  const TRAFFIC = withDrawing(MODULE, 'Convert to ASM chart');
  for (const b of [null, 'FSM', 'Schematic', 'VHDL-2008']) assert.deepEqual(await (b ? badgeMenu(page, 'u_fsm : traffic', b) : rowMenu(page, 'u_fsm : traffic')), TRAFFIC, b);
  for (const b of [null, 'Algebra', 'Schematic', 'VHDL-2008']) assert.deepEqual(await (b ? badgeMenu(page, 'u_lamps : lamps', b) : rowMenu(page, 'u_lamps : lamps')), MODULE, b);
  const PLAIN = ['Set as Top Module', 'Open', 'Rename…', 'Duplicate…', 'Remove from Project', 'Remove and Delete Files…', 'Check Syntax', 'View RTL Schematic', 'Edit Symbol', 'Verify Equivalence…', 'Verify Assertions…',
    'Convert to Schematic (editable)…', 'Convert to State Machine (ASM)…', 'Convert to State Diagram (FSM)…', 'Add Source…', 'Versions…', 'Source Properties…'];
  assert.deepEqual(await badgeMenu(page, 'u_timer : timer', 'VHDL-2008'), PLAIN);
  assert.deepEqual(await badgeMenu(page, 'u_display : sevenseg', 'Verilog'), PLAIN);
  assert.deepEqual(await badgeMenu(page, 'u_lamps : lamps', 'VHDL-2008'), MODULE);
  await makeProject(env, { name: 'H_badges3', template: 'blinky-fpga' });
  await page.openProject('H_badges3');
  const SPEED = withDrawing(MODULE, 'Convert to State Diagram (FSM)…');
  for (const b of [null, 'ASM', 'VHDL-2008']) assert.deepEqual(await (b ? badgeMenu(page, 'u_speed : speed_ctrl', b) : rowMenu(page, 'u_speed : speed_ctrl')), SPEED, b);
  // a Petri net (its HDL file made when the project opens, #207): the module's menu, the net's View State Machine in it,
  // on its name and on its badges alike
  await makeProject(env, { name: 'H_badges4', top: 'ctl', files: { 'xc3s250e/src/ctl.pn.json': JSON.stringify(newPetri('ctl', 'vhdl'), null, 2) } });
  await page.openProject('H_badges4');
  const NET = await rowMenu(page, 'ctl');
  assert.deepEqual(NET, withDrawing(['Unset as Top Module', ...MODULE.slice(1)], 'View State Machine (FSM)'));
  const netBadges = await page.eval(() => [...[...document.querySelectorAll('#hier .row')].find((r) => r.querySelector('.lbl').textContent === 'ctl').querySelectorAll('.badge')].map((b) => b.textContent));
  assert.ok(netBadges.length >= 1, netBadges.join(' | '));
  for (const b of netBadges) assert.deepEqual(await badgeMenu(page, 'ctl', b), NET, b);
  assert.doesNotMatch(await page.consoleText(), /WARNING|ERROR/);
});

// the user's case: a schematic with a block (a 2-to-4 decoder with enable, an entity of its own in
// the schematic's HDL, #175), the schematic alone in the project (no HDL file, #177)
function esqDoc() {
  const doc = newDoc('esq', 'vhdl');
  const s = { id: 'S1', type: 'decoder', x: 200, y: 200, rot: 0, mirror: false, name: 'XLXI_1', params: { n: 2, en: true } };
  doc.symbols.push(s);
  for (const p of symbolPins(normalizeDoc({ ...doc, symbols: [s] }).symbols[0], {})) {
    const at = { x: p.x + (p.dir === 'in' ? -40 : 40), y: p.y };
    doc.ports.push({ id: `P${doc.ports.length + 1}`, name: p.name.toLowerCase(), dir: p.dir, width: p.width || 1, x: at.x, y: at.y });
    doc.wires.push({ id: `W${doc.wires.length + 1}`, points: [at, { x: p.x, y: p.y }] });
  }
  return doc;
}

uiTest('every source has its HDL (#207): a schematic without an HDL file gets it when the project is opened; its block shown as its composition (#4984), never with the schematic\'s badge', E, async (page) => {
  const doc = esqDoc();
  const text = JSON.stringify(doc, null, 1);
  await makeProject(env, { name: 'teste', files: { 'xc3s250e/src/esq.sch.json': text }, top: 'esq' });
  await page.openProject('teste');
  await page.waitConsole(/xc3s250e\/src\/esq\.vhd generated from xc3s250e\/src\/esq\.sch\.json \(every source has its HDL\)/);
  await page.waitFor(() => window.Silinx.hdlToSch?.['xc3s250e/src/esq.vhd'] === 'xc3s250e/src/esq.sch.json', [], { what: 'linked' });
  // the file: the HDL made for the schematic, linked to it (the schematic the base), in the project
  assert.equal(readStamp(await readWs(env, 'teste', 'xc3s250e/src/esq.vhd')).body, viewHdl('xc3s250e/src/esq.sch.json', text).text);
  const saved = JSON.parse(await readWs(env, 'teste', 'xc3s250e/src/esq.sch.json'));
  assert.deepEqual([saved.generatedFile, saved.base], ['xc3s250e/src/esq.vhd', undefined]);
  assert.ok((await page.eval(() => window.Silinx.project.files.map((f) => f.path))).includes('xc3s250e/src/esq.vhd'));
  // logged once
  assert.equal((await page.consoleText()).match(/generated from xc3s250e\/src\/esq\.sch\.json/g).length, 1);
  assert.deepEqual(await rows(page), [
    'circuit teste [Circuit*] (bench.circ.json)',
    '  chip xc3s250e-4-cp132 [VHDL-93]',
    '    moduleTop esq [Schematic*] [VHDL-93] (esq.sch.json)',
    // (the decoder's block: its composition, not the HDL entity generated for it, esq_d2_4e, #4984)
    '      schematic xlxi_1 : D2_4E [Schematic*] [VHDL-93] (composition)',
    '        schematic U0 : D1_2E [Schematic*] [VHDL-93] (composition)',
    '        schematic U1 : D1_2E [Schematic*] [VHDL-93] (composition)',
    '        schematic U2 : D1_2E [Schematic*] [VHDL-93] (composition)',
  ]);
  // opened again: nothing more to generate, the same rows
  await page.openProject('teste');
  await page.waitFor(() => document.querySelectorAll('#hier .row').length === 7);
  assert.equal((await page.consoleText()).match(/generated from xc3s250e\/src\/esq\.sch\.json/g).length, 1);
  assert.doesNotMatch(await page.consoleText(), /WARNING|ERROR/);
});

// New Source of every drawn type: its HDL file at once, in the project's preferred language; the
// row with both badges, the drawing's first
const KINDS = [
  { type: 'sch', name: 'g1', file: 'xc3s250e/src/g1.sch.json', ico: 'schematic', badge: 'Schematic', id: 'sch:xc3s250e/src/g1.sch.json' },
  { type: 'asm', name: 'c1', file: 'xc3s250e/src/c1.asm.json', ico: 'asm', badge: 'ASM', id: 'asm:xc3s250e/src/c1.asm.json' },
  { type: 'fsm', name: 'f1', file: 'xc3s250e/src/f1.fsm.json', ico: 'fsm', badge: 'FSM', views: ' [Schematic]', id: 'fsm:xc3s250e/src/f1.fsm.json' },   // ([Schematic]: its gate-level implementation, #4910)
  { type: 'tt', name: 't1', file: 'xc3s250e/src/t1.bool.json', ico: 'algebra', badge: 'Algebra', views: ' [Schematic]', id: 'tt:xc3s250e/src/t1.bool.json' },
  { type: 'petri', name: 'p1', file: 'xc3s250e/src/p1.pn.json', ico: 'petri', badge: 'Petri', views: ' [FSM]', id: 'pn:xc3s250e/src/p1.pn.json' },   // ([FSM]: its state machine, #2696)
];
// a chart starts empty (#2176), with no HDL until it can have one: one with its states, already in the project
const CHART = { asm: [newModel, 'openAsm'], fsm: [newFsm, 'openFsm'] };
const charts = (lang) => Object.fromEntries(KINDS.filter((k) => CHART[k.type]).map((k) => [k.file, JSON.stringify(CHART[k.type][0](k.name, lang), null, 2)]));
// a schematic, a truth table or a Petri net (empty, it has no problems) by New Source; a chart opened
async function newOrOpen(page, k) {
  if (CHART[k.type]) await page.eval((fn, file) => window.SilinxApp[fn](file), CHART[k.type][1], k.file);
  else {
    await page.eval(async (t) => { (await import('/js/wizards.js')).newSourceWizard({ type: t }); }, k.type);
    await page.waitDialog('Add Source');
    await page.dialogButton('Next >');
    await page.fill('.dlg-overlay .wiz-main input[type=text]', k.name);
    await page.dialogButton('Next >');
    await page.dialogButton('Finish');
    await page.waitNoDialog();
  }
  await page.waitFor((id) => window.Silinx.active?.id === id, [k.id], { what: `the editor of ${k.file}` });
}
for (const [lang, L, ext] of [['vhdl', 'VHDL-93', 'vhd'], ['verilog', 'Verilog', 'v']]) {
  uiTest(`every source has its HDL (#207): New Source of a schematic, truth table and Petri net creates its HDL file at once, an ASM chart and state diagram with states have it; its row: [drawing*] [${L}] (preferred language ${L}, #220)`, E, async (page) => {
    const pj = `H_new_${lang}`;
    await makeProject(env, { name: pj, top: '', preferredLanguage: lang, files: charts(lang) });
    await page.openProject(pj);
    for (const k of KINDS) {
      await newOrOpen(page, k);
      const hdl = `xc3s250e/src/${k.name}.${ext}`;
      await page.waitConsole(new RegExp(`${hdl.replace('.', '\\.')} generated from ${k.file.replace(/\./g, '\\.')} \\(every source has its HDL\\)`));
      await page.waitFor((f, h) => window.Silinx.hdlToSch?.[h] === f, [k.file, hdl], { what: `${k.file} linked to ${hdl}` });
      const d = JSON.parse(await readWs(env, pj, k.file));
      assert.equal(d.generatedFile, hdl, k.file);
      assert.equal(readStamp(await readWs(env, pj, hdl)).body, viewHdl(k.file, JSON.stringify({ ...d, generatedFile: undefined })).text, hdl);
      await page.waitFor((n) => [...document.querySelectorAll('#hier .row')].some((r) => r.querySelector('.lbl').textContent === n), [k.name]);
      const row = (await rows(page)).find((r) => r.trim().startsWith(`${k.ico} ${k.name} `));
      assert.equal(row?.trim(), `${k.ico} ${k.name} [${k.badge}*]${k.views || ''} [${L}] (${k.file.split('/').pop()})`);
    }
    assert.doesNotMatch(await page.consoleText(), /WARNING|ERROR/);
  });
}

uiTest('#2176 #207 New Source of an empty ASM chart or state diagram: no HDL file until it can have one, no warnings', E, async (page) => {
  await makeProject(env, { name: 'H_empty', top: '' });
  await page.openProject('H_empty');
  for (const k of KINDS.filter((x) => CHART[x.type])) {
    await page.eval(async (t) => { (await import('/js/wizards.js')).newSourceWizard({ type: t }); }, k.type);
    await page.waitDialog('Add Source');
    await page.dialogButton('Next >');
    await page.fill('.dlg-overlay .wiz-main input[type=text]', k.name);
    await page.dialogButton('Next >');
    await page.dialogButton('Finish');
    await page.waitNoDialog();
    await page.waitFor((id) => window.Silinx.active?.id === id, [k.id], { what: `the editor of ${k.file}` });
    assert.equal(JSON.parse(await readWs(env, 'H_empty', k.file)).generatedFile, undefined, k.file);
    assert.equal(await page.eval((f) => window.Silinx.fileTree.includes(f), `xc3s250e/src/${k.name}.vhd`), false, k.file);
  }
  assert.doesNotMatch(await page.consoleText(), /WARNING|ERROR/);
});

uiTest('Design pane (#207) from the keyboard: ↑ / ↓ select, ← / → collapse / expand, Enter opens the base, Tab reaches the selected row\'s badges, Enter on a badge opens that view', E, async (page) => {
  await makeProject(env, { name: 'H_keys', template: 'traffic-fpga' });
  await page.openProject('H_keys');
  await page.treeRow('#hier', 'top', { exact: true });
  await page.eval(() => document.querySelector('#hier .tree').focus());
  const sel = () => page.eval(() => document.querySelector('#hier .row.sel .lbl').textContent);
  // (the instances by their names, #3819: u_display, u_fsm, u_lamps, u_timer)
  await page.key('ArrowDown');
  assert.equal(await sel(), 'u_display : sevenseg');
  await page.key('ArrowDown');
  assert.equal(await sel(), 'u_fsm : traffic');
  await page.key('ArrowDown');
  assert.equal(await sel(), 'u_lamps : lamps');
  await page.key('ArrowUp');
  assert.equal(await sel(), 'u_fsm : traffic');
  // ←: to the parent, again: collapsed; →: expanded
  await page.key('ArrowLeft');
  assert.equal(await sel(), 'top');
  await page.key('ArrowLeft');
  assert.equal(await page.eval(() => document.querySelector('#hier [data-key="m:top"]').nextElementSibling.hidden), true);
  await page.key('ArrowRight');
  assert.equal(await page.eval(() => document.querySelector('#hier [data-key="m:top"]').nextElementSibling.hidden), false);
  await page.key('ArrowRight');
  assert.equal(await sel(), 'u_display : sevenseg');
  await page.key('ArrowDown');
  assert.equal(await sel(), 'u_fsm : traffic');
  // Enter: the base (the state diagram)
  await page.key('Enter');
  await page.waitFor(() => window.Silinx.active?.id === 'fsm:basys2/src/traffic.fsm.json', [], { what: 'the state diagram opened from the keyboard' });
  // Tab: the badges of the selected row ([FSM] first, then [Schematic], #4910, then [VHDL]), Enter opens it
  await page.eval(() => document.querySelector('#hier .tree').focus());
  const at = () => page.eval(() => document.activeElement.closest('.row')?.querySelector('.lbl').textContent + ' ' + document.activeElement.textContent);
  await page.key('Tab');
  assert.equal(await at(), 'u_fsm : traffic FSM');
  await page.key('Tab');
  assert.equal(await at(), 'u_fsm : traffic Schematic');
  await page.key('Tab');
  assert.equal(await at(), 'u_fsm : traffic VHDL-2008');
  await page.key('Enter');
  await page.waitFor(() => window.Silinx.active?.id === 'file:basys2/src/traffic.vhd', [], { what: 'the HDL opened from its badge' });
  // only the selected row's badges are on the Tab path
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#hier .badge[tabindex="0"]')].map((b) => b.closest('.row').querySelector('.lbl').textContent + ':' + b.textContent)), ['u_fsm : traffic:FSM', 'u_fsm : traffic:Schematic', 'u_fsm : traffic:VHDL-2008']);
});

uiTest('Design pane (#207, #220) in Portuguese: the badges [FSM] [Álgebra] [VHDL-2008] [Verilog] and their tips; a badge\'s menu', E, async (page) => {
  await makeProject(env, { name: 'H_pt', template: 'traffic-fpga' });
  await page.openProject('H_pt');
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  try {
    await page.waitFor(() => [...document.querySelectorAll('#hier .badge')].some((b) => b.textContent === 'Álgebra'), [], { what: 'the badges in Portuguese' });
    assert.deepEqual(await tips(page), [
      'H_pt: Circuito (Abrir)',   // (the project's row, its bench, #6834)
      'Basys2: VHDL-2008 (A sua linguagem: mude-a nas suas Propriedades, na bancada)',   // (its device's language, #7192)
      'top: VHDL-2008 (Abrir)',
      'u_display : sevenseg: Verilog (Abrir) VHDL-2008 (Traduzido para VHDL (só de leitura))',
      'u_fsm : traffic: FSM (Base: o seu HDL é gerado a partir daqui) Esquemático (A sua implementação em portas lógicas: os flip-flops do estado e a lógica em portas) VHDL-2008 (Gerado a partir do diagrama de estados)',
      'u_lamps : lamps: Álgebra (Base: o seu HDL é gerado a partir daqui) Esquemático (Gerado a partir da álgebra booleana, na sua forma da lógica do HDL) VHDL-2008 (Gerado a partir da álgebra booleana)',
      'u_timer : timer: VHDL-2008 (Abrir)',
    ]);
    // the row's menu on every badge (#2872), the drawing's commands in it
    const fsm = await rowMenu(page, 'u_fsm : traffic');
    assert.ok(fsm.includes('Converter para fluxograma ASM') && fsm.includes('Remover do Projeto') && fsm.includes('Remover e Apagar Ficheiros…') && fsm.includes('Abrir'), fsm.join(' | '));
    assert.deepEqual(await badgeMenu(page, 'u_fsm : traffic', 'FSM'), fsm);
    assert.deepEqual(await badgeMenu(page, 'u_lamps : lamps', 'Álgebra'), await rowMenu(page, 'u_lamps : lamps'));
    // the HDL editor's banner
    await badge(page, 'u_lamps : lamps', 'VHDL-2008');
    await page.waitFor(() => document.querySelector('.doc:not([hidden]) [data-sync-banner]')?.textContent === 'Só de leitura, gerado a partir de lamps.bool.json', [], { what: 'the banner in Portuguese' });
  } finally {
    await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  }
});

// ---- projects made before #220: a drawing whose base was its HDL (`base: 'hdl'`) gets the drawing
// as the base, nothing lost; logged
// a file of an example as it ships
// (the example's files at its root, the project's in basys2/: #7013)
const example = (ex, file) => fs.readFileSync(new URL(`../../examples/${ex}/${file.replace(/^basys2\//, '')}`, import.meta.url), 'utf8');
// (a drawing in basys2/: its HDL file's path there too, as the product's move relinks it)
const withBase = (ex, file) => { const d = JSON.parse(example(ex, file)); return { ...d, ...(d.generatedFile ? { generatedFile: `basys2/${d.generatedFile}` } : {}), base: 'hdl' }; };
const NOTE = '-- my own note, written by hand\n';

uiTest('a drawing whose base was its HDL (before #220), its HDL what the drawing makes: the drawing made the base, nothing else changed', E, async (page) => {
  const vhd = example('gates-fpga', 'basys2/src/gates.vhd');
  const sch = withBase('gates-fpga', 'basys2/src/gates.sch.json');
  await makeProject(env, { name: 'H_mig_same', template: 'gates-fpga', files: { 'basys2/src/gates.sch.json': JSON.stringify(sch, null, 1) } });
  await page.openProject('H_mig_same');
  await page.waitConsole(/basys2\/src\/gates\.sch\.json is now the base/);
  assert.deepEqual(await consoleAfterOpen(page), [
    'basys2/src/gates.sch.json is now the base of basys2/src/gates.vhd (its base until now): that file is what the schematic makes, generated from it from now on.',
  ]);
  const saved = JSON.parse(await readWs(env, 'H_mig_same', 'basys2/src/gates.sch.json'));
  assert.deepEqual(saved, JSON.parse(JSON.stringify({ ...sch, base: undefined })));   // linked, no base
  assert.equal(await readWs(env, 'H_mig_same', 'basys2/src/gates.vhd'), vhd);
  assert.deepEqual(await rows(page), EXAMPLES['gates-fpga'].rows.map((r) => r.replace('H_gates-fpga', 'H_mig_same')));
  // opened again: nothing more to do
  await page.openProject('H_mig_same');
  assert.deepEqual(await consoleAfterOpen(page), []);
});

uiTest('drawings whose base was their HDL (before #220), the HDL edited by hand: the state diagram, the truth table and the ASM chart made again from it and made the base, the HDL kept as it is (said)', E, async (page) => {
  const files = {};
  for (const [ex, f, hdl] of [['traffic-fpga', 'basys2/src/traffic.fsm.json', 'basys2/src/traffic.vhd'], ['traffic-fpga', 'basys2/src/lamps.bool.json', 'basys2/src/lamps.vhd'], ['blinky-fpga', 'basys2/src/speed_ctrl.asm.json', 'basys2/src/speed_ctrl.vhd']]) {
    (files[ex] ||= {})[f] = JSON.stringify(withBase(ex, f), null, 2);
    files[ex][hdl] = NOTE + example(ex, hdl);
  }
  await makeProject(env, { name: 'H_mig_fsm', template: 'traffic-fpga', files: files['traffic-fpga'] });
  await page.openProject('H_mig_fsm');
  await page.waitConsole(/basys2\/src\/traffic\.fsm\.json made again/);
  assert.deepEqual(await consoleAfterOpen(page), [
    'basys2/src/lamps.bool.json made again from basys2/src/lamps.vhd (its base until now) and now its base: that file is generated from the Boolean algebra from now on.',
    'WARNING: basys2/src/lamps.bool.json: basys2/src/lamps.vhd is not what the Boolean algebra makes (edited by hand): it is kept as it is until the Boolean algebra is edited, which rewrites it',
    'basys2/src/traffic.fsm.json made again from basys2/src/traffic.vhd (its base until now) and now its base: that file is generated from the state diagram from now on.',
    'WARNING: basys2/src/traffic.fsm.json: basys2/src/traffic.vhd is not what the state diagram makes (edited by hand): it is kept as it is until the state diagram is edited, which rewrites it',
  ]);
  for (const [f, hdl] of [['basys2/src/traffic.fsm.json', 'basys2/src/traffic.vhd'], ['basys2/src/lamps.bool.json', 'basys2/src/lamps.vhd']]) {
    const d = JSON.parse(await readWs(env, 'H_mig_fsm', f));
    assert.deepEqual([d.generatedFile, d.base], [hdl, undefined], f);
    assert.equal(readStamp(await readWs(env, 'H_mig_fsm', hdl)).body, readStamp(files['traffic-fpga'][hdl]).body, hdl);   // the user's HDL, as it was (its silinx-sync line the drawing's now, #5872)
  }
  assert.deepEqual(await rows(page), EXAMPLES['traffic-fpga'].rows.map((r) => r.replace('H_traffic-fpga', 'H_mig_fsm')));
  await page.openProject('H_mig_fsm');
  assert.deepEqual(await consoleAfterOpen(page), []);

  await makeProject(env, { name: 'H_mig_asm', template: 'blinky-fpga', files: files['blinky-fpga'] });
  await page.openProject('H_mig_asm');
  await page.waitConsole(/basys2\/src\/speed_ctrl\.asm\.json made again/);
  assert.deepEqual(await consoleAfterOpen(page), [
    'basys2/src/speed_ctrl.asm.json made again from basys2/src/speed_ctrl.vhd (its base until now) and now its base: that file is generated from the state machine from now on.',
    'WARNING: basys2/src/speed_ctrl.asm.json: the file was changed by hand after it was generated: regenerating it from the chart will rewrite it in the generator style',
  ]);
  const a = JSON.parse(await readWs(env, 'H_mig_asm', 'basys2/src/speed_ctrl.asm.json'));
  assert.deepEqual([a.generatedFile, a.base], ['basys2/src/speed_ctrl.vhd', undefined]);
  assert.equal(readStamp(await readWs(env, 'H_mig_asm', 'basys2/src/speed_ctrl.vhd')).body, readStamp(files['blinky-fpga']['basys2/src/speed_ctrl.vhd']).body);   // (its silinx-sync line the drawing's now, #5872)
  assert.deepEqual(await rows(page), EXAMPLES['blinky-fpga'].rows.map((r) => r.replace('H_blinky-fpga', 'H_mig_asm')));
});

uiTest('drawings whose base was their HDL (before #220) that cannot be made again from it (a schematic, HDL the diagram cannot show): the HDL kept as a plain module, the drawing out of the project (its file kept)', E, async (page) => {
  // a schematic whose VHDL was edited by hand
  const vhd = NOTE + example('gates-fpga', 'basys2/src/gates.vhd');
  const sch = withBase('gates-fpga', 'basys2/src/gates.sch.json');
  await makeProject(env, { name: 'H_mig_sch', template: 'gates-fpga', files: { 'basys2/src/gates.sch.json': JSON.stringify(sch, null, 1), 'basys2/src/gates.vhd': vhd } });
  await page.openProject('H_mig_sch');
  await page.waitConsole(/basys2\/src\/gates\.sch\.json is removed from the project/);
  assert.deepEqual(await consoleAfterOpen(page), [
    'WARNING: basys2/src/gates.sch.json had its HDL basys2/src/gates.vhd as the base and cannot be made again from it (gates.vhd is not what the schematic makes): basys2/src/gates.vhd is kept as it is, a plain HDL module, and basys2/src/gates.sch.json is removed from the project (the file stays in the project folder).',
  ]);
  assert.equal(await readWs(env, 'H_mig_sch', 'basys2/src/gates.vhd'), vhd);
  const left = JSON.parse(await readWs(env, 'H_mig_sch', 'basys2/src/gates.sch.json'));
  assert.deepEqual(left, JSON.parse(JSON.stringify({ ...sch, base: undefined, generatedFile: undefined })));   // the drawing, kept
  assert.deepEqual(await page.eval(() => window.Silinx.project.excluded), ['basys2/src/gates.sch.json']);
  assert.deepEqual(await rows(page), [
    'circuit H_mig_sch [Circuit*] (bench.circ.json)',
    '  chip Basys2 [VHDL-2008] (xc3s250e-4-cp132)',
    '    moduleTop gates [VHDL-2008*] (gates.vhd)',
  ]);
  await page.openProject('H_mig_sch');
  assert.deepEqual(await consoleAfterOpen(page), []);

  // a state diagram whose VHDL is no longer a state machine
  const plain = `library ieee; use ieee.std_logic_1164.all;
entity traffic is
    port (clk, rst, req, done, night : in std_logic; phase : out std_logic_vector(2 downto 0));
end entity traffic;
architecture rtl of traffic is
begin
    phase <= night & req & done;
end architecture rtl;
`;
  const fsm = withBase('traffic-fpga', 'basys2/src/traffic.fsm.json');
  await makeProject(env, { name: 'H_mig_plain', template: 'traffic-fpga', files: { 'basys2/src/traffic.fsm.json': JSON.stringify(fsm, null, 2), 'basys2/src/traffic.vhd': plain } });
  await page.openProject('H_mig_plain');
  await page.waitConsole(/basys2\/src\/traffic\.fsm\.json is removed from the project/);
  const lines = await consoleAfterOpen(page);
  assert.equal(lines.length, 1, lines.join('\n'));
  assert.match(lines[0], /^WARNING: basys2\/src\/traffic\.fsm\.json had its HDL basys2\/src\/traffic\.vhd as the base and cannot be made again from it \(the diagram cannot show it: .+\): basys2\/src\/traffic\.vhd is kept as it is, a plain HDL module, and basys2\/src\/traffic\.fsm\.json is removed from the project \(the file stays in the project folder\)\.$/);
  assert.equal(await readWs(env, 'H_mig_plain', 'basys2/src/traffic.vhd'), plain);
  assert.equal(JSON.parse(await readWs(env, 'H_mig_plain', 'basys2/src/traffic.fsm.json')).generatedFile, undefined);
  assert.deepEqual(await rows(page), [
    'circuit H_mig_plain [Circuit*] (bench.circ.json)',
    '  chip Basys2 [VHDL-2008] (xc3s250e-4-cp132)',
    '    moduleTop top [VHDL-2008*] (top.vhd)',
    '      verilog u_display : sevenseg [Verilog*] [VHDL-2008] (sevenseg.v)',
    '      vhdl u_fsm : traffic [VHDL-2008*] (traffic.vhd)',
    '      algebra u_lamps : lamps [Algebra*] [Schematic] [VHDL-2008] (lamps.bool.json)',
    '      vhdl u_timer : timer [VHDL-2008*] (timer.vhd)',
  ]);
});

// a drawing's HDL language (its editor's HDL language, a schematic's Language, a Petri net's Source Properties): its HDL file made again in it, the other one
// removed (no Generate HDL any more, #220); a truth table's too (#696)
uiTest('a drawing\'s HDL language changed (a schematic\'s Language; a Petri net\'s in Source Properties, #2254; by the project\'s Preferred Language: ASM chart, state diagram, truth table, #2257, #2260, #2261): its HDL file made again in that language, the other one removed (#220, #696)', E, async (page) => {
  await makeProject(env, { name: 'H_lang', top: '', files: charts('vhdl') });
  await page.openProject('H_lang');
  for (const k of KINDS) {
    await newOrOpen(page, k);
    await page.waitFor((f, h) => window.Silinx.hdlToSch?.[h] === f, [k.file, `xc3s250e/src/${k.name}.vhd`], { what: `${k.file} linked to its VHDL` });
    for (const [lang, ext, other, L, B] of [['verilog', 'v', 'vhd', 'Verilog', 'Verilog'], ['vhdl', 'vhd', 'v', 'VHDL', 'VHDL-93']]) {
      // (a Petri net: in Source Properties, its editor has no language of its own, #2254)
      if (k.file.endsWith('.pn.json')) {
        await page.eval((f) => { import('/js/wizards.js').then((w) => w.sourceProperties(f)); }, k.file);
        await page.waitDialog(`Source Properties - ${k.file}`);
        await page.eval((l) => { const s = document.querySelector('.dlg-overlay .form-grid select'); s.value = l; s.dispatchEvent(new Event('change')); }, lang);
        await page.dialogButton('OK');
        await page.waitNoDialog();
      } else await page.eval(async (l) => {
        // (the ASM chart, the state diagram and the truth table: no Language in their toolbars, the project's Preferred Language)
        const s = [...document.querySelectorAll('.doc:not([hidden]) .se-field')].find((f) => f.querySelector('label').textContent === 'Language')?.querySelector('select');
        if (!s) { await (await import('/js/drawings-lang.js')).drawingsInLanguage(l); return; }
        s.value = l; s.dispatchEvent(new Event('change'));
      }, lang);
      await page.waitFor((f, h, o) => window.Silinx.hdlToSch?.[h] === f && !window.Silinx.fileTree.includes(o), [k.file, `xc3s250e/src/${k.name}.${ext}`, `xc3s250e/src/${k.name}.${other}`], { what: `${k.file} in ${L}`, timeout: 15000 });
      await page.waitConsole(new RegExp(`${k.file.replace(/\./g, '\\.')}: its HDL is now in ${L}, xc3s250e/src/${k.name}\\.${ext} \\(xc3s250e/src/${k.name}\\.${other} removed\\)`));
      const d = JSON.parse(await readWs(env, 'H_lang', k.file));
      assert.deepEqual([d.lang, d.generatedFile], [lang, `xc3s250e/src/${k.name}.${ext}`], k.file);
      assert.equal(readStamp(await readWs(env, 'H_lang', `xc3s250e/src/${k.name}.${ext}`)).body, viewHdl(k.file, JSON.stringify({ ...d, generatedFile: undefined })).text);
      // the links and the file tree are set while the project is read again, the Design pane drawn after it
      await page.waitFor((n, l) => [...document.querySelectorAll('#hier .row')].some((r) => r.querySelector('.lbl').textContent === n
        && [...r.querySelectorAll('.badge')].some((b) => b.textContent === l)), [k.name, B], { what: `the row of ${k.name} with [${B}]` });
      const row = (await rows(page)).find((r) => r.trim().startsWith(`${k.ico} ${k.name} `));
      assert.equal(row?.trim(), `${k.ico} ${k.name} [${k.badge}*]${k.views || ''} [${B}] (${k.file.split('/').pop()})`);
    }
  }
  assert.doesNotMatch(await page.consoleText(), /WARNING|ERROR/);
});

// #2877: Set as Top Module on a module another module instantiates (b, under a): b a root, first, with the top's icon and
// style, its sub-tree under it; a a root after it, b under it a plain instance row; the processes on b; Set as Top Module
// on a again: the tree as before. No warnings.
uiTest('#2877 Set as Top Module on an instantiated module: it is the first root, the top\'s icon and style; its former parent a root after it; back on the parent, the tree as before', E, async (page) => {
  const A = 'library ieee; use ieee.std_logic_1164.all;\nentity a is port (x : in std_logic; y : out std_logic); end a;\narchitecture r of a is begin u_b : entity work.b port map (x => x, y => y); end r;\n';
  const B = 'module b(input x, output y); assign y = ~x; endmodule\n';
  await makeProject(env, { name: 'H_nested_top', top: 'a', files: { 'xc3s250e/src/a.vhd': A, 'xc3s250e/src/b.v': B } });
  await page.openProject('H_nested_top');
  await page.leftTab('design');
  const head = ['circuit H_nested_top [Circuit*] (bench.circ.json)', '  chip xc3s250e-4-cp132 [VHDL-93]'];
  const before = [...head, '    moduleTop a [VHDL-93*] (a.vhd)', '      verilog u_b : b [Verilog*] [VHDL-93] (b.v)'];
  const tops = () => page.eval(() => [...document.querySelectorAll('#hier .row.top-mod')].map((r) => r.querySelector('.lbl').textContent));
  const setTop = async (label) => {
    await page.treeRow('#hier', label, { right: true, exact: true });
    await page.waitForSelector('body > .menu-popup');
    await page.click('body > .menu-popup .mi', { text: 'Set as Top Module' });
  };
  await page.waitFor((n) => document.querySelectorAll('#hier .row').length === n, [before.length], { what: 'the hierarchy' });
  assert.deepEqual(await rows(page), before);
  assert.deepEqual(await tops(page), ['a']);
  // b, under a, the top: the first root, its icon and its style; a a root after it, b a plain instance under it
  await setTop('u_b : b');
  await page.waitFor(() => window.Silinx.project.top === 'b', [], { what: 'b the top' });
  const after = [...head, '    moduleTop b [Verilog*] [VHDL-93] (b.v)', '    vhdl a [VHDL-93*] (a.vhd)', '      verilog u_b : b [Verilog*] [VHDL-93] (b.v)'];
  await page.waitFor((n) => document.querySelectorAll('#hier .row').length === n, [after.length], { what: 'b a root' });
  assert.deepEqual(await rows(page), after);
  assert.deepEqual(await tops(page), ['b']);
  // the processes on b, the root's row: Check Syntax of b, no question
  await page.treeRow('#hier', 'b', { exact: true });
  await page.waitFor(() => window.Silinx.sel?.module === 'b' && !window.Silinx.sel.instName, [], { what: 'b\'s root selected' });
  await page.treeRow('#procs', 'Check Syntax', { dbl: true, exact: true });
  await page.waitConsole(/Process "Check Syntax" completed successfully(?! with)/);
  assert.deepEqual(page.dialogs, []);
  // a the top again: the tree as before
  await setTop('a');
  await page.waitFor(() => window.Silinx.project.top === 'a', [], { what: 'a the top' });
  await page.waitFor((n) => document.querySelectorAll('#hier .row').length === n, [before.length], { what: 'the tree as before' });
  assert.deepEqual(await rows(page), before);
  assert.deepEqual(await tops(page), ['a']);
  assert.equal((await env.server.api('GET', '/api/projects/H_nested_top')).top, 'a');
  assert.doesNotMatch(await page.consoleText(), /WARNING|ERROR/);
});

// #3500: a generate chain of 20 000 branches (Verilog's if … else if, VHDL's if … elsif), an instance in its last branch
// and in its else: the Design pane shows both under the module (its hierarchy read in a loop, as the editor's symbols),
// Check Syntax completes, the source opens in the editor. No warnings.
uiTest('#3500 a generate chain of 20 000 branches: its instances in the Design pane, Check Syntax, its source in the editor', E, async (page) => {
  const N = 20000;
  const V = `module chain #(parameter P = ${N - 1}) (input x, output y);\nif (P == 0) begin : b0 assign y = x; end\n${Array.from({ length: N - 2 }, (_, k) => `else if (P == ${k + 1}) begin : b${k + 1} assign y = x; end`).join('\n')}\nelse if (P == ${N - 1}) begin : last leaf u_leaf(.x(x), .y(y)); end\nelse begin : other leaf u_other(.x(x), .y(y)); end\nendmodule\n`;
  const H = `library ieee; use ieee.std_logic_1164.all;\nentity vchain is generic (P : integer := ${N - 1}); port (x : in std_logic; y : out std_logic); end vchain;\narchitecture r of vchain is\nbegin\ng: if P = 0 generate y <= x;\n${Array.from({ length: N - 2 }, (_, k) => `elsif P = ${k + 1} generate y <= x;`).join('\n')}\nelsif P = ${N - 1} generate u_leaf : entity work.leaf port map (x => x, y => y);\nelse generate u_other : entity work.leaf port map (x => x, y => y);\nend generate;\nend r;\n`;
  const LEAF = 'module leaf(input x, output y); assign y = ~x; endmodule\n';
  const TOP = 'module top(input x, output y, output z); chain u_c(.x(x), .y(y)); vchain u_v(.x(x), .y(z)); endmodule\n';
  await makeProject(env, { name: 'H_gen_chain', top: 'top', files: { 'xc3s250e/src/top.v': TOP, 'xc3s250e/src/chain.v': V, 'xc3s250e/src/vchain.vhd': H, 'xc3s250e/src/leaf.v': LEAF } });
  await page.openProject('H_gen_chain');
  await page.leftTab('design');
  const want = ['circuit H_gen_chain [Circuit*] (bench.circ.json)', '  chip xc3s250e-4-cp132 [VHDL-93]', '    moduleTop top [Verilog*] [VHDL-93] (top.v)',
    '      verilog u_c : chain [Verilog*] [VHDL-93] (chain.v)', '        verilog last.u_leaf : leaf [Verilog*] [VHDL-93] (leaf.v)', '        verilog u_other : leaf [Verilog*] [VHDL-93] (leaf.v)',
    '      vhdl u_v : vchain [VHDL-93*] (vchain.vhd)', '        verilog g.u_leaf : leaf [Verilog*] [VHDL-93] (leaf.v)', '        verilog u_other : leaf [Verilog*] [VHDL-93] (leaf.v)'];
  await page.waitFor((n) => document.querySelectorAll('#hier .row').length === n, [want.length], { what: 'the hierarchy', timeout: 30000 });
  assert.deepEqual(await rows(page), want);
  await page.treeRow('#hier', 'top', { exact: true });
  await page.treeRow('#procs', 'Check Syntax', { dbl: true, exact: true });
  await page.waitConsole(/Process "Check Syntax" completed successfully(?! with)/, { timeout: 60000 });
  for (const f of ['xc3s250e/src/chain.v', 'xc3s250e/src/vchain.vhd']) {
    await page.eval((x) => window.SilinxApp.openFile(x), f);
    await page.waitFor((x) => window.Silinx.active?.id === `file:${x}`, [f], { what: f });
  }
  await tick(1500);   // (the editor's symbols, made after a pause)
  assert.doesNotMatch(await page.consoleText(), /WARNING|ERROR/);
}, { timeout: 180000 });
