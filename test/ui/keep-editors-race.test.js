// UI (#9497): "Keep the Editor's" is the user's answer about the version of the file they were asked about. Another program's next
// write, made while that save is on its way (its read of the file held here), is not written over: it is asked about too,
// and the file is left as it is until it is answered. A source, a drawing, a Circuit project's bench and a bench of
// devices, in a project not shared; a file deleted, then made again by the other program. No warning or error but the
// answers' lines and a bench's refusals.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject, readWs, writeWs } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const FSM = (() => { const m = JSON.parse(fs.readFileSync(new URL('../../examples/lock-circuit/src/lock.fsm.json', import.meta.url), 'utf8')); delete m.generatedFile; return m; })();
const VHD = 'entity a is\nend entity;\n\narchitecture rtl of a is\nbegin\nend architecture;\n';

// the page's next read of `file` held until __go is called
const hold = (page, file) => page.eval((f) => {
  const real = window.fetch, gate = new Promise((r) => { window.__go = r; });
  window.__held = false;
  window.fetch = async (u, o) => {
    if ((o?.method || 'GET') === 'GET' && decodeURIComponent(String(u)).endsWith(`/file?path=${f}`)) { window.fetch = real; window.__held = true; await gate; }
    return real(u, o);
  };
}, file);
const answer = async (page) => { await page.dialogButton('Keep the Editor\'s'); await page.waitNoDialog(); };

// `file` open as the document `id`, changed by `edit` in the page; `first`, `second`: another program's two versions (null:
// the file deleted)
async function race(page, name, file, id, edit, first, second, errors = []) {
  await page.waitFor((i) => { const d = window.SilinxApp.findDoc(i); return !!d && !d.dirty && !d._saving && !d._diskHeld && !window.Silinx.actions; }, [id], { what: `${file} open` });
  // (changed in the editor before the first write, its saves held until the question is there: else the page, told of the
  // write first, reloads a document with no changes of its own and asks nothing)
  await page.eval((i) => { const d = window.__doc = window.SilinxApp.findDoc(i); d._diskHeld = (d._diskHeld || 0) + 1; }, id);
  await page.eval(edit, id);
  if (first === null) fs.rmSync(path.join(env.server.workspace, name, file)); else await writeWs(env, name, file, first);
  await page.waitDialog('File Changed on Disk');
  await page.eval(() => { window.__doc._diskHeld--; });
  await hold(page, file);
  await answer(page);
  await page.waitFor(() => window.__held, [], { what: 'the save\'s read' });
  await writeWs(env, name, file, second);
  await page.eval(() => window.__go());
  const again = await page.waitDialog('File Changed on Disk').then(() => true, () => false);
  assert.equal(await readWs(env, name, file), second, `${file}: the second change not written over`);
  assert.ok(again, `${file}: asked about the second change`);
  // the editor's kept over it too: written now
  await answer(page);
  await page.waitFor((i) => { const d = window.SilinxApp.findDoc(i); return !d.dirty && !d._saving && !d._diskHeld; }, [id], { what: `${file} saved` });
  assert.notEqual(await readWs(env, name, file), second, `${file}: the editor's written`);
  assert.equal(await page.eval(() => !!document.querySelector('.disk-change-dlg')), false, 'asked no more');
  const said = (await page.consoleText()).split('\n').filter((l) => /^(WARNING|ERROR)|editor's version kept/.test(l));
  assert.deepEqual(said.filter((l) => !/editor's version kept, (written again|written over the disk's)\.$/.test(l)), errors);
}
const typed = async (i) => { const { setDirty } = await import('/js/app.js'), d = window.SilinxApp.findDoc(i); d.editor.setValue(`-- mine\n${d.editor.getValue()}`); setDirty(d, true, { user: true }); };
const changed = async (i) => { const { setDirty } = await import('/js/app.js'); setDirty(window.SilinxApp.findDoc(i), true, { user: true }); };
const led = (text, id) => { const m = JSON.parse(text); m.parts.push({ id, type: 'led', x: 300, y: 300, rot: 0, color: 'red' }); return JSON.stringify(m, null, 2); };

const CASES = {
  'a source': { file: 'src/a.vhd', id: 'file:src/a.vhd', edit: typed, first: () => `-- one\n${VHD}`, second: () => `-- two\n${VHD}` },
  'a source deleted, then made again': { file: 'src/a.vhd', id: 'file:src/a.vhd', edit: typed, first: () => null, second: () => `-- two\n${VHD}` },
  'a drawing': { file: 'src/b.fsm.json', id: 'fsm:src/b.fsm.json', edit: changed, first: (t) => `${t}\n`, second: (t) => `${t}\n\n` },
  'a bench of devices': { template: 'uart-avr', file: 'bench.circ.json', id: 'circ:bench.circ.json', edit: changed, first: (t) => led(t, 'LX'), second: (t) => led(led(t, 'LX'), 'LY'),
    errors: ['ERROR: \'bench.circ.json\' was changed meanwhile (by another window, tab or tool): not written over; reopen it to see that change, or save again to keep yours'] },   // (a bench's refusal, #9296)
};
for (const [what, c] of Object.entries(CASES)) uiTest(`#9497 Keep the Editor's: another program's next write while it is saved is asked about, not written over: ${what}`, E, async (page) => {
  const name = `KeepRace${Object.keys(CASES).indexOf(what)}`;
  await makeProject(env, c.template ? { name, template: c.template } : { name, files: { 'src/a.vhd': VHD, 'src/b.fsm.json': `${JSON.stringify({ ...FSM, name: 'b' }, null, 2)}\n` } });
  await page.openProject(name);
  await page.waitFor(() => window.SilinxApp.history.settled(), [], { what: 'the project open' });
  await page.eval((f) => window.SilinxApp.openFile(f), c.file);
  const was = await readWs(env, name, c.file);
  await race(page, name, c.file, c.id, c.edit, c.first(was), c.second(was), c.errors);
}, { timeout: 90000 });
