// UI: Switch Branch… and Merge Branch… by the owner of a project shared live (#9468), an editor following, in the server
// editions, against a local bare repository (test/ui/serve.js maps https://github.com/test/<repo> to it), the traffic
// example. Its state diagram and its timer open at both: a switch to Rui's branch, one back to main and a merge show the
// branch's content at the owner's, at the editor's and on the disk, with no question; the editor's next line reaches both.
// An editor's line is not lost: written before a switch, the switch is refused; arriving during one (the owner's read of the
// file held), it is kept, and so is what the branch brought (#9516). No warnings; the exact errors.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { setupUi, uiTest, readWs, ROOT } from './harness.js';
import { ruisFiles, command, FSM, TIMER } from './branch-docs.js';
import { waitBound } from './collab-helpers.js';

const NAME = 'partilha';
let env, tmp, remotes;
const sh = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
before(async () => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-ui-git-shared-')));
  remotes = path.join(tmp, 'remotes');
  fs.writeFileSync(path.join(tmp, 'gitconfig'), '[user]\n\tname = Ana Aluna\n\temail = ana@example.com\n[init]\n\tdefaultBranch = main\n');
  Object.assign(process.env, { GIT_CONFIG_GLOBAL: path.join(tmp, 'gitconfig'), GIT_CONFIG_NOSYSTEM: '1', SILINX_UI_GIT_REMOTES: remotes });
  env = await setupUi();
});
after(async () => {
  await env?.teardown?.();
  delete process.env.SILINX_UI_GIT_REMOTES;
  fs.rmSync(tmp, { recursive: true, force: true });
});
const E = () => env;
/** The bare repository: the traffic example on main, Rui's changes on the branch rui. */
async function repository() {
  const dir = path.join(remotes, `${NAME}.git`), seed = path.join(tmp, 'seed');
  fs.mkdirSync(dir, { recursive: true });
  sh(dir, 'init', '--quiet', '--bare');
  sh(dir, 'symbolic-ref', 'HEAD', 'refs/heads/main');
  fs.cpSync(path.join(ROOT, 'examples', 'traffic-fpga'), seed, { recursive: true });
  sh(seed, 'init', '--quiet');
  sh(seed, 'symbolic-ref', 'HEAD', 'refs/heads/main');
  sh(seed, 'add', '-A');
  sh(seed, 'commit', '--quiet', '-m', 'Starter');
  sh(seed, 'switch', '--quiet', '-c', 'rui');
  for (const [f, t] of Object.entries(await ruisFiles())) fs.writeFileSync(path.join(seed, f), t);
  sh(seed, 'add', '-A');
  sh(seed, 'commit', '--quiet', '-m', 'Rui');
  sh(seed, 'push', '--quiet', dir, 'main', 'rui');
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, what, ms = 30000) => { for (const t = Date.now(); ;) { if (await fn()) return; if (Date.now() - t > ms) throw new Error(`timed out: ${what}`); await sleep(100); } };
const CARS = /CARS_S {3}: integer := (\d);/, MAIN = ['night', '5'], RUI = ['night && !req', '6'];
const text = (page) => page.eval((f) => window.SilinxApp.S.docs.find((d) => d.path === f && d.editor)?.editor.getValue() ?? '', TIMER);
const shown = async (page) => [await page.eval((f) => window.SilinxApp.S.docs.find((d) => d.id === `fsm:${f}`)?.fsmEditor?.getModel().transitions[0].cond, FSM), CARS.exec(await text(page))?.[1]];
const openBoth = async (page) => {
  for (const [f, id] of [[TIMER, null], [FSM, `fsm:${FSM}`]]) {
    await page.eval((p) => window.SilinxApp.openFile(p), f);
    await page.waitFor((p, i) => (i ? window.Silinx.active?.id === i && window.Silinx.active.fsmEditor : window.Silinx.active?.path === p && window.Silinx.active.editor), [f, id], { what: `${f} open` });
  }
};
const asked = (page) => page.eval(() => document.querySelector('.dlg-overlay')?.textContent ?? null);
const type = (page, line) => page.eval((f, l) => { const d = window.SilinxApp.S.docs.find((x) => x.path === f && x.editor); d.editor.setValue(`${l}\n${d.editor.getValue()}`); }, TIMER, line);
const errors = async (page) => (await page.consoleText()).split('\n').map((l) => l.replace(/^\d\d:\d\d:\d\d /, '')).filter((l) => /^(WARNING|ERROR)/.test(l));

uiTest('#9468 a project shared live: its owner\'s Switch Branch… and Merge Branch… shown to the editor too; an editor\'s line before or during a switch kept', E, async (page) => {
  await repository();
  page.project = NAME;
  await page.menu('File', 'Open from GitHub Repository…');
  await page.waitDialog('Open from GitHub Repository');
  await page.fill('.dlg-overlay .git-url', `https://github.com/test/${NAME}`);
  await page.dialogButton('Open');
  await page.waitNoDialog();
  await page.waitFor((n) => window.Silinx.project?.name === n && document.querySelector('#hier .row'), [NAME], { what: `${NAME} open` });
  await openBoth(page);
  const link = await page.eval(async () => { const m = await import('/js/collab-share.js'); await m.startSharing('Ana'); return m.editorsLink(); });
  const ep = await env.newPage(env.server.url);
  try {
    await ep.waitFor(() => window.SilinxApp && window.Silinx?.startupChecked, [], { what: 'app boot' });
    await ep.goto(`${new URL(link).origin}/?f=1${new URL(link).hash}`);
    await ep.waitDialog('Follow a Shared Project');
    await ep.fill('.dlg-overlay input[data-field=name]', 'Rui');
    await ep.dialogButton('Follow');
    await ep.waitFor((n) => window.Silinx?.project?.name === n && window.Silinx.startupChecked, [NAME], { what: 'the project followed', timeout: 30000 });
    await openBoth(ep);
    await Promise.all([waitBound(page, 'bound at the owner\'s'), waitBound(ep, 'bound at the editor\'s')]);
    const disk = async () => [JSON.parse(await readWs(env, NAME, FSM)).transitions[0].cond, CARS.exec(await readWs(env, NAME, TIMER))[1]];
    const all = async () => ({ ana: await shown(page), rui: await shown(ep), disk: await disk() });
    // the same content at both and on the disk, and still after a while (nothing older put back), with no question
    const everywhere = async (v, what) => {
      const want = JSON.stringify({ ana: v, rui: v, disk: v });
      await until(async () => JSON.stringify(await all()) === want, what).catch(async (e) => { throw new Error(`${e.message}: ${JSON.stringify(await all())}`); });
      await sleep(1500);
      assert.deepEqual([JSON.stringify(await all()), await asked(page), await asked(ep)], [want, null, null], what);
    };
    const lineAt = async (line) => [await text(page), await text(ep), await readWs(env, NAME, TIMER)].map((t) => t.includes(line));
    await everywhere(MAIN, 'main at both');
    await command(page, 'main', 'Switch Branch', 'Switch', 'rui');
    await everywhere(RUI, 'switched to rui');
    await command(page, 'rui', 'Switch Branch', 'Switch', 'main');
    await everywhere(MAIN, 'switched back to main');
    // an editor's line written before the switch: a change not committed, the switch refused, the line kept
    await type(ep, '-- before');
    await until(async () => (await lineAt('-- before')).every(Boolean), 'the line at both and on the disk');
    await command(page, 'main', 'Switch Branch', 'Switch', 'rui');
    await page.waitConsole(/^ERROR: the project has 1 change\(s\) not committed$/m);
    await everywhere(MAIN, 'the switch refused');
    assert.deepEqual(await lineAt('-- before'), [true, true, true]);
    await ep.eval((f) => { const d = window.SilinxApp.S.docs.find((x) => x.path === f && x.editor); d.editor.setValue(d.editor.getValue().replace('-- before\n', '')); }, TIMER);
    await until(async () => !(await lineAt('-- before')).some(Boolean) && !sh(path.join(env.server.workspace, NAME), 'status', '--porcelain', '--', 'src'), 'the line taken out');
    // rui merged in, the editor's next line at both and on the disk
    await command(page, 'main', 'Merge Branch', 'Merge', 'rui');
    await everywhere(RUI, 'rui merged in');
    await type(ep, '-- after');
    await until(async () => (await lineAt('-- after')).every(Boolean), 'the next line at both and on the disk');
    await everywhere(RUI, 'the next line');
    // (committed, so that a branch of main as it was can be switched to)
    const repo = path.join(env.server.workspace, NAME);
    sh(repo, 'commit', '--quiet', '-m', 'After', '--', TIMER);
    sh(repo, 'branch', '--quiet', 'first', 'main~2');
    // an editor's line during a switch: the branch's file on the disk, the owner's read of it held as the line comes
    await page.eval((p) => {
      const was = window.fetch;
      let end, got = false;
      const ended = new Promise((r) => { end = r; });
      window.__read = { got: () => got, end: () => { window.fetch = was; end(); } };
      window.fetch = async (u, o) => {
        const r = await was(u, o);
        if ((o?.method || 'GET') === 'GET' && String(u?.url ?? u).includes(`/file?path=${encodeURIComponent(p)}`) && (await r.clone().text()).includes('CARS_S   : integer := 5;')) { got = true; await ended; }
        return r;
      };
    }, TIMER);
    await command(page, 'main', 'Switch Branch', 'Switch', 'first');
    await page.waitFor(() => window.__read.got(), [], { what: 'the timer read again', timeout: 30000 });
    // (at the file's end, away from what the branch changes)
    await ep.eval((f) => { const d = window.SilinxApp.S.docs.find((x) => x.path === f && x.editor); d.editor.setValue(`${d.editor.getValue()}-- during\n`); }, TIMER);
    await until(async () => (await text(page)).includes('-- during'), 'the line at the owner\'s');
    await page.eval(() => window.__read.end());
    // both kept, the line and what the branch brought, at both and on the disk (#9516), nothing asked:
    // the owner typed nothing
    const want = `${sh(repo, 'show', `first:${TIMER}`)}-- during\n`;
    const texts = async () => [await text(page), await text(ep), await readWs(env, NAME, TIMER)];
    await until(async () => (await texts()).every((t) => t === want), 'the line and the branch\'s text at both and on the disk').catch(async (e) => { throw new Error(`${e.message}: ${JSON.stringify((await texts()).map((t) => [CARS.exec(t)?.[1], t.includes('-- during'), t.includes('-- after')]))}`); });
    await everywhere(MAIN, 'the first branch');
    assert.deepEqual(await texts(), [want, want, want], 'the line and the branch\'s text kept');
    assert.deepEqual([await errors(page), await errors(ep)], [['ERROR: the project has 1 change(s) not committed'], []], 'no warnings, the refused switch\'s error');
  } finally { await ep.close?.(); }
}, { timeout: 240000 });
