// UI: a System changed meanwhile (#5915, core/text-tag.js): a multi-device project's bench open in the Circuit editor
// (circ:bench/bench.circ.json), the bench written by another writer (the MCP's edit_circuit, another tab), the editor's
// Save (a node's firmware, on its board's part) does not write over it: said in the console's errors, the file as the
// other writer left it, the document still to save; saved again, the user's own written; a save with nothing in between
// written at once; in Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const F = 'bench/bench.circ.json';
// the Uno's firmware as the bench's part has it
const firmware = (text) => JSON.parse(text).parts.find((p) => p.label === 'uno').firmware;
const errors = async (page) => (await page.consoleText()).split('\n').filter((l) => /^(ERROR|ERRO)\b/.test(l));

uiTest('#5915 the bench\'s Save (a node\'s firmware) over a bench changed meanwhile: refused, said; saved again, written; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'SysTag', template: 'uart-avr' });
  const file = path.join(env.server.workspace, 'SysTag', F);
  await page.openProject('SysTag');
  // (opened to its end, its Design Summary in front, before the bench is: else it comes in front of the bench later)
  await page.waitFor(() => !!window.SilinxApp.findDoc('summary'), [], { what: 'the project opened' });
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
  await page.waitConsole(/^ERROR: 'bench\/bench\.circ\.json' was changed meanwhile \(by another window, tab or tool\): not written over; reopen it to see that change, or save again to keep yours$/m);
  assert.equal(fs.readFileSync(file, 'utf8'), theirs, 'not written over');
  assert.equal(await page.eval(() => window.Silinx.active.dirty), true, 'still to save');
  // saved again: the user's own
  await page.eval(() => window.SilinxApp.saveAll());
  // (the file watcher may ask meanwhile, the bench changed on disk while the editor has changes of its own, its save held
  // while it asks: the editor's kept, written; or the save above written)
  await page.waitFor(() => {
    [...document.querySelectorAll('.disk-change-dlg button')].find((b) => /Keep the Editor/.test(b.textContent))?.click();
    return !window.Silinx.active.dirty;
  }, [], { what: 'saved again' });
  assert.equal(firmware(fs.readFileSync(file, 'utf8')), 'uno/mine2.hex');
  // (its one refusal; the System's check says each firmware not made yet, as it does on any save)
  assert.deepEqual((await errors(page)).filter((l) => !/no firmware uno\/mine\d\.hex in the project$/.test(l)).length, 1);
  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    fs.writeFileSync(file, theirs);
    await rename('mine3');
    await page.waitConsole(/^(ERROR|ERRO): 'bench\/bench\.circ\.json' foi alterado entretanto \(por outra janela, separador ou ferramenta\): não escrito por cima; reabra-o para ver essa alteração, ou guarde de novo para manter a sua$/m);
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
  await page.waitFor(() => !!window.SilinxApp.findDoc('summary'), [], { what: 'the project opened' });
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
