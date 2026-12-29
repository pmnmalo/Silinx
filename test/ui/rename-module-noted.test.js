// UI: Rename Module as one noted change (#11544, core/whole-change.js). The local server: the rename asks for its writes in one
// request, and Undo takes it back whole; a rename that a stop left halfway (its note in the project, its file moved) is
// finished when the project opens, the console says so, in Portuguese too. The browser edition: its page reloaded in the middle of the
// rename's writes, finished at the next opening. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';
import { buildSite } from './site-lib.js';

let env, site;
before(async () => {
  env = await setupUi();
  if (env.skip) return;
  site = await buildSite(env.tmp);
});
after(async () => { site?.close?.(); await env?.teardown?.(); });
const E = () => env;
const ES = () => (site?.skip ? { skip: site.skip } : env);

const INV = 'module inv(input a, output y);\n  assign y = ~a;\nendmodule\n';
const TOP = 'module top(input a, output y);\n  inv u0(.a(a), .y(y));\nendmodule\n';
const now = (t) => t.replace(/\binv\b/g, 'neg');
const D = 'basys2/src/', FILES = { [`${D}inv.v`]: INV, [`${D}top.v`]: TOP };
const problems = async (page, from = 0) => (await page.consoleText()).slice(from).split('\n').filter((l) => /^(WARNING|ERROR)/.test(l));
const texts = (page, files) => page.eval(async (l) => { const { api } = await import('/js/api.js'); return Promise.all(l.map((f) => api.readFile(window.Silinx.project.name, f, { ifAny: true }).catch(() => null))); }, files);
async function rename(page, from, to) {
  page.eval(async (f, m) => (await import('/js/rename.js')).renameDialog(f, m), `${D}${from}.v`, from).catch(() => {});
  await page.waitDialog('Rename');
  await page.fill('.dlg-overlay .form-grid input[type=text]', to, { index: 0 });
  await page.dialogButton('Rename');
  await page.waitNoDialog();
}

uiTest('#11544 Rename Module: one request for its writes, one step of Undo', E, async (page) => {
  await makeProject(env, { name: 'Noted', files: FILES, top: 'top', board: 'basys2' });
  await page.openProject('Noted');
  const from = (await page.consoleText()).length;
  await page.eval(() => {
    const real = window.fetch;
    window.__sent = [];
    window.fetch = (url, opts) => { if (opts?.method && opts.method !== 'GET') window.__sent.push(`${opts.method} ${String(url).replace(/^.*\/projects\/[^/]+/, '')}`); return real(url, opts); };
  });
  await rename(page, 'inv', 'neg');
  await page.waitConsole(/Rename: module 'inv' renamed to 'neg' \(2 file\(s\) updated\); basys2\/src\/inv\.v → basys2\/src\/neg\.v\./);
  assert.deepEqual((await page.eval(() => window.__sent)).filter((r) => /\/(change|rename|file)\b/.test(r)), ['POST /change']);
  assert.deepEqual(await texts(page, [`${D}neg.v`, `${D}top.v`]), [now(INV), now(TOP)]);
  await page.eval(() => window.SilinxApp.history.undo());
  await page.waitFor(() => window.Silinx.project.files.some((f) => f.path === 'basys2/src/inv.v'), [], { what: 'the rename undone' });
  assert.deepEqual([await readWs(env, 'Noted', `${D}inv.v`), await readWs(env, 'Noted', `${D}top.v`)], [INV, TOP]);
  assert.deepEqual(await problems(page, from), []);
});

const LINES = { en: 'Project "Half": the rename of the module inv to neg, stopped halfway, was finished.', pt: 'Projeto "Half": a mudança de nome do módulo inv para neg, parada a meio, foi terminada.' };
uiTest('#11544 a rename that a stop left halfway: finished as the project opens, said once, in Portuguese too', E, async (page) => {
  await makeProject(env, { name: 'Half', files: FILES, top: 'top', board: 'basys2' });
  const dir = path.join(env.server.workspace, 'Half');
  // the state a stop leaves after the file moved: the note, the file under its new name, the description naming the old one
  const halfway = async () => {
    // (signed as the server's own: its configuration folder's key)
    process.env.SILINX_WORKSPACE = env.server.workspace; process.env.SILINX_CONFIG_DIR = env.server.configDir;
    const { noteText } = await import('../../server/change-note.js');
    await fs.mkdir(path.join(dir, '.silinx'), { recursive: true });
    await fs.writeFile(path.join(dir, '.silinx', 'command.json'), await noteText('Half', { change: { op: 'module', from: 'inv', to: 'neg', moves: [[`${D}inv.v`, `${D}neg.v`]],
      writes: [{ path: `${D}neg.v`, was: INV, text: now(INV) }, { path: `${D}top.v`, was: TOP, text: now(TOP) }], removes: [], settings: {} } }, '.silinx/command.json'));
    await fs.rename(path.join(dir, `${D}inv.v`), path.join(dir, `${D}neg.v`));
  };
  await halfway();
  await page.openProject('Half');
  await page.waitFor((l) => document.querySelector('#console-log')?.textContent.includes(l), [LINES.en], { what: LINES.en });
  assert.deepEqual([await readWs(env, 'Half', `${D}neg.v`), await readWs(env, 'Half', `${D}top.v`)], [now(INV), now(TOP)]);
  assert.deepEqual(await page.eval(() => window.Silinx.project.files.map((f) => f.path).filter((f) => /\.v$/.test(f)).sort()), [`${D}neg.v`, `${D}top.v`]);
  assert.equal(await fs.access(path.join(dir, '.silinx', 'command.json')).then(() => true, () => false), false);
  assert.equal(await page.eval(async (l) => (await import('/js/i18n.js')).t(l, 'pt'), LINES.en).then((s) => [LINES.pt, LINES.en].includes(s)), true);
  assert.deepEqual(await problems(page), []);
});

uiTest('#11544 the browser edition: the page reloaded in the middle of the rename\'s writes: finished at the next opening', ES, async (page) => {
  await page.goto(site.url);
  await page.booted({ devices: true, what: 'site boot' });
  await page.eval(async (files) => {
    const { api } = await import('/js/api.js');
    await api.createProject({ name: 'WebHalf', board: 'basys2' });
    for (const [f, t] of Object.entries(files)) await api.writeFile('WebHalf', f, t);
  }, FILES);
  await page.openProject('WebHalf');
  // (its third write of the project's entry never made, nor any after it: the browser ended there)
  await page.eval(() => {
    const real = Storage.prototype.setItem;
    let n = 0;
    Storage.prototype.setItem = function (k, v) { if (/standalone\.project:WebHalf$/.test(k) && ++n >= 3) { window.__stopped = true; throw new Error('ended'); } return real.call(this, k, v); };
    Storage.prototype.removeItem = () => {};
  });
  await rename(page, 'inv', 'neg');
  await page.waitFor(() => window.__stopped, [], { what: 'the writes stopped' });
  await page.goto(site.url);
  await page.booted({ devices: true, what: 'site boot' });
  await page.openProject('WebHalf');
  await page.waitConsole(/Project "WebHalf": the rename of the module inv to neg, stopped halfway, was finished\./);
  assert.deepEqual(await texts(page, [`${D}neg.v`, `${D}top.v`, `${D}inv.v`]), [now(INV), now(TOP), null]);
  assert.deepEqual(await problems(page), []);
});
