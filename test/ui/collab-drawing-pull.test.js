// UI: a drawing of a project shared live that another program (a Git pull) changes just as an editor's change of the same
// drawing arrives, the owner's read of the file held: a state diagram and the bench, open at the owner's or not. Changes
// of different objects both kept, in the documents and on the disk; of the same field, the other program's drawing kept
// and the editor's whole in a file of its own, said. The exact warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';
import { waitBound } from './collab-helpers.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const FSM = 'basys2/src/traffic.fsm.json', BENCH = 'bench.circ.json';
const until = async (fn, what, state = async () => '', ms = 20000) => { for (const t = Date.now(); !(await fn());) { if (Date.now() - t > ms) throw new Error(`timed out: ${what} ${JSON.stringify(await state())}`); await new Promise(r => setTimeout(r, 100)); } };
const warnings = async page => (await page.consoleText()).split('\n').map(l => l.trim()).filter(l => /^(WARNING|ERROR)/.test(l) && !/^WARNING: Project "\w+" was changed by an editor/.test(l));
// a drawing of the shared document, at either page
const live = (page, p) => page.eval(async f => { const { collab } = await import('/js/collab-state.js'), M = await import('/core/collab-model.js'); return M.drawingModel(collab.session.doc, f)?.model ?? null; }, p);
// the owner's reads of `p` with `mark` in them held until end() (a slow disk or line)
const hold = (page, p, mark) => page.eval((f, m) => {
  const was = window.fetch;
  let end, got = false;
  const ended = new Promise(r => { end = r; });
  window.__read = { got: () => got, end: () => { window.fetch = was; end(); } };
  window.fetch = async (u, o) => {
    const r = await was(u, o);
    if ((o?.method || 'GET') === 'GET' && String(u?.url ?? u).includes(`/file?path=${encodeURIComponent(f)}`) && (await r.clone().text()).includes(m)) { got = true; await ended; }
    return r;
  };
}, p, mark);
// what each side changes: a name of a list's object; what is compared: the names, in their order
const KINDS = {
  [FSM]: { coll: 'states', field: 'name', open: (page) => page.eval(p => window.SilinxApp.openFsm(p), FSM), editor: 'fsmEditor' },
  [BENCH]: { coll: 'parts', field: 'label', open: (page) => page.eval(p => window.SilinxApp.openFile(p), BENCH), editor: 'circuitEditor' },
};

async function shared(page, name, p, opened, fn) {
  await makeProject(env, { name, template: 'traffic-fpga' });
  // (two switches on the bench, to be named)
  const b = JSON.parse(await readWs(env, name, BENCH));
  b.parts.push({ id: 'S1', type: 'switch', x: 40, y: 700, label: 'one' }, { id: 'S2', type: 'switch', x: 140, y: 700, label: 'two' });
  await fs.writeFile(path.join(env.server.workspace, name, BENCH), JSON.stringify(b, null, 2));
  await page.openProject(name);
  const K = KINDS[p];
  if (opened) { await K.open(page); await page.waitFor((e, f) => window.Silinx.active?.path === f && !!window.Silinx.active[e], [K.editor, p], { what: 'the drawing open' }); }
  const edit = await page.eval(async () => { const m = await import('/js/collab-share.js'); await m.startSharing('Ana'); return m.editorsLink(); });
  const ep = await env.newPage(env.server.url);
  try {
    await ep.waitFor(() => window.SilinxApp && window.Silinx?.startupChecked, [], { what: 'app boot' });
    await ep.goto(`${new URL(edit).origin}/?f=1${new URL(edit).hash}`);
    await ep.waitDialog('Follow a Shared Project');
    await ep.fill('.dlg-overlay input[data-field=name]', 'Rui');
    await ep.dialogButton('Follow');
    await ep.waitFor(n => window.Silinx?.project?.name === n && window.Silinx.startupChecked, [name], { what: 'the project open', timeout: 30000 });
    if (opened) await waitBound(page);
    await fn(ep, K);
    // (the two state diagrams of one module, as the owner's page says them, when this one checks them too)
    assert.deepEqual([(await warnings(ep)).filter(l => !/^WARNING: \S+\.late\.fsm\.json has no HDL file: /.test(l)), ep.errors], [[], []]);
  } finally { await ep.close(); await page.eval(async () => (await import('/js/collab-share.js')).stopSharing()); }
}

for (const p of [FSM, BENCH]) for (const opened of [true, false]) {
  uiTest(`#9532 a live drawing, ${p === FSM ? 'a state diagram' : 'the bench'}, ${opened ? 'open' : 'not open'} at the owner's, changed by another program as an editor's change arrives: both kept, nothing asked; the same field: the editor's apart, said`, E, async (page) => {
    const name = `Pull${p === FSM ? 'Fsm' : 'Bench'}${opened ? 'Open' : ''}`;
    await shared(page, name, p, opened, async (ep, K) => {
      const disk = async f => JSON.parse(await readWs(env, name, f)), names = m => m && m[K.coll].map(o => o[K.field]);
      const n0 = names(await disk(p)), at = n0.length - 2;   // (the last two objects)
      const both = async (i, j, theirs, mine) => {   // (theirs, mine: the names each side gives)
        const d = await disk(p);
        d[K.coll][i][K.field] = theirs;
        await hold(page, p, theirs);
        await fs.writeFile(path.join(env.server.workspace, name, p), JSON.stringify(d, null, 2));
        await page.waitFor(() => window.__read.got(), [], { what: 'the drawing read again', timeout: 30000 });
        await ep.eval(async (f, coll, k, field, v) => {
          const { collab } = await import('/js/collab-state.js'), M = await import('/core/collab-model.js'), doc = collab.session.doc;
          const m = M.drawingModel(doc, f).model, x = structuredClone(m);
          x[coll][k][field] = v;
          M.putDrawing(doc, f, x, { base: m, client: doc.clientID });
        }, p, K.coll, j, K.field, mine);
        await page.waitFor(async (f, v) => { const { collab } = await import('/js/collab-state.js'), M = await import('/core/collab-model.js'); return JSON.stringify(M.drawingModel(collab.session.doc, f).model).includes(v); }, [p, mine], { what: 'the editor\'s change at the owner\'s' });
        await page.eval(() => window.__read.end());
      };
      const everywhere = async (want, what) => {
        const all = async () => ({ disk: names(await disk(p)), ana: names(await live(page, p)), rui: names(await live(ep, p)), ...(opened ? { shown: names(await page.eval(e => window.Silinx.active?.[e]?.getModel() ?? null, K.editor)) } : {}) });
        const ok = async () => Object.values(await all()).every(v => JSON.stringify(v) === JSON.stringify(want));
        await until(ok, what, async () => ({ want, ...await all(), dlg: await page.eval(() => document.querySelector('.dlg-overlay')?.textContent ?? null), said: await warnings(page) }));
        await new Promise(r => setTimeout(r, 1500));   // (nothing older put back)
        assert.deepEqual([await ok(), await page.eval(() => !!document.querySelector('.dlg-overlay'))], [true, false], `${what}: still`);
      };
      await both(at, at + 1, 'PULLED1', 'EDITED1');
      const want = n0.map((n, i) => (i === at ? 'PULLED1' : i === at + 1 ? 'EDITED1' : n));
      await everywhere(want, 'both');
      assert.deepEqual(await warnings(page), []);
      const LATE = p.replace(/(\.\w+\.json)$/, '.late$1');
      const before = names(await disk(p));
      await both(at + 1, at + 1, 'PULLED2', 'EDITED2');
      await everywhere(before.map((n, i) => (i === at + 1 ? 'PULLED2' : n)), 'the disk\'s');
      await until(async () => !!(await readWs(env, name, LATE).catch(() => null)), 'the editor\'s, apart', async () => ({ said: (await page.consoleText()).split('\n').slice(-6), files: await page.eval(async () => [...(await import('/js/collab-state.js')).collab.session.doc.getMap('files').keys()].filter(f => /late/.test(f))) }));
      const late = await disk(LATE);
      assert.equal(late.generatedFile, undefined);
      assert.deepEqual(names(late), before.map((n, i) => (i === at + 1 ? 'EDITED2' : n)));
      const said = [`WARNING: ${p}: an editor's change, of what another program changed too, is kept in ${LATE}.`];
      // (a second state diagram of one module: the HDL is the first's)
      if (p === FSM) said.push(`WARNING: ${LATE} has no HDL file: its module traffic is the module of ${FSM} (basys2/src/traffic.vhd). Rename one of them.`);
      await until(async () => (await warnings(page)).length === said.length, 'the warnings', () => warnings(page));
      assert.deepEqual(await warnings(page), said);
    });
  });
}
