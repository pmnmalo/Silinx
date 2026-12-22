// UI: Undo / Redo of everything (web/js/history.js and the editors' own histories): the project's
// commands (Convert to Schematic, Rename, Remove from Project, Design Properties, Delete Folder…)
// through Edit ▸ Undo / Redo, and the edits of every editor (text, schematic, truth table, pin
// planner) through the same Edit menu.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';
import { readStamp } from '../../core/hdl-cache.js';   // (the HDL files' silinx-sync line aside, #5872)

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const INV = `library ieee; use ieee.std_logic_1164.all;
entity inv is port (a : in std_logic; y : out std_logic); end inv;
architecture rtl of inv is begin y <= not a; end rtl;
`;
const TOP = `library ieee; use ieee.std_logic_1164.all;
entity top is port (sw : in std_logic; led : out std_logic); end top;
architecture rtl of top is begin
  u_inv : entity work.inv port map (a => sw, y => led);
end rtl;
`;
const exists = (pj, p) => fs.access(path.join(env.server.workspace, pj, p)).then(() => true, () => false);
const editMenu = async (page) => { const m = (await page.openMenu('Edit')).map((i) => i.label); await page.closeMenus(); return m; };

uiTest('Undo / Redo: Convert to Schematic (the schematic file and its link go and come back, the HDL as written by hand)', E, async (page) => {
  await makeProject(env, { name: 'UndoSch', files: { 'xc3s250e/src/top.vhd': TOP, 'xc3s250e/src/inv.vhd': INV }, top: 'top' });
  await page.openProject('UndoSch');
  await page.treeRow('#hier', 'u_inv : inv', { right: true });
  await page.click('body > .menu-popup .mi', { text: 'Convert to Schematic (editable)…' });
  // (the conversion ends with its schematic open, after the link: the next file is opened once it is,
  // else the schematic opened late takes the editor area from it, #232)
  await page.waitFor(() => window.Silinx.hdlToSch?.['xc3s250e/src/inv.vhd'] === 'xc3s250e/src/inv.sch.json' && window.Silinx.active?.id === 'sch:xc3s250e/src/inv.sch.json', [], { what: 'converted, linked, its schematic open', timeout: 15000 });
  const linkedHdl = await readWs(env, 'UndoSch', 'xc3s250e/src/inv.vhd');
  const schematic = await readWs(env, 'UndoSch', 'xc3s250e/src/inv.sch.json');
  // Edit ▸ Undo: no schematic, the HDL as it was written by hand
  await page.eval(() => window.SilinxApp.openFile('xc3s250e/src/top.vhd'));
  await page.waitFor(() => window.Silinx.active?.id === 'file:xc3s250e/src/top.vhd');
  assert.ok((await editMenu(page)).includes('Undo Convert to Schematic (editable)'), (await editMenu(page)).join(' | '));
  await page.menu('Edit', 'Undo Convert to Schematic (editable)');
  await page.waitFor(() => !window.Silinx.hdlToSch?.['xc3s250e/src/inv.vhd'], [], { what: 'conversion undone' });
  assert.equal(await exists('UndoSch', 'xc3s250e/src/inv.sch.json'), false);
  assert.equal(readStamp(await readWs(env, 'UndoSch', 'xc3s250e/src/inv.vhd')).body, INV);
  await page.waitConsole(/Undo: Convert to Schematic \(editable\)\./);
  // Redo: the schematic and its link come back
  await page.menu('Edit', 'Redo Convert to Schematic (editable)');
  await page.waitFor(() => window.Silinx.hdlToSch?.['xc3s250e/src/inv.vhd'] === 'xc3s250e/src/inv.sch.json', [], { what: 'redo: linked again' });
  assert.equal(await readWs(env, 'UndoSch', 'xc3s250e/src/inv.sch.json'), schematic);
  assert.equal(readStamp(await readWs(env, 'UndoSch', 'xc3s250e/src/inv.vhd')).body, linkedHdl);
  // Undo once more
  await page.menu('Edit', 'Undo Convert to Schematic (editable)');
  await page.waitFor(() => !window.Silinx.hdlToSch?.['xc3s250e/src/inv.vhd'], [], { what: 'undone again' });
  assert.equal(await exists('UndoSch', 'xc3s250e/src/inv.sch.json'), false);
  assert.equal(readStamp(await readWs(env, 'UndoSch', 'xc3s250e/src/inv.vhd')).body, INV);
});

uiTest('Undo / Redo: Rename (module and file, the instances), Design Properties, Delete Folder; the open editor follows', E, async (page) => {
  await makeProject(env, { name: 'UndoRen', files: { 'xc3s250e/src/top.vhd': TOP, 'xc3s250e/src/inv.vhd': INV, 'extra/notes.txt': 'keep me\n' }, top: 'top' });
  await page.openProject('UndoRen');
  await page.eval(() => window.SilinxApp.openFile('xc3s250e/src/inv.vhd'));
  await page.waitFor(() => window.Silinx.active?.id === 'file:xc3s250e/src/inv.vhd');
  // Rename the module inv -> neg (the file follows)
  await page.treeRow('#hier', 'u_inv : inv', { right: true });
  await page.click('body > .menu-popup .mi', { text: 'Rename…' });
  await page.waitDialog('Rename');
  await page.fill('.dlg-overlay .form-grid input[type=text]', 'neg', { index: 0 });
  await page.dialogButton('Rename');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project.files.some((f) => f.path === 'xc3s250e/src/neg.vhd'), [], { what: 'renamed' });
  assert.match(await readWs(env, 'UndoRen', 'xc3s250e/src/top.vhd'), /entity work\.neg/);
  await page.menu('Edit', 'Undo Rename');
  await page.waitFor(() => window.Silinx.project.files.some((f) => f.path === 'xc3s250e/src/inv.vhd') && !window.Silinx.project.files.some((f) => f.path === 'xc3s250e/src/neg.vhd'), [], { what: 'undo rename' });
  assert.equal(readStamp(await readWs(env, 'UndoRen', 'xc3s250e/src/top.vhd')).body, TOP);
  assert.equal(readStamp(await readWs(env, 'UndoRen', 'xc3s250e/src/inv.vhd')).body, INV);
  assert.equal(await exists('UndoRen', 'xc3s250e/src/neg.vhd'), false);
  await page.waitFor(() => [...document.querySelectorAll('#hier .lbl')].some((e) => e.textContent === 'u_inv : inv'), [], { what: 'hierarchy back' });
  await page.menu('Edit', 'Redo Rename');
  await page.waitFor(() => window.Silinx.project.files.some((f) => f.path === 'xc3s250e/src/neg.vhd'), [], { what: 'redo rename' });
  assert.match(await readWs(env, 'UndoRen', 'xc3s250e/src/top.vhd'), /entity work\.neg/);
  await page.menu('Edit', 'Undo Rename');
  await page.waitFor(() => window.Silinx.project.files.some((f) => f.path === 'xc3s250e/src/inv.vhd'), [], { what: 'undo again' });
  // Design Properties: the board
  await page.menu('Project', 'Design Properties…');
  await page.waitDialog('Design Properties');
  await page.fill('.dlg-overlay select', 'basys2', { index: 0 });   // (the board: the first field, the Project Mode in Project Properties, #6808)
  await page.dialogButton('OK');
  // (the constraints are board specific: not regenerated here)
  await page.waitDialog('Update Constraints');
  await page.dialogButton('No');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project.board === 'basys2', [], { what: 'board set' });
  await page.menu('Edit', 'Undo Design Properties');
  await page.waitFor(() => !window.Silinx.project.board, [], { what: 'undo design properties' });
  // Delete Folder (Files view): the folder and its file come back
  await page.eval(() => window.SilinxApp.showLeftPage('files'));
  const folderRow = (d) => page.waitFor((x) => { const i = [...document.querySelectorAll('#files-page tr')].findIndex((r) => r.dataset.folder === x); return i >= 0 ? i + 1 : 0; }, [d], { what: `folder row ${d}` }).then((i) => i - 1);
  // (the row by its folder, once the Files view shows the device's folder back: Design Properties' Undo renames it back,
  // #7410, the view drawn again meanwhile, a row's index then another's, #7960)
  await folderRow('extra');
  await page.waitFor(() => { const ds = [...document.querySelectorAll('#files-page tr')].map((r) => r.dataset.folder); return ds.includes('xc3s250e') && !ds.includes('basys2'); }, [], { what: 'the device\'s folder back' });
  await page.rightClick('#files-page tr[data-folder="extra"]');
  await page.waitForSelector('body > .menu-popup');
  await page.click('body > .menu-popup .mi', { text: 'Delete Folder…' });
  await page.waitDialog('Delete Folder');
  await page.dialogButton('Yes');
  await page.waitFor(async () => !(await (await fetch('/api/projects/UndoRen')).json()).fileTree.includes('extra/notes.txt'), [], { what: 'folder deleted' });
  assert.equal(await exists('UndoRen', 'extra/notes.txt'), false);
  await page.menu('Edit', 'Undo Delete Folder');
  await page.waitFor(async () => (await (await fetch('/api/projects/UndoRen')).json()).fileTree.includes('extra/notes.txt'), [], { what: 'folder back' });
  assert.equal(await readWs(env, 'UndoRen', 'extra/notes.txt'), 'keep me\n');
});

// #534: an edit typed while a project command's tail still runs (a Rename reloads the project after its files
// are moved) is the user's: Edit ▸ Undo is the editor's, not the command's. The command here changes nothing and
// takes a while; on the code before, the edit made while it ran was not counted and the menu said "Undo Slow command".
uiTest('Edit ▸ Undo: an edit typed while a project command still runs is the user\'s (the editor\'s Undo first)', E, async (page) => {
  await makeProject(env, { name: 'UndoBusy', files: { 'basys2/src/top.vhd': TOP, 'basys2/src/inv.vhd': INV }, top: 'top', board: 'basys2' });
  await page.openProject('UndoBusy');
  await page.eval(() => window.SilinxApp.openFile('basys2/src/top.vhd'));
  await page.waitFor(() => window.Silinx.active?.id === 'file:basys2/src/top.vhd' && window.Silinx.active.editor);
  await page.eval(async () => {
    window.__slowDone = false;
    (await import('/js/ui.js')).runAction('Slow command', () => new Promise((r) => setTimeout(r, 5000))).then(() => { window.__slowDone = true; });
  });
  await page.eval(() => { const ed = window.Silinx.active.editor; ed.focus(); ed.setCursor({ line: 0, ch: 0 }); });
  await page.type('-- y\n');
  await page.waitFor(() => window.Silinx.active.editor.getValue().startsWith('-- y\n'), [], { what: 'typed' });
  assert.equal(await page.eval(() => window.__slowDone), false, 'the command still runs (the machine too slow for this test?)');
  const menu = await editMenu(page);
  assert.ok(menu.includes('Undo'), `the editor's Undo while the command runs: ${menu.join(' | ')}`);
  await page.menu('Edit', 'Undo');
  await page.waitFor(() => window.Silinx.active.editor.getValue().startsWith('library'), [], { what: 'text undo' });
  await page.waitFor(() => window.__slowDone === true, [], { what: 'the command over' });
  // the command changed nothing: there is nothing of the project to undo or redo, the editor's Redo is first
  assert.ok((await editMenu(page)).includes('Redo'), 'the editor\'s Redo');
  await page.menu('Edit', 'Redo');
  await page.waitFor(() => window.Silinx.active.editor.getValue().startsWith('-- y\n'), [], { what: 'text redo' });
});

// the project's GETs held (the command's end reads the settings again), let go one at a time
const holdProjectReads = (page, name) => page.eval((n) => {
  const real = window.fetch;
  window.__held = [];
  window.fetch = (url, opts) => (window.__hold && String(url).split('?')[0] === `/api/projects/${encodeURIComponent(n)}` && (!opts?.method || opts.method === 'GET')
    ? new Promise((r) => window.__held.push(r)).then(() => real(url, opts)) : real(url, opts));
  window.__hold = true;
}, name);
const heldReads = (page, k) => page.waitFor((x) => window.__held.length >= x, [k], { what: `${k} project read(s) held` });

uiTest('#5263 Edit ▸ Undo right after Remove from Project\'s question, the command before still ending: the removal undone', E, async (page) => {
  await makeProject(env, { name: 'UndoRace', files: { 'basys2/src/top.vhd': TOP, 'basys2/src/inv.vhd': INV, 'basys2/src/other.vhd': INV.replaceAll('inv', 'other') }, top: 'top', board: 'basys2' });
  await page.openProject('UndoRace');
  const n = (await page.consoleText()).split('\n').length;
  await holdProjectReads(page, 'UndoRace');
  // Set as Top Module of other: done, its end (the settings read again) held
  await page.treeRow('#hier', 'other', { right: true, exact: true });
  await page.click('body > .menu-popup .mi', { text: 'Set as Top Module' });
  await heldReads(page, 1);
  // Remove from Project of top, started while Set as Top Module ends: Yes, its project's reload held
  await page.treeRow('#hier', 'top', { right: true, exact: true });
  await page.click('body > .menu-popup .mi', { text: 'Remove' });
  await page.dialogButton('Remove from Project');   // (one Remove, its question, #7625)
  await page.waitNoDialog();   // (no question, #7399)
  await heldReads(page, 2);
  // Set as Top Module's end let go (its step made), the removal still running: Edit ▸ Undo waits for it
  await page.eval(() => window.__held.shift()());
  await new Promise((r) => setTimeout(r, 300));
  assert.ok((await editMenu(page)).includes('Undo Remove'), 'the removal offered');
  await page.menu('Edit', 'Undo Remove');
  await page.eval(() => { window.__hold = false; for (const r of window.__held.splice(0)) r(); });
  await page.waitFor(() => document.querySelector('#console-log')?.textContent.includes('Undo: Remove.'), [], { what: 'the removal undone' });
  await page.waitFor(() => window.Silinx.project?.files?.some((f) => (f.path || f) === 'basys2/src/top.vhd'), [], { what: 'top.vhd back in the project' });
  assert.deepEqual((await page.consoleText()).split('\n').slice(n - 1).filter((l) => /^(Top-level|Removed|Undo:|WARNING|ERROR)/.test(l)), [
    "Top-level module set to 'other'.", 'Removed basys2/src/top.vhd from the project (the file is kept in the project folder).', 'Undo: Remove.']);
  // the next Undo: Set as Top Module's
  assert.ok((await editMenu(page)).includes('Undo Set as Top Module'), 'Set as Top Module next');
});

// #8390 a command the user starts while another still records (a row menu's Remove while New Source's end still runs)
// waits for it and is an Undo step of its own: Undo undoes the removal alone, not both as the first command's
uiTest('#8390 Remove chosen while another command still runs: it waits for it, Undo undoes the removal alone', E, async (page) => {
  await makeProject(env, { name: 'UndoQueue', files: { 'basys2/src/top.vhd': TOP, 'basys2/src/inv.vhd': INV, 'basys2/src/other.vhd': INV.replaceAll('inv', 'other') }, top: 'top', board: 'basys2' });
  await page.openProject('UndoQueue');
  const n = (await page.consoleText()).split('\n').length;
  // a command that writes a file, then runs on (held)
  await page.eval(async () => {
    const [{ runAction }, { api }] = await Promise.all([import('/js/ui.js'), import('/js/api.js')]);
    window.__slowDone = false;
    runAction('Slow command', async () => { await api.writeFile('UndoQueue', 'basys2/notes.txt', 'n\n'); await new Promise((r) => { window.__go = r; }); }).then(() => { window.__slowDone = true; });
  });
  await page.waitFor(() => typeof window.__go === 'function', [], { what: 'the command running' });
  await page.treeRow('#hier', 'other', { right: true, exact: true });
  await page.click('body > .menu-popup .mi', { text: 'Remove' });
  // (its question waits for the command's end)
  await new Promise((r) => setTimeout(r, 400));
  assert.equal(await page.eval(() => !!document.querySelector('.dlg-overlay')), false, 'Remove waits for the command');
  await page.eval(() => window.__go());
  await page.dialogButton('Remove from Project');
  await page.waitNoDialog();
  await page.waitFor(() => window.__slowDone === true && !window.Silinx.actions, [], { what: 'both commands over' });
  assert.ok((await editMenu(page)).includes('Undo Remove'), 'the removal its own step');
  await page.menu('Edit', 'Undo Remove');
  await page.waitFor(() => document.querySelector('#console-log')?.textContent.includes('Undo: Remove.'), [], { what: 'the removal undone' });
  await page.waitFor(() => window.Silinx.project?.files?.some((f) => (f.path || f) === 'basys2/src/other.vhd'), [], { what: 'other.vhd back in the project' });
  assert.equal(await readWs(env, 'UndoQueue', 'basys2/notes.txt'), 'n\n', 'the command before not undone with it');
  assert.ok((await editMenu(page)).includes('Undo Slow command'), 'the command before next');
  assert.deepEqual((await page.consoleText()).split('\n').slice(n - 1).filter((l) => /^(Removed|Undo:|WARNING|ERROR)/.test(l)), [
    'Removed basys2/src/other.vhd from the project (the file is kept in the project folder).', 'Undo: Remove.']);
});

// #9202 the toolbar's Redo follows the history at once. An Undo clicked while Remove from Project still ends waits for it
// (its click's refresh of the toolbar done meanwhile); once it has moved the step to the redo stack and its file is back in
// the project, its reload still running (held), Redo is enabled, and a click on it then redoes once the Undo ends (before:
// still disabled until the Undo ended, the click lost: the release v16.0.2's CI)
uiTest('#9202 the toolbar\'s Redo enabled while the Undo still reloads the project: clicked then, it redoes', E, async (page) => {
  await makeProject(env, { name: 'UndoRedoBtn', files: { 'basys2/src/top.vhd': TOP, 'basys2/src/inv.vhd': INV, 'basys2/src/other.vhd': INV.replaceAll('inv', 'other') }, top: 'top', board: 'basys2' });
  await page.openProject('UndoRedoBtn');
  const n = (await page.consoleText()).split('\n').length;
  const inPj = () => page.eval(() => window.Silinx.project.files.some((f) => f.path === 'basys2/src/other.vhd'));
  const redo = () => page.eval(() => ({ disabled: document.querySelector('#toolbar .tb-btn[title=Redo]').disabled, can: window.SilinxApp.history.canRedo() }));
  // the project's reloads held once they have read the project (their sources next)
  await page.eval(async () => {
    const { api } = await import('/js/api.js');
    const sources = api.sources;
    window.__hold = true; window.__held = [];
    api.sources = (...a) => (window.__hold ? new Promise((r) => window.__held.push(() => r(sources(...a)))) : sources(...a));
  });
  const release = () => page.eval(() => { for (const r of window.__held.splice(0)) r(); });
  // Remove from Project, its reload held: still running
  await page.treeRow('#hier', 'other', { right: true, exact: true });
  await page.click('body > .menu-popup .mi', { text: 'Remove' });
  await page.dialogButton('Remove from Project');
  await page.waitNoDialog();
  await page.waitFor(() => window.__held.length > 0 && !window.Silinx.project.files.some((f) => f.path === 'basys2/src/other.vhd'), [], { what: 'removed, its reload held' });
  // the toolbar's Undo, which waits for the removal's end
  await page.click('#toolbar .tb-btn[title=Undo]');
  await new Promise((r) => setTimeout(r, 300));
  assert.deepEqual(await redo(), { disabled: true, can: false }, 'nothing to redo yet');
  await release();
  // the Undo's reload held, other.vhd back in the project
  await page.waitFor(() => window.__held.length > 0 && window.Silinx.project.files.some((f) => f.path === 'basys2/src/other.vhd'), [], { what: 'other.vhd back, the Undo\'s reload held' });
  assert.ok(!(await page.eval(() => document.querySelector('#console-log').textContent.includes('Undo: Remove.'))), 'the Undo not over yet');
  assert.deepEqual(await redo(), { disabled: false, can: true }, 'Redo enabled while the Undo reloads');
  await page.click('#toolbar .tb-btn[title=Redo]');
  await page.eval(() => { window.__hold = false; });
  await release();
  await page.waitFor(() => document.querySelector('#console-log')?.textContent.includes('Redo: Remove.') && window.SilinxApp.history.settled(), [], { what: 'the Redo done' });
  assert.equal(await inPj(), false, 'removed again');
  assert.deepEqual(await redo(), { disabled: true, can: false });
  assert.deepEqual((await page.consoleText()).split('\n').slice(n - 1).filter((l) => /^(Removed|Undo:|Redo:|WARNING|ERROR)/.test(l)), [
    'Removed basys2/src/other.vhd from the project (the file is kept in the project folder).', 'Undo: Remove.', 'Redo: Remove.']);
});

uiTest('Edit ▸ Undo / Redo reach every editor: text, truth table, pin planner (and a newer edit comes before a project command)', E, async (page) => {
  await makeProject(env, { name: 'UndoEd', files: { 'basys2/src/top.vhd': TOP, 'basys2/src/inv.vhd': INV, 'basys2/constraints/top.ucf': '' }, top: 'top', board: 'basys2' });   // (a file there: no pins taken at opening, #8302)
  await page.openProject('UndoEd');
  // a project command, then an edit in the text editor: Undo undoes the edit first
  await page.eval(() => window.SilinxApp.showLeftPage('files'));
  const row = (f) => page.eval((x) => [...document.querySelectorAll('#files-page tr')].findIndex((r) => r.dataset.file === x), f);
  await page.rightClick('#files-page tr', { index: await row('basys2/src/inv.vhd') });
  await page.waitForSelector('body > .menu-popup');
  await page.click('body > .menu-popup .mi', { text: 'Rename…' });
  await page.waitDialog('Rename');
  await page.fill('.dlg-overlay .form-grid input[type=text]', 'basys2/src/inv_r.vhd', { index: 1 });   // (the file; the entity keeps its name)
  await page.dialogButton('Rename');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project.files.some((f) => f.path === 'basys2/src/inv_r.vhd'));
  await page.eval(() => window.SilinxApp.openFile('basys2/src/top.vhd'));
  await page.waitFor(() => window.Silinx.active?.id === 'file:basys2/src/top.vhd' && window.Silinx.active.editor);
  await page.eval(() => { const ed = window.Silinx.active.editor; ed.focus(); ed.setCursor({ line: 0, ch: 0 }); });
  await page.type('-- x\n');
  await page.waitFor(() => window.Silinx.active.editor.getValue().startsWith('-- x\n'), [], { what: 'typed' });
  assert.ok((await editMenu(page)).includes('Undo'), 'the editor\'s Undo first');
  await page.menu('Edit', 'Undo');
  await page.waitFor(() => window.Silinx.active.editor.getValue().startsWith('library'), [], { what: 'text undo' });
  await page.menu('Edit', 'Redo');
  await page.waitFor(() => window.Silinx.active.editor.getValue().startsWith('-- x\n'), [], { what: 'text redo' });
  await page.menu('Edit', 'Undo');
  await page.waitFor(() => window.Silinx.active.editor.getValue().startsWith('library'));
  // truth table: a cell clicked, Edit ▸ Undo / Redo
  await page.menu('Tools', 'Boolean Algebra / Karnaugh Map…');
  await page.waitDialog('Add Source');
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'maj');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  const T = '.doc:not([hidden]) .tt-editor';
  await page.waitFor((t) => !!document.querySelector(t), [T], { what: 'truth table' });
  const col = () => page.eval((t) => [...document.querySelectorAll(`${t} .tt-cell[data-out=f]`)].map((c) => c.textContent).join(''), T);
  const before0 = await col();
  await page.click(`${T} .tt-cell[data-out=f][data-row="3"]`);
  assert.notEqual(await col(), before0);
  await page.menu('Edit', 'Undo');
  await page.waitFor(async (t, b) => [...document.querySelectorAll(`${t} .tt-cell[data-out=f]`)].map((c) => c.textContent).join('') === b, [T, before0], { what: 'table undo' });
  await page.menu('Edit', 'Redo');
  await page.waitFor(async (t, b) => [...document.querySelectorAll(`${t} .tt-cell[data-out=f]`)].map((c) => c.textContent).join('') !== b, [T, before0], { what: 'table redo' });
  // the table's own buttons
  await page.click(`#toolbar [data-cmd=undo]`);
  assert.equal(await col(), before0);
  // pin planner: a LOC typed, Edit ▸ Undo
  await page.eval(() => window.SilinxApp.openPinPlanner('top'));
  await page.waitFor(() => !!document.querySelector('.doc:not([hidden]) .pin-planner input'), [], { what: 'pin planner' });
  const P = '.doc:not([hidden]) .pin-planner';
  const loc = () => page.eval((p) => document.querySelector(`${p} input`).value, P);
  const was = await loc();
  await page.fill(`${P} input`, 'P11');
  await page.eval((p) => document.querySelector(`${p} input`).dispatchEvent(new Event('change', { bubbles: true })), P);
  await page.waitFor((p) => document.querySelector(`${p} input`).value === 'P11', [P]);
  await page.menu('Edit', 'Undo');
  await page.waitFor((p, w) => document.querySelector(`${p} input`).value === w, [P, was], { what: 'pin planner undo' });
  await page.menu('Edit', 'Redo');
  await page.waitFor((p) => document.querySelector(`${p} input`).value === 'P11', [P], { what: 'pin planner redo' });
});

uiTest('a schematic alone in the project (#177) gets its HDL file when the project is opened (#207): in the hierarchy with both views, Set as Top Module, Undo', E, async (page) => {
  const { newDoc, normalizeDoc, symbolPins } = await import('../../core/schdoc.js');
  const { viewHdl } = await import('../../core/view-hdl.js');
  const doc = newDoc('gate', 'vhdl');
  const s = { id: 'S1', type: 'and2', x: 300, y: 100, rot: 0, mirror: false, name: 'U1', params: {} };
  doc.symbols.push(s);
  const pins = symbolPins(normalizeDoc({ ...doc }).symbols[0], {});
  pins.forEach((p, i) => {
    const dir = p.name === 'O' ? 'out' : 'in', at = { x: p.x + (dir === 'in' ? -60 : 60), y: p.y };
    doc.ports.push({ id: `P${i + 1}`, name: { I0: 'a', I1: 'b', O: 'y' }[p.name], dir, width: 1, x: at.x, y: at.y });
    doc.wires.push({ id: `W${i + 1}`, points: [at, { x: p.x, y: p.y }] });
  });
  await makeProject(env, { name: 'SchTop', files: { 'xc3s250e/src/gate.sch.json': JSON.stringify(doc) }, top: '' });
  await page.openProject('SchTop');
  await page.waitConsole(/src\/gate\.vhd generated from xc3s250e\/src\/gate\.sch\.json \(every source has its HDL\)/);
  // the hierarchy: the module gate, drawn (its schematic's icon, the file in brackets), its HDL and schematic badges
  await page.waitFor(() => [...document.querySelectorAll('#hier .row')].some((r) => r.querySelector('.lbl')?.textContent === 'gate' && /gate\.sch\.json/.test(r.textContent + r.title) && r.querySelectorAll('.badge').length === 2), [], { what: 'gate, a module of the project' });
  assert.equal(JSON.parse(await readWs(env, 'SchTop', 'xc3s250e/src/gate.sch.json')).generatedFile, 'xc3s250e/src/gate.vhd');
  assert.equal(readStamp(await readWs(env, 'SchTop', 'xc3s250e/src/gate.vhd')).body, viewHdl('xc3s250e/src/gate.sch.json', JSON.stringify(doc)).text);
  await page.treeRow('#hier', 'gate', { right: true, exact: true });
  const items = await page.eval(() => [...document.querySelectorAll('body > .menu-popup .mi .lbl')].map((e) => e.textContent));
  assert.ok(items.includes('Set as Top Module'), items.join(' | '));
  await page.click('body > .menu-popup .mi', { text: 'Set as Top Module' });
  await page.waitFor(() => window.Silinx.project.top === 'gate', [], { what: 'gate is the top', timeout: 15000 });
  await page.waitConsole(/Top-level module set to 'gate'\./);
  // it simulates and elaborates as its HDL file
  assert.ok(await page.eval(() => window.Silinx.modules.some((m) => m.name === 'gate' && m.file === 'xc3s250e/src/gate.vhd')));
  // one Undo: no top
  await page.menu('Edit', 'Undo Set as Top Module');
  await page.waitFor(() => !window.Silinx.project.top, [], { what: 'undone' });
  // the Project menu does it too, for the schematic selected in the hierarchy
  await page.treeRow('#hier', 'gate', { exact: true });
  await page.menu('Project', 'Set as Top Module');
  await page.waitFor(() => window.Silinx.project.top === 'gate', [], { what: 'top from the Project menu', timeout: 15000 });
});

// #9289: Rename Folder… of its case alone (src → SRC) from the Files page, then the toolbar's Undo and Redo: the Redo
// deleted the folder and its files, not in the .trash, on a disk that takes both names for one
uiTest('#9289 Rename Folder… changing only the case, Undo, Redo, Undo: the files stay on the disk and in the project', E, async (page) => {
  await makeProject(env, { name: 'UndoCase', files: { 'xc3s250e/src/top.vhd': TOP, 'xc3s250e/src/inv.vhd': INV }, top: 'top' });
  await page.openProject('UndoCase');
  await page.eval(async () => (await import('/js/app.js')).showLeftPage('files'));
  await page.waitFor(() => !!document.querySelector('#files-page tr[data-folder="xc3s250e/src"]'), [], { what: 'the Files page' });
  const names = async () => (await fs.readdir(path.join(env.server.workspace, 'UndoCase', 'xc3s250e'))).filter((f) => f.toLowerCase() === 'src');
  const at = async (dir, what) => {
    await page.waitFor((d) => window.Silinx.project.files.some((f) => f.path === `xc3s250e/${d}/inv.vhd`) && !!document.querySelector(`#files-page tr[data-file="xc3s250e/${d}/top.vhd"]`), [dir], { what });
    assert.deepEqual(await names(), [dir], what);
    assert.equal(readStamp(await readWs(env, 'UndoCase', `xc3s250e/${dir}/inv.vhd`)).body, INV, what);
    assert.equal(readStamp(await readWs(env, 'UndoCase', `xc3s250e/${dir}/top.vhd`)).body, TOP, what);
  };
  await page.rightClick('#files-page tr[data-folder="xc3s250e/src"]');
  await page.click('body > .menu-popup .mi', { text: 'Rename Folder…' });
  await page.waitDialog('Rename Folder');
  await page.fill('.dlg-overlay input[type=text]', 'xc3s250e/SRC', { index: 0 });
  await page.dialogButton('OK');
  await page.waitNoDialog();
  await at('SRC', 'renamed');
  await page.menu('Edit', 'Undo Rename Folder');
  await at('src', 'undone');
  await page.menu('Edit', 'Redo Rename Folder');
  await at('SRC', 'redone');
  await page.menu('Edit', 'Undo Rename Folder');
  await at('src', 'undone again');
  const lines = await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent.trim()));
  assert.deepEqual(lines.filter((l) => /^(WARNING|ERROR)/.test(l)), []);
});
