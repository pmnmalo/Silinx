// UI: Remove from Project of a drawn module (#234). A module drawn as a Petri net, schematic, truth
// table, ASM chart or state diagram has one row in the Design pane, its HDL file generated from the
// drawing (#207, #220). Remove from Project there (the row's menu, the drawing's badge, the HDL's
// badge: one Remove, its question, #7625: Remove from Project keeps the files, Remove and Delete Files deletes them) removes the drawing and its HDL file
// together, one command: one Undo brings both back, linked
// as before, Redo removes both again; both files stay in the project folder, unchanged. The Files view
// removes one file: the drawing alone leaves its HDL file a plain HDL module (its HDL file alone: the
// drawing a module by itself with [No HDL], #231, test/ui/hdl-clash.test.js). Portuguese.
// A module's one Remove in its menu (#7625; Remove from Project and Remove and Delete Files… before, #7399): its question's
// Remove from Project (the files kept, the toast's Undo) or Remove and Delete File (into the .trash), or Cancel.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';
import { newPetri } from '../../core/petri.js';
import { newTable } from '../../core/logic.js';
import { newDoc } from '../../core/schdoc.js';
import { newModel } from '../../core/asm.js';
import { newFsm } from '../../core/fsm.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

// every row of the tree, indented by its depth: "icon label [base*] [badge] (meta)"
const rows = (page) => page.eval(() => [...document.querySelectorAll('#hier .row')].map((r) => {
  let d = 0;
  for (let u = r.parentElement.parentElement; u && u.id !== 'hier'; u = u.parentElement) if (u.tagName === 'UL') d++;
  const b = [...r.querySelectorAll('.badge')].map((x) => `[${x.textContent}${x.classList.contains('base') ? '*' : ''}${x.classList.contains('warn') ? '!' : ''}]`);
  return `${'  '.repeat(d - 1)}${r.querySelector('.ico')?.dataset.ico} ${r.querySelector('.lbl').textContent}${b.length ? ` ${b.join(' ')}` : ''}${r.querySelector('.meta') ? ` ${r.querySelector('.meta').textContent}` : ''}`;
}));
const menuLabels = (page) => page.waitFor(() => { const m = [...document.querySelectorAll('body > .menu-popup .mi')].map((i) => i.textContent.trim()); return m.length ? m : null; }, [], { what: 'the context menu' });
const warnings = async (page) => (await page.consoleText()).split('\n').filter((l) => /^(WARNING|ERROR)\b/.test(l));
const consoleLines = async (page, re) => (await page.consoleText()).split('\n').filter((l) => re.test(l));
const topText = (page) => page.eval(() => [...document.querySelectorAll('.dlg-overlay')].pop().querySelector('.msg-text').textContent);
const project = (name) => env.server.api('GET', `/api/projects/${encodeURIComponent(name)}`);
const pjFiles = async (name) => (await project(name)).files.map((f) => f.path);
const excluded = async (name) => (await project(name)).excluded || [];
const linkedTo = (page, hdl, file) => page.waitFor((h, f) => window.Silinx.hdlToSch?.[h] === f, [hdl, file], { what: `${file} linked to ${hdl}` });
// the rows, waited for: the link back is set before the Design pane is drawn again (#8590)
const rowsBe = async (page, want) => {
  for (let t = Date.now(); JSON.stringify(await rows(page)) !== JSON.stringify(want) && Date.now() - t < 30000;) await new Promise((r) => setTimeout(r, 100));
  assert.deepEqual(await rows(page), want);
};
const noRows = (page) => page.waitFor(() => document.querySelectorAll('#hier .row').length === 2, [], { what: 'the module out of the Design pane' });
// the badge `text` of the row `label` (a right-click)
const badgeRight = async (page, label, text) => {
  const at = await page.waitFor((l, t) => {
    const r = [...document.querySelectorAll('#hier .row')].find((x) => x.querySelector('.lbl').textContent === l && x.getClientRects().length);
    const b = r && [...r.querySelectorAll('.badge')].find((x) => x.textContent === t);
    if (!b) return null;
    const k = b.getBoundingClientRect();
    return { x: k.left + k.width / 2, y: k.top + k.height / 2 };
  }, [label, text], { what: `badge ${text} of ${label}` });
  return page.click(at, { button: 'right' });
};
const filesRow = (page, file) => page.waitFor((f) => { const i = [...document.querySelectorAll('#files-page tr')].findIndex((tr) => tr.dataset.file === f); return i >= 0 ? i + 1 : 0; }, [file], { what: `${file} in the Files view` }).then((i) => i - 1);
// the question of Remove from Project: its text; answered
const answer = async (page, button = 'Remove from Project', title = 'Remove Source') => {
  await page.waitDialog(title);
  const text = await topText(page);
  await page.dialogButton(button);
  await page.waitNoDialog();
  return text;
};

const DRAWN = [
  { kind: 'Petri net', file: 'xc3s250e/src/ctl.pn.json', mod: 'ctl', ico: 'petri', badge: 'Petri', views: ' [FSM]', model: newPetri('ctl', 'vhdl') },
  { kind: 'schematic', file: 'xc3s250e/src/gate.sch.json', mod: 'gate', ico: 'schematic', badge: 'Schematic', model: newDoc('gate', 'vhdl') },
  { kind: 'truth table', file: 'xc3s250e/src/maj.tt.json', mod: 'maj', ico: 'algebra', badge: 'Algebra', views: ' [Schematic]', model: { ...newTable('maj', ['a', 'b', 'c'], ['f']), lang: 'vhdl', table: { f: '00010111' } } },
  { kind: 'ASM chart', file: 'xc3s250e/src/seq.asm.json', mod: 'seq', ico: 'asm', badge: 'ASM', model: newModel('seq', 'vhdl') },
  { kind: 'state diagram', file: 'xc3s250e/src/st.fsm.json', mod: 'st', ico: 'fsm', badge: 'FSM', views: ' [Schematic]', model: newFsm('st', 'vhdl') },   // (its schematic, #4910)
];
// (Remove's question, #7625: the files kept, or deleted)
const QUESTION = (d, hdl) => `Remove '${d}' and its HDL file '${hdl}' from the project?\n(The files stay in the project folder: Undo or Add to Project in the Files view brings them back.)\n\nRemove and Delete Files moves them to the workspace's .trash folder.`;
const QUESTION1 = (f) => `Remove '${f}' from the project?\n(The file stays in the project folder: Undo or Add to Project in the Files view brings it back.)\n\nRemove and Delete File moves it to the workspace's .trash folder.`;
const REMOVED = (d, hdl) => `Removed ${d} and its HDL file ${hdl} from the project (the files are kept in the project folder).`;
const ROWS = (name, k) => [`circuit ${name} [Circuit*]`, '  chip xc3s250e-4-cp132 [VHDL-93]', `    moduleTop ${k.mod} [${k.badge}*]${k.views || ''} [VHDL-93]`];   // (its file in its tip, #7576)

// the drawing alone in the project: its HDL file generated and linked when the project is opened (#207)
async function openDrawn(page, name, k) {
  await makeProject(env, { name, top: k.mod, files: { [k.file]: JSON.stringify(k.model, null, 2) } });
  await page.openProject(name);
  const hdl = `xc3s250e/src/${k.mod}.vhd`;
  await linkedTo(page, hdl, k.file);
  await rowsBe(page, ROWS(name, k));
  assert.deepEqual(await pjFiles(name), [hdl]);
  return hdl;
}

for (const k of DRAWN) {
  uiTest(`#234 Remove from Project of ${/^[AEIOU]/.test(k.kind) ? "an" : "a"} ${k.kind}'s row: the drawing and its HDL file leave the project together (kept in the folder, its editor closed); one Undo brings both back linked, Redo removes both again`, E, async (page) => {
    const name = `R_${k.ico}`;
    const hdl = await openDrawn(page, name, k);
    const drawing = await readWs(env, name, k.file), code = await readWs(env, name, hdl);
    // the drawing open in its editor
    await page.eval((f) => window.SilinxApp.openFile(f), k.file);
    await page.waitFor((f) => String(window.Silinx.active?.id || '').endsWith(`:${f}`), [k.file], { what: 'the drawing open' });
    // (Remove's question names both files; Cancel: nothing changes)
    await page.treeRow('#hier', k.mod, { right: true, exact: true });
    const menu = await menuLabels(page);
    assert.ok(menu.includes('Remove') && !menu.includes('Remove from Project') && !menu.includes('Remove and Delete Files…') && !menu.includes('Remove…'), menu.join(' | '));
    await page.click('body > .menu-popup .mi', { text: 'Remove' });
    assert.equal(await answer(page, 'Cancel'), QUESTION(k.file, hdl));
    assert.deepEqual(await rows(page), ROWS(name, k));
    // Remove from Project: its question's (#7625)
    await page.treeRow('#hier', k.mod, { right: true, exact: true });
    await page.click('body > .menu-popup .mi', { text: 'Remove' });
    await page.dialogButton('Remove from Project');   // (one Remove, its question, #7625)
    await noRows(page);
    assert.equal(await page.dialogCount(), 0, 'no question');
    assert.deepEqual(await rows(page), [`circuit ${name} [Circuit*]`, '  chip xc3s250e-4-cp132 [VHDL-93]']);
    assert.deepEqual(await pjFiles(name), []);
    assert.deepEqual(await excluded(name), [k.file]);
    assert.equal(await page.eval((f) => window.Silinx.docs.some((d) => String(d.id || '').endsWith(`:${f}`)), k.file), false);
    // nothing written: both files in the folder as they were (the drawing still names its HDL file)
    assert.equal(await readWs(env, name, k.file), drawing);
    assert.equal(await readWs(env, name, hdl), code);
    assert.equal(JSON.parse(drawing).generatedFile, hdl);
    // one Undo (Edit menu): both back, linked
    await page.menu('Edit', 'Undo Remove');
    await linkedTo(page, hdl, k.file);
    await rowsBe(page, ROWS(name, k));
    assert.deepEqual(await pjFiles(name), [hdl]);
    assert.deepEqual(await excluded(name), []);
    // Redo (Edit menu): both out again, no question
    await page.menu('Edit', 'Redo Remove');
    await noRows(page);
    assert.equal(await page.dialogCount(), 0);
    assert.deepEqual(await pjFiles(name), []);
    assert.deepEqual(await excluded(name), [k.file]);
    // Undo again (the toolbar's): back
    await page.click('#toolbar .tb-btn[title=Undo]');
    await linkedTo(page, hdl, k.file);
    await rowsBe(page, ROWS(name, k));
    assert.deepEqual(await consoleLines(page, /^(Removed|Undo:|Redo:) /), [REMOVED(k.file, hdl), 'Undo: Remove.', 'Redo: Remove.', 'Undo: Remove.']);
    assert.deepEqual(await warnings(page), []);
    assert.equal(await readWs(env, name, k.file), drawing);
    assert.equal(await readWs(env, name, hdl), code);
  });
}

uiTest('#234 Remove from Project from the drawing\'s badge and from the HDL\'s badge: both leave the project (No: nothing changes), the toast\'s Undo brings both back; the Files view removes the drawing alone, its HDL file a plain HDL module', E, async (page) => {
  const k = DRAWN[0];
  const hdl = await openDrawn(page, 'R_badges', k);
  // the drawing's badge: the row's menu (the module name's, #2872), the drawing's command in it; No: nothing changes
  await page.treeRow('#hier', 'ctl', { exact: true, right: true });
  const own = await menuLabels(page);
  await page.closeMenus();
  await badgeRight(page, 'ctl', 'Petri');
  const menu = await menuLabels(page);
  assert.deepEqual(menu, own);
  assert.ok(['Open', 'View State Machine (FSM)', 'Remove'].every((l) => menu.includes(l)), menu.join(' | '));
  await page.click('body > .menu-popup .mi', { text: 'Remove' });
  assert.equal(await answer(page, 'Cancel'), QUESTION(k.file, hdl));
  assert.deepEqual(await rows(page), ROWS('R_badges', k));
  assert.deepEqual(await pjFiles('R_badges'), [hdl]);
  // Remove from Project: both out (#7625: its question's); the toast's Undo; what was made with them out of date (#9827)
  await page.eval(async () => { (await import('/js/state-proc.js')).procState.status.postsynth = 'ok'; });
  await badgeRight(page, 'ctl', 'Petri');
  await page.click('body > .menu-popup .mi', { text: 'Remove' });
  await page.dialogButton('Remove from Project');   // (one Remove, its question, #7625)
  await noRows(page);
  assert.equal(await page.dialogCount(), 0, 'no question');
  assert.deepEqual(await pjFiles('R_badges'), []);
  assert.deepEqual(await excluded('R_badges'), [k.file]);
  await page.waitFor(async () => (await import('/js/state-proc.js')).procState.status.postsynth === 'stale', [], { what: 'the model made with it out of date' });
  await page.waitFor(() => [...document.querySelectorAll('.toast')].some((t) => t.textContent.includes('Removed ctl.pn.json and ctl.vhd from the project')), [], { what: 'the toast' });
  await page.click('.toast .toast-action', { text: 'Undo' });
  await linkedTo(page, hdl, k.file);
  await rowsBe(page, ROWS('R_badges', k));
  // the HDL's badge: the module's menu, the same command
  await badgeRight(page, 'ctl', 'VHDL-93');
  await page.click('body > .menu-popup .mi', { text: 'Remove' });
  assert.equal(await answer(page, 'Cancel'), QUESTION(k.file, hdl));
  assert.deepEqual(await pjFiles('R_badges'), [hdl]);
  await badgeRight(page, 'ctl', 'VHDL-93');
  await page.click('body > .menu-popup .mi', { text: 'Remove' });
  await page.dialogButton('Remove from Project');   // (one Remove, its question, #7625)
  await noRows(page);
  assert.deepEqual(await pjFiles('R_badges'), []);
  await page.menu('Edit', 'Undo Remove');
  await linkedTo(page, hdl, k.file);
  // the Files view: the drawing alone; its HDL file stays in the project, a plain HDL module
  await page.leftTab('files');
  await page.rightClick('#files-page tr', { index: await filesRow(page, k.file) });
  await page.click('body > .menu-popup .mi', { text: 'Remove' });
  assert.equal(await answer(page, 'Cancel'), QUESTION1(k.file));
  await page.rightClick('#files-page tr', { index: await filesRow(page, k.file) });
  await page.click('body > .menu-popup .mi', { text: 'Remove' });
  await page.dialogButton('Remove from Project');   // (one Remove, its question, #7625)
  await page.leftTab('design');
  await page.waitFor(() => !Object.keys(window.Silinx.hdlToSch || {}).length, [], { what: 'the drawing out' });
  assert.deepEqual(await rows(page), ['circuit R_badges [Circuit*]', '  chip xc3s250e-4-cp132 [VHDL-93]', '    moduleTop ctl [VHDL-93*]']);
  assert.deepEqual(await pjFiles('R_badges'), [hdl]);
  assert.deepEqual(await excluded('R_badges'), [k.file]);
  assert.deepEqual(await consoleLines(page, /^(Removed|Undo:|Redo:) /), [
    REMOVED(k.file, hdl), 'Undo: Remove.', REMOVED(k.file, hdl), 'Undo: Remove.',
    'Removed xc3s250e/src/ctl.pn.json from the project (the file is kept in the project folder).',
  ]);
  assert.deepEqual(await warnings(page), []);
});

uiTest('#234 in Portuguese: Remover do Projeto and Remover e Apagar Ficheiros… of a drawn module (the question, the toast) and of one file in the Files view', E, async (page) => {
  const k = DRAWN[1];
  const hdl = await openDrawn(page, 'R_pt', k);
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  try {
    await page.treeRow('#hier', k.mod, { right: true, exact: true });
    const menu = await menuLabels(page);
    assert.ok(menu.includes('Remover') && !menu.includes('Remover do Projeto'), menu.join(' | '));
    await page.click('body > .menu-popup .mi', { text: 'Remover' });
    assert.equal(await answer(page, 'Cancelar', 'Remover Fonte'), "Remover 'xc3s250e/src/gate.sch.json' e o seu ficheiro HDL 'xc3s250e/src/gate.vhd' do projeto?\n(Os ficheiros ficam na pasta do projeto: Anular ou Acrescentar ao Projeto na vista Ficheiros repõe-nos.)\n\nRemover e Apagar Ficheiros move-os para a pasta .trash da área de trabalho.");
    assert.deepEqual(await pjFiles('R_pt'), [hdl]);
    await page.treeRow('#hier', k.mod, { right: true, exact: true });
    await page.click('body > .menu-popup .mi', { text: 'Remover' });
    await page.dialogButton('Remover do Projeto');
    await page.waitFor(() => [...document.querySelectorAll('.toast')].some((t) => t.textContent.includes('Removidos gate.sch.json e gate.vhd do projeto')), [], { what: 'the toast in Portuguese' });
    assert.deepEqual(await pjFiles('R_pt'), []);
    assert.deepEqual(await excluded('R_pt'), [k.file]);
    await page.menu('Editar', 'Anular Remover');
    await linkedTo(page, hdl, k.file);
    // one file (the Files view): its question in Portuguese; Não
    await page.leftTab('files');
    await page.rightClick('#files-page tr', { index: await filesRow(page, hdl) });
    await page.click('body > .menu-popup .mi', { text: 'Remover' });
    assert.equal(await answer(page, 'Cancelar', 'Remover Fonte'), "Remover 'xc3s250e/src/gate.vhd' do projeto?\n(O ficheiro fica na pasta do projeto: Anular ou Acrescentar ao Projeto na vista Ficheiros repõe-no.)\n\nRemover e Apagar Ficheiro move-o para a pasta .trash da área de trabalho.");
    assert.deepEqual(await pjFiles('R_pt'), [hdl]);
  } finally {
    await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  }
});

// a plain HDL module's row: its one Remove (#7625)
const HDL = (name) => `library ieee; use ieee.std_logic_1164.all;\nentity ${name} is port (x : in std_logic; y : out std_logic); end ${name};\narchitecture r of ${name} is begin y <= x; end r;\n`;
const onDisk = (pj, f) => fs.existsSync(path.join(env.server.workspace, pj, f));
const inTrash = (pj, f) => {
  const trash = path.join(env.server.workspace, '.trash');
  return fs.existsSync(trash) && fs.readdirSync(trash).filter((d) => d.startsWith(`${pj}-`)).some((d) => fs.existsSync(path.join(trash, d, f)));
};
const buttons = (page) => page.eval(() => [...[...document.querySelectorAll('.dlg-overlay')].pop().querySelectorAll('.dlg-buttons .btn')].map((b) => `${b.textContent}${b.classList.contains('primary') ? '*' : ''}`));

uiTest('#7399 #7625 a module\'s menu: one Remove, its question: Remove from Project (the file kept, the toast\'s Undo), Remove and Delete File (into the .trash), Cancel; Portuguese', E, async (page) => {
  const name = 'R_7399', b = 'xc3s250e/src/b.vhd';
  await makeProject(env, { name, top: 'a', files: { 'xc3s250e/src/a.vhd': HDL('a'), [b]: HDL('b') } });
  await page.openProject(name);
  const code = await readWs(env, name, b);
  const hasB = () => page.eval(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent === 'b'));
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent === 'b'), [], { what: 'b in the Design pane' });
  // the menu: one Remove after Duplicate…, no Remove…
  await page.treeRow('#hier', 'b', { right: true, exact: true });
  const menu = await menuLabels(page);
  assert.ok(!menu.includes('Remove…'), menu.join(' | '));
  // (Move to Library after Duplicate…, #7430)
  assert.deepEqual(menu.slice(menu.indexOf('Duplicate…'), menu.indexOf('Duplicate…') + 4), ['Duplicate…', 'Move to▸', 'Move to Library', 'Remove']);   // (Move to ▸, #7603)
  // Remove from Project (its question's): the file kept in the project folder, said in the console; the toast's Undo
  await page.click('body > .menu-popup .mi', { text: 'Remove' });
  await page.dialogButton('Remove from Project');   // (one Remove, its question, #7625)
  await page.waitFor(() => ![...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent === 'b'), [], { what: 'b out of the Design pane' });
  assert.equal(await page.dialogCount(), 0, 'no question');
  assert.deepEqual(await pjFiles(name), ['xc3s250e/src/a.vhd']);
  assert.equal(await readWs(env, name, b), code);
  await page.waitConsole(/^Removed xc3s250e\/src\/b\.vhd from the project/m);
  assert.deepEqual(await consoleLines(page, /^Removed /), ['Removed xc3s250e/src/b.vhd from the project (the file is kept in the project folder).']);
  await page.waitFor(() => [...document.querySelectorAll('.toast')].some((t) => t.textContent.includes('Removed b.vhd from the project')), [], { what: 'the toast' });
  await page.click('.toast .toast-action', { text: 'Undo' });
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent === 'b'), [], { what: 'b back' });
  assert.deepEqual(await pjFiles(name), ['xc3s250e/src/a.vhd', b]);
  // Remove's question: Cancel changes nothing
  await page.treeRow('#hier', 'b', { right: true, exact: true });
  await page.click('body > .menu-popup .mi', { text: 'Remove' });
  await page.waitDialog('Remove Source');
  assert.deepEqual(await buttons(page), ['Remove from Project*', 'Remove and Delete File', 'Cancel']);
  assert.equal(await answer(page, 'Cancel'), QUESTION1(b));
  assert.ok(await hasB());
  assert.deepEqual(await pjFiles(name), ['xc3s250e/src/a.vhd', b]);
  assert.equal(await readWs(env, name, b), code);
  assert.equal(inTrash(name, b), false);
  // confirmed: out of the project and deleted, into the workspace's .trash; Undo writes it back
  await page.treeRow('#hier', 'b', { right: true, exact: true });
  await page.click('body > .menu-popup .mi', { text: 'Remove' });
  await answer(page, 'Remove and Delete File');
  await page.waitConsole(/^Removed xc3s250e\/src\/b\.vhd from the project and deleted it/m);
  assert.ok(!(await hasB()));
  assert.deepEqual(await pjFiles(name), ['xc3s250e/src/a.vhd']);
  assert.equal(onDisk(name, b), false);
  assert.equal(inTrash(name, b), true);
  // (its command's name the menu item's, #5897)
  await page.menu('Edit', 'Undo Remove');
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent === 'b'), [], { what: 'b written back' });
  assert.equal(await readWs(env, name, b), code);
  assert.deepEqual(await consoleLines(page, /^(Removed|Undo:) /), [
    'Removed xc3s250e/src/b.vhd from the project (the file is kept in the project folder).', 'Undo: Remove.',
    'Removed xc3s250e/src/b.vhd from the project and deleted it (moved to the workspace\'s .trash folder).', 'Undo: Remove.',
  ]);
  // in Portuguese: its label, the question's buttons
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  try {
    await page.treeRow('#hier', 'b', { right: true, exact: true });
    const pt = await menuLabels(page);
    assert.deepEqual(pt.slice(pt.indexOf('Duplicar…'), pt.indexOf('Duplicar…') + 4), ['Duplicar…', 'Mover para▸', 'Mover para a Biblioteca', 'Remover']);
    assert.ok(!pt.includes('Remover…'), pt.join(' | '));
    await page.click('body > .menu-popup .mi', { text: 'Remover' });
    await page.waitDialog('Remover Fonte');
    assert.deepEqual(await buttons(page), ['Remover do Projeto*', 'Remover e Apagar Ficheiro', 'Cancelar']);
    assert.equal(await answer(page, 'Cancelar', 'Remover Fonte'), "Remover 'xc3s250e/src/b.vhd' do projeto?\n(O ficheiro fica na pasta do projeto: Anular ou Acrescentar ao Projeto na vista Ficheiros repõe-no.)\n\nRemover e Apagar Ficheiro move-o para a pasta .trash da área de trabalho.");
    assert.deepEqual(await pjFiles(name), ['xc3s250e/src/a.vhd', b]);
  } finally {
    await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  }
  assert.deepEqual(await warnings(page), []);
});
