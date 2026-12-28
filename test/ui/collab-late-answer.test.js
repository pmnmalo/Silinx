// UI: in a project shared live, an editor's change written on the owner's disk, whose answer comes after that to a save of the
// owner's written over it (#11391): a text's, the save's second write refused, and a drawing's not open at the owner's. No
// line nor name is lost, then nor at the next change.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const P = 'xc3s250e/src/top.vhd', FSM = 'basys2/src/traffic.fsm.json';
const TOP = 'library ieee;\nuse ieee.std_logic_1164.all;\n\nentity top is\n  port (a : in std_logic; y : out std_logic);\nend top;\n\narchitecture rtl of top is\nbegin\n  y <= not a;\nend rtl;\n';
const until = async (fn, what, state = async () => '', ms = 20000) => { for (const t = Date.now(); !(await fn());) { if (Date.now() - t > ms) assert.fail(`timed out: ${what} ${JSON.stringify(await state())}`); await new Promise(r => setTimeout(r, 100)); } };
const warnings = async page => (await page.consoleText()).split('\n').map(l => l.trim()).filter(l => /^(WARNING|ERROR)/.test(l) && !/^WARNING: Project "\w+" was changed by an editor of its shared link: /.test(l));
const text = pg => pg.eval(() => window.Silinx.active.editor.getValue());
const type = (pg, line, s) => pg.eval((l, t) => { const ed = window.Silinx.active.editor; ed.setCursor({ line: l, ch: 0 }); ed.replaceSelection(t); }, line, s);
// the owner's page: the answer to the first write of `p` with `mark` in it held until end()
const holdWrite = (page, p, mark) => page.eval((f, m) => {
  const was = window.fetch;
  let end, got = false;
  const ended = new Promise(r => { end = r; });
  window.__write = { got: () => got, end: () => { window.fetch = was; end(); } };
  window.fetch = async (u, o) => {
    const mine = !got && o?.method === 'PUT' && String(u?.url ?? u).includes(`/file?path=${encodeURIComponent(f)}`) && String(o.body).includes(m);
    const r = await was(u, o);
    if (mine) { got = true; await ended; }
    return r;
  };
}, p, mark);

async function shared(page, name, fn) {
  await page.openProject(name);
  if (name === 'LateText') await page.eval(p => window.SilinxApp.openFile(p), P);
  const edit = await page.eval(async () => { const m = await import('/js/collab-share.js'); await m.startSharing('Ana'); return m.editorsLink(); });
  const ep = await env.newPage(env.server.url);
  try {
    await ep.waitFor(() => window.SilinxApp && window.Silinx?.startupChecked, [], { what: 'app boot' });
    await ep.goto(`${new URL(edit).origin}/?f=1${new URL(edit).hash}`);
    await ep.waitDialog('Follow a Shared Project');
    await ep.fill('.dlg-overlay input[data-field=name]', 'Rui');
    await ep.dialogButton('Follow');
    await ep.waitFor(n => window.Silinx?.project?.name === n && window.Silinx.startupChecked, [name], { what: 'the project open', timeout: 30000 });
    await fn(ep);
    assert.deepEqual([await warnings(page), await warnings(ep)], [[], []]);
  } finally { await ep.close(); await page.eval(async () => (await import('/js/collab-share.js')).stopSharing()); }
}

uiTest('#11391 an editor\'s line answered after a save of the owner\'s written over it, whose second write is refused: written back with the next change, no line lost', E, async (page) => {
  await makeProject(env, { name: 'LateText', top: 'top', files: { [P]: TOP } });
  await shared(page, 'LateText', async (ep) => {
    await ep.eval(p => window.SilinxApp.openFile(p), P);
    for (const pg of [page, ep]) await pg.waitFor(p => window.Silinx.active?.path === p && window.Silinx.active.liveBound, [P], { what: 'the file open, bound' });
    await holdWrite(page, P, '-- Rui 1');
    await type(ep, 0, '-- Rui 1\n');
    await page.waitFor(() => window.__write.got(), [], { what: 'Rui\'s line written, not answered' });
    assert.equal(await readWs(env, 'LateText', P), `-- Rui 1\n${TOP}`);
    // (a save of the page's own, its text from before Rui's line)
    const saved = await page.eval(async (p, stale) => {
      const d = window.Silinx.active, was = window.fetch, { api } = await import('/js/api.js');
      let puts = 0;
      window.fetch = (u, o) => (o?.method === 'PUT' && String(u?.url ?? u).includes(`/file?path=${encodeURIComponent(p)}`) && ++puts === 2 ? Promise.reject(new TypeError('the connection broken')) : was(u, o));
      const saving = api.writeFile(window.Silinx.project.name, p, stale);
      d._flush = d._saving = saving.catch(() => {});
      try { await saving; return { puts }; } catch { return { puts, error: true }; } finally { window.fetch = was; d._flush = d._saving = null; }
    }, P, TOP);
    assert.deepEqual([saved, await readWs(env, 'LateText', P)], [{ puts: 2, error: true }, TOP]);
    await page.eval(() => window.__write.end());
    await new Promise(r => setTimeout(r, 1000));   // (the answer taken)
    const all = `-- Rui 1\n${TOP}-- Rui 2\n`;
    await type(ep, all.split('\n').length - 2, '-- Rui 2\n');
    const now = async () => ({ disk: await readWs(env, 'LateText', P), ana: await text(page), rui: await text(ep) });
    await until(async () => (await now()).disk === all, 'both lines on the disk', now);
    await new Promise(r => setTimeout(r, 1500));
    assert.deepEqual(await now(), { disk: all, ana: all, rui: all });
  });
});

uiTest('#11391 an editor\'s change of a drawing answered after a save of the owner\'s written over it: both on the disk and in the documents', E, async (page) => {
  await makeProject(env, { name: 'LateDrawing', template: 'traffic-fpga' });
  await shared(page, 'LateDrawing', async (ep) => {
    const names = m => m && m.states.map(s => s.name), disk = async () => JSON.parse(await readWs(env, 'LateDrawing', FSM));
    const live = pg => pg.eval(async f => { const { collab } = await import('/js/collab-state.js'), M = await import('/core/collab-model.js'); return M.drawingModel(collab.session.doc, f)?.model ?? null; }, FSM);
    const rename = (k, v) => ep.eval(async (f, i, name) => {
      const { collab } = await import('/js/collab-state.js'), M = await import('/core/collab-model.js'), doc = collab.session.doc;
      const m = M.drawingModel(doc, f).model, x = structuredClone(m);
      x.states[i].name = name;
      M.putDrawing(doc, f, x, { base: m, client: doc.clientID });
    }, FSM, k, v);
    const own = await disk(), n0 = names(own);
    await holdWrite(page, FSM, 'EDITED1');
    await rename(1, 'EDITED1');
    await page.waitFor(() => window.__write.got(), [], { what: 'the editor\'s change written, not answered' });
    own.states[0].name = 'OWN1';
    await page.eval(async (p, t) => { const { api } = await import('/js/api.js'); await api.writeFile(window.Silinx.project.name, p, t); }, FSM, `${JSON.stringify(own, null, 2)}\n`);
    assert.equal(names(await disk())[1], n0[1], 'the save written over the editor\'s change');
    await page.eval(() => window.__write.end());
    const now = async () => ({ disk: names(await disk()), ana: names(await live(page)), rui: names(await live(ep)) });
    const everywhere = async (want, what) => {
      await until(async () => Object.values(await now()).every(v => JSON.stringify(v) === JSON.stringify(want)), what, now);
      await new Promise(r => setTimeout(r, 1500));
      assert.deepEqual(await now(), { disk: want, ana: want, rui: want });
    };
    const want = ['OWN1', 'EDITED1', ...n0.slice(2)];
    await everywhere(want, 'both names');
    await rename(2, 'EDITED2');
    await everywhere([...want.slice(0, 2), 'EDITED2', ...n0.slice(3)], 'the next change too');
  });
});
