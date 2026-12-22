// No build's channel nor release switch left in the sources (#9159: a release carries every feature, test/release-features.test.js):
// core/, web/, server/, scripts/ and bin/ scanned, by every pull request (REPO_WIDE, #9527).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.join(import.meta.dirname, '..');

test('#9159 no build\'s channel nor release switch left in the code: core/build-channel.js, SYSTEMS_IN_RELEASE, systemsOn, SILINX_CHANNEL', () => {
  for (const f of ['core/build-channel.js', 'server/build-channel.js', 'web/build-channel.js']) assert.equal(fs.existsSync(path.join(ROOT, f)), false, f);
  const files = execFileSync('git', ['ls-files', 'core', 'web', 'server', 'scripts', 'bin'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter((f) => /\.(m?js|html)$/.test(f));
  const found = files.filter((f) => fs.existsSync(path.join(ROOT, f)) && /SYSTEMS_IN_RELEASE|systemsOn|SILINX_CHANNEL|buildChannel|build-channel\.js/.test(fs.readFileSync(path.join(ROOT, f), 'utf8')));
  assert.deepEqual(found, []);
});
