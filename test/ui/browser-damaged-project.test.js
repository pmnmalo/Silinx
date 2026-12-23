// UI: a damaged project in the browser edition (#9800), as in the local server (open-project-damaged.test.js): File ▸ Open
// Project… lists it, in the browser's storage (its entry damaged) and in a workspace folder (a fake one: a merge's marks in
// its silinx.json), with why in its tip; opened, the console's one ERROR line says why, no modal box; deleted, it leaves the
// list and its place. In Portuguese; no warnings.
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

const KEY = 'silinx.standalone.project:Bad';
const FAKE = (url) => `(() => {
  let folder = null;   // (one handle: the page's and the test's the same files)
  const open = async () => (folder ||= (await import(${JSON.stringify(url)})).fakeDirectory('Silinx-projects', { storage: localStorage, key: '__fakefs' }));
  window.__folder = open;
  window.showDirectoryPicker = open;
  window.SILINX_WORKSPACE_HANDLES = { load: async () => null, save: async () => {} };
})();`;
const boot = async (page) => {
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: FAKE(`${site.url}__test/fs-access-fake.js`) });
  await page.goto(site.url);
  await page.waitFor(() => window.SilinxApp && window.Silinx.devices && window.Silinx.linksWatched && document.querySelector('#start-page .start-storage'), [], { what: 'site boot' });
  await page.waitConsole(/This browser can keep the projects in a folder on the disk/);
};
const rows = (page) => page.eval(() => [...document.querySelectorAll('.dlg-overlay .open-project-list tr[data-project]')].map((r) => [r.dataset.project, r.children[1].textContent, r.children[1].title]));
const list = async (page) => { await page.menu('File', 'Open Project…'); await page.waitDialog('Open Project'); return rows(page); };
const errors = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln.err')].map((l) => l.textContent));
const openIt = (page) => page.eval(() => document.querySelector('.dlg-overlay tr[data-project=Bad]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
const deleteIt = async (page) => {
  await page.eval(() => { const r = document.querySelector('.dlg-overlay tr[data-project=Bad]'); for (const t of ['mousedown', 'mouseup', 'click']) r.dispatchEvent(new MouseEvent(t, { bubbles: true })); });
  await page.dialogButton('Delete');
  await page.waitDialog('Delete Project');
  await page.dialogButton('Delete');
  await page.waitFor(() => !document.querySelector('.dlg-overlay tr[data-project=Bad]'), [], { what: 'its row gone' });
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
};
const noWarnings = async (page) => assert.deepEqual((await page.consoleText()).split('\n').filter((l) => /^WARNING/.test(l)), []);

uiTest('#9800 the browser\'s storage: a damaged project listed with why, in Portuguese too; opened, why said; deleted', E, async (page) => {
  await boot(page);
  await page.eval((k) => localStorage.setItem(k, '{"json": {"name": "Bad"}, "files": {'), KEY);
  assert.deepEqual(await list(page), [['Bad', 'Damaged: silinx.json cannot be read', 'its entry in the browser storage cannot be read']]);
  await openIt(page);
  await page.waitConsole(/ERROR: Open Project: project 'Bad' is damaged/);
  await page.waitNoDialog();
  assert.deepEqual(await errors(page), ['ERROR: Open Project: project \'Bad\' is damaged in the browser storage: not read (nor written over)']);
  await list(page);
  await deleteIt(page);
  assert.equal(await page.eval((k) => localStorage.getItem(k), KEY), null);
  await noWarnings(page);
  // in Portuguese
  await page.eval((k) => { localStorage.setItem(k, '{ <<<'); localStorage.setItem('silinx.lang', 'pt'); }, KEY);
  await page.goto(site.url);
  await page.waitFor(() => window.SilinxApp && window.Silinx.devices && document.documentElement.lang === 'pt' && document.querySelector('#start-page .start-storage'), [], { what: 'Portuguese' });
  await page.menu('Ficheiro', 'Open Project…');   // (the item by its own label: the built site's page has no module to translate it with)
  await page.waitDialog('Abrir Projeto');
  assert.deepEqual(await rows(page), [['Bad', 'Danificado: o silinx.json não pode ser lido', 'a sua entrada no armazenamento do navegador não pode ser lida']]);
  await page.dialogButton('Cancelar');
  await page.waitNoDialog();
}, { url: () => 'about:blank', skip: chromeOnly, timeout: 180000 });

uiTest('#9800 a workspace folder: a project with a merge\'s marks in its silinx.json listed with why; opened, why said; deleted into the .trash', E, async (page) => {
  await boot(page);
  await page.eval(() => [...document.querySelectorAll('#console-log .ln-action')].find((b) => b.textContent === 'Choose a Workspace Folder…').click());
  await page.waitConsole(/Projects are now kept in the folder 'Silinx-projects' on the disk/);
  await page.eval(async () => {
    const w = await (await (await (await window.__folder()).getDirectoryHandle('Bad', { create: true })).getFileHandle('silinx.json', { create: true })).createWritable();
    await w.write('<<<<<<< HEAD\n{}\n=======\n{}\n>>>>>>> theirs\n'); await w.close();
  });
  const [[name, cell, why], ...rest] = await list(page);
  assert.deepEqual([name, cell, rest], ['Bad', 'Damaged: silinx.json cannot be read', []]);
  assert.match(why, /^its silinx\.json cannot be read: .*JSON/);
  await openIt(page);
  await page.waitConsole(/ERROR: Open Project: the project 'Bad' is damaged/);
  await page.waitNoDialog();
  assert.deepEqual(await errors(page), [`ERROR: Open Project: the project 'Bad' is damaged: ${why} (correct it in a text editor, or delete the project)`]);
  await list(page);
  await deleteIt(page);
  assert.deepEqual(await page.eval(async () => { const out = []; for await (const [n] of (await window.__folder()).entries()) out.push(n); return out; }), ['.trash']);
  await noWarnings(page);
}, { url: () => 'about:blank', skip: chromeOnly, timeout: 180000 });

uiTest('#9761 Open Project in the browser edition: a project of before not opened yet has its board, a circuit no device, in Portuguese too', E, async (page) => {
  await boot(page);
  await page.eval(() => {
    const put = (name, json, files) => localStorage.setItem(`silinx.standalone.project:${name}`, JSON.stringify({ json: { name, files: [], ...json }, files, modified: 1 }));
    const bench = (parts) => JSON.stringify({ format: 'silinx-circuit', version: 1, parts, wires: [] });
    put('Old', { version: 3 }, { 'bench/bench.circ.json': bench([{ id: 'F1', type: 'fpga-basys2', x: 0, y: 0 }]) });
    put('Circ', {}, { 'bench.circ.json': bench([]) });
  });
  const cells = () => page.eval(() => Object.fromEntries([...document.querySelectorAll('.dlg-overlay .open-project-list tr[data-project]')].map((r) => [r.dataset.project, [r.children[1].textContent, r.children[2].textContent]])));
  await list(page);
  const seen = await cells();
  assert.deepEqual([seen.Old[1], seen.Circ], ['basys2', ['', 'no device']]);
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  await noWarnings(page);
  // in Portuguese
  await page.eval(() => localStorage.setItem('silinx.lang', 'pt'));
  await page.goto(site.url);
  await page.waitFor(() => window.SilinxApp && window.Silinx.devices && document.documentElement.lang === 'pt' && document.querySelector('#start-page .start-storage'), [], { what: 'Portuguese' });
  await page.menu('Ficheiro', 'Open Project…');
  await page.waitDialog('Abrir Projeto');
  assert.deepEqual((await cells()).Circ, ['', 'nenhum dispositivo']);
  await page.dialogButton('Cancelar');
  await page.waitNoDialog();
}, { url: () => 'about:blank', skip: chromeOnly, timeout: 180000 });
