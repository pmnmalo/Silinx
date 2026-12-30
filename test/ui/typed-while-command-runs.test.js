// UI (#11868): a source typed in while a command writes it, or its Undo: the command's change joined with the typed text in the editor, one
// step of its own Undo, the cursor and the view kept, not saved until its save, said in the console; the same place changed by both: which
// version to keep asked; the command's Undo afterwards never drops what was typed.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env, F = 'basys2/src/pong.v';
const disk = (N) => fs.readFileSync(path.join(env.server.workspace, N, F), 'utf8');
const idle = (page) => page.waitFor(() => window.SilinxApp.history.settled() && !window.Silinx.actions && window.Silinx.active && !window.Silinx.active.dirty && !window.Silinx.active._saving, [], { what: 'saved, nothing running' });
const errors = (page) => page.console.filter((c) => ['error', 'warning', 'warn'].includes(c.type)).map((c) => c.text);
async function choose(page, label, item) {
  await page.treeRow('#hier', label, { right: true, exact: true });
  await page.waitForSelector('body > .menu-popup');
  await page.click('body > .menu-popup .mi', { text: item });
}
// pong with debounce in the Library, its source open: Make Local Copy of an instance of it writes the source
async function open(page, N) {
  await makeProject(env, { name: N, template: 'pong-fpga' });
  await page.openProject(N);
  await page.leftTab('design');
  await choose(page, 'db1 : debounce', 'Move to Library');
  await page.waitFor(() => document.querySelector('#hier .row[data-key="library"]'), [], { what: 'moved' });
  await page.eval((f) => window.SilinxApp.openFile(f), F);
  await page.waitFor(() => window.Silinx.active?.editor, [], { what: 'open' });
  await idle(page);
  return disk(N);
}
// the next write of the page held, before it is sent or once it is answered
const hold = (page, sent) => page.eval((s) => {
  const real = window.fetch;
  let go;
  const gate = new Promise((r) => { go = r; });
  window.__held = false;
  window.fetch = async (u, o) => {
    const its = o?.method && o.method !== 'GET' && !window.__held;
    if (its && !s) { window.__held = true; await gate; }
    const r = await real(u, o);
    if (its && s) { window.__held = true; await gate; }
    return r;
  };
  window.__go = () => { window.fetch = real; go(); };
}, sent);
const held = (page) => page.waitFor(() => window.__held, [], { what: 'the write held' });
// typed at the text's end, as the user does: the cursor after it
const type = (page, text) => page.eval((s) => { const v = window.Silinx.active.editor.view, at = v.state.doc.length; v.dispatch({ changes: { from: at, insert: s }, selection: { anchor: at + s.length }, userEvent: 'input.type', scrollIntoView: true }); }, text);
const at = (page) => page.eval(() => { const v = window.Silinx.active.editor.view, h = v.state.selection.main.head; return { line: v.state.doc.lineAt(h).text, before: v.state.sliceDoc(Math.max(0, h - 4), h), y: Math.round(v.coordsAtPos(h)?.top ?? -1) }; });
const text = (page) => page.eval(() => window.Silinx.active.editor.getValue());
const JOINED = /^basys2\/src\/pong\.v: what was changed by the command was joined with the text being typed, not saved yet\.$/m;

for (const [when, sent, wait] of [['before it writes', false, 0], ['once it wrote', true, 0], ['once it wrote, longer than an autosave\'s wait', true, 1500]]) {
  uiTest(`#11868 typed in a source while a command runs, ${when}: both kept, one step of the editor's Undo, the cursor and the view as they were`, E, async (page) => {
    const N = `Joined${when.replace(/\W/g, '')}`, had = await open(page, N);
    await hold(page, sent);
    await choose(page, 'db2 : debounce', 'Make Local Copy');
    await held(page);
    const wrote = sent ? disk(N) : null;
    await type(page, '// mine');
    const was = await at(page);
    await new Promise((r) => setTimeout(r, wait));
    assert.equal(disk(N), wrote ?? had, 'not saved while the command runs');
    await page.eval(() => {
      const d = window.Silinx.active, v = d.editor.view, len = v.state.doc.length;
      window.__dirty = null;
      const look = setInterval(() => { if (v.state.doc.length !== len) { clearInterval(look); window.__dirty = d.dirty; } }, 1);
      window.__go();
    });
    await page.waitConsole(JOINED);
    assert.equal(await page.eval(() => window.__dirty), true, 'not saved as it is joined');
    const now = await at(page);
    assert.deepEqual([now.line, now.before], [was.line, 'mine']);
    assert.ok(Math.abs(now.y - was.y) <= 2, `the view kept: ${was.y}, ${now.y}`);
    await idle(page);
    const both = disk(N);
    assert.equal(both, had.replace(/\bdebounce\b(?= *(#|\w+ *\())/g, 'debounce_basys2') + '// mine');
    assert.equal(await text(page), both);
    await page.eval(() => window.Silinx.active.editor.exec('undo'));
    assert.equal(await text(page), `${had}// mine`, 'the join, one step');
    await page.eval(() => window.Silinx.active.editor.exec('undo'));
    assert.equal(await text(page), had, 'the typed line, another');
    for (let i = 0; i < 2; i++) await page.eval(() => window.Silinx.active.editor.exec('redo'));
    assert.equal(await text(page), both);
    await idle(page);
    assert.deepEqual([await page.eval(() => document.querySelectorAll('.dlg').length), errors(page)], [0, []]);
    // the command's Undo then: asked, never dropping what was typed
    await page.eval(() => { window.SilinxApp.history.undo(); });
    assert.equal(await page.waitDialog(), 'Undo / Redo');
    assert.match(await page.eval(() => document.querySelector('.dlg-overlay').textContent), /Changed since:\s*basys2\/src\/pong\.v/);
    await page.dialogButton('No');
    await page.waitNoDialog();
    await idle(page);
    assert.equal(disk(N), both);
  }, { timeout: 90000 });
}

uiTest('#11868 typed in a source while a command\'s Undo writes it: the Undo\'s change joined, what was typed kept', E, async (page) => {
  const N = 'JoinedUndo', had = await open(page, N);
  await choose(page, 'db2 : debounce', 'Make Local Copy');
  await page.waitConsole(/^Make Local Copy: /m);
  await idle(page);
  assert.notEqual(disk(N), had);
  await hold(page, true);
  await page.eval(() => { window.SilinxApp.history.undo(); });
  await held(page);
  await type(page, '// mine');
  await page.eval(() => window.__go());
  await page.waitConsole(/^basys2\/src\/pong\.v: what was changed by Undo \/ Redo was joined with the text being typed, not saved yet\.$/m);
  await idle(page);
  assert.equal(disk(N), `${had}// mine`);
  assert.deepEqual([await page.eval(() => document.querySelectorAll('.dlg').length), errors(page)], [0, []]);
}, { timeout: 90000 });

for (const keep of ['Keep the Editor\'s', 'Load from Disk']) uiTest(`#11868 typed in the line a command changes: which version to keep asked, ${keep}`, E, async (page) => {
  const N = `Same${keep.replace(/\W/g, '')}`, had = await open(page, N);
  await hold(page, true);
  await choose(page, 'db2 : debounce', 'Make Local Copy');
  await held(page);
  const wrote = disk(N);
  const mine = await page.eval(() => { const v = window.Silinx.active.editor.view, i = v.state.doc.toString().search(/\bdebounce\b[^\n]*\bdb2\b/), l = v.state.doc.lineAt(i); v.dispatch({ changes: { from: l.to, insert: '  // mine' }, userEvent: 'input.type' }); return v.state.doc.toString(); });
  await page.eval(() => window.__go());
  assert.equal(await page.waitDialog(), 'File Changed on Disk');
  assert.equal(disk(N), wrote);
  await page.dialogButton(keep);
  await page.waitNoDialog();
  await idle(page);
  assert.equal(disk(N), keep === 'Load from Disk' ? wrote : mine);
  assert.equal(await text(page), disk(N));
  assert.notEqual(mine, had);
  assert.doesNotMatch(await page.consoleText(), /was joined with/);
}, { timeout: 90000 });
