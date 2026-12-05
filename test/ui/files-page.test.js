// UI (#6281): the Files page, web/js/files-page.js, moved from web/js/app.js as it was (a split under code-size's 1000
// lines). app.js still exports every name it did (the moved ones the same functions; but renderLibsPage, the Libraries
// page removed, #7387); the Files page lists the project's files by path, each folder a row of its own; moveFolder
// (Rename Folder…'s) moves a folder's files; dropFolder (Delete Folder…'s) takes it out. No Libraries tab nor page, in
// English and in Portuguese (#7387). No warnings.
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
// (web/js/app.js's exports before the split, 2026-11-29; but renderLibsPage, #7387)
const NAMES = ['S', 'activateDoc', 'addToProject', 'app', 'canCopyAny', 'canDeleteAny', 'canPasteAny', 'closeAllDocs', 'closeDoc', 'closeDocByPath', 'compileProject',
  'copyAny', 'cutAny', 'deleteAny', 'docEditor', 'dropFolder', 'findDoc', 'fixMissingTops', 'flushDoc', 'hdlInProject', 'history', 'instancesOf', 'moduleInfo',
  'moveFolder', 'openDoc', 'openFile', 'openFpgaView', 'openImpact', 'openPinPlanner', 'openSummary', 'pasteAny', 'projectBoard', 'projectRedo', 'projectUndo',
  'redoAny', 'redoesProject', 'refreshSummary', 'renderFilesPage', 'restoreViewState', 'saveViewState', 'setDirty', 'setView', 'showLeftPage',
  'syncFpgaView', 'undoAny', 'undoesProject', 'viewRoots', 'withPrimitives'];
const rows = (page) => page.eval(() => [...document.querySelectorAll('#files-page tr')].slice(1).map((tr) => tr.dataset.folder ? `${tr.dataset.folder}/` : tr.dataset.file));

uiTest('#6281 the Files page, its own module: app.js\'s names as before; the files and folders listed, a folder moved and dropped', E, async (page) => {
  const names = await page.eval(async () => {
    const app = await import('/js/app.js'), own = await import('/js/files-page.js');
    return { all: Object.keys(app).sort(), same: ['renderFilesPage', 'moveFolder', 'dropFolder'].map((n) => app[n] === own[n] && typeof own[n] === 'function') };
  });
  assert.deepEqual(NAMES.filter((n) => !names.all.includes(n)), []);
  assert.deepEqual(names.same, [true, true, true]);
  assert.equal('renderLibsPage' in names.all, false);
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
  const lines = await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent.trim()));
  assert.ok(lines.includes('Folder xc3s250e/src/lib renamed to xc3s250e/rtl.'), lines.join('\n'));
  assert.ok(lines.some((l) => /^Folder xc3s250e\/rtl deleted \(1 file\(s\)/.test(l)), lines.join('\n'));
  assert.deepEqual(lines.filter((l) => /^(WARNING|ERROR)/.test(l)), []);
});

// (#7387) the Libraries pane removed: no tab of the side panel's row, no page, in English and in Portuguese; the Design
// pane lists the modules
uiTest('#7387 no Libraries tab nor page in the side panel, in English and in Portuguese', E, async (page) => {
  await makeProject(env, { name: 'NoLibs', top: 'a', files: { 'xc3s250e/src/a.vhd': A } });
  await page.openProject('NoLibs');
  await page.waitFor(() => window.SilinxApp.S.project?.name === 'NoLibs' && window.SilinxApp.S.modules?.length, [], { what: 'the project' });
  const side = () => page.eval(() => ({
    tabs: [...document.querySelectorAll('#left-tabs .tab[data-page]')].map((t) => t.dataset.page).filter((p) => !['procs', 'emu'].includes(p)),
    labels: [...document.querySelectorAll('#left-tabs .tab .tab-lbl')].map((l) => l.textContent),
    pages: [...document.querySelectorAll('.left-page')].map((p) => p.dataset.page),
    libs: !!document.querySelector('#libs-page'),
    hier: [...document.querySelectorAll('#hier .lbl')].map((l) => l.textContent) }));
  const en = await side();
  assert.deepEqual(en.tabs, ['start', 'design', 'files', 'collab', 'teaching']);
  assert.equal(en.pages.includes('libraries'), false);
  assert.equal(en.libs, false);
  assert.equal(en.labels.includes('Libraries'), false);
  assert.ok(en.hier.includes('a'), en.hier.join());
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    const pt = await side();
    assert.deepEqual(pt.tabs, en.tabs);
    assert.equal(pt.labels.includes('Bibliotecas'), false);
    assert.ok(pt.labels.includes('Ficheiros'), pt.labels.join());
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  const lines = await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent.trim()));
  assert.deepEqual(lines.filter((l) => /^(WARNING|ERROR)/.test(l)), []);
});
