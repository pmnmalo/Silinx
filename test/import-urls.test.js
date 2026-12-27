// No test, script or package's script passes a bare path to import(): on Windows an absolute path is not a URL ('d:' is taken for a
// scheme), and the ESM loader refuses it; a path goes through pathToFileURL (#8315, the packages' scripts #11242).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
// (an import() whose argument is a path made by path's join / resolve, or by one of their usual names, or a folder's name and
// the rest: `${repo}/…`)
const BARE = /\bimport\(\s*(?:(?:path\.)?(?:join|resolve)\(|`\$\{[^}]*\}\/)/;

function bareImports(text) {
  return text.split('\n').flatMap((line, i) => (BARE.test(line) ? [i + 1] : []));
}

test('bareImports finds an import() of a joined or resolved path, not of a URL or a relative specifier (#8315)', () => {
  assert.deepEqual(bareImports("const m = await import(path.join(WEB, f));"), [1]);
  assert.deepEqual(bareImports("x\nawait import( resolve(ROOT, 'a.js'))"), [2]);
  assert.deepEqual(bareImports("await import(pathToFileURL(path.join(WEB, f)));\nawait import('../core/a.js');\nawait import(url.href)"), []);
});

test('#11242 a folder\'s name and the rest is a bare path; a URL and its query, a relative specifier with a name in it, not', () => {
  assert.deepEqual(bareImports('const names = await import(`${repo}/packages/silinx-pic24/src/gb610-names.js`);'), [1]);
  assert.deepEqual(bareImports('await import(`${url}?${tag}`);\nawait import(`../core/${f}`);\nawait import(`/js/${m}.js`);\nawait import(at(\'device.js\'));'), []);
});

test('no tracked test or script, a package\'s too, passes a bare path to import() (#8315, #11242)', () => {
  const files = execFileSync('git', ['ls-files', '--', 'test', 'scripts', 'server', 'core', 'web/js', 'packages'], { cwd: ROOT, encoding: 'utf8' })
    .split('\n').filter((f) => /\.m?js$/.test(f) && f !== 'test/import-urls.test.js');
  assert.ok(files.includes('packages/silinx-xc16/build/gen-runtime.mjs'), String(files.length));
  const bad = files.flatMap((f) => bareImports(fs.readFileSync(path.join(ROOT, f), 'utf8')).map((n) => `${f}:${n}`));
  assert.deepEqual(bad, []);
});
