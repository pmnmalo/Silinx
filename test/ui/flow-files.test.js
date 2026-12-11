// UI (#4591): the files the implementation and the Board Emulator read beside the HDL (core/flow-files.js: the project's
// constraints, then the memory images), where the flow is: the Silinx interface's Implement and Emulate, a Files tab
// after theirs (#4609), as Simulate's, its page the constraints and the memory images (not the design's sources, #4622),
// under the top module's row or, with no top, on their own (#4651), opened from there, the file's menu; the Design page
// with its constraints alone (#8069, #1250 before); in Portuguese; on a board of each family's format (UCF, PCF, LPF, CST, XDC).
// No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { resolveBoard } from '../../server/devices.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

// every row of a tree, indented by its depth: "icon label [badge*] (meta)"
const rows = (page, sel) => page.eval((s) => [...document.querySelectorAll(`${s} .row`)].map((r) => {
  let d = 0;
  for (let li = r.parentElement.parentElement.closest('li'); li && document.querySelector(s).contains(li); li = li.parentElement.closest('li')) d++;
  const b = [...r.querySelectorAll('.badge')].map((x) => `[${x.textContent}${x.classList.contains('base') ? '*' : ''}]`);
  return `${'  '.repeat(d)}${r.querySelector('.ico')?.dataset.ico} ${r.querySelector('.lbl').textContent}${b.length ? ` ${b.join(' ')}` : ''}${r.querySelector('.meta') ? ` ${r.querySelector('.meta').textContent}` : ''}`;
}), sel);
const rowOf = (page, sel, label, ev) => page.eval((s, l, e) => {
  const r = [...document.querySelectorAll(`${s} .row`)].find((x) => x.querySelector('.lbl').textContent === l);
  const k = r.getBoundingClientRect();
  r.dispatchEvent(new MouseEvent(e, { bubbles: true, clientX: k.left + 10, clientY: k.top + 5 }));
}, sel, label, ev);
const menuLabels = (page) => page.waitFor(() => { const m = [...document.querySelectorAll('body > .menu-popup .mi')].map((i) => i.textContent.trim()); return m.length ? m : null; }, [], { what: 'the context menu' });
// (the file's menu, the Files page's: its Open in … item the machine's editor's, left out)
const FILE_MENU = ['Open', 'Rename…', 'Duplicate…', 'Remove', 'Check Syntax', 'Versions…', 'Source Properties…'];   // (Remove from Project and Remove and Delete Files… after Duplicate…, #5897, #7399, no Delete File…; Versions…, #6529)
const fileMenu = async (page, sel, label) => {
  await rowOf(page, sel, label, 'contextmenu');
  const m = (await menuLabels(page)).filter((x) => !/^Open in /.test(x));
  await page.closeMenus();
  return m;
};
const active = (page) => page.eval(() => window.SilinxApp.S.active?.title || null);
const language = (page, l) => page.eval(async (x) => (await import('/js/i18n.js')).setLanguage(x), l);
async function noWarnings(page) {
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
  assert.deepEqual(await page.eval(() => [document.getElementById('warn-count').textContent, ...[...document.querySelectorAll('#console-warnings .diag')].map((d) => d.textContent)]), ['']);
  assert.doesNotMatch(await page.consoleText(), /WARNING|ERROR/);
}

// the Files tab's page: its rows "icon name — path", indented by their depth: no file named on a row, its path its tip
// (the top's row's, a file's name's, #7586); a meta said after the name
const filesRows = (page, sel) => page.eval((s) => [...document.querySelectorAll(`${s} .row`)].filter((r) => r.getClientRects().length)
  .map((r) => `${'  '.repeat(r.parentElement.closest('ul').closest('li') ? 1 : 0)}${r.querySelector('.ico')?.dataset.ico} ${r.querySelector('.lbl').textContent}${r.querySelector('.meta') ? ` ${r.querySelector('.meta').textContent}` : ''} — ${r.title && r.classList.contains('top-mod') ? r.title : r.querySelector('.lbl').title}`), sel);
const shownTabs = (page) => page.eval(() => [...document.querySelectorAll('#left-tabs .tab')].filter((t) => t.getClientRects().length)
  .map((t) => `${t.querySelector('.tab-lbl').textContent}${t.querySelector('.tab-lbl').getClientRects().length && getComputedStyle(t.querySelector('.tab-lbl')).position !== 'absolute' ? '' : ' (icon)'}`));
// (the files of the flow only, not the design's sources: the Design page's, #4622; under the top module, #4651)
const FILES = ['moduleTop top — basys2/src/top.vhd', '  ucf top.ucf — basys2/constraints/top.ucf', '  srcMem rom.mem — basys2/src/rom.mem'];
// (with no top module: on their own, #4651)
const NO_TOP = ['ucf top.ucf — basys2/constraints/top.ucf', 'srcMem rom.mem — basys2/src/rom.mem'];

uiTest('#4609 Silinx ▸ Implement and Emulate: a Files tab after theirs, the constraints and the memory images (not the sources, #4622), under the top module or on their own with no top (#4651), opened from there, the file\'s menu; the processes back under the task\'s tab; the Design page with its constraints only (#8069); in Portuguese', E, async (page) => {
  await makeProject(env, { name: 'FF_tasks', template: 'blinky-fpga', files: { 'basys2/src/rom.mem': '00\n01\n' } });
  await page.setViewport(1680, 1050);
  await page.openProject('FF_tasks');
  // the Design page: the design and its constraints (#8069), not the memory images; no Files tab of the flow in Edit
  // (its constraints file the device's last row since #8069, opened in I/O Pin Planning)
  assert.deepEqual((await rows(page, '#hier')).filter((r) => /ucf/.test(r)), ['    ucf top.ucf']);
  assert.equal(await page.eval(() => document.getElementById('task-flow-files-tab').getClientRects().length), 0);
  for (const [task, tab, list, procs] of [['impl', 'Implementation', '#task-impl-files', '#procs'], ['emu', 'Emulate', '#task-emu-files', '#task-emu-panel .task-emu-tree']]) {
    await page.click(`#task-switch .task-btn[data-task="${task}"]`);
    // the task's tab in front, its processes; the Files tab after it, its icon only
    await page.click(`#left-tabs #${task === 'impl' ? 'task-procs-tab' : 'task-emu-tab'}`);
    assert.deepEqual(await shownTabs(page), [tab, 'Files (icon)'], task);
    assert.deepEqual(await filesRows(page, list), [], task);
    assert.ok(await page.eval((s) => document.querySelector(s).getClientRects().length > 0, procs), `${task}: its processes`);
    // the Files tab: its page in front, the processes hidden
    await page.click('#task-flow-files-tab');
    assert.deepEqual(await shownTabs(page), [`${tab} (icon)`, 'Files'], task);
    assert.deepEqual(await filesRows(page, list), FILES, task);
    assert.equal(await page.eval((s) => document.querySelector(s).getClientRects().length, procs), 0, `${task}: no processes`);
    // a double-click opens a file (the UCF in Implement, its task); the menu is the file's
    await rowOf(page, list, 'top.ucf', 'dblclick');
    await page.waitFor(() => window.SilinxApp.S.active?.title === 'top.ucf', [], { what: `${task}: the UCF opened` });
    await page.click(`#task-switch .task-btn[data-task="${task}"]`);
    assert.deepEqual(await fileMenu(page, list, 'top.ucf'), FILE_MENU, task);
    assert.deepEqual(await fileMenu(page, list, 'rom.mem'), FILE_MENU.filter((x) => x !== 'Check Syntax'), task);
    await rowOf(page, list, 'rom.mem', 'dblclick');
    await page.waitFor(() => window.SilinxApp.S.active?.title === 'rom.mem', [], { what: `${task}: the memory image opened` });
    await page.click(`#task-switch .task-btn[data-task="${task}"]`);
  }
  // the page in front the same in both tasks: back to the processes from Emulate's tab, Implement's too
  await page.click('#left-tabs #task-emu-tab');
  await page.click('#task-switch .task-btn[data-task="impl"]');
  assert.deepEqual(await shownTabs(page), ['Implementation', 'Files (icon)']);
  // in Portuguese
  await page.click('#task-flow-files-tab');
  await language(page, 'pt');
  await page.waitFor(() => document.querySelector('#task-flow-files-tab .tab-lbl')?.textContent === 'Ficheiros', [], { what: 'Portuguese' });
  assert.deepEqual(await shownTabs(page), ['Implementação (icon)', 'Ficheiros']);
  assert.deepEqual(await filesRows(page, '#task-impl-files'), FILES);
  await language(page, 'en');
  // the top's row: a double-click opens its source; its twisty folds the files
  await rowOf(page, '#task-impl-files', 'top', 'dblclick');
  await page.waitFor(() => window.SilinxApp.S.active?.title === 'top.vhd', [], { what: 'the top opened' });
  await page.click('#task-switch .task-btn[data-task="impl"]');
  await page.click('#task-impl-files .top-mod .twisty');
  assert.deepEqual(await filesRows(page, '#task-impl-files'), FILES.slice(0, 1));
  await page.click('#task-impl-files .top-mod .twisty');
  // no top module (Unset as Top Module): the files on their own, in both tasks
  await page.eval(async () => (await import('/js/design.js')).unsetTop());
  await page.waitFor(() => !document.querySelector('#task-impl-files .top-mod'), [], { what: 'no top row' });
  assert.deepEqual(await filesRows(page, '#task-impl-files'), NO_TOP);
  await page.click('#task-switch .task-btn[data-task="emu"]');
  assert.deepEqual(await filesRows(page, '#task-emu-files'), NO_TOP);
  await noWarnings(page);
}, { ui: 'silinx' });

uiTest('#4591 #4609 Silinx ▸ Implement: the constraints in the board\'s format under the top module in its Files tab, on the iCE40, ECP5, Gowin and 7-series boards', E, async (page) => {
  for (const [board, ext] of [['icebreaker', 'pcf'], ['ulx3s', 'lpf'], ['tangnano9k', 'cst'], ['basys3', 'xdc']]) {
    const name = `FF_${board}`;
    await makeProject(env, { name, template: 'blinky-fpga', board, device: resolveBoard(board).device });
    await page.openProject(name);
    await page.click('#task-switch .task-btn[data-task="impl"]');
    await page.click('#task-flow-files-tab');
    // under the top, the only file
    await page.waitFor(() => !!document.querySelector('#task-impl-files .top-mod'), [], { what: `${board}'s top row` });
    assert.deepEqual(await filesRows(page, '#task-impl-files'), [`moduleTop top — ${board}/src/top.vhd`, `  ucf top.${ext} — ${board}/constraints/top.${ext}`], board);
  }
  await noWarnings(page);
});

