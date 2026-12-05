// UI (#6281): the Files and Libraries pages, web/js/files-page.js, moved from web/js/app.js as they were (a split under
// code-size's 1000 lines). app.js still exports every name it did (the moved ones the same functions); the Files page
// lists the project's files by path, each folder a row of its own; moveFolder (Rename Folder…'s) moves a folder's
// files; dropFolder (Delete Folder…'s) takes it out; the Libraries page lists the modules. No warnings. Both interfaces.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
// (its files in the device's folder, as the product's: #7013, #7200)
process.env.SILINX_DEVICE_FOLDERS = '1';
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const A = 'library ieee; use ieee.std_logic_1164.all;\nentity a is port (x : in std_logic; y : out std_logic); end a;\narchitecture r of a is begin y <= x; end r;\n';
const B = 'module b(input x, output y); assign y = ~x; endmodule\n';
// (web/js/app.js's exports before the split, 2026-11-29)
const NAMES = ['S', 'activateDoc', 'addToProject', 'app', 'canCopyAny', 'canDeleteAny', 'canPasteAny', 'closeAllDocs', 'closeDoc', 'closeDocByPath', 'compileProject',
  'copyAny', 'cutAny', 'deleteAny', 'docEditor', 'dropFolder', 'findDoc', 'fixMissingTops', 'flushDoc', 'hdlInProject', 'history', 'instancesOf', 'moduleInfo',
  'moveFolder', 'openDoc', 'openFile', 'openFpgaView', 'openImpact', 'openPinPlanner', 'openSummary', 'pasteAny', 'projectBoard', 'projectRedo', 'projectUndo',
  'redoAny', 'redoesProject', 'refreshSummary', 'renderFilesPage', 'renderLibsPage', 'restoreViewState', 'saveViewState', 'setDirty', 'setView', 'showLeftPage',
  'syncFpgaView', 'undoAny', 'undoesProject', 'viewRoots', 'withPrimitives'];
const rows = (page) => page.eval(() => [...document.querySelectorAll('#files-page tr')].slice(1).map((tr) => tr.dataset.folder ? `${tr.dataset.folder}/` : tr.dataset.file));

uiTest('#6281 the Files and Libraries pages, their own module: app.js\'s names as before; the files and folders listed, a folder moved and dropped; the modules', E, async (page) => {
  const names = await page.eval(async () => {
    const app = await import('/js/app.js'), own = await import('/js/files-page.js');
    return { all: Object.keys(app).sort(), same: ['renderFilesPage', 'moveFolder', 'dropFolder', 'renderLibsPage'].map((n) => app[n] === own[n] && typeof own[n] === 'function') };
  });
  assert.deepEqual(NAMES.filter((n) => !names.all.includes(n)), []);
  assert.deepEqual(names.same, [true, true, true, true]);
  await makeProject(env, { name: 'FilesPg', top: 'a', files: { 'xc3s250e/src/a.vhd': A, 'xc3s250e/src/lib/b.v': B } });
  await page.openProject('FilesPg');
  await page.waitFor(() => window.SilinxApp.S.project?.name === 'FilesPg' && window.SilinxApp.S.modules?.length, [], { what: 'the project' });
  await page.eval(async () => (await import('/js/app.js')).showLeftPage('files'));
  await page.waitFor(() => document.querySelectorAll('#files-page tr[data-file]').length >= 2, [], { what: 'the Files page' });
  assert.deepEqual((await rows(page)).filter((r) => /^xc3s250e\/src/.test(r)), ['xc3s250e/src/', 'xc3s250e/src/a.vhd', 'xc3s250e/src/lib/', 'xc3s250e/src/lib/b.v']);
  // (Rename Folder…'s move: its files at their new paths)
  assert.equal(await page.eval(async () => (await import('/js/app.js')).moveFolder('xc3s250e/src/lib', 'xc3s250e/rtl')), true);
  await page.waitFor(() => !!document.querySelector('#files-page tr[data-file="xc3s250e/rtl/b.v"]'), [], { what: 'moved' });
  assert.deepEqual((await rows(page)).filter((r) => /^xc3s250e\/(src|rtl)/.test(r)), ['xc3s250e/rtl/', 'xc3s250e/rtl/b.v', 'xc3s250e/src/', 'xc3s250e/src/a.vhd']);
  // (Delete Folder…'s drop: out of the project)
  await page.eval(async () => (await import('/js/app.js')).dropFolder('xc3s250e/rtl'));
  await page.waitFor(() => !document.querySelector('#files-page tr[data-folder="xc3s250e/rtl"]'), [], { what: 'dropped' });
  // (the Libraries page: work and its module)
  await page.eval(async () => (await import('/js/app.js')).showLeftPage('libs'));
  await page.waitFor(() => /\ba\b/.test(document.querySelector('#libs-page')?.textContent || ''), [], { what: 'the Libraries page' });
  assert.match(await page.eval(() => document.querySelector('#libs-page').textContent), /work/);
  const lines = await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent.trim()));
  assert.ok(lines.includes('Folder xc3s250e/src/lib renamed to xc3s250e/rtl.'), lines.join('\n'));
  assert.ok(lines.some((l) => /^Folder xc3s250e\/rtl deleted \(1 file\(s\)/.test(l)), lines.join('\n'));
  assert.deepEqual(lines.filter((l) => /^(WARNING|ERROR)/.test(l)), []);
});
