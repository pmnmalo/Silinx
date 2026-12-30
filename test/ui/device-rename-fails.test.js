// UI (#9369): a device renamed or removed, and a folder renamed, that fail halfway (a write refused, as on a full disk) are
// taken back: the project's files byte for byte as they were, said in the console, tried again done. Rename Folder…'s move
// (web/js/files-page.js moveFolder), a single device's Id, a node's Id as its bench is saved, the Design pane's Delete. And a
// folder's rename still under way as another project is opened changes nothing of that one (#9391).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const NOTHING = 'Nothing was changed: what was done before the error was taken back.';
// (a file listed, then gone as it is read, its folder being renamed by the server: not yet, listed again, #10431; here alone)
const until = async (f, what) => {
  for (let t0 = Date.now(); Date.now() - t0 < 20000; await new Promise((r) => setTimeout(r, 50))) try { if (f()) return; } catch (e) { if (e.code !== 'ENOENT') throw e; }
  assert.fail(`timed out waiting for ${what}`);
};
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
const settled = (page) => page.waitFor(() => window.SilinxApp.history.settled() && !window.Silinx.actions, [], { what: 'no command running' });
// the project's files on the disk, their bytes (its hidden ones and silinx.json's own time left out)
function files(name) {
  const dir = path.join(env.server.workspace, name), out = {};
  for (const e of fs.readdirSync(dir, { recursive: true, withFileTypes: true })) {
    const f = path.relative(dir, path.join(e.parentPath, e.name));
    if (!e.isFile() || f.split(path.sep).some((x) => x.startsWith('.'))) continue;
    const text = fs.readFileSync(path.join(dir, f));
    if (f === 'silinx.json') { const { modified: _m, ...pj } = JSON.parse(text); out[f] = JSON.stringify(pj); } else out[f] = text.toString('hex');
  }
  return out;
}
const same = (a, b) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());
// the writes whose path matches `what` refused, `times` of them
const refuse = (page, what, { times = 1 } = {}) => page.eval((w, n) => {
  const real = window.fetch, re = new RegExp(w);
  window.__refused = 0;
  window.__free = () => { window.fetch = real; };
  window.fetch = (u, o) => {
    if (!o?.method || o.method === 'GET') return real(u, o);
    if (re.test(decodeURIComponent(String(u)))) {
      if (++window.__refused >= n) window.__free();
      return Promise.resolve(new Response(JSON.stringify({ error: 'no space left on the disk' }), { status: 507, headers: { 'content-type': 'application/json' } }));
    }
    return real(u, o);
  };
}, what, times);
async function open(page, name, template, system = null) {
  page.allowErrors.push(/507/);
  await makeProject(env, { name, template });
  if (system) { const { fileTree: _t, ...pj } = await env.server.api('GET', `/api/projects/${name}`); await env.server.api('PUT', `/api/projects/${name}`, { ...pj, system }); }
  await page.openProject(name);
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor(() => !!window.Silinx.active?.circuitEditor, [], { what: 'the bench' });
  await settled(page);
  return files(name);
}

uiTest('#9369 Rename Folder…, a link of a drawing refused: the folder its old name, its open file open again; another, done', E, async (page) => {
  const was = await open(page, 'FolderBack', 'traffic-fpga');
  await page.eval(() => window.SilinxApp.openFile('basys2/src/top.vhd'));
  await refuse(page, '/change$');   // (one request, the folder and its links, #11715; each of its writes: test/module-moves-noted.test.js)
  const move = () => page.eval(async () => (await import('/js/files-page.js')).moveFolder('basys2', 'lights'));
  assert.equal(await move(), false);
  assert.equal(await page.eval(() => window.__refused), 1);
  assert.deepEqual(files('FolderBack'), was);
  const said = await lines(page);
  assert.ok(said.some((l) => l === 'ERROR: cannot rename folder basys2: no space left on the disk') && said.includes(NOTHING), said.join('\n'));
  assert.ok((await page.eval(() => window.Silinx.docs.map((d) => d.path))).includes('basys2/src/top.vhd'));
  // (a folder inside the device's: its files, their links and its open file at the new paths)
  assert.equal(await page.eval(async () => (await import('/js/files-page.js')).moveFolder('basys2/src', 'basys2/hdl')), true);
  const now = files('FolderBack');
  assert.deepEqual(Object.keys(now).sort(), Object.keys(was).map((f) => f.replace('basys2/src/', 'basys2/hdl/')).sort());
  assert.equal(JSON.parse(Buffer.from(now['basys2/hdl/traffic.fsm.json'], 'hex')).generatedFile, 'basys2/hdl/traffic.vhd');
  // (#11715: one step of Undo, the folder and the links in it; Redo the same)
  const step = (which) => page.eval(async (w) => { await (await import('/js/app.js'))[w](); }, which);
  await settled(page);
  await step('undoAny');
  await settled(page);
  assert.deepEqual(files('FolderBack'), was);
  await step('redoAny');
  await settled(page);
  assert.deepEqual(files('FolderBack'), now);
  // (a folder whose file the bench names, the bench open: it follows on the disk and on the page, nothing asked)
  assert.equal(await page.eval(async () => (await import('/js/files-page.js')).moveFolder('basys2/constraints', 'basys2/pins')), true);
  await settled(page);
  const named = (parts) => parts.find((p) => p.label === 'basys2').constraints;
  assert.equal(named(JSON.parse(Buffer.from(files('FolderBack')['bench.circ.json'], 'hex')).parts), 'basys2/pins/top.ucf');
  await page.waitFor(() => window.Silinx.docs.find((d) => d.path === 'bench.circ.json')?.circuitEditor?.getModel().parts.find((p) => p.label === 'basys2').constraints === 'basys2/pins/top.ucf', [], { what: 'the open bench following' });
  assert.equal(await page.eval(() => document.querySelectorAll('.dlg-overlay').length), 0, 'nothing asked');
}, { timeout: 120000 });

uiTest('#9369 a single device\'s Id, its change refused: its bench and its folder as they were, the bench open; tried again, done', E, async (page) => {
  const was = await open(page, 'SingleBack', 'traffic-fpga', { emulate: { models: { basys2: 'postsynth' } } });
  const rename = () => page.eval(async () => {
    const p = window.Silinx.active.circuitEditor.getModel().parts.find((x) => x.label === 'basys2');
    await (await import('/js/device-rename.js')).renameSingleDevice(p, 'lights');
  });
  await refuse(page, '/change$');   // (one request, #11712; each of its steps refused: test/device-take-back.test.js)
  await rename();
  assert.equal(await page.eval(() => window.__refused), 1);
  assert.deepEqual(files('SingleBack'), was);
  const said = await lines(page);
  assert.ok(said.some((l) => /^ERROR: Rename: .*no space left on the disk$/.test(l)), said.join('\n'));
  assert.equal(await page.eval(() => window.Silinx.active.circuitEditor.getModel().parts.some((x) => x.label === 'basys2')), true, 'the bench open, as it was');
  await rename();
  assert.ok(files('SingleBack')['lights/src/top.vhd'] && JSON.parse(Buffer.from(files('SingleBack')['bench.circ.json'], 'hex')).parts.some((p) => p.label === 'lights'));
  // (its model kept with its name, #9826; taken back with the rest above)
  assert.deepEqual(JSON.parse(files('SingleBack')['silinx.json']).system, { emulate: { models: { lights: 'postsynth' } } });
}, { timeout: 120000 });

uiTest('#9369 a node\'s Id, its bench refused as it is saved: its folder its old name until the bench can be written, then both', E, async (page) => {
  const was = await open(page, 'NodeBack', 'uart-avr', { emulate: { nodes: ['fpga'], models: { fpga: 'postsynth' } } });
  await refuse(page, '/change$', { times: 1000 });
  await page.eval(async () => {
    const ed = window.Silinx.active.circuitEditor, id = ed.getModel().parts.find((p) => p.label === 'fpga').id;
    ed.select({ id });
  });
  await page.waitFor(() => !!document.querySelector('.doc:not([hidden]) .circ-selection .circ-node-in[data-prop=id]'), [], { what: 'its Id' });
  await page.eval(() => { const el = document.querySelector('.doc:not([hidden]) .circ-selection .circ-node-in[data-prop=id]'); el.value = 'logic'; el.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitFor(() => window.__refused > 0, [], { what: 'the bench refused' });
  await until(() => same(files('NodeBack'), was), 'the folder its old name');
  await page.eval(() => window.__free());
  await until(() => { const f = files('NodeBack'); return !Object.keys(f).some((x) => x.startsWith('fpga/')) && !!f['logic/uart.vhd'] && JSON.parse(Buffer.from(f['bench.circ.json'], 'hex')).parts.some((p) => p.label === 'logic'); }, 'both saved, on its own');
  // (#9826; silinx.json is written after the bench)
  await until(() => JSON.stringify(JSON.parse(files('NodeBack')['silinx.json']).system) === JSON.stringify({ emulate: { nodes: ['logic'], models: { logic: 'postsynth' } } }), 'its settings with its new name');
}, { timeout: 120000 });

uiTest('#9369 a device deleted, silinx.json refused: the bench and the project as they were, no Undo step; tried again, done', E, async (page) => {
  const was = await open(page, 'DeleteBack', 'uart-avr'), undo = await page.eval(() => window.SilinxApp.history.undoLabel());
  const remove = async () => {
    await page.eval(async () => {
      const ed = window.Silinx.docs.find((d) => d.id === 'circ:bench.circ.json').circuitEditor, id = ed.getModel().parts.find((p) => p.label === 'fpga').id;
      window.__deleting = import('/js/device-remove-ui.js').then((m) => m.deleteDevices(ed, [id]));
    });
    await page.waitForSelector('.dlg-overlay .msg-text');
    await page.click('.dlg-overlay button', { text: 'Delete' });
    await page.eval(() => window.__deleting);
    await settled(page);
  };
  await refuse(page, '/api/projects/DeleteBack$');
  await remove();
  assert.equal(await page.eval(() => window.__refused), 1);
  assert.deepEqual(files('DeleteBack'), was);
  const said = await lines(page);
  assert.ok(said.includes('ERROR: Delete: no space left on the disk') && said.includes(`ERROR: Delete: ${NOTHING}`), said.join('\n'));
  assert.equal(await page.eval(() => window.SilinxApp.history.undoLabel()), undo);
  assert.ok(await page.eval(() => window.Silinx.project.files.some((f) => f.path === 'fpga/uart.vhd')), 'its sources in the open project');
  await remove();
  const now = JSON.parse(files('DeleteBack')['silinx.json']);
  assert.ok(!now.files.some((f) => f.path.startsWith('fpga/')) && !JSON.parse(Buffer.from(files('DeleteBack')['bench.circ.json'], 'hex')).parts.some((p) => p.label === 'fpga'));
}, { timeout: 120000 });

uiTest('#9391 a folder renamed as another project is opened: its links written in its own project, nothing of the other changed', E, async (page) => {
  for (const name of ['MoveA', 'MoveB']) {
    await makeProject(env, { name, template: 'traffic-fpga' });
    // (a drawing outside the folder, linked to a file in it)
    const dir = path.join(env.server.workspace, name), d = JSON.parse(fs.readFileSync(path.join(dir, 'basys2/src/traffic.fsm.json'), 'utf8'));
    fs.mkdirSync(path.join(dir, 'basys2/notes'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'basys2/notes/far.fsm.json'), JSON.stringify({ ...d, generatedFile: 'basys2/src/traffic.vhd' }, null, 2));
  }
  const link = (name) => JSON.parse(fs.readFileSync(path.join(env.server.workspace, name, 'basys2/notes/far.fsm.json'), 'utf8')).generatedFile;
  await page.openProject('MoveA');
  await settled(page);
  await page.eval(async () => {
    const real = window.fetch, gate = new Promise((r) => { window.__go = r; });
    const asked = new Promise((r) => { window.fetch = async (u, o) => { if (/\/MoveA\/change$/.test(String(u))) { window.fetch = real; r(); await gate; } return real(u, o); }; });
    window.__late = (await import('/js/files-page.js')).moveFolder('basys2/src', 'basys2/hdl');
    await asked;
  });
  await page.openProject('MoveB');
  await settled(page);
  const was = files('MoveB');
  assert.equal(await page.eval(async () => { window.__go(); return window.__late; }), true);
  assert.deepEqual(files('MoveB'), was);
  assert.equal(link('MoveB'), 'basys2/src/traffic.vhd');
  assert.equal(link('MoveA'), 'basys2/hdl/traffic.vhd');
  assert.equal(await page.eval(() => window.Silinx.project.name), 'MoveB');
}, { timeout: 120000 });
