// UI (#11868): a state diagram, a truth table, the bench of one device and of several, edited while a command runs. The command wrote their
// file: which version to keep is asked at its end, never one written over the other with no message; it wrote another file, or what the
// drawing has already: nothing is asked and the edit is saved.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = (page) => page.console.filter((c) => ['error', 'warning', 'warn'].includes(c.type)).map((c) => c.text);
const DOCS = [
  ['a state diagram', 'Fsm', 'traffic-fpga', /\.fsm\.json$/, 'states'],
  ['a truth table', 'Tt', 'traffic-fpga', /\.bool\.json$/, null],
  ['the bench of one device', 'One', 'pong-fpga', /^bench\.circ\.json$/, 'parts'],
  ['the bench of several devices', 'Several', 'uart-avr', /^bench\.circ\.json$/, 'parts'],
];
// the project's drawing open, and a command that writes `wrote` of (its file, the drawing's model) and stays there until __end()
async function open(page, N, template, pick, other = false) {
  await makeProject(env, { name: N, template });
  await page.openProject(N);
  const f = (await env.server.api('GET', `/api/projects/${N}`)).fileTree.find((x) => pick.test(x)), at = path.join(env.server.workspace, N, f);
  await page.eval((x) => window.SilinxApp.openFile(x), f);
  await page.waitFor(() => { const d = window.Silinx.active; return d && (d.circuitEditor || d.fsmEditor || d.ttEditor); }, [], { what: 'open' });
  await page.waitFor(() => window.SilinxApp.history.settled() && !window.Silinx.active.dirty && !window.Silinx.active._saving, [], { what: 'settled' });
  await pause(1000);
  const had = fs.readFileSync(at, 'utf8'), m = JSON.parse(had);
  if (m.states || m.parts) (m.states || m.parts).at(-1).y = 777; else m.description = 'the command\'s';
  const theirs = JSON.stringify(m, null, 2);
  await page.eval(async (n, p, t) => {
    const { api } = await import('/js/api.js');
    const go = new Promise((r) => { window.__end = r; });
    window.__ran = window.SilinxApp.history.run('Test', async () => { await api.writeFile(n, p, t); window.__wrote = true; await go; }).then(() => 'ended');
  }, N, other ? 'other.txt' : f, other ? 'the command\n' : theirs);
  await page.waitFor(() => window.__wrote, [], { what: 'written' });
  return { f, had, theirs, read: () => fs.readFileSync(at, 'utf8') };
}
const edit = (page) => page.eval(() => {
  const d = window.Silinx.active, ed = d.circuitEditor || d.fsmEditor || d.ttEditor, m = ed.getModel();
  if (m.states || m.parts) (m.states || m.parts)[0].x += 40; else m.description = 'mine';
  ed.applyModel(m, { mine: true });
  if (!d.dirty) window.SilinxApp.setDirty(d, true);
});
const mine = (text, had) => { const a = JSON.parse(text), b = JSON.parse(had); return a.states || a.parts ? (a.states || a.parts)[0].x !== (b.states || b.parts)[0].x : a.description === 'mine'; };
const dirty = (page) => page.eval(() => [window.Silinx.active.dirty, window.Silinx.active.tab.classList.contains('dirty')]);
const saved = (page) => page.waitFor(() => { const d = window.Silinx.active; return d && !d.dirty && !d._saving; }, [], { what: 'saved' });

for (const [what, id, template, pick] of DOCS) {
  for (const keep of ['Keep the Editor\'s', 'Load from Disk']) uiTest(`#11868 ${what} edited while a command writes it: asked at its end, ${keep}`, E, async (page) => {
    const { f, had, theirs, read } = await open(page, `Drawn${id}${keep[0]}`, template, pick);
    await edit(page);
    await pause(1500);
    assert.deepEqual([read() === theirs, await dirty(page)], [true, [true, true]]);
    await page.eval(() => window.__end());
    assert.equal(await page.waitDialog(), 'File Changed on Disk');
    assert.match(await page.eval(() => document.querySelector('.dlg-overlay').textContent), /by the command/);
    assert.equal(read(), theirs);
    await page.dialogButton(keep);
    await page.waitNoDialog();
    await saved(page);
    await pause(1200);
    if (keep === 'Load from Disk') assert.equal(read(), theirs); else assert.equal(mine(read(), had), true);
    assert.match(await page.consoleText(), new RegExp(`Changed by the command: ${f.replace(/[.]/g, '\\.')}\\.`));
    assert.deepEqual([await page.eval(() => document.querySelectorAll('.dlg').length), errors(page)], [0, []]);
  }, { timeout: 60000 });

  uiTest(`#11868 ${what} edited while a command writes another file: saved at its end, nothing asked`, E, async (page) => {
    const { had, read } = await open(page, `Other${id}`, template, pick, true);
    await edit(page);
    await pause(1500);
    assert.deepEqual([read(), await dirty(page)], [had, [true, true]]);
    await page.eval(() => window.__end());
    await saved(page);
    assert.equal(mine(read(), had), true);
    assert.deepEqual([await page.eval(() => document.querySelectorAll('.dlg').length), errors(page)], [0, []]);
  }, { timeout: 60000 });
}
