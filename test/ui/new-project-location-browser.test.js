// UI (#8897): New Project's Location is Open Project's place (web/js/open-project-place.js). The browser edition's:
// Workspace Folder (No folder chosen., Choose Folder…) or Browser Storage (its warning in red while chosen); Workspace
// Folder chosen there makes the folder the storage in use and the project is created in it, Browser Storage chosen again
// brings the browser's back. A fake folder (test/fixtures/fs-access-fake.js: the real picker cannot be driven headless).
// In Portuguese too; no warning, no error. (The application's: test/ui/new-project-location.test.js.)
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { setupUi, uiTest, ROOT, chromeOnly } from './harness.js';
import { buildSite } from './site-lib.js';

let env, site;
before(async () => {
  env = await setupUi({ server: false });
  if (env.skip) return;
  site = await buildSite(env.tmp, { route: async (req, res) => {
    if (!req.url.startsWith('/__test/fs-access-fake.js')) return false;
    res.writeHead(200, { 'Content-Type': 'text/javascript' }).end(await fs.readFile(path.join(ROOT, 'test/fixtures/fs-access-fake.js')));
    return true;
  } });
});
after(async () => { site?.close?.(); await env?.teardown?.(); });
const E = () => (site?.skip ? { skip: site.skip } : env);

const FAKE = (url) => `window.showDirectoryPicker = async () => (await import(${JSON.stringify(url)})).fakeDirectory('Silinx-projects', { storage: localStorage, key: '__fakefs' });
  window.SILINX_WORKSPACE_HANDLES = { load: async () => null, save: async () => {} };`;
const boot = async (page) => {
  await page.goto(site.url);
  await page.waitFor(() => window.SilinxApp && window.Silinx.devices && document.querySelector('#start-page .start-box'), [], { what: 'site boot' });
};
const problems = async (page) => (await page.consoleText()).split('\n').filter((l) => /^(WARNING|ERROR)/.test(l));
const RED = `window.__isRed = (el) => { const p = document.createElement('span'); p.style.color = 'var(--error-fg)'; el.parentElement.appendChild(p);
  const red = getComputedStyle(p).color; p.remove(); return getComputedStyle(el).color === red; };`;
// the Create New Project page's Location: Open Project's place, its options, folder, buttons, lines, the last one red
const location = async (page) => {
  await page.eval(RED);
  return page.eval(() => {
    const l = [...document.querySelectorAll('.dlg-overlay .new-project-page .form-grid > label')].find((x) => /^(Location|Localização):$/.test(x.textContent));
    const b = l.nextElementSibling;
    return { label: l.textContent, place: b.classList.contains('open-project-place'),
      options: [...b.querySelectorAll('input[type=radio]')].map((i) => `${i.value}${i.checked ? ' (checked)' : ''}`),
      labels: [...b.querySelectorAll('label.opp-option')].map((x) => x.textContent), folder: b.querySelector('.opp-folder, .opp-none')?.textContent ?? null,
      buttons: [...b.querySelectorAll('button')].map((x) => x.textContent), hints: [...b.querySelectorAll('.hint')].map((x) => x.textContent),
      red: window.__isRed([...b.querySelectorAll('.hint')].at(-1)) };
  });
};
const toNamePage = async (page, l = { file: 'File', item: 'New Project…', next: 'Next >' }) => {
  await page.menu(l.file, l.item).catch(() => page.menu('File', 'New Project…'));
  await page.waitDialog(null);
  await page.dialogButton(l.next);   // (its kind: Single device, #5041)
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .new-project-page .open-project-place .opp-row'), [], { what: 'its Location' });
};
// Open Project's: the place checked and the projects listed (the storage in use, its projects)
const openProject = async (page) => {
  await page.menu('File', 'Open Project…');
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .open-project-place input:checked'), [], { what: 'Open Project' });
  await page.waitFor(() => !document.querySelector('.dlg-overlay [data-loading]'), [], { what: 'its list' });
  const r = await page.eval(() => ({ place: document.querySelector('.dlg-overlay .open-project-place input:checked').value,
    projects: [...document.querySelectorAll('.dlg-overlay table.grid tr[data-project]')].map((t) => t.dataset.project) }));
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  return r;
};

uiTest('#8897 the browser edition\'s New Project: its Location Workspace Folder or Browser Storage, the project created in the place chosen', E, async (page) => {
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: FAKE(new URL('/__test/fs-access-fake.js', site.url).href) });
  await boot(page);
  await toNamePage(page);
  assert.deepEqual(await location(page), { label: 'Location:', place: true, options: ['folder', 'browser (checked)'], labels: ['Workspace Folder', 'Browser Storage'],
    folder: 'No folder chosen.', buttons: ['Choose Folder…'], hints: ['Clearing the browser\'s data loses the projects kept in its storage.'], red: true });
  // Workspace Folder: the folder picked, the storage in use, the wizard's Location saying it
  await page.click('.dlg-overlay .new-project-page .open-project-place input[value=folder]');
  await page.waitConsole(/Projects are now kept in the folder 'Silinx-projects' on the disk/);
  await page.waitFor(() => document.querySelector('.dlg-overlay .new-project-page .opp-folder')?.textContent === 'Silinx-projects', [], { what: 'the folder' });
  const inFolder = await location(page);
  assert.deepEqual([inFolder.options, inFolder.folder, inFolder.buttons, inFolder.red], [['folder (checked)', 'browser'], 'Silinx-projects', ['Change Folder…'], false]);
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'InFolder');
  await page.dialogButton('Next >');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project?.name === 'InFolder', [], { what: 'the new project open' });
  assert.deepEqual(await openProject(page), { place: 'folder', projects: ['InFolder'] }, 'in the folder');
  // Browser Storage chosen there again: the browser's (the open project closed first), the folder's project not in it
  await toNamePage(page);
  await page.click('.dlg-overlay .new-project-page .open-project-place input[value=browser]');
  await page.waitConsole(/Projects are now kept in this browser's storage\./);
  await page.waitFor(() => document.querySelector('.dlg-overlay .new-project-page .open-project-place input[value=browser]')?.checked, [], { what: 'Browser Storage' });
  assert.equal(await page.eval(() => window.Silinx.project), null, 'the folder\'s project closed');
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  assert.deepEqual(await openProject(page), { place: 'browser', projects: [] }, 'the browser\'s storage, the folder\'s project not in it');
  assert.deepEqual(await problems(page), []);
}, { url: () => 'about:blank', skip: chromeOnly, timeout: 180000 });

uiTest('#8897 the browser edition\'s New Project Location in Portuguese', E, async (page) => {
  await boot(page);
  await page.eval(() => localStorage.setItem('silinx.lang', 'pt'));
  await boot(page);
  await toNamePage(page, { file: 'Ficheiro', item: 'Novo Projeto…', next: 'Seguinte >' });
  const loc = await location(page);
  assert.deepEqual(loc.label, 'Localização:');
  assert.deepEqual([loc.labels, loc.folder, loc.hints, loc.red], [['Pasta de Trabalho', 'Armazenamento do Navegador'], 'Nenhuma pasta escolhida.',
    ['Limpar os dados do navegador perde os projetos guardados no seu armazenamento.'], true]);
  assert.ok(loc.buttons.every((b) => b === 'Escolher Pasta…'), JSON.stringify(loc.buttons));
  await page.dialogButton('Cancelar');
  await page.waitNoDialog();
  assert.deepEqual(await problems(page), []);
}, { url: () => 'about:blank', timeout: 180000 });
