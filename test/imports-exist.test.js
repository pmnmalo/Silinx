// Every module imported by its path exists: core/, server/, web/, scripts/, bin/, the packages' src/, and the tests. A
// renamed or removed module leaves no importer behind, in the browser's modules too, which no unit test loads: the old
// names of the bench's modules (core/system-doc.js…) were re-exports for one release (#7926), then removed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.join(import.meta.dirname, '..');

/** The paths a source imports from: static (at a line's start) and import('…') of a literal; not one inside a text on its
 *  line (a test's made source), but in a UI test (page: the text is the page's own code). */
function importsOf(text, page = false) {
  const code = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const inText = (at) => { const line = code.slice(code.lastIndexOf('\n', at - 1) + 1, at).replace(/\\./g, ''); return ['"', "'", '`'].some((q) => line.split(q).length % 2 === 0); };
  return [...code.matchAll(/^\s*(?:import|export)\b[^'"`;()]*?(?:from\s*)?['"]((?:\.{1,2}|\/js|\/core|\/packages)\/[^'"]+)['"]/gm),
    ...[...code.matchAll(/\bimport\(\s*['"]((?:\.{1,2}|\/js|\/core|\/packages)\/[^'"]+)['"]\s*\)/g)].filter((m) => page || !inText(m.index))].map((m) => m[1]);
}

/** The file an import of f names (the page's: /js/ is web/js/, the rest from the root). */
const fileOf = (f, s) => (s.startsWith('/js/') ? `web${s}` : s.startsWith('/') ? s.slice(1) : path.posix.normalize(path.posix.join(path.posix.dirname(f), s)));

test('the imports read: static ones, a list over several lines, a re-export, import(); not a comment\'s nor a text\'s', () => {
  assert.deepEqual(importsOf("import a from './a.js';\nimport {\n  b,\n} from '../b.js';\nexport * from './c.js';\nimport '/js/d.js';\nconst e = await import('/core/e.js');\n// import './no.js';\nconst t = \"import('./no.js')\";\nimport fs from 'node:fs';\n"),
    ['./a.js', '../b.js', './c.js', '/js/d.js', '/core/e.js']);
  assert.deepEqual(importsOf("page.evaluate(`import('/js/ui.js')`);"), []);
  assert.deepEqual(importsOf("page.evaluate(`import('/js/ui.js')`);", true), ['/js/ui.js']);
  assert.equal(fileOf('web/js/x.js', '/js/ui.js'), 'web/js/ui.js');
  assert.equal(fileOf('web/js/x.js', '/core/util.js'), 'core/util.js');
  assert.equal(fileOf('test/ui/x.test.js', '../../core/util.js'), 'core/util.js');
});

test('every module imported by its path exists', () => {
  const files = execFileSync('git', ['ls-files', 'core', 'server', 'web', 'scripts', 'bin', 'packages', 'test'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 })
    .split('\n').filter((f) => /\.m?js$/.test(f) && !/\/(vendor|dist|devices)\//.test(f) && fs.existsSync(path.join(ROOT, f)));
  assert.ok(files.length > 2000, `${files.length} sources read`);
  const missing = files.flatMap((f) => importsOf(fs.readFileSync(path.join(ROOT, f), 'utf8'), f.startsWith('test/ui/')).map((s) => fileOf(f, s.replace(/[?#].*$/, '')))
    .filter((m) => !fs.existsSync(path.join(ROOT, m))).map((m) => `${f} -> ${m}`));
  assert.deepEqual(missing, []);
});
