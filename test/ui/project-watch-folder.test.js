// UI: the browser edition with its projects in a workspace folder on the disk (#9301, web/js/folder-watch.js), another
// program changing the open project's files there (the folder's handle written directly, not through Silinx): a source
// with no changes in the editor reloaded; one with changes, which to keep asked, never saved over meanwhile (in
// Portuguese too), each answer kept; one deleted, closed; silinx.json's change kept by the page's next save of it; the
// page's own saves not told back. The console's warnings and errors asserted. (The interface: SILINX_UI_INTERFACE.)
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

// a fake folder picker, its folder at hand (window.__folder) for the other program's changes
const FAKE = (url) => `(() => {
  const open = async () => (window.__folder ||= (await import(${JSON.stringify(url)})).fakeDirectory('Silinx-projects', { storage: localStorage, key: '__fakefs' }));
  window.showDirectoryPicker = open;
  window.SILINX_WORKSPACE_HANDLES = { load: async () => (localStorage.getItem('__remembered') ? open() : null), save: async () => { localStorage.setItem('__remembered', '1'); } };
})();`;
const boot = async (page) => {
  await page.goto(site.url);
  await page.waitFor(() => window.SilinxApp && window.Silinx.devices && window.Silinx.linksWatched, [], { what: 'site boot' });
};
// the other program: a file of the project Out written, or removed (text null)
const outside = (page, file, text) => page.eval(async (f, t) => {
  const parts = `Out/${f}`.split('/'), last = parts.pop();
  let d = window.__folder;
  for (const p of parts) d = await d.getDirectoryHandle(p, { create: true });
  if (t === null) return d.removeEntry(last);
  const w = await (await d.getFileHandle(last, { create: true })).createWritable();
  await w.write(t); await w.close();
}, file, text);
const onDisk = (page, file) => page.eval(async (f) => {
  const parts = `Out/${f}`.split('/'), last = parts.pop();
  let d = window.__folder;
  for (const p of parts) d = await d.getDirectoryHandle(p);
  return (await (await d.getFileHandle(last)).getFile()).text();
}, file);
const text = (page, file) => page.eval((f) => window.SilinxApp.S.docs.find((d) => d.path === f)?.editor?.getValue() ?? null, file);
const waitText = (page, file, t) => page.waitFor((f, v) => { const d = window.SilinxApp.S.docs.find((o) => o.path === f); return d?.editor?.getValue() === v && !d.dirty; }, [file, t], { what: `${file} shown, clean` });
// (typed as the user's: its autosave 0.8 s later)
const edit = (page, file, t) => page.eval((f, v) => window.SilinxApp.S.docs.find((d) => d.path === f).editor.setValue(v), file, t);
const lines = async (page) => (await page.consoleText()).split('\n');

uiTest('#9301 browser edition, a workspace folder: a file changed outside shown or asked about, never saved over; silinx.json merged', E, async (page) => {
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: FAKE(`${site.url}__test/fs-access-fake.js`) });
  await boot(page);
  await page.waitConsole(/This browser can keep the projects in a folder on the disk/);
  await page.eval(() => [...document.querySelectorAll('#console-log .ln-action')].find((b) => b.textContent === 'Choose a Workspace Folder…').click());
  await page.waitFor(() => window.Silinx.api?.storage?.().kind === 'folder' || !!localStorage.getItem('__remembered'), [], { what: 'the folder in use' });
  await page.menu('File', 'New Project…');
  await page.waitDialog('New Project Wizard');
  await page.dialogButton('Next >');
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'Out');
  await page.fill('.dlg-overlay .wiz-main select', 'blinky-fpga', { index: 0 });
  await page.fill('.dlg-overlay .wiz-main select', 'basys2', { index: 1 });
  await page.dialogButton('Next >');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project?.name === 'Out', [], { what: 'the project' });
  const file = await page.eval(() => window.SilinxApp.S.project.files.find((f) => /\.vhd$/.test(f.path) && f.role !== 'sim').path);
  await page.eval((f) => window.SilinxApp.openFile(f), file);
  await page.waitFor((f) => !!window.SilinxApp.S.docs.find((d) => d.path === f)?.editor, [file], { what: 'the editor' });
  const base = await text(page, file);

  // the page's own save: not told back
  await edit(page, file, `${base}-- mine\n`);
  await waitText(page, file, `${base}-- mine\n`);
  await new Promise((r) => setTimeout(r, 1500));
  assert.deepEqual((await lines(page)).filter((l) => /outside Silinx/.test(l)), []);

  // no changes in the editor: reloaded
  await outside(page, file, `${base}-- theirs 1\n`);
  await waitText(page, file, `${base}-- theirs 1\n`);
  await page.waitConsole(/\.vhd reloaded: changed outside Silinx\./);

  // changes in the editor, the disk's written just before its autosave: asked, the disk's not saved over meanwhile
  await edit(page, file, `${base}-- editor 1\n`);
  await outside(page, file, `${base}-- theirs 2\n`);
  assert.equal(await page.waitDialog('File Changed on Disk'), 'File Changed on Disk');
  await new Promise((r) => setTimeout(r, 1200));
  assert.equal(await onDisk(page, file), `${base}-- theirs 2\n`);
  await page.dialogButton('Load from Disk');
  await page.waitNoDialog();
  await waitText(page, file, `${base}-- theirs 2\n`);

  // silinx.json changed outside: said, and kept by the page's next save of it
  const pj = JSON.parse(await onDisk(page, 'silinx.json'));
  await outside(page, 'notes/theirs.txt', 'x');
  await outside(page, 'silinx.json', JSON.stringify({ ...pj, excluded: [...(pj.excluded || []), 'notes/theirs.txt'] }, null, 2));
  await page.waitConsole(/Changed outside Silinx: .*silinx\.json/);
  await page.waitFor(() => window.SilinxApp.S.project.excluded?.includes('notes/theirs.txt'), [], { what: 'the description read again' });

  // Keep the Editor's, in Portuguese
  await page.eval(() => localStorage.setItem('silinx.lang', 'pt'));
  await boot(page);
  await page.waitFor(() => document.documentElement.lang === 'pt' && window.Silinx.project?.name === 'Out', [], { what: 'the project again, in Portuguese' });
  await page.eval((f) => window.SilinxApp.openFile(f), file);
  await waitText(page, file, `${base}-- theirs 2\n`);
  await edit(page, file, `${base}-- editor 2\n`);
  await outside(page, file, `${base}-- theirs 3\n`);
  assert.equal(await page.waitDialog('Ficheiro Alterado no Disco'), 'Ficheiro Alterado no Disco');
  await page.dialogButton('Manter a do Editor');
  await page.waitNoDialog();
  await waitText(page, file, `${base}-- editor 2\n`);
  assert.equal(await onDisk(page, file), `${base}-- editor 2\n`);

  // deleted outside, no changes in the editor: closed
  await page.eval(() => localStorage.setItem('silinx.lang', 'en'));
  await outside(page, 'notes/theirs.txt', 'y');
  await page.eval(() => window.SilinxApp.openFile('notes/theirs.txt'));
  await waitText(page, 'notes/theirs.txt', 'y');
  await outside(page, 'notes/theirs.txt', null);
  await page.waitFor(() => !window.SilinxApp.S.docs.some((d) => d.path === 'notes/theirs.txt'), [], { what: 'its editor closed' });
  assert.deepEqual((await lines(page)).filter((l) => /^(ERROR|ERRO)/.test(l)), []);
}, { url: () => 'about:blank', skip: chromeOnly, timeout: 180000 });
