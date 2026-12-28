// UI: in a project shared live, an editor's change that arrives between the two writes of one save of the owner's (#11389):
// the save's own text, which has not the editor's last line, then the shared text. The file is read for that change once
// the save has ended, never between the two, and every line stays, also when the second write fails: on the disk, at the
// owner's and at the editor's.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });

const P = 'xc3s250e/src/top.vhd';
const TOP = 'library ieee;\nuse ieee.std_logic_1164.all;\n\nentity top is\n  port (a : in std_logic; y : out std_logic);\nend top;\n\narchitecture rtl of top is\nbegin\n  y <= not a;\nend rtl;\n';
const text = (pg) => pg.eval(() => window.Silinx.active.editor.getValue());
const type = (pg, line, s) => pg.eval((l, t) => { const ed = window.Silinx.active.editor; ed.setCursor({ line: l, ch: 0 }); ed.replaceSelection(t); }, line, s);
const until = async (fn, what, ms = 20000) => { for (let t = Date.now(); Date.now() - t < ms;) { if (await fn()) return; await new Promise((r) => setTimeout(r, 100)); } assert.fail(`timed out: ${what}`); };
const warnings = async (page) => (await page.consoleText()).split('\n').map((l) => l.trim()).filter((l) => /^(WARNING|ERROR)/.test(l));

uiTest('#11389 an editor\'s change between the two writes of a save of the owner\'s: the file read after the save, no line lost', () => env, async (page) => {
  await makeProject(env, { name: 'Between', top: 'top', files: { [P]: TOP } });
  await page.openProject('Between');
  await page.eval((p) => window.SilinxApp.openFile(p), P);
  const edit = await page.eval(async () => { const m = await import('/js/collab-share.js'); await m.startSharing('Ana'); return m.editorsLink(); });
  const ep = await env.newPage(env.server.url);
  try {
    await ep.waitFor(() => window.SilinxApp && window.Silinx?.startupChecked, [], { what: 'app boot' });
    await ep.goto(`${new URL(edit).origin}/?f=1${new URL(edit).hash}`);
    await ep.waitDialog('Follow a Shared Project');
    await ep.fill('.dlg-overlay input[data-field=name]', 'Rui');
    await ep.dialogButton('Follow');
    await ep.waitFor(() => window.Silinx?.project?.name === 'Between' && window.Silinx.startupChecked, [], { what: 'the project open', timeout: 30000 });
    await ep.eval((p) => window.SilinxApp.openFile(p), P);
    for (const pg of [page, ep]) await pg.waitFor((p) => window.Silinx.active?.path === p && window.Silinx.active.liveBound, [P], { what: 'the file open, bound' });
    const one = `-- Rui's first\n${TOP}`, both = `-- Rui's first\n-- Rui's second\n${TOP}`;
    await type(ep, 0, '-- Rui\'s first\n');
    await until(async () => await readWs(env, 'Between', P) === one, 'Rui\'s first line on the disk');
    await page.waitFor((t) => window.Silinx.active.editor.getValue() === t && !window.Silinx.active.dirty, [one], { what: 'Rui\'s first line at Ana\'s, saved' });
    // Ana's save, its text from before Rui's first line: the answer to its first write is held until the file was read, or
    // 2.5 s passed
    await page.eval((p, stale) => {
      const d = window.Silinx.active, was = window.fetch, isFile = (u) => String(u?.url ?? u).includes(`/file?path=${encodeURIComponent(p)}`);
      const w = window.__between = { reads: 0, held: false, done: false };
      let begun; const read = new Promise(r => { begun = r; });
      window.fetch = async (u, o) => {
        const r = await was(u, o);
        if (isFile(u) && (o?.method || 'GET') === 'GET' && w.held && !w.done) { w.reads++; begun(); }
        else if (isFile(u) && o?.method === 'PUT' && !w.held) { w.held = true; await Promise.race([read, new Promise(x => setTimeout(x, 2500))]); await new Promise(x => setTimeout(x, 300)); w.done = true; }
        return r;
      };
      // (as a save of the page's own: no other of the file meanwhile)
      d._flush = d._saving = import('/js/api.js').then(({ api }) => api.writeFile(window.Silinx.project.name, p, stale)).finally(() => { d._flush = d._saving = null; window.fetch = was; w.ended = true; });
    }, P, TOP);
    await page.waitFor(() => window.__between.held, [], { what: 'the save\'s first write' });
    await type(ep, 1, '-- Rui\'s second\n');
    await page.waitFor(() => window.__between.ended, [], { what: 'the save\'s end' });
    await until(async () => await readWs(env, 'Between', P) === both, 'both lines on the disk');
    await new Promise((r) => setTimeout(r, 1500));   // (what is still on its way)
    assert.deepEqual({ disk: await readWs(env, 'Between', P), ana: await text(page), rui: await text(ep) }, { disk: both, ana: both, rui: both });
    assert.equal(await page.eval(() => window.__between.reads), 0, 'the file not read between the two writes');
    // the same save, its second write refused: the disk has its own text, with neither line; Rui's next change is written
    // with both
    const failed = await page.eval(async (p, stale) => {
      const d = window.Silinx.active, was = window.fetch, { api } = await import('/js/api.js');
      let puts = 0;
      window.fetch = (u, o) => (o?.method === 'PUT' && String(u?.url ?? u).includes(`/file?path=${encodeURIComponent(p)}`) && ++puts === 2 ? Promise.reject(new TypeError('the connection broken')) : was(u, o));
      const saving = api.writeFile(window.Silinx.project.name, p, stale);
      d._flush = d._saving = saving.catch(() => {});
      try { await saving; return { puts }; } catch (e) { return { puts, error: true }; } finally { window.fetch = was; d._flush = d._saving = null; }
    }, P, TOP);
    assert.deepEqual(failed, { puts: 2, error: true });
    // (away from the first two: next to them it would clash with their deletion, not merge with it)
    const all = `${both}-- Rui's third\n`;
    await type(ep, both.split('\n').length - 1, "-- Rui's third\n");
    await until(async () => await readWs(env, 'Between', P) === all, 'the three lines on the disk');
    await new Promise((r) => setTimeout(r, 1500));
    assert.deepEqual({ disk: await readWs(env, 'Between', P), ana: await text(page), rui: await text(ep) }, { disk: all, ana: all, rui: all });
    const said = await warnings(page);
    assert.equal(said.length, 1, said.join('\n'));
    assert.match(said[0], /^WARNING: Project "Between" was changed by an editor of its shared link: /);
    assert.deepEqual(await warnings(ep), []);
  } finally { await ep.close(); await page.eval(async () => (await import('/js/collab-share.js')).stopSharing()); }
});
