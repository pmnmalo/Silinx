// UI (#11714): a device's language changed in its Properties is one command of the project, Change Language: one request; its Undo puts back the
// bench and the drawings' files, and the next Undo the bench's edit made before it, the bench open all along; Redo makes the same files again;
// a source written by hand is never touched. A stop halfway: test/module-moves-noted.test.js.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { problems } from './console-helpers.js';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env, BENCH = 'bench.circ.json', ED = '.doc:not([hidden]) .circuit-editor';
const LANG = `${ED} .circ-selection .circ-node-in[data-prop=lang]`;
const settled = (page) => page.waitFor(() => window.SilinxApp.history.settled() && !window.Silinx.actions, [], { what: 'the command ended' });
const model = (page) => page.eval(() => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === 'F1'));

uiTest('#11714 Change Language: one request, its Undo the bench and the drawings\' files, then the bench\'s own edit; Redo the same files; Portuguese', E, async (page) => {
  const N = 'LangUndo', SRC = ['basys2/src/traffic.vhd', 'basys2/src/traffic.v', 'basys2/src/traffic.fsm.json', 'basys2/src/top.vhd'];
  await makeProject(env, { name: N, template: 'traffic-fpga' });
  const tree = async () => (await env.server.api('GET', `/api/projects/${N}`)).fileTree;
  const disk = async () => { const t = await tree(); return Object.fromEntries(await Promise.all(SRC.map(async (f) => [f, t.includes(f) ? await readWs(env, N, f) : null]))); };
  const bench = async () => JSON.parse(await readWs(env, N, BENCH)).parts.find((p) => p.id === 'F1');
  await page.openProject(N);
  await page.eval((f) => window.SilinxApp.openFile(f), BENCH);
  await page.waitFor((s) => document.querySelector(`${s} .circ-canvas [data-id="F1"]`), [ED], { what: 'the bench' });
  await settled(page);
  const was = await disk(), rot = (await model(page)).rot || 0;
  // the bench's own edit first, not saved yet: the device turned
  await page.eval(() => { window.__ed = window.Silinx.active.circuitEditor; window.__ed.select({ id: 'F1' }); });
  await page.waitForSelector(`${ED} .circ-rot-in`);
  await page.eval((s, r) => { const x = document.querySelector(`${s} .circ-rot-in`); x.value = String(r); x.dispatchEvent(new Event('change')); }, ED, (rot + 1) % 4);
  await page.eval(() => { const real = window.fetch; window.__sent = []; window.fetch = (u, o) => { if (o?.method && o.method !== 'GET') window.__sent.push(`${o.method} ${String(u).replace(/^.*\/projects\/[^/]+/, '')}`); return real(u, o); }; });
  await page.waitForSelector(LANG);
  await page.eval((s) => { const x = document.querySelector(s); x.value = 'verilog'; x.dispatchEvent(new Event('change', { bubbles: true })); }, LANG);
  await page.waitFor(() => window.SilinxApp.history.undoLabel() === 'Change Language', [], { what: 'its step' });
  await settled(page);
  assert.equal((await page.eval(() => window.__sent)).filter((r) => /\/change\b/.test(r)).length, 1, 'one request');
  const now = await disk();
  assert.deepEqual([now[SRC[0]], !!now[SRC[1]], now[SRC[3]] === was[SRC[3]], (await bench()).lang], [null, true, true, 'verilog']);
  const same = () => page.eval(() => window.Silinx.active.circuitEditor === window.__ed);
  assert.ok(await same(), 'the bench open all along');
  // its Undo: the bench and the files; the turn stays
  await page.eval(async () => (await import('/js/app.js')).undoAny());
  await settled(page);
  assert.deepEqual(await disk(), was);
  assert.deepEqual([(await model(page)).lang ?? 'vhdl', (await model(page)).rot, await same()], ['vhdl', (rot + 1) % 4, true]);
  // Redo: the same files
  await page.eval(async () => (await import('/js/app.js')).redoAny());
  await settled(page);
  assert.deepEqual([await disk(), (await model(page)).lang, await same()], [now, 'verilog', true]);
  // Undo twice: the language, then the bench's own edit
  await page.eval(async () => (await import('/js/app.js')).undoAny());
  await settled(page);
  await page.eval(async () => (await import('/js/app.js')).undoAny());
  await page.waitFor((r) => (window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === 'F1').rot || 0) === r, [rot], { what: 'the turn undone' });
  assert.equal((await model(page)).lang ?? 'vhdl', 'vhdl');
  assert.deepEqual(await disk(), was);
  assert.deepEqual(await problems(page), []);
  assert.match(await page.consoleText(), /^Undo: Change Language\.$/m);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try { await page.waitFor(() => /Mudar a Linguagem/.test(document.querySelector('#console-log')?.textContent ?? ''), [], { what: 'its name in Portuguese' }); } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
}, { timeout: 180000 });

// (a project shared live has no noted change: web/js/collab-share.js and collab-follow-api.js take the page's away, as here)
uiTest('#11714 where a change is not noted, as in a project shared live: an edit of the bench, as before, its drawings\' files made after it', E, async (page) => {
  const N = 'LangLive';
  await makeProject(env, { name: N, template: 'traffic-fpga' });
  await page.openProject(N);
  await page.eval((f) => window.SilinxApp.openFile(f), BENCH);
  await page.waitFor((s) => document.querySelector(`${s} .circ-canvas [data-id="F1"]`), [ED], { what: 'the bench' });
  await settled(page);
  await page.eval(async () => { (await import('/js/api.js')).api.commitChange = undefined; window.Silinx.active.circuitEditor.select({ id: 'F1' }); });
  await page.waitForSelector(LANG);
  await page.eval((s) => { const x = document.querySelector(s); x.value = 'verilog'; x.dispatchEvent(new Event('change', { bubbles: true })); }, LANG);
  await page.waitFor(() => window.Silinx.fileTree.includes('basys2/src/traffic.v') && !window.Silinx.fileTree.includes('basys2/src/traffic.vhd'), [], { what: 'traffic.v' });
  assert.equal((await model(page)).lang, 'verilog');
  assert.notEqual(await page.eval(() => window.SilinxApp.history.undoLabel()), 'Change Language');
  assert.ok(await page.eval(() => window.Silinx.active.circuitEditor.canUndo()), 'the bench\'s own Undo');
});
