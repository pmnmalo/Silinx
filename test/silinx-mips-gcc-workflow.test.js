// @silinx/mips-gcc's build and npm publishing (#11103): .github/workflows/silinx-mips-gcc.yml. On a pull request that changes
// the package's build or driver, the build, its oracle and its tests; on its own version tag the same from the sources, then
// npm's publish; the two parts it keeps from one run to the next; its sources, each pinned by its SHA-256.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { jobsOf, jobPermissions } from './workflows-lib.mjs';

const ROOT = path.join(import.meta.dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const yml = read('.github/workflows/silinx-mips-gcc.yml'), pic = read('.github/workflows/silinx-pic24-release.yml'), nightly = read('.github/workflows/nightly.yml');

test('#11103 silinx-mips-gcc: built on its pull requests, published from its tag only, no token', () => {
  assert.match(yml, /\non:\n {2}pull_request:\n {4}paths: \[packages\/silinx-mips-gcc\/build\/\*\*, packages\/silinx-mips-gcc\/src\/\*\*, \.github\/workflows\/silinx-mips-gcc\.yml\]\n {2}push:\n {4}tags: \['silinx-mips-gcc-v\*'\]\n {2}workflow_dispatch: +#[^\n]*\npermissions:\n {2}contents: read\n/);
  const jobs = jobsOf(yml);
  assert.deepEqual(Object.keys(jobs), ['build', 'publish']);
  assert.deepEqual(jobPermissions(yml, jobs.build), { contents: 'read' });
  assert.deepEqual(jobPermissions(yml, jobs.publish), { 'id-token': 'write' });
  assert.match(jobs.publish, /^ {4}needs: build\n {4}if: startsWith\(github\.ref, 'refs\/tags\/silinx-mips-gcc-v'\)\n/);
  for (const step of ['packages/silinx-mips-gcc/build/build.sh "$RUNNER_TEMP/work" packages/silinx-mips-gcc/dist',
    'node packages/silinx-mips-gcc/build/oracle.mjs packages/silinx-mips-gcc/dist "$RUNNER_TEMP/work/native"', 'node --test test/silinx-mips-gcc*.test.js',
    'npm pack -w @silinx/mips-gcc --ignore-scripts --pack-destination out', 'git merge-base --is-ancestor "$GITHUB_SHA" origin/main',
    'V="${GITHUB_REF_NAME#silinx-mips-gcc-v}"', 'node scripts/sync-version.mjs --package silinx-mips-gcc']) assert.ok(jobs.build.includes(step), step);
  assert.match(jobs.publish, /npm publish \.\/out\/silinx-mips-gcc-\*\.tgz --provenance --access public --ignore-scripts --loglevel verbose\n/);
  assert.doesNotMatch(yml, /secrets\.|NODE_AUTH_TOKEN|_authToken|npmrc/i);
  for (const pin of [/NPM_TARBALL: \S+/, /NPM_INTEGRITY: \S+/]) assert.equal(yml.match(pin)[0], pic.match(pin)[0]);
  for (const [, action, sha] of yml.matchAll(/uses: ([\w/-]+)@([0-9a-f]{40})/g)) assert.ok((pic + nightly).includes(`uses: ${action}@${sha}`), `${action}@${sha} as the other workflows'`);
  assert.doesNotMatch(yml, /uses: [\w/-]+@(?![0-9a-f]{40})/, 'every action pinned by its commit');
});

test('#11103 the parts kept from one run to the next: by the files that make them, saved as soon as built, never a tag\'s', () => {
  const { build } = jobsOf(yml), steps = build.split(/\n {6}- /).slice(1);
  for (const [id, files] of [['native', ['sources.sh', 'gcc-options.txt', 'native.sh']], ['tools', ['sources.sh', 'gcc-options.txt', 'native.sh', 'tools.sh']]]) {
    const at = steps.findIndex((s) => s.includes('actions/cache/restore@') && s.includes(`\n        id: ${id}\n`));
    assert.ok(at > 0, id);
    assert.ok(steps[at].includes(`key: silinx-mips-gcc-${id}-\${{ hashFiles(${files.map((f) => `'packages/silinx-mips-gcc/build/${f}'`).join(', ')}) }}`), id);
    assert.ok(steps[at + 1].includes(`if: steps.${id}.outputs.cache-hit != 'true'\n        run: packages/silinx-mips-gcc/build/${id}.sh "$RUNNER_TEMP/work"`), id);
    assert.ok(steps[at + 2].includes('actions/cache/save@') && steps[at + 2].includes(`steps.${id}.outputs.cache-hit != 'true'`), id);
    // (a published package is made of its sources in its own run)
    for (const s of [steps[at], steps[at + 2]]) assert.ok(s.includes("!startsWith(github.ref, 'refs/tags/')"), id);
    for (const f of files) assert.ok(fs.existsSync(path.join(ROOT, 'packages/silinx-mips-gcc/build', f)), f);
  }
  // what each script reads of the build folder is in its key
  for (const [script, may] of [['native.sh', ['sources.sh', 'gcc-options.txt']], ['tools.sh', ['sources.sh', 'gcc-options.txt']]]) {
    for (const [, f] of read(`packages/silinx-mips-gcc/build/${script}`).matchAll(/\$HERE\/([\w.-]+)/g)) assert.ok(may.includes(f), `${script}: ${f}`);
  }
});

test('#11103 a download that fails is said to be that, not another SHA-256; a file that is not the pinned one is refused', { skip: process.platform === 'win32' && 'a shell script' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-mips-sources-'));
  const fetch = (url, sum) => spawnSync('bash', ['-c', 'set -euo pipefail; WORK="$1"; source "$2"; curl() { command curl --retry 0 "${@/#7/0}"; }; f="$(fetch "$3" "$4")"; echo "got $f"', '-', dir, path.join(ROOT, 'packages/silinx-mips-gcc/build/sources.sh'), url, sum], { encoding: 'utf8' });
  try {
    const file = path.join(dir, 'given.txt'), url = `file://${file}`, sum = createHash('sha256').update('a source\n').digest('hex');
    const none = fetch(url, sum);
    assert.deepEqual([none.status, none.stdout, none.stderr.trim().split('\n').at(-1)], [1, '', `${url}: not downloaded`]);
    fs.writeFileSync(file, 'another\n');
    const other = fetch(url, sum);
    assert.deepEqual([other.status, other.stdout, other.stderr.trim()], [1, '', `${url}: not its SHA-256 ${sum}`]);
    fs.rmSync(path.join(dir, 'src'), { recursive: true });
    fs.writeFileSync(file, 'a source\n');
    const right = fetch(url, sum);
    assert.deepEqual([right.status, right.stdout.trim(), right.stderr], [0, `got ${path.join(dir, 'src/given.txt')}`, '']);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('#11103 the sources: each one declared, its value read from the script, a SHA-256 for every download; the other compilers\' Emscripten', () => {
  const sh = read('packages/silinx-mips-gcc/build/sources.sh');
  const pins = [...sh.matchAll(/^# pinned: (\{.*\})$/gm)].map((m) => JSON.parse(m[1]));
  const found = pins.map((p) => { const m = new RegExp(p.match, 'm').exec(sh); assert.ok(m, p.name); return p.kind === 'tag' ? [p.repo, m.groups.tag] : m.groups.url; });
  assert.deepEqual(found, [['emscripten-core/emsdk', '7.0.1'], 'https://ftp.gnu.org/gnu/gcc/gcc-16.2.0/gcc-16.2.0.tar.xz', 'https://ftp.gnu.org/gnu/binutils/binutils-2.45.tar.xz',
    'https://ftp.gnu.org/gnu/gmp/gmp-6.3.0.tar.xz', 'https://ftp.gnu.org/gnu/mpfr/mpfr-4.2.2.tar.xz', 'https://ftp.gnu.org/gnu/mpc/mpc-1.4.1.tar.xz', ['picolibc/picolibc', '1.8.12']]);
  for (const [, name] of sh.matchAll(/^(\w+)_URL="/gm)) assert.match(sh, new RegExp(`^${name}_URL="[^"]+" ${name}_SHA256="[0-9a-f]{64}"$`, 'm'), name);
  // every download of the scripts is checked against one of them
  for (const f of ['native.sh', 'tools.sh', 'build.sh']) {
    const text = read(`packages/silinx-mips-gcc/build/${f}`);
    assert.doesNotMatch(text, /\b(curl|wget|git clone)\b/, f);
    for (const [, sum] of text.matchAll(/\bunpack "[^"]+" "([^"]+)"/g)) assert.match(sum, /^\$(\w+_SHA256|sum)$/, f);
  }
  const msp = read('packages/silinx-msp430-gcc/build/build.sh'), xc16 = read('packages/silinx-xc16/build/build.sh');
  for (const [v, other] of [['EMSDK_TAG', msp], ['EMSDK_COMMIT', msp], ['EMSDK_SHA256', msp], ['PICOLIBC_TAG', xc16], ['PICOLIBC_SHA256', xc16]]) {
    const re = new RegExp(`\\b${v}="([^"]+)"`);
    assert.equal(sh.match(re)[1], other.match(re)[1], v);
  }
  assert.equal(read('packages/silinx-mips-gcc/build/picolibc/picolibc.h').match(/__PICOLIBC_VERSION__ "([^"]+)"/)[1], sh.match(/PICOLIBC_TAG="([^"]+)"/)[1]);
});
