// UI: a microcontroller's program, set as its top, deleted in Silinx (#11753, core/file-delete.js): by the Design pane's Remove
// (Remove and Delete File), by the Files view's Delete File… and by its Delete Folder…: the device has no program set then, its
// open bench too, said in the console; one Undo puts back the file and the top, Redo takes both away again; the program
// written after it is built. In Portuguese. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const PJ = 'ProgGone', FILE = 'uno/hello.asm';
const UNSET = `uno: its program ${FILE} is deleted: no program is set as its top now.`;
const onDisk = (f) => fs.access(path.join(env.server.workspace, PJ, f)).then(() => true, () => false);
const firmware = async () => JSON.parse(await fs.readFile(path.join(env.server.workspace, PJ, 'bench.circ.json'), 'utf8')).parts.find((p) => p.label === 'uno').firmware ?? null;
const state = async () => [await onDisk(FILE), await firmware()];
const HAD = [true, 'uno/build/hello.hex'], GONE = [false, null];
const count = async (page, line) => (await page.consoleText()).split('\n').filter((l) => l === line).length;
const settled = (page) => page.waitFor(async () => (await import('/js/app.js')).history.settled(), [], { what: 'the commands ended' });
const fileMenu = async (page, sel, item) => {
  await page.waitForSelector(sel);
  await page.rightClick(sel);
  await page.waitForSelector('body > .menu-popup');
  await page.click('body > .menu-popup .mi', { text: item });
};
// the bench's own editor, open: the device's firmware as it has it
const inEditor = (page) => page.eval(() => window.SilinxApp.S.docs.find((d) => d.path === 'bench.circ.json')?.circuitEditor?.getModel().parts.find((p) => p.label === 'uno')?.firmware ?? null);

// the uno moved on the open bench, not saved yet (its own save held back); where the disk has it
const changeBench = (page, x) => page.eval((at) => {
  const d = window.SilinxApp.S.docs.find((o) => o.path === 'bench.circ.json'), e = d.circuitEditor, m = structuredClone(e.getModel());
  m.parts.find((p) => p.label === 'uno').x = at;
  e.setModel(m);
  d.dirty = true;
  clearTimeout(d._autosave);
}, x);
const unoX = async () => JSON.parse(await fs.readFile(path.join(env.server.workspace, PJ, 'bench.circ.json'), 'utf8')).parts.find((p) => p.label === 'uno').x;

uiTest('#11753 a device\'s program deleted by Remove, Delete File… and Delete Folder…: none set, one Undo puts both back, Redo; the next program is built; in Portuguese', E, async (page) => {
  await makeProject(env, { name: PJ, template: 'uart-avr' });
  await page.openProject(PJ);
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor(() => !!window.Silinx.active?.circuitEditor, [], { what: 'the bench open' });
  assert.deepEqual(await state(), HAD);
  const files = `#files-page tr[data-file="${FILE}"]`;
  // each way: deleted, then one Undo, Redo, Undo
  const WAYS = {
    Remove: async () => {
      await page.leftTab('files');
      await fileMenu(page, files, 'Remove');
      await page.waitDialog('Remove Source');
      await page.dialogButton('Remove and Delete File');
    },
    'Delete Folder': async () => {
      await page.leftTab('files');
      await fileMenu(page, '#files-page tr[data-folder="uno"]', 'Delete Folder…');
      await page.waitDialog('Delete Folder');
      await page.dialogButton('Yes');
    },
    'Delete File': async () => {
      await page.leftTab('files');
      await fileMenu(page, files, 'Remove');
      await page.dialogButton('Remove from Project');
      await page.waitFor((s) => document.querySelector(`${s} td:nth-child(2)`)?.textContent === 'Not in project', [files], { what: 'not in the project' });
      await settled(page);
      assert.deepEqual(await state(), HAD, 'its file kept: still the top');
      await fileMenu(page, files, 'Delete File…');
      await page.waitDialog('Delete File');
      await page.dialogButton('Yes');
    },
  };
  let said = 0, moved = 500;
  for (const [what, go] of Object.entries(WAYS)) {
    // (the bench open with a change not saved yet: saved first, its old top never written back)
    await changeBench(page, ++moved);
    await go();
    await page.waitNoDialog();
    said++;
    await page.waitFor((l, n) => window.__console().split('\n').filter((x) => x === l).length === n, [UNSET, said], { what: `${what}: its line` });
    await settled(page);
    assert.deepEqual([await state(), await inEditor(page)], [GONE, null], what);
    assert.equal(await unoX(), moved, `${what}: the bench's change kept`);
    for (const [cmd, want] of [['Undo', HAD], ['Redo', GONE], ['Undo', HAD]]) {
      await page.menu('Edit', `${cmd} ${what}`);
      await page.waitFor(async (n, f) => (await (await fetch(`/api/projects/${n}`)).json()).fileTree.includes(f), [PJ, cmd === 'Undo' ? FILE : 'bench.circ.json'], { what: `${cmd} ${what}` });
      await settled(page);
      assert.deepEqual([await state(), await inEditor(page)], [want, want[1]], `${cmd} ${what}`);
    }
  }
  assert.equal(await count(page, UNSET), said);
  // in Portuguese, then another program written: built
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.eval(async (n, f) => { const { deletingFiles } = await import('/js/page-store.js'); const { api } = await import('/js/api.js'); await deletingFiles(n, () => api.deleteFile(n, f, { trash: true })); }, PJ, FILE);
    await page.waitFor((l) => window.__console().includes(l), [`uno: o seu programa ${FILE} foi apagado: agora nenhum programa está definido como o seu topo.`], { what: 'its line in Portuguese' });
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  await page.eval(async (n) => { const { api } = await import('/js/api.js'); await api.writeFile(n, 'uno/lamp.asm', 'loop: rjmp loop\n'); }, PJ);
  const r = await env.server.api('POST', `/api/projects/${PJ}/firmware`, { node: 'uno' }).catch((e) => ({ error: e.message }));
  assert.equal(r.error, undefined, JSON.stringify(r));
  await page.waitFor(async (n) => (await (await fetch(`/api/projects/${n}`)).json()).fileTree.includes('uno/build/lamp.hex'), [PJ], { what: 'the new program built' });
  assert.deepEqual((await page.consoleText()).split('\n').filter((l) => /^(ERROR|ERRO)/.test(l)), []);
});
