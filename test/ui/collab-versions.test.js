// UI: a shared project's versions (#5742, phase 4 of #5743), the owner and an editor in one test, in both interfaces: the
// editor's Versions… lists the owner's versions, a version's files are what it changed (opened and compared at the
// owner's); the editor's Restore of one file is done by the owner (on its disk, in both editors), the project before it
// kept as a version, the editor's name its author; the editor's Save Version… kept by the owner; each answer's line in
// both consoles (#6933: marked an editor's in the owner's store); the dialog in Portuguese too. Where a deletion is for
// good (a browser's storage, no .trash), an editor's deletion kept first as a version, to restore (#6933). The exact
// console lines; no warnings but the project untrusted by the editor's edit.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { setupUi, uiTest, makeProject, readWs, writeWs } from './harness.js';
import { browserEdition } from './browser-edition.mjs';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const TOP = 'library ieee;\nuse ieee.std_logic_1164.all;\n\nentity top is\n  port (a : in std_logic; y : out std_logic);\nend top;\n\narchitecture rtl of top is\nbegin\n  y <= not a;\nend rtl;\n';
const P = 'xc3s250e/src/top.vhd';
const warnings = async (page) => (await page.consoleText()).split('\n').map((l) => l.trim()).filter((l) => /^(WARNING|AVISO|ERROR|ERRO)/.test(l));
const until = async (fn, what, ms = 20000) => { for (let t = Date.now(); Date.now() - t < ms;) { if (await fn()) return; await new Promise((r) => setTimeout(r, 100)); } assert.fail(`timed out: ${what}`); };
const rows = (page) => page.waitFor(() => { const r = [...document.querySelectorAll('.dlg-overlay table.versions tbody tr')]; return r.length ? r.map((t) => [...t.cells].filter((_, i) => i !== 1).map((c) => c.textContent).join(' | ')) : null; }, [], { what: 'the versions' });
const fileRows = (page) => page.waitFor(() => { const r = [...document.querySelectorAll('.dlg-overlay .version-file-list li')]; return r.length ? r.map((l) => l.textContent.replace(/\s+/g, ' ').trim()) : null; }, [], { what: 'the version\'s files' });
const name = (page, n) => page.eval((v) => { for (const k of Object.keys(localStorage).filter((x) => x.endsWith('silinx.collab.name'))) localStorage.setItem(k, v); }, n);

uiTest('#5742 an editor\'s Versions…: the owner\'s versions; Restore of a file and Save Version… done by the owner, said to both; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'Shared', top: 'top', files: { [P]: TOP } });
  await page.openProject('Shared');
  await page.menu('Project', 'Save Version…');
  await page.waitDialog('Save Version');
  await page.fill('.dlg-overlay input[type=text]', 'as given');
  await page.dialogButton('OK');
  await page.waitConsole(/^Version 1 of Shared saved: as given\.$/m);
  const edit = await page.eval(async () => { const m = await import('/js/collab-share.js'); await m.startSharing('Ana'); return m.editorsLink(); });
  const ep = await env.newPage(env.server.url);
  try {
    await ep.waitFor(() => window.SilinxApp && window.Silinx?.startupChecked, [], { what: 'app boot' });
    await ep.goto(`${new URL(edit).origin}/?f=1${new URL(edit).hash}`);
    await ep.waitDialog('Follow a Shared Project');
    await ep.fill('.dlg-overlay input[data-field=name]', 'Rui');
    await ep.dialogButton('Follow');
    await ep.waitFor(() => window.Silinx?.project?.name === 'Shared' && window.Silinx.startupChecked, [], { what: 'the project open', timeout: 30000 });
    await page.waitConsole(/^Rui edits your project "Shared" with you\.$/m);
    await name(ep, 'Rui');
    // Rui's edit, on the owner's disk
    // (the file opened at Ana's: following brings it to Rui's, bound there before he types; a state, not a timer, #5790)
    await page.eval((p) => window.SilinxApp.openFile(p), P);
    await ep.waitFor((p) => window.Silinx.active?.path === p && window.Silinx.active.liveBound, [P], { what: 'the file open at Rui\'s, bound', timeout: 30000 });
    await ep.eval(() => { const ed = window.Silinx.active.editor; ed.setCursor({ line: 0, ch: 0 }); ed.replaceSelection('-- by Rui\n'); });
    await until(async () => await readWs(env, 'Shared', P) === `-- by Rui\n${TOP}`, 'Rui\'s edit on the disk');
    // the editor's Versions…: the owner's; a version's files are what it changed
    await ep.menu('Project', 'Versions…');
    await ep.waitDialog('Versions of Shared');
    assert.deepEqual(await rows(ep), ['1 |  | saved by hand | as given | +2']);
    assert.deepEqual(await fileRows(ep), ['bench.circ.json (added in it) Restore', 'xc3s250e/src/top.vhd (added in it) Restore']);
    assert.equal(await ep.eval(() => document.querySelector('.dlg-overlay .version-files p').textContent), 'Version 1 changed (its files are opened and compared in Ana\'s Silinx):');
    // Restore src/top.vhd: done by the owner, in both editors, said to both
    await ep.eval(() => [...document.querySelectorAll('.dlg-overlay .version-file-list li')].find((l) => l.textContent.includes('xc3s250e/src/top.vhd')).querySelector('a.version-restore').click());   // (xc3s250e/src/top.vhd's: the bench's first, #6834)
    const line = 'Rui restored xc3s250e/src/top.vhd as version 1 had it: 1 file(s) written, 0 removed; the project before it kept as version 2.';
    await page.waitConsole(new RegExp(`^${line.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'm'));
    await ep.waitConsole(new RegExp(`^${line.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'm'));
    await until(async () => await readWs(env, 'Shared', P) === TOP, 'the restore on the disk');
    await ep.waitFor((t) => window.Silinx.active.editor.getValue() === t, [TOP], { what: 'the restore at Rui\'s' });
    // Rui's Save Version…: kept by the owner, Rui its author (the owner's list slow to read, #11426: it has the version once
    // the line is said)
    await page.eval(() => { const was = window.fetch; window.fetch = async (u, o) => { const r = await was(u, o); if ((o?.method || 'GET') === 'GET' && /\/versions$/.test(new URL(String(u?.url ?? u), location.href).pathname)) await new Promise((x) => setTimeout(x, 1500)); return r; }; });
    await ep.menu('Project', 'Save Version…');
    await ep.waitDialog('Save Version');
    await ep.fill('.dlg-overlay input[type=text]', 'Rui\'s');
    await ep.dialogButton('OK');
    await page.waitConsole(/^Rui saved version 4: Rui's\.$/m);
    await ep.waitConsole(/^Rui saved version 4: Rui's\.$/m);
    assert.deepEqual(JSON.parse(await readWs(env, 'Shared', '.silinx/versions/index.json')).versions.map((v) => [v.id, v.editor ?? false]), [['1', false], ['2', false], ['3', false], ['4', true]]);
    await ep.menu('Project', 'Versions…');
    await ep.waitDialog('Versions of Shared');
    assert.deepEqual(await rows(ep), ['4 | Rui | saved by hand | Rui\'s | ', '3 | Rui | restored version 1 |  | ~1', '2 | Rui | before a restore |  | ~1', '1 |  | saved by hand | as given | +2']);
    await ep.dialogButton('Close');
    // in Portuguese, at Rui's: the dialog (the answers' lines are the collaboration's, in English, as its other lines)
    await ep.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await ep.menu('Projeto', 'Versões…');
    await ep.waitDialog('Versões de Shared');
    await ep.eval(() => document.querySelector('.dlg-overlay tr[data-version="1"]').click());
    assert.deepEqual(await fileRows(ep), ['bench.circ.json (acrescentado nela) Restaurar', 'xc3s250e/src/top.vhd (acrescentado nela) Restaurar']);
    assert.equal(await ep.eval(() => document.querySelector('.dlg-overlay .version-files p').textContent), 'A versão 1 alterou (os seus ficheiros abrem-se e comparam-se no Silinx de Ana):');
    await ep.dialogButton('Fechar');
    await ep.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
    // no warnings but the project untrusted by Rui's edit, at the owner's; none at Rui's
    const w = await warnings(page);
    assert.equal(w.length, 1, w.join('\n'));
    assert.match(w[0], /^WARNING: Project "Shared" was changed by an editor of its shared link/);
    assert.deepEqual(await warnings(ep), []);
  } finally { await ep.close(); await page.eval(async () => (await import('/js/collab-share.js')).stopSharing()); }
});

uiTest('#6238 an editor\'s Restore into a trusted shared project: the project untrusted (changed by an editor) before the restore writes, said once', E, async (page) => {
  await makeProject(env, { name: 'Trusted', top: 'top', files: { [P]: TOP } });
  await page.openProject('Trusted');
  await page.menu('Project', 'Save Version…');
  await page.waitDialog('Save Version');
  await page.fill('.dlg-overlay input[type=text]', 'as given');
  await page.dialogButton('OK');
  await page.waitConsole(/^Version 1 of Trusted saved: as given\.$/m);
  // (the owner's own change: the project still trusted)
  await writeWs(env, 'Trusted', P, `-- Ana's\n${TOP}`);
  assert.equal(JSON.parse(await readWs(env, 'Trusted', 'silinx.json')).trusted, undefined);
  const edit = await page.eval(async () => { const m = await import('/js/collab-share.js'); await m.startSharing('Ana'); return m.editorsLink(); });
  const ep = await env.newPage(env.server.url);
  try {
    await ep.waitFor(() => window.SilinxApp && window.Silinx?.startupChecked, [], { what: 'app boot' });
    await ep.goto(`${new URL(edit).origin}/?f=1${new URL(edit).hash}`);
    await ep.waitDialog('Follow a Shared Project');
    await ep.fill('.dlg-overlay input[data-field=name]', 'Rui');
    await ep.dialogButton('Follow');
    await ep.waitFor(() => window.Silinx?.project?.name === 'Trusted' && window.Silinx.startupChecked, [], { what: 'the project open', timeout: 30000 });
    await page.waitConsole(/^Rui edits your project "Trusted" with you\.$/m);
    await name(ep, 'Rui');
    // Rui's Restore of src/top.vhd, no edit of his before it: done by the owner, the project untrusted
    await ep.menu('Project', 'Versions…');
    await ep.waitDialog('Versions of Trusted');
    assert.deepEqual(await fileRows(ep), ['bench.circ.json (added in it) Restore', 'xc3s250e/src/top.vhd (added in it) Restore']);
    await ep.eval(() => [...document.querySelectorAll('.dlg-overlay .version-file-list li')].find((l) => l.textContent.includes('xc3s250e/src/top.vhd')).querySelector('a.version-restore').click());   // (xc3s250e/src/top.vhd's: the bench's first, #6834)
    const line = 'Rui restored xc3s250e/src/top.vhd as version 1 had it: 1 file(s) written, 0 removed; the project before it kept as version 2.';
    await page.waitConsole(new RegExp(`^${line.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'm'));
    await until(async () => await readWs(env, 'Trusted', P) === TOP, 'the restore on the disk');
    const pj = JSON.parse(await readWs(env, 'Trusted', 'silinx.json'));
    assert.deepEqual([pj.trusted, pj.madeBy], [false, 'editor']);
    assert.equal(await page.eval(() => window.Silinx.project.trusted), false);
    // the owner's one warning: the project untrusted by Rui's restore; none at Rui's
    const w = await warnings(page);
    assert.equal(w.length, 1, w.join('\n'));
    assert.match(w[0], /^WARNING: Project "Trusted" was changed by an editor of its shared link/);
    assert.deepEqual(await warnings(ep), []);
  } finally { await ep.close(); await page.eval(async () => (await import('/js/collab-share.js')).stopSharing()); }
});

uiTest('#6933 an editor\'s deletion where it is for good (a browser\'s storage, no .trash): the project kept first as a version, the file restored from it', E, async (page) => {
  const B = 'xc3s250e/src/b.vhd', BT = TOP.replaceAll('top', 'b');
  await makeProject(env, { name: 'Gone', top: 'top', files: { [P]: TOP, [B]: BT } });
  await page.openProject('Gone');
  const edit = await page.eval(async () => { const m = await import('/js/collab-share.js'); await m.startSharing('Ana'); return m.editorsLink(); });
  const ep = await env.newPage(env.server.url);
  try {
    await ep.waitFor(() => window.SilinxApp && window.Silinx?.startupChecked, [], { what: 'app boot' });
    await ep.goto(`${new URL(edit).origin}/?f=1${new URL(edit).hash}`);
    await ep.waitDialog('Follow a Shared Project');
    await ep.fill('.dlg-overlay input[data-field=name]', 'Rui');
    await ep.dialogButton('Follow');
    await ep.waitFor(() => window.Silinx?.project?.name === 'Gone' && window.Silinx.startupChecked, [], { what: 'the project open', timeout: 30000 });
    await page.waitConsole(/^Rui edits your project "Gone" with you\.$/m);
    // (the browser edition's storage at the owner's while the deletion is written: a deletion for good, as there; its API's
    // GitHub sign-in with it, which the Git menu reads if the Collaborate tab is drawn meanwhile, #9001)
    await page.eval(browserEdition, true);
    await ep.eval(async (f) => (await import('/js/api.js')).api.deleteFile('Gone', f), B);
    await until(async () => !(await readWs(env, 'Gone', B).then(() => true, () => false)), 'deleted at the owner\'s');
    await page.eval(browserEdition, false);
    await page.waitConsole(/^Changed by an editor: xc3s250e\/src\/b\.vhd \(deleted\)\.$/m);
    assert.equal(await fs.access(path.join(env.server.workspace, '.trash')).then(async () => (await fs.readdir(path.join(env.server.workspace, '.trash'))).some((d) => d.startsWith('Gone-')), () => false), false);
    // (kept as a version before it: its file the one deleted)
    const vs = await page.eval(async () => (await (await import('/js/api.js')).api.listVersions('Gone')).versions.map((v) => [v.id, v.reason]));
    assert.deepEqual(vs, [['1', 'before-delete']]);
    assert.equal(await page.eval(async (f) => (await (await import('/js/api.js')).api.readVersion('Gone', '1')).files[f], B), BT);
    // (no warnings: a deletion alone leaves the project's trust as it was)
    assert.deepEqual(await warnings(page), []);
    assert.deepEqual(await warnings(ep), []);
  } finally { await ep.close(); await page.eval(async () => (await import('/js/collab-share.js')).stopSharing()); }
});
