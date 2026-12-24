// UI: the browser edition's Import Project… of a zip with a picture, a source in Latin-1 and a silinx.json with the
// logic analyzer's settings and a field of a newer Silinx (#9322, #9331): in a workspace folder the bytes are the zip's;
// in the browser's own storage the picture is left out, the console saying so (in Portuguese too); the settings and the
// field are kept in both. The exact warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { setupUi, uiTest, ROOT } from './harness.js';
import { buildSite } from './site-lib.js';
import { FILE, openImport } from './zip-helpers.js';
import { createZip } from '../../core/zip.js';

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

const PNG = [0x89, 0x50, 0x4e, 0x47, 0, 0xff];
const LATIN = [...Buffer.from('-- caf\xe9\nentity top is end;\narchitecture a of top is begin end;\n', 'latin1')];
const CAPTURE = { probes: ['a'], clock: 'a', depth: 512, pre: 0, trigger: { combine: 'and', conditions: [] } };
const REPLACED = 'WARNING: src/top.vhd: not valid UTF-8: read as Latin-1, its accents kept';

async function importZip(page) {
  const codec = { deflate: (d) => zlib.deflateRawSync(d), inflate: (d, l) => zlib.inflateRawSync(d, { maxOutputLength: l }) };
  const pj = { name: 'Pic', top: 'top', board: 'basys2-250', device: { family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' }, files: [{ path: 'src/top.vhd', lang: 'vhdl', role: 'design' }], constraints: 'constraints/top.ucf', capture: CAPTURE, futureField: 3 };
  const file = path.join(env.tmp, 'pic.zip');
  await fs.writeFile(file, await createZip([{ path: 'silinx.json', data: JSON.stringify(pj) }, { path: 'src/top.vhd', data: Uint8Array.from(LATIN) }, { path: 'docs/logo.png', data: Uint8Array.from(PNG) }], codec));
  await openImport(page);
  await page.setFiles(FILE, [file]);
  await page.fill('.dlg-overlay input[type=text]', 'Pic');
  await page.dialogButton('Import');
  await page.waitFor(() => window.Silinx.project?.name === 'Pic' && !document.querySelector('.dlg-overlay'), [], { timeout: 30000, what: 'the project imported' });
  // (the import's last lines, its warnings, are written once the project's opening has ended, #10507)
  await page.waitConsole(/Imported Silinx project 'Pic'/, { timeout: 30000 });
  assert.deepEqual(await page.eval(() => [window.Silinx.project.capture, window.Silinx.project.futureField, window.Silinx.project.trusted]), [CAPTURE, 3, false]);
}
// (a submenu's item, as test/ui/standalone.test.js)
async function subMenu(page, menu, item, sub) {
  // (the Silinx interface: View's Interface and Language are the header's Settings', #1314; no menu bar, #1321)
  let items;
  if (await page.eval(() => !!document.getElementById('settings-btn')?.getClientRects().length)) {
    await page.click('#settings-btn');
    await page.waitForSelector('body > .menu-popup .mi');
    items = await page.eval(() => [...document.querySelectorAll('body > .menu-popup > .mi .lbl')].map((l) => ({ label: l.textContent })));
  } else items = await page.openMenu(menu);
  await page.hover(await page.point('body > .menu-popup > .mi', { index: items.findIndex((x) => x.label === item) }));
  await page.waitForSelector('.menu-popup.sub .mi');
  const subs = await page.eval(() => [...document.querySelectorAll('.menu-popup.sub .mi .lbl')].map((l) => l.textContent));
  await page.click('.menu-popup.sub .mi', { index: subs.indexOf(sub) });
}
const warnings = async (page) => (await page.consoleText()).split('\n').filter((l) => /^(WARNING|ERROR|AVISO|ERRO)/.test(l));

uiTest('#9322 #9331 browser edition, a workspace folder: a zip\'s picture and Latin-1 source imported byte for byte; its capture kept', E, async (page) => {
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
    localStorage.setItem('silinx.standalone.storage', 'folder');
    const open = async () => (window.__folder ||= (await import(${JSON.stringify(`${site.url}__test/fs-access-fake.js`)})).fakeDirectory('Silinx-projects', { storage: localStorage, key: '__fakefs' }));
    window.showDirectoryPicker = open;
    window.SILINX_WORKSPACE_HANDLES = { load: open, save: async () => {} };
  })();` });
  await page.goto(site.url);
  await page.booted({ devices: true, what: 'site boot' });
  await page.waitFor(() => !!window.__folder, [], { what: 'the folder in use' });
  await importZip(page);
  const bytes = (f) => page.eval(async (p) => {
    const parts = `Pic/${p}`.split('/'), last = parts.pop();
    let d = window.__folder;
    for (const x of parts) d = await d.getDirectoryHandle(x);
    return [...new Uint8Array(await (await (await d.getFileHandle(last)).getFile()).arrayBuffer())];
  }, f);
  assert.deepEqual(await bytes('docs/logo.png'), PNG);
  assert.deepEqual(await bytes('src/top.vhd'), LATIN);
  assert.deepEqual(await warnings(page), [REPLACED]);
}, { url: () => 'about:blank' });

uiTest('#9322 #9331 browser edition, the browser\'s own storage: the picture left out, said, in Portuguese too; the capture kept', E, async (page) => {
  await page.goto(site.url);
  await page.booted({ devices: true, what: 'site boot' });
  await importZip(page);
  assert.ok(!(await page.eval(() => window.Silinx.diskTree)).includes('docs/logo.png'));
  assert.deepEqual(await warnings(page), [REPLACED, 'WARNING: docs/logo.png: not imported: the browser\'s storage keeps text files only']);
  await subMenu(page, 'View', 'Language', 'Português');
  await page.waitConsole(/docs\/logo\.png: não importado: o armazenamento do navegador guarda só ficheiros de texto/);
}, { url: () => 'about:blank' });
