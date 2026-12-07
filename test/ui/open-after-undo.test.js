// UI (#7677): a project opened right after an Undo, the Undo's reload of the project left under way as the open starts (its
// read answered late, as on a slow machine): it no longer lands after the open. The new project is the one open, its rows its own, its bench
// shown; the project left as the Undo made it. No errors.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const has = (name, f) => fs.existsSync(path.join(env.server.workspace, name, f));

uiTest('#7677 Undo, then another project opened at once: the new one open, its rows and bench its own', () => env, async (page) => {
  await makeProject(env, { name: 'UndoLeft', template: 'pong-fpga' });
  await makeProject(env, { name: 'OpenNext', template: 'blinky-arduino' });
  await page.openProject('UndoLeft');
  await page.leftTab('design');
  // a command to undo: Move to Library
  await page.treeRow('#hier', 'db1 : debounce', { right: true, exact: true });
  await page.waitForSelector('body > .menu-popup');
  await page.click('body > .menu-popup .mi', { text: 'Move to Library' });
  await page.waitConsole(/^Move to Library: debounce/m);
  await page.waitFor(() => window.SilinxApp.history.settled() && window.SilinxApp.history.undoLabel() === 'Move to Library', [], { what: 'the command done' });
  // Undo, and the other project opened once the Undo's reload of the project left is under way (its read of it answered
  // late, as a slow machine's: before #7677 it then set the project left back over the new one)
  await page.eval(async () => {
    const { app } = await import('/js/app.js'), { api } = await import('/js/api.js');
    const read = api.project;
    let started = null;
    const under = new Promise((r) => { started = r; });
    api.project = async (name, ...a) => { if (name !== 'UndoLeft') return read(name, ...a); started(); await new Promise((r) => setTimeout(r, 1500)); return read(name, ...a); };
    window.SilinxApp.history.undo();
    await under;
    await app.openProject('OpenNext');
    await app.openFile('bench.circ.json');
    api.project = read;
  });
  await page.waitFor(() => window.Silinx.project?.name === 'OpenNext' && window.Silinx.active?.path === 'bench.circ.json' && !!window.Silinx.active.circuitEditor, [], { what: 'the new project\'s bench', timeout: 30000 });
  // (still the new one once every reload is done; its rows its own, none of pong's)
  await page.eval(async () => (await import('/js/project.js')).currentProject());
  await new Promise((r) => setTimeout(r, 500));
  assert.equal(await page.eval(() => window.Silinx.project?.name), 'OpenNext');
  const rows = await page.eval(() => [...document.querySelectorAll('#hier .row .lbl')].map((l) => l.textContent.trim()));
  assert.ok(rows.includes('OpenNext') && !rows.some((r) => /debounce|pong/.test(r)), rows.join(', '));
  assert.ok(!!await page.eval(() => document.querySelector('.doc:not([hidden]) .circuit-editor [data-kind=part][data-id=A1]')), 'its Arduino on its bench');
  // (the project left as the Undo made it)
  for (let i = 0; i < 100 && !has('UndoLeft', 'basys2/src/debounce.v'); i++) await new Promise((r) => setTimeout(r, 100));
  assert.ok(has('UndoLeft', 'basys2/src/debounce.v') && !has('UndoLeft', 'lib/debounce.v'));
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});
