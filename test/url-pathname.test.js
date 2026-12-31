// A file URL's pathname is not a file path: on Windows it is /D:/… (#2335). The tests, the research scripts and the code
// take their files' paths with fileURLToPath, or give a loader the file: URL itself. The code too since #6794: core/
// py-check.js gave MicroPython its WebAssembly as new URL('micropython.wasm', dir).pathname, dir a URL of
// import.meta.url's, and MicroPython never loaded on Windows (#6773).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { escRegExp } from '../core/escape.js';

// a file URL's pathname at once: of import.meta.url, a test's fixture(), pathToFileURL()
const AT_ONCE = /(?:import\.meta\.url\s*\)|fixture\([^)]*\)|pathToFileURL\([^)]*\))\.pathname/;
const DECLARED = /\b(?:const|let|var)\s+(\w+)\s*=\s*([^;\n]*)/g;

/** The lines of `text` that take a file URL's pathname: at once, or of a name holding a file URL (one of
 *  import.meta.url's, pathToFileURL's, or a URL made from such a name, in as many steps as it takes). */
function fileUrlPathnames(text) {
  const names = new Set();
  const decls = [...text.matchAll(DECLARED)].map((m) => [m[1], m[2]]);
  for (let grew = true; grew;) {
    grew = false;
    for (const [name, rhs] of decls) {
      if (names.has(name)) continue;
      const fromName = [...names].some((n) => new RegExp(`new URL\\([^;\\n]*,\\s*${escRegExp(n)}\\s*\\)`).test(rhs));
      if (/import\.meta\.url|pathToFileURL\(/.test(rhs) || fromName) { names.add(name); grew = true; }
    }
  }
  const of = [...names].map(escRegExp).join('|');
  const viaName = of && new RegExp(`(?:\\b(?:${of})|new URL\\([^;\\n]*,\\s*(?:${of})\\s*\\))\\.pathname`);
  return text.split('\n').filter((l) => AT_ONCE.test(l) || (viaName && viaName.test(l))).map((l) => l.trim());
}

/** The lines of `text` that cut or search a file's path at '/' (fileURLToPath's, at once or by its name): on Windows it has none (#12038). */
function slashedPaths(text) {
  const names = [...text.matchAll(DECLARED)].filter((m) => /^fileURLToPath\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)\s*$/.test(m[2])).map((m) => escRegExp(m[1]));
  const cut = String.raw`\.(?:split|lastIndexOf|indexOf|startsWith|endsWith|includes)\(['"][^'"]*/`;
  const at = new RegExp(String.raw`(?:fileURLToPath\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)${names.length ? `|(?<![\\w.])(?:${names.join('|')})` : ''})${cut}`);
  return text.split('\n').filter((l) => at.test(l)).map((l) => l.trim());
}

// (these two have the pattern in their text: this test, and related-tests' examples of the sources it reads)
const QUOTING = new Set(['test/url-pathname.test.js', 'test/related-tests.test.js']);

test('the pattern finds a file URL\'s pathname, and not a page\'s', () => {
  for (const s of ["new URL('./a', import.meta.url).pathname", 'new URL(import.meta.url).pathname', "fixture('gates.json').pathname", 'pathToFileURL(f).pathname'])
    assert.deepEqual(fileUrlPathnames(s), [s], s);
  for (const s of ['location.pathname', "new URL(req.url, 'http://x').pathname", "fileURLToPath(fixture('gates.json'))", "decodeURIComponent(new URL(source.url).pathname.split('/').pop())"])
    assert.deepEqual(fileUrlPathnames(s), [], s);
});

test('#6794 a file URL\'s pathname in two steps or more: a name of import.meta.url\'s, a URL made from it; a page\'s URL not', () => {
  // (#6773's: py-check.js before it, the line it failed on)
  const pyCheck = [
    "const dir = isNode ? new URL('../node_modules/@micropython/micropython-webassembly-pyscript/', import.meta.url) : null;",
    "const mjs = isNode ? new URL('micropython.mjs', dir).href : `${PAGE}/micropython.mjs`;",
    "const wasm = isNode ? new URL('micropython.wasm', dir).pathname : `${PAGE}/micropython.wasm`;",
  ].join('\n');
  assert.deepEqual(fileUrlPathnames(pyCheck), ["const wasm = isNode ? new URL('micropython.wasm', dir).pathname : `${PAGE}/micropython.wasm`;"]);
  // (fixed: its href)
  assert.deepEqual(fileUrlPathnames(pyCheck.replace('dir).pathname', 'dir).href')), []);
  // (a name's pathname; three steps; pathToFileURL's)
  assert.deepEqual(fileUrlPathnames('const here = new URL(\'.\', import.meta.url);\nconst p = here.pathname;'), ['const p = here.pathname;']);
  assert.deepEqual(fileUrlPathnames('const a = new URL(\'../\', import.meta.url);\nconst b = new URL(\'x/\', a);\nconst c = new URL(\'y.wasm\', b);\nread(c.pathname);'), ['read(c.pathname);']);
  assert.deepEqual(fileUrlPathnames('const u = pathToFileURL(f);\nfs.readFileSync(u.pathname);'), ['fs.readFileSync(u.pathname);']);
  // (a page's or a request's URL: its pathname is the address's)
  assert.deepEqual(fileUrlPathnames("const u = new URL(req.url, 'http://relay');\nconst p = u.pathname;\nconst q = location.pathname;"), []);
  assert.deepEqual(fileUrlPathnames("const base = new URL(location.href);\nconst x = new URL('a', base).pathname;"), []);
  // (a name of the same spelling inside another's: not it)
  assert.deepEqual(fileUrlPathnames("const dir = new URL('.', import.meta.url);\nconst subdir = new URL('http://x/');\nsubdir.pathname;"), []);
});

test('#12038 the pattern finds a file\'s path cut at \'/\', at once or by its name; not a URL\'s, nor path\'s own functions', () => {
  // (the line it failed on: the whole path on Windows)
  const line = "const name = fileURLToPath(url.replace(/\\?.*$/, '')).split('/').pop();";
  assert.deepEqual(slashedPaths(line), [line]);
  assert.equal(fileURLToPath('file:///D:/a/web/js/state-docs.js', { windows: true }).split('/').pop(), 'D:\\a\\web\\js\\state-docs.js');
  assert.deepEqual(slashedPaths("const root = fileURLToPath(new URL('..', import.meta.url));\nif (f.startsWith('a/')) x(root.endsWith('/web'));"), ["if (f.startsWith('a/')) x(root.endsWith('/web'));"]);
  for (const s of ["url.split('/').pop()", 'path.basename(fileURLToPath(url))', "const f = fileURLToPath(u), at = path.join(...NAME.split('/'));", "const root = fileURLToPath(u);\nother.root.split('/');"]) assert.deepEqual(slashedPaths(s), [], s);
});

test('no test, research script or code uses a file URL\'s pathname as a path, nor cuts a file\'s path at \'/\'', () => {
  // (a pattern's folder ends in /*: 'packages/*/src' alone matches no file, #11242)
  const where = ['test', 'packages/*/test/*', 'packages/*/research/*', 'packages/*/src/*', 'packages/*/build/*', 'core', 'server', 'scripts', 'web/js'];
  const files = execFileSync('git', ['ls-files', '-z', ...where], { encoding: 'utf8', maxBuffer: 64 << 20 }).split('\0');
  assert.ok(files.some((f) => f === 'core/py-check.js') && files.some((f) => f.startsWith('server/')) && files.includes('packages/silinx-xc16/build/config.mjs'), String(files.length));
  const found = files.filter((f) => /\.m?js$/.test(f) && !QUOTING.has(f) && fs.existsSync(f))
    .flatMap((f) => { const text = fs.readFileSync(f, 'utf8'); return [...fileUrlPathnames(text), ...slashedPaths(text)].map((l) => `${f}: ${l}`); });
  assert.deepEqual(found, []);
});

test('#11245 no script or code tells that it is the program run by file:// and its path: never so on Windows (file:///D:/…), nor with a space in it', () => {
  const files = execFileSync('git', ['ls-files', '-z', 'packages', 'core', 'server', 'scripts', 'web/js'], { encoding: 'utf8', maxBuffer: 64 << 20 }).split('\0')
    .filter((f) => /\.m?js$/.test(f) && fs.existsSync(f));
  for (const f of ['scripts/build-docs-site.mjs', 'packages/silinx-xc16/build/devices.mjs']) assert.ok(files.includes(f), f);
  assert.deepEqual(files.filter((f) => fs.readFileSync(f, 'utf8').includes('`file://${process.argv[1]}`')), []);
});
