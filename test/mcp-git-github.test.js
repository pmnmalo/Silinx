// The MCP server's git tools through GitHub's API (#3196, SILINX_GIT=github: server/git-github.js, core/git-rest.js) against
// a stand-in for GitHub (test/fake-github.mjs), no network and no git: git_clone (an untrusted project, made by the
// MCP), git_status after write_file, git_commit pushed at once, git_push with nothing left, git_pull and its conflict,
// git_log and a file as it was, git_init on an empty repository; the token of GH_TOKEN only in the Authorization header,
// never in a result; what a project was at its last commit kept out of the workspace; the interface's routes the same;
// git_checks, the last pushed commit's (#3194).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, ROOT } from './server-helpers.js';
import { fakeGitHub } from './fake-github.mjs';
import { rewrite } from './mcp-rewrite-helper.js';
import './git-env.js';   // (git's own variables taken out, #10549)

const GH = await import('../server/git-github.js');
const { handle } = await import('../server/mcp.js');
let tmp, ws, gh;
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); assert.ok(!r.text.includes(gh.token)); return r; };
const fails = async (name, args, message) => { const r = await call(name, args); assert.equal(r.isError, true); assert.equal(r.text, `${name}: ${message}`); };
const BLINKY = path.join(ROOT, 'examples', 'blinky-fpga');
const filesOf = (dir, base = '') => Object.fromEntries(fs.readdirSync(path.join(dir, base), { withFileTypes: true }).flatMap((e) => {
  const rel = base ? `${base}/${e.name}` : e.name;
  return e.isDirectory() ? Object.entries(filesOf(dir, rel)) : [[rel, fs.readFileSync(path.join(dir, rel), 'utf8')]];
}));

before(async () => {
  tmp = fs.realpathSync(await scratchEnv('silinx-mcp-gh-'));
  // (the projects the MCP clones here pushed by it: their owner in mcp.remotes, #6982)
  fs.writeFileSync(path.join(process.env.SILINX_CONFIG_DIR, 'config.json'), JSON.stringify({ mcp: { remotes: ['pmalo/*'] } }));
  ws = process.env.SILINX_WORKSPACE;
  gh = fakeGitHub();
  gh.seed('pmalo/lab1', filesOf(BLINKY));
  gh.seed('pmalo/empty');
  GH.GITHUB_TESTING.fetch = gh.fetch;
  Object.assign(process.env, { SILINX_GIT: 'github', GH_TOKEN: gh.token });
});
after(() => {
  GH.GITHUB_TESTING.fetch = null;
  delete process.env.SILINX_GIT; delete process.env.GH_TOKEN;
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('git_clone, git_status, git_commit (pushed at once), git_push, git_pull and its conflict, git_log, through GitHub\'s API', async () => {
  const c = await ok('git', { action: 'clone', url: 'https://github.com/pmalo/lab1' });
  assert.equal(c.text, 'Project \'lab1\' opened from the GitHub repository pmalo/lab1. It is untrusted, as every project from outside: AMD Vivado, Intel Quartus Prime and programming a board or a PROM wait until the user trusts it in the interface (Trust Project); the Silinx toolchain runs.');
  const pj = JSON.parse(fs.readFileSync(path.join(ws, 'lab1', 'silinx.json'), 'utf8'));
  assert.deepEqual([pj.trusted, pj.madeBy], [false, 'mcp']);
  assert.ok(!fs.existsSync(path.join(ws, 'lab1', '.git')));
  // (nothing of git's in the workspace: what the project was is in Silinx's configuration folder)
  assert.deepEqual(fs.readdirSync(ws), ['lab1']);
  assert.equal((await ok('git', { action: 'status', project: 'lab1' })).text, 'lab1: main, 0 commit(s) ahead of and 0 behind origin/main (GitHub: pmalo/lab1); no change since the last commit.');
  const counter = fs.readFileSync(path.join(BLINKY, 'src', 'counter.v'), 'utf8');
  await rewrite(ok, { project: 'lab1', path: 'src/counter.v', text: `${counter}// changed\n` });
  assert.equal((await ok('git', { action: 'status', project: 'lab1' })).text, 'lab1: main, 0 commit(s) ahead of and 0 behind origin/main (GitHub: pmalo/lab1); 1 change(s):\n  src/counter.v (changed)');
  const before = gh.head('pmalo/lab1');
  const m = await ok('git', { action: 'commit', project: 'lab1', message: 'Counter changed' });
  assert.match(m.text, /^Committed [0-9a-f]{7} on main: 1 file\(s\)\.\n {2}src\/counter\.v \(changed\)$/);
  assert.deepEqual(gh.commitOf('pmalo/lab1', gh.head('pmalo/lab1')).parents, [before]);
  assert.equal(gh.filesAt('pmalo/lab1', 'main')['src/counter.v'], `${counter}// changed\n`);
  // (the trust mark is this computer's: never committed)
  assert.equal(gh.filesAt('pmalo/lab1', 'main')['silinx.json'], fs.readFileSync(path.join(BLINKY, 'silinx.json'), 'utf8'));
  assert.equal((await ok('git', { action: 'push', project: 'lab1' })).text, 'Nothing to push: pmalo/lab1 has every commit of main.');
  gh.commitFiles('pmalo/lab1', { 'src/sevenseg.v': '// theirs\n' }, { message: 'Theirs', author: 'teammate' });
  assert.equal((await ok('git', { action: 'pull', project: 'lab1' })).text, 'Pulled into main: 1 file(s) changed.\n  src/sevenseg.v');
  assert.equal(fs.readFileSync(path.join(ws, 'lab1', 'src', 'sevenseg.v'), 'utf8'), '// theirs\n');
  gh.commitFiles('pmalo/lab1', { 'src/sevenseg.v': '// theirs again\n' }, { message: 'Theirs again', author: 'teammate' });
  await rewrite(ok, { project: 'lab1', path: 'src/sevenseg.v', text: '// mine\n' });
  await fails('git', { action: 'commit', project: 'lab1', message: 'Mine' }, 'git push: rejected by GitHub (fetch first)\nHint: GitHub has commits that this project does not: Pull first, then Push again.');
  await fails('git', { action: 'pull', project: 'lab1' }, 'git pull: a conflict in src/sevenseg.v: nothing was pulled, the project\'s files are as they were\n  src/sevenseg.v: h1 (line 1): mine "// mine", theirs "// theirs again"\nHint: The same lines of a file changed here and on GitHub: choose mine, theirs or both for each conflict, or write its lines, then Pull again.');
  const log = await ok('git', { action: 'log', project: 'lab1' });
  assert.deepEqual(log.data.commits.map((x) => x.message), ['Theirs again', 'Theirs', 'Counter changed', 'Initial commit']);
  const first = log.data.commits.at(-1).commit;
  assert.equal((await ok('git', { action: 'log', project: 'lab1', commit: first, path: 'src/counter.v' })).text, counter);
  // the token: only in the Authorization header
  for (const r of gh.requests) assert.ok(!r.url.includes(gh.token), r.url);
  assert.ok(gh.requests.every((r) => !r.headers.authorization || r.headers.authorization === `Bearer ${gh.token}`));
});

test('git_init on an empty GitHub repository, its first commit; no token said with its hint; the routes the same back end', async () => {
  await ok('new_project_from_example', { name: 'fresh', example: 'gates-fpga' });
  assert.equal((await ok('git', { action: 'status', project: 'fresh' })).text, '\'fresh\' is not in a git repository (git init makes one).');
  // (the repositories the MCP may set, #3363)
  fs.writeFileSync(path.join(process.env.SILINX_CONFIG_DIR, 'config.json'), JSON.stringify({ mcp: { remotes: ['pmalo/*'] } }));
  await fails('git', { action: 'init', project: 'fresh', remote: 'https://github.com/pmalo/lab1' }, 'the GitHub repository already has commits\nHint: Open it with Open from GitHub Repository… instead, or give an empty repository.');
  assert.equal((await ok('git', { action: 'init', project: 'fresh', remote: 'https://github.com/pmalo/empty' })).text, 'Repository made for \'fresh\', its remote https://github.com/pmalo/empty.');
  const c = await ok('git', { action: 'commit', project: 'fresh', message: 'First' });
  assert.match(c.text, /^Committed [0-9a-f]{7} on main: \d+ file\(s\)\./);
  assert.ok(Object.keys(gh.filesAt('pmalo/empty', 'main')).includes('.gitignore'));
  // no token: the server's hint (no sign-in of its own)
  delete process.env.GH_TOKEN;
  await ok('write_file', { project: 'fresh', path: 'src/x.vhd', text: 'entity x is end;\n' });
  await fails('git', { action: 'commit', project: 'fresh', message: 'x' }, `GitHub refused the sign-in (Requires authentication)\nHint: ${GH.HINTS.signIn}`);
  assert.equal(GH.HINTS.signIn, 'GitHub\'s API needs a token: set GH_TOKEN before starting Silinx (with GitHub\'s command line: GH_TOKEN=$(gh auth token)); Silinx never stores it.');
  process.env.GH_TOKEN = gh.token;
  // the interface's routes: the same back end
  const { registerGitRoutes } = await import('../server/git-routes.js');
  const routes = {};
  registerGitRoutes({ get: (p, f) => { routes[`GET ${p}`] = f; }, post: (p, f) => { routes[`POST ${p}`] = f; } });
  const answer = await new Promise((resolve) => routes['GET /projects/:p/git/status']({ params: { p: 'fresh' }, query: {} }, { headersSent: false, json: resolve, status: () => ({ json: resolve }) }));
  // (write_file registers a new HDL file in silinx.json: changed too)
  assert.deepEqual([answer.repository, answer.branch, answer.files], [true, 'main', [{ path: 'silinx.json', state: 'modified' }, { path: 'src/x.vhd', state: 'new' }]]);
});

test('#3194 #4237 git_checks through GitHub\'s API: the last pushed commit\'s checks, running then done; a fine-grained token; the token in the header only', async () => {
  gh.seed('pmalo/lab3', filesOf(BLINKY), { private: true });
  await ok('git', { action: 'clone', url: 'https://github.com/pmalo/lab3' });
  const head = gh.head('pmalo/lab3');
  gh.setChecks('pmalo/lab3', head, [{ name: 'grade', status: 'in_progress' }]);
  const running = await ok('git', { action: 'checks', project: 'lab3' });
  assert.deepEqual([running.text, running.data.state], [`grade: running (commit ${head.slice(0, 7)}); Checks again shows its result.`, 'pending']);
  // (a commit pushed: its checks, not the clone's)
  await ok('write_file', { project: 'lab3', path: 'src/extra.v', text: 'module extra; endmodule\n' });
  const c = await ok('git', { action: 'commit', project: 'lab3', message: 'Done' });
  assert.equal(gh.head('pmalo/lab3'), c.data.commit);
  gh.setChecks('pmalo/lab3', c.data.commit, [{ name: 'grade', status: 'completed', conclusion: 'success', annotations: [{ level: 'notice', title: 'Silinx: counter4', message: '40 / 40 points, Accepted' }] }]);
  const done = await ok('git', { action: 'checks', project: 'lab3' });
  assert.equal(done.text, `grade: success (commit ${c.data.commit.slice(0, 7)}): https://github.com/pmalo/lab3/runs/${1002}\n  Silinx: counter4: 40 / 40 points, Accepted`);
  assert.deepEqual([done.data.remote, done.data.commit, done.data.conclusion], ['pmalo/lab3', c.data.commit, 'success']);
  // (#4237) a fine-grained token: the workflow's jobs and the commit's statuses; one refused, a warning; both, the permissions named
  gh.fineGrained({ actions: true });
  gh.setRuns('pmalo/lab3', c.data.commit, [{ name: 'Classroom', status: 'completed', conclusion: 'success', jobs: [{ name: 'grade', status: 'completed', conclusion: 'success' }] }]);
  const fine = await ok('git', { action: 'checks', project: 'lab3' });
  assert.equal(fine.text, ['This token cannot read GitHub\'s Checks (a fine-grained personal access token has no such permission): the workflows\' jobs and the commit\'s statuses instead, without the tests\' verdicts (their annotations).', 'WARNING: GitHub refused the commit\'s statuses: the token needs Commit statuses: read on the repository.',
    `grade: success (commit ${c.data.commit.slice(0, 7)}): https://github.com/pmalo/lab3/actions/runs/1003/job/100300`].join('\n'));
  gh.fineGrained({});
  await fails('git', { action: 'checks', project: 'lab3' }, 'GitHub refused this token the commit\'s checks: a fine-grained personal access token needs Actions: read and Commit statuses: read on pmalo/lab3\nHint: Edit the token on GitHub (Settings ▸ Developer settings ▸ Fine-grained tokens) and add those two repository permissions. The tests\' verdicts (GitHub\'s Checks) need a classic token or Sign in with GitHub….');
  gh.fineGrained(null);
  const asked = gh.requests.filter(q => q.url.includes('check-runs'));
  assert.ok(asked.length >= 3 && asked.every(q => q.headers.authorization === `Bearer ${gh.token}` && !q.url.includes(gh.token)));
  // (a project not in a repository)
  await ok('new_project_from_example', { name: 'loose', example: 'gates-fpga' });
  await fails('git', { action: 'checks', project: 'loose' }, 'the project \'loose\' is not in a git repository\nHint: Store Project in a GitHub Repository… puts it in one, or Open from GitHub Repository… opens a project from GitHub.');
});

test('#4213 git_branch, git_switch, git_merge through GitHub\'s API: a branch made on GitHub, another person\'s switched to and merged in', async () => {
  gh.seed('pmalo/lab2', filesOf(BLINKY));
  await ok('git', { action: 'clone', url: 'https://github.com/pmalo/lab2' });
  assert.equal((await ok('git', { action: 'branch', project: 'lab2' })).text, 'lab2: on main; 1 branch(es):\n  * main');
  assert.equal((await ok('git', { action: 'branch', project: 'lab2', branch: 'ana' })).text, 'Branch ana made from main: the project is on it now, on GitHub too.');
  await fails('git', { action: 'branch', project: 'lab2', branch: 'ana' }, 'a branch \'ana\' already exists\nHint: Choose another name, or Switch Branch… to it.');
  const counter = fs.readFileSync(path.join(BLINKY, 'src', 'counter.v'), 'utf8');
  await rewrite(ok, { project: 'lab2', path: 'src/counter.v', text: `// Ana\n${counter}` });
  await ok('git', { action: 'commit', project: 'lab2', message: 'Ana' });
  gh.repos.get('pmalo/lab2').refs.set('rui', gh.head('pmalo/lab2', 'main'));
  gh.commitFiles('pmalo/lab2', { 'src/counter.v': `${counter}// Rui\n` }, { branch: 'rui', message: 'Rui' });
  assert.equal((await ok('git', { action: 'branch', project: 'lab2' })).text, 'lab2: on ana; 3 branch(es):\n  * ana\n  main\n  rui');
  assert.equal((await ok('git', { action: 'switch', project: 'lab2', branch: 'rui' })).text, 'Switched to rui: 1 file(s) changed.\n  src/counter.v');
  assert.equal(fs.readFileSync(path.join(ws, 'lab2', 'src', 'counter.v'), 'utf8'), `${counter}// Rui\n`);
  assert.equal((await ok('git', { action: 'switch', project: 'lab2', branch: 'ana' })).text, 'Switched to ana: 1 file(s) changed.\n  src/counter.v');
  const r = await ok('git', { action: 'merge', project: 'lab2', branch: 'rui' });
  assert.equal(r.text, 'Merged rui into ana: 1 file(s) changed.\n  src/counter.v\nsrc/counter.v: merged by its lines.');
  assert.equal(gh.filesAt('pmalo/lab2', 'ana')['src/counter.v'], `// Ana\n${counter}// Rui\n`);
  assert.equal(gh.commitOf('pmalo/lab2', gh.head('pmalo/lab2', 'ana')).parents.length, 2);
  assert.equal((await ok('git', { action: 'merge', project: 'lab2', branch: 'rui' })).text, 'Already up to date: ana has every commit of rui.');
});

test('#6982 the MCP\'s commit, new branch and merge through GitHub\'s API follow mcp.remotes, as its push does; the user\'s own unchanged', async () => {
  const cfg = path.join(process.env.SILINX_CONFIG_DIR, 'config.json'), before = fs.readFileSync(cfg, 'utf8');
  const allow = (...remotes) => fs.writeFileSync(cfg, JSON.stringify({ mcp: { remotes } }));
  const counter = fs.readFileSync(path.join(BLINKY, 'src', 'counter.v'), 'utf8');
  const refs = (repo) => Object.fromEntries(gh.repos.get(repo).refs);
  const writes = () => gh.requests.filter((r) => r.method && r.method !== 'GET').length;
  const refused = (repo, name = repo.split('/')[1]) => `'${name}' was cloned by the MCP server from ${repo}: the MCP pushes such a project only to a repository of mcp.remotes in config.json; add "${repo}" to mcp.remotes to let the MCP push this clone, or push it from the interface (File ▸ Git ▸ Push)`;
  const none = async (repo, args) => {
    const at = refs(repo), n = writes();
    await fails('git', { project: repo.split('/')[1], ...args }, refused(repo));
    assert.deepEqual([refs(repo), writes()], [at, n], `${args.action}: nothing written`);
  };
  assert.ok(gh.requests.some((r) => r.method === 'PATCH'), 'the stand-in records the methods');
  try {
    allow('pmalo/*');
    for (const n of ['lab5', 'lab6', 'lab7']) { gh.seed(`team/${n}`, filesOf(BLINKY)); await ok('git', { action: 'clone', url: `https://github.com/team/${n}` }); }
    // a commit
    await rewrite(ok, { project: 'lab5', path: 'src/counter.v', text: `// Ana\n${counter}` });
    await none('team/lab5', { action: 'commit', message: 'Ana' });
    // a new branch; the branches listed and switched to still
    await none('team/lab6', { action: 'branch', branch: 'ana' });
    assert.equal((await ok('git', { action: 'branch', project: 'lab6' })).text, 'lab6: on main; 1 branch(es):\n  * main');
    // a merge: of a branch only ahead (the project's moved forward), then of one that went its own way (a merge commit)
    gh.repos.get('team/lab7').refs.set('rui', gh.head('team/lab7'));
    gh.commitFiles('team/lab7', { 'src/counter.v': `${counter}// Rui\n` }, { branch: 'rui', message: 'Rui' });
    await none('team/lab7', { action: 'merge', branch: 'rui' });
    gh.commitFiles('team/lab7', { 'src/sevenseg.v': '// main\n' }, { message: 'Main' });
    assert.equal((await ok('git', { action: 'pull', project: 'lab7' })).text, 'Pulled into main: 1 file(s) changed.\n  src/sevenseg.v');
    await none('team/lab7', { action: 'merge', branch: 'rui' });
    // the interface's (the user's), and the MCP's once the repository is one of mcp.remotes
    assert.equal((await GH.gitCommit('lab5', 'Ana')).pushed, true);
    allow('team/lab6', 'team/lab7');
    await ok('git', { action: 'branch', project: 'lab6', branch: 'ana' });
    await ok('git', { action: 'merge', project: 'lab7', branch: 'rui' });
    assert.equal(gh.commitOf('team/lab7', gh.head('team/lab7')).parents.length, 2);
    // a project the interface cloned: not the MCP's
    allow();
    const { gitCloneChoosing } = await import('../server/git-clone.js');
    gh.seed('team/lab8', filesOf(BLINKY));
    await gitCloneChoosing({ url: 'https://github.com/team/lab8' });
    await rewrite(ok, { project: 'lab8', path: 'src/counter.v', text: `// Ana\n${counter}` });
    await ok('git', { action: 'commit', project: 'lab8', message: 'Ana' });
  } finally { fs.writeFileSync(cfg, before); }
});
