// UI: File ▸ Open Project…'s Stored In column (#4314, core/project-place.js): each project's place, the workspace folder
// (the server's), and its GitHub repository when it is in one (its origin's, here a clone's remote set on the disk); its
// tip in words; in both interfaces (SILINX_UI_INTERFACE); in Portuguese; no warnings. (The browser edition's, its
// storage and a clone from GitHub: test/ui/collab-tab-browser.test.js.) Its place (#8874, web/js/open-project-place.js):
// the application's, its workspace folder alone (the browser edition's choice: test/ui/open-project-place-browser.test.js;
// its Change Folder…, #8876: test/ui/workspace-folder-change.test.js).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

async function noWarnings(page) {
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
  assert.deepEqual(await page.eval(() => [document.getElementById('warn-count').textContent, ...[...document.querySelectorAll('#console-warnings .diag')].map((d) => d.textContent)]), ['']);
}
// the dialog's list: its header, and each of these projects' Stored In (the fourth column) lines and tip
const placeRows = (page, names) => page.eval((ns) => {
  const rows = [...document.querySelectorAll('.dlg-overlay table.grid tr')];
  return { header: [...rows[0].children].map((c) => c.textContent),
    rows: rows.slice(1).filter((r) => ns.includes(r.children[0].textContent)).map((r) => { const c = r.children[3]; return [r.children[0].textContent, [...c.children].map((d) => d.textContent), c.title]; }) };
}, names);
const git = (cwd, ...a) => { const r = spawnSync('git', a, { cwd, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); };

uiTest('#4314 Open Project: each project\'s Stored In, the workspace folder and its GitHub repository, its tip; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'PlaceLocal', template: 'gates-fpga' });
  await makeProject(env, { name: 'PlaceRepo', template: 'gates-fpga' });
  // (a project in a GitHub repository: its own repository, origin github.com's)
  const dir = path.join(env.server.workspace, 'PlaceRepo');
  git(dir, 'init', '-q');
  git(dir, 'remote', 'add', 'origin', 'https://github.com/course/place-repo.git');
  await page.openProject('PlaceLocal');   // (the start-up's lines cleared with a project opened)
  await page.menu('File', 'Open Project…');
  await page.waitDialog('Open Project');
  assert.deepEqual(await placeRows(page, ['PlaceLocal', 'PlaceRepo']), {
    header: ['Project', 'Device', 'Board', 'Stored In', 'Last Used'],   // (no Top column)
    rows: [['PlaceLocal', ['Workspace Folder'], 'Kept in the workspace folder.'],   // (the newest first: just opened)
      ['PlaceRepo', ['Workspace Folder', '↔ GitHub: course/place-repo'], 'Kept in the workspace folder, in the GitHub repository course/place-repo.']],
  });
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.menu('Ficheiro', 'Abrir Projeto…');
    await page.waitDialog('Abrir Projeto');
    assert.deepEqual(await placeRows(page, ['PlaceLocal', 'PlaceRepo']), {
      header: ['Projeto', 'Dispositivo', 'Placa', 'Guardado em', 'Último uso'],
      rows: [['PlaceLocal', ['Pasta de Trabalho'], 'Guardado na pasta de trabalho.'],
        ['PlaceRepo', ['Pasta de Trabalho', '↔ GitHub: course/place-repo'], 'Guardado na pasta de trabalho, no repositório GitHub course/place-repo.']],
    });
    await page.dialogButton('Cancelar');
    await page.waitNoDialog();
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  await noWarnings(page);
});

// #8874: the application's Open Project says where it opens from (the server's workspace folder, its one place: no Browser
// Storage), above its table; the Start page has no Where Projects Are Kept (#1297's, before)
uiTest('#8874 the application\'s Open Project: its place, the workspace folder, no Browser Storage; no Where Projects Are Kept on the Start page; Portuguese', E, async (page) => {
  await page.eval(() => window.SilinxApp.closeProject?.());
  await page.leftTab('start');
  await page.waitFor(() => !!document.querySelector('#start-page .start-box h3'), [], { what: 'the Start page' });
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#start-page .start-box h3')].map((e) => e.textContent)), ['Project Commands', 'Recent Projects']);
  const place = () => page.eval(() => { const b = document.querySelector('.dlg-overlay .open-project-place'); return b && { texts: [...b.children].map((e) => e.textContent), radios: b.querySelectorAll('input').length, buttons: b.querySelectorAll('button').length, before: !!b.nextElementSibling?.querySelector('table.grid') }; });
  await page.click('#start-page .entry a', { text: 'Open Project…' });
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .open-project-place .opp-row'), [], { what: 'its place' });
  // (SILINX_WORKSPACE, the harness's, sets it: no Change Folder…, said, #8876; its change: workspace-folder-change.test.js)
  assert.deepEqual(await place(), { texts: [`Workspace Folder:${env.server.workspace}`, 'Set by SILINX_WORKSPACE where Silinx is started.'], radios: 0, buttons: 0, before: true });
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.menu('File', 'Open Project…');
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .open-project-place .opp-row'), [], { what: 'its place in Portuguese' });
  assert.deepEqual((await place()).texts, [`Pasta de Trabalho:${env.server.workspace}`, 'Definida por SILINX_WORKSPACE onde o Silinx é iniciado.'], 'the folder not translated');
  await page.click('.dlg-overlay .dlg-buttons button', { index: 2 });
  await page.waitNoDialog();
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
});
