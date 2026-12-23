// UI: the open project kept as it is on disk (#2843). What the MCP server (another process, the same functions of
// server/projects.js) changes in the project shows up without opening it again: a source written, its editor and the
// Design pane updated; a new source, its row in the Design pane; a source changed in the editor and on disk, the
// question asked (in Portuguese too), each answer kept; a run made outside the page, the processes' marks and the
// Design Summary updated; a drawing told changed with the text it opened with not opened again, its edit kept (#6707).
// Both interfaces; no warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { setupUi, uiTest, makeProject, readWs, writeWs } from './harness.js';
import { newCircuit } from '../../core/circuit.js';
import { addPart } from '../../core/circuit-edit.js';

let env, P;

before(async () => {
  env = await setupUi();
  // (the MCP server's own functions, on the server's workspace)
  process.env.SILINX_WORKSPACE = env.server.workspace;
  P = await import('../../server/projects.js');
});
after(async () => { await env?.teardown?.(); });
const E = () => env;

const A = (port = 'y') => `library ieee; use ieee.std_logic_1164.all;\nentity a is port (x : in std_logic; ${port} : out std_logic); end a;\narchitecture r of a is begin ${port} <= x; end r;\n`;
const C = 'module c(input x, output y); assign y = ~x; endmodule\n';
const warnings = (page) => page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text);
const editorText = (page, path) => page.eval((p) => window.SilinxApp.S.docs.find((d) => d.path === p)?.editor?.getValue(), path);
// a change of the user in the editor, not saved yet (its autosave held: the disk's change comes first)
const editUnsaved = (page, path, text) => page.eval((p, t) => {
  const d = window.SilinxApp.S.docs.find((o) => o.path === p);
  d.editor.setValue(t);
  clearTimeout(d._autosave);
  return d.dirty;
}, path, text);

uiTest('#2843 a source written and one made outside the page: its editor and the Design pane updated; one deleted, its editor closed; the page\'s own save not told back', E, async (page) => {
  await makeProject(env, { name: 'WatchPj', top: 'a', files: { 'xc3s250e/src/a.vhd': A() } });
  await page.openProject('WatchPj');
  await page.eval(() => window.SilinxApp.openFile('xc3s250e/src/a.vhd'));
  await page.waitFor(() => !!window.SilinxApp.S.docs.find((d) => d.path === 'xc3s250e/src/a.vhd')?.editor, [], { what: 'the editor' });
  // written by the MCP server (write_file): the editor shows it, clean; the module's ports too
  await P.writeFile('WatchPj', 'xc3s250e/src/a.vhd', A('z'));
  await page.waitFor((t) => window.SilinxApp.S.docs.find((d) => d.path === 'xc3s250e/src/a.vhd')?.editor?.getValue() === t, [A('z')], { what: 'the editor reloaded' });
  await page.waitConsole(/src\/a\.vhd reloaded: changed outside Silinx\./);
  assert.equal(await page.eval(() => window.SilinxApp.S.docs.find((d) => d.path === 'xc3s250e/src/a.vhd').dirty), false);
  await page.waitFor(() => window.SilinxApp.S.modules.find((m) => m.name === 'a')?.portList?.some((p) => p.name === 'z'), [], { what: 'the module\'s new port' });
  // a new source (new_source): its row in the Design pane
  await P.writeFile('WatchPj', 'xc3s250e/src/c.v', C);
  // (its row by its label: the row names no file since #7576, its label next to its badges in the pane's text, #7598)
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent.trim() === 'c') && window.SilinxApp.S.modules.some((m) => m.name === 'c'), [], { what: 'the new module\'s row' });
  await page.waitConsole(/Changed outside Silinx: .*src\/c\.v \(created\)/);
  // deleted outside (delete_file), not changed in the editor: closed
  await page.eval(() => window.SilinxApp.openFile('xc3s250e/src/c.v'));
  await page.waitFor(() => !!window.SilinxApp.S.docs.find((d) => d.path === 'xc3s250e/src/c.v')?.editor, [], { what: 'its editor' });
  await P.deleteFile('WatchPj', 'xc3s250e/src/c.v');
  await page.waitFor(() => !window.SilinxApp.S.docs.some((d) => d.path === 'xc3s250e/src/c.v') && !window.SilinxApp.S.modules.some((m) => m.name === 'c'), [], { what: 'closed, its row gone' });
  await page.waitConsole(/src\/c\.v was deleted outside Silinx: closed\./);
  // the page's own save: not told back (no reload line for it)
  const lines = () => page.eval(() => window.__console());
  const told0 = (await lines()).match(/(reloaded: changed outside Silinx|Changed outside Silinx)/g)?.length;
  await page.eval(() => { const d = window.SilinxApp.S.docs.find((o) => o.path === 'xc3s250e/src/a.vhd'); d.editor.setValue(d.editor.getValue() + '-- mine\n'); });
  await page.waitFor(() => !window.SilinxApp.S.docs.find((d) => d.path === 'xc3s250e/src/a.vhd').dirty, [], { what: 'saved' });
  await new Promise((r) => setTimeout(r, 1500));
  assert.equal((await lines()).match(/(reloaded: changed outside Silinx|Changed outside Silinx)/g)?.length, told0, 'the page\'s own write not told back');
  assert.equal(await readWs(env, 'WatchPj', 'xc3s250e/src/a.vhd'), `${A('z')}-- mine\n`);
  assert.deepEqual(warnings(page), []);
});

uiTest('#2843 a source changed in the editor and on disk: which to keep asked, each answer kept; in Portuguese', E, async (page) => {
  await makeProject(env, { name: 'Clash', top: 'a', files: { 'xc3s250e/src/a.vhd': A() } });
  await page.openProject('Clash');
  await page.eval(() => window.SilinxApp.openFile('xc3s250e/src/a.vhd'));
  await page.waitFor(() => !!window.SilinxApp.S.docs.find((d) => d.path === 'xc3s250e/src/a.vhd')?.editor, [], { what: 'the editor' });
  // Load from Disk: the disk's text in the editor
  assert.equal(await editUnsaved(page, 'xc3s250e/src/a.vhd', `${A()}-- editor 1\n`), true);
  await P.writeFile('Clash', 'xc3s250e/src/a.vhd', `${A()}-- disk 1\n`);
  assert.equal(await page.waitDialog('File Changed on Disk'), 'File Changed on Disk');
  assert.match(await page.eval(() => document.querySelector('.dlg-overlay .dlg-body').textContent), /src\/a\.vhd.*This file was changed outside Silinx, and it has changes in the editor not saved yet\.\s*Which version do you keep\?/);
  await page.dialogButton('Load from Disk');
  await page.waitNoDialog();
  await page.waitFor((t) => window.SilinxApp.S.docs.find((d) => d.path === 'xc3s250e/src/a.vhd').editor.getValue() === t, [`${A()}-- disk 1\n`], { what: 'the disk\'s text' });
  assert.equal(await page.eval(() => window.SilinxApp.S.docs.find((d) => d.path === 'xc3s250e/src/a.vhd').dirty), false);
  // Keep the Editor's, in Portuguese: the editor's text written over the disk's
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await editUnsaved(page, 'xc3s250e/src/a.vhd', `${A()}-- editor 2\n`);
    await P.writeFile('Clash', 'xc3s250e/src/a.vhd', `${A()}-- disk 2\n`);
    assert.equal(await page.waitDialog('Ficheiro Alterado no Disco'), 'Ficheiro Alterado no Disco');
    assert.match(await page.eval(() => document.querySelector('.dlg-overlay .dlg-body').textContent), /Este ficheiro foi alterado fora do Silinx e tem alterações no editor ainda não guardadas\.\s*Que versão mantém\?/);
    assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg-overlay .dlg-buttons button')].map((b) => b.textContent)), ['Manter a do Editor', 'Carregar do Disco']);
    await page.dialogButton('Manter a do Editor');
    await page.waitNoDialog();
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  await page.waitFor(() => !window.SilinxApp.S.docs.find((d) => d.path === 'xc3s250e/src/a.vhd').dirty, [], { what: 'saved' });
  assert.equal(await readWs(env, 'Clash', 'xc3s250e/src/a.vhd'), `${A()}-- editor 2\n`);
  assert.equal(await editorText(page, 'xc3s250e/src/a.vhd'), `${A()}-- editor 2\n`);
  await page.waitConsole(/src\/a\.vhd: the editor's version kept, written over the disk's\./);
  assert.deepEqual(warnings(page), []);
});

uiTest('#2843 a run made outside the page: the processes\' marks and the Design Summary updated', E, async (page) => {
  await makeProject(env, { name: 'RunOut', template: 'blinky-fpga', board: 'basys2' });
  await page.openProject('RunOut');
  const top = await page.eval(() => window.SilinxApp.S.project.top);
  await page.eval(() => window.SilinxApp.openSummary());
  await page.waitFor(() => !!window.SilinxApp.findDoc('summary'), [], { what: 'the Design Summary' });
  assert.equal(await page.eval(() => window.SilinxApp.S.status.synth ?? null), null, 'not synthesized yet');
  // the MCP server's run_process synthesize writes the run's summary
  const SYNTH = { tool: 'Yosys', cells: 12, warnings: 0, errors: 0, utilization: [{ id: 'luts', name: 'Number of 4 input LUTs', used: 15, total: 4896, percent: 1 }] };
  await writeWs(env, 'RunOut', 'build/reports.json', JSON.stringify({ source: 'open', top, synthesis: SYNTH, simModels: {}, files: {}, summary: { synthesized: true } }));
  await page.waitFor(() => window.SilinxApp.S.status.synth === 'ok', [], { what: 'Synthesize marked done' });
  await page.waitConsole(/A run made outside Silinx: the processes' marks and the Design Summary updated\./);
  await page.waitFor(() => /Implementation State:\s*Synthesized/.test(window.SilinxApp.findDoc('summary').el.textContent) && /Device Utilization Summary \(after synthesis\)/.test(window.SilinxApp.findDoc('summary').el.textContent), [], { what: 'the summary after synthesis' });
  // kept for the next opening (the page's own write of its marks: not told back)
  let saved = null;
  for (let k = 0; k < 50 && saved?.status?.synth !== 'ok'; k++) { await new Promise((r) => setTimeout(r, 100)); try { saved = JSON.parse(await readWs(env, 'RunOut', 'build/silinx-status.json')); } catch { /* not yet */ } }
  assert.equal(saved?.status?.synth, 'ok');
  assert.deepEqual(warnings(page), []);
});

// #3972 regression: with the same project in two tabs, a save in one was not told to the other (every request of a page
// was taken as known to every page), whose next save replaced it, unasked. Now told to the other tab, as another
// process's change is: an editor with no changes of its own reloaded; one with changes, which to keep asked (in
// Portuguese too); the tab that saved not told back, and the two tabs not telling each other over and over.
uiTest('#3972 the same project in two tabs: a save in one is told to the other, its editor reloaded or which to keep asked; in Portuguese', E, async (page) => {
  await makeProject(env, { name: 'TwoTabs', top: 'a', files: { 'xc3s250e/src/a.vhd': A() } });
  const other = await env.newPage(undefined, { sibling: page });
  try {
    for (const p of [page, other]) {
      await p.openProject('TwoTabs');
      await p.eval(() => window.SilinxApp.openFile('xc3s250e/src/a.vhd'));
      await p.waitFor(() => !!window.SilinxApp.S.docs.find((d) => d.path === 'xc3s250e/src/a.vhd')?.editor, [], { what: 'the editor' });
    }
    // (the headlines only: each change told once, its reload's line after it)
    const headlines = (p) => p.eval(() => window.__console().match(/^Changed in another tab:/gm)?.length || 0);
    // A saves: B's editor, with no changes of its own, shows it, clean
    await page.eval((t) => { window.SilinxApp.S.docs.find((d) => d.path === 'xc3s250e/src/a.vhd').editor.setValue(t); }, `${A()}-- tab A\n`);
    await page.waitFor(() => !window.SilinxApp.S.docs.find((d) => d.path === 'xc3s250e/src/a.vhd').dirty, [], { what: 'A saved' });
    await other.waitFor((t) => window.SilinxApp.S.docs.find((d) => d.path === 'xc3s250e/src/a.vhd')?.editor?.getValue() === t, [`${A()}-- tab A\n`], { what: 'B\'s editor reloaded' });
    await other.waitConsole(/src\/a\.vhd reloaded: changed in another tab\./);
    await other.waitConsole(/Changed in another tab: xc3s250e\/src\/a\.vhd\./);
    assert.equal(await other.eval(() => window.SilinxApp.S.docs.find((d) => d.path === 'xc3s250e/src/a.vhd').dirty), false);
    // B edits, not saved yet, and A saves again: B asked which to keep, in Portuguese
    await other.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    try {
      assert.equal(await editUnsaved(other, 'xc3s250e/src/a.vhd', `${A()}-- tab B\n`), true);
      await page.eval((t) => { window.SilinxApp.S.docs.find((d) => d.path === 'xc3s250e/src/a.vhd').editor.setValue(t); }, `${A()}-- tab A again\n`);
      await page.waitFor(() => !window.SilinxApp.S.docs.find((d) => d.path === 'xc3s250e/src/a.vhd').dirty, [], { what: 'A saved again' });
      assert.equal(await other.waitDialog('Ficheiro Alterado no Disco'), 'Ficheiro Alterado no Disco');
      assert.match(await other.eval(() => document.querySelector('.dlg-overlay .dlg-body').textContent), /src\/a\.vhd.*Este ficheiro foi alterado noutro separador e tem alterações no editor ainda não guardadas\.\s*Que versão mantém\?/);
      await other.dialogButton('Manter a do Editor');
      await other.waitNoDialog();
    } finally {
      await other.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
    }
    // B's kept and written: on disk, and told to A, whose editor reloads it
    await other.waitFor(() => !window.SilinxApp.S.docs.find((d) => d.path === 'xc3s250e/src/a.vhd').dirty, [], { what: 'B saved' });
    await other.waitConsole(/src\/a\.vhd: the editor's version kept, written over the disk's\./);
    await page.waitFor((t) => window.SilinxApp.S.docs.find((d) => d.path === 'xc3s250e/src/a.vhd')?.editor?.getValue() === t, [`${A()}-- tab B\n`], { what: 'A\'s editor reloaded' });
    assert.equal(await readWs(env, 'TwoTabs', 'xc3s250e/src/a.vhd'), `${A()}-- tab B\n`);
    // both tabs save the file at once, each its own text (#9328): the first one's is written, the other tab asked which to
    // keep, its own kept; then both show the disk's text
    const before = [await headlines(page), await headlines(other)];
    await Promise.all([page, other].map((p, k) => p.eval((t) => {
      const d = window.SilinxApp.S.docs.find((o) => o.path === 'xc3s250e/src/a.vhd');
      d.editor.setValue(t);
      clearTimeout(d._autosave);
      window.SilinxApp.saveAll();
    }, `${A()}-- at once ${k}\n`)));
    const asked = (p) => p.eval(() => !!document.querySelector('.disk-change-dlg'));
    let which = [];
    for (let k = 0; k < 100 && !which.some(Boolean); k++) { await new Promise((r) => setTimeout(r, 100)); which = [await asked(page), await asked(other)]; }
    assert.equal(which.filter(Boolean).length, 1, 'one tab asked');
    const second = which[0] ? 0 : 1, asker = [page, other][second];
    assert.equal(await readWs(env, 'TwoTabs', 'xc3s250e/src/a.vhd'), `${A()}-- at once ${1 - second}\n`, 'the first save\'s text not written over');
    assert.match(await asker.eval(() => document.querySelector('.dlg-overlay .dlg-body').textContent), /This file was changed in another tab/);
    await asker.dialogButton('Keep the Editor\'s');
    await asker.waitNoDialog();
    for (const p of [page, other]) await p.waitFor(() => !window.SilinxApp.S.docs.find((d) => d.path === 'xc3s250e/src/a.vhd').dirty, [], { what: 'saved at once' });
    const disk = await readWs(env, 'TwoTabs', 'xc3s250e/src/a.vhd');
    assert.equal(disk, `${A()}-- at once ${second}\n`);
    for (const p of [page, other]) await p.waitFor((t) => window.SilinxApp.S.docs.find((d) => d.path === 'xc3s250e/src/a.vhd').editor.getValue() === t, [disk], { what: 'each editor the disk\'s text' });
    // each told of the other's write
    for (const [k, p] of [page, other].entries()) await p.waitFor((n) => (window.__console().match(/^Changed in another tab:/gm)?.length || 0) > n, [before[k]], { what: 'told of the other tab\'s write' });
    // settled: neither tab told again (the reloads are not saves), nor of its own saves
    const [a0, b0] = [await headlines(page), await headlines(other)];
    await new Promise((r) => setTimeout(r, 2000));
    assert.deepEqual([await headlines(page), await headlines(other)], [a0, b0]);
    assert.deepEqual(await page.eval(() => window.__console().match(/(?:reloaded|Changed)[^\n]*outside Silinx/g)), null);
    assert.equal(await editorText(other, 'xc3s250e/src/a.vhd'), disk);
    assert.deepEqual([warnings(page), warnings(other)], [[], []]);
  } finally { await other.close?.(); }
});

// #4859, #9328: two tabs saving at once, the server tells the second writer the first one's write while its own save is on
// its way (held back in the page here, so the other's notice always comes first). That tab waits for its save: the same
// text in both, nothing to ask nor to reload; the other's text already taken in, nothing either; two texts, its save is
// refused, the first one's text left on the disk, and which to keep is asked, once.
uiTest('#4859 #9328 two tabs: a save on its way when the other tab\'s write is told: nothing asked for the same text or one taken in, which to keep asked for another', E, async (page) => {
  const F = 'xc3s250e/src/a.vhd';
  await makeProject(env, { name: 'TwoSaving', top: 'a', files: { [F]: A() } });
  const other = await env.newPage(undefined, { sibling: page });
  const type = (p, t) => p.eval((f, text) => {
    const d = window.SilinxApp.S.docs.find((o) => o.path === f);
    d.editor.setValue(text);
    clearTimeout(d._autosave);
    window.SilinxApp.saveAll();
  }, F, t);
  const clean = (p, t, what) => p.waitFor((f, text) => { const d = window.SilinxApp.S.docs.find((o) => o.path === f); return !d.dirty && !d._saving && !d._diskHeld && d.editor.getValue() === text; }, [F, t], { what });
  const told = (p) => p.eval(() => window.__console().match(/^Changed in another tab:/gm)?.length || 0);
  // B's save held, A's written and told to B, then B's sent
  const together = async (a, b) => {
    const n = await told(other);
    await other.eval(async () => {
      const { api } = await import('/js/api.js');
      const write = api.writeFile;
      const go = new Promise((r) => { window.__go = r; });
      api.writeFile = async (...args) => { await go; api.writeFile = write; return write(...args); };
    });
    await type(other, b);
    await other.waitFor((f) => !!window.SilinxApp.S.docs.find((d) => d.path === f)._saving, [F], { what: 'B\'s save on its way' });
    await type(page, a);
    await other.waitFor((k) => (window.__console().match(/^Changed in another tab:/gm)?.length || 0) > k, [n], { what: 'A\'s write told to B' });
    await other.eval(() => window.__go());
  };
  try {
    for (const p of [page, other]) {
      await p.openProject('TwoSaving');
      await p.eval((f) => window.SilinxApp.openFile(f), F);
      await p.waitFor((f) => !!window.SilinxApp.S.docs.find((d) => d.path === f)?.editor, [F], { what: 'the editor' });
    }
    const lines = (p) => p.eval(() => window.__console().split('\n').filter((l) => /another tab|kept|reloaded/.test(l)));
    // the same text in both
    const same = `${A()}-- the same\n`;
    await together(same, same);
    await clean(other, same, 'B clean');
    assert.equal(await other.eval(() => !!document.querySelector('.dlg-overlay')), false, 'no File Changed on Disk');
    assert.deepEqual(await lines(other), [`Changed in another tab: ${F}.`]);
    // A's text taken in by B, then edited there: saved, nothing asked
    await type(page, `${same}-- A\n`);
    await clean(other, `${same}-- A\n`, 'B reloaded');
    await type(other, `${same}-- A\n-- B\n`);
    await clean(other, `${same}-- A\n-- B\n`, 'B saved');
    await clean(page, `${same}-- A\n-- B\n`, 'A reloaded');
    assert.equal(await other.eval(() => !!document.querySelector('.dlg-overlay')), false, 'nothing asked');
    // two texts: A's left on the disk until the user of B chooses
    const mine = `${A()}-- B, saved second\n`, first = `${A()}-- A, saved first\n`;
    await together(first, mine);
    assert.equal(await other.waitDialog('File Changed on Disk'), 'File Changed on Disk');
    assert.equal(await readWs(env, 'TwoSaving', F), first, 'not written over');
    assert.match(await other.eval(() => document.querySelector('.dlg-overlay .dlg-body').textContent), /This file was changed in another tab/);
    await other.dialogButton('Keep the Editor\'s');
    await other.waitNoDialog();
    await clean(other, mine, 'B\'s kept');
    await clean(page, mine, 'A reloaded');
    assert.equal(await readWs(env, 'TwoSaving', F), mine);
    await new Promise((r) => setTimeout(r, 2000));
    assert.equal(await other.eval(() => !!document.querySelector('.dlg-overlay')), false, 'asked once');
    assert.deepEqual([warnings(page), warnings(other)], [[], []]);
  } finally { await other.close?.(); }
});

// #9328 regression: a text editor's save had no precondition, so a file changed by another program was written over,
// unasked, when the save came before the page was told (here its events are not listened to, as with the stream broken).
uiTest('#9328 a file changed outside and not told: the save asks which to keep, once, never writes over it; none for CRLF nor the page\'s own write; in Portuguese', E, async (page) => {
  const F = 'xc3s250e/src/a.vhd';
  await makeProject(env, { name: 'Untold', top: 'a', files: { [F]: A() } });
  await writeWs(env, 'Untold', F, A().replace(/\n/g, '\r\n'));
  await page.openProject('Untold');
  await page.eval(async () => (await import('/js/project-watch.js')).stopWatching());
  await page.eval((f) => window.SilinxApp.openFile(f), F);
  await page.waitFor((f) => !!window.SilinxApp.S.docs.find((d) => d.path === f)?.editor, [F], { what: 'the editor' });
  const type = (t) => page.eval((f, text) => window.SilinxApp.S.docs.find((o) => o.path === f).editor.setValue(text), F, t);   // (its autosave does the rest)
  const clean = (t, what) => page.waitFor((f, text) => { const d = window.SilinxApp.S.docs.find((o) => o.path === f); return !d.dirty && !d._saving && !d._diskHeld && d.editor.getValue() === text; }, [F, t], { what });
  const none = async () => assert.equal(await page.eval(() => !!document.querySelector('.dlg-overlay')), false, 'nothing asked');
  // a CRLF file, then the page's own write of it while the editor has changes
  await type(`${A()}-- 1\n`);
  await clean(`${A()}-- 1\n`, 'saved');
  await page.eval(async (f, text) => {
    const { api } = await import('/js/api.js'), d = window.SilinxApp.S.docs.find((o) => o.path === f);
    d.editor.setValue(`${text}-- 2\n`);
    clearTimeout(d._autosave);
    await api.writeFile('Untold', f, `${text}-- a command's\n`);
    await window.SilinxApp.saveAll();
  }, F, A());
  await clean(`${A()}-- 2\n`, 'saved over the page\'s own write');
  await none();
  // another program's: asked, the disk's left as it is; Load from Disk
  await P.writeFile('Untold', F, `${A()}-- theirs\n`);
  await type(`${A()}-- mine\n`);
  assert.equal(await page.waitDialog('File Changed on Disk'), 'File Changed on Disk');
  assert.equal(await readWs(env, 'Untold', F), `${A()}-- theirs\n`);
  await page.dialogButton('Load from Disk');
  await page.waitNoDialog();
  await clean(`${A()}-- theirs\n`, 'the disk\'s text');
  // Keep the Editor's, in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await P.writeFile('Untold', F, `${A()}-- theirs 2\n`);
    await type(`${A()}-- mine 2\n`);
    assert.equal(await page.waitDialog('Ficheiro Alterado no Disco'), 'Ficheiro Alterado no Disco');
    assert.equal(await readWs(env, 'Untold', F), `${A()}-- theirs 2\n`);
    await page.dialogButton('Manter a do Editor');
    await page.waitNoDialog();
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  await clean(`${A()}-- mine 2\n`, 'the editor\'s written');
  assert.equal(await readWs(env, 'Untold', F), `${A()}-- mine 2\n`);
  await new Promise((r) => setTimeout(r, 2000));
  await none();
  assert.deepEqual(warnings(page), []);
});

// #4873: another page's save of the file runs past the server's wait (a request of another client held here, its text
// sent 3 s later); this page's save, held anyway, writes first. Their changes not told apart, both pages are told: this
// page's editor shows the later text on disk (told to neither before: the editor left with a text no longer on disk)
uiTest('#4873 two pages\' saves overlapping: the later write on disk told to the page, its editor reloaded', E, async (page) => {
  await makeProject(env, { name: 'Overlap', top: 'a', files: { 'xc3s250e/src/a.vhd': A() } });
  await page.openProject('Overlap');
  await page.eval(() => window.SilinxApp.openFile('xc3s250e/src/a.vhd'));
  await page.waitFor(() => !!window.SilinxApp.S.docs.find((d) => d.path === 'xc3s250e/src/a.vhd')?.editor, [], { what: 'the editor' });
  const later = `${A()}-- the other page's, written last\n`;
  // the other page's request: its headers now (the project held), its text after 3 s
  const { url } = env.server;
  const other = new Promise((resolve, reject) => {
    const req = http.request(`${url}/api/projects/Overlap/file?path=xc3s250e/src/a.vhd`, { method: 'PUT', headers: { 'Content-Type': 'text/plain', 'X-Silinx-Client': 'another-page' } }, (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
    req.on('error', reject);
    req.flushHeaders();
    setTimeout(() => req.end(later), 3000);
  });
  await new Promise((r) => setTimeout(r, 300));
  await page.eval((t) => {
    const d = window.SilinxApp.S.docs.find((o) => o.path === 'xc3s250e/src/a.vhd');
    d.editor.setValue(t);
    clearTimeout(d._autosave);
    return window.SilinxApp.saveAll();
  }, `${A()}-- this page's\n`);
  assert.equal(await other, 200);
  assert.equal(await readWs(env, 'Overlap', 'xc3s250e/src/a.vhd'), later);
  await page.waitFor((t) => window.SilinxApp.S.docs.find((d) => d.path === 'xc3s250e/src/a.vhd').editor.getValue() === t, [later], { what: 'the editor the later text on disk' });
  await page.waitConsole(/src\/a\.vhd reloaded: changed in another tab\./);
  assert.equal(await page.eval(() => window.SilinxApp.S.docs.find((d) => d.path === 'xc3s250e/src/a.vhd').dirty), false);
  assert.equal(await page.eval(() => !!document.querySelector('.dlg-overlay')), false, 'no File Changed on Disk');
  assert.deepEqual(warnings(page), []);
});

uiTest('#6707 a drawing\'s file told changed on disk with the text the drawing opened with: not opened again, its edit since kept; a real change still reloads it', E, async (page) => {
  const text = `${JSON.stringify(newCircuit('b'), null, 2)}\n`;
  await makeProject(env, { name: 'LateEvent', start: 'circuit', files: { 'src/b.circ.json': text } });
  await page.openProject('LateEvent');
  await page.eval(() => window.SilinxApp.openFile('src/b.circ.json'));
  await page.waitFor(() => !!window.Silinx.active?.circuitEditor, [], { what: 'the circuit editor' });
  // (an edit of the page, its model changed before it is marked to save, as a Properties' change is; then the disk told
  // changed with the text the drawing opened with, as an event told late)
  await page.eval(() => { const ed = window.Silinx.active.circuitEditor; window.__ed = ed; ed.setModel({ ...ed.getModel(), name: 'mine' }); });
  const told = (await page.eval(() => window.__console())).match(/Changed outside Silinx/g)?.length ?? 0;
  await P.writeFile('LateEvent', 'src/b.circ.json', await readWs(env, 'LateEvent', 'src/b.circ.json'));
  await page.waitFor((n) => (window.__console().match(/Changed outside Silinx/g)?.length ?? 0) > n, [told], { what: 'the change told' });
  await new Promise((r) => setTimeout(r, 1000));
  assert.deepEqual(await page.eval(() => [window.Silinx.active.circuitEditor === window.__ed, window.Silinx.active.circuitEditor.getModel().name]), [true, 'mine']);
  assert.doesNotMatch(await page.eval(() => window.__console()), /src\/b\.circ\.json reloaded/);
  // (a change of another: the drawing opened again from it)
  await P.writeFile('LateEvent', 'src/b.circ.json', `${JSON.stringify(newCircuit('theirs'), null, 2)}\n`);
  await page.waitConsole(/src\/b\.circ\.json reloaded: changed outside Silinx\./);
  await page.waitFor(() => window.Silinx.active?.circuitEditor?.getModel().name === 'theirs', [], { what: 'reloaded' });
  assert.deepEqual(warnings(page), []);
});

// #10113 regression: changes of another program that the page missed for good. A bench of one LED written with two.
const BENCH = (n) => { let m = newCircuit(); for (let k = 0; k < n; k++) m = addPart(m, { type: 'led', at: [10 + 20 * k, 40], id: `D${k + 1}` }).model; return JSON.stringify(m, null, 2); };
const LEDS = (n) => [(k) => { const d = window.SilinxApp.S.docs.find((o) => o.path === 'src/leds.circ.json'); return d?.circuitEditor?.getModel().parts.filter((p) => p.type === 'led').length === k; }, [n]];
// the page's requests that `match` (a part of their address) held, once answered (answered) or before they are sent
const hold = (page, match, { answered = false } = {}) => page.eval((m, a) => {
  const real = window.__realFetch ||= window.fetch, gate = window.__gate = { asked: 0, cut: null };
  const open = new Promise((r) => { gate.release = () => { window.fetch = gate.through; r(); }; });
  gate.through = async (url, opts = {}) => {
    if (String(url?.url ?? url).endsWith('/sources')) gate.sources = (gate.sources || 0) + 1;
    if (!String(url?.url ?? url).includes('/events')) return real(url, opts);
    const cut = new AbortController(); gate.cut = () => cut.abort();
    opts.signal?.addEventListener('abort', () => cut.abort());
    return real(url, { ...opts, signal: cut.signal });
  };
  window.fetch = async (url, opts) => {
    if (!String(url?.url ?? url).includes(m)) return gate.through(url, opts);
    const r = a ? await gate.through(url, opts) : null;
    gate.asked++;
    await open;
    return r ?? gate.through(url, opts);
  };
}, match, answered);
const asked = (page) => page.waitFor(() => window.__gate.asked > 0, [], { what: 'the request held' });
const release = (page) => page.eval(() => window.__gate.release());

uiTest('#10113 a file changed before the page is listened to, as it opens: shown, the Design pane too', E, async (page) => {
  await makeProject(env, { name: 'Gap', top: 'a', files: { 'xc3s250e/src/a.vhd': A(), 'src/leds.circ.json': BENCH(1) } });
  await hold(page, '/events');
  await page.openProject('Gap');
  await page.eval(() => window.SilinxApp.openFile('src/leds.circ.json'));
  await page.waitFor(...LEDS(1), { what: 'the circuit' });
  await writeWs(env, 'Gap', 'src/leds.circ.json', BENCH(2));
  await writeWs(env, 'Gap', 'xc3s250e/src/a.vhd', A('z'));
  await release(page);
  await page.waitFor(...LEDS(2), { what: 'the circuit as it is on the disk' });
  await page.waitFor(() => window.SilinxApp.S.modules.find((m) => m.name === 'a')?.portList?.some((p) => p.name === 'z'), [], { what: 'the module\'s new port' });
  await page.waitConsole(/^src\/leds\.circ\.json reloaded: changed outside Silinx\./m);
  assert.deepEqual(warnings(page), []);
});

uiTest('#10113 the stream broken, a file changed before it is listened to again: shown; the page\'s own save meanwhile not told', E, async (page) => {
  await makeProject(env, { name: 'Broken', top: 'a', files: { 'xc3s250e/src/a.vhd': A('z'), 'src/leds.circ.json': BENCH(2) } });
  await hold(page, '/no-request');
  await page.openProject('Broken');
  await page.eval(() => window.SilinxApp.openFile('src/leds.circ.json'));
  await page.waitFor(...LEDS(2), { what: 'the circuit' });
  await page.eval(() => window.SilinxApp.openFile('xc3s250e/src/a.vhd'));
  await page.waitFor(() => !!window.SilinxApp.S.docs.find((d) => d.path === 'xc3s250e/src/a.vhd')?.editor, [], { what: 'the editor' });
  await page.eval(() => { const cut = window.__gate.cut; window.__cut = cut; });
  await hold(page, '/events');
  await page.eval(() => window.__cut());
  await asked(page);
  await page.eval(() => { const d = window.SilinxApp.S.docs.find((o) => o.path === 'xc3s250e/src/a.vhd'); d.editor.setValue(d.editor.getValue() + '-- mine\n'); });
  await page.waitFor(() => !window.SilinxApp.S.docs.find((d) => d.path === 'xc3s250e/src/a.vhd').dirty, [], { what: 'saved' });
  await writeWs(env, 'Broken', 'src/leds.circ.json', BENCH(3));
  await P.writeFile('Broken', 'xc3s250e/src/c.v', C);   // (listed in the project, as the MCP server's)
  await release(page);
  await page.waitFor(...LEDS(3), { what: 'the circuit as it is on the disk, again' });
  await page.waitFor(() => window.SilinxApp.S.modules.some((m) => m.name === 'c'), [], { what: 'the new module' });
  assert.equal(await editorText(page, 'xc3s250e/src/a.vhd'), `${A('z')}-- mine\n`);
  const told = (await page.eval(() => window.__console())).match(/^Changed outside Silinx: .*$/gm).at(-1);
  assert.equal(told, 'Changed outside Silinx: xc3s250e/src/c.v (created), src/leds.circ.json.');
  assert.deepEqual(warnings(page), []);
});

uiTest('#10113 listened to again with changes not saved in the editor: asked which to keep, never replaced; a project opened as any is read once', E, async (page) => {
  await makeProject(env, { name: 'Unsaved', top: 'a', files: { 'xc3s250e/src/a.vhd': A() } });
  await hold(page, '/no-request');
  // (the opening's wait never over before the server's answer, on however slow a machine: read once)
  await page.eval(() => { const real = window.setTimeout; window.setTimeout = (f, ms, ...a) => real(f, ms === 100 ? 5000 : ms, ...a); window.__timers = () => { window.setTimeout = real; }; });
  await page.openProject('Unsaved');
  await page.eval(() => window.__timers());
  await page.eval(() => window.SilinxApp.openFile('xc3s250e/src/a.vhd'));
  await page.waitFor(() => !!window.SilinxApp.S.docs.find((d) => d.path === 'xc3s250e/src/a.vhd')?.editor, [], { what: 'the editor' });
  await new Promise((r) => setTimeout(r, 1000));
  assert.equal(await page.eval(() => window.__gate.sources), 1, 'its sources read once');
  await page.eval(() => { window.__cut = window.__gate.cut; });
  await hold(page, '/events');
  await page.eval(() => window.__cut());
  await asked(page);
  await editUnsaved(page, 'xc3s250e/src/a.vhd', `${A()}-- editor\n`);
  await writeWs(env, 'Unsaved', 'xc3s250e/src/a.vhd', `${A()}-- disk\n`);
  await release(page);
  assert.equal(await page.waitDialog('File Changed on Disk'), 'File Changed on Disk');
  assert.equal(await editorText(page, 'xc3s250e/src/a.vhd'), `${A()}-- editor\n`);
  await page.dialogButton('Load from Disk');
  await page.waitNoDialog();
  await page.waitFor((t) => window.SilinxApp.S.docs.find((d) => d.path === 'xc3s250e/src/a.vhd').editor.getValue() === t, [`${A()}-- disk\n`], { what: 'the disk\'s text' });
  assert.deepEqual(warnings(page), []);
});

uiTest('#10113 a file changed while its document is being opened: the document shows it', E, async (page) => {
  await makeProject(env, { name: 'Opening', top: 'a', files: { 'xc3s250e/src/a.vhd': A(), 'src/leds.circ.json': BENCH(1) } });
  await page.openProject('Opening');
  for (const [file, text, shown] of [
    ['src/leds.circ.json', BENCH(2), LEDS(2)],
    ['xc3s250e/src/a.vhd', A('z'), [(t) => window.SilinxApp.S.docs.find((d) => d.path === 'xc3s250e/src/a.vhd')?.editor?.getValue() === t, [A('z')]]],
  ]) {
    await hold(page, encodeURIComponent(file), { answered: true });
    await page.eval((f) => { window.SilinxApp.openFile(f); }, file);
    await asked(page);
    await writeWs(env, 'Opening', file, text);
    await page.waitConsole(new RegExp(`^Changed outside Silinx: ${file.replace(/\./g, '\\.')}`, 'm'));
    await release(page);
    await page.waitFor(...shown, { what: `${file} as it is on the disk` });
  }
  assert.deepEqual(warnings(page), []);
});

uiTest('#10113 a drawing half written by another program: its document kept, then shown whole; one left damaged, said, kept', E, async (page) => {
  await makeProject(env, { name: 'Half', top: 'a', files: { 'xc3s250e/src/a.vhd': A(), 'src/leds.circ.json': BENCH(1) } });
  await page.openProject('Half');
  await page.eval(() => window.SilinxApp.openFile('src/leds.circ.json'));
  await page.waitFor(...LEDS(1), { what: 'the circuit' });
  // (read half written, whole a moment later: shown, no error said)
  await hold(page, encodeURIComponent('src/leds.circ.json'), { answered: true });
  await writeWs(env, 'Half', 'src/leds.circ.json', BENCH(3).slice(0, 60));
  await asked(page);
  await writeWs(env, 'Half', 'src/leds.circ.json', BENCH(3));
  await release(page);
  await page.waitFor(...LEDS(3), { what: 'the circuit once it is whole' });
  assert.doesNotMatch(await page.eval(() => window.__console()), /^ERROR/m);
  // (still half written after a second)
  await writeWs(env, 'Half', 'src/leds.circ.json', BENCH(2).slice(0, 60));
  await page.waitConsole(/^ERROR: cannot open src\/leds\.circ\.json: /m);
  assert.equal(await page.eval(...LEDS(3).flat()), true, 'its document kept');
  await writeWs(env, 'Half', 'src/leds.circ.json', BENCH(2));
  await page.waitFor(...LEDS(2), { what: 'the circuit whole' });
  assert.deepEqual(warnings(page), []);
});
