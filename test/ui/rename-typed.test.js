// UI: what is typed or drawn in a file while its Rename… is running (#12144). The command saves the open documents, reads the project's
// files, then closes the file's document and opens it again under its new name: what came in between is in the renamed file, its
// drawing's HDL made of it. Rename Module, whose files' new texts are made by then, renames nothing and says so. No other warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const INV = 'library ieee; use ieee.std_logic_1164.all;\nentity inv is port (a : in std_logic; y : out std_logic); end;\narchitecture r of inv is begin y <= not a; end r;\n';
const FSM = JSON.stringify({ version: 1, kind: 'fsm', name: 'm', lang: 'vhdl', type: 'moore', clock: 'clk', reset: { name: 'rst', active: 'high', sync: false }, inputs: [], outputs: [], initial: 's0',
  states: [{ id: 's0', name: 'IDLE', x: 80, y: 80, outputs: {} }], transitions: [], generatedFile: 'basys2/src/m.vhd' }, null, 1);

// `change` ({ type: text } typed, or { state: a state's new name } drawn) made in the page as the command reads the project, its documents saved before
const held = (page, file, change) => page.eval(async (f, src) => {
  const d = window.Silinx.docs.find(x => x.path === f), real = window.__realFetch ||= window.fetch;
  window.__typed = false;
  window.fetch = async (url, opts) => {
    if (!window.__typed && window.__ready && (!opts?.method || opts.method === 'GET') && String(url).startsWith('/api/projects/')) {
      window.__typed = true;
      if (src.type) d.editor.view.dispatch({ changes: { from: 0, insert: src.type } });
      else { const e = d.fsmEditor, m = structuredClone(e.getModel()); m.states[0].name = src.state; e.setModel(m); d.dirty = true; }
      await new Promise(r => setTimeout(r, 50));
    }
    return real(url, opts);
  };
}, file, change);

// Rename… of `file` to `to`, or of its module to `mod`, as the dialog does
const renameTo = async (page, file, to, mod = false) => {
  page.eval(async f => { await (await import('/js/rename.js')).renameDialog(f); window.__done = true; }, file).catch(() => {});
  await page.waitDialog('Rename');
  await page.fill('.dlg-overlay .form-grid input[type=text]', to, { index: 0 });
  if (mod) await page.eval(() => { const c = document.querySelector('.dlg-overlay input[type=checkbox]'); if (c.checked) c.click(); });
  await page.eval(() => { window.__ready = true; });
  await page.dialogButton('Rename');
  await page.waitFor(() => window.__done, [], { what: 'the rename ended' });
  assert.ok(await page.eval(() => { window.__done = window.__ready = false; return window.__typed; }), 'changed while it ran');
};
const warnings = async (page, n) => (await page.consoleText()).split('\n').slice(n - 1).filter(l => /^(WARNING|ERROR)/.test(l));

uiTest('#12144 what is typed or drawn in a file while its Rename… runs is in the renamed file; Rename Module renames nothing then', E, async (page) => {
  await makeProject(env, { name: 'RenTyped', files: { 'basys2/src/inv.vhd': INV, 'basys2/src/notes.txt': 'notes\n', 'basys2/src/m.fsm.json': FSM }, top: 'inv', board: 'basys2' });
  await page.openProject('RenTyped');
  const n = (await page.consoleText()).split('\n').length, read = f => page.eval(async p => (await import('/js/api.js')).api.readFile('RenTyped', p), f);

  // a text
  await page.eval(() => window.SilinxApp.openFile('basys2/src/notes.txt'));
  await page.waitFor(() => window.Silinx.active?.path === 'basys2/src/notes.txt' && window.Silinx.active.editor);
  await held(page, 'basys2/src/notes.txt', { type: 'typed\n' });
  await renameTo(page, 'basys2/src/notes.txt', 'basys2/src/memo.txt');
  assert.equal(await read('basys2/src/memo.txt'), 'typed\nnotes\n');
  assert.equal(await page.eval(() => window.Silinx.docs.find(d => d.path === 'basys2/src/memo.txt').editor.getValue()), 'typed\nnotes\n');

  // a drawing: its HDL too
  await page.eval(() => window.SilinxApp.openFile('basys2/src/m.fsm.json'));
  await page.waitFor(() => window.Silinx.active?.path === 'basys2/src/m.fsm.json' && window.Silinx.active.fsmEditor);
  await held(page, 'basys2/src/m.fsm.json', { state: 'DRAWN' });
  await renameTo(page, 'basys2/src/m.fsm.json', 'basys2/src/k.fsm.json');
  assert.equal(JSON.parse(await read('basys2/src/k.fsm.json')).states[0].name, 'DRAWN');
  await page.waitFor(async () => /DRAWN/i.test(await (await import('/js/api.js')).api.readFile('RenTyped', 'basys2/src/m.vhd').catch(() => '')), [], { what: 'its HDL made of it' });
  assert.deepEqual(await warnings(page, n), [], 'no warnings');

  // Rename Module: said, nothing renamed, what was typed still in its editor
  await page.eval(() => window.SilinxApp.openFile('basys2/src/inv.vhd'));
  await page.waitFor(() => window.Silinx.active?.path === 'basys2/src/inv.vhd' && window.Silinx.active.editor);
  await held(page, 'basys2/src/inv.vhd', { type: '-- again\n' });
  await renameTo(page, 'basys2/src/inv.vhd', 'inv2', true);
  assert.deepEqual(await warnings(page, n), ['ERROR: Rename: basys2/src/inv.vhd was changed while the rename was being prepared: nothing was renamed, rename it again']);
  assert.match(await page.eval(() => window.Silinx.docs.find(d => d.path === 'basys2/src/inv.vhd').editor.getValue()), /^-- again\n[^]*entity inv is/);
});

const TOP = 'library ieee; use ieee.std_logic_1164.all;\nentity top is port (a : in std_logic; y : out std_logic); end;\narchitecture r of top is begin u : entity work.inv port map (a => a, y => y); end r;\n';
const SYM = JSON.stringify({ version: 1, kind: 'symbol', module: 'inv', pins: [{ name: 'a', side: 'W' }, { name: 'y', side: 'E' }], spacing: 20, width: null, height: null, title: 'top' }, null, 1);

uiTest('#12144 a key typed as Rename Module closes the documents: nothing renamed, the document closed by then back, the key in its editor and its file', E, async (page) => {
  await makeProject(env, { name: 'RenClosing', files: { 'basys2/src/inv.vhd': INV, 'basys2/src/top.vhd': TOP }, top: 'top', board: 'basys2' });
  await page.openProject('RenClosing');
  const n = (await page.consoleText()).split('\n').length, read = f => page.eval(async p => (await import('/js/api.js')).api.readFile('RenClosing', p), f);
  for (const f of ['basys2/src/inv.vhd', 'basys2/src/top.vhd']) { await page.eval(p => window.SilinxApp.openFile(p), f); await page.waitFor(p => window.Silinx.active?.path === p && window.Silinx.active.editor, [f]); }
  const tabs = () => page.eval(() => window.Silinx.docs.map(d => d.path)), was = await tabs();
  // (the key as the first of the two has closed)
  await page.eval(() => {
    const [first, last] = window.Silinx.docs, real = first.destroy;
    first.destroy = () => { real?.(); queueMicrotask(() => { window.__typed = true; last.editor.view.dispatch({ changes: { from: 0, insert: '-- KEY\n' } }); }); };
  });
  await renameTo(page, 'basys2/src/inv.vhd', 'inv2', true);
  const last = was[1];
  assert.deepEqual(await warnings(page, n), [`ERROR: Rename: ${last} was changed while the rename was being prepared: nothing was renamed, rename it again`]);
  assert.deepEqual(await tabs(), was);
  assert.match(await page.eval(p => window.Silinx.docs.find(d => d.path === p).editor.getValue(), last), /^-- KEY\n/);
  await page.waitFor(async p => /^-- KEY\n/.test(await (await import('/js/api.js')).api.readFile('RenClosing', p)), [last], { what: 'the key saved' });
  assert.match(await read('basys2/src/inv.vhd'), /entity inv is/);
  assert.match(await read('basys2/src/top.vhd'), /entity work\.inv /);
});

uiTest('#12144 a symbol edited while its file\'s Rename… runs: what was changed is in the renamed file', E, async (page) => {
  const from = 'basys2/src/part.sym.json', to = 'basys2/src/piece.sym.json';
  await makeProject(env, { name: 'RenSymbol', files: { 'basys2/src/inv.vhd': INV, [from]: SYM }, top: 'inv', board: 'basys2' });
  await page.openProject('RenSymbol');
  const n = (await page.consoleText()).split('\n').length;
  await page.eval(p => window.SilinxApp.openFile(p), from);
  await page.waitFor(p => window.Silinx.active?.path === p && window.Silinx.active.symEditor, [from]);
  await page.eval(p => {
    const d = window.Silinx.docs.find(x => x.path === p), real = window.__realFetch ||= window.fetch;
    window.__typed = false;
    window.fetch = async (url, opts) => {
      if (!window.__typed && window.__ready && (!opts?.method || opts.method === 'GET') && String(url).startsWith('/api/projects/')) {
        window.__typed = true;
        const was = d.symEditor.getSymbol;
        d.symEditor.getSymbol = () => ({ ...was(), spacing: 40 });
        window.SilinxApp.setDirty(d, true);
      }
      return real(url, opts);
    };
  }, from);
  await renameTo(page, from, to);
  assert.equal(await page.eval(async p => JSON.parse(await (await import('/js/api.js')).api.readFile('RenSymbol', p)).spacing, to), 40);
  assert.deepEqual(await page.eval(() => window.Silinx.docs.map(d => d.path)), [to]);
  assert.deepEqual(await warnings(page, n), []);
});
