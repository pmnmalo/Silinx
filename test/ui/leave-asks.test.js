// UI (#11446): the browser's question before the page closes (beforeunload), while a command is writing the project: Move to
// Library (pong-fpga's debounce, from its instance's row) asks while its one request (a noted change, #11608) is held, and does not
// before it is chosen nor once it has ended; its Undo the same; a save of the project's settings that waits for another. A dialog open,
// nothing written yet, does not ask. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const asks = (page) => page.eval(() => { const e = new Event('beforeunload', { cancelable: true }); dispatchEvent(e); return e.defaultPrevented; });
// the page's n-th request that writes held from now on, until window.__go()
const hold = (page, n) => page.eval((k) => {
  const f0 = window.fetch;
  let left = k;
  window.__held = false;
  window.fetch = async (u, o) => {
    if ((o?.method ?? 'GET') !== 'GET' && --left === 0) { window.fetch = f0; window.__held = true; await new Promise((r) => { window.__go = r; }); }
    return f0(u, o);
  };
}, n);
const held = (page) => page.waitFor(() => window.__held, [], { what: 'the request held' });
const go = (page) => page.eval(() => window.__go());

uiTest('#11446 the page asks before it closes while Move to Library or its Undo writes, or a settings\' save waits; not before, after, nor with a dialog open', E, async (page) => {
  await makeProject(env, { name: 'LeaveAsks', template: 'pong-fpga', board: 'basys2' });
  await page.openProject('LeaveAsks');
  assert.equal(await asks(page), false);

  await hold(page, 1);
  await page.treeRow('#hier', 'db1 : debounce', { right: true, exact: true });
  await page.waitForSelector('body > .menu-popup');
  await page.click('body > .menu-popup .mi', { text: 'Move to Library' });
  await held(page);
  assert.equal(await asks(page), true, 'Move to Library, its request sent');
  await go(page);
  await page.waitConsole(/^Move to Library: debounce \(basys2\/src\/debounce\.v → lib\/debounce\.v\); basys2 lists it in its Modules\.$/m);
  await page.waitFor(() => window.SilinxApp.history.settled(), [], { what: 'the command ended' });
  assert.equal(await asks(page), false, 'done');

  await hold(page, 1);
  await page.menu('Edit', 'Undo Move to Library');
  await held(page);
  assert.equal(await asks(page), true, 'its Undo half done');
  await go(page);
  await page.waitConsole(/^Undo: Move to Library\.$/m);
  await page.waitFor(() => window.SilinxApp.history.settled(), [], { what: 'the Undo ended' });
  assert.equal(await asks(page), false, 'undone');

  await hold(page, 1);
  await page.eval(() => { window.SilinxApp.saveProjectJson(); });
  await held(page);
  assert.equal(await asks(page), false, 'one save, sent');
  await page.eval(() => { window.SilinxApp.saveProjectJson(); });
  assert.equal(await asks(page), true, 'another waits');
  await go(page);
  await page.waitFor(() => { const e = new Event('beforeunload', { cancelable: true }); dispatchEvent(e); return !e.defaultPrevented; }, [], { what: 'both saved' });

  await page.treeRow('#hier', 'db1 : debounce', { right: true, exact: true });
  await page.waitForSelector('body > .menu-popup');
  await page.click('body > .menu-popup .mi', { text: 'Rename…' });
  await page.waitFor(() => !!document.querySelector('.dlg-overlay'), [], { what: 'Rename\'s dialog' });
  assert.equal(await asks(page), false, 'a dialog open, nothing written');
  await page.dialogButton('Cancel');
  assert.deepEqual((await page.consoleText()).split('\n').filter((l) => /^(WARNING|ERROR)/.test(l)), []);
});
