// UI (#8874): Open Project's place, where it opens from, above its table (web/js/open-project-place.js). The browser
// edition: Workspace Folder (its folder's name, Choose Folder… / Change Folder…; a cancelled picker changes nothing) or
// Browser Storage (its warning in red while it is the one chosen, #4957); no Git Repository option; choosing one makes it
// the storage in use (the open project closed first, the console saying it) and the table lists that place's projects. A
// fake folder (test/fixtures/fs-access-fake.js: the real picker cannot be driven headless). In Portuguese too; no warning,
// no error. (The application's, its workspace folder alone: test/ui/open-project-place.test.js.)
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

// (the fake folder kept in localStorage: the same folder after a reload; the picker cancelled while __cancelPicker is set)
const FAKE = (url) => `(() => {
  const open = async () => (await import(${JSON.stringify(url)})).fakeDirectory('Silinx-projects', { storage: localStorage, key: '__fakefs' });
  window.showDirectoryPicker = async () => { if (localStorage.getItem('__cancelPicker')) throw new DOMException('cancelled', 'AbortError'); return open(); };
  window.SILINX_WORKSPACE_HANDLES = { load: async () => (localStorage.getItem('__remembered') ? open() : null), save: async () => { localStorage.setItem('__remembered', '1'); } };
})();`;
const boot = async (page) => {
  await page.goto(site.url);
  await page.waitFor(() => window.SilinxApp && window.Silinx.devices && document.querySelector('#start-page .start-box'), [], { what: 'site boot' });
};
const problems = async (page) => (await page.consoleText()).split('\n').filter((l) => /^(WARNING|ERROR)/.test(l));
const newProject = async (page, name) => {
  await page.menu('File', 'New Project…');
  await page.waitDialog('New Project Wizard');
  await page.dialogButton('Next >');   // (its kind: With an FPGA, #5041)
  await page.fill('.dlg-overlay .wiz-main input[type=text]', name);
  await page.fill('.dlg-overlay .wiz-main select', 'blinky-fpga', { index: 0 });
  await page.fill('.dlg-overlay .wiz-main select', 'basys2', { index: 1 });
  await page.dialogButton('Next >');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor((n) => window.Silinx.project?.name === n, [name]);
};
// the dialog: its place (the option checked, the folder, its buttons, its lines and whether the last is red) and its
// table's projects
const RED = `window.__isRed = (el) => { const p = document.createElement('span'); p.style.color = 'var(--error-fg)'; el.parentElement.appendChild(p);
  const red = getComputedStyle(p).color; p.remove(); return getComputedStyle(el).color === red; };`;
const dialogState = async (page) => {
  await page.eval(RED);
  return page.eval(() => {
    const d = [...document.querySelectorAll('.dlg-overlay')].pop(), b = d.querySelector('.open-project-place');
    return { options: [...b.querySelectorAll('input[type=radio]')].map((i) => `${i.value}${i.checked ? ' (checked)' : ''}`),
      labels: [...b.querySelectorAll('label.opp-option')].map((l) => l.textContent), folder: b.querySelector('.opp-folder, .opp-none')?.textContent ?? null,
      buttons: [...b.querySelectorAll('button')].map((x) => x.textContent), hints: [...b.querySelectorAll('.hint')].map((x) => x.textContent),
      red: window.__isRed([...b.querySelectorAll('.hint')].at(-1)), projects: [...d.querySelectorAll('table.grid tr[data-project] td:first-child')].map((t) => t.textContent),
      placeFirst: b.nextElementSibling?.classList.contains('open-project-table') ?? false };
  });
};
const openDialog = async (page) => {
  await page.menu('File', 'Open Project…');
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .open-project-place .opp-row'), [], { what: 'Open Project\'s place' });
};
const cancel = async (page) => { await page.click('.dlg-overlay .dlg-buttons button', { index: 2 }); await page.waitNoDialog(); };
const WARN = 'Clearing the browser\'s data loses the projects kept in its storage.';

uiTest('#8874 browser edition: Open Project chooses where it opens from, Workspace Folder or Browser Storage, its table that place\'s projects; Portuguese', E, async (page) => {
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: FAKE(`${site.url}__test/fs-access-fake.js`) });
  await boot(page);
  await newProject(page, 'InBrowser');
  // the browser's storage in use: Browser Storage checked, its warning in red; no folder chosen; no Git Repository
  await openDialog(page);
  assert.deepEqual(await dialogState(page), { options: ['folder', 'browser (checked)'], labels: ['Workspace Folder', 'Browser Storage'], folder: 'No folder chosen.',
    buttons: ['Choose Folder…'], hints: [WARN], red: true, projects: ['InBrowser'], placeFirst: true });
  // Choose Folder… cancelled: the storage as it was, its projects listed (the open project closed before the picker, as
  // File ▸ Open Workspace Folder… closes it)
  await page.eval(() => localStorage.setItem('__cancelPicker', '1'));
  await page.click('.dlg-overlay .open-project-place .opp-choose');
  await page.waitFor(() => !window.Silinx.project, [], { what: 'the picker answered' });
  await new Promise((r) => setTimeout(r, 300));
  const kept = await dialogState(page);
  assert.deepEqual([kept.options, kept.projects], [['folder', 'browser (checked)'], ['InBrowser']]);
  await page.eval(() => localStorage.removeItem('__cancelPicker'));
  // Workspace Folder chosen: the folder the storage, the open project closed, the table the folder's projects (none)
  await page.click('.dlg-overlay .open-project-place input[value=folder]');
  await page.waitConsole(/Projects are now kept in the folder 'Silinx-projects' on the disk/);
  await page.waitFor(() => document.querySelector('.dlg-overlay .open-project-place input:checked')?.value === 'folder', [], { what: 'the folder chosen' });
  assert.equal(await page.eval(() => window.Silinx.project), null, 'the browser storage\'s project closed');
  assert.deepEqual(await dialogState(page), { options: ['folder (checked)', 'browser'], labels: ['Workspace Folder', 'Browser Storage'], folder: 'Silinx-projects',
    buttons: ['Change Folder…'], hints: [WARN], red: false, projects: [], placeFirst: true });
  assert.equal(await page.eval(() => [...document.querySelectorAll('.dlg-overlay .open-project-place a')].map((a) => a.textContent).join()), 'Copy Browser Projects to the Folder');
  await cancel(page);
  await newProject(page, 'OnDisk');
  // Browser Storage chosen: the folder's project closed, the browser's listed; then the folder again
  await openDialog(page);
  assert.deepEqual((await dialogState(page)).projects, ['OnDisk']);
  await page.click('.dlg-overlay .open-project-place input[value=browser]');
  await page.waitConsole(/Projects are now kept in this browser's storage\./);
  await page.waitFor(() => document.querySelector('.dlg-overlay .open-project-place input:checked')?.value === 'browser', [], { what: 'the browser chosen' });
  assert.equal(await page.eval(() => window.Silinx.project), null);
  assert.deepEqual((await dialogState(page)).projects, ['InBrowser']);
  await page.click('.dlg-overlay .open-project-place input[value=folder]');
  await page.waitFor(() => document.querySelector('.dlg-overlay .open-project-place input:checked')?.value === 'folder', [], { what: 'the folder again' });
  await page.waitFor(() => [...document.querySelectorAll('.dlg-overlay table.grid tr[data-project]')].map((t) => t.dataset.project).join() === 'OnDisk', [], { what: 'its projects' });
  // a project of the place opened from the table
  await page.dblclick('.dlg-overlay table.grid tr', { text: 'OnDisk' });
  await page.waitFor(() => window.Silinx.project?.name === 'OnDisk', [], { what: 'opened' });
  await page.waitNoDialog();
  assert.deepEqual(await problems(page), []);
  // in Portuguese: its labels translated, the folder's name not
  await page.eval(() => localStorage.setItem('silinx.lang', 'pt'));
  await boot(page);
  await page.waitFor(() => window.Silinx.project?.name === 'OnDisk', [], { what: 'reopened' });
  await openDialog(page);
  const pt = await dialogState(page);
  assert.deepEqual([pt.labels, pt.folder, pt.buttons, pt.hints], [['Pasta de Trabalho', 'Armazenamento do Navegador'], 'Silinx-projects', ['Mudar de Pasta…'],
    ['Limpar os dados do navegador perde os projetos guardados no seu armazenamento.']]);
  await cancel(page);
  assert.deepEqual(await problems(page), []);
}, { url: () => 'about:blank', skip: chromeOnly, timeout: 240000 });
