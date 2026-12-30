// UI (#7430, the two scopes' phase E): a module's row's Move to Library (pong-fpga's debounce, from one of its instances'
// rows: its file into lib/, the Library's row showing it, its device listing it, the console saying it; one Undo puts it
// back) and Make Local Copy (from its instance's row under the device: debounce_basys2 in the device's folder, its
// instances renamed); in Portuguese, the menu's items and the console's line.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const has = (f) => fs.existsSync(path.join(env.server.workspace, 'MovePong', f));
const lang = (page, l) => page.eval(async (x) => (await import('/js/i18n.js')).setLanguage(x), l);
// the row `label`'s menu item `item` chosen
async function choose(page, label, item) {
  await page.treeRow('#hier', label, { right: true, exact: true });
  await page.waitForSelector('body > .menu-popup');
  await page.click('body > .menu-popup .mi', { text: item });
}
const items = (page) => page.eval(() => [...document.querySelectorAll('body > .menu-popup .mi')].map((x) => x.textContent));

uiTest('#7430 Move to Library and Make Local Copy on a module\'s rows: the files, the listing, the console; one Undo; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'MovePong', template: 'pong-fpga' });
  await page.openProject('MovePong');
  await page.leftTab('design');
  await choose(page, 'db1 : debounce', 'Move to Library');
  await page.waitConsole(/^Move to Library: debounce \(basys2\/src\/debounce\.v → lib\/debounce\.v\); basys2 lists it in its Modules\.$/m);
  await page.waitFor(() => document.querySelector('#hier .row[data-key="library"] + ul .row[data-module="debounce"]'), [], { what: 'the Library\'s row' });
  assert.ok(has('lib/debounce.v') && !has('basys2/src/debounce.v'));
  // (one Undo: the file back where it was, the Library's row gone)
  await page.menu('Edit', 'Undo Move to Library');
  await page.waitConsole(/^Undo: Move to Library\.$/m);
  await page.waitFor(() => !document.querySelector('#hier .row[data-key="library"]'), [], { what: 'the Library\'s row gone' });
  assert.ok(!has('lib/debounce.v') && has('basys2/src/debounce.v'));
  await choose(page, 'db1 : debounce', 'Move to Library');
  await page.waitFor(() => document.querySelector('#hier .row[data-key="library"]'), [], { what: 'moved again' });
  // (a Library module's instance's row under the device: its Make Local Copy, not Move to Library)
  await page.treeRow('#hier', 'db2 : debounce', { right: true, exact: true });
  await page.waitForSelector('body > .menu-popup');
  const its = await items(page);
  assert.ok(its.includes('Make Local Copy') && !its.includes('Move to Library'), its.join(', '));
  await page.click('body > .menu-popup .mi', { text: 'Make Local Copy' });
  await page.waitConsole(/^Make Local Copy: debounce copied into basys2 as debounce_basys2 \(basys2\/src\/debounce_basys2\.v\); its instances there renamed \(basys2\/src\/pong\.v\); basys2 no longer lists debounce\.$/m);
  assert.ok(has('basys2/src/debounce_basys2.v'));
  await page.waitFor(() => document.querySelectorAll('#hier .row[data-module="debounce_basys2"]').length === 4, [], { what: 'its instances renamed' });
  try {
    await lang(page, 'pt');
    await page.treeRow('#hier', 'display : sevenseg', { right: true, exact: true });
    await page.waitForSelector('body > .menu-popup');
    assert.ok((await items(page)).includes('Mover para a Biblioteca'));
    await page.click('body > .menu-popup .mi', { text: 'Mover para a Biblioteca' });
    await page.waitConsole(/^Mover para a Biblioteca: sevenseg \(basys2\/src\/sevenseg\.v → lib\/sevenseg\.v\); basys2 lista-o nos seus Módulos\.$/m);
  } finally {
    await lang(page, 'en');
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});

// (#7541) the bench, open in its editor, rewritten by Move to Library (its device's Modules): shown what was written, its
// next edit saved over it with no "changed meanwhile" refusal, the device's Modules kept
const bench = (name) => JSON.parse(fs.readFileSync(path.join(env.server.workspace, name, 'bench.circ.json'), 'utf8'));
const modulesOf = (m) => m.parts.filter((p) => p.modules).map((p) => [p.label, p.modules]);
uiTest('#7541 Move to Library with the bench open: its editor shows the device\'s Modules, its next save keeps them, no refusal', E, async (page) => {
  await makeProject(env, { name: 'MoveBench', template: 'pong-fpga' });
  await page.openProject('MoveBench');
  await page.leftTab('design');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor(() => window.SilinxApp.findDoc('circ:bench.circ.json')?.circuitEditor, [], { what: 'the bench open' });
  await choose(page, 'db1 : debounce', 'Move to Library');
  await page.waitConsole(/^Move to Library: debounce \(basys2\/src\/debounce\.v → lib\/debounce\.v\); basys2 lists it in its Modules\.$/m);
  assert.deepEqual(modulesOf(bench('MoveBench')), [['basys2', ['debounce']]]);
  // (its editor shows it: before #7541 it kept the bench it had read)
  await page.waitFor(() => window.SilinxApp.findDoc('circ:bench.circ.json')?.circuitEditor?.getModel().parts.some((p) => p.modules?.includes('debounce')), [], { what: 'the editor on the bench written' });
  // an edit of the bench, saved: written, the Modules kept, no error
  await page.eval(() => { const ed = window.SilinxApp.findDoc('circ:bench.circ.json').circuitEditor; const m = ed.getModel(); m.parts[0].x += 1; ed.applyModel(m, { mine: true }); });
  await page.waitFor(() => window.SilinxApp.findDoc('circ:bench.circ.json').dirty, [], { what: 'edited' });
  await page.eval(() => window.SilinxApp.activateDoc(window.SilinxApp.findDoc('circ:bench.circ.json')));
  await page.key('s', { modifiers: 2 });
  await page.waitFor(() => !window.SilinxApp.findDoc('circ:bench.circ.json').dirty, [], { what: 'saved' });
  const b = bench('MoveBench');
  assert.deepEqual(modulesOf(b), [['basys2', ['debounce']]]);
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(ERROR|WARNING)/.test(l))), []);
});

// (#11863) a file written by a command, its Undo or its Redo while the user edits it in its open document: the edit kept, the change told and which
// version to keep asked, neither lost with no message
const FILES = {
  'the bench': ['bench.circ.json', (text) => { const m = JSON.parse(text); m.parts[0].y += 40; return JSON.stringify(m, null, 2); }, () => { const ed = window.Silinx.active.circuitEditor, m = ed.getModel(); m.parts[0].x += 1; ed.applyModel(m, { mine: true }); },
    (text) => { const p = JSON.parse(text).parts[0]; return [p.x, p.y]; }],
  'a source': ['basys2/src/pong.v', (text) => `// the command's\n${text}`, () => { const e = window.Silinx.active.editor; e.setValue(`// mine\n${e.getValue()}`); }, (text) => [/^\/\/ mine\n/.test(text), /^\/\/ the command's\n/.test(text)]],   // (at the same place: apart, they are joined, #11868)
};
// (`when`: held once the file is read at the command's end, or once the Undo writes it)
const WHEN = {
  'a command\'s end': async (page, N, file, text) => {
    await page.eval(async (n, f, x) => {
      const { api } = await import('/js/api.js'), { followWritten } = await import('/js/docs-written.js'), real = api.readFile;
      let go;
      const gate = new Promise((r) => { go = r; });
      await api.writeFile(n, f, x);
      api.readFile = async (...a) => { const now = await real.apply(api, a); if (a[1] === f) { window.__held = true; await gate; } return now; };
      window.__go = () => { api.readFile = real; go(); };
      followWritten([f]);
    }, N, file, text);
    return 'by the command';
  },
  'its Undo': async (page, N, file, text) => {
    await page.eval(async (n, f, x) => {
      const { api } = await import('/js/api.js'), { history } = window.SilinxApp;
      await history.run('Test', () => api.writeFile(n, f, x));
    }, N, file, text);
    await page.waitFor(() => window.SilinxApp.history.settled() && window.Silinx.active && !window.Silinx.active.dirty && (window.Silinx.active.circuitEditor || window.Silinx.active.editor), [], { what: 'the command ended' });
    await page.eval(() => {
      const real = window.fetch;
      let go;
      const gate = new Promise((r) => { go = r; });
      window.fetch = async (u, o) => { const r = await real(u, o); if (o?.method && o.method !== 'GET' && !window.__held) { window.__held = true; await gate; } return r; };
      window.__go = () => { window.fetch = real; go(); };
      window.SilinxApp.history.undo();
    });
    return 'by Undo / Redo';
  },
};
for (const [when, hold] of Object.entries(WHEN)) for (const [what, [file, change, edit, seen]] of Object.entries(FILES)) for (const keep of ['Keep the Editor\'s', 'Load from Disk']) {
  uiTest(`#11863 ${what} edited during ${when}: which version to keep asked, ${keep}`, E, async (page) => {
    const N = `Edit${`${what}${when}${keep}`.replace(/\W/g, '')}`, at = path.join(env.server.workspace, N, file);
    await makeProject(env, { name: N, template: 'pong-fpga' });
    await page.openProject(N);
    await page.eval((f) => window.SilinxApp.openFile(f), file);
    await page.waitFor(() => window.Silinx.active?.circuitEditor || window.Silinx.active?.editor, [], { what: 'open' });
    const had = fs.readFileSync(at, 'utf8'), where = await hold(page, N, file, change(had));
    await page.waitFor(() => window.__held, [], { what: 'the file read, or written' });
    const theirs = fs.readFileSync(at, 'utf8');
    await page.eval(edit);
    assert.equal(await page.eval(() => window.Silinx.active.dirty), true);
    await page.eval(() => window.__go());
    assert.equal(await page.waitDialog(), 'File Changed on Disk');
    assert.match(await page.eval(() => document.querySelector('.dlg-overlay').textContent), new RegExp(`This file was changed ${where}, and it has changes in the editor not saved yet\\.`));
    assert.equal(fs.readFileSync(at, 'utf8'), theirs, 'not written over before the answer');
    await page.dialogButton(keep);
    await page.waitNoDialog();
    await page.waitFor(() => window.Silinx.active && !window.Silinx.active.dirty && !window.Silinx.active._saving && window.SilinxApp.history.settled(), [], { what: 'saved' });
    const now = fs.readFileSync(at, 'utf8'), shown = await page.eval(() => { const d = window.Silinx.active; return d.editor ? d.editor.getValue() : JSON.stringify(d.circuitEditor.getModel()); });
    if (keep === 'Load from Disk') assert.equal(now, theirs);
    else assert.notDeepEqual(seen(now), seen(theirs));
    assert.deepEqual(seen(shown), seen(now));
    assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
  });
}
