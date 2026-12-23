// The MCP's git pull_request and the interface's routes (#9241, server/git-pulls.js) through both of the server's back ends
// (GitHub's API and the system's git), against the stand-in for GitHub, no network: the state read; the submission only
// to a repository of mcp.remotes, the user's own (the routes') to any; never made twice; the fork's checks with its pull
// request's.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, ROOT } from './server-helpers.js';
import { fakeGitHub } from './fake-github.mjs';

const G = await import('../server/git.js');
const GH = await import('../server/git-github.js');
const { handle } = await import('../server/mcp.js');
const { registerGitRoutes } = await import('../server/git-routes.js');
const SRC = path.join(ROOT, 'examples', 'gates-fpga');
const filesOf = (dir, base = '') => Object.fromEntries(fs.readdirSync(path.join(dir, base), { withFileTypes: true }).flatMap(e => {
  const rel = base ? `${base}/${e.name}` : e.name;
  return e.isDirectory() ? Object.entries(filesOf(dir, rel)) : [[rel, fs.readFileSync(path.join(dir, rel), 'utf8')]];
}));
let tmp, ws, gh, id = 0;
async function call(args) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name: 'git', arguments: args } })).result;
  assert.ok(!r.content[0].text.includes(gh.token));
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async args => { const r = await call(args); assert.equal(r.isError, false, r.text); return r; };
const fails = async (args, message) => { const r = await call(args); assert.equal(r.isError, true, r.text); assert.equal(r.text, `git: ${message}`); };
const remotes = (...list) => fs.writeFileSync(path.join(process.env.SILINX_CONFIG_DIR, 'config.json'), JSON.stringify({ mcp: { remotes: list } }));
const NOT = 'teacher/lab1 is not among the repositories the user lets the MCP server send to (mcp.remotes in config.json: "owner/repo" or "owner/*"); the user submits it in the interface (File ▸ Git ▸ Submit as Pull Request…)';
const routes = {};
registerGitRoutes({ get: (p, f) => { routes[`GET ${p}`] = f; }, post: (p, f) => { routes[`POST ${p}`] = f; } });
const route = (name, p, body) => new Promise(json => { let status = 200; const res = { headersSent: false, json: b => json({ status, body: b }), status: s => { status = s; return res; } }; routes[`${name} /projects/:p/git/pull-request`]({ params: { p }, query: {}, body }, res); });

before(async () => {
  tmp = fs.realpathSync(await scratchEnv('silinx-mcp-pull-'));
  ws = process.env.SILINX_WORKSPACE;
  gh = fakeGitHub();
  gh.seed('teacher/lab1', filesOf(SRC), { writers: ['teacher'] });
  gh.fork('teacher/lab1', 'student/lab1');
  GH.GITHUB_TESTING.fetch = gh.fetch;
  process.env.GH_TOKEN = gh.token;
});
after(() => {
  GH.GITHUB_TESTING.fetch = null; G.GIT_TESTING.localRemotes = false;
  delete process.env.SILINX_GIT; delete process.env.GH_TOKEN;
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('through GitHub\'s API: the state, not committed, submitted only to one of mcp.remotes, then the one open; its checks', async () => {
  process.env.SILINX_GIT = 'github';
  remotes('student/*');
  await ok({ action: 'clone', url: 'https://github.com/student/lab1' });
  const p = await ok({ action: 'pull_request', project: 'lab1' });
  assert.equal(p.text, 'lab1: no pull request open, from student/lab1 (main) to teacher/lab1 (main).\nteacher/lab1 is public: anyone can read its pull requests, the other students too.');
  assert.deepEqual([p.data.base, p.data.fork, p.data.open, p.data.missing], ['teacher/lab1', true, null, null]);
  fs.writeFileSync(path.join(ws, 'lab1', 'notes.txt'), 'mine\n');
  const HINT = 'Commit your changes and Push them first, then Submit as Pull Request….';
  assert.equal((await ok({ action: 'pull_request', project: 'lab1' })).text.split('\n')[2], `Not ready to submit: the project has 1 change(s) not committed. ${HINT}`);
  await fails({ action: 'pull_request', project: 'lab1', title: 'Lab 1' }, `the project has 1 change(s) not committed\nHint: ${HINT}`);
  await ok({ action: 'commit', project: 'lab1', message: 'Done' });
  await fails({ action: 'pull_request', project: 'lab1', body: 'x' }, 'give a title too: the pull request is submitted with both');
  await fails({ action: 'pull_request', project: 'lab1', title: 'Lab 1' }, NOT);
  assert.deepEqual(gh.pulls('teacher/lab1'), []);
  remotes('student/*', 'teacher/lab1');
  const made = await ok({ action: 'pull_request', project: 'lab1', title: 'Lab 1', body: 'Group 3' });
  assert.equal(made.text, 'Pull request #1 made, from student/lab1 (main) to teacher/lab1 (main): https://github.com/teacher/lab1/pull/1\nteacher/lab1 is public: anyone can read its pull requests, the other students too.');
  assert.deepEqual([gh.pulls('teacher/lab1')[0].title, gh.pulls('teacher/lab1')[0].body], ['Lab 1', 'Group 3']);
  assert.equal((await ok({ action: 'pull_request', project: 'lab1', title: 'Again' })).data.done, 'open');
  assert.equal(gh.pulls('teacher/lab1').length, 1);
  const head = gh.head('student/lab1');
  gh.setChecks('teacher/lab1', head, [{ name: 'grade', status: 'completed', conclusion: 'success' }]);
  const c = await ok({ action: 'checks', project: 'lab1' });
  assert.match(c.text, new RegExp(`^Pull request #1 to teacher/lab1: https://github\\.com/teacher/lab1/pull/1\\ngrade: success \\(commit ${head.slice(0, 7)}\\)`));
});

test('the interface\'s routes: the user\'s own submission, whatever mcp.remotes says; an error with its hint', async () => {
  process.env.SILINX_GIT = 'github';
  remotes();
  gh.pulls('teacher/lab1')[0].state = 'closed';
  const s = await route('GET', 'lab1');
  assert.deepEqual([s.status, s.body.open, s.body.missing], [200, null, null]);
  const bad = await route('POST', 'lab1', { title: ' ' });
  assert.ok(bad.status >= 400);
  assert.match(JSON.stringify(bad.body), /a pull request needs a title/);
  const r = await route('POST', 'lab1', { title: 'Mine', body: '' });
  assert.deepEqual([r.status, r.body.done, r.body.pull.number], [200, 'created', 2]);
  // (no token: GitHub's own page, nothing made)
  gh.pulls('teacher/lab1')[1].state = 'closed';
  delete process.env.GH_TOKEN;
  try {
    const n = await route('POST', 'lab1', { title: 'Mine' });
    assert.deepEqual([n.status, n.body.done], [200, 'page']);
    assert.equal(n.body.page, 'https://github.com/teacher/lab1/compare/main...student:lab1:main?expand=1&title=Mine');
  } finally { process.env.GH_TOKEN = gh.token; }
  assert.equal(gh.pulls('teacher/lab1').length, 2);
});

test('through the system\'s git: a branch committed and pushed, then submitted from it; its checks', async () => {
  delete process.env.SILINX_GIT;
  fs.writeFileSync(path.join(tmp, 'gitconfig'), '[user]\n\tname = Ana Aluna\n\temail = ana@example.com\n[init]\n\tdefaultBranch = main\n');
  Object.assign(process.env, { GIT_CONFIG_GLOBAL: path.join(tmp, 'gitconfig'), GIT_CONFIG_NOSYSTEM: '1', HOME: tmp });
  G.GIT_TESTING.localRemotes = true;
  const sh = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const bare = path.join(tmp, 'lab9.git'), seed = path.join(tmp, 'seed');
  fs.mkdirSync(bare); sh(bare, 'init', '--quiet', '--bare');
  fs.cpSync(SRC, seed, { recursive: true });
  sh(seed, 'init', '--quiet'); sh(seed, 'add', '.'); sh(seed, 'commit', '--quiet', '-m', 'Starter'); sh(seed, 'push', '--quiet', bare, 'HEAD:main');
  // (a local remote is 'local/<name>': the stand-in's fork of that name)
  gh.fork('teacher/lab1', 'local/lab9');
  remotes('local/lab9', 'teacher/lab1');
  await ok({ action: 'clone', url: bare, name: 'lab9' });
  await ok({ action: 'branch', project: 'lab9', branch: 'ana' });
  const p = await ok({ action: 'pull_request', project: 'lab9' });
  assert.equal(p.data.missing.message, 'the branch \'ana\' is not on GitHub yet');
  fs.writeFileSync(path.join(ws, 'lab9', 'notes.txt'), 'mine\n');
  await ok({ action: 'commit', project: 'lab9', message: 'Done' });
  await ok({ action: 'push', project: 'lab9' });
  gh.commitFiles('local/lab9', { 'notes.txt': 'mine\n' }, { branch: 'ana' });
  const r = await ok({ action: 'pull_request', project: 'lab9', title: 'Lab 9' });
  assert.match(r.text, /^Pull request #3 made, from local\/lab9 \(ana\) to teacher\/lab1 \(main\): /);
  const sha = sh(bare, 'rev-parse', 'ana').trim();
  gh.setChecks('teacher/lab1', sha, [{ name: 'grade', status: 'completed', conclusion: 'failure' }]);
  const c = await ok({ action: 'checks', project: 'lab9' });
  assert.deepEqual([c.data.pull.number, c.data.conclusion, c.data.warnings], [3, 'failure', undefined]);
});
