// UI: an editor of a shared project changes a file of the owner's folder only when the owner shares it
// (core/collab-shared.js): on the owner's page, a text, a drawing, and a drawing's HDL made over a source too large to be
// shared: each stays as it is, said in the owner's console, in Portuguese too; the shared drawing is changed as before.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });

const until = async (fn, what, ms = 15000) => { for (const t = Date.now(); !(await fn());) { if (Date.now() - t > ms) throw new Error(`timed out: ${what}`); await new Promise(r => setTimeout(r, 100)); } };
const hdl = name => `library ieee;\nuse ieee.std_logic_1164.all;\n\nentity ${name} is\n  port (a : in std_logic; y : out std_logic);\nend ${name};\n\narchitecture rtl of ${name} is\nbegin\n  y <= a;\nend rtl;\n`;
const OWN = 'xc3s250e/src/ctl.vhd', F = 'xc3s250e/src/ctl.fsm.json', BIG = 'xc3s250e/src/big.vhd', NOTES = 'notes.txt', DRAWING = 'extra.circ.json';
const FSM = { version: 1, name: 'ctl', lang: 'vhdl', clock: 'clk', inputs: [{ name: 'go' }], outputs: [{ name: 'on1' }], initial: 's0', generatedFile: OWN,
  states: [{ id: 's0', name: 'IDLE', x: 100, y: 100, outputs: {} }, { id: 's1', name: 'RUN', x: 300, y: 100, outputs: { on1: '1' } }], transitions: [{ id: 't1', from: 's0', to: 's1', cond: 'go' }] };

uiTest('an editor changes only what the owner shares: a text, a drawing and a source too large to be shared stay as they are, said; a shared drawing is changed', () => env, async (page) => {
  const long = '-- a line\n'.repeat(110_000);
  const files = { [BIG]: hdl('big') + long, [NOTES]: long, [DRAWING]: JSON.stringify({ version: 1, name: 'extra', parts: [], wires: [], note: 'z'.repeat(1_100_000) }) };
  await makeProject(env, { name: 'Mine', top: 'one', files: { 'xc3s250e/src/one.vhd': hdl('one'), [F]: JSON.stringify(FSM, null, 2), ...files } });
  const read = f => readWs(env, 'Mine', f);
  await page.openProject('Mine');
  await page.eval(async f => (await import('/js/drawings.js')).syncDrawingHdl(f), F);
  const edit = await page.eval(async () => { const m = await import('/js/collab-share.js'); await m.startSharing('Ana'); return m.editorsLink(); });
  const ep = await env.newPage(env.server.url);
  try {
    await ep.waitFor(() => window.SilinxApp && window.Silinx?.startupChecked, [], { what: 'app boot' });
    await ep.goto(`${new URL(edit).origin}/?f=1${new URL(edit).hash}`);
    await ep.waitDialog('Follow a Shared Project');
    await ep.fill('.dlg-overlay input[data-field=name]', 'Rui');
    await ep.dialogButton('Follow');
    await ep.waitFor(() => window.Silinx?.project?.name === 'Mine' && window.Silinx.startupChecked, [], { what: 'the project open', timeout: 30000 });
    await page.waitConsole(/^Rui edits your project "Mine" with you\.$/m);
    // (the disk as the owner's page left it: a drawing in its own layout)
    const was = Object.fromEntries(await Promise.all([...Object.keys(files), F].map(async p => [p, await read(p)])));
    await ep.eval(async (notes, drawing) => {
      const { collab } = await import('/js/collab-state.js'), D = await import('/core/collab-doc.js'), M = await import('/core/collab-model.js'), doc = collab.session.doc;
      D.putFile(doc, notes, 'a');
      D.putFile(doc, notes, 'mine');
      M.putDrawing(doc, drawing, { version: 1, name: 'mine', parts: [], wires: [] });
    }, NOTES, DRAWING);
    await page.waitConsole(/^WARNING: An editor's change undone \(.*\): notes\.txt/m);
    await page.waitConsole(/^WARNING: extra\.circ\.json: an editor's change not written: the file is not shared\.$/m);
    const change = more => ep.eval(async (f, x) => {
      const { collab } = await import('/js/collab-state.js'), M = await import('/core/collab-model.js'), doc = collab.session.doc, { model } = M.drawingModel(doc, f);
      M.putDrawing(doc, f, { ...model, ...x }, { base: model });
    }, F, more);
    await change({ generatedFile: BIG, lang: 'verilog' });
    const LINE = `${F}: an editor's change not written: its HDL would be made in ${BIG}, which is not shared.`;
    await until(async () => (await page.consoleText()).includes(`WARNING: ${LINE}`), 'the link refused, said');
    for (const [p, t] of Object.entries(was)) assert.ok(await read(p) === t, `${p} as it was`);
    await ep.waitFor(async (f, own) => { const { collab } = await import('/js/collab-state.js'), M = await import('/core/collab-model.js'); return M.drawingModel(collab.session.doc, f).model.generatedFile === own; }, [F, OWN], { what: 'the link undone at the editor\'s' });
    await change({ states: FSM.states.map(s => (s.id === 's0' ? { ...s, name: 'STILL' } : s)) });
    await until(async () => /STILL/i.test(await read(OWN)), 'the shared drawing\'s HDL');
    const pt = await page.eval(async lines => { const m = await import('/js/i18n.js'); await m.lateDictionaries; m.setLanguage('pt'); const r = lines.map(l => m.t(l)); m.setLanguage('en'); return r; }, [LINE, `${DRAWING}: an editor's change not written: the file is not shared.`]);
    assert.deepEqual(pt, [`${F}: a alteração de um editor não foi escrita: o seu HDL seria feito em ${BIG}, que não é partilhado.`, `${DRAWING}: a alteração de um editor não foi escrita: o ficheiro não é partilhado.`]);
    assert.deepEqual([page.errors, ep.errors], [[], []]);
  } finally { await ep.close(); await page.eval(async () => (await import('/js/collab-share.js')).stopSharing()); }
});
