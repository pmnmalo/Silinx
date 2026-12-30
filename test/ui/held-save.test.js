// UI (#11868): a source's autosave and its Ctrl+S wait while a command runs, and are made once it ends: with no question when it wrote
// another file, whether it ends, fails, is taken back or never answers; never the saves a command asks itself, the closing's, the hidden
// page's, nor a shared project's.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env, F = 'basys2/src/pong.v', MINE = '// mine';
const disk = (N) => fs.readFileSync(path.join(env.server.workspace, N, F), 'utf8');
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = (page) => page.console.filter((c) => ['error', 'warning', 'warn'].includes(c.type)).map((c) => c.text);
const type = (page) => page.eval((s) => { const v = window.Silinx.active.editor.view, at = v.state.doc.length; v.dispatch({ changes: { from: at, insert: s }, selection: { anchor: at + s.length }, userEvent: 'input.type' }); v.focus(); }, MINE);
const state = (page) => page.eval(() => { const d = window.Silinx.active; return { dirty: d.dirty, tab: d.tab.classList.contains('dirty'), dialogs: document.querySelectorAll('.dlg').length }; });
const UNSAVED = { dirty: true, tab: true, dialogs: 0 }, SAVED = { dirty: false, tab: false, dialogs: 0 };
const saved = (page) => page.waitFor(() => { const d = window.Silinx.active; return d && !d.dirty && !d._saving; }, [], { what: 'saved' });
// pong's source open, and a command that writes another file and stays there until __end('ends' | 'fails')
async function open(page, N, { whole = false, body = null } = {}) {
  await makeProject(env, { name: N, template: 'pong-fpga' });
  await page.openProject(N);
  await page.eval((f) => window.SilinxApp.openFile(f), F);
  await page.waitFor(() => window.Silinx.active?.editor, [], { what: 'open' });
  await page.waitFor(() => window.SilinxApp.history.settled() && !window.Silinx.active.dirty && !window.Silinx.active._saving, [], { what: 'settled' });
  const had = disk(N);
  await page.eval(async (n, w, b) => {
    const { api } = await import('/js/api.js');
    const go = new Promise((r) => { window.__end = r; });
    window.__ran = window.SilinxApp.history.run('Test', async () => {
      await api.writeFile(n, 'basys2/src/other.txt', 'the command\n');
      window.__began = true;
      const how = await go;
      if (b) window.__saved = [await window.SilinxApp.saveAll(), window.SilinxApp.history.recording(), window.Silinx.active.dirty];
      if (how === 'fails') throw new Error('refused');
    }, { whole: w }).then(() => 'ended', (e) => e.message);
  }, N, whole, body);
  await page.waitFor(() => window.__began, [], { what: 'the command running' });
  return had;
}

for (const [name, how, whole] of [['ends', 'ends', false], ['fails', 'fails', false], ['fails and is taken back', 'fails', true]]) uiTest(`#11868 a command that ${name}: the source's autosave made then, nothing asked`, E, async (page) => {
  const N = `Held${how}${whole}`, had = await open(page, N, { whole });
  await type(page);
  await pause(1500);
  assert.deepEqual([disk(N), await state(page)], [had, UNSAVED]);
  await page.eval((h) => window.__end(h), how);
  assert.equal(await page.eval(() => window.__ran), how === 'ends' ? 'ended' : whole ? 'refused\nNothing was changed: what was done before the error was taken back.' : 'refused');
  await saved(page);
  assert.equal(disk(N), had + MINE);
  assert.equal(fs.existsSync(path.join(env.server.workspace, N, 'basys2/src/other.txt')), !whole);
  assert.deepEqual([await state(page), errors(page)], [SAVED, []]);
  assert.doesNotMatch(await page.consoleText(), /was joined with/);
}, { timeout: 60000 });

uiTest('#11868 Ctrl+S while a command runs: made at its end, not pressed again, as the user\'s', E, async (page) => {
  const N = 'HeldCtrlS', had = await open(page, N);
  await type(page);
  await page.eval(() => {
    const d = window.Silinx.active, save = d.save;
    window.__opts = [];
    d.save = (o) => { window.__opts.push(o); return save(o); };
    d.editor.view.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 's', code: 'KeyS', ctrlKey: !/Mac/.test(navigator.platform), metaKey: /Mac/.test(navigator.platform), bubbles: true, cancelable: true }));
  });
  await pause(1000);
  assert.deepEqual([disk(N), await state(page), await page.eval(() => window.__opts)], [had, UNSAVED, []]);
  await page.eval(() => window.__end('ends'));
  await saved(page);
  assert.equal(disk(N), had + MINE);
  assert.deepEqual([await page.eval(() => window.__opts), await state(page), errors(page)], [[{ user: true }], SAVED, []]);
}, { timeout: 60000 });

uiTest('#11931 Ctrl+S while a command runs, then the typing undone: nothing saved, and the next autosave is not made as a Ctrl+S', E, async (page) => {
  const N = 'HeldForgotten', had = await open(page, N);
  await type(page);
  await page.eval(() => {
    const d = window.Silinx.active, save = d.save;
    window.__opts = [];
    d.save = (o) => { window.__opts.push(o); return save(o); };
    d.editor.view.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 's', code: 'KeyS', ctrlKey: !/Mac/.test(navigator.platform), metaKey: /Mac/.test(navigator.platform), bubbles: true, cancelable: true }));
  });
  await pause(500);
  assert.deepEqual(await state(page), UNSAVED);
  await page.eval(() => window.Silinx.active.editor.exec('undo'));
  assert.deepEqual(await state(page), SAVED);
  await page.eval(() => window.__end('ends'));
  assert.equal(await page.eval(() => window.__ran), 'ended');
  await page.waitFor(() => window.SilinxApp.history.settled(), [], { what: 'settled' });
  await pause(1000);
  assert.deepEqual([disk(N), await page.eval(() => window.__opts)], [had, []]);
  await type(page);
  await saved(page);
  assert.equal(disk(N), had + MINE);
  assert.deepEqual([await page.eval(() => window.__opts), await state(page), errors(page)], [[{ auto: true }], SAVED, []]);
}, { timeout: 60000 });

uiTest('#11868 a command that saves the documents itself does so, not waiting for its own end', E, async (page) => {
  const N = 'HeldItself', had = await open(page, N, { body: true });
  await type(page);
  await pause(1000);
  assert.equal(disk(N), had);
  await page.eval(() => window.__end('ends'));
  assert.equal(await page.eval(() => window.__ran), 'ended');
  assert.deepEqual(await page.eval(() => window.__saved), [true, true, false]);   // (saved, while it was still recording)
  assert.equal(disk(N), had + MINE);
  assert.deepEqual([await state(page), errors(page)], [SAVED, []]);
}, { timeout: 60000 });

uiTest('#11868 a command whose request never answers holds a save for 30 s, no longer; the next one not at all', E, async (page) => {
  const N = 'HeldForEver', had = await open(page, N);
  await type(page);
  await pause(1200);
  assert.equal(disk(N), had);
  await page.eval(() => { const now = Date.now.bind(Date); Date.now = () => now() + 29000 - 2000; });
  await pause(500);
  assert.equal(disk(N), had, 'not before');
  await page.eval(() => { const now = Date.now.bind(Date); Date.now = () => now() + 5000; });
  await saved(page);
  assert.equal(disk(N), had + MINE);
  await type(page);
  await saved(page);
  assert.equal(disk(N), had + MINE + MINE);
  assert.deepEqual([await page.eval(() => window.SilinxApp.history.settled()), await state(page), errors(page)], [false, SAVED, []]);
}, { timeout: 60000 });

uiTest('#11868 while a command runs, the document closed or the page hidden: saved at once; the page left: asked', E, async (page) => {
  const N = 'HeldClosed', had = await open(page, N);
  await type(page);
  assert.equal(await page.eval(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; }), true);
  await page.eval(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  await saved(page);
  assert.equal(disk(N), had + MINE);
  await page.eval(() => { delete document.visibilityState; });
  await type(page);
  await pause(1000);
  assert.equal(disk(N), had + MINE);
  assert.equal(await page.eval(() => window.SilinxApp.closeDoc(window.Silinx.active)), true);
  assert.equal(disk(N), had + MINE + MINE);
  assert.deepEqual([await page.eval(() => document.querySelectorAll('.dlg').length), errors(page)], [0, []]);
}, { timeout: 60000 });

uiTest('#11868 the project closed while a command runs: what was typed is saved in it', E, async (page) => {
  const N = 'HeldProject', had = await open(page, N);
  await type(page);
  await page.eval(() => { window.__closed = window.SilinxApp.closeProject(); });
  await pause(1000);
  await page.eval(() => window.__end('ends'));
  await page.eval(() => window.__closed);
  await page.waitFor(() => !window.SilinxApp.S.project, [], { what: 'the project closed' });
  assert.equal(disk(N), had + MINE);
  assert.deepEqual([await page.eval(() => document.querySelectorAll('.dlg').length), errors(page)], [0, []]);
}, { timeout: 60000 });

uiTest('#11868 in a project shared live no save is held', E, async (page) => {
  const N = 'HeldShared', had = await open(page, N);
  await page.eval(async () => { (await import('/js/collab-state.js')).collab.role = 'owner'; });
  await type(page);
  await saved(page);
  assert.equal(disk(N), had + MINE);
  assert.equal(await page.eval(() => window.SilinxApp.history.settled()), false);
  await page.eval(async () => { (await import('/js/collab-state.js')).collab.role = null; });
}, { timeout: 60000 });
