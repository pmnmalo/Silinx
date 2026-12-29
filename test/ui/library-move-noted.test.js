// UI: Move to Library as one noted change (#11608, core/library-moves.js, core/whole-change.js), from the module's row's menu: its writes
// asked for in one request, the module in lib/ and its device listing it; Undo takes it back whole, Redo makes it again. No warnings.
// The browser edition: its page reloaded in the middle of the move's writes, finished at the next opening, said.
// (The local server's one that a stop left halfway, and its lines in Portuguese: test/library-move-noted.test.js, test/change-note.test.js.)
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';
import { buildSite } from './site-lib.js';

let env, site;
before(async () => {
  env = await setupUi();
  if (env.skip) return;
  process.env.SILINX_WORKSPACE = env.server.workspace; process.env.SILINX_CONFIG_DIR = env.server.configDir;   // (the server's modules read here)
  site = await buildSite(env.tmp);
});
after(async () => { site?.close?.(); await env?.teardown?.(); });
async function toLibrary(page) {
  await page.waitFor(() => document.querySelector('#hier .row[data-module="debounce"]'), [], { what: 'debounce\'s row' });
  await page.eval(() => document.querySelector('#hier .row[data-module="debounce"]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 40, clientY: 40 })));
  await page.waitFor(() => [...document.querySelectorAll('.menu-popup .mi')].some((i) => i.textContent.trim() === 'Move to Library'), [], { what: 'Move to Library in its menu' });
  await page.eval(() => [...document.querySelectorAll('.menu-popup .mi')].find((i) => i.textContent.trim() === 'Move to Library').click());
}

uiTest('#11608 Move to Library: one request for its writes, one step of Undo', () => env, async (page) => {
  await makeProject(env, { name: 'Lib', template: 'pong-fpga', board: 'basys2' });
  await page.openProject('Lib');
  const from = (await page.consoleText()).length, was = await readWs(env, 'Lib', 'basys2/src/debounce.v');
  const files = () => page.eval(() => window.Silinx.project.files.map((f) => f.path).filter((f) => /debounce\.v$/.test(f)));
  const listed = async () => JSON.parse(await readWs(env, 'Lib', 'bench.circ.json')).parts.find((p) => p.label === 'basys2').modules ?? [];
  const at = (f) => page.waitFor((x) => window.Silinx.project.files.some((s) => s.path === x) && !window.SilinxApp.history.busy(), [f], { what: f });
  await page.eval(() => {
    const real = window.fetch;
    window.__sent = [];
    window.fetch = (url, opts) => { if (opts?.method && opts.method !== 'GET') window.__sent.push(`${opts.method} ${String(url).replace(/^.*\/projects\/[^/]+/, '')}`); return real(url, opts); };
  });
  await toLibrary(page);
  await page.waitConsole(/Move to Library: debounce \(basys2\/src\/debounce\.v → lib\/debounce\.v\); basys2 lists it in its Modules\./);
  assert.deepEqual((await page.eval(() => window.__sent)).filter((r) => r === 'PUT ' || /\/(change|rename|file)\b/.test(r)), ['POST /change']);
  await at('lib/debounce.v');
  assert.deepEqual([await files(), await readWs(env, 'Lib', 'lib/debounce.v'), await listed()], [['lib/debounce.v'], was, ['debounce']]);
  await page.eval(() => window.SilinxApp.history.undo());
  await at('basys2/src/debounce.v');
  assert.deepEqual([await files(), await readWs(env, 'Lib', 'basys2/src/debounce.v'), await listed()], [['basys2/src/debounce.v'], was, []]);
  await page.eval(() => window.SilinxApp.history.redo());
  await at('lib/debounce.v');
  assert.deepEqual([await files(), await listed()], [['lib/debounce.v'], ['debounce']]);
  assert.deepEqual((await page.consoleText()).slice(from).split('\n').filter((l) => /^(WARNING|ERROR)/.test(l)), []);
});

uiTest('#11608 the browser edition: the page reloaded in the middle of the move\'s writes: finished at the next opening', () => (site?.skip ? { skip: site.skip } : env), async (page) => {
  await page.goto(site.url);
  await page.booted({ devices: true, what: 'site boot' });
  await makeProject(env, { name: 'WebLib', template: 'pong-fpga', board: 'basys2' });
  const { fileTree } = await import('../../server/projects.js'), files = {};
  for (const f of await fileTree('WebLib')) files[f] = await readWs(env, 'WebLib', f);
  await page.eval((json, l) => localStorage.setItem('silinx.standalone.project:WebLib', JSON.stringify({ json, files: l, modified: 1 })), JSON.parse(await readWs(env, 'WebLib', 'silinx.json')), files);
  await page.openProject('WebLib');
  // (its second write of the project's entry never made, nor any after it: the browser ended there, the file moved and no more)
  await page.eval(() => {
    const real = Storage.prototype.setItem;
    let n = 0;
    Storage.prototype.setItem = function (k, v) { if (/standalone\.project:WebLib$/.test(k) && ++n >= 2) { window.__stopped = true; throw new Error('ended'); } return real.call(this, k, v); };
    Storage.prototype.removeItem = () => {};
  });
  await toLibrary(page);
  await page.waitFor(() => window.__stopped, [], { what: 'the writes stopped' });
  const entry = () => page.eval(() => JSON.parse(localStorage.getItem('silinx.standalone.project:WebLib')).files);
  const listed = (at) => JSON.parse(at['bench.circ.json']).parts.find((p) => p.label === 'basys2').modules ?? [];
  const half = await entry();
  assert.deepEqual([half['lib/debounce.v'], listed(half)], [files['basys2/src/debounce.v'], []], 'half done');
  await page.goto(site.url);
  await page.booted({ devices: true, what: 'site boot' });
  await page.openProject('WebLib');
  await page.waitConsole(/Project "WebLib": the move of the module debounce to the Library, stopped halfway, was finished\./);
  const at = await entry();
  assert.deepEqual([at['lib/debounce.v'], at['basys2/src/debounce.v'], listed(at)], [files['basys2/src/debounce.v'], undefined, ['debounce']]);
  assert.deepEqual((await page.consoleText()).split('\n').filter((l) => /^(WARNING|ERROR)/.test(l)), []);
});
