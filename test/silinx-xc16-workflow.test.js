// @silinx/xc16's build and npm publishing (#7812): .github/workflows/silinx-xc16.yml. On a pull request that changes the
// package's build or driver, silinx-pic24's source (its runtime's register map, its emulator) or the workflow: the build and
// the package's tests (XC16's recorded results, the emulator), no publishing. On the package's own tag silinx-xc16-v*: the
// same, the tagged commit on main and its version the tag's with its changelog, then npm's trusted publishing with
// provenance, the OIDC token the publish job's only (#2644), npm and the actions pinned as silinx-pic24-release.yml pins
// them (#3049). And the build script declares its pinned sources (#5649: scripts/check-pins.mjs reads them).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { jobsOf, jobPermissions } from './workflows-lib.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const yml = read('.github/workflows/silinx-xc16.yml');
const pic = read('.github/workflows/silinx-pic24-release.yml');

test('#7812 silinx-xc16: built on its pull requests, published from its tag only, no token', () => {
  assert.match(yml, /\non:\n {2}pull_request:\n(?: {4}#[^\n]*\n)? {4}paths: \[packages\/silinx-xc16\/build\/\*\*, packages\/silinx-xc16\/src\/\*\*, packages\/silinx-pic24\/src\/\*\*, \.github\/workflows\/silinx-xc16\.yml\]\n {2}push:\n {4}tags: \['silinx-xc16-v\*'\]\n {2}workflow_dispatch: +#[^\n]*\npermissions:\n {2}contents: read\n/);
  const jobs = jobsOf(yml);
  assert.deepEqual(Object.keys(jobs), ['build', 'publish']);
  assert.deepEqual(jobPermissions(yml, jobs.build), { contents: 'read' });
  assert.deepEqual(jobPermissions(yml, jobs.publish), { 'id-token': 'write' });
  assert.match(jobs.publish, /\n {4}if: startsWith\(github\.ref, 'refs\/tags\/silinx-xc16-v'\)\n/);
  for (const step of ['packages/silinx-xc16/build/build.sh "$RUNNER_TEMP/work" packages/silinx-xc16/dist', 'node --test test/silinx-xc16*.test.js',
    'npm pack -w @silinx/xc16 --ignore-scripts --pack-destination out', 'git merge-base --is-ancestor "$GITHUB_SHA" origin/main',
    'V="${GITHUB_REF_NAME#silinx-xc16-v}"', 'node scripts/sync-version.mjs --package silinx-xc16']) assert.ok(jobs.build.includes(step), step);
  // picolibc's own tests (#7816): its source where build.sh unpacked it
  assert.match(jobs.build, /\n {6}- name: The package's tests\n {8}run: node --test test\/silinx-xc16\*\.test\.js\n {8}shell: bash\n {8}env:\n {10}SILINX_PICOLIBC_SRC: \$\{\{ runner\.temp \}\}\/work\/picolibc-1\.8\.12\n/);
  // (no XC16 on GitHub's runners: its results are build/oracle.json's, which the package's tests read)
  assert.doesNotMatch(jobs.build, /xc16-gcc|oracle\.sh|microchip\.com/);
  assert.match(jobs.publish, /npm publish \.\/out\/silinx-xc16-\*\.tgz --provenance --access public --ignore-scripts --loglevel verbose\n/);
  assert.doesNotMatch(yml, /secrets\.|NODE_AUTH_TOKEN|_authToken|npmrc/i);
  for (const pin of [/NPM_TARBALL: \S+/, /NPM_INTEGRITY: \S+/]) assert.equal(yml.match(pin)[0], pic.match(pin)[0]);
  for (const [, action, sha] of yml.matchAll(/uses: ([\w-]+\/[\w-]+)@([0-9a-f]{40})/g)) assert.ok(pic.includes(`uses: ${action}@${sha}`), `${action}@${sha} as silinx-pic24's`);
  assert.doesNotMatch(yml, /uses: [\w-]+\/[\w-]+@(?![0-9a-f]{40})/, 'every action pinned by its commit');
});

test('#7812 the build script\'s pinned sources: each one declared, its value read from the script; the Emscripten @silinx/msp430-gcc\'s', () => {
  const sh = read('packages/silinx-xc16/build/build.sh');
  const pins = [...sh.matchAll(/^# pinned: (\{.*\})$/gm)].map((m) => JSON.parse(m[1]));
  assert.deepEqual(pins.map((p) => [p.kind, p.repo]), [['tag', 'emscripten-core/emsdk'], ['sha256', undefined], ['tag', 'picolibc/picolibc']]);
  for (const p of pins) {
    const m = new RegExp(p.match, 'm').exec(sh);
    assert.ok(m, `${p.name}: its value in the script`);
    if (p.kind === 'sha256') {
      assert.match(m.groups.sha256, /^[0-9a-f]{64}$/);
      assert.equal(m.groups.url, 'https://ww1.microchip.com/downloads/aemDocuments/documents/DEV/ProductDocuments/SoftwareTools/v2.10.src.zip');
    } else if (p.repo === 'emscripten-core/emsdk') assert.match(m.groups.commit, /^[0-9a-f]{40}$/);
    // (#7816) picolibc's release: its tag, its tarball's SHA-256 beside it, the URL its release's
    else {
      assert.equal(m.groups.tag, '1.8.12');
      assert.match(sh, /^PICOLIBC_TAG="1\.8\.12" PICOLIBC_SHA256="[0-9a-f]{64}"$/m);
      assert.ok(sh.includes('fetch "https://github.com/picolibc/picolibc/releases/download/$PICOLIBC_TAG/picolibc-$PICOLIBC_TAG.tar.xz" "$PICOLIBC_SHA256"'));
    }
  }
  // every URL the script downloads has its SHA-256 beside it
  for (const [, name] of sh.matchAll(/^(\w+)_URL="/gm)) assert.match(sh, new RegExp(`^${name}_URL="[^"]+" +${name}_SHA256="[0-9a-f]{64}"$`, 'm'), name);
  const msp = read('packages/silinx-msp430-gcc/build/build.sh');
  for (const v of ['EMSDK_TAG', 'EMSDK_COMMIT', 'EMSDK_SHA256']) {
    const re = new RegExp(`\\b${v}="([^"]+)"`);
    assert.equal(sh.match(re)[1], msp.match(re)[1], v);
  }
  // the patches applied, each one (06 and 08 to the binutils, the others to gcc); 02 (a native arm64 host's) not among them
  assert.deepEqual(fs.readdirSync(path.join(ROOT, 'packages/silinx-xc16/build/patches')).sort(), ['01-pic30-64bit-hwint.patch', '03-insn-gen-fn-not-variadic.patch',
    '04-libcpp-pic30-64bit-hwint.patch', '05-hwi-printf-formats.patch', '06-gas-file-directive-handler.patch', '07-free-edition-levels.patch',
    '08-gas-dwarf2-phantom-bytes-declared.patch', '09-expr-by-pieces-not-variadic.patch']);
});
