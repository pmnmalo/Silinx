// UI (#9934): commands given while a second project opens, its files not read yet: nothing of the project before is left to
// act on once the new one is the open one, a command chosen before on the old one's row is not done (said), and Add Source
// waits for the new project's list, asking before it replaces a file. An opening that fails halfway: said, no project open,
// the Start page. In the local server and in the browser edition, the opening held at its reads by the test (no delay).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject, readWs, chromeOnly } from './harness.js';
import { buildSite } from './site-lib.js';
import { openImport, setFolder } from './zip-helpers.js';
import { pickSourceType } from './new-source-helpers.js';
import { memStorage } from '../fixtures/mem-storage.js';
import { browserStore, projectOps } from '../../web/js/project-store.js';

const src = (name, mark) => `-- ${mark}\nlibrary ieee; use ieee.std_logic_1164.all;\nentity ${name} is port (a : in std_logic; y : out std_logic); end ${name};\narchitecture r of ${name} is begin y <= a; end r;\n`;
const SAME = 'xc3s250e/src/same.vhd', ONLY = 'xc3s250e/src/only.vhd';
const A = { [SAME]: src('same', 'A same') }, B = { [SAME]: src('same', 'B same'), [ONLY]: src('only', 'B only') };

let env, site;
before(async () => {
  env = await setupUi();
  if (!env.skip) site = await buildSite(env.tmp);
});
after(async () => { site?.close?.(); await env?.teardown?.(); });

// the two projects made in an edition, its page on them, and a project's files as it keeps them
const SERVER = {
  id: 'local server', env: () => env, url: undefined,
  async make(page, a, b) {
    await makeProject(env, { name: a, files: A, top: 'same' });
    await makeProject(env, { name: b, files: B, top: 'only' });
  },
  text: (page, name, f) => readWs(env, name, f).catch(() => null),
};
const BROWSER = {
  id: 'browser edition', env: () => (site?.skip ? { skip: site.skip } : env), url: () => 'about:blank',
  async make(page, a, b) {
    const ls = memStorage(), store = browserStore(ls), ops = projectOps(() => store);
    for (const [name, files, top] of [[a, A, 'same'], [b, B, 'only']]) {
      await ops.create({ name });
      for (const [f, t] of Object.entries(files)) await ops.writeFile(name, f, t);
      await ops.saveProject(name, { ...await ops.project(name), top });
    }
    await page.goto(site.url);
    await page.booted({ devices: true, what: 'site boot' });
    await page.eval((all) => { for (const [k, v] of all) localStorage.setItem(k, v); }, [...ls.m]);
  },
  text: (page, name, f) => page.eval((n, p) => JSON.parse(localStorage.getItem(`silinx.standalone.project:${n}`)).files[p] ?? null, name, f),
};

// Every read of a project held from now on (the server's requests, the browser edition's lock), or from the moment the
// project `name` is the open one; let go by release()
const hold = (page, name = null) => page.eval((n) => {
  let let_go;
  const w = window.__hold = { on: !n, waiting: 0, gone: new Promise((r) => { let_go = r; }), go: () => { w.on = false; let_go(); } };
  const wait = async () => { if (w.on) { w.waiting++; await w.gone; } };
  const f = window.fetch, L = window.LockManager?.prototype, r = L?.request;
  window.fetch = async (u, o) => { if ((o?.method ?? 'GET') === 'GET' && /\/api\/projects\/[^/]+$/.test(new URL(String(u?.url ?? u), location.href).pathname)) await wait(); return f(u, o); };
  if (r && !document.querySelector('script[type="module"][src$="/js/app.js"]')) L.request = async function (...a) { await wait(); return r.apply(this, a); };
  if (n) { let p = window.Silinx.project; Object.defineProperty(window.Silinx, 'project', { configurable: true, enumerable: true, get: () => p, set: (v) => { p = v; if (v?.name === n) w.on = true; } }); }
}, name);
const open = (page, name) => page.eval((n) => { window.__open = window.SilinxApp.openProject(n); }, name);
const held = (page) => page.waitFor(() => window.__hold.waiting > 0, [], { what: 'the opening held' });
const release = (page) => page.eval(async () => { window.__hold.go(); await window.__open; });
const rows = (page) => page.eval(() => [...document.querySelectorAll('#hier .row .lbl')].map((e) => e.textContent.trim()));
const errors = async (page) => (await page.consoleText()).split('\n').filter((l) => /^\s*(ERROR|WARNING|ERRO|AVISO)/.test(l));
const dialog = (page, title) => page.eval((t) => [...document.querySelectorAll('.dlg-overlay')].some((d) => d.textContent.includes(t)), title);

// Every read of a project failing from the moment `name` is the open one, as those a reload cuts (the browser edition's, its storage's:
// the reads that take its lock and the drawings' check's, as it is, which take none, #12033)
const cut = (page, name) => page.eval((n) => {
  let on = false, p = window.Silinx.project;
  const f = window.fetch, G = window.Storage.prototype, r = G.getItem, fail = () => { throw new TypeError('the request was cut'); };
  window.fetch = async (u, o) => { if (on && (o?.method ?? 'GET') === 'GET' && /\/api\/projects\/[^/]+$/.test(new URL(String(u?.url ?? u), location.href).pathname)) fail(); return f(u, o); };
  if (!document.querySelector('script[type="module"][src$="/js/app.js"]')) G.getItem = function (k) { if (on && k.startsWith('silinx.standalone.project:')) fail(); return r.call(this, k); };
  Object.defineProperty(window.Silinx, 'project', { configurable: true, enumerable: true, get: () => p, set: (v) => { p = v; on = v?.name === n; } });
}, name);
// the browser edition's record of `name` gone from the moment it is the open one
const goneOnceOpen = (page, name) => page.eval((n) => {
  let p = window.Silinx.project;
  Object.defineProperty(window.Silinx, 'project', { configurable: true, enumerable: true, get: () => p, set: (v) => { p = v; if (v?.name === n) localStorage.removeItem(`silinx.standalone.project:${n}`); } });
}, name);
const said = (why) => [`WARNING: the drawings' HDL files not checked: ${why}`, `ERROR: Open Project: ${why}`];
SERVER.cut = said('the Silinx server is not running (start it with: node bin/silinx.js serve)');
BROWSER.cut = said('the browser storage could not be read (the request was cut)');
const last = (page) => page.eval(() => [localStorage, sessionStorage].map((s) => s.getItem(Object.keys(s).find((k) => /lastProject$/.test(k)) ?? 'silinx.lastProject')));

for (const ed of [SERVER, BROWSER]) {
  const ui = (name, fn) => uiTest(`#9934 ${ed.id}: ${name}`, ed.env, fn, { url: ed.url, timeout: 240000 });

  ui('Remove chosen on the project before\'s row as another opens: not done, said; the new one\'s file of that name kept', async (page) => {
    await ed.make(page, 'RemA', 'RemB');
    await page.openProject('RemA');
    await hold(page);
    await open(page, 'RemB');
    await held(page);
    // (RemA still the open one, its rows shown)
    await page.treeRow('#hier', 'same', { right: true });
    await page.click('body > .menu-popup .mi', { text: 'Remove' });
    await release(page);
    // (the code before: its question, answered once the other project is open)
    const asked = await page.waitFor(() => (document.querySelector('.dlg-overlay') ? 'asked' : /Remove: Not done/.test(window.__console()) && 'refused'), [], { what: 'asked, or refused' });
    if (asked === 'asked') { await page.dialogButton('Remove and Delete File'); await page.waitNoDialog(); await page.waitConsole(/same\.vhd/); }
    assert.equal(await ed.text(page, 'RemB', SAME), B[SAME]);
    assert.equal(await ed.text(page, 'RemA', SAME), A[SAME]);
    assert.equal(asked, 'refused');
    assert.deepEqual(await errors(page), ['ERROR: Remove: Not done: another project was opened meanwhile.']);
    assert.ok((await rows(page)).includes('only'));
  });

  ui('the new one the open one, its files not read yet: no row of the project before; Add Source waits, and asks before replacing its file', async (page) => {
    await ed.make(page, 'AddA', 'AddB');
    await page.openProject('AddA');
    await hold(page, 'AddB');
    await open(page, 'AddB');
    await held(page);
    const during = await page.eval(() => [window.Silinx.project.name, window.Silinx.diskTree.length]);
    const shown = await rows(page);
    // (the palette's: page.menu() runs a menu's action itself in the browser edition's one file, not through the page's runner)
    await page.key('k', { modifiers: 2 });
    await page.waitFor(() => document.querySelector('.pal-input'), [], { what: 'the palette' });
    await page.eval(() => { const i = document.querySelector('.pal-input'); i.value = 'Add Source'; i.dispatchEvent(new Event('input')); });
    await page.key('Enter');
    await page.waitFor(() => !document.querySelector('.pal-overlay'), [], { what: 'the palette closed' });
    const early = await page.eval(async () => { for (let i = 0; i < 20; i++) await new Promise((r) => requestAnimationFrame(r)); return !!document.querySelector('.dlg-overlay'); });
    if (!early) await release(page);
    await page.waitDialog('Add Source');
    await pickSourceType(page, 'Module (HDL)');
    await page.fill('.dlg-overlay .add-source-name input[type=text]', 'only');
    await page.dialogButton('Next >');
    // (asked as its page is left; the code before: not asked, written)
    const two = () => document.querySelectorAll('.dlg-overlay').length > 1;
    await page.waitFor(() => document.querySelectorAll('.dlg-overlay').length > 1 || document.querySelector('.dlg-overlay .wiz-main h3')?.textContent === 'Define Module', [], { what: 'its replacing asked, or the next page' });
    if (!await page.eval(two)) { await page.dialogButton('Finish'); await page.waitNoDialog(); }
    if (early) await release(page);
    assert.equal(await ed.text(page, 'AddB', ONLY), B[ONLY], 'not replaced without asking');
    assert.ok(await dialog(page, `${ONLY} already exists.`));
    await page.dialogButton('Cancel');
    await page.dialogButton('Cancel');
    await page.waitNoDialog();
    assert.deepEqual([during, shown, early], [['AddB', 0], [], false]);
    assert.equal(await ed.text(page, 'AddB', ONLY), B[ONLY]);
    assert.deepEqual(await errors(page), []);
  });

  ui('an opening that fails once the new one is the open one: said, no project open, the Start page; the next opens', async (page) => {
    await ed.make(page, 'FailA', 'FailB');
    await page.openProject('FailA');
    // (its folder, or its record, gone meanwhile, before the drawings' check reads it)
    if (ed === SERVER) {
      await hold(page, 'FailB');
      await open(page, 'FailB');
      await held(page);
      await env.server.api('DELETE', '/api/projects/FailB');
      await release(page);
    } else {
      await goneOnceOpen(page, 'FailB');
      await open(page, 'FailB');
      await page.eval(() => window.__open);
    }
    await page.waitConsole(/^ERROR: Open Project: .*FailB/m);
    assert.deepEqual(await page.eval(() => [window.Silinx.project, document.getElementById('left').dataset.page, document.title.includes('Fail')]), [null, 'start', false]);
    assert.deepEqual((await errors(page)).map((l) => l.replace(/no project 'FailB'.*|project 'FailB' not found.*/, 'gone')), ["WARNING: the drawings' HDL files not checked: gone", 'ERROR: Open Project: gone']);
    await page.openProject('FailA');
    assert.ok((await rows(page)).includes('same'));
    assert.equal(await ed.text(page, 'FailA', SAME), A[SAME]);
  });

  // (#11241: a reload cuts the requests of an opening still under way, which the page being left takes for a failure)
  uiTest(`#11241 ${ed.id}: an opening whose reads fail is still this tab's last project: a reload opens it; Close Project forgets it`, ed.env, async (page) => {
    await ed.make(page, 'CutA', 'CutB');
    await page.openProject('CutA');
    await cut(page, 'CutB');
    await page.eval(() => window.SilinxApp.openProject('CutB'));
    assert.deepEqual(await page.eval(() => [window.Silinx.project, document.getElementById('left').dataset.page]), [null, 'start']);
    assert.deepEqual(await errors(page), ed.cut);
    assert.deepEqual(await last(page), ['CutB', 'CutB']);
    await page.reload();
    await page.waitFor(() => window.Silinx.project?.name === 'CutB', [], { what: 'the project opened by the reload' });
    await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((e) => e.textContent.trim() === 'only'), [], { what: 'its modules' });
    assert.deepEqual(await errors(page), []);
    // (closed: none in this tab, nor in a new one)
    await page.eval(() => window.SilinxApp.closeProject());
    assert.deepEqual(await last(page), [null, '']);
    await page.reload();
    assert.deepEqual(await page.eval(() => [window.Silinx.project, document.getElementById('left').dataset.page]), [null, 'start']);
    assert.deepEqual(await errors(page), []);
  }, { url: ed.url, timeout: 240000 });

  // (an opening saves what is open without asking; it asks only of a document that cannot be saved)
  ui('a source changed, another project opened before it is saved: saved in its own project; one that cannot be saved asked about, No keeps the project open', async (page) => {
    await ed.make(page, 'SavA', 'SavB');
    await page.openProject('SavA');
    const edit = async (first) => {
      await page.eval((f) => window.SilinxApp.openFile(f), SAME);
      await page.waitFor((f) => window.Silinx.active?.path === f && window.Silinx.active.editor, [SAME], { what: 'the source' });
      await page.eval((l) => { const d = window.Silinx.active; d.editor.setValue(`${l}\n${d.editor.getValue()}`); clearTimeout(d._autosave); }, first);
      assert.equal(await page.eval(() => window.Silinx.active.dirty), true);
    };
    await edit('-- changed');
    await page.eval(() => window.SilinxApp.openProject('SavB'));
    assert.equal(await page.eval(() => window.Silinx.project.name), 'SavB');
    assert.equal(await ed.text(page, 'SavA', SAME), `-- changed\n${A[SAME]}`);
    assert.equal(await ed.text(page, 'SavB', SAME), B[SAME]);
    assert.deepEqual(await errors(page), []);
    // (a command chosen while the question is up waits; the question is answered all the same)
    await edit('-- not saved');
    await page.eval(() => { window.Silinx.active.save = async () => { throw new Error('the disk is full'); }; window.__open = window.SilinxApp.openProject('SavA'); });
    await page.waitDialog('Close');
    await page.dialogButton('No');
    await page.eval(() => window.__open);
    assert.deepEqual(await page.eval(() => [window.Silinx.project.name, window.Silinx.active.dirty]), ['SavB', true]);
    await addSource(page);
    await page.eval(() => { window.__open = window.SilinxApp.openProject('SavA'); });
    await page.waitDialog('Close');
    await page.dialogButton('Yes');
    await page.eval(() => window.__open);
    assert.equal(await page.eval(() => window.Silinx.project.name), 'SavA');
    assert.equal(await ed.text(page, 'SavB', SAME), B[SAME]);
    for (const l of await errors(page)) assert.match(l, /cannot save .*same\.vhd: the disk is full/);
  });
}

// (#12033: the check reads the project as it is, once the opening's own read migrated it)
uiTest('#12033 browser edition: an HDL file changed while its project was closed is made again from its drawing at each opening, a warning', BROWSER.env, async (page) => {
  const N = 'StaleB', V = 'basys2/src/lamps.vhd', edit = (mark) => page.eval((n, f, m) => { const k = `silinx.standalone.project:${n}`, p = JSON.parse(localStorage.getItem(k)); p.files[f] = p.files[f].replace('library', `-- ${m}\nlibrary`); localStorage.setItem(k, JSON.stringify(p)); }, N, V, mark);
  const { project: json, files } = await env.server.api('GET', '/api/templates/traffic-fpga/files');
  const ls = memStorage(), store = browserStore(ls);
  await projectOps(() => store, { 'traffic-fpga': { json, files } }).create({ name: N, template: 'traffic-fpga' });
  await page.goto(site.url);
  await page.booted({ devices: true, what: 'site boot' });
  await page.eval((all) => { for (const [k, v] of all) localStorage.setItem(k, v); }, [...ls.m]);
  const lamps = await BROWSER.text(page, N, V);
  assert.match(lamps, /library/);
  for (const k of [1, 2]) {
    await edit(`closed ${k}`);
    assert.notEqual(await BROWSER.text(page, N, V), lamps);
    await page.openProject(N);
    assert.equal(await BROWSER.text(page, N, V), lamps);
    assert.deepEqual((await errors(page)).slice(-1).map((l) => l.trim().replace(/version \d+/, 'version n')), [`WARNING: ${V} was changed outside Silinx: made again from basys2/src/lamps.bool.json, the drawing being its source; the changed file is kept in version n ("${V} changed outside Silinx").`]);
    await page.eval(() => window.SilinxApp.closeProject());
  }
  assert.ok((await errors(page)).every((l) => l.includes(V)));
}, { url: BROWSER.url, timeout: 240000 });

uiTest('#11241 a project that cannot be opened: its error and the Start page, after each reload too, and another opens from there', () => env, async (page) => {
  await SERVER.make(page, 'BadA', 'BadB');
  await page.openProject('BadA');
  await page.eval(() => { for (const s of [localStorage, sessionStorage]) s.setItem('silinx.lastProject', 'BadB'); });
  // (its first read answered, those after it not: it fails once it is the open one, in every page from now on)
  const script = await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `{ let n = 0; const f = window.fetch;
    window.fetch = async (u, o) => { if ((o?.method ?? 'GET') === 'GET' && /\\/api\\/projects\\/BadB$/.test(new URL(String(u?.url ?? u), location.href).pathname) && n++) throw new TypeError('the request was cut'); return f(u, o); }; }` });
  // the project open, the side panel's page and tab shown, its recent projects drawn
  const start = async () => {
    await page.waitFor(() => document.querySelector('#start-page [data-recent=BadA]'), [], { what: 'the Start page drawn' });
    return page.eval(() => [window.Silinx.project, ...['.left-page:not([hidden])', '#left-tabs .tab.active'].map((q) => [...document.querySelectorAll(q)].map((e) => e.dataset.page).join())]);
  };
  for (const time of ['first', 'second']) {
    await page.reload();
    await page.waitConsole(/^ERROR: Open Project: /m);
    assert.deepEqual(await start(), [null, 'start', 'start'], time);
    assert.deepEqual(await errors(page), SERVER.cut, time);
    assert.deepEqual(await last(page), ['BadB', 'BadB'], time);
  }
  await page.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: script.identifier });
  // (its silinx.json damaged: not read at all)
  fs.writeFileSync(path.join(env.server.workspace, 'BadB', 'silinx.json'), 'no JSON');
  await page.reload();
  await page.waitConsole(/^ERROR: Open Project: /m);
  assert.deepEqual(await start(), [null, 'start', 'start']);
  const bad = await errors(page);
  assert.equal(bad.length, 1, bad.join('\n'));
  assert.match(bad[0], /^ERROR: Open Project: .*BadB/);
  await page.click('#start-page [data-recent=BadA] a');
  await page.waitFor(() => window.Silinx.project?.name === 'BadA' && [...document.querySelectorAll('#hier .row .lbl')].some((e) => e.textContent.trim() === 'same'), [], { what: 'another project opened from the Start page' });
  assert.deepEqual(await last(page), ['BadA', 'BadA']);
  assert.deepEqual(await errors(page), bad);
}, { skip: chromeOnly });   // (Page.addScriptToEvaluateOnNewDocument)

const addSource = async (page) => { await page.menu('Project', 'Add Source…'); await page.waitDialog('Add Source'); await page.dialogButton('Cancel'); await page.waitNoDialog(); };
uiTest('#9934 the commands run again however an opening ends: refused while a process runs, a project that is not there, two one after the other', () => env, async (page) => {
  await SERVER.make(page, 'EndA', 'EndB');
  await page.openProject('EndA');
  await page.eval(async () => { window.Silinx.busy = true; try { await window.SilinxApp.openProject('EndB'); } finally { window.Silinx.busy = false; } });
  await addSource(page);
  await page.eval(() => window.SilinxApp.openProject('NotThere'));
  await addSource(page);
  assert.equal(await page.eval(() => window.Silinx.project.name), 'EndA');
  assert.ok((await rows(page)).includes('same'), 'the project before kept');
  await page.eval(() => Promise.all([window.SilinxApp.openProject('EndB'), window.SilinxApp.openProject('EndA')]));
  await addSource(page);
  const said = await errors(page);
  assert.equal(said.length, 2);
  assert.equal(said[0], 'ERROR: Open Project: A process is running: stop it (or wait for it to finish) first.');
  assert.match(said[1], /^ERROR: Open Project: .*NotThere/);
});

// Remove's question open on the module `same` of the open project, then the project `name` asked for
const askThenOpen = async (page, name) => {
  await page.treeRow('#hier', 'same', { right: true });
  await page.click('body > .menu-popup .mi', { text: 'Remove' });
  await page.waitDialog('Remove Source');
  await open(page, name);
};
for (const ed of [SERVER, BROWSER]) {
  uiTest(`#9938 ${ed.id}: Remove's question answered after another project was asked for: done in its own project, the other's file of that name kept, then opened; Close Project the same`, ed.env, async (page) => {
    await ed.make(page, 'AskA', 'AskB');
    await page.openProject('AskA');
    await askThenOpen(page, 'AskB');
    await page.dialogButton('Remove and Delete File');
    await page.eval(() => window.__open);
    assert.equal(await page.eval(() => window.Silinx.project.name), 'AskB');
    assert.deepEqual([await ed.text(page, 'AskA', SAME), await ed.text(page, 'AskB', SAME)], [null, B[SAME]]);
    assert.ok((await rows(page)).includes('same'));
    // Close Project while Remove asks: the file removed, then the project closed
    await page.treeRow('#hier', 'same', { right: true });
    await page.click('body > .menu-popup .mi', { text: 'Remove' });
    await page.waitDialog('Remove Source');
    await page.eval(() => { window.__open = window.SilinxApp.closeProject(); });
    await page.dialogButton('Remove and Delete File');
    await page.eval(() => window.__open);
    assert.equal(await page.eval(() => window.Silinx.project), null);
    assert.deepEqual([await ed.text(page, 'AskB', SAME), await ed.text(page, 'AskB', ONLY)], [null, B[ONLY]]);
    assert.deepEqual(await errors(page), []);
  }, { url: ed.url, timeout: 240000 });
}

uiTest('#9938 Remove\'s question not answered in 30 s: the project stays open, said, in Portuguese too; answered then, done in it', () => env, async (page) => {
  await SERVER.make(page, 'LateA', 'LateB');
  await page.openProject('LateA');
  // (the 30 s of the wait at once)
  await page.eval(() => { const real = window.setTimeout; window.setTimeout = (f, ms, ...a) => real(f, ms === 30000 ? 0 : ms, ...a); });
  await askThenOpen(page, 'LateB');
  await page.eval(() => window.__open);
  assert.equal(await page.eval(() => window.Silinx.project.name), 'LateA');
  const said = 'Not finished: project "LateA" stays open. Finish it, or wait for it, then try again; if it never ends, reload the page: what is saved is kept.';
  assert.deepEqual(await errors(page), [`ERROR: Remove: ${said}`]);
  assert.equal(await page.eval(async (m) => { const { t, setLanguage } = await import('/js/i18n.js'); setLanguage('pt'); try { return t(m); } finally { setLanguage('en'); } }, said), 'Não terminou: o projeto "LateA" fica aberto. Termine-o, ou espere que termine, e tente de novo; se nunca terminar, recarregue a página: o que está gravado mantém-se.');
  await page.dialogButton('Remove and Delete File');
  await page.waitFor(() => !window.Silinx.actions, [], { what: 'the command ended' });
  assert.deepEqual([await SERVER.text(page, 'LateA', SAME), await SERVER.text(page, 'LateB', SAME)], [null, B[SAME]]);
  // (the commands run again, and the other project opens)
  await page.eval(() => window.SilinxApp.openProject('LateB'));
  assert.equal(await page.eval(() => window.Silinx.project.name), 'LateB');
  assert.equal((await errors(page)).length, 1);
});

// a command of the open project running in the page's own way, held before it writes the file `f` of the open project,
// whichever it is then (as the page's commands write), until window.__write()
const slowCommand = (page, f) => page.eval(async (p) => {
  const { runAction } = await import('/js/ui.js'), { api } = await import('/js/api.js');
  const gate = new Promise((r) => { window.__write = r; });
  window.__slow = runAction('Replace in Project', async () => { await gate; await api.writeFile(window.Silinx.project.name, p, '-- the slow command\n'); });
}, f);
const SLOW = '-- the slow command\n';

uiTest('#9938 a slow command of A, B and then C asked for: said at once what is waited for; its file written in A, nothing in B nor C, and C the open one', () => env, async (page) => {
  await SERVER.make(page, 'SlowA', 'SlowB');
  await makeProject(env, { name: 'SlowC', files: B, top: 'only' });
  await page.openProject('SlowA');
  await slowCommand(page, SAME);
  // (let go once the wait is said, or, the code before, once the last project is open)
  await page.eval(() => { const o = window.SilinxApp.openProject; window.__open = Promise.all([o('SlowB'), o('SlowC')]); });
  await page.waitFor(() => window.Silinx.project.name === 'SlowC' || /is left once this has ended/.test(window.__console()), [], { what: 'the wait said' });
  const at = await page.eval(() => window.Silinx.project.name);
  await page.eval(async () => { window.__write(); await window.__slow; await window.__open; });
  assert.deepEqual(await Promise.all(['SlowA', 'SlowB', 'SlowC'].map((n) => readWs(env, n, SAME))), [SLOW, B[SAME], B[SAME]]);
  assert.equal(at, 'SlowA');
  assert.equal(await page.eval(() => window.Silinx.project.name), 'SlowC');
  const lines = (await page.consoleText()).split('\n').filter((l) => /Replace in Project/.test(l));
  assert.deepEqual(lines.map((l) => l.trim()), ['INFO: Replace in Project: Project "SlowA" is left once this has ended.']);
  assert.deepEqual(await errors(page), []);
});

uiTest('#9938 a command that never ends: the project stays open, said; the page reloaded, as it says, what was saved kept, the other project opens', () => env, async (page) => {
  await SERVER.make(page, 'StuckA', 'StuckB');
  await page.openProject('StuckA');
  await page.eval(async (f) => (await import('/js/api.js')).api.writeFile('StuckA', f, '-- saved\n'), SAME);
  await slowCommand(page, SAME);
  await page.eval(() => { const real = window.setTimeout; window.setTimeout = (f, ms, ...a) => real(f, ms === 30000 ? 0 : ms, ...a); });
  await page.eval(() => window.SilinxApp.openProject('StuckB'));
  assert.equal(await page.eval(() => window.Silinx.project.name), 'StuckA');
  assert.match((await errors(page)).join('\n'), /^ERROR: Replace in Project: Not finished: project "StuckA" stays open\..* reload the page: what is saved is kept\.$/);
  await page.goto(env.server.url);
  await page.booted({ devices: true, what: 'the page reloaded' });
  await page.openProject('StuckB');
  assert.equal(await page.eval(() => window.Silinx.project.name), 'StuckB');
  assert.deepEqual([await readWs(env, 'StuckA', SAME), await readWs(env, 'StuckB', SAME)], ['-- saved\n', B[SAME]]);
});

uiTest('#9934 Import Project, which opens a project itself, does not wait on it; Rename Project ends too', () => env, async (page) => {
  await SERVER.make(page, 'SelfA', 'SelfB');
  await page.openProject('SelfA');
  await page.menu('File', 'Rename Project…');
  await page.waitDialog('Rename Project');
  await page.fill('.dlg-overlay input[type=text]', 'SelfC');
  await page.dialogButton('Rename');
  await page.waitFor(() => window.Silinx.project?.name === 'SelfC' && !window.Silinx.actions, [], { what: 'renamed, the command ended' });
  await addSource(page);
  await openImport(page);
  await setFolder(page, path.join(env.server.workspace, 'SelfB'));
  await page.waitFor(() => /silinx\.json/.test(document.querySelector('.dlg-overlay').textContent), [], { what: 'the folder read' });
  await page.fill('.dlg-overlay input[type=text]', 'SelfD');
  await page.dialogButton('Import');
  await page.waitFor(() => window.Silinx.project?.name === 'SelfD' && !window.Silinx.actions, [], { what: 'imported, the command ended' });
  await addSource(page);
  assert.deepEqual(await errors(page), []);
});

// a board placed on the open bench by the user, its autosave held back
const placeBoard = (page) => page.eval(async () => {
  const d = window.Silinx.active, m = d.circuitEditor.getModel();
  d.circuitEditor.setModel({ ...m, parts: [...m.parts, { id: 'F1', type: 'fpga-basys2', x: 0, y: 40, label: 'fpga' }] });
  (await import('/js/app.js')).setDirty(d, true);
  clearTimeout(d._autosave);
});
const openBench = async (page) => {
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor(() => window.Silinx.active?.circuitEditor, [], { what: 'the bench' });
};
const placed = async (name) => JSON.parse(await readWs(env, name, 'bench.circ.json')).parts.some((p) => p.type === 'fpga-basys2');

uiTest('#9934 a board placed on the bench, another project opened before it is saved: placed in its own project, whose command the opening waits for', () => env, async (page) => {
  await makeProject(env, { name: 'PlaceA', template: 'traffic-circuit' });
  await makeProject(env, { name: 'PlaceB', template: 'traffic-circuit' });
  const bench = await readWs(env, 'PlaceB', 'bench.circ.json');
  await page.openProject('PlaceA');
  await openBench(page);
  await placeBoard(page);
  await page.eval(() => window.SilinxApp.openProject('PlaceB'));
  assert.equal(await page.eval(() => window.Silinx.project.name), 'PlaceB');
  assert.equal(await placed('PlaceA'), true);
  assert.equal(await readWs(env, 'PlaceB', 'bench.circ.json'), bench);
  assert.ok((await page.consoleText()).includes('PlaceA: on its bench now: Digilent Basys2 (basys2).'));
  assert.deepEqual(await errors(page), []);
});

uiTest('#9934 a board placed whose command fails as another project opens: said, asked about; No keeps the project and the board, Yes opens the other', () => env, async (page) => {
  await makeProject(env, { name: 'FullA', template: 'traffic-circuit' });
  await makeProject(env, { name: 'FullB', template: 'traffic-circuit' });
  await page.openProject('FullA');
  await openBench(page);
  await placeBoard(page);
  await page.eval(async () => { const { api } = await import('/js/api.js'), was = api.writeFile; api.writeFile = async (n, f, ...a) => { if (f === 'bench.circ.json') throw new Error('the disk is full'); return was(n, f, ...a); }; });
  for (const answer of ['No', 'Yes']) {
    await page.eval(() => { window.__open = window.SilinxApp.openProject('FullB'); });
    await page.waitDialog('Close');
    await page.dialogButton(answer);
    await page.eval(() => window.__open);
    if (answer === 'Yes') break;
    assert.deepEqual(await page.eval(() => [window.Silinx.project.name, window.Silinx.active.dirty, window.Silinx.active.circuitEditor.getModel().parts.some((p) => p.id === 'F1')]), ['FullA', true, true]);
    await page.eval(() => clearTimeout(window.Silinx.active._autosave));
  }
  assert.equal(await page.eval(() => window.Silinx.project.name), 'FullB');
  assert.deepEqual([await placed('FullA'), await placed('FullB')], [false, false]);
  const said = await errors(page);
  assert.ok(said.length >= 1);
  for (const l of said) assert.equal(l, 'ERROR: bench.circ.json: the disk is full');
});

// the project's settings' saves: each one's answer held once the server has it, until let go
const holdSaves = (page) => page.eval(async () => {
  const { api } = await import('/js/api.js'), was = api.saveProject;
  const w = window.__saves = { waiting: 0 };
  const gone = new Promise((r) => { w.go = r; });
  api.saveProject = async (...a) => { const r = await was(...a); w.waiting++; await gone; return r; };
});
// another project opened while they are held: let go once it is the open one (the code before), or once the page has read
// it five times over itself, the opening waiting (each a round trip to the server: no delay)
const openOver = (page, name) => page.eval(async (n) => {
  const { api } = await import('/js/api.js');
  window.__open = window.SilinxApp.openProject(n);
  for (let i = 0; i < 5 && window.Silinx.project.name !== n; i++) await api.project(n);
  const waited = window.Silinx.project.name !== n;
  window.__saves.go();
  await window.__open;
  return waited;
}, name);
const settings = async (name) => JSON.parse(await readWs(env, name, 'silinx.json'));

uiTest('#9934 the project\'s settings changed twice, the second save waiting for the first, another project opened: both in their own project', () => env, async (page) => {
  await SERVER.make(page, 'SetA', 'SetB');
  await page.openProject('SetA');
  const other = await settings('SetB');
  await holdSaves(page);
  await page.eval(async () => {
    const { saveProjectJson } = await import('/js/design.js'), pj = () => window.Silinx.project;
    pj().impl = { ...pj().impl, optMode: 'Area' };
    saveProjectJson();
  });
  await page.waitFor(() => window.__saves.waiting === 1, [], { what: 'the first save held' });
  await page.eval(async () => {
    const { saveProjectJson } = await import('/js/design.js'), pj = window.Silinx.project;
    pj.impl = { ...pj.impl, optLevel: 2 };
    saveProjectJson();
  });
  const waited = await openOver(page, 'SetB');
  assert.equal(await page.eval(() => window.Silinx.project.name), 'SetB');
  const { impl } = await settings('SetA');
  assert.deepEqual([impl.optMode, impl.optLevel], ['Area', 2]);
  assert.deepEqual(await settings('SetB'), other);
  assert.equal(waited, true, 'the opening waits');
  assert.deepEqual(await errors(page), []);
});

uiTest('#9934 a device placed again, its sources coming back as another project opens: they and its top in their own project', () => env, async (page) => {
  await makeProject(env, { name: 'BackA', template: 'blinky-fpga' });
  await makeProject(env, { name: 'BackB', template: 'blinky-fpga' });
  await page.openProject('BackA');
  const all = (await settings('BackA')).files.length, other = [await settings('BackB'), await readWs(env, 'BackB', 'bench.circ.json')];
  const top = async () => JSON.parse(await readWs(env, 'BackA', 'bench.circ.json')).parts.find((p) => p.type === 'fpga-basys2')?.module;
  assert.equal(await top(), 'top');
  await openBench(page);
  await page.eval(async () => { const m = await import('/js/device-remove-ui.js'); window.__gone = m.deleteDevices(window.Silinx.active.circuitEditor, ['F1']); });
  await page.waitDialog('Delete Device');
  await page.dialogButton('Delete');
  await page.eval(() => window.__gone);
  assert.deepEqual([(await settings('BackA')).files.length, await top()], [0, undefined]);
  await page.waitFor(() => { const d = window.SilinxApp.findDoc('circ:bench.circ.json'); return !d?.dirty && d?.circuitEditor && !d.circuitEditor.getModel().parts.some((p) => p.id === 'F1'); }, [], { what: 'the bench shown as written' });
  await holdSaves(page);
  await page.eval(async () => {
    const d = window.SilinxApp.findDoc('circ:bench.circ.json'), m = d.circuitEditor.getModel();
    d.circuitEditor.applyModel({ ...m, parts: [...m.parts, { id: 'F1', type: 'fpga-basys2', x: 40, y: 0, label: 'fpga' }] }, { mine: true });
    await (await import('/js/app.js')).flushDoc(d);
  });
  await page.waitFor(() => window.__saves.waiting === 1, [], { what: 'its sources coming back, held' });
  const waited = await openOver(page, 'BackB');
  assert.equal(await page.eval(() => window.Silinx.project.name), 'BackB');
  assert.deepEqual([(await settings('BackA')).files.length, await top()], [all, 'top']);
  assert.deepEqual([await settings('BackB'), await readWs(env, 'BackB', 'bench.circ.json')], other);
  assert.equal(waited, true, 'the opening waits');
  assert.deepEqual(await errors(page), []);
});
