// UI: the document in front after a Rename… (#6006). The reload that ends a rename has the project's new files a while
// before it ends; a document brought to the front then (by the user, a test) stays there: the rename put the one in
// front before it (the Design Summary) back over it. With no other document brought forward, the renamed file's editor
// in front before is in front again (#5250). No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const TOP = 'library ieee; use ieee.std_logic_1164.all;\nentity top is port (a : in std_logic; y : out std_logic); end;\narchitecture r of top is begin u: entity work.inv port map (a, y); end r;\n';
const INV = 'library ieee; use ieee.std_logic_1164.all;\nentity inv is port (a : in std_logic; y : out std_logic); end;\narchitecture r of inv is begin y <= not a; end r;\n';

// the project's reads of its sources held once the page's project has the file `file` (the reload's that ends the
// rename, its new files in; not the rename's own reads before), let go together
const holdSources = (page, name, file) => page.eval((n, f) => {
  const real = window.__realFetch || (window.__realFetch = window.fetch);
  window.__held = [];
  window.fetch = (url, opts) => (window.__hold && String(url) === `/api/projects/${encodeURIComponent(n)}/sources` && (!opts?.method || opts.method === 'GET')
    && window.Silinx.project?.files?.some((x) => x.path === f)
    ? new Promise((r) => window.__held.push(r)).then(() => real(url, opts)) : real(url, opts));
  window.__hold = true;
}, name, file);
const letGo = (page) => page.eval(() => { window.__hold = false; for (const r of window.__held.splice(0)) r(); });

// Rename… of the file `file` to `to`, its entity kept, as the Files view's dialog does
async function rename(page, file, to) {
  page.eval(async (f) => (await import('/js/rename.js')).renameDialog(f), file).catch(() => {});
  await page.waitDialog('Rename');
  await page.fill('.dlg-overlay .form-grid input[type=text]', to, { index: 1 });
  await page.dialogButton('Rename');
  await page.waitNoDialog();
}
// the rename ended: its line written, the reloads asked done, its documents back
async function renamed(page, line) {
  await page.waitFor((l) => document.querySelector('#console-log')?.textContent.includes(l), [line], { what: line });
  await page.eval(async () => { await (await import('/js/project.js')).currentProject(); await new Promise((r) => setTimeout(r, 100)); });
}
const active = (page) => page.eval(() => window.Silinx.active?.id);

uiTest('#6006 Rename…: a document brought to the front while the rename still reads the project stays in front, the renamed file\'s editor reopened behind it; the renamed file in front alone: in front again; no warnings', E, async (page) => {
  await makeProject(env, { name: 'RenFront', files: { 'basys2/src/top.vhd': TOP, 'basys2/src/inv.vhd': INV }, top: 'top', board: 'basys2' });
  await page.openProject('RenFront');
  await page.eval(() => window.SilinxApp.openSummary());   // (not opened with the project since #8388)
  await page.waitFor(() => window.Silinx.active?.id === 'summary', [], { what: 'the Design Summary in front' });
  const n = (await page.consoleText()).split('\n').length;

  // the Design Summary in front; top.vhd opened while the rename's reload is held, its new file already in the project
  await holdSources(page, 'RenFront', 'basys2/src/inv_r.vhd');
  await rename(page, 'basys2/src/inv.vhd', 'basys2/src/inv_r.vhd');
  await page.waitFor(() => window.__held.length >= 1 && window.Silinx.project.files.some((f) => f.path === 'basys2/src/inv_r.vhd'), [], { what: 'the reload held, the new file in' });
  await page.eval(() => window.SilinxApp.openFile('basys2/src/top.vhd'));
  await page.waitFor(() => window.Silinx.active?.id === 'file:basys2/src/top.vhd' && window.Silinx.active.editor);
  await letGo(page);
  await renamed(page, 'Rename: basys2/src/inv.vhd → basys2/src/inv_r.vhd.');
  assert.equal(await active(page), 'file:basys2/src/top.vhd', 'top.vhd stays in front, not the Design Summary');
  assert.ok(await page.eval(() => !!window.Silinx.active.editor.getValue), 'its editor');

  // the renamed file's editor in front; top.vhd brought forward while the reload is held: top.vhd in front, the
  // renamed file's editor reopened behind it
  await page.eval(() => window.SilinxApp.openFile('basys2/src/inv_r.vhd'));
  await page.waitFor(() => window.Silinx.active?.id === 'file:basys2/src/inv_r.vhd' && window.Silinx.active.editor);
  await holdSources(page, 'RenFront', 'basys2/src/inv2.vhd');
  await rename(page, 'basys2/src/inv_r.vhd', 'basys2/src/inv2.vhd');
  await page.waitFor(() => window.__held.length >= 1, [], { what: 'the reload held' });
  await page.eval(() => window.SilinxApp.openFile('basys2/src/top.vhd'));
  await page.waitFor(() => window.Silinx.active?.id === 'file:basys2/src/top.vhd');
  await letGo(page);
  await renamed(page, 'Rename: basys2/src/inv_r.vhd → basys2/src/inv2.vhd.');
  assert.equal(await active(page), 'file:basys2/src/top.vhd', 'top.vhd stays in front');
  assert.deepEqual(await page.eval(() => window.Silinx.docs.map((d) => d.id)), ['summary', 'file:basys2/src/top.vhd', 'file:basys2/src/inv2.vhd'], 'inv2.vhd reopened where its tab was');

  // nothing brought forward meanwhile: the renamed file's editor in front again (#5250)
  await page.eval(() => window.SilinxApp.openFile('basys2/src/inv2.vhd'));
  await page.waitFor(() => window.Silinx.active?.id === 'file:basys2/src/inv2.vhd' && window.Silinx.active.editor);
  await rename(page, 'basys2/src/inv2.vhd', 'basys2/src/inv3.vhd');
  await renamed(page, 'Rename: basys2/src/inv2.vhd → basys2/src/inv3.vhd.');
  assert.equal(await active(page), 'file:basys2/src/inv3.vhd', 'the renamed file in front again');

  assert.deepEqual((await page.consoleText()).split('\n').slice(n - 1).filter((l) => /^(WARNING|ERROR)/.test(l)), [], 'no warnings');
});
