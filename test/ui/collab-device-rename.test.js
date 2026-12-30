// UI (#11641): on the owner's page, a device that has files is not renamed by an editor of the project shared live: the
// bench and the device's folder stay as they are, the bench is put back at the editor's, and the owner's console says why,
// in Portuguese too; what else the editor does to the bench is written.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, readWs } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const BENCH = 'bench.circ.json', TOP = 'module top(input sw, output led);\n  assign led = sw;\nendmodule\n';
const until = async (fn, what, ms = 15000) => { for (const t = Date.now(); !(await fn());) { if (Date.now() - t > ms) throw new Error(`timed out: ${what}`); await new Promise(r => setTimeout(r, 100)); } };

uiTest('#11641 an editor renames a device of the shared bench: not written, put back, said, English and Portuguese; a device moved is written', () => env, async (page) => {
  const dir = path.join(env.server.workspace, 'DevShare');
  const bench = { format: 'silinx-circuit', version: 1, name: 'bench', lang: 'verilog', wires: [], parts: ['d1', 'd2'].map((label, i) => ({ id: `F${i + 1}`, type: 'fpga-basys2', x: i * 600, y: 0, label, module: 'top' })) };
  for (const [f, t] of [[BENCH, JSON.stringify(bench)], ['d1/src/top.v', TOP], ['d2/src/top.v', TOP],
    ['silinx.json', JSON.stringify({ format: 6, name: 'DevShare', profile: 'system', files: ['d1', 'd2'].map((d) => ({ path: `${d}/src/top.v`, lang: 'verilog', role: 'design' })) })]]) {
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    fs.writeFileSync(path.join(dir, f), t);
  }
  const parts = async () => JSON.parse(await readWs(env, 'DevShare', BENCH)).parts;
  await page.openProject('DevShare');
  const edit = await page.eval(async () => { const m = await import('/js/collab-share.js'); await m.startSharing('Ana'); return m.editorsLink(); });
  const ep = await env.newPage(env.server.url);
  try {
    await ep.waitFor(() => window.SilinxApp && window.Silinx?.startupChecked, [], { what: 'app boot' });
    await ep.goto(`${new URL(edit).origin}/?f=1${new URL(edit).hash}`);
    await ep.waitDialog('Follow a Shared Project');
    await ep.fill('.dlg-overlay input[data-field=name]', 'Rui');
    await ep.dialogButton('Follow');
    await ep.waitFor(() => window.Silinx?.project?.name === 'DevShare' && window.Silinx.startupChecked, [], { what: 'the project open', timeout: 30000 });
    await page.waitConsole(/^Rui edits your project "DevShare" with you\.$/m);
    const change = more => ep.eval(async (f, x) => {
      const { collab } = await import('/js/collab-state.js'), M = await import('/core/collab-model.js'), doc = collab.session.doc, { model } = M.drawingModel(doc, f);
      M.putDrawing(doc, f, { ...model, parts: model.parts.map(p => (p.id === 'F2' ? { ...p, ...x } : p)) }, { base: model });
    }, BENCH, more);
    await change({ y: 90 });
    await until(async () => (await parts()).find(p => p.id === 'F2').y === 90, 'the device moved, on the disk');
    await change({ label: 'two' });
    const LINE = `${BENCH}: an editor's change not written: the device d2 is renamed by the project's owner, its folder with it.`;
    await until(async () => (await page.consoleText()).includes(`WARNING: ${LINE}`), 'the rename refused, said');
    assert.deepEqual((await parts()).map(p => p.label), ['d1', 'd2']);
    assert.ok(fs.existsSync(path.join(dir, 'd2/src/top.v')) && !fs.existsSync(path.join(dir, 'two')));
    await ep.waitFor(async (f) => { const { collab } = await import('/js/collab-state.js'), M = await import('/core/collab-model.js'); return M.drawingModel(collab.session.doc, f).model.parts.find(p => p.id === 'F2').label === 'd2'; }, [BENCH], { what: 'the name put back at the editor\'s' });
    const pt = await page.eval(async l => { const m = await import('/js/i18n.js'); await m.lateDictionaries; m.setLanguage('pt'); const r = m.t(l); m.setLanguage('en'); return r; }, LINE);
    assert.equal(pt, `${BENCH}: a alteração de um editor não foi escrita: é o dono do projeto que muda o nome do dispositivo d2, e a pasta com ele.`);
    // the editor told too (#11688): renamed in its Properties, the owner's reason once in its own console, the name put back
    await ep.eval(f => window.SilinxApp.openFile(f), BENCH);
    await ep.waitFor(() => window.Silinx.active?.circuitEditor && window.Silinx.active.liveBound, [], { what: 'the bench open at the editor, bound', timeout: 30000 });
    assert.ok(!(await ep.consoleText()).includes('renamed by the project\'s owner'));
    await ep.eval(() => window.Silinx.active.circuitEditor.select({ kind: 'part', id: 'F2' }));
    await ep.waitForSelector('.doc:not([hidden]) .circ-node-in[data-prop="id"]');
    await ep.eval(() => { const i = document.querySelector('.doc:not([hidden]) .circ-node-in[data-prop="id"]'); i.value = 'three'; i.dispatchEvent(new Event('change', { bubbles: true })); });
    const TOLD = `${BENCH}: your change is not written, and is put back: the device d2 is renamed by the project's owner, its folder with it.`;
    await until(async () => (await ep.consoleText()).includes(`WARNING: ${TOLD}`), 'the editor told');
    await ep.waitFor(() => window.Silinx.active.circuitEditor.getModel().parts.find(p => p.id === 'F2').label === 'd2', [], { what: 'the name put back in its editor' });
    assert.equal((await ep.consoleText()).split(TOLD).length, 2, 'said once');
    assert.equal(await ep.eval(async l => { const m = await import('/js/i18n.js'); await m.lateDictionaries; m.setLanguage('pt'); const r = m.t(l); m.setLanguage('en'); return r; }, TOLD),
      `${BENCH}: a sua alteração não é escrita, e é reposta: é o dono do projeto que muda o nome do dispositivo d2, e a pasta com ele.`);
    assert.deepEqual((await parts()).map(p => p.label), ['d1', 'd2']);
    assert.deepEqual([page.errors, ep.errors], [[], []]);
  } finally { await ep.close(); await page.eval(async () => (await import('/js/collab-share.js')).stopSharing()); }
});
