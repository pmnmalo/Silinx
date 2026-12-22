// UI: an editor of a shared project changes its sources (#4418), the owner and an editor in one test, in both
// interfaces: the editor's New Source… (a module), Rename… (a module, its file following it), Remove from Project and
// Remove and Delete Files (one Remove's question, #7625), each written by the owner's page to the disk and into its project (the Design pane's files), the
// project untrusted by the first; the owner's Add to Project seen at the editor's. The exact console lines; no warnings
// but those asserted.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';
import { pickSourceType, waitNewSourcePage } from './new-source-helpers.js';
import { followRoom } from '../../core/collab-client.js';
import { parseFollowLink, relayUrl } from '../../core/collab-link.js';
import { putFile, dropFile } from '../../core/collab-doc.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const TOP = 'library ieee;\nuse ieee.std_logic_1164.all;\n\nentity top is\n  port (a : in std_logic; y : out std_logic);\nend top;\n\narchitecture rtl of top is\nbegin\n  y <= not a;\nend rtl;\n';
const PASS = 'library ieee;\nuse ieee.std_logic_1164.all;\n\nentity pass1 is\n  port (a : in std_logic; y : out std_logic);\nend pass1;\n\narchitecture rtl of pass1 is\nbegin\n  y <= a;\nend rtl;\n';
const lines = async (page, re) => (await page.consoleText()).split('\n').map((l) => l.trim()).filter((l) => re.test(l));
const warnings = (page) => lines(page, /^(WARNING|AVISO|ERROR|ERRO)/);
const onDisk = (f) => fs.access(path.join(env.server.workspace, 'Srcs', f)).then(() => true, () => false);
const listed = async (f) => JSON.parse(await readWs(env, 'Srcs', 'silinx.json')).files.some((x) => x.path === f);
const until = async (fn, what, ms = 15000) => { for (const t = Date.now(); !(await fn());) { if (Date.now() - t > ms) throw new Error(`timed out: ${what}`); await new Promise((r) => setTimeout(r, 100)); } };
// a file's menu in the Files pane, once the page has the file in its project (the editor's page catches up with the
// owner's changes asynchronously: its menu is the one of a file outside the project until then); retried while the
// rows are redrawn, and when the right-click fell on another row (the owner's changes, a rename's old file gone, move the
// rows up between the row found and the click: the menu was then the next file's, top.vhd removed instead, #9376)
async function fileMenu(page, file, item) {
  await page.waitFor((f) => window.Silinx.fileTree.includes(f) && window.Silinx.project.files.some((x) => x.path === f), [file], { what: `${file} in the project`, timeout: 15000 });
  for (const t = Date.now(); ;) {
    const row = `#files-page tr[data-file="${file}"]`;
    await page.waitForSelector(row);
    await page.eval(() => addEventListener('contextmenu', (e) => { window.__menuOf = e.target.closest?.('tr')?.dataset.file ?? null; }, { capture: true, once: true }));
    await page.rightClick(row);
    await page.waitForSelector('body > .menu-popup');
    const of = await page.eval(() => window.__menuOf);
    if (of === file && await page.eval((it) => [...document.querySelectorAll('body > .menu-popup .mi')].some((m) => m.textContent.includes(it)), item)) break;
    if (Date.now() - t > 15000) throw new Error(`no ${item} in ${file}'s menu (the last one ${of}'s)`);
    await page.key('Escape');
    await new Promise((r) => setTimeout(r, 200));
  }
  await page.click('body > .menu-popup .mi', { text: item });
}

uiTest('#4418 an editor adds, renames, removes and deletes sources: the owner\'s page writes each to the disk and its project, untrusted; the owner\'s Add to Project at the editor\'s', E, async (page) => {
  await makeProject(env, { name: 'Srcs', top: 'top', files: { 'xc3s250e/src/top.vhd': TOP, 'xc3s250e/src/pass1.vhd': PASS } });
  await page.openProject('Srcs');
  const edit = await page.eval(async () => { const m = await import('/js/collab-share.js'); await m.startSharing('Ana'); return m.editorsLink(); });
  const ep = await env.newPage(env.server.url);
  try {
    await ep.waitFor(() => window.SilinxApp && window.Silinx?.startupChecked, [], { what: 'app boot' });
    await ep.goto(`${new URL(edit).origin}/?f=1${new URL(edit).hash}`);
    await ep.waitDialog('Follow a Shared Project');
    await ep.fill('.dlg-overlay input[data-field=name]', 'Rui');
    await ep.dialogButton('Follow');
    await ep.waitFor(() => window.Silinx?.project?.name === 'Srcs' && window.Silinx.startupChecked, [], { what: 'the project open', timeout: 30000 });
    await page.waitConsole(/^Rui edits your project "Srcs" with you\.$/m);
    // New Source… at the editor's (a module): on the owner's disk, in its project, in the owner's page
    await ep.menu('Project', 'Add Source…');
    await ep.waitDialog('Add Source');
    await pickSourceType(ep, 'Module (HDL)');
    await ep.fill('.dlg-overlay .wiz-main input[type=text]', 'blink');
    await ep.dialogButton('Next >');
    await waitNewSourcePage(ep, 'Define Module');
    await ep.dialogButton('Finish');
    await ep.waitNoDialog();
    await until(async () => await onDisk('xc3s250e/src/blink.vhd') && await listed('xc3s250e/src/blink.vhd'), 'the new source at the owner\'s');
    assert.match(await readWs(env, 'Srcs', 'xc3s250e/src/blink.vhd'), /entity blink is/);
    await page.waitFor(() => window.Silinx.project.files.some((f) => f.path === 'xc3s250e/src/blink.vhd') && window.Silinx.fileTree.includes('xc3s250e/src/blink.vhd'), [], { what: 'the new source in the owner\'s page' });
    assert.deepEqual(await page.eval(() => [window.Silinx.project.trusted, window.Silinx.project.madeBy]), [false, 'editor']);
    const pj = JSON.parse(await readWs(env, 'Srcs', 'silinx.json'));
    assert.deepEqual([pj.name, pj.trusted, pj.madeBy], ['Srcs', false, 'editor']);
    // Rename… of a module at the editor's: its file following it, its text changed
    ep.eval(async () => (await import('/js/rename.js')).renameDialog('xc3s250e/src/pass1.vhd', 'pass1')).catch(() => {});
    await ep.waitDialog('Rename');
    await ep.eval(() => { const i = document.querySelector('.dlg-overlay .form-grid input'); i.value = 'pass2'; i.dispatchEvent(new Event('input')); });
    await ep.dialogButton('Rename');
    await ep.waitNoDialog();
    await until(async () => !(await onDisk('xc3s250e/src/pass1.vhd')) && await onDisk('xc3s250e/src/pass2.vhd') && /entity pass2 is/.test(await readWs(env, 'Srcs', 'xc3s250e/src/pass2.vhd')) && await listed('xc3s250e/src/pass2.vhd') && !(await listed('xc3s250e/src/pass1.vhd')), 'renamed at the owner\'s');
    await page.waitFor(() => window.Silinx.fileTree.includes('xc3s250e/src/pass2.vhd') && !window.Silinx.fileTree.includes('xc3s250e/src/pass1.vhd'), [], { what: 'renamed in the owner\'s page' });
    // Remove from Project at the editor's: out of the owner's project, the file kept
    await ep.leftTab('files');
    await fileMenu(ep, 'xc3s250e/src/pass2.vhd', 'Remove');
    await ep.waitDialog('Remove Source');
    assert.match(await ep.eval(() => document.querySelector('.dlg-overlay .msg-text').textContent), /pass2\.vhd/);
    await ep.dialogButton('Remove from Project');   // (one Remove, its question, #7625)
    await until(async () => !(await listed('xc3s250e/src/pass2.vhd')), 'removed from the owner\'s project');
    assert.ok(await onDisk('xc3s250e/src/pass2.vhd'), 'the file kept');
    // the owner's Add to Project: at the editor's
    await page.eval(async () => (await import('/js/app.js')).addToProject('xc3s250e/src/pass2.vhd'));
    await ep.waitFor(() => window.Silinx.project.files.some((f) => f.path === 'xc3s250e/src/pass2.vhd'), [], { what: 'added back at the editor\'s', timeout: 15000 });
    // Remove, Remove and Delete File at the editor's: off the owner's disk (into the .trash) and its project
    await fileMenu(ep, 'xc3s250e/src/blink.vhd', 'Remove');
    await ep.waitDialog('Remove Source');
    assert.match(await ep.eval(() => document.querySelector('.dlg-overlay .msg-text').textContent), /blink\.vhd/);
    await ep.dialogButton('Remove and Delete File');
    await until(async () => !(await onDisk('xc3s250e/src/blink.vhd')) && !(await listed('xc3s250e/src/blink.vhd')), 'deleted at the owner\'s');
    await page.waitFor(() => !window.Silinx.fileTree.includes('xc3s250e/src/blink.vhd'), [], { what: 'deleted in the owner\'s page' });
    await ep.waitConsole(/^Removed xc3s250e\/src\/blink\.vhd from the project and deleted it \(moved to the workspace's \.trash folder\)\.$/m);
    const trash = (await fs.readdir(path.join(env.server.workspace, '.trash')).catch(() => [])).filter((d) => d.startsWith('Srcs-'));
    assert.ok((await Promise.all(trash.map((d) => fs.access(path.join(env.server.workspace, '.trash', d, 'xc3s250e/src/blink.vhd')).then(() => true, () => false)))).includes(true), 'in the .trash');
    // the owner's console: each change said, by an editor; no warnings but the project untrusted, on either side (the
    // deletion's line waited for: it may come after the file is gone from the disk and the tree, #8584)
    await page.waitConsole(/^Changed by an editor: xc3s250e\/src\/blink\.vhd \(deleted\)\.$/m);
    const changed = await lines(page, /^Changed by an editor: /);
    assert.ok(changed.includes('Changed by an editor: xc3s250e/src/blink.vhd (created).'), changed.join('\n'));
    assert.ok(changed.includes('Changed by an editor: xc3s250e/src/blink.vhd (deleted).'), changed.join('\n'));
    assert.ok(changed.every((l) => /^Changed by an editor: ((silinx\.json|xc3s250e\/src\/(blink|pass1|pass2)\.vhd( \((created|deleted)\))?)(, |\.$))+$/.test(l)), changed.join('\n'));
    assert.deepEqual(await warnings(ep), []);
    assert.deepEqual(await warnings(page), ['WARNING: Project "Srcs" was changed by an editor of its shared link: it is edited, checked, simulated and implemented with the Silinx toolchain; AMD Vivado, Intel Quartus Prime and programming a board or a PROM run only once you trust it. Trust Project']);
    assert.deepEqual(ep.errors, []);
  } finally { await ep.close(); await page.eval(async () => (await import('/js/collab-share.js')).stopSharing()); }
});

uiTest('#9515 only a shared file is deleted by an editor: the owner\'s page keeps one of the folder that is not shared, and says so, in English and in Portuguese', E, async (page) => {
  const BIG = '-- a line\n'.repeat(200_000), P1 = 'xc3s250e/src/pass1.vhd';
  const kept = (f) => fs.access(path.join(env.server.workspace, 'Kept', f)).then(() => true, () => false);
  await makeProject(env, { name: 'Kept', top: 'top', files: { 'xc3s250e/src/top.vhd': TOP, [P1]: PASS } });
  await fs.writeFile(path.join(env.server.workspace, 'Kept', 'big.txt'), BIG);
  await page.openProject('Kept');
  const l = parseFollowLink(await page.eval(async () => { const m = await import('/js/collab-share.js'); await m.startSharing('Ana'); return m.editorsLink(); }));
  const f = await followRoom({ url: relayUrl(l.base, 'follow'), room: l.room, key: l.key, owner: l.owner ?? null, sign: l.sign, user: { name: 'Rui' }, WebSocket: globalThis.WebSocket });
  try {
    await f.ready;
    await until(() => f.listed, 'listed');
    f.doc.transact(() => { putFile(f.doc, 'big.txt', 'k'); dropFile(f.doc, 'big.txt'); });
    dropFile(f.doc, P1);
    await until(async () => !(await kept(P1)), 'the shared one deleted');
    assert.equal(await kept('big.txt') && await readWs(env, 'Kept', 'big.txt') === BIG, true, 'kept as it was');
    await page.waitConsole(/^WARNING: big\.txt: an editor's deletion undone: the file is not shared\.$/m);
    await page.waitConsole(/^Changed by an editor: xc3s250e\/src\/pass1\.vhd \(deleted\)\.$/m);
    assert.deepEqual(await warnings(page), ['WARNING: big.txt: an editor\'s deletion undone: the file is not shared.']);
    const pt = await page.eval(async (line) => { const m = await import('/js/i18n.js'); await m.lateDictionaries; m.setLanguage('pt'); const r = m.t(line); m.setLanguage('en'); return r; }, 'big.txt: an editor\'s deletion undone: the file is not shared.');
    assert.equal(pt, 'big.txt: a eliminação feita por um editor foi anulada: o ficheiro não é partilhado.');
  } finally { await f.close(); await page.eval(async () => (await import('/js/collab-share.js')).stopSharing()); }
});
