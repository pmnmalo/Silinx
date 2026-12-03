// @silinx/msp430-gcc's build and npm publishing (#6648): .github/workflows/silinx-msp430-gcc.yml. On a pull request that
// changes the package's build or driver (or the workflow): the build, its oracle against TI's native toolchain and the
// package's tests, no publishing. On the package's own tag silinx-msp430-gcc-v*: the same, the tagged commit on main and its
// version the tag's with its changelog, then npm's trusted publishing with provenance, the OIDC token the publish job's only
// (#2644), npm pinned by its tarball's integrity as silinx-pic24-release.yml pins it (#3049), the actions pinned by their
// commits as there. And the build script declares its pinned sources (#5649: scripts/check-pins.mjs reads them).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { jobsOf, jobPermissions } from './workflows-lib.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const yml = read('.github/workflows/silinx-msp430-gcc.yml');
const pic = read('.github/workflows/silinx-pic24-release.yml');

test('#6648 silinx-msp430-gcc: built on its pull requests, published from its tag only, no token', () => {
  assert.match(yml, /\non:\n {2}pull_request:\n {4}paths: \[packages\/silinx-msp430-gcc\/build\/\*\*, packages\/silinx-msp430-gcc\/src\/\*\*, \.github\/workflows\/silinx-msp430-gcc\.yml\]\n {2}push:\n {4}tags: \['silinx-msp430-gcc-v\*'\]\n {2}workflow_dispatch: +#[^\n]*\npermissions:\n {2}contents: read\n/);
  const jobs = jobsOf(yml);
  assert.deepEqual(Object.keys(jobs), ['build', 'publish']);
  assert.deepEqual(jobPermissions(yml, jobs.build), { contents: 'read' });
  assert.deepEqual(jobPermissions(yml, jobs.publish), { 'id-token': 'write' });
  assert.match(jobs.publish, /\n {4}if: startsWith\(github\.ref, 'refs\/tags\/silinx-msp430-gcc-v'\)\n/);
  for (const step of ['packages/silinx-msp430-gcc/build/build.sh "$RUNNER_TEMP/work" packages/silinx-msp430-gcc/dist',
    'node packages/silinx-msp430-gcc/build/oracle.mjs packages/silinx-msp430-gcc/dist "$RUNNER_TEMP/work/toolchain" "$RUNNER_TEMP/work/support/msp430-gcc-support-files/include"',
    'node --test test/silinx-msp430-gcc*.test.js', 'npm pack -w @silinx/msp430-gcc --ignore-scripts --pack-destination out', 'git merge-base --is-ancestor "$GITHUB_SHA" origin/main',
    'V="${GITHUB_REF_NAME#silinx-msp430-gcc-v}"', 'node scripts/sync-version.mjs --package silinx-msp430-gcc']) assert.ok(jobs.build.includes(step), step);
  assert.match(jobs.publish, /npm publish \.\/out\/silinx-msp430-gcc-\*\.tgz --provenance --access public --ignore-scripts --loglevel verbose\n/);
  assert.doesNotMatch(yml, /secrets\.|NODE_AUTH_TOKEN|_authToken|npmrc/i);
  // npm and the actions pinned as silinx-pic24's release pins them
  for (const pin of [/NPM_TARBALL: \S+/, /NPM_INTEGRITY: \S+/]) assert.equal(yml.match(pin)[0], pic.match(pin)[0]);
  for (const [, action, sha] of yml.matchAll(/uses: ([\w-]+\/[\w-]+)@([0-9a-f]{40})/g)) assert.ok(pic.includes(`uses: ${action}@${sha}`), `${action}@${sha} as silinx-pic24's`);
  assert.doesNotMatch(yml, /uses: [\w-]+\/[\w-]+@(?![0-9a-f]{40})/, 'every action pinned by its commit');
});

test('#6648 the build script\'s pinned sources: each one declared, its value read from the script, a SHA-256 for every download', () => {
  const sh = read('packages/silinx-msp430-gcc/build/build.sh');
  const pins = [...sh.matchAll(/^# pinned: (\{.*\})$/gm)].map((m) => JSON.parse(m[1]));
  assert.deepEqual(pins.map((p) => p.kind), ['tag', 'sha256', 'sha256', 'sha256', 'sha256']);
  for (const p of pins) {
    const m = new RegExp(p.match, 'm').exec(sh);
    assert.ok(m, `${p.name}: its value in the script`);
    if (p.kind === 'sha256') {
      assert.match(m.groups.sha256, /^[0-9a-f]{64}$/);
      // TI's four files, from its MSP430-GCC-OPENSOURCE 9.3.1.2 release
      assert.match(m.groups.url, /^https:\/\/dr-download\.ti\.com\/software-development\/ide-configuration-compiler-or-debugger\/MD-LlCjWuAbzH\/9\.3\.1\.2\/msp430-gcc-/);
    } else assert.match(m.groups.commit, /^[0-9a-f]{40}$/);
  }
  // every URL the script downloads has its SHA-256 beside it
  for (const [, name] of sh.matchAll(/^(\w+)_URL="/gm)) assert.match(sh, new RegExp(`^${name}_URL="[^"]+" +${name}_SHA256="[0-9a-f]{64}"$`, 'm'), name);
  // the Emscripten and the host's libraries @silinx/avr-gcc's build uses
  const avr = read('packages/silinx-avr-gcc/build/build.sh');
  for (const v of ['EMSDK_TAG', 'EMSDK_COMMIT', 'EMSDK_SHA256', 'GMP_URL', 'GMP_SHA256', 'MPFR_URL', 'MPFR_SHA256', 'MPC_URL', 'MPC_SHA256']) {
    const re = new RegExp(`\\b${v}="([^"]+)"`);
    assert.equal(sh.match(re)[1], avr.match(re)[1], v);
  }
});
