// UI (#7982): a project's reload and a save of its description asked while the reload reads it: the save kept, in the
// page and on the server. The reload waited for the saves asked before it, then replaced the page's project with what it
// read; a save asked meanwhile (the Board Emulator's scope, a knob turned) was set back in the page, and the next save
// wrote the older description back. The reload's read held here until a save is asked, so the race happens every time.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const TOP = 'module top(input clk, output led);\n  assign led = clk;\nendmodule\n';

uiTest('#7982 a save asked while the project is reloaded: kept in the page and on the server, after the next save too; no warnings', E, async (page) => {
  await makeProject(env, { name: 'ReloadSave', board: 'basys2', top: 'top', files: { 'basys2/src/top.v': TOP } });
  await page.openProject('ReloadSave');
  await page.showMessages();
  const kept = await page.eval(async () => {
    const { S } = await import('/js/app.js');
    const { saveProjectJson, projectSaved } = await import('/js/design.js');
    const { reloadProject } = await import('/js/project.js');
    // the reload's read of the project: its answer given once a save is asked (the scope's, as the emulator does it)
    const f0 = window.fetch;
    let held = true;
    window.fetch = async (u, o) => {
      const r = await f0(u, o);
      if (held && (o?.method ?? 'GET') === 'GET' && /\/api\/projects\/ReloadSave$/.test(String(u))) {
        held = false;
        S.project = { ...S.project, emulator: { top: { scope: { tdiv: 1e-7 } } } };
        saveProjectJson();
      }
      return r;
    };
    try { await reloadProject(false); } finally { window.fetch = f0; }
    await projectSaved();
    const page = S.project.emulator ?? null;
    // the next save (any change of the project's description) sends the page's project
    await saveProjectJson();
    return { held, page };
  });
  assert.equal(kept.held, false, 'the reload read the project');
  assert.deepEqual(kept.page, { top: { scope: { tdiv: 1e-7 } } }, 'kept in the page');
  assert.deepEqual((await env.server.api('GET', '/api/projects/ReloadSave')).emulator, { top: { scope: { tdiv: 1e-7 } } }, 'kept on the server');
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
  assert.deepEqual((await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent.trim())))
    .filter((l) => /^(WARNING|ERROR)/.test(l)), []);
});
