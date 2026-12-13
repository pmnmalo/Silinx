// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// UI: the questions of the moves between the two scopes. #8229: Move to Library of a module with sub-modules of its place
// (blinky's top) asks Move All to Library, Only This Module or Cancel. #8230: Make Local Copy of a device's Library top
// (two Basys2 boards using lib/top.vhd as their top) makes the device's top its copy. #8231: Remove of a used Library
// module asks Make Local Copies or Remove first, then the question of its files. #8236: Make Library Module (a row dragged
// with Option) and Move to ▸'s Move to Library of a module with sub-modules ask about them too, the target device listing
// them. The console's lines; in Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const lang = (page, l) => page.eval(async (x) => (await import('/js/i18n.js')).setLanguage(x), l);
const has = (p, f) => fs.existsSync(path.join(env.server.workspace, p, f));
const bench = (p) => JSON.parse(fs.readFileSync(path.join(env.server.workspace, p, 'bench.circ.json'), 'utf8'));
const parts = (p) => bench(p).parts.map((x) => [x.label, x.module ?? null, x.modules ?? []]);
// the last dialog's text and buttons (the primary one starred)
const question = (page) => page.waitFor(() => { const d = [...document.querySelectorAll('.dlg-overlay')].pop(); return d ? [d.querySelector('.msg-text')?.textContent ?? '', [...d.querySelectorAll('.dlg-buttons .btn')].map((b) => `${b.textContent}${b.classList.contains('primary') ? '*' : ''}`)] : null; }, [], { what: 'the question' });
// the row `label` (under the device `dev`'s row, when given): its menu's item `item` chosen
async function choose(page, label, item, dev = null) {
  await page.waitFor((l, d) => [...document.querySelectorAll('#hier .row')].some((r) => r.querySelector('.lbl')?.textContent.trim() === l && (!d || r.parentElement.parentElement.closest('li')?.querySelector(':scope > .row')?.dataset.key?.endsWith(`:${d}`))), [label, dev], { what: label });
  await page.eval((l, d) => {
    const r = [...document.querySelectorAll('#hier .row')].find((x) => x.querySelector('.lbl')?.textContent.trim() === l && (!d || x.parentElement.parentElement.closest('li')?.querySelector(':scope > .row')?.dataset.key?.endsWith(`:${d}`)));
    r.querySelector('.lbl').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 200, clientY: 200 }));
  }, label, dev);
  await page.waitForSelector('body > .menu-popup');
  await page.click('body > .menu-popup .mi', { text: item });
}
const problems = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR)/.test(l)));

uiTest('#8229 Move to Library of a module with sub-modules: asked, Cancel nothing, Only This Module, Move All to Library; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'AskSubs', template: 'blinky-fpga' });
  await makeProject(env, { name: 'AskSubsPt', template: 'blinky-fpga' });
  await page.openProject('AskSubs');
  await page.leftTab('design');
  await choose(page, 'top', 'Move to Library');
  assert.deepEqual(await question(page), ['top instantiates bcd_counter, sevenseg, knight, prescaler, speed_ctrl of basys2: move them to the Library too, or top alone?', ['Move All to Library*', 'Only This Module', 'Cancel']]);
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  assert.ok(has('AskSubs', 'basys2/src/top.vhd') && !has('AskSubs', 'lib/top.vhd'), 'nothing moved');
  await choose(page, 'top', 'Move to Library');
  await page.dialogButton('Only This Module');
  await page.waitConsole(/^Move to Library: top \(basys2\/src\/top\.vhd → lib\/top\.vhd, basys2\/sim\/tb_top\.vhd → lib\/sim\/tb_top\.vhd\); basys2 lists it in its Modules\.$/m);
  assert.ok(has('AskSubs', 'basys2/src/bcd_counter.vhd'));
  // in Portuguese: Move All to Library
  await page.openProject('AskSubsPt');
  await page.leftTab('design');
  try {
    await lang(page, 'pt');
    await choose(page, 'top', 'Mover para a Biblioteca');
    assert.deepEqual(await question(page), ['top instancia bcd_counter, sevenseg, knight, prescaler, speed_ctrl de basys2: movê-los também para a Biblioteca, ou só top?', ['Mover Tudo para a Biblioteca*', 'Só Este Módulo', 'Cancelar']]);
    await page.dialogButton('Mover Tudo para a Biblioteca');
    await page.waitConsole(/^Mover para a Biblioteca: top \(basys2\/src\/top\.vhd → lib\/top\.vhd, basys2\/sim\/tb_top\.vhd → lib\/sim\/tb_top\.vhd\); bcd_counter \(basys2\/src\/bcd_counter\.vhd → lib\/bcd_counter\.vhd\); sevenseg \(basys2\/src\/sevenseg\.v → lib\/sevenseg\.v\); knight \(basys2\/src\/knight\.vhd → lib\/knight\.vhd\); prescaler \(basys2\/src\/counter\.v → lib\/counter\.v\); speed_ctrl \(basys2\/src\/speed_ctrl\.asm\.json → lib\/speed_ctrl\.asm\.json, basys2\/src\/speed_ctrl\.vhd → lib\/speed_ctrl\.vhd\); basys2 lista-os nos seus Módulos\.$/m);
  } finally { await lang(page, 'en'); }
  assert.deepEqual(parts('AskSubsPt'), [['basys2', 'top', ['top', 'bcd_counter', 'sevenseg', 'knight', 'prescaler', 'speed_ctrl']]]);
  assert.deepEqual(await problems(page), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});

// blinky-fpga with a second Basys2 (fpga), its top in the Library, the top of both boards (the maintainer's project)
async function twoBoards(name) {
  await makeProject(env, { name, template: 'blinky-fpga' });
  await env.server.api('POST', `/api/projects/${name}/rename`, { from: 'basys2/src/top.vhd', to: 'lib/top.vhd' });
  const file = path.join(env.server.workspace, name, 'bench.circ.json'), b = JSON.parse(fs.readFileSync(file, 'utf8'));
  b.parts[0].modules = ['top'];
  b.parts.push({ ...b.parts[0], id: 'F2', label: 'fpga', y: 900, constraints: undefined });
  fs.writeFileSync(file, JSON.stringify(b, null, 2));
}

uiTest('#8230 Make Local Copy of a device\'s Library top, from its row under the device: its top the copy, the other device\'s the Library\'s; Portuguese', E, async (page) => {
  await twoBoards('LocalTop');
  await page.openProject('LocalTop');
  await page.leftTab('design');
  await choose(page, 'top', 'Make Local Copy', 'basys2');
  // (before #8230: basys2's top still top, the Library's)
  // (its test bench, basys2's own, testing its copy)
  await page.waitConsole(/^Make Local Copy: top copied into basys2 as top_basys2 \(basys2\/src\/top_basys2\.vhd\); its instances there renamed \(basys2\/sim\/tb_top\.vhd\); basys2's top module is now top_basys2; basys2 no longer lists top\.$/m);
  assert.deepEqual(parts('LocalTop'), [['basys2', 'top_basys2', []], ['fpga', 'top', ['top']]]);
  try {
    await lang(page, 'pt');
    await choose(page, 'top', 'Fazer Cópia Local', 'fpga');
    await page.waitConsole(/^Fazer Cópia Local: top copiado para fpga como top_fpga \(fpga\/src\/top_fpga\.vhd\); o módulo de topo de fpga é agora top_fpga; fpga deixa de listar top\.$/m);
  } finally { await lang(page, 'en'); }
  assert.deepEqual(parts('LocalTop'), [['basys2', 'top_basys2', []], ['fpga', 'top_fpga', []]]);
  assert.ok(has('LocalTop', 'fpga/src/top_fpga.vhd') && has('LocalTop', 'lib/top.vhd'));
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});

uiTest('#8231 Remove of a used Library module: asked Make Local Copies or Remove first; Make Local Copies, a copy at each device, then removed; Portuguese', E, async (page) => {
  await twoBoards('RemoveUsed');
  await page.openProject('RemoveUsed');
  await page.leftTab('design');
  const LIB = '#hier .row[data-key="library"] + ul .row[data-module="top"]';
  await page.waitFor((l) => document.querySelector(l), [LIB], { what: 'the Library\'s row of top', timeout: 30000 });
  const removeLib = async (item) => { await page.rightClick(`${LIB} .lbl`); await page.click('body > .menu-popup .mi', { text: item }); };
  try {
    await lang(page, 'pt');
    await removeLib('Remover');
    assert.deepEqual(await question(page), ['top é usado 4 vezes: como topo de basys2, como topo de fpga, listado em basys2, listado em fpga. Remover top (as suas instâncias ficam então em falta), ou fazer uma cópia local dele em cada sítio que o usa?', ['Fazer Cópias Locais*', 'Remover', 'Cancelar']]);
    await page.dialogButton('Cancelar');
    await page.waitNoDialog();
  } finally { await lang(page, 'en'); }
  await removeLib('Remove');
  assert.deepEqual(await question(page), ['top is used 4 times: as basys2\'s top, as fpga\'s top, listed in basys2, listed in fpga. Remove top (its instances then shown as missing), or make a local copy of it in each place that uses it?', ['Make Local Copies*', 'Remove', 'Cancel']]);
  await page.dialogButton('Make Local Copies');
  await page.waitFor(() => [...document.querySelectorAll('.dlg-overlay .dlg-buttons .btn')].some((b) => b.textContent === 'Remove from Project'), [], { what: 'the question of its files' });
  await page.dialogButton('Remove from Project');
  await page.waitConsole(/^Removed lib\/top\.vhd from the project \(the file is kept in the project folder\)\.$/m);
  const text = await page.consoleText();
  assert.match(text, /^Make Local Copy: top copied into basys2 as top_basys2 \(basys2\/src\/top_basys2\.vhd\); its instances there renamed \(basys2\/sim\/tb_top\.vhd\); basys2's top module is now top_basys2; basys2 no longer lists top\.$/m);
  assert.match(text, /^Make Local Copy: top copied into fpga as top_fpga \(fpga\/src\/top_fpga\.vhd\); fpga's top module is now top_fpga; fpga no longer lists top\.$/m);
  assert.deepEqual(parts('RemoveUsed'), [['basys2', 'top_basys2', []], ['fpga', 'top_fpga', []]]);
  await page.waitFor(() => !window.Silinx.project.files.some((e) => e.path === 'lib/top.vhd') && window.Silinx.project.files.some((e) => e.path === 'fpga/src/top_fpga.vhd'), [], { what: 'the project read again' });
  assert.deepEqual(await problems(page), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});

// blinky-fpga with a second Basys2, fpga, with no folder nor modules yet (#8236)
async function secondBoard(name) {
  await makeProject(env, { name, template: 'blinky-fpga' });
  const file = path.join(env.server.workspace, name, 'bench.circ.json'), b = JSON.parse(fs.readFileSync(file, 'utf8'));
  b.parts.push({ ...b.parts[0], id: 'F2', label: 'fpga', y: 900, constraints: undefined, module: undefined, modules: undefined });
  fs.writeFileSync(file, JSON.stringify(b, null, 2));
}
// the device row of `label`
const nodeRow = (page, label) => page.waitFor((l) => [...document.querySelectorAll('#hier .row[data-key^="node:"]')].find((r) => r.querySelector('.lbl')?.textContent.trim() === l)?.dataset.key, [label], { what: `${label}'s row` });
const SUBS = ['bcd_counter', 'sevenseg', 'knight', 'prescaler', 'speed_ctrl'];

uiTest('#8236 Make Library Module and Move to ▸\'s Move to Library of a module with sub-modules: asked about them, the target listing them; Portuguese', E, async (page) => {
  await secondBoard('MakeLibSubs');
  await secondBoard('MoveLibSubs');
  await page.openProject('MakeLibSubs');
  await page.leftTab('design');
  // top dragged with Option onto fpga's row: Make Library Module, then its sub-modules asked; Move All to Library
  const key = await nodeRow(page, 'fpga');
  await page.waitFor(() => !!document.querySelector('#hier .row[data-module="top"]'), [], { what: 'top\'s row' });
  await page.eval((k) => {
    const dt = new DataTransfer(), src = document.querySelector('#hier .row[data-module="top"]'), dst = document.querySelector(`#hier .row[data-key="${k}"]`);
    src.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
    for (const t of ['dragover', 'drop']) dst.dispatchEvent(new DragEvent(t, { bubbles: true, cancelable: true, dataTransfer: dt, altKey: true }));
  }, key);
  assert.deepEqual(await question(page), ['Duplicate top in fpga, or make it a Library module that basys2 and fpga both use?', ['Duplicate*', 'Make Library Module', 'Cancel']]);
  await page.dialogButton('Make Library Module');
  await page.waitFor(() => [...document.querySelectorAll('.dlg-overlay .dlg-buttons .btn')].some((b) => b.textContent === 'Move All to Library'), [], { what: 'the sub-modules\' question' });
  // (before #8236: top moved alone, fpga listing a Library module whose sub-modules are basys2's)
  assert.deepEqual(await question(page), ['top instantiates bcd_counter, sevenseg, knight, prescaler, speed_ctrl of basys2: move them to the Library too, or top alone?', ['Move All to Library*', 'Only This Module', 'Cancel']]);
  await page.dialogButton('Move All to Library');
  await page.waitConsole(/^Move to Library: top \(basys2\/src\/top\.vhd → lib\/top\.vhd, basys2\/sim\/tb_top\.vhd → lib\/sim\/tb_top\.vhd\); bcd_counter \(basys2\/src\/bcd_counter\.vhd → lib\/bcd_counter\.vhd\); sevenseg \(basys2\/src\/sevenseg\.v → lib\/sevenseg\.v\); knight \(basys2\/src\/knight\.vhd → lib\/knight\.vhd\); prescaler \(basys2\/src\/counter\.v → lib\/counter\.v\); speed_ctrl \(basys2\/src\/speed_ctrl\.asm\.json → lib\/speed_ctrl\.asm\.json, basys2\/src\/speed_ctrl\.vhd → lib\/speed_ctrl\.vhd\); basys2 lists them in its Modules; fpga lists them in its Modules\.$/m);
  assert.deepEqual(parts('MakeLibSubs'), [['basys2', 'top', ['top', ...SUBS]], ['fpga', null, ['top', ...SUBS]]]);
  // in Portuguese, Move to ▸ fpga: its use asked first (Move to Library), then its sub-modules (Only This Module)
  await page.openProject('MoveLibSubs');
  await page.leftTab('design');
  try {
    await lang(page, 'pt');
    await page.waitFor(() => document.querySelector('#hier .row[data-module="top"] .lbl')?.textContent.trim(), [], { what: 'top\'s row' });
    await page.treeRow('#hier', await page.eval(() => document.querySelector('#hier .row[data-module="top"] .lbl').textContent.trim()), { right: true, exact: true });
    await page.waitForSelector('body > .menu-popup');
    await page.eval(() => [...document.querySelectorAll('body > .menu-popup > .mi')].find((x) => x.querySelector('.lbl')?.textContent.trim() === 'Mover para').dispatchEvent(new MouseEvent('mouseenter')));
    await page.waitForSelector('body > .menu-popup > .menu-popup.sub');
    await page.click('body > .menu-popup > .menu-popup.sub .mi', { text: 'fpga' });
    const used = await question(page);
    assert.deepEqual(used[1], ['Deixar uma Cópia*', 'Mover para a Biblioteca', 'Cancelar']);
    await page.dialogButton('Mover para a Biblioteca');
    await page.waitFor(() => [...document.querySelectorAll('.dlg-overlay .dlg-buttons .btn')].some((b) => b.textContent === 'Só Este Módulo'), [], { what: 'the sub-modules\' question' });
    assert.deepEqual(await question(page), ['top instancia bcd_counter, sevenseg, knight, prescaler, speed_ctrl de basys2: movê-los também para a Biblioteca, ou só top?', ['Mover Tudo para a Biblioteca*', 'Só Este Módulo', 'Cancelar']]);
    await page.dialogButton('Só Este Módulo');
    await page.waitConsole(/^Mover para a Biblioteca: top \(basys2\/src\/top\.vhd → lib\/top\.vhd, basys2\/sim\/tb_top\.vhd → lib\/sim\/tb_top\.vhd\); basys2 lista-o nos seus Módulos; fpga lista-o nos seus Módulos\.$/m);
  } finally { await lang(page, 'en'); }
  assert.deepEqual(parts('MoveLibSubs'), [['basys2', 'top', ['top']], ['fpga', null, ['top']]]);
  assert.ok(has('MoveLibSubs', 'basys2/src/bcd_counter.vhd'));
  assert.deepEqual(await problems(page), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});
