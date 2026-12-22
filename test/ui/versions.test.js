// UI: a project's versions (#5740, phase 2 of #5743), the local server's edition, in both interfaces: Project ▸ Save
// Version… keeps one with a name (said in the console); Project ▸ Versions… lists them newest first (the number, the
// author, what made it, its name, what it changed), the first one selected; Restore Project puts the one selected back
// (the open editor reads it again), the project as it was kept first, and says how to undo it; Remove from Project keeps
// a version before it; nothing new to keep, said; in Portuguese, the menu, the dialog and the console's line. The exact
// console lines; no warnings, but a damaged versions' index's (#5908), said and repaired.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs, writeWs } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const A = 'library ieee;\nuse ieee.std_logic_1164.all;\n\nentity a is\n  port (x : in std_logic; y : out std_logic);\nend a;\n\narchitecture rtl of a is\nbegin\n  y <= x;\nend rtl;\n';
const B = A.replace(/\ba\b/g, 'b').replace('y <= x;', 'y <= not x;');
const warnings = async (page) => (await page.consoleText()).split('\n').filter((l) => /^(WARNING|ERROR|AVISO|ERRO)\b/.test(l));
// the Versions… dialog's rows: [number, author, made, name, files], the selected one marked *
const rows = (page) => page.waitFor(() => { const r = [...document.querySelectorAll('.dlg-overlay table.versions tbody tr')]; return r.length ? r.map((t) => [...t.cells].filter((_, i) => i !== 1).map((c) => c.textContent).join(' | ') + (t.getAttribute('aria-selected') === 'true' ? ' *' : '')) : null; }, [], { what: 'the versions' });
const heads = (page) => page.eval(() => [...document.querySelectorAll('.dlg-overlay table.versions th')].map((t) => t.textContent));
// (#5790: waits on state, never on a timer) the file's text on the disk; the version's files read (the dialog's buttons
// and rows at their place: a click by position lands on them)
const onDisk = async (name, rel, text) => { for (let t = Date.now(); Date.now() - t < 20000; await new Promise((r) => setTimeout(r, 100))) if (await readWs(env, name, rel) === text) return; assert.equal(await readWs(env, name, rel), text, `${rel} on the disk`); };
const loaded = (page) => page.waitFor(() => !document.querySelector('.dlg-overlay [data-loading]'), [], { what: 'the version\'s files read' });
const author = (page, n) => page.eval((v) => localStorage.setItem(Object.keys(localStorage).find((k) => k.endsWith('silinx.collab.name')) || 'silinx.collab.name', v), n);

uiTest('#5740 Save Version…, Versions…, Restore Project; a version before Remove from Project; Portuguese', E, async (page) => {
  const name = 'Versions';
  await makeProject(env, { name, top: 'a', files: { 'xc3s250e/src/a.vhd': A, 'xc3s250e/src/b.vhd': B } });
  await page.openProject(name);
  await author(page, 'Ana');
  // Save Version…: its name
  await page.menu('Project', 'Save Version…');
  await page.waitDialog('Save Version');
  await page.fill('.dlg-overlay input[type=text]', 'before the lab');
  await page.dialogButton('OK');
  await page.waitConsole(/^Version 1 of Versions saved: before the lab\.$/m);
  // nothing changed: no new version, said
  await page.menu('Project', 'Save Version…');
  await page.waitDialog('Save Version');
  await page.dialogButton('OK');
  await page.waitConsole(/^Version 1 of Versions has it already: no version saved\.$/m);
  // the file broken in its editor (saved), then the version restored: the editor reads it again
  await page.eval(() => window.SilinxApp.openFile('xc3s250e/src/a.vhd'));
  await page.waitFor(() => window.Silinx.active?.path === 'xc3s250e/src/a.vhd', [], { what: 'a.vhd open' });
  await page.eval(() => window.Silinx.active.editor.setValue('-- broken\n'));
  await page.eval(() => window.SilinxApp.saveAll());
  await onDisk(name, 'xc3s250e/src/a.vhd', '-- broken\n');
  await page.menu('Project', 'Versions…');
  await page.waitDialog('Versions of Versions');
  assert.deepEqual(await heads(page), ['Version', 'Time', 'Author', 'Made', 'Name', 'Files']);
  assert.deepEqual(await rows(page), ['1 | Ana | saved by hand | before the lab | +3 *']);   // (its files, its bench too, #6834)
  await page.dialogButton('Restore Project');
  await page.waitConsole(/^Restored Versions as version 1 had it: 1 file\(s\) written, 0 removed; the project before it kept as version 2 \(restore it to undo\)\.$/m);
  assert.equal(await readWs(env, name, 'xc3s250e/src/a.vhd'), A);
  await page.waitFor((t) => window.Silinx.active?.editor.getValue() === t, [A], { what: 'the editor read again' });
  // a.vhd changed again, then Remove from Project (the Design pane's menu): a version kept before it
  await page.eval(() => window.Silinx.active.editor.setValue('-- second\n'));
  await page.eval(() => window.SilinxApp.saveAll());
  await onDisk(name, 'xc3s250e/src/a.vhd', '-- second\n');
  await page.leftTab('design');
  const i = await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].findIndex((x) => x.textContent === 'b') + 1, [], { what: 'row b' });
  await page.click('#hier .row .lbl', { index: i - 1, button: 'right' });
  // (the Design pane's menus a module of their own, loaded on the first right-click, #7198: its menu once it is there, #7271)
  await page.waitFor(() => [...document.querySelectorAll('body > .menu-popup .mi')].some((m) => m.textContent.trim() === 'Remove'), [], { what: 'the row\'s menu' });
  await page.click('body > .menu-popup .mi', { text: 'Remove' });
  await page.dialogButton('Remove from Project');   // (one Remove, its question, #7625)
  await page.waitConsole(/^Removed xc3s250e\/src\/b\.vhd from the project/m);
  await page.menu('Project', 'Versions…');
  await page.waitDialog('Versions of Versions');
  assert.deepEqual(await rows(page), [
    '4 | Ana | before Remove from Project |  | ~1 *',
    '3 | Ana | restored version 1 |  | ~1',
    '2 | Ana | before a restore |  | ~1',
    '1 | Ana | saved by hand | before the lab | +3',
  ]);
  // a row selected by a click; Close restores nothing
  await loaded(page);
  await page.click('.dlg-overlay table.versions tbody tr', { index: 3 });
  assert.deepEqual((await rows(page)).map((r) => r.endsWith('*')), [false, false, false, true]);
  await page.dialogButton('Close');
  await page.waitNoDialog();
  assert.equal(await readWs(env, name, 'xc3s250e/src/a.vhd'), '-- second\n');
  // in Portuguese: the menu, the dialog, the line
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.menu('Projeto', 'Versões…');
  await page.waitDialog('Versões de Versions');
  assert.deepEqual(await heads(page), ['Versão', 'Hora', 'Autor', 'Feita', 'Nome', 'Ficheiros']);
  assert.equal((await rows(page)).at(-1), '1 | Ana | guardada à mão | before the lab | +3');
  // (version 4: b in the project again; its file was kept in the folder: silinx.json written, and the bench, its FPGA's
  // module 'a' again: the remove left no module, the top and the bench's module cleared with it, #6834, #7271)
  await page.dialogButton('Restaurar Projeto');
  await page.waitConsole(/^Restaurado Versions como a versão 4 o tinha: 1 ficheiro\(s\) escrito\(s\), 0 removido\(s\); o projeto antes disso guardado como versão 5 \(restaure-a para anular\)\.$/m);
  assert.ok((JSON.parse(await readWs(env, name, 'silinx.json')).files || []).some((f) => f.path === 'xc3s250e/src/b.vhd'));
  assert.equal(JSON.parse(await readWs(env, name, 'bench.circ.json')).parts[0].module, 'a');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(await warnings(page), []);
});

// (#9255) a restore says its own line alone: the open documents read again, the one of a file it removed closed, nothing said
// of a change made outside Silinx; one another program makes after it is
uiTest('#9255 Restore Project: its own line alone, its documents read again; another program\'s change still said; Portuguese', E, async (page) => {
  const name = 'OwnRestore', extra = 'xc3s250e/src/extra.vhd', a = 'xc3s250e/src/a.vhd';
  await makeProject(env, { name, top: 'a', files: { [a]: A } });
  await page.openProject(name);
  await page.menu('Project', 'Save Version…');
  await page.waitDialog('Save Version');
  await page.dialogButton('OK');
  await page.waitConsole(/^Version 1 of OwnRestore saved\.$/m);
  await page.eval(async (e, t) => { const { api } = await import('/js/api.js'); await api.writeFile('OwnRestore', e, t); await window.SilinxApp.reloadProject(); }, extra, B);
  for (const p of [a, extra]) {
    await page.eval((f) => window.SilinxApp.openFile(f), p);
    await page.waitFor((f) => !!window.SilinxApp.S.docs.find((d) => d.path === f)?.editor, [p], { what: `${p} open` });
  }
  await page.eval((p) => window.SilinxApp.S.docs.find((d) => d.path === p).editor.setValue('-- broken\n'), a);
  await page.eval(() => window.SilinxApp.saveAll());
  await onDisk(name, a, '-- broken\n');
  const outside = async () => (await page.consoleText()).split('\n').filter((l) => /outside Silinx|another tab|reloaded: |: closed\.|fora do Silinx|separador|recarregado/.test(l));
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.menu('Projeto', 'Versões…');
  await page.waitDialog('Versões de OwnRestore');
  await page.dialogButton('Restaurar Projeto');
  await page.waitConsole(/^Restaurado OwnRestore como a versão 1 o tinha: 1 ficheiro\(s\) escrito\(s\), 1 removido\(s\); /m);
  await page.waitFor((p, e, t) => { const D = window.SilinxApp.S.docs; return D.find((d) => d.path === p)?.editor.getValue() === t && !D.some((d) => d.path === e); }, [a, extra, A], { what: 'a.vhd read again, extra.vhd closed' });
  // (the folder looked at twice a second: a few looks)
  await new Promise((r) => setTimeout(r, 1500));
  assert.deepEqual(await outside(), []);
  await writeWs(env, name, a, B);
  await page.waitConsole(/^Alterado fora do Silinx: xc3s250e\/src\/a\.vhd\.$/m);
  await page.waitConsole(/^xc3s250e\/src\/a\.vhd recarregado: alterado fora do Silinx\.$/m);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(await warnings(page), []);
});

// (#5741) the version selected: its files that differ from now, each opened as it was (read only), compared with now,
// restored alone
const fileRows = (page) => page.waitFor(() => { const r = [...document.querySelectorAll('.dlg-overlay .version-file-list li')]; return r.length ? r.map((l) => l.textContent.replace(/\s+/g, ' ').trim()) : null; }, [], { what: 'the version\'s files' });
// (its link clicked once the version's files are shown: they are read after the dialog opens)
const fileLink = (page, path, cls) => page.waitFor((p, c) => { const a = [...document.querySelectorAll('.dlg-overlay .version-file-list li')].find((l) => l.dataset.path === p)?.querySelector(`a.${c}`); if (!a) return false; a.click(); return true; }, [path, cls], { what: `${path}'s ${cls}` });
const pickVersion = (page, id) => page.eval((v) => document.querySelector(`.dlg-overlay tr[data-version="${v}"]`).click(), id);
async function versionsOf(page, name, id) {
  await page.menu('Project', 'Versions…');
  await page.waitDialog(`Versions of ${name}`);
  await pickVersion(page, id);
}

uiTest('#5741 Versions…: a version\'s files against now; Open (read only), Compare, Restore one file; Portuguese', E, async (page) => {
  const name = 'History';
  await makeProject(env, { name, top: 'a', files: { 'xc3s250e/src/a.vhd': A, 'xc3s250e/src/b.vhd': B } });
  await page.openProject(name);
  await page.menu('Project', 'Save Version…');
  await page.waitDialog('Save Version');
  await page.dialogButton('OK');
  await page.waitConsole(/^Version 1 of History saved\.$/m);
  // a.vhd changed, a new file: version 1 against now
  await page.eval(async () => { const { api } = await import('/js/api.js'); await api.writeFile('History', 'xc3s250e/src/a.vhd', '-- changed\n'); await api.writeFile('History', 'xc3s250e/src/c.vhd', '-- new\n'); });
  await versionsOf(page, name, '1');
  assert.deepEqual(await fileRows(page), ['xc3s250e/src/a.vhd (changed since) Open Compare Restore', 'xc3s250e/src/c.vhd (added since) Compare Restore', 'silinx.json (changed since)']);
  // Compare: version 1's text and now's, side by side
  await fileLink(page, 'xc3s250e/src/a.vhd', 'version-compare');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.active?.title === 'a.vhd (compare)' || document.querySelector('#tabs .tab.active')?.textContent.includes('a.vhd (compare)'), [], { what: 'the compare document' });
  // Open: as version 1 had it, read only, its notice at the right of its toolbar
  await versionsOf(page, name, '1');
  await fileLink(page, 'xc3s250e/src/a.vhd', 'version-open');
  await page.waitNoDialog();
  await page.waitFor((t) => window.Silinx.active?.editor?.getValue() === t, [A], { what: 'a.vhd as version 1 had it' });
  assert.equal(await page.eval(() => window.Silinx.active.editor.readOnly()), true);
  assert.equal(await page.eval(() => window.Silinx.active.el.querySelector('.gen-banner.read-only').textContent), 'Read-only, as it was in version 1');
  // Restore one file: a.vhd as it was, c.vhd left as it is
  await versionsOf(page, name, '1');
  await fileLink(page, 'xc3s250e/src/a.vhd', 'version-restore');
  await page.waitConsole(/^Restored xc3s250e\/src\/a\.vhd as version 1 had it: 1 file\(s\) written, 0 removed; the project before it kept as version 2 \(restore it to undo\)\.$/m);
  assert.equal(await readWs(env, name, 'xc3s250e/src/a.vhd'), A);
  assert.equal(await readWs(env, name, 'xc3s250e/src/c.vhd'), '-- new\n');
  // the file added since, restored alone: removed
  await versionsOf(page, name, '1');
  assert.deepEqual(await fileRows(page), ['xc3s250e/src/c.vhd (added since) Compare Restore', 'silinx.json (changed since)']);
  await fileLink(page, 'xc3s250e/src/c.vhd', 'version-restore');
  await page.waitConsole(/^Restored xc3s250e\/src\/c\.vhd as version 1 had it: 0 file\(s\) written, 1 removed; the project before it kept as version \d+ \(restore it to undo\)\.$/m);
  // the project as version 1 has it now; in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.menu('Projeto', 'Versões…');
  await page.waitDialog('Versões de History');
  await pickVersion(page, '1');
  await page.waitFor(() => document.querySelector('.dlg-overlay .version-files p')?.textContent === 'O projeto está como a versão 1 o tem.', [], { what: 'the project as version 1' });
  await pickVersion(page, '2');
  assert.deepEqual(await fileRows(page), ['xc3s250e/src/a.vhd (alterado desde então) Abrir Comparar Restaurar', 'xc3s250e/src/c.vhd (removido desde então) Abrir Comparar Restaurar', 'silinx.json (alterado desde então)']);
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .version-files p').textContent), 'A versão 2 comparada com agora:');
  await page.dialogButton('Fechar');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(await warnings(page), []);
});

// #5908: the versions' index damaged on the disk (cut short): Versions… lists the versions from their own records and
// says it in the console's warnings; the next Save Version… sets the damaged index aside and rebuilds it, said once;
// in Portuguese
uiTest('#5908 a damaged versions index: listed from the records, said; set aside and rebuilt by the next save; Portuguese', E, async (page) => {
  const name = 'Damaged';
  await makeProject(env, { name, top: 'a', files: { 'xc3s250e/src/a.vhd': A } });
  await page.openProject(name);
  await author(page, 'Ana');
  await page.menu('Project', 'Save Version…');
  await page.waitDialog('Save Version');
  await page.fill('.dlg-overlay input[type=text]', 'first');
  await page.dialogButton('OK');
  await page.waitConsole(/^Version 1 of Damaged saved: first\.$/m);
  const ix = '.silinx/versions/index.json';
  await writeWs(env, name, ix, '{"version":1,"next":2,"vers');
  await page.menu('Project', 'Versions…');
  await page.waitDialog('Versions of Damaged');
  assert.deepEqual(await rows(page), ['1 | Ana | saved by hand | first | +2 *'], 'from its record');
  await page.waitConsole(/^WARNING: the versions' index of 'Damaged' was damaged \(not JSON\): rebuilt, 1 version\(s\) taken from their own records; no version that could be read is lost$/m);
  await page.dialogButton('Close');
  await page.menu('Project', 'Save Version…');
  await page.waitDialog('Save Version');
  await page.fill('.dlg-overlay input[type=text]', 'second');
  await page.dialogButton('OK');
  await page.waitConsole(/^WARNING: the versions' index of 'Damaged' was damaged \(not JSON\): set aside as \.silinx\/versions\/index\.json\.damaged-[\dTZ-]+ and rebuilt, 1 version\(s\) taken from their own records; no version that could be read is lost$/m);
  await page.waitConsole(/^Version 2 of Damaged saved: second\.$/m);
  assert.equal(JSON.parse(await readWs(env, name, ix)).next, 3, 'rebuilt, its numbers kept');
  assert.equal((await warnings(page)).filter((l) => /versions' index/.test(l)).length, 2, 'said once each: no more');
  // in Portuguese
  await writeWs(env, name, ix, '[]');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.menu('Projeto', 'Versões…');
    await page.waitDialog('Versões de Damaged');
    await page.waitConsole(/^(WARNING|AVISO): o índice das versões de 'Damaged' estava danificado \(não é JSON\): refeito, 2 versão\(ões\) tirada\(s\) dos seus próprios registos; nenhuma versão que se pudesse ler se perdeu$/m);
    await page.dialogButton('Fechar');
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
});
