// UI (#11854): a project whose bench is of before (its device's folder renamed outside Silinx, its part's name not yet) opened, then
// shared live: its opening alone puts the bench right, once, one version at most kept for it; what the sharing reads after a save of
// the page's never opens it again, and a file another program writes changes nothing of it; a participant who follows it has the bench put right.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const until = async (f, what) => { for (let t0 = Date.now(); Date.now() - t0 < 20000; await new Promise((r) => setTimeout(r, 100))) if (await f()) return; assert.fail(`timed out waiting for ${what}`); };

uiTest('#11854 a bench of before in a project shared live: put right by its opening alone, once, and so at a participant\'s', E, async (page) => {
  await makeProject(env, { name: 'OldBench', template: 'traffic-fpga' });
  const dir = path.join(env.server.workspace, 'OldBench'), BENCH = path.join(dir, 'bench.circ.json');
  const label = () => JSON.parse(fs.readFileSync(BENCH, 'utf8')).parts.find((p) => p.id === 'F1').label;
  fs.renameSync(path.join(dir, 'basys2'), path.join(dir, 'lights'));
  for (const f of ['silinx.json', 'bench.circ.json']) fs.writeFileSync(path.join(dir, f), fs.readFileSync(path.join(dir, f), 'utf8').replaceAll('basys2/', 'lights/'));
  assert.equal(label(), 'basys2', 'the bench of before');
  const versions = () => page.eval(async () => (await (await import('/js/api.js')).api.listVersions('OldBench')).versions.map((v) => v.reason));
  await page.eval(() => {
    const real = window.fetch;
    window.__opened = 0;
    window.fetch = (u, o) => { if ((!o?.method || o.method === 'GET') && /\/projects\/OldBench$/.test(String(u))) window.__opened++; return real(u, o); };
  });
  await page.openProject('OldBench');
  await until(() => label() === 'lights', 'the bench put right by the opening');
  await page.waitFor(() => window.SilinxApp.history.settled() && !window.Silinx.actions, [], { what: 'the project open' });
  const kept = await versions(), opened = await page.eval(() => window.__opened), bench = fs.readFileSync(BENCH, 'utf8');
  assert.ok(kept.filter((r) => r === 'before-migrate').length <= 1, kept.join(' '));
  const link = await page.eval(async () => { const m = await import('/js/collab-share.js'); await m.startSharing('Ana'); return m.editorsLink(); });
  const ep = await env.newPage(env.server.url);
  try {
    await ep.waitFor(() => window.SilinxApp && window.Silinx?.startupChecked, [], { what: 'app boot' });
    await ep.goto(`${new URL(link).origin}/?f=1${new URL(link).hash}`);
    await ep.waitDialog('Follow a Shared Project');
    await ep.fill('.dlg-overlay input[data-field=name]', 'Rui');
    await ep.dialogButton('Follow');
    await ep.waitFor(() => window.Silinx?.project?.name === 'OldBench' && window.Silinx.startupChecked, [], { what: 'the project open at Rui\'s', timeout: 30000 });
    assert.equal(await ep.eval(async () => JSON.parse(await (await import('/js/api.js')).api.readFile('OldBench', 'bench.circ.json')).parts.find((p) => p.id === 'F1').label), 'lights');
    // a file the page writes, then one another program does (the page's project read again for it, as one not shared): each at Rui's
    const has = (f) => ep.waitFor(async (p) => { try { return (await (await import('/js/api.js')).api.readFile('OldBench', p)).includes('entity'); } catch { return false; } }, [f], { what: `${f} at Rui's`, timeout: 20000 });
    await page.eval(async () => (await import('/js/api.js')).api.writeFile('OldBench', 'lights/src/one.vhd', 'entity one is end;\n'));
    await has('lights/src/one.vhd');
    assert.equal(await page.eval(() => window.__opened), opened, 'not opened again');
    fs.writeFileSync(path.join(dir, 'lights/src/two.vhd'), 'entity two is end;\n');
    await has('lights/src/two.vhd');
    assert.deepEqual((await versions()).filter((r) => r === 'before-migrate'), kept.filter((r) => r === 'before-migrate'));
    assert.equal(fs.readFileSync(BENCH, 'utf8'), bench);
  } finally { await ep.close(); await page.eval(async () => (await import('/js/collab-share.js')).stopSharing()); }
}, { timeout: 180000 });
