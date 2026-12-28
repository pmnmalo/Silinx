// UI (#11445): the local server ended while a page has a project open, and started again on its port, with another token: the
// page's unsaved change is kept, its save's ERROR says the server is not running, then that it was started again; once the new
// address is open in another tab of the browser, the first goes on by itself: the change on the disk, the console's "saved.",
// a file another program changes shown. In Portuguese, the two reasons. The server itself (silinx serve), not the tests' own,
// which has no token.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { setupUi, uiTest, ROOT } from './harness.js';

let env, port, proc = null, url;
const dir = (d) => path.join(env.tmp, d);
const freePort = () => new Promise((ok) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
const start = () => new Promise((ok, no) => {
  let out = '';
  proc = spawn(process.execPath, [path.join(ROOT, 'bin', 'silinx.js'), 'serve', '--port', String(port)], { cwd: env.tmp,
    env: { ...process.env, HOME: dir('home'), USERPROFILE: dir('home'), SILINX_WORKSPACE: dir('workspace'), SILINX_CONFIG_DIR: dir('config'), SILINX_NO_BROWSER: '1' } });
  const late = setTimeout(() => no(new Error(`the server did not start: ${out}`)), 30000);
  const read = (d) => { out += d; const m = /Open it at (\S+)/.exec(out); if (m) { clearTimeout(late); url = m[1]; ok(); } };
  proc.stdout.on('data', read);
  proc.stderr.on('data', (d) => { out += d; });
});
const stop = () => new Promise((ok) => { if (!proc || proc.exitCode !== null || proc.signalCode) return ok(); proc.once('exit', ok); proc.kill('SIGKILL'); });
before(async () => {
  env = await setupUi({ server: false });
  if (env.skip) return;
  for (const d of ['workspace', 'config', 'home']) fs.mkdirSync(dir(d));
  fs.writeFileSync(path.join(dir('config'), 'config.json'), '{ "mode": "local", "editor": "off" }\n');
  port = await freePort();
  await start();
});
after(async () => { if (!env?.skip) await stop(); await env?.teardown?.(); });
const E = () => env;

const TOP = 'basys2/src/top.v', V = 'module top(input a, output y);\n  assign y = a;\nendmodule\n';
const type = (page, text) => page.eval((t) => { const e = window.Silinx.active.editor; e.setValue(e.getValue() + t); }, text);
const problems = async (page) => (await page.consoleText()).split('\n').filter((l) => /^(WARNING|ERROR|AVISO|ERRO)/.test(l));
const DOWN = `ERROR: cannot save ${TOP}: the Silinx server is not running (start it with: node bin/silinx.js serve). Your changes are kept and saved as soon as it is possible again.`;
const AGAIN = `ERROR: cannot save ${TOP}: the Silinx server was started again: open the address it shows in this browser, in another tab, and this page goes on by itself. Your changes are kept and saved as soon as it is possible again.`;

uiTest('#11445 the server started again: a page left open says so, and goes on once the new address is open in the browser, its change saved', E, async (page) => {
  await page.booted({ startup: true });
  await page.eval(async (f, text) => {
    const { api } = await import('/js/api.js');
    await api.createProject({ name: 'Again', board: 'basys2' });
    await api.writeFile('Again', f, text);
  }, TOP, V);
  const file = path.join(dir('workspace'), 'Again', TOP);
  await page.openProject('Again');
  await page.eval((f) => window.SilinxApp.openFile(f), TOP);
  await page.waitFor((f, t) => window.Silinx.active?.path === f && window.Silinx.active.editor?.getValue() === t, [TOP, V], { what: 'its file open' });
  // (what the editor loads by itself once it is open; what its first save loads is not there yet)
  await page.eval(async () => { await import('/js/editor-breakpoints.js'); });
  await stop();
  await type(page, '// kept\n');
  await page.waitConsole(/the Silinx server is not running/);
  const before = url;
  await start();
  assert.notEqual(url, before, 'another token');
  await page.waitConsole(/the Silinx server was started again/, { timeout: 15000 });
  assert.equal(fs.readFileSync(file, 'utf8'), V, 'not saved yet');

  const tab = await env.newPage(url, { sibling: page });
  try {
    await tab.booted({ startup: true });
    await page.waitConsole(/^basys2\/src\/top\.v saved\.$/m, { timeout: 15000 });
    assert.equal(fs.readFileSync(file, 'utf8'), `${V}// kept\n`);
    assert.deepEqual(await problems(page), [DOWN, AGAIN]);
    // (the project listened to again, its next try 30 s away at most)
    fs.writeFileSync(path.join(dir('workspace'), 'Again', 'basys2/src/other.v'), 'module other;\nendmodule\n');
    await page.waitFor(() => window.Silinx.diskTree.includes('basys2/src/other.v'), [], { what: 'another program\'s file', timeout: 45000 });
  } finally { await tab.close(); }
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  assert.deepEqual(await page.eval(async (l) => { const { t } = await import('/js/i18n.js'); return l.map((x) => t(x)); }, [DOWN, AGAIN].map((l) => l.replace(/^ERROR: /, ''))), [
    `não foi possível guardar ${TOP}: o servidor do Silinx não está a correr (inicie-o com: node bin/silinx.js serve). As alterações ficam guardadas logo que seja possível.`,
    `não foi possível guardar ${TOP}: o servidor do Silinx foi iniciado de novo: abra neste navegador, noutro separador, o endereço que ele mostra, e esta página continua por si. As alterações ficam guardadas logo que seja possível.`]);
}, { url: () => url, timeout: 150000 });
