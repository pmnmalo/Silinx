// The MCP server's tools of git (#3195, server/mcp-git.js) against a local bare repository (no network): git_clone (an
// untrusted project), git_status, git_commit, git_push, git_pull, git_log (a file as it was), git_init, their texts,
// a failure's message and hint as the console shows them; .git stays out of the file tools (#3035); git_checks (#3194).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { scratchEnv, ROOT } from './server-helpers.js';
import { unlabelled, noteN, NOTE as noteOf } from './mcp-label.js';
import { escRegExp } from '../core/escape.js';
import { rewrite } from './mcp-rewrite-helper.js';
import { gitAuthor } from './git-env.js';

let tmp, ws, bare;
const G = await import('../server/git.js');
const { handle } = await import('../server/mcp.js');
const sh = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const fails = async (name, args, message) => { const r = await call(name, args); assert.equal(r.isError, true); assert.equal(r.text, `${name}: ${message}`); };

before(async () => {
  tmp = fs.realpathSync(await scratchEnv('silinx-mcp-git-'));
  ws = process.env.SILINX_WORKSPACE;
  gitAuthor(tmp, { HOME: tmp });
  G.GIT_TESTING.localRemotes = true;
  bare = path.join(tmp, 'lab1.git');
  fs.mkdirSync(bare);
  sh(bare, 'init', '--quiet', '--bare');
  const seed = path.join(tmp, 'seed');
  fs.cpSync(path.join(ROOT, 'examples', 'blinky-fpga'), seed, { recursive: true });
  sh(seed, 'init', '--quiet');
  sh(seed, 'add', '-A');
  sh(seed, 'commit', '--quiet', '-m', 'Starter');
  sh(seed, 'push', '--quiet', bare, 'HEAD:main');
});
after(() => { G.GIT_TESTING.localRemotes = false; fs.rmSync(tmp, { recursive: true, force: true }); });

test('git_clone, git_status, git_commit, git_push, git_pull, git_log: a Classroom assignment opened, changed, committed and submitted', async () => {
  const c = await ok('git', { action: 'clone', url: bare, name: 'lab1' });
  assert.equal(c.text, 'Project \'lab1\' opened from the GitHub repository local/lab1. It is untrusted, as every project from outside: AMD Vivado, Intel Quartus Prime and programming a board or a PROM wait until the user trusts it in the interface (Trust Project); the Silinx toolchain runs.');
  assert.deepEqual(c.data, { project: 'lab1', url: bare, repository: 'local/lab1', warnings: [], trusted: false });
  assert.equal((await ok('project_info', { project: 'lab1' })).data.top, 'top');
  assert.equal((await ok('git', { action: 'status', project: 'lab1' })).text, 'lab1: main, 0 commit(s) ahead of and 0 behind origin/main (GitHub: local/lab1); no change since the last commit.');
  await fails('git', { action: 'commit', project: 'lab1', message: 'x' }, 'nothing to commit: the project has no change since the last commit');
  await ok('write_file', { project: 'lab1', path: 'basys2/src/extra.v', text: 'module extra; endmodule\n' });
  assert.equal((await ok('git', { action: 'status', project: 'lab1' })).text, 'lab1: main, 0 commit(s) ahead of and 0 behind origin/main (GitHub: local/lab1); 2 change(s):\n  basys2/src/extra.v (new)\n  silinx.json (changed)');
  const m = await ok('git', { action: 'commit', project: 'lab1', message: 'Lab 1 done' });
  assert.equal(m.text, `Committed ${m.data.commit.slice(0, 7)} on main: 3 file(s).\n  .gitignore (new)\n  basys2/src/extra.v (new)\n  silinx.json (changed)`);
  assert.equal((await ok('project_info', { project: 'lab1' })).data.lastBackup, null);
  // (#6982: a project the MCP cloned pushed only to a repository of mcp.remotes: the clone's named, what to add said)
  const cfg = path.join(process.env.SILINX_CONFIG_DIR, 'config.json');
  await fails('git', { action: 'push', project: 'lab1' }, '\'lab1\' was cloned by the MCP server from local/lab1: the MCP pushes such a project only to a repository of mcp.remotes in config.json; add "local/lab1" to mcp.remotes to let the MCP push this clone, or push it from the interface (File ▸ Git ▸ Push)');
  fs.writeFileSync(cfg, JSON.stringify({ mcp: { remotes: ['local/lab1'] } }));
  assert.equal((await ok('git', { action: 'push', project: 'lab1' })).text, 'Pushed main to local/lab1.');
  // (the push: the project's back-up on GitHub, project_info's last back-up, #4971)
  const pushed = (await ok('project_info', { project: 'lab1' })).data.lastBackup;
  assert.equal(pushed.how, 'github');
  assert.ok(Math.abs(Date.parse(pushed.at) - Date.now()) < 60000, pushed.at);
  assert.equal((await ok('git', { action: 'push', project: 'lab1' })).text, 'Nothing to push: local/lab1 has every commit of main.');
  const upToDate = await ok('git', { action: 'pull', project: 'lab1' });
  assert.deepEqual([upToDate.text, upToDate.data.untrusted], ['Already up to date: main has every commit of GitHub\'s.', undefined]);
  const log = await ok('git', { action: 'log', project: 'lab1' });
  const [last, first] = log.data.commits;
  assert.equal(log.text.split('\n')[0], `${last.commit.slice(0, 7)} ${last.date} Ana Aluna: Lab 1 done (.gitignore, basys2/src/extra.v, silinx.json)`);
  assert.equal(first.message, 'Starter');
  // (each with the commit before, its first parent, #9812: git diff's from)
  assert.deepEqual([last.parent, first.parent], [first.commit, null]);
  assert.match((await ok('git', { action: 'diff', project: 'lab1', path: 'basys2/src/extra.v', from: last.parent, to: last.commit })).text, /\+module extra; endmodule/);
  const was = await ok('git', { action: 'log', project: 'lab1', commit: last.commit, path: 'basys2/src/extra.v' });
  assert.deepEqual([was.text, was.data.path], ['module extra; endmodule\n', 'basys2/src/extra.v']);
  await fails('git', { action: 'log', project: 'lab1', commit: last.commit }, 'give both commit and path: a file as it was in a commit');
  await fails('git', { action: 'log', project: 'lab1', commit: first.commit, path: 'basys2/src/extra.v' }, `no file 'basys2/src/extra.v' in the commit ${first.commit.slice(0, 7)}`);
  // a pull's files pass the import gate (#3359): a tool's output, another spelling of silinx.json out of the folder, a
  // WARNING each; a hidden file, left out by the clone's sparse checkout, says nothing
  const other = path.join(tmp, 'other');
  sh(tmp, 'clone', '--quiet', bare, other);
  for (const [f, t] of [['build/top.bit', 'bits'], ['basys2/src/SILINX.JSON', '{}\n'], ['basys2/src/more.v', 'module more; endmodule\n'], ['.envrc', 'export X=1\n']]) {
    fs.mkdirSync(path.dirname(path.join(other, f)), { recursive: true });
    fs.writeFileSync(path.join(other, f), t);
  }
  sh(other, 'add', '-A', '-f'); sh(other, 'commit', '--quiet', '-m', 'Theirs'); sh(other, 'push', '--quiet');
  const p = await ok('git', { action: 'pull', project: 'lab1' });
  assert.equal(p.text, 'Pulled into main: 1 file(s) changed.\n  basys2/src/more.v\nWARNING: basys2/src/SILINX.JSON: not pulled into the project: another spelling of silinx.json, the project\'s description (\'SILINX.JSON\')\nWARNING: build/top.bit: not pulled into the project: a tool\'s output, made again from the sources');
  // (the pulled files' names and the warnings, which name them: labelled, #4174)
  assert.equal(p.data.untrusted.content, 'the pulled files\' names and the warnings, which name them');
  assert.deepEqual(['build', 'basys2/src/SILINX.JSON', '.envrc'].filter(f => fs.existsSync(path.join(ws, 'lab1', f))), []);
  assert.equal((await ok('git', { action: 'status', project: 'lab1' })).text, 'lab1: main, 0 commit(s) ahead of and 0 behind origin/main (GitHub: local/lab1); no change since the last commit.');
  // .git stays out of the file tools (#3035)
  await fails('read_file', { project: 'lab1', path: '.git/config' }, '\'.git/config\': a hidden file or folder cannot be read');
  await fails('write_file', { project: 'lab1', path: '.git/hooks/pre-commit', text: 'x' }, '\'.git/hooks/pre-commit\': a hidden file or folder cannot be written');
  fs.rmSync(cfg, { force: true });
});

test('git_init and the failures: their message and hint; a URL that is not GitHub\'s; a pull that conflicts', async () => {
  await ok('new_project_from_example', { name: 'mine', example: 'gates-fpga' });
  assert.equal((await ok('git', { action: 'status', project: 'mine' })).text, '\'mine\' is not in a git repository (git init makes one).');
  await fails('git', { action: 'commit', project: 'mine', message: 'x' }, 'the project \'mine\' is not in a git repository\nHint: Store Project in a GitHub Repository… puts it in one, or Open from GitHub Repository… opens a project from GitHub.');
  assert.equal((await ok('git', { action: 'init', project: 'mine' })).text, 'Repository made for \'mine\'; .gitignore written.');
  // (no remote: said, its data's remote null; the Collaboration tab's, #4215)
  const st = await ok('git', { action: 'status', project: 'mine' });
  assert.match(st.text, /^mine: main, not pushed yet \(no GitHub repository\); \d+ change\(s\):/);
  assert.equal(st.data.remote, null);
  await fails('git', { action: 'push', project: 'mine' }, 'the repository has no remote (origin)\nHint: Store Project in a GitHub Repository… with the repository\'s address sets it.');
  G.GIT_TESTING.localRemotes = false;
  try {
    await fails('git', { action: 'clone', url: 'https://gitlab.com/a/b' }, 'not a GitHub repository\'s address: https://gitlab.com/a/b\nHint: Give the repository\'s address on GitHub: https://github.com/owner/repository, or git@github.com:owner/repository.git.');
    await fails('git', { action: 'init', project: 'mine', remote: 'http://github.com/a/b' }, 'not a GitHub repository\'s address: http://github.com/a/b\nHint: Give the repository\'s address on GitHub: https://github.com/owner/repository, or git@github.com:owner/repository.git.');
  } finally { G.GIT_TESTING.localRemotes = true; }
  // a conflict: another author changed the same line
  const theirs = path.join(tmp, 'theirs');
  sh(tmp, 'clone', '--quiet', bare, theirs);
  fs.writeFileSync(path.join(theirs, 'basys2/src', 'extra.v'), 'module extra(); endmodule\n');
  sh(theirs, 'commit', '--quiet', '-am', 'Theirs'); sh(theirs, 'push', '--quiet');
  await ok('write_file', { project: 'lab1', path: 'basys2/src/extra.v', text: 'module extra (); endmodule\n' });
  await ok('git', { action: 'commit', project: 'lab1', message: 'Mine' });
  // (a clone of the MCP's: its repository in mcp.remotes, #6982)
  const cfg = path.join(process.env.SILINX_CONFIG_DIR, 'config.json');
  fs.writeFileSync(cfg, JSON.stringify({ mcp: { remotes: ['local/*'] } }));
  await fails('git', { action: 'push', project: 'lab1' }, 'git push: rejected by GitHub (fetch first)\nHint: GitHub has commits that this project does not: Pull first, then Push again.');
  fs.rmSync(cfg, { force: true });
  // (changed again and not committed: the file named, #11357)
  await ok('write_file', { project: 'lab1', path: 'basys2/src/extra.v', text: '// not committed\n' });
  await fails('git', { action: 'pull', project: 'lab1' }, 'git pull: Your local changes to the following files would be overwritten by merge: basys2/src/extra.v\nHint: Commit your changes first, then Pull.');
  await ok('write_file', { project: 'lab1', path: 'basys2/src/extra.v', text: 'module extra (); endmodule\n' });
  await fails('git', { action: 'pull', project: 'lab1' }, 'git pull: a conflict in basys2/src/extra.v: nothing was pulled, the project\'s files are as they were\n  basys2/src/extra.v: h1 (line 1): mine "module extra (); endmodule", theirs "module extra(); endmodule"\nHint: The same lines of a file changed here and on GitHub: choose mine, theirs or both for each conflict, or write its lines, then Pull again.');
  assert.equal(fs.readFileSync(path.join(ws, 'lab1', 'basys2/src', 'extra.v'), 'utf8'), 'module extra (); endmodule\n');
  await fails('git', { action: 'status', project: 'nope' }, 'no project \'nope\' in the workspace');
  process.env.SILINX_GIT = 'off';
  try { await fails('git', { action: 'status', project: 'lab1' }, 'git is turned off on this server (SILINX_GIT=off)'); } finally { delete process.env.SILINX_GIT; }
});

// a merge left in conflict by git itself (outside Silinx): git_status lists the conflicts first and counts them, as
// Changes… does (#4581); its data keeps git's order
test('#4581 git_status: the files in conflict first and counted, as Changes… lists them', async () => {
  await ok('new_project_from_example', { name: 'clash', example: 'gates-fpga' });
  await ok('git', { action: 'init', project: 'clash' });
  const dir = path.join(ws, 'clash'), vhd = path.join(dir, 'basys2/src', 'gates.vhd');
  const text = fs.readFileSync(vhd, 'utf8');
  sh(dir, 'add', '-A'); sh(dir, 'commit', '--quiet', '-m', 'First');
  sh(dir, 'checkout', '--quiet', '-b', 'other');
  fs.writeFileSync(vhd, `-- theirs\n${text}`); sh(dir, 'commit', '--quiet', '-am', 'Theirs');
  sh(dir, 'checkout', '--quiet', 'main');
  fs.writeFileSync(vhd, `-- mine\n${text}`); sh(dir, 'commit', '--quiet', '-am', 'Mine');
  assert.throws(() => sh(dir, 'merge', '--quiet', 'other'));
  fs.writeFileSync(path.join(dir, 'basys2/src', 'a_new.v'), 'module a_new; endmodule\n');
  const st = await ok('git', { action: 'status', project: 'clash' });
  assert.equal(st.text, 'clash: main, not pushed yet (no GitHub repository); 2 change(s), 1 in conflict:\n  basys2/src/gates.vhd (in conflict)\n  basys2/src/a_new.v (new)');
  assert.deepEqual(st.data.files, [{ path: 'basys2/src/a_new.v', state: 'new' }, { path: 'basys2/src/gates.vhd', state: 'conflict' }]);
  // (none in conflict: no count)
  sh(dir, 'merge', '--abort');
  assert.equal((await ok('git', { action: 'status', project: 'clash' })).text, 'clash: main, not pushed yet (no GitHub repository); 1 change(s):\n  basys2/src/a_new.v (new)');
});

test('#3363 git_init sets only a remote the user\'s settings name (mcp.remotes); a clone\'s and a file\'s text labelled untrusted', async () => {
  const cfg = path.join(process.env.SILINX_CONFIG_DIR, 'config.json');
  const remote = path.join(tmp, 'Theirs9.git');
  fs.mkdirSync(remote);
  sh(remote, 'init', '--quiet', '--bare');
  const NOT = 'remote: local/Theirs9 is not among the repositories the user lets the MCP server set (mcp.remotes in config.json: "owner/repo" or "owner/*"); the user sets another in the interface (File ▸ Git ▸ Store Project in a GitHub Repository…)';
  await ok('new_project_from_example', { name: 'out', example: 'gates-fpga' });
  try {
    // no setting: refused, nothing made
    await fails('git', { action: 'init', project: 'out', remote }, NOT);
    assert.equal((await ok('git', { action: 'status', project: 'out' })).text, '\'out\' is not in a git repository (git init makes one).');
    // another repository named: refused; an owner's or the repository (any case): set
    fs.writeFileSync(cfg, JSON.stringify({ mcp: { remotes: ['local/lab1', 'bad entry', 7] } }));
    await fails('git', { action: 'init', project: 'out', remote }, NOT);
    fs.writeFileSync(cfg, JSON.stringify({ mcp: { remotes: ['LOCAL/theirs9'] } }));
    assert.equal((await ok('git', { action: 'init', project: 'out', remote })).text, `Repository made for 'out', its remote ${remote}; .gitignore written.`);
    // (a project without a remote set by the user: none for git_push)
    fs.writeFileSync(cfg, JSON.stringify({ mcp: { remotes: ['local/*'] } }));
    await ok('new_project_from_example', { name: 'out2', example: 'gates-fpga' });
    assert.match((await ok('git', { action: 'init', project: 'out2', remote: path.join(tmp, 'lab1.git') })).text, /^Repository made for 'out2', its remote /);
    // (a setting of config.json only: the page cannot change it)
    const T = await import('../server/toolchain.js');
    assert.ok(T.FILE_ONLY.includes('mcp'));
    await assert.rejects(T.saveConfig({ mcp: { remotes: ['someone/*'] } }, { fromApi: true }), { status: 403, message: `mcp can only be set in ${cfg}` });
    assert.deepEqual(T.mcpRemotes(), ['local/*']);
  } finally { fs.rmSync(cfg, { force: true }); }
  // what the tools give of a project's or a remote's text: labelled, after the text and in the structured content
  const raw = async (name, args) => (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  const note = noteOf;   // (#4738: its nonce as 'N')
  const log = await raw('git', { action: 'log', project: 'lab1' });
  assert.deepEqual([noteN(log.content[1].text), log.content.length, unlabelled(log.structuredContent).untrusted], [note('the commits\' messages and authors'), 2, { content: 'the commits\' messages and authors', nonce: 'N', note: note('the commits\' messages and authors') }]);
  const file = await raw('read_file', { project: 'lab1', path: 'basys2/src/extra.v' });
  assert.deepEqual([file.content[0].text, noteN(file.content[1].text), file.structuredContent.untrusted.content], ['module extra (); endmodule\n', note('the file basys2/src/extra.v'), 'the file basys2/src/extra.v']);
  await ok('write_file', { project: 'lab1', path: 'basys2/src/extra.v', text: 'module extra (); endmodule\n// changed\n' });
  const diff = await raw('git', { action: 'diff', project: 'lab1', path: 'basys2/src/extra.v' });
  assert.equal(noteN(diff.content[1].text), note('the changes of basys2/src/extra.v'));
  // (the files' and the branches' names, a clone's: labelled, #4174)
  const status = await raw('git', { action: 'status', project: 'lab1' });
  assert.match(status.content[0].text, /src\/extra\.v/);
  assert.equal(noteN(status.content[1].text), note('the files\' and the branches\' names, the repository\'s'));
});

test('#3194 #4237 git_checks: what GitHub said of the branch\'s upstream (a Classroom assignment\'s verdicts); no remote, nothing pushed; a fine-grained token', async () => {
  const { fakeGitHub } = await import('./fake-github.mjs');
  const GH = await import('../server/git-github.js');
  await ok('new_project_from_example', { name: 'chk', example: 'gates-fpga' });
  await ok('git', { action: 'init', project: 'chk' });
  await fails('git', { action: 'checks', project: 'chk' }, 'the repository has no remote (origin)\nHint: Store Project in a GitHub Repository… with the repository\'s address sets it.');
  const bare2 = path.join(tmp, 'chk.git');
  fs.mkdirSync(bare2);
  sh(bare2, 'init', '--quiet', '--bare');
  sh(path.join(ws, 'chk'), 'remote', 'add', 'origin', bare2);
  await fails('git', { action: 'checks', project: 'chk' }, 'nothing pushed to GitHub yet: the branch has no upstream\nHint: Push first: GitHub then runs the repository\'s workflows on the commit.');
  // (a clone: its upstream the assignment's commit, whose workflow ran the visible tests)
  const bare3 = path.join(tmp, 'lab2.git');
  fs.mkdirSync(bare3);
  sh(bare3, 'init', '--quiet', '--bare');
  sh(path.join(tmp, 'seed'), 'push', '--quiet', bare3, 'HEAD:main');
  await ok('git', { action: 'clone', url: bare3, name: 'lab2' });
  const sha = sh(bare3, 'rev-parse', 'main').trim();
  const gh = fakeGitHub();
  gh.seed('local/lab2');
  GH.GITHUB_TESTING.fetch = gh.fetch;
  try {
    const none = await ok('git', { action: 'checks', project: 'lab2' });
    assert.deepEqual([none.text, none.data.state], [`No check on GitHub for commit ${sha.slice(0, 7)}: the repository has no workflow, or it has not started yet.`, 'none']);
    gh.setChecks('local/lab2', sha, [{ name: 'grade', status: 'completed', conclusion: 'failure', annotations: [
      { level: 'failure', title: 'Silinx: counter4', message: '10 / 40 points, Wrong Answer' },
      { level: 'notice', title: 'Silinx: impl', message: 'AC Accepted, 10 / 10' }] }]);
    const r = await call('git', { action: 'checks', project: 'lab2' });
    assert.equal(r.isError, false, r.text);
    assert.equal(r.text, [`ERROR: grade: failure (commit ${sha.slice(0, 7)}): https://github.com/local/lab2/runs/1001`,
      'ERROR:   Silinx: counter4: 10 / 40 points, Wrong Answer', '  Silinx: impl: AC Accepted, 10 / 10'].join('\n'));
    assert.deepEqual([r.data.project, r.data.remote, r.data.commit, r.data.conclusion, r.data.untrusted.content], ['lab2', 'local/lab2', sha, 'failure', 'the checks\' names, titles and annotations, which the repository\'s workflows wrote']);
    // (no token in this environment: none sent)
    assert.ok(gh.requests.every(q => !q.headers.authorization));
    // (#4237) a fine-grained GH_TOKEN: GitHub's Checks refused, the workflow's jobs instead; neither readable: the permissions named
    gh.fineGrained({ actions: true, statuses: true });
    gh.setRuns('local/lab2', sha, [{ name: 'Classroom', status: 'completed', conclusion: 'failure', jobs: [{ name: 'grade', status: 'completed', conclusion: 'failure' }] }]);
    const fine = await call('git', { action: 'checks', project: 'lab2' });
    assert.equal(fine.isError, false, fine.text);
    assert.equal(fine.text, ['This token cannot read GitHub\'s Checks (a fine-grained personal access token has no such permission): the workflows\' jobs and the commit\'s statuses instead, without the tests\' verdicts (their annotations).', `ERROR: grade: failure (commit ${sha.slice(0, 7)}): https://github.com/local/lab2/actions/runs/1002/job/100200`].join('\n'));
    assert.deepEqual([fine.data.via, fine.data.unread, fine.data.conclusion], ['actions', [], 'failure']);
    gh.fineGrained({});
    await fails('git', { action: 'checks', project: 'lab2' }, 'GitHub refused this token the commit\'s checks: a fine-grained personal access token needs Actions: read and Commit statuses: read on local/lab2\nHint: Edit the token on GitHub (Settings ▸ Developer settings ▸ Fine-grained tokens) and add those two repository permissions. The tests\' verdicts (GitHub\'s Checks) need a classic token or Sign in with GitHub….');
  } finally { GH.GITHUB_TESTING.fetch = null; }
});

test('#6982 a project the MCP cloned: pushed by the MCP only to a repository of mcp.remotes, also once trusted or renamed; the interface\'s clone and push unchanged', async () => {
  const cfg = path.join(process.env.SILINX_CONFIG_DIR, 'config.json');
  const P = await import('../server/projects.js');
  const own = path.join(tmp, 'lab9.git'), other = path.join(tmp, 'Other7.git');
  for (const b of [own, other]) { fs.mkdirSync(b); sh(b, 'init', '--quiet', '--bare'); }
  sh(path.join(tmp, 'seed'), 'push', '--quiet', own, 'HEAD:main');
  const commit = async (name, write = args => ok('write_file', args)) => { await write({ project: name, path: 'basys2/src/x.v', text: `module x; // ${Date.now()}\nendmodule\n` }); await ok('git', { action: 'commit', project: name, message: 'x' }); };
  const refused = (name, from, reaches = null) => `'${name}' was cloned by the MCP server from ${from}${reaches ? `; its push now reaches ${reaches}` : ''}: the MCP pushes such a project only to a repository of mcp.remotes in config.json; add "${reaches || from}" to mcp.remotes to let the MCP push this clone, or push it from the interface (File ▸ Git ▸ Push)`;
  try {
    await ok('git', { action: 'clone', url: own, name: 'lab9' });
    await commit('lab9');
    await fails('git', { action: 'push', project: 'lab9' }, refused('lab9', 'local/lab9'));
    // (an owner's: its repositories)
    fs.writeFileSync(cfg, JSON.stringify({ mcp: { remotes: ['local/*'] } }));
    assert.match((await ok('git', { action: 'push', project: 'lab9' })).text, /^Pushed main to local\/lab9\.$/);
    // (a push URL added, or the remote changed: each repository the push reaches)
    fs.writeFileSync(cfg, JSON.stringify({ mcp: { remotes: ['local/lab9'] } }));
    const dir = P.projectDir('lab9');
    sh(dir, 'remote', 'set-url', '--add', '--push', 'origin', other);
    await fails('git', { action: 'push', project: 'lab9' }, refused('lab9', 'local/lab9', 'local/Other7'));
    sh(dir, 'remote', 'set-url', '--delete', '--push', 'origin', escRegExp(other));
    sh(dir, 'remote', 'set-url', 'origin', other);
    await fails('git', { action: 'push', project: 'lab9' }, refused('lab9', 'local/lab9', 'local/Other7'));
    sh(dir, 'remote', 'set-url', 'origin', own);
    // (trusted by the user, renamed: still a clone of the MCP's)
    fs.rmSync(cfg, { force: true });
    await P.trustProject('lab9');
    await fails('git', { action: 'push', project: 'lab9' }, refused('lab9', 'local/lab9'));
    const { renameProjectChecked } = await import('../server/project-rename.js');
    await renameProjectChecked('lab9', 'lab9b');
    await fails('git', { action: 'push', project: 'lab9b' }, refused('lab9b', 'local/lab9'));
    // (the interface's Push: the user's, unchanged)
    await commit('lab9b', args => rewrite(ok, args));   // (renamed by the interface: read again)
    assert.equal((await G.gitPush('lab9b')).pushed, true);
    // (deleted, then cloned again by the interface: no clone of the MCP's)
    const { deleteProjectChecked } = await import('../server/project-delete.js');
    await deleteProjectChecked('lab9b');
    const { gitCloneChoosing } = await import('../server/git-clone.js');
    await gitCloneChoosing({ url: own, name: 'lab9b' });
    await commit('lab9b');
    assert.match((await ok('git', { action: 'push', project: 'lab9b' })).text, /^Pushed main to local\/lab9\.$/);
    // (the record kept out of the workspace, in Silinx's configuration folder)
    assert.ok(fs.existsSync(path.join(process.env.SILINX_CONFIG_DIR, 'mcp-clones')));
  } finally { fs.rmSync(cfg, { force: true }); }
});

test('#6982 the system\'s git: a clone\'s commit, new branch and merge stay on this computer, whatever mcp.remotes says', async () => {
  const own = path.join(tmp, 'lab16.git');
  fs.mkdirSync(own);
  sh(own, 'init', '--quiet', '--bare');
  sh(path.join(tmp, 'seed'), 'push', '--quiet', own, 'HEAD:main');
  const refs = () => sh(own, 'for-each-ref'), at = refs();
  await ok('git', { action: 'clone', url: own, name: 'lab16' });
  await ok('git', { action: 'branch', project: 'lab16', branch: 'ana' });
  await ok('write_file', { project: 'lab16', path: 'basys2/src/x.v', text: 'module x; endmodule\n' });
  await ok('git', { action: 'commit', project: 'lab16', message: 'x' });
  await ok('git', { action: 'switch', project: 'lab16', branch: 'main' });
  await ok('git', { action: 'merge', project: 'lab16', branch: 'ana' });
  assert.equal(refs(), at, 'nothing sent');
});

test('#8714 regression: a clone of the MCP\'s whose record cannot be written is removed and the clone refused, never left to push anywhere', async () => {
  const P = await import('../server/projects.js');
  const own = path.join(tmp, 'lab14.git');
  fs.mkdirSync(own);
  sh(own, 'init', '--quiet', '--bare');
  sh(path.join(tmp, 'seed'), 'push', '--quiet', own, 'HEAD:main');
  // (the records' folder a file: the record cannot be written)
  const records = path.join(process.env.SILINX_CONFIG_DIR, 'mcp-clones'), kept = `${records}.kept`;
  if (fs.existsSync(records)) fs.renameSync(records, kept);
  fs.writeFileSync(records, '');
  try {
    await fails('git', { action: 'clone', url: own, name: 'lab14' }, 'the clone of local/lab14 was removed: Silinx could not record it as the MCP server\'s (EEXIST), and git_push limits only a clone it records to mcp.remotes\nHint: Check that Silinx\'s configuration folder can be written, then clone again.');
    assert.equal(fs.existsSync(P.projectDir('lab14')), false, 'no project left');
  } finally {
    fs.rmSync(records, { force: true });
    if (fs.existsSync(kept)) fs.renameSync(kept, records);
  }
  // (the folder writable again: cloned and recorded)
  await ok('git', { action: 'clone', url: own, name: 'lab14' });
  const { mcpCloneOf } = await import('../server/mcp-clones.js');
  assert.equal(await mcpCloneOf('lab14'), 'local/lab14');
});
