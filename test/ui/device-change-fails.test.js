// UI (#9369): Change… a device that fails halfway (a write refused once its folder is renamed, as on a full disk) is taken
// back: the project's files byte for byte as they were, its bench's document open on the old board, the console saying the
// error and that nothing was changed, no Undo step left; tried again, the device is changed. In Portuguese too.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
// (a file listed, then gone as it is read, its folder being renamed by the server: not yet, listed again, #10431; here alone)
const until = async (f, what) => {
  for (let t0 = Date.now(); Date.now() - t0 < 20000; await new Promise((r) => setTimeout(r, 100))) try { if (f()) return; } catch (e) { if (e.code !== 'ENOENT') throw e; }
  assert.fail(`timed out waiting for ${what}`);
};
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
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
// the first write after the folder's rename refused, once
const refuse = (page) => page.eval(() => {
  const real = window.fetch;
  let renamed = false;
  window.fetch = (u, o) => {
    const change = o?.method && o.method !== 'GET';
    if (change && /\/rename\b/.test(String(u))) renamed = true;
    else if (change && renamed && /\/file\b/.test(String(u))) {
      window.fetch = real;
      return Promise.resolve(new Response(JSON.stringify({ error: 'no space left on the disk' }), { status: 507, headers: { 'content-type': 'application/json' } }));
    }
    return real(u, o);
  };
});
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

uiTest('#9369 Change… a device whose folder is renamed, then a write refused: taken back, said, no Undo step; tried again, changed; Portuguese', E, async (page) => {
  page.allowErrors.push(/507/);
  await makeProject(env, { name: 'ChgBack', template: 'traffic-fpga' });
  await page.openProject('ChgBack');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor(() => window.SilinxApp.history.settled() && !window.Silinx.actions, [], { what: 'the project open' });
  const was = files('ChgBack'), undo = await page.eval(() => window.SilinxApp.history.undoLabel());
  await refuse(page);
  await change(page, 'Change…', 'Change');
  await page.waitConsole(/^ERROR: Change Device: Nothing was changed: what was done before the error was taken back\.$/m);
  await page.waitFor(() => window.SilinxApp.history.settled() && !window.Silinx.actions, [], { what: 'the command ended' });
  assert.ok((await lines(page)).some((l) => /^ERROR: Change Device: .*no space left on the disk$/.test(l)), (await lines(page)).join('\n'));
  assert.deepEqual(files('ChgBack'), was);
  assert.ok(!fs.existsSync(path.join(env.server.workspace, 'ChgBack', 'nexys2')), 'no folder of the new board left');
  assert.equal(await page.eval(() => window.SilinxApp.history.undoLabel()), undo, 'no step left');
  // in Portuguese: the same
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await refuse(page);
    await change(page, 'Alterar…', 'Mudar');
    await page.waitConsole(/Nada foi alterado: o que tinha sido feito antes do erro foi anulado\.$/m);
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
