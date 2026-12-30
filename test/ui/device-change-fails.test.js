// UI (#9369, #11713): Change… a device alone on its bench, its one request refused, as on a full disk: the project's files byte
// for byte as they were, its bench's document open on the old board, the console saying the error, no Undo step left; tried
// again, the device is changed, one step. In Portuguese too. The same with a file that cannot be written inside the request, its
// folder renamed before, and in a project shared live, whose page writes step by step (#11854). (A stop before each of the change's writes: test/module-moves-noted.test.js)
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';
import { consoleLines as lines } from './console-helpers.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
// (a file listed, then gone as it is read, its folder being renamed by the server: not yet, listed again, #10431; here alone)
const until = async (f, what) => {
  for (let t0 = Date.now(); Date.now() - t0 < 20000; await new Promise((r) => setTimeout(r, 100))) try { if (f()) return; } catch (e) { if (e.code !== 'ENOENT') throw e; }
  assert.fail(`timed out waiting for ${what}`);
};
// the project's files on the disk, their bytes (its hidden ones, its versions among them, and silinx.json's own time left out)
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
// the change's request refused, once
const refuse = (page) => page.eval(() => {
  const real = window.fetch;
  window.__refused = 0;
  window.fetch = (u, o) => {
    if (o?.method !== 'POST' || !/\/change$/.test(String(u))) return real(u, o);
    window.fetch = real;
    window.__refused++;
    return Promise.resolve(new Response(JSON.stringify({ error: 'no space left on the disk' }), { status: 507, headers: { 'content-type': 'application/json' } }));
  };
});
const board = (page) => page.eval(() => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === 'F1').type);
async function change(page, menu, button) {
  await page.waitFor(() => !window.Silinx.actions, [], { what: 'no command running' });
  const sel = '.doc:not([hidden]) .circuit-editor [data-kind=part][data-id=F1]';
  await page.waitFor((s) => !!document.querySelector(s), [sel], { what: 'the bench' });
  const at = await page.eval((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, sel);
  await page.click(at, { button: 'right' });
  await page.waitForSelector('body > .menu-popup');
  await page.click('body > .menu-popup .mi', { text: menu });
  await page.waitFor(() => document.querySelectorAll('.dlg-overlay .form-grid select').length === 6, [], { what: 'the Change dialog' });
  await page.eval(() => { const s = document.querySelector('.dlg-overlay .form-grid select'); s.value = 'nexys2'; s.dispatchEvent(new Event('change')); });
  await page.click('.dlg-overlay button', { text: button });
}

uiTest('#9369 Change… a device alone, its change refused: nothing changed, said, no Undo step; tried again, changed; Portuguese', E, async (page) => {
  page.allowErrors.push(/507/);
  await makeProject(env, { name: 'ChgBack', template: 'traffic-fpga' });
  await page.openProject('ChgBack');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor(() => window.SilinxApp.history.settled() && !window.Silinx.actions, [], { what: 'the project open' });
  const was = files('ChgBack'), undo = await page.eval(() => window.SilinxApp.history.undoLabel());
  await refuse(page);
  await change(page, 'Change…', 'Change');
  await page.waitConsole(/^ERROR: Change Device: .*no space left on the disk$/m);
  await page.waitFor(() => window.SilinxApp.history.settled() && !window.Silinx.actions, [], { what: 'the command ended' });
  assert.equal(await page.eval(() => window.__refused), 1);
  assert.equal(await board(page), 'fpga-basys2', 'its bench open, on the old board');
  assert.deepEqual(files('ChgBack'), was);
  assert.ok(!fs.existsSync(path.join(env.server.workspace, 'ChgBack', 'nexys2')), 'no folder of the new board left');
  assert.equal(await page.eval(() => window.SilinxApp.history.undoLabel()), undo, 'no step left');
  // in Portuguese: the same
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await refuse(page);
    await change(page, 'Alterar…', 'Mudar');
    await page.waitFor(() => window.__refused === 1 && !window.Silinx.actions, [], { what: 'the change refused' });
    assert.equal((await lines(page)).filter((l) => /no space left on the disk$/.test(l)).at(-1), 'ERROR: Mudar o Dispositivo: no space left on the disk');
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  await page.waitFor(() => window.SilinxApp.history.settled() && !window.Silinx.actions, [], { what: 'the command ended' });
  assert.deepEqual(files('ChgBack'), was);
  // tried again, nothing refused: done
  await change(page, 'Change…', 'Change');
  await until(() => { const f = files('ChgBack'); return !Object.keys(f).some((x) => x.startsWith('basys2/')) && JSON.parse(Buffer.from(f['bench.circ.json'], 'hex')).parts.some((p) => p.type === 'fpga-nexys2'); }, 'the device changed');
  await page.waitFor(() => window.SilinxApp.history.settled() && /^Change Device/.test(window.SilinxApp.history.undoLabel() || ''), [], { what: 'its Undo step' });
  assert.deepEqual((await lines(page)).filter((l) => /^(WARNING|AVISO)/.test(l)), []);
}, { timeout: 180000 });

// a file that cannot be written (its folder read-only), found by the server once it has renamed the device's folder
uiTest('#11713 Change… a device alone, its constraints file not writable: its folder renamed back, said; writable again, changed', E, async (page) => {
  page.allowErrors.push(/50\d|40\d/);
  await makeProject(env, { name: 'ChgLocked', template: 'traffic-fpga' });
  await page.openProject('ChgLocked');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor(() => window.SilinxApp.history.settled() && !window.Silinx.actions, [], { what: 'the project open' });
  const was = files('ChgLocked'), undo = await page.eval(() => window.SilinxApp.history.undoLabel()), dir = path.join(env.server.workspace, 'ChgLocked/basys2/constraints');
  fs.chmodSync(dir, 0o555);
  try {
    await change(page, 'Change…', 'Change');
    await page.waitConsole(/^ERROR: Change Device: Nothing was changed: what was done before the error was taken back\.$/m);
    await page.waitFor(() => window.SilinxApp.history.settled() && !window.Silinx.actions, [], { what: 'the command ended' });
  } finally { fs.chmodSync(dir, 0o755); }
  assert.ok((await lines(page)).some((l) => /^ERROR: Change Device: .*(EACCES|permission|written)/i.test(l)), (await lines(page)).join('\n'));
  assert.deepEqual(files('ChgLocked'), was);
  assert.equal(await page.eval(() => window.SilinxApp.history.undoLabel()), undo, 'no step left');
  assert.equal(await board(page), 'fpga-basys2');
  await change(page, 'Change…', 'Change');
  await until(() => !!files('ChgLocked')['nexys2/constraints/top.ucf'], 'the device changed');
}, { timeout: 120000 });

// a project shared live: the change written step by step, a write refused once the folder is renamed (#9369); what is read
// again meanwhile, by its sharing and as its files change, is the project as it is, never an opening, which would write its bench between the command and its Undo (#11854)
uiTest('#11854 Change… a device alone of a project shared live, a write refused once its folder is renamed: taken back, said, no Undo step; tried again, changed', E, async (page) => {
  page.allowErrors.push(/507/);
  await makeProject(env, { name: 'ChgLive', template: 'traffic-fpga' });
  await page.openProject('ChgLive');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor(() => window.SilinxApp.history.settled() && !window.Silinx.actions, [], { what: 'the project open' });
  await page.eval(async () => { await (await import('/js/collab-share.js')).startSharing('Ana'); });
  try {
    assert.equal(await page.eval(async () => (await import('/js/api.js')).api.commitChange === undefined), true, 'step by step');
    const was = files('ChgLive'), undo = await page.eval(() => window.SilinxApp.history.undoLabel());
    await page.eval(() => {
      const real = window.fetch;
      let renamed = false, refused = false, back = false;
      window.__refused = 0;
      window.__opened = [];
      window.fetch = (u, o) => {
        const change = o?.method && o.method !== 'GET';
        if (!change && /\/projects\/ChgLive$/.test(String(u)) && !back && !window.SilinxApp.history.settled()) window.__opened.push(renamed);   // (while the command runs, till its Undo has put the bench back)
        if (change && refused && /\/file\?path=bench/.test(String(u))) back = true;
        if (change && /\/rename\b/.test(String(u))) renamed = true;
        else if (change && renamed && !refused && /\/file\b/.test(String(u))) {
          refused = true;
          window.__refused++;
          return Promise.resolve(new Response(JSON.stringify({ error: 'no space left on the disk' }), { status: 507, headers: { 'content-type': 'application/json' } }));
        }
        return real(u, o);
      };
    });
    await change(page, 'Change…', 'Change');
    await page.waitConsole(/^ERROR: Change Device: Nothing was changed: what was done before the error was taken back\.$/m);
    await page.waitFor(() => window.SilinxApp.history.settled() && !window.Silinx.actions, [], { what: 'the command ended' });
    assert.equal(await page.eval(() => window.__refused), 1);
    await until(() => JSON.stringify(files('ChgLive')) === JSON.stringify(was), 'the project as it was');
    assert.equal(await page.eval(() => window.SilinxApp.history.undoLabel()), undo, 'no step left');
    assert.deepEqual(await page.eval(() => window.__opened), [], 'never opened again before the bench was put back');
    await change(page, 'Change…', 'Change');
    await until(() => !!files('ChgLive')['nexys2/constraints/top.ucf'] && !fs.existsSync(path.join(env.server.workspace, 'ChgLive/basys2')), 'the device changed');
  } finally { await page.eval(async () => (await import('/js/collab-share.js')).stopSharing()); }
}, { timeout: 180000 });
