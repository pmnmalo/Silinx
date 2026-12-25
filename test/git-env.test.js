// #9913 regression: on Windows git does not open os.devNull (\\.\nul) as its configuration: every test that gave it failed at
// git init. The tests' own git (test/git-env.js) reads a file of its own; no test names os.devNull for git again.
// #10195 regression: git's maintenance, started in the background by a push or a commit, removed the loose objects a test's
// clone was copying: off in every test that writes git's configuration.
// #10549 regression: with GIT_DIR and GIT_WORK_TREE set, a test's git init and its commits went to the repository they name,
// the developer's own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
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

test('#10549 with GIT_DIR and the others set, a test\'s repository is its own: the one they name is left as it was', { timeout: 120000 }, () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-git-dir-'));
  try {
    // (the repository the variables name: another throwaway one, never this one)
    const named = path.join(tmp, 'named'), work = path.join(tmp, 'work'), git = (...args) => execFileSync('git', args, { cwd: named, stdio: 'pipe', encoding: 'utf8', env: gitEnv(tmp) });
    fs.mkdirSync(named); fs.mkdirSync(work);
    git('init', '--quiet', '-b', 'main');
    git('-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '--quiet', '--allow-empty', '-m', 'named');
    const state = () => [fs.readFileSync(path.join(named, '.git', 'config'), 'utf8'), git('for-each-ref'), git('status', '--porcelain')];
    const was = state(), dir = path.join(named, '.git');
    const env = { ...process.env, GIT_DIR: dir, GIT_WORK_TREE: work, GIT_INDEX_FILE: path.join(dir, 'index'), GIT_COMMON_DIR: dir };
    delete env.NODE_TEST_CONTEXT;   // (a run of its own, not a part of this one)
    // the test that did it, its first history scan
    const out = spawnSync(process.execPath, ['--test', '--test-name-pattern', '#3366', path.join(ROOT, 'test', 'private-data.test.js')], { cwd: work, encoding: 'utf8', env });
    assert.deepEqual(state(), was, 'the repository named is as it was');
    assert.equal(out.status, 0, out.stdout.slice(-2000));
    assert.match(out.stdout, /^(?:# |ℹ )pass [1-9]/m);
  } finally { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
});

test('#10549 every test that makes a repository takes git\'s variables out: it imports test/git-env.js', () => {
  const files = execFileSync('git', ['ls-files', '-z', '--', 'test', 'packages'], { cwd: ROOT, encoding: 'utf8' }).split('\0').filter(f => /(?:^|\/)test\/.*\.m?js$/.test(f) && fs.existsSync(path.join(ROOT, f)));
  // (a helper's call of git: sh(dir, 'init', …), git('init', …), git(dir, ['init', …]), execFileSync('git', ['init', …]); Silinx's own: gitInit(…),
  // gitClone(…), its MCP tool's { action: 'init' })
  const makes = files.map(f => [f, fs.readFileSync(path.join(ROOT, f), 'utf8')]).filter(([, s]) => /\b(?:sh|git)\((?:[^()'"]|path\.join\([^()]*\))*'init'|'git', \['init'|\bgit(?:Init|Clone)\(|action: '(?:init|clone)'/.test(s));
  assert.ok(makes.length >= 45, `${makes.length} files`);
  assert.deepEqual(makes.filter(([, s]) => !/^import .*['"](?:\.\.?\/)+git-env\.js['"]/m.test(s)).map(([f]) => f), []);
});
