// UI: the Files page.
// #1215: a file deleted from its menu: a file of the project by Remove and Delete Files… (its menu's two removals, no
// Delete File…, #7399), a file not in the project by Delete File…: asked first (Cancel keeps it), its editor closed, out
// of the project (the UCF: no constraints file), moved to the workspace's .trash (#3364), said in the console, Undo
// writing it back; in Portuguese.
// #1214: Tasks ▸ Design ▸ Files has Add to Project… (the folder's files not in the project, chosen and added) and
// Add Copy to Project… (Import Source, #1501) above the list. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
// (its files in the device's folder, as the product's: #7013, #7200)
process.env.SILINX_DEVICE_FOLDERS = '1';
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const DEV = { commit: 'abc1234', date: '2026-10-24 12:00' };

const A = 'library ieee; use ieee.std_logic_1164.all;\nentity a is port (x : in std_logic; y : out std_logic); end a;\narchitecture r of a is begin y <= x; end r;\n';
const B = 'module b(input x, output y); assign y = ~x; endmodule\n';
const onDisk = (pj, f) => fs.access(path.join(env.server.workspace, pj, f)).then(() => true, () => false);
const warnings = (page) => page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text);
async function fileMenu(page, file, item) {
  const i = await page.waitFor((f) => { const k = [...document.querySelectorAll('#files-page tr')].findIndex((tr) => tr.dataset.file === f); return k >= 0 ? k + 1 : 0; }, [file], { what: file }).then((k) => k - 1);
  await page.rightClick('#files-page tr', { index: i });
  await page.waitForSelector('body > .menu-popup');
  const items = await page.eval(() => [...document.querySelectorAll('body > .menu-popup .mi')].map((m) => m.textContent.trim()));
  if (item) await page.click('body > .menu-popup .mi', { text: item });
  return items;
}

const inTrash = async (pj, f) => {
  const dirs = (await fs.readdir(path.join(env.server.workspace, '.trash')).catch(() => [])).filter((d) => d.startsWith(`${pj}-`));
  for (const d of dirs) if (await fs.access(path.join(env.server.workspace, '.trash', d, f)).then(() => true, () => false)) return `.trash/${d}/${f}`;
  return null;
};

uiTest('#1215 #7399 Files: Remove and Delete Files… (a file of the project) and Delete File… (one not in it) move a file to the workspace\'s .trash (#3364); asked first; in Portuguese', E, async (page) => {
  await makeProject(env, { name: 'DelPj', top: 'a', files: { 'xc3s250e/src/a.vhd': A, 'xc3s250e/src/b.v': B, 'xc3s250e/constraints/top.ucf': 'NET "x" LOC = "P11";\n' } });
  await page.openProject('DelPj');
  await page.eval(() => window.SilinxApp.openFile('xc3s250e/src/b.v'));
  await page.leftTab('files');
  // in the project: its two removals in its menu, Remove from Project and Remove and Delete Files…, no Delete File… (#7399)
  const own = await fileMenu(page, 'xc3s250e/src/b.v');
  assert.ok(own.includes('Remove from Project') && own.includes('Remove and Delete Files…') && !own.includes('Delete File…'), own.join(' | '));
  await page.eval(() => document.querySelector('body > .menu-popup')?.remove());
  // Cancel: kept
  await fileMenu(page, 'xc3s250e/src/b.v', 'Remove and Delete Files…');
  assert.equal(await page.waitDialog('Remove Source'), 'Remove Source');
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .msg-text').textContent), "Remove 'xc3s250e/src/b.v' from the project?\nRemove and Delete File moves it to the workspace's .trash folder (Undo writes it back).");
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  assert.ok(await onDisk('DelPj', 'xc3s250e/src/b.v'));
  // confirmed: its editor closed, out of the project, gone from the disk
  await fileMenu(page, 'xc3s250e/src/b.v', 'Remove and Delete Files…');
  await page.waitDialog('Remove Source');
  await page.dialogButton('Remove and Delete File');
  await page.waitFor(() => !window.Silinx.project.files.some((f) => f.path === 'xc3s250e/src/b.v') && !document.querySelector('#files-page tr[data-file="xc3s250e/src/b.v"]'), [], { what: 'deleted' });
  assert.equal(await onDisk('DelPj', 'xc3s250e/src/b.v'), false);
  assert.equal(await page.eval(() => window.SilinxApp.S.docs.some((d) => d.path === 'xc3s250e/src/b.v')), false, 'its editor closed');
  const at = await inTrash('DelPj', 'xc3s250e/src/b.v');
  assert.match(at, /^\.trash\/DelPj-\d+\/xc3s250e\/src\/b\.v$/);
  assert.equal(await fs.readFile(path.join(env.server.workspace, at), 'utf8'), B);
  const line = "Removed xc3s250e/src/b.v from the project and deleted it (moved to the workspace's .trash folder).";
  await page.waitFor((m) => window.__console().includes(m), [line], { what: line });
  // Undo: written back, in the project again
  await page.menu('Edit', 'Undo Remove and Delete Files');
  await page.waitFor(() => window.Silinx.project.files.some((f) => f.path === 'xc3s250e/src/b.v'), [], { what: 'b.v back' });
  assert.equal(await fs.readFile(path.join(env.server.workspace, 'DelPj', 'xc3s250e/src/b.v'), 'utf8'), B);
  // the UCF: no constraints file any more
  await fileMenu(page, 'xc3s250e/constraints/top.ucf', 'Remove and Delete Files…');
  await page.waitDialog('Remove Source');
  await page.dialogButton('Remove and Delete File');
  await page.waitFor(() => !document.querySelector('#files-page tr[data-file="xc3s250e/constraints/top.ucf"]'), [], { what: 'the UCF deleted' });
  assert.ok(!(await page.eval(() => window.Silinx.project.constraints)), await page.eval(() => JSON.stringify(window.Silinx.project.constraints)));
  assert.equal(await onDisk('DelPj', 'xc3s250e/constraints/top.ucf'), false);
  // not in the project (removed from it first): Delete File… too
  await fileMenu(page, 'xc3s250e/src/a.vhd', 'Remove from Project');
  await page.waitFor(() => document.querySelector('#files-page tr[data-file="xc3s250e/src/a.vhd"] td:nth-child(2)')?.textContent === 'Not in project', [], { what: 'not in the project' });
  assert.equal(await page.dialogCount(), 0, 'no question (#7399)');
  assert.deepEqual(await fileMenu(page, 'xc3s250e/src/a.vhd'), ['Add to Project', 'Open', 'Delete File…', 'Add Copy to Project…']);   // (the Files page's Add Copy to Project…, #5939)
  await page.eval(() => document.querySelector('body > .menu-popup')?.remove());
  // in Portuguese: the question
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await fileMenu(page, 'xc3s250e/src/a.vhd', 'Apagar Ficheiro…');
  assert.equal(await page.waitDialog('Apagar Ficheiro'), 'Apagar Ficheiro');
  assert.match(await page.eval(() => document.querySelector('.dlg-overlay').textContent), /Apagar 'xc3s250e\/src\/a\.vhd'\?\s*\(É movido para a pasta \.trash da área de trabalho, de onde o pode repor\. Remover do Projeto mantém o ficheiro na pasta do projeto\.\)/);
  await page.dialogButton('Sim');
  await page.waitFor(() => !document.querySelector('#files-page tr[data-file="xc3s250e/src/a.vhd"]'), [], { what: 'deleted' });
  assert.equal(await onDisk('DelPj', 'xc3s250e/src/a.vhd'), false);
  assert.ok(await inTrash('DelPj', 'xc3s250e/src/a.vhd'));
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(warnings(page), []);
});

// #1214, #5939: the Files page's Add to Project… (the folder's files not in the project) and Add Copy to Project… in its
// files' and folders' menus (a bar above the list before #5939)
uiTest('#1214 #5939 Files: Add to Project… and Add Copy to Project… in a file\'s and a folder\'s menu, no bar; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'AddPj', top: 'a', files: { 'xc3s250e/src/a.vhd': A, 'xc3s250e/src/b.v': B } });
  await page.setViewport(1366, 768);
  await page.openProject('AddPj');
  await page.leftTab('files');
  await page.waitFor(() => !!document.querySelector('#files-page tr[data-file="xc3s250e/src/a.vhd"]'), [], { what: 'the Files page' });
  assert.equal(await page.eval(() => document.getElementById('task-files-bar')), null);
  const IMPORT = 'Add Copy to Project';   // (its own title since Add Source, #6417)
  // a file's menu: its own items, then Add to Project… and Add Copy to Project…
  const items = await fileMenu(page, 'xc3s250e/src/a.vhd');
  await page.closeMenus();
  assert.deepEqual(items.slice(-2), ['Add to Project…', 'Add Copy to Project…']);
  // a folder's
  await page.rightClick('#files-page tr.folder-row');
  assert.deepEqual(await page.waitFor(() => { const m = [...document.querySelectorAll('body > .menu-popup .mi')].map((i) => i.textContent.trim()); return m.length ? m : null; }, [], { what: 'the folder\'s menu' }),
    ['Rename Folder…', 'Delete Folder…', 'Add to Project…', 'Add Copy to Project…']);
  await page.closeMenus();
  // every file in the project: said so
  await fileMenu(page, 'xc3s250e/src/a.vhd', 'Add to Project…');
  // (in the console, no box, #4747)
  await page.waitConsole(/^INFO: Add to Project: Every file of the project folder is in the project\.$/m);
  assert.equal(await page.dialogCount(), 0);
  // a file removed from the project: its menu its own Add to Project, no Add to Project… (Add Copy to Project… kept)
  await fileMenu(page, 'xc3s250e/src/b.v', 'Remove from Project');
  await page.waitFor(() => document.querySelector('#files-page tr[data-file="xc3s250e/src/b.v"] td:nth-child(2)')?.textContent === 'Not in project', [], { what: 'removed' });
  assert.equal(await page.dialogCount(), 0, 'no question (#7399)');
  const free = await fileMenu(page, 'xc3s250e/src/b.v');
  await page.closeMenus();
  assert.ok(free.includes('Add to Project') && !free.includes('Add to Project…') && free.at(-1) === 'Add Copy to Project…', free.join(' | '));
  // another file's Add to Project…: the folder's files not in the project, chosen and added
  await fileMenu(page, 'xc3s250e/src/a.vhd', 'Add to Project…');
  await page.waitDialog('Add to Project');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg-overlay .add-free-list label')].map((l) => l.textContent.trim())), ['xc3s250e/src/b.v']);
  await page.click('.dlg-overlay .add-free-list input');
  await page.dialogButton('OK');
  await page.waitFor(() => window.Silinx.project.files.some((f) => f.path === 'xc3s250e/src/b.v'), [], { what: 'added' });
  await page.waitConsole(/src\/b\.v added to the project\./);
  // Add Copy to Project…: its files' dialog (#1501, #6417)
  await fileMenu(page, 'xc3s250e/src/a.vhd', 'Add Copy to Project…');
  assert.equal(await page.waitDialog(IMPORT), IMPORT);
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    const pt = await fileMenu(page, 'xc3s250e/src/a.vhd');
    await page.closeMenus();
    assert.deepEqual(pt.slice(-2), ['Acrescentar ao Projeto…', 'Acrescentar Cópia ao Projeto…']);
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  assert.deepEqual(warnings(page), []);
}, { build: DEV });
