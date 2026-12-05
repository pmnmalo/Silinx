// UI: the project's versions in the Design pane (#6529), the Silinx interface: the project's row's Save Version… and
// Versions…; a source's row's Versions… (a module's; a constraints file's, on the Files page), its file's history: the versions that changed
// it, newest first, each with what it did to it, Open (read only), Compare (with now) and Restore (that file alone,
// said in the console); a file no version has; in Portuguese, the menus, the dialog and the console's line. The exact
// console lines; no warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';

let env;
// (its files in the device's folder, as the product's: #7013, #7200)
process.env.SILINX_DEVICE_FOLDERS = '1';

before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const A = 'library ieee;\nuse ieee.std_logic_1164.all;\n\nentity a is\n  port (x : in std_logic; y : out std_logic);\nend a;\n\narchitecture rtl of a is\nbegin\n  y <= x;\nend rtl;\n';
const A2 = A.replace('y <= x;', 'y <= not x;');
const UCF = 'NET "x" LOC = "P11";\n';
const warnings = async (page) => (await page.consoleText()).split('\n').filter((l) => /^(WARNING|ERROR|AVISO|ERRO)\b/.test(l));
// a popup menu's item clicked by its label
async function popupItem(page, label) {
  const idx = await page.waitFor((l) => { const i = [...document.querySelectorAll('body > .menu-popup > .mi')].findIndex((r) => r.querySelector('.lbl')?.textContent === l); return i + 1; }, [label], { what: `menu item ${label}` }) - 1;
  await page.click('body > .menu-popup > .mi', { index: idx });
}
const menuItems = (page) => page.waitFor(() => { const m = [...document.querySelectorAll('body > .menu-popup > .mi .lbl')]; return m.length ? m.map((x) => x.textContent) : null; }, [], { what: 'the menu' });
const closeMenu = (page) => page.eval(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
// a row's menu: the project's, a module's, a file's
const rowMenu = async (page, label) => { await page.leftTab('design'); await page.treeRow('#hier', label, { exact: true, right: true }); };
// the file's Versions… dialog's rows: [number, author, made, name, what it did, its links] (its time left out)
const rows = (page) => page.waitFor(() => { const r = [...document.querySelectorAll('.dlg-overlay table.file-versions tbody tr')]; return r.length ? r.map((t) => [...t.cells].filter((_, i) => i !== 1).map((c) => c.textContent.replace(/\s+/g, ' ').trim()).join(' | ')) : null; }, [], { what: 'the file\'s versions' });
const heads = (page) => page.eval(() => [...document.querySelectorAll('.dlg-overlay table.file-versions th')].map((t) => t.textContent));
const rowLink = (page, id, cls) => page.waitFor((v, c) => { const a = document.querySelector(`.dlg-overlay table.file-versions tr[data-version="${v}"] a.${c}`); if (!a) return false; a.click(); return true; }, [id, cls], { what: `version ${id}'s ${cls}` });
async function saveVersion(page, label) {
  await popupItem(page, label);
  await page.waitDialog(label === 'Save Version…' ? 'Save Version' : 'Guardar Versão');
  await page.dialogButton('OK');
}
const write = (page, name, path, text) => page.eval(async (n, p, t) => { const { api } = await import('/js/api.js'); await api.writeFile(n, p, t); }, name, path, text);

uiTest('#6529 the Design pane: the project\'s Save Version… and Versions…; a source\'s Versions…: Open, Compare, Restore that file; Portuguese', E, async (page) => {
  const name = 'RowVersions';
  await makeProject(env, { name, top: 'a', files: { 'xc3s250e/src/a.vhd': A, 'xc3s250e/src/pins.ucf': UCF }, constraints: 'xc3s250e/src/pins.ucf' });
  await page.openProject(name);
  // the project's row: Save Version… and Versions… after Share Project…
  await rowMenu(page, name);
  const items = await menuItems(page);
  assert.deepEqual(items.slice(items.indexOf('Share Project…'), items.indexOf('Share Project…') + 3), ['Share Project…', 'Save Version…', 'Versions…']);
  await saveVersion(page, 'Save Version…');
  await page.waitConsole(/^Version 1 of RowVersions saved\.$/m);
  // a.vhd changed, version 2; changed again (now)
  await write(page, name, 'xc3s250e/src/a.vhd', A2);
  await rowMenu(page, name);
  await saveVersion(page, 'Save Version…');
  await page.waitConsole(/^Version 2 of RowVersions saved\.$/m);
  await write(page, name, 'xc3s250e/src/a.vhd', '-- broken\n');
  // the project's Versions…: the dialog of every version
  await rowMenu(page, name);
  await popupItem(page, 'Versions…');
  await page.waitDialog('Versions of RowVersions');
  await page.dialogButton('Close');
  await page.waitNoDialog();
  // the module's row: its file's Versions…, the versions that changed it, newest first
  await rowMenu(page, 'a');
  await popupItem(page, 'Versions…');
  await page.waitDialog('Versions of xc3s250e/src/a.vhd');
  assert.deepEqual(await heads(page), ['Version', 'Time', 'Author', 'Made', 'Name', 'File', '']);
  assert.deepEqual(await rows(page), ['2 |  | saved by hand |  | changed in it | Open Compare Restore', '1 |  | saved by hand |  | added in it | Open Compare Restore']);
  // Open: read only, as version 1 had it
  await rowLink(page, '1', 'version-open');
  await page.waitNoDialog();
  await page.waitFor((t) => window.Silinx.active?.editor?.getValue() === t, [A], { what: 'a.vhd as version 1 had it' });
  assert.equal(await page.eval(() => window.Silinx.active.editor.readOnly()), true);
  // Compare: version 2 against now
  await rowMenu(page, 'a');
  await popupItem(page, 'Versions…');
  await page.waitDialog('Versions of xc3s250e/src/a.vhd');
  await rowLink(page, '2', 'version-compare');
  await page.waitNoDialog();
  await page.waitFor(() => document.querySelector('#tabs .tab.active')?.textContent.includes('a.vhd (compare)') || window.Silinx.active?.title === 'a.vhd (compare)', [], { what: 'the compare document' });
  // Restore: a.vhd as version 2 had it, the project kept first
  await rowMenu(page, 'a');
  await popupItem(page, 'Versions…');
  await page.waitDialog('Versions of xc3s250e/src/a.vhd');
  await rowLink(page, '2', 'version-restore');
  await page.waitConsole(/^Restored xc3s250e\/src\/a\.vhd as version 2 had it: 1 file\(s\) written, 0 removed; the project before it kept as version 3 \(restore it to undo\)\.$/m);
  assert.equal(await readWs(env, name, 'xc3s250e/src/a.vhd'), A2);
  assert.equal(await readWs(env, name, 'xc3s250e/src/pins.ucf'), UCF);
  // the constraints file's row (the Files page's): only version 1 changed it (versions 2 to 4 did not)
  await page.leftTab('files');
  const k = await page.waitFor(() => [...document.querySelectorAll('#files-page tr')].findIndex((tr) => tr.dataset.file === 'xc3s250e/src/pins.ucf') + 1, [], { what: 'pins.ucf' }) - 1;
  await page.rightClick('#files-page tr', { index: k });
  await popupItem(page, 'Versions…');
  await page.waitDialog('Versions of xc3s250e/src/pins.ucf');
  assert.deepEqual(await rows(page), ['1 |  | saved by hand |  | added in it | Open Compare Restore']);
  await page.dialogButton('Close');
  await page.waitNoDialog();
  // in Portuguese: the project's menu, the file's dialog and the restore's line
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await rowMenu(page, name);
    const pt = await menuItems(page);
    assert.ok(pt.includes('Guardar Versão…') && pt.includes('Versões…'), pt.join(', '));
    await closeMenu(page);
    await rowMenu(page, 'a');
    await popupItem(page, 'Versões…');
    await page.waitDialog('Versões de xc3s250e/src/a.vhd');
    assert.deepEqual(await heads(page), ['Versão', 'Hora', 'Autor', 'Feita', 'Nome', 'Ficheiro', '']);
    assert.deepEqual(await rows(page), ['4 |  | versão 2 restaurada |  | alterado nela | Abrir Comparar Restaurar', '3 |  | antes de um restauro |  | alterado nela | Abrir Comparar Restaurar',
      '2 |  | guardada à mão |  | alterado nela | Abrir Comparar Restaurar', '1 |  | guardada à mão |  | acrescentado nela | Abrir Comparar Restaurar']);
    await rowLink(page, '1', 'version-restore');
    await page.waitConsole(/^Restaurado xc3s250e\/src\/a\.vhd como a versão 1 o tinha: 1 ficheiro\(s\) escrito\(s\), 0 removido\(s\); o projeto antes disso guardado como versão 4 \(restaure-a para anular\)\.$/m);
    assert.equal(await readWs(env, name, 'xc3s250e/src/a.vhd'), A);
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(await warnings(page), []);
});

uiTest('#6529 a source no version has: its Versions… says how to keep one; Portuguese', E, async (page) => {
  const name = 'RowNoVersions';
  await makeProject(env, { name, top: 'a', files: { 'xc3s250e/src/a.vhd': A } });
  await page.openProject(name);
  await rowMenu(page, 'a');
  await popupItem(page, 'Versions…');
  await page.waitDialog('Versions of xc3s250e/src/a.vhd');
  const text = () => page.waitFor(() => document.querySelector('.dlg-overlay .dlg-body p, .dlg-overlay p')?.textContent || null, [], { what: 'the dialog\'s text' });
  assert.equal(await text(), 'No version has this file yet: Save Version… on the project\'s row keeps one, and one is kept as you work.');
  await page.dialogButton('Close');
  await page.waitNoDialog();
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await rowMenu(page, 'a');
    await popupItem(page, 'Versões…');
    await page.waitDialog('Versões de xc3s250e/src/a.vhd');
    assert.equal(await text(), 'Ainda nenhuma versão tem este ficheiro: Guardar Versão… na linha do projeto guarda uma, e é guardada uma à medida que trabalha.');
    await page.dialogButton('Fechar');
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(await warnings(page), []);
});
