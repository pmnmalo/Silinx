// @silinx/xc16's build scripts take any folder's path (#11242): on Windows gen-runtime.mjs gave import() a bare path, D:\…, and
// config.mjs compared its own with a file URL's pathname, /D:/…, and wrote nothing. Checked on any system by a path that is
// another one in a URL: a space, a # and a %41 in a folder's name. What they write is the same as from the repository's own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.join(import.meta.dirname, '..'), BUILD = path.join(ROOT, 'packages/silinx-xc16/build');
const run = (script, ...args) => execFileSync(process.execPath, [script, ...args], { encoding: 'utf8' });

/** f(dir) in a temporary folder whose name a URL would write otherwise. */
function inOddFolder(f) {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-xc16-paths-')));
  try {
    const dir = path.join(tmp, 'a b #%41');
    fs.mkdirSync(dir);
    return f(dir);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

/** A folder's files, their paths with /, and their text. */
const filesOf = (dir) => Object.fromEntries(fs.readdirSync(dir, { recursive: true }).filter((f) => fs.statSync(path.join(dir, f)).isFile())
  .map((f) => [f.replaceAll(path.sep, '/'), fs.readFileSync(path.join(dir, f), 'utf8')]).sort(([a], [b]) => (a < b ? -1 : 1)));

test('#11242 regression: gen-runtime.mjs reads silinx-pic24 of a repository whose path is no URL, and writes the same files', () => {
  inOddFolder((dir) => {
    const repo = path.join(dir, 'repo'), src = 'packages/silinx-pic24/src';
    fs.cpSync(path.join(ROOT, src), path.join(repo, src), { recursive: true });
    fs.writeFileSync(path.join(repo, 'package.json'), '{ "type": "module" }\n');
    const said = [run(path.join(BUILD, 'gen-runtime.mjs'), repo, path.join(dir, 'odd')), run(path.join(BUILD, 'gen-runtime.mjs'), ROOT, path.join(dir, 'own'))];
    assert.equal(said[0], said[1]);
    const odd = filesOf(path.join(dir, 'odd'));
    assert.deepEqual(Object.keys(odd), ['include/p24FJ1024GB610.h', 'include/p33EP512MU810.h', 'include/xc.h', 'p24FJ1024GB610.gld', 'p33EP512MU810.gld', 'silinx-crt0.s']);
    assert.deepEqual(odd, filesOf(path.join(dir, 'own')));
  });
});

test('#11242 regression: config.mjs run from a folder whose path a URL writes otherwise writes its two tables', () => {
  inOddFolder((dir) => {
    for (const f of ['config.mjs', 'mu810.mjs', 'mu810-registers.txt']) fs.copyFileSync(path.join(BUILD, f), path.join(dir, f));
    run(path.join(dir, 'config.mjs'), path.join(dir, 'odd'));
    run(path.join(BUILD, 'config.mjs'), path.join(dir, 'own'));
    const odd = filesOf(path.join(dir, 'odd'));
    assert.deepEqual(Object.keys(odd), ['24FJ1024GB610', '33EP512MU810'].map((d) => `xc16/bin/config/${d}/configuration.data`));
    assert.deepEqual(odd, filesOf(path.join(dir, 'own')));
  });
});

test('#11242 no build script of a package tells that it is the program run by file:// and a path', () => {
  const files = execFileSync('git', ['ls-files', '--', 'packages/*/build/*'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter((f) => /\.m?js$/.test(f));
  assert.ok(files.includes('packages/silinx-xc16/build/devices.mjs'), String(files.length));
  assert.deepEqual(files.filter((f) => fs.readFileSync(path.join(ROOT, f), 'utf8').includes('`file://${process.argv[1]}`')), []);
});
