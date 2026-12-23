// UI: Git ▸ Submit as Pull Request… (#9241, web/js/git-pull-request.js). The browser edition, through GitHub's REST API (the
// site with test/fake-github.mjs for GitHub: no network): a fork of the teacher's repository opened; its change not
// committed yet, said with no dialog; committed, the dialog (from, to, who can read it, a title needed), submitted once,
// then the one open said; GitHub Checks with the pull request's; signed out, GitHub's own page; in Portuguese. The server
// edition: the same dialog on the server's routes (their answers mocked: test/mcp-git-pull.test.js tests them). No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setupUi, uiTest, ROOT } from './harness.js';
import { repositoryOpen } from './git-open.js';
import { buildSite } from './site-lib.js';
import { fakeGitHub } from '../fake-github.mjs';

const BLINKY = path.join(ROOT, 'examples', 'blinky-fpga');
const filesOf = (dir, base = '') => Object.fromEntries(fs.readdirSync(path.join(dir, base), { withFileTypes: true }).flatMap((e) => {
  const rel = base ? `${base}/${e.name}` : e.name;
  return e.isDirectory() ? Object.entries(filesOf(dir, rel)) : [[rel, fs.readFileSync(path.join(dir, rel), 'utf8')]];
}));
let env, site, gh, tmp;
before(async () => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-ui-pull-')));
  fs.writeFileSync(path.join(tmp, 'gitconfig'), '[user]\n\tname = Ana Aluna\n\temail = ana@example.com\n[init]\n\tdefaultBranch = main\n');
  Object.assign(process.env, { GIT_CONFIG_GLOBAL: path.join(tmp, 'gitconfig'), GIT_CONFIG_NOSYSTEM: '1', SILINX_UI_GIT_REMOTES: path.join(tmp, 'remotes') });
  env = await setupUi();
  if (env.skip) return;
  gh = fakeGitHub({ interval: 1 });
  site = await buildSite(env.tmp, { route: (req, res, body) => gh.route('/fake-github')(req, res, body) });
});
after(async () => {
  site?.close?.(); await env?.teardown?.();
  delete process.env.SILINX_UI_GIT_REMOTES;
  fs.rmSync(tmp, { recursive: true, force: true });
});
const E = () => env;
const ES = () => (site?.skip ? { skip: site.skip } : env);

const boot = async (page) => {
  await page.goto(`${site.url}index.html`);
  await page.booted({ startup: true, what: 'site boot', timeout: 60000 });
  await page.eval((u, id) => { window.SILINX_GITHUB = { api: u, login: u, clientId: id }; }, `${site.url}fake-github`, gh.clientId);
};
const openRepo = async (page, url, name) => {
  await page.menu('File', 'Open from GitHub Repository…');
  await page.waitDialog('Open from GitHub Repository');
  await page.fill('.dlg-overlay .git-url', url);
  await page.dialogButton('Open');
  await page.waitNoDialog();
  await repositoryOpen(page, name);
};
// the dialog as shown: its title, its labels, from, to, the title proposed, who can read it, its buttons
const shown = (page) => page.eval(() => {
  const d = [...document.querySelectorAll('.dlg-overlay')].pop(), t = (s) => d.querySelector(s).textContent;
  return [t('.dlg-title span'), t('.git-pr-from'), t('.git-pr-to'), d.querySelector('.git-pr-title').value, t('.git-pr-seen'), [...d.querySelectorAll('.dlg-buttons .btn')].map((b) => b.textContent.trim())];
});
async function noWarnings(page) {
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
  assert.deepEqual(await page.eval(() => [document.getElementById('warn-count').textContent, ...[...document.querySelectorAll('#console-warnings .diag')].map((d) => d.textContent)]), ['']);
}
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

uiTest('#9241 the browser edition: a fork handed in as a pull request, once; its checks; signed out, GitHub\'s own page; Portuguese', ES, async (page) => {
  gh.seed('teacher/lab1', filesOf(BLINKY), { writers: ['teacher'] });
  gh.fork('teacher/lab1', 'student/lab1');
  await boot(page);
  await page.eval((t) => localStorage.setItem('silinx.github-token', t), gh.token);
  await openRepo(page, 'https://github.com/student/lab1', 'lab1');
  // a change not committed: said, no dialog, nothing made
  await page.eval(() => window.SilinxApp.openFile('src/counter.v'));
  await page.waitFor(() => !!window.SilinxApp.S.docs.find((d) => d.path === 'src/counter.v')?.editor, [], { what: 'src/counter.v open' });
  await page.eval(async () => { const e = window.SilinxApp.S.docs.find((d) => d.path === 'src/counter.v').editor; e.setValue(`${e.getValue()}// done\n`); await window.SilinxApp.saveAll(); });
  await page.menu('File', 'Submit as Pull Request…');
  await page.waitConsole(/ERROR: the project has 1 change\(s\) not committed\nHint: Commit your changes and Push them first, then Submit as Pull Request…\./);
  assert.equal(await page.dialogCount(), 0);
  await page.menu('File', 'Commit and Push…');
  await page.waitDialog('Commit and Push');
  await page.fill('.dlg-overlay .git-message', 'Done');
  await page.dialogButton('Commit and Push');
  await page.waitNoDialog();
  await page.waitConsole(/Pushed main to student\/lab1\./);
  // from the Collaboration tab: the dialog; a title needed; submitted
  await page.leftTab('collab');
  await page.click('#collab-page .entry a', { text: 'Submit as Pull Request…' });
  await page.waitDialog('Submit as Pull Request');
  assert.deepEqual(await shown(page), ['Submit as Pull Request', 'student/lab1 (main)', 'teacher/lab1 (main)', 'lab1',
    'The repository it goes to is public: anyone can read the pull request, the other students too.', ['Submit', 'Cancel']]);
  await page.fill('.dlg-overlay .git-pr-title', ' ');
  await page.dialogButton('Submit');
  await page.waitFor(() => document.querySelector('.dlg-overlay .git-pr-error')?.textContent === 'Say in a few words what you hand in.', [], { what: 'a title needed' });
  assert.deepEqual(gh.pulls('teacher/lab1'), []);
  await page.fill('.dlg-overlay .git-pr-title', 'Lab 1');
  await page.fill('.dlg-overlay .git-pr-body', 'Group 3');
  await page.dialogButton('Submit');
  await page.waitNoDialog();
  await page.waitConsole(/Pull request #1 made, from student\/lab1 \(main\) to teacher\/lab1 \(main\): https:\/\/github\.com\/teacher\/lab1\/pull\/1\nteacher\/lab1 is public: anyone can read its pull requests, the other students too\.\nGitHub runs the exercise's visible tests on the pull request: Git ▸ GitHub Checks says their result\. Each push updates it\./);
  assert.deepEqual(gh.pulls('teacher/lab1').map((p) => [p.title, p.body, p.head.full, p.head.branch]), [['Lab 1', 'Group 3', 'student/lab1', 'main']]);
  // again: the one open said, no dialog
  await page.menu('File', 'Submit as Pull Request…');
  await page.waitConsole(/Pull request #1 is open already, and has every commit pushed: https:\/\/github\.com\/teacher\/lab1\/pull\/1/);
  assert.equal(await page.dialogCount(), 0);
  // GitHub Checks: those of the pull request, run in the teacher's repository
  const sha = gh.head('student/lab1');
  gh.setChecks('teacher/lab1', sha, [{ name: 'grade', status: 'completed', conclusion: 'success' }]);
  await page.menu('File', 'GitHub Checks');
  await page.waitConsole(new RegExp(`Pull request #1 to teacher/lab1: https://github\\.com/teacher/lab1/pull/1\\ngrade: success \\(commit ${sha.slice(0, 7)}\\)`));
  // signed out, in Portuguese, the pull request closed: the dialog again, then GitHub's own page
  gh.pulls('teacher/lab1')[0].state = 'closed';
  await page.eval(() => { localStorage.removeItem('silinx.github-token'); localStorage.setItem('silinx.lang', 'pt'); });
  try {
    await boot(page);
    await page.waitFor(() => document.documentElement.lang === 'pt' && window.Silinx.project?.name === 'lab1' && !!window.SilinxApp.S.git, [], { what: 'Portuguese, lab1' });
    await page.menu('Ficheiro', 'Submit as Pull Request…');
    await page.waitDialog('Entregar como Pull Request');
    assert.deepEqual(await shown(page), ['Entregar como Pull Request', 'student/lab1 (main)', 'teacher/lab1 (main)', 'lab1',
      'O repositório de destino é público: qualquer pessoa pode ler o pull request, os outros alunos também.', ['Entregar', 'Cancelar']]);
    assert.deepEqual(await page.eval(() => ['De:', 'Para:', 'Título:', 'Mensagem (opcional):'].filter((l) => ![...document.querySelectorAll('.dlg-overlay .form-grid *')].some((e) => e.textContent.trim() === l))), []);
    await page.dialogButton('Entregar');
    await page.waitNoDialog();
    await page.waitConsole(new RegExp(esc('make it on GitHub\'s page, from student/lab1 (main) to teacher/lab1 (main): https://github.com/teacher/lab1/compare/main...student:lab1:main?expand=1&title=lab1')));
    assert.equal(gh.pulls('teacher/lab1').length, 1);
  } finally { await page.eval(() => localStorage.removeItem('silinx.lang')); }
  assert.ok(gh.requests.every((q) => !q.url.includes(gh.token)));
  assert.ok(!page.console.some((c) => c.text.includes(gh.token)));
  await noWarnings(page);
}, { url: () => 'about:blank', timeout: 180000 });

uiTest('#9241 the server edition: the same dialog on the server\'s routes; cancelled, nothing sent; a private repository\'s readers said', E, async (page) => {
  const sh = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const bare = path.join(tmp, 'remotes', 'fork1.git'), work = path.join(tmp, 'seed');
  fs.mkdirSync(bare, { recursive: true });
  sh(bare, 'init', '--quiet', '--bare'); sh(bare, 'symbolic-ref', 'HEAD', 'refs/heads/main');
  fs.cpSync(BLINKY, work, { recursive: true });
  sh(work, 'init', '--quiet'); sh(work, 'symbolic-ref', 'HEAD', 'refs/heads/main'); sh(work, 'add', '.'); sh(work, 'commit', '--quiet', '-m', 'Starter'); sh(work, 'push', '--quiet', bare, 'main');
  await openRepo(page, 'https://github.com/test/fork1', 'fork1');
  await page.eval(() => {
    const real = window.fetch, state = { project: 'fork1', head: 'student/fork1', branch: 'main', base: 'teacher/fork1', baseBranch: 'main', basePrivate: true, fork: true };
    window.__posts = [];
    window.fetch = (url, o) => {
      if (!/\/api\/projects\/fork1\/git\/pull-request$/.test(String(url))) return real(url, o);
      const made = o?.method === 'POST';
      if (made) window.__posts.push(JSON.parse(o.body));
      return Promise.resolve(new Response(JSON.stringify(made ? { ...state, done: 'created', pull: { number: 4, title: 'x', url: 'https://github.com/teacher/fork1/pull/4' } } : { ...state, open: null, missing: null }), { headers: { 'Content-Type': 'application/json' } }));
    };
  });
  const open = async () => { await page.menu('File', 'Submit as Pull Request…'); await page.waitDialog('Submit as Pull Request'); };
  await open();
  assert.equal((await shown(page))[4], 'Everyone who can read the repository it goes to can read the pull request: the other students too, where they have access.');
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  assert.deepEqual(await page.eval(() => window.__posts), []);
  await open();
  await page.fill('.dlg-overlay .git-pr-title', 'Lab 1');
  await page.dialogButton('Submit');
  await page.waitNoDialog();
  await page.waitConsole(/Pull request #4 made, from student\/fork1 \(main\) to teacher\/fork1 \(main\): https:\/\/github\.com\/teacher\/fork1\/pull\/4\nteacher\/fork1 is private: everyone who can read it can read its pull requests, the other students too, where they have access\./);
  assert.deepEqual(await page.eval(() => window.__posts), [{ title: 'Lab 1', body: '' }]);
  await noWarnings(page);
});
