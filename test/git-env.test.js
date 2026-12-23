// #9913 regression: on Windows git does not open os.devNull (\\.\nul) as its configuration: every test that gave it failed at
// git init. The tests' own git (test/git-env.js) reads an empty file; no test names os.devNull for git again.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { gitEnv } from './git-env.js';
import { ROOT } from './server-helpers.js';

test('#9913 the tests\' git: an empty global configuration, a real file, and a repository made with it', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-git-env-'));
  try {
    const env = gitEnv(tmp), git = (...args) => execFileSync('git', args, { cwd: tmp, stdio: 'pipe', encoding: 'utf8', env });
    assert.ok(fs.statSync(env.GIT_CONFIG_GLOBAL).isFile());
    assert.equal(git('config', '--global', '--list'), '');
    git('init', '--quiet');
    assert.ok(fs.existsSync(path.join(tmp, '.git')));
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('#9913 no test gives git os.devNull as its configuration', () => {
  const files = execFileSync('git', ['ls-files', '-z', '--', 'test', 'scripts'], { cwd: ROOT, encoding: 'utf8' }).split('\0').filter(f => /\.m?js$/.test(f) && fs.existsSync(path.join(ROOT, f)));
  assert.ok(files.length > 500, `${files.length} files`);
  const bad = files.filter(f => /GIT_CONFIG_(?:GLOBAL|SYSTEM)['"]?\s*[:=]\s*(?:os\.)?devNull/.test(fs.readFileSync(path.join(ROOT, f), 'utf8')));
  assert.deepEqual(bad, [], 'an empty file of the test\'s own instead: gitEnv (test/git-env.js)');
});
