// UI: an editor's change on its way while the owner's page renames or deletes its file (#9376), and an editor's Rename of
// a drawing's HDL (#9377): the change in the renamed file, on the owner's disk and at both pages; the deleted one's kept
// apart, said in the owner's console, in Portuguese too; the drawing's link follows its HDL, no old file left.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const hdl = name => `library ieee;\nuse ieee.std_logic_1164.all;\n\nentity ${name} is\n  port (a : in std_logic; y : out std_logic);\nend ${name};\n\narchitecture rtl of ${name} is\nbegin\n  y <= a;\nend rtl;\n`;
const FSM = { version: 1, name: 'ctl', lang: 'vhdl', clock: 'clk', inputs: [{ name: 'go' }], outputs: [{ name: 'on1' }], initial: 's0', generatedFile: 'xc3s250e/src/ctl.vhd',
  states: [{ id: 's0', name: 'IDLE', x: 100, y: 100, outputs: {} }, { id: 's1', name: 'RUN', x: 300, y: 100, outputs: { on1: '1' } }], transitions: [{ id: 't1', from: 's0', to: 's1', cond: 'go' }] };
const lines = async (page, re) => (await page.consoleText()).split('\n').map(l => l.trim()).filter(l => re.test(l));
const until = async (fn, what, ms = 15000) => { for (const t = Date.now(); !(await fn());) { if (Date.now() - t > ms) throw new Error(`timed out: ${what}`); await new Promise(r => setTimeout(r, 100)); } };

uiTest('#9376 #9377 an editor\'s change on its way as the owner renames or deletes its file: in the renamed one, or kept apart, said; an editor\'s rename of a drawing\'s HDL: its link too', E, async (page) => {
  const A = 'xc3s250e/src/one.vhd', B = 'xc3s250e/src/uno.vhd', D = 'xc3s250e/src/two.vhd', LATE = 'xc3s250e/src/two.late.vhd', F = 'xc3s250e/src/ctl.fsm.json', NEW = 'xc3s250e/src/ctrl.vhd';
  await makeProject(env, { name: 'Late', top: 'one', files: { [A]: hdl('one'), [D]: hdl('two'), [F]: JSON.stringify(FSM, null, 2) } });
  const read = f => readWs(env, 'Late', f), there = f => fs.access(path.join(env.server.workspace, 'Late', f)).then(() => true, () => false);
  await page.openProject('Late');
  // (the drawing's HDL, made as its save makes it)
  await page.eval(async f => (await import('/js/drawings.js')).syncDrawingHdl(f), F);
  await until(() => there(FSM.generatedFile), 'the drawing\'s HDL');
  const edit = await page.eval(async () => { const m = await import('/js/collab-share.js'); await m.startSharing('Ana'); return m.editorsLink(); });
  const ep = await env.newPage(env.server.url);
  try {
    await ep.waitFor(() => window.SilinxApp && window.Silinx?.startupChecked, [], { what: 'app boot' });
    await ep.goto(`${new URL(edit).origin}/?f=1${new URL(edit).hash}`);
    await ep.waitDialog('Follow a Shared Project');
    await ep.fill('.dlg-overlay input[data-field=name]', 'Rui');
    await ep.dialogButton('Follow');
    await ep.waitFor(() => window.Silinx?.project?.name === 'Late' && window.Silinx.startupChecked, [], { what: 'the project open', timeout: 30000 });
    await page.waitConsole(/^Rui edits your project "Late" with you\.$/m);
    const write = (p, more) => ep.eval(async (f, t) => { const { api } = await import('/js/api.js'); await api.writeFile('Late', f, await api.readFile('Late', f) + t); }, p, more);
    await write(A, '-- first\n');
    await until(async () => (await read(A)).endsWith('-- first\n'), 'an edit, as any');
    // what the editor's page sends held on its way, while the owner renames one file and deletes another
    await ep.eval(() => { const p = WebSocket.prototype, send = p.send; window.__held = []; p.send = function (...a) { window.__held.push(() => send.apply(this, a)); }; window.__release = () => { p.send = send; for (const f of window.__held) f(); }; });
    await write(A, '-- on its way\n');
    await write(D, '-- kept\n');
    await page.eval(async (a, b, d) => { const { api } = await import('/js/api.js'); await api.renameFile('Late', a, b); await api.deleteFile('Late', d); }, A, B, D);
    await ep.waitFor((a, b, d) => { const t = window.Silinx.fileTree; return t.includes(b) && !t.includes(a) && !t.includes(d); }, [A, B, D], { what: 'the rename at the editor\'s', timeout: 15000 });
    await ep.eval(() => window.__release());
    await until(async () => (await read(B)).endsWith('-- first\n-- on its way\n'), 'the change in the renamed file');
    await until(async () => await there(LATE) && (await read(LATE)) === `${hdl('two')}-- kept\n`, 'the deleted one\'s, apart');
    assert.deepEqual([await there(A), await there(D)], [false, false]);
    await page.waitConsole(/^xc3s250e\/src\/one\.vhd: an editor's change made before it was renamed is in xc3s250e\/src\/uno\.vhd\.$/m);
    await page.waitConsole(/^WARNING: xc3s250e\/src\/two\.vhd: an editor's change made before it was deleted is kept in xc3s250e\/src\/two\.late\.vhd\.$/m);
    // an editor's Rename of the drawing's HDL
    await ep.eval(async (a, b) => { const { api } = await import('/js/api.js'); await api.renameFile('Late', a, b); }, FSM.generatedFile, NEW);
    await until(async () => await there(NEW) && !(await there(FSM.generatedFile)) && JSON.parse(await read(F)).generatedFile === NEW, 'renamed, its link too');
    const warn = await lines(page, /^(WARNING|ERROR)/);
    assert.deepEqual(warn.filter(l => !/^WARNING: Project "Late" was changed by an editor/.test(l)), [`WARNING: ${D}: an editor's change made before it was deleted is kept in ${LATE}.`]);
    assert.deepEqual([await lines(ep, /^(WARNING|ERROR)/), ep.errors], [[], []]);
    const pt = await page.eval(async line => { const m = await import('/js/i18n.js'); await m.lateDictionaries; m.setLanguage('pt'); const r = m.t(line); m.setLanguage('en'); return r; }, `${D}: an editor's change made before it was deleted is kept in ${LATE}.`);
    assert.equal(pt, `${D}: a alteração de um editor feita antes de ser apagado fica guardada em ${LATE}.`);
  } finally { await ep.close(); await page.eval(async () => (await import('/js/collab-share.js')).stopSharing()); }
});
