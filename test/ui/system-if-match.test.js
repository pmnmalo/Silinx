// UI: a System changed meanwhile (#5915, core/text-tag.js): a multi-device project's bench open in the Circuit editor
// (circ:bench.circ.json), the bench written by another writer (the MCP's edit_circuit, another tab), the editor's
// Save (a node's firmware, on its board's part) does not write over it: said in the console's errors, the file as the
// other writer left it, the document still to save; the editor's version kept (File Changed on Disk), the user's own
// written; a save with nothing in between written at once; in Portuguese. A refused save is an unsaved document (#9296).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const F = 'bench.circ.json';
// the Uno's firmware as the bench's part has it
const firmware = (text) => JSON.parse(text).parts.find((p) => p.label === 'uno').firmware;
const errors = async (page) => (await page.consoleText()).split('\n').filter((l) => /^(ERROR|ERRO)\b/.test(l));

uiTest('#5915 the bench\'s Save (a node\'s firmware) over a bench changed meanwhile: refused, said; saved again, written; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'SysTag', template: 'uart-avr' });
  const file = path.join(env.server.workspace, 'SysTag', F);
  // (opened to its end: a multi-device project, no top module, opens no Design Summary to come in front of the bench
  // later, #7468)
  await page.openProject('SysTag');
  await page.eval((f) => import('/js/drawings.js').then((m) => m.openCircuit(f)), F);
  await page.waitFor((f) => window.Silinx.active?.id === `circ:${f}` && !!window.Silinx.active.circuitEditor, [F], { what: 'the bench in the Circuit editor' });
  const rename = (n) => page.eval((x) => { const d = window.Silinx.active, m = d.circuitEditor.getModel(); m.parts.find((q) => q.label === 'uno').firmware = `uno/${x}.hex`; d.circuitEditor.setModel(m); window.SilinxApp.setDirty(d, true); return window.SilinxApp.saveAll(); }, n);
  // (nothing in between: written)
  await rename('mine1');
  await page.waitFor(() => !window.Silinx.active.dirty, [], { what: 'saved' });
  assert.equal(firmware(fs.readFileSync(file, 'utf8')), 'uno/mine1.hex');
  // another writer (edit_circuit's) meanwhile
  const theirs = fs.readFileSync(file, 'utf8').replace('uno/mine1.hex', 'uno/theirs.hex');
  fs.writeFileSync(file, theirs);
  await rename('mine2');
  await page.waitConsole(/^ERROR: 'bench\.circ\.json' was changed meanwhile \(by another window, tab or tool\): not written over; reopen it to see that change, or save again to keep yours$/m);
  assert.equal(fs.readFileSync(file, 'utf8'), theirs, 'not written over');
  assert.equal(await page.eval(() => window.Silinx.active.dirty), true, 'still to save');
  // the file watcher asks, the bench changed on disk while the editor has changes of its own: the editor's kept, written
  await page.waitDialog('File Changed on Disk');
  await page.dialogButton('Keep the Editor\'s');
  await page.waitFor(() => !window.Silinx.active.dirty, [], { what: 'the editor\'s written' });
  assert.equal(firmware(fs.readFileSync(file, 'utf8')), 'uno/mine2.hex');
  // (its one refusal, and what asked for the save stopped; the System's check says each firmware not made yet, as on any save)
  assert.deepEqual((await errors(page)).filter((l) => !/no firmware uno\/mine\d\.hex in the project$/.test(l)).map((l) => l.replace(/:.*(?=stopped|not written over).*/, '')), ['ERROR', 'ERROR']);
  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    fs.writeFileSync(file, theirs);
    await rename('mine3');
    await page.waitConsole(/^(ERROR|ERRO): 'bench\.circ\.json' foi alterado entretanto \(por outra janela, separador ou ferramenta\): não escrito por cima; reabra-o para ver essa alteração, ou guarde de novo para manter a sua$/m);
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
});

// #6686: two saves of one document at once (Save All twice, an autosave and a Save All): the second waits for the first's
// whole flush, its work after the save too, and both finish (an already-resolved save's promise awaited again and again
// starved the page: a fetch of the first's never answered, the page hung)
uiTest('#6686 two Save Alls of a changed bench at once: both finish, the bench written', E, async (page) => {
  await makeProject(env, { name: 'TwoSaves', template: 'uart-avr' });
  const file = path.join(env.server.workspace, 'TwoSaves', F);
  await page.openProject('TwoSaves');
  await page.eval((f) => import('/js/drawings.js').then((m) => m.openCircuit(f)), F);
  await page.waitFor((f) => window.Silinx.active?.id === `circ:${f}` && !!window.Silinx.active.circuitEditor, [F], { what: 'the bench in the Circuit editor' });
  const both = await page.eval(() => {
    const d = window.Silinx.active, m = d.circuitEditor.getModel();
    m.parts.find((q) => q.label === 'uno').firmware = 'uno/both.hex';
    d.circuitEditor.setModel(m);
    window.SilinxApp.setDirty(d, true);
    return Promise.all([window.SilinxApp.saveAll(), window.SilinxApp.saveAll()]);
  });
  assert.deepEqual(both, [true, true]);
  assert.equal(await page.eval(() => window.Silinx.active.dirty), false);
  assert.equal(firmware(fs.readFileSync(file, 'utf8')), 'uno/both.hex');
  assert.deepEqual(await errors(page), []);
});

// #9296: a refused save is an unsaved document: said to who asked for the save, a process does not start, closing asks,
// no later save but the user's (Ctrl+S) writes over the newer file; the autosaves after it do not say it again
uiTest('#9296 a bench\'s refused save: a process does not start, closing asks, only Ctrl+S writes over the newer file', E, async (page) => {
  await makeProject(env, { name: 'Refused', template: 'uart-avr' });
  const file = path.join(env.server.workspace, 'Refused', F);
  await page.openProject('Refused');
  await page.eval((f) => import('/js/drawings.js').then((m) => m.openCircuit(f)), F);
  await page.waitFor((f) => window.Silinx.active?.id === `circ:${f}` && !!window.Silinx.active.circuitEditor, [F], { what: 'the bench in the Circuit editor' });
  // (the file watcher, which asks by itself, out of the way: the disk's change found by the save alone)
  await page.eval(() => import('/js/project-watch.js').then((m) => m.stopWatching()));
  const theirs = JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), note: 'theirs' }, null, 2);
  fs.writeFileSync(file, theirs);
  const edit = (n) => page.eval((x) => { const d = window.Silinx.active, m = d.circuitEditor.getModel(); m.parts.find((q) => q.label === 'uno').firmware = `uno/${x}.hex`; d.circuitEditor.setModel(m); window.SilinxApp.setDirty(d, true); }, n);
  const REFUSED = /^ERROR: 'bench\.circ\.json' was changed meanwhile /, STOPPED = 'ERROR: bench.circ.json could not be saved: stopped, so as not to use the older file on disk';
  const said = async () => (await errors(page)).filter((l) => REFUSED.test(l)).length;
  const dirty = () => page.eval(() => window.Silinx.active?.dirty);
  // refused, twice: the newer file as it was
  await edit('mine1');
  assert.deepEqual(await page.eval(async () => [await window.SilinxApp.saveAll(), await window.SilinxApp.saveAll()]), [false, false]);
  assert.equal(fs.readFileSync(file, 'utf8'), theirs);
  assert.equal(await dirty(), true);
  assert.equal(await said(), 2);
  assert.equal((await errors(page)).filter((l) => l === STOPPED).length, 2);
  // the autosave of a later edit: refused too, not said again
  await edit('mine2');
  await new Promise((r) => setTimeout(r, 1500));
  assert.equal(fs.readFileSync(file, 'utf8'), theirs);
  assert.equal(await dirty(), true);
  assert.equal(await said(), 2);
  // a process: not started
  assert.equal(await page.eval(() => import('/js/bench-build-ui.js').then((m) => m.runBuildPlan())), false);
  assert.ok(!(await page.consoleText()).includes('Started : "Build Plan"'));
  // closing asks; No: still open, still to save
  await page.eval(() => { import('/js/app.js').then((m) => m.closeDoc(window.Silinx.active)); });
  await page.waitDialog('Close');
  assert.match(await page.eval(() => document.querySelector('.dlg-overlay .msg-text').textContent), /^bench\.circ\.json could not be saved\. Close it and lose the unsaved changes\?$/);
  await page.dialogButton('No');
  await page.waitNoDialog();
  assert.equal(await dirty(), true);
  assert.equal(fs.readFileSync(file, 'utf8'), theirs);
  // Ctrl+S: the user's own, written over it
  await page.eval(() => { document.activeElement?.blur?.(); });
  await page.key('s', { modifiers: 2 });
  await page.waitFor(() => !window.Silinx.active.dirty, [], { what: 'saved by Ctrl+S' });
  assert.equal(firmware(fs.readFileSync(file, 'utf8')), 'uno/mine2.hex');
  assert.equal(await page.eval(() => window.SilinxApp.saveAll()), true);
});
