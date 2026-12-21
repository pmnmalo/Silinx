// UI (#9342): a Git command made again replaces its own earlier errors and warnings in the Errors and Warnings tabs, its console
// lines kept (web/js/git.js, git-branch.js, git-history.js, git-signin.js), in the server edition against local bare
// repositories (test/ui/serve.js), the traffic example. Push refused by GitHub, then pulled and pushed; Merge Branch…
// stopped by a conflict, then completed with its choice: git's own errors. The other commands' first try fails in the
// page (its request refused once), their second is the real one. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { setupUi, uiTest, readWs, ROOT } from './harness.js';

let env, tmp, remotes;
const TIMER = 'src/timer.vhd';
const sh = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
function bare(name) {
  const dir = path.join(remotes, `${name}.git`);
  fs.mkdirSync(dir, { recursive: true });
  sh(dir, 'init', '--quiet', '--bare');
  sh(dir, 'symbolic-ref', 'HEAD', 'refs/heads/main');
  const seed = path.join(tmp, 'seed', name);
  fs.cpSync(path.join(ROOT, 'examples', 'traffic-fpga'), seed, { recursive: true });
  sh(seed, 'init', '--quiet');
  sh(seed, 'symbolic-ref', 'HEAD', 'refs/heads/main');
  sh(seed, 'add', '-A');
  sh(seed, 'commit', '--quiet', '-m', 'Starter');
  sh(seed, 'push', '--quiet', dir, 'main');
}
// another author's change of the timer on `branch`, pushed
function theirs(name, branch, fn) {
  const dir = path.join(tmp, 'theirs', name);
  sh(tmp, 'clone', '--quiet', path.join(remotes, `${name}.git`), dir);
  if (branch !== 'main') sh(dir, 'switch', '--quiet', '-c', branch);
  const f = path.join(dir, TIMER);
  fs.writeFileSync(f, fn(fs.readFileSync(f, 'utf8')));
  sh(dir, 'commit', '--quiet', '-am', 'Theirs');
  sh(dir, 'push', '--quiet', 'origin', branch);
}

before(async () => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-ui-git-errors-')));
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
const open = async (page, name) => {
  bare(name);
  await page.menu('File', 'Open from GitHub Repository…');
  await page.waitDialog('Open from GitHub Repository');
  await page.fill('.dlg-overlay .git-url', `https://github.com/test/${name}`);
  await page.dialogButton('Open');
  await page.waitNoDialog();
  await page.waitFor((n) => window.Silinx.project?.name === n && document.querySelector('#hier .row'), [name], { what: `${name} open` });
};
const commitMine = async (page, name, fn) => page.eval(async (p, t) => {
  const { api } = await import('/js/api.js');
  await api.writeFile(window.Silinx.project.name, p, t);
  await api.gitCommit(window.Silinx.project.name, 'Mine');
}, TIMER, fn(await readWs(env, name, TIMER)));
const CARS = (n) => (t) => t.replace('CARS_S   : integer := 5;', `CARS_S   : integer := ${n};`);
const END = (t) => t.replace('END_S    : integer := 3;', 'END_S    : integer := 4;');
// the Errors tab's messages (the Warnings tab empty)
const errors = (page, want, what) => page.waitFor((w) => {
  const rows = (id) => [...document.querySelectorAll(`#${id} .diag > span:nth-of-type(3)`)].map((x) => x.textContent);
  return JSON.stringify([rows('console-errors'), rows('console-warnings')]) === w;
}, [JSON.stringify([want, []])], { what });
// the next request `method` of the page's refused once
const refuseOnce = (page, method, message) => page.eval(async (m, text) => {
  const { api } = await import('/js/api.js'), f = api[m];
  api[m] = async () => { api[m] = f; throw new Error(text); };
}, method, message);
// a command done twice: refused, its error listed; then made, its error gone
async function twice(page, method, what, command, done) {
  const REFUSED = `${what}: refused once`;
  await refuseOnce(page, method, REFUSED);
  await command();
  await errors(page, [REFUSED], `${what} refused`);
  await command();
  await done();
  await errors(page, [], `${what}'s error cleared`);
  assert.ok((await page.consoleText()).includes(`ERROR: ${REFUSED}`), 'its console line kept');
}

uiTest('#9342 Push to GitHub refused, pulled, then pushed: its error gone from the Errors tab', E, async (page) => {
  await open(page, 'pushed');
  theirs('pushed', 'main', END);
  await commitMine(page, 'pushed', CARS(8));
  await page.menu('File', 'Push to GitHub');
  await errors(page, ['git push: rejected by GitHub (fetch first)'], 'the push refused');
  await page.menu('File', 'Pull from GitHub');
  await page.waitConsole(/Pulled into main:/);
  await errors(page, ['git push: rejected by GitHub (fetch first)'], 'the push\'s error kept by the pull: not pushed yet');
  await page.menu('File', 'Push to GitHub');
  await page.waitConsole(/Pushed main to local\/pushed\./);
  await errors(page, [], 'the push\'s error cleared');
}, { timeout: 120000 });

uiTest('#9342 Merge Branch… completed after its conflict is resolved: its error gone from the Errors tab', E, async (page) => {
  await open(page, 'merged');
  theirs('merged', 'rui', CARS(6));
  await commitMine(page, 'merged', CARS(8));
  await page.menu('File', 'Merge Branch…');
  await page.waitDialog('Merge Branch');
  await page.dialogButton('Merge');
  await page.waitFor(() => document.querySelector('.merge-view .merge-choice'), [], { what: 'the merge view' });
  await errors(page, ['git merge: a conflict in src/timer.vhd: nothing was merged, the project\'s files are as they were'], 'the conflict listed');
  await page.click('.merge-choice[data-id=h1] .merge-pick-theirs');
  await page.click('.merge-bar [data-cmd=apply]');
  await page.waitConsole(/Merged rui into main: 1 file\(s\) changed\./);
  await errors(page, [], 'the conflict cleared');
}, { timeout: 120000 });

uiTest('#9342 Commit…, New Branch…, Switch Branch…, History… and GitHub Checks made again: their errors gone from the Errors tab', E, async (page) => {
  await open(page, 'again');
  await page.eval(async (p, t) => { const { api } = await import('/js/api.js'); await api.writeFile(window.Silinx.project.name, p, t); }, TIMER, CARS(8)(await readWs(env, 'again', TIMER)));
  await page.waitFor(() => !!document.querySelector('#hier .git-mark'), [], { what: 'the change marked' });
  await twice(page, 'gitCommit', 'git commit', async () => {
    await page.menu('File', 'Commit…');
    await page.waitDialog('Commit');
    await page.fill('.dlg-overlay .git-message', 'Cars');
    await page.dialogButton('Commit');
    await page.waitNoDialog();
  }, () => page.waitConsole(/Committed [0-9a-f]{7} on main/));
  await twice(page, 'gitNewBranch', 'git branch', async () => {
    await page.menu('File', 'New Branch…');
    await page.waitDialog('New Branch');
    await page.fill('.dlg-overlay .git-branch-name', 'ana');
    await page.dialogButton('Create');
    await page.waitNoDialog();
  }, () => page.waitConsole(/Branch ana made from main/));
  // (the branches' list refused, then the switch itself)
  const switchTo = async () => { await page.waitDialog('Switch Branch'); await page.dialogButton('Switch'); await page.waitNoDialog(); };
  await twice(page, 'gitBranches', 'git fetch', () => page.menu('File', 'Switch Branch…'), async () => { await page.waitDialog('Switch Branch'); await page.dialogButton('Cancel'); await page.waitNoDialog(); });
  await twice(page, 'gitSwitch', 'git switch', async () => { await page.menu('File', 'Switch Branch…'); await switchTo(); }, () => page.waitConsole(/Switched to main/));
  await twice(page, 'gitLog', 'git log', () => page.menu('File', 'History…'), async () => { await page.waitDialog('History'); await page.dialogButton('Close'); await page.waitNoDialog(); });
  // (a file of a commit opened, one compared with the last commit)
  await twice(page, 'gitShow', 'git show', () => page.eval(async (p) => { (await import('/js/git-history.js')).compareNow(p); }, TIMER),
    () => page.waitFor(() => /timer\.vhd/.test(window.Silinx.active?.title || ''), [], { what: 'the comparison open' }));
  await twice(page, 'gitShow', 'git show, a file', async () => {
    await page.menu('File', 'History…');
    await page.waitDialog('History');
    await page.click('.dlg-overlay .git-commit:last-child a[data-path="src/timer.vhd"]');
    await page.waitNoDialog();
  }, () => page.waitFor(() => window.SilinxApp.S.docs.some((d) => /^git:.*timer\.vhd$/.test(d.id) && d.editor), [], { what: 'the file as it was' }));
  // GitHub Checks: a workflow that failed, then passed on a later push
  await page.eval(async () => {
    const { api } = await import('/js/api.js');
    const run = (conclusion) => ({ commit: '1234567', state: 'completed', conclusion, runs: [{ name: 'Autograding', status: 'completed', conclusion, annotations: [] }] });
    const f = api.gitChecks;
    api.gitChecks = async () => { api.gitChecks = async () => { api.gitChecks = f; return run('success'); }; return run('failure'); };
  });
  await page.menu('File', 'GitHub Checks');
  await errors(page, ['Autograding: failure (commit 1234567)'], 'the failed workflow listed');
  await page.menu('File', 'GitHub Checks');
  await page.waitConsole(/Autograding: success \(commit 1234567\)/);
  await errors(page, [], 'the failed workflow cleared');
}, { timeout: 150000 });

uiTest('#9342 Store Project in a GitHub Repository… and Sign in with GitHub… made again: their errors gone from the Errors tab', E, async (page) => {
  await page.eval(async () => { const { api } = await import('/js/api.js'); await api.createProject({ name: 'stored', template: 'gates-fpga' }); });
  await page.openProject('stored');
  await twice(page, 'gitInit', 'git init', async () => {
    await page.menu('File', 'Store Project in a GitHub Repository…');
    await page.waitDialog('Store Project in a GitHub Repository');
    await page.dialogButton('Initialize');
    await page.waitNoDialog();
  }, () => page.waitConsole(/Repository made for 'stored'/));
  // (the browser edition's sign-in, its device flow, GitHub's answers the test's)
  await page.eval(async () => {
    const { api } = await import('/js/api.js');
    api.githubSignInWay = () => 'device';
    api.githubSignIn = async () => ({ remembered: false });
  });
  await twice(page, 'githubSignIn', 'GitHub sign-in', async () => {
    await page.eval(async () => { (await import('/js/git-signin.js')).signInDialog(); });
    await page.waitDialog('Sign in with GitHub');
    await page.dialogButton('Get a Code');
    await page.waitNoDialog();
  }, () => page.waitConsole(/Signed in to GitHub: the sign-in is kept/));
}, { timeout: 120000 });
