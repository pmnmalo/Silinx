// #9913 regression: on Windows git does not open os.devNull (\\.\nul) as its configuration: every test that gave it failed at
// git init. The tests' own git (test/git-env.js) reads a file of its own; no test names os.devNull for git again.
// #10195 regression: git's maintenance, started in the background by a push or a commit, removed the loose objects a test's
// clone was copying: off in every test that writes git's configuration.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { gitAuthor, gitEnv } from './git-env.js';
import { ROOT } from './server-helpers.js';

test('#9913 the tests\' git: a global configuration with nothing of the computer\'s, a real file, and a repository made with it', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-git-env-'));
  try {
    const env = gitEnv(tmp), git = (...args) => execFileSync('git', args, { cwd: tmp, stdio: 'pipe', encoding: 'utf8', env });
    assert.ok(fs.statSync(env.GIT_CONFIG_GLOBAL).isFile());
    assert.equal(git('config', '--global', '--list').trim(), 'maintenance.auto=false');
    git('init', '--quiet');
    assert.ok(fs.existsSync(path.join(tmp, '.git')));
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('#9913 no test gives git os.devNull as its configuration', () => {
  const files = execFileSync('git', ['ls-files', '-z', '--', 'test', 'scripts'], { cwd: ROOT, encoding: 'utf8' }).split('\0').filter(f => /\.m?js$/.test(f) && fs.existsSync(path.join(ROOT, f)));
  assert.ok(files.length > 500, `${files.length} files`);
  const bad = files.filter(f => /GIT_CONFIG_(?:GLOBAL|SYSTEM)['"]?\s*[:=]\s*(?:os\.)?devNull/.test(fs.readFileSync(path.join(ROOT, f), 'utf8')));
  assert.deepEqual(bad, [], 'a file of the test\'s own instead: gitEnv (test/git-env.js)');
});

// a commit pushed to a bare repository in `dir`, by the git of `env` -> what git started (GIT_TRACE), its maintenance's lines
function maintenanceOf(dir, env) {
  const trace = path.join(dir, 'trace.txt'), work = path.join(dir, 'work');
  const git = (cwd, ...args) => execFileSync('git', args, { cwd, stdio: 'pipe', env: { ...env, GIT_TRACE: trace } });
  fs.mkdirSync(work, { recursive: true });
  git(dir, 'init', '--quiet', '--bare', 'bare.git');
  git(work, 'init', '--quiet');
  fs.writeFileSync(path.join(work, 'a.txt'), 'a\n');
  git(work, 'add', 'a.txt');
  git(work, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '--quiet', '-m', 'a');
  git(work, 'push', '--quiet', '../bare.git', 'HEAD:main');
  const lines = fs.readFileSync(trace, 'utf8').split('\n');
  assert.ok(lines.some(l => /receive-pack/.test(l)), 'the push traced, the repository it goes to included');
  return lines.filter(l => /run_command:.*\b(maintenance run|gc --auto)\b/.test(l));
}

test('#10195 no maintenance in the background of the tests\' commits and pushes, which git does start with no such configuration', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-git-maintenance-')), was = { ...process.env };
  try {
    const dir = name => { const d = path.join(tmp, name); fs.mkdirSync(d); return d; };
    const plain = path.join(tmp, 'plain');
    fs.writeFileSync(plain, '');
    assert.ok(maintenanceOf(dir('a'), { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: plain }).length >= 2, 'the commit\'s and the push\'s');
    assert.deepEqual(maintenanceOf(dir('b'), gitEnv(tmp)), []);
    gitAuthor(tmp, { SILINX_TEST_MORE: 'x' });
    assert.equal(process.env.SILINX_TEST_MORE, 'x');
    assert.deepEqual(maintenanceOf(dir('c'), process.env), []);
  } finally {
    for (const k of ['GIT_CONFIG_GLOBAL', 'GIT_CONFIG_NOSYSTEM', 'SILINX_TEST_MORE']) if (was[k] === undefined) delete process.env[k]; else process.env[k] = was[k];
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

test('#10195 a test that clones or pushes a repository of its own has git\'s maintenance off', () => {
  const files = execFileSync('git', ['ls-files', '-z', '--', 'test'], { cwd: ROOT, encoding: 'utf8' }).split('\0').filter(f => /\.m?js$/.test(f) && !/^test\/git-env/.test(f) && fs.existsSync(path.join(ROOT, f)));
  const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
  assert.deepEqual(files.filter(f => /GIT_CONFIG_GLOBAL['"]?\s*:\s*path\.join/.test(read(f))), [], 'a configuration of its own: gitAuthor or gitEnv (test/git-env.js) instead');
  // (a helper's call of git: sh(dir, 'push', …), git('clone', …), execFileSync('git', ['clone', …]))
  const uses = files.filter(f => /\b(?:sh|git)\((?:[^()'"]*,\s*)?'(?:clone|push)'|'git', \['(?:clone|push)'/.test(read(f)));
  assert.ok(uses.length >= 20, `${uses.length} files`);
  assert.deepEqual(uses.filter(f => !/\bgit(?:Author|Env)\(|maintenance\.auto=false/.test(read(f))), []);
});
