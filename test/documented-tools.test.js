// The command-line tools the user's guide documents (`node <path>.mjs` in docs/user/) run from a release zip (#6235):
// none of them imports, directly or through the modules it imports, a file the release leaves out (scripts/package-release.mjs
// NOT_RELEASED: test/, the toolchain's test/, research/…). open-flow.mjs imported test/designs-corpus/lib.mjs, and failed
// from the zip with "Cannot find module".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const rd = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

// the release's rule, read from the script that packages it (it runs when imported)
const NOT_RELEASED = new RegExp(/\nconst NOT_RELEASED = \/(.+)\/;\n/.exec(rd('scripts/package-release.mjs'))[1]);

/** The tools docs/user/ tells the user to run: their paths. */
function documentedTools() {
  const walk = (d) => fs.readdirSync(path.join(ROOT, d), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}/${e.name}`) : e.name.endsWith('.md') ? [`${d}/${e.name}`] : []));
  return [...new Set(walk('docs/user').flatMap((f) => [...rd(f).matchAll(/\bnode ((?:packages|scripts|server|core)\/[\w./-]+\.m?js)\b/g)].map((m) => m[1])))].sort();
}

// the documented tools that still need the repository, each with its issue; it only shrinks
// (measure-power.mjs, #6371: its XPower figures now in scripts/data/, its projects scripts/example-project.mjs's)
const NEEDS_REPOSITORY = {};

const IMPORTS = /(?:\bimport\s[^;]*?from\s*|\bexport\s[^;]*?from\s*|\bimport\s*\(\s*)['"]([^'"]+)['"]/g;

/** A module's repository modules, and theirs: { module: the module that imported it first }. */
function closure(start) {
  const by = { [start]: null };
  for (const queue = [start]; queue.length;) {
    const f = queue.shift();
    for (const [, spec] of rd(f).matchAll(IMPORTS)) {
      if (!spec.startsWith('.')) continue;   // (node: built-ins and npm packages: the release's node_modules)
      const t = path.posix.normalize(path.posix.join(path.posix.dirname(f), spec));
      if (t in by) continue;
      by[t] = f;
      if (!NOT_RELEASED.test(t) && fs.existsSync(path.join(ROOT, t))) queue.push(t);
    }
  }
  return by;
}

test('#6235 the documented tools import nothing the release zip leaves out', () => {
  const tools = documentedTools();
  assert.ok(tools.includes('packages/silinx-fpga/research/s3e-route/open-flow.mjs'), tools.join(', '));
  assert.ok(NOT_RELEASED.test('test/designs-corpus/lib.mjs') && !NOT_RELEASED.test('packages/silinx-fpga/research/s3e-route/quality.mjs'));
  for (const tool of tools.filter((t) => !NEEDS_REPOSITORY[t])) {
    assert.ok(!NOT_RELEASED.test(tool), `${tool}: documented, but not in the release`);
    const by = closure(tool);
    const out = Object.keys(by).filter((m) => NOT_RELEASED.test(m)).map((m) => `${m} (imported by ${by[m]})`);
    assert.deepEqual(out, [], `${tool} imports what the release leaves out`);
    const missing = Object.keys(by).filter((m) => !fs.existsSync(path.join(ROOT, m)));
    assert.deepEqual(missing, [], `${tool} imports modules that are not there`);
    const data = Object.keys(by).filter((m) => !NOT_RELEASED.test(m)).flatMap(readsOf);
    assert.deepEqual(data.filter((d) => NOT_RELEASED.test(d)), [], `${tool} reads what the release leaves out`);
  }
});

// the repository's files a module reads by their path (`path.join(ROOT, 'scripts/data/…')`), its data (#6371)
const readsIn = (text) => [...text.matchAll(/\bpath\.(?:join|resolve)\(ROOT,\s*'([^']+)'/g)].map((x) => x[1]);
const readsOf = (m) => readsIn(rd(m));

test('#6371 measure-power.mjs runs from a release: its XPower figures and its example projects outside test/', () => {
  const by = closure('scripts/measure-power.mjs');
  assert.equal(by['scripts/example-project.mjs'], 'scripts/measure-power.mjs');
  assert.deepEqual(Object.keys(by).filter((m) => NOT_RELEASED.test(m)), []);
  assert.deepEqual(readsOf('scripts/measure-power.mjs'), ['scripts/data/xpower-examples.json', 'packages/silinx-fpga/bitdb']);
  assert.ok(fs.existsSync(path.join(ROOT, 'scripts/data/xpower-examples.json')));
  // (the tests' examples-lib re-exports what moved)
  assert.match(rd('test/examples-lib.mjs'), /\nexport \{ S3E_TARGETS, targetName, example, exampleUcf, exampleProject \} from '\.\.\/scripts\/example-project\.mjs';\n/);
  // (the old one's read of test/ is seen: from a release, "no such file")
  const old = readsIn("export const FIXTURE = path.join(ROOT, 'test/fixtures/power/xpower-examples.json');");
  assert.deepEqual(old, ['test/fixtures/power/xpower-examples.json']);
  assert.ok(NOT_RELEASED.test(old[0]));
});

test('#6235 the exceptions are documented tools that still reach what the release leaves out', () => {
  for (const tool of Object.keys(NEEDS_REPOSITORY)) {
    assert.ok(documentedTools().includes(tool), `${tool}: no longer documented, remove it from NEEDS_REPOSITORY`);
    assert.ok(Object.keys(closure(tool)).some((m) => NOT_RELEASED.test(m)), `${tool}: runs from a release now, remove it from NEEDS_REPOSITORY`);
  }
});

test('#6235 how the imports are followed: relative ones only, through re-exports and dynamic imports', () => {
  assert.deepEqual([...`import a from './a.js';\nexport { b } from "../b.mjs";\nawait import('./c.js');\nimport fs from 'node:fs';\nimport y from '@yowasp/yosys';`.matchAll(IMPORTS)].map((m) => m[1]),
    ['./a.js', '../b.mjs', './c.js', 'node:fs', '@yowasp/yosys']);
  // open-flow.mjs's --quality: the corpus's qualityOf, beside the tool, the corpus's lib re-exporting it
  assert.equal(closure('packages/silinx-fpga/research/s3e-route/open-flow.mjs')['packages/silinx-fpga/research/s3e-route/quality.mjs'], 'packages/silinx-fpga/research/s3e-route/open-flow.mjs');
  assert.match(rd('test/designs-corpus/lib.mjs'), /\nexport \{ qualityOf, describeQuality \} from '\.\.\/\.\.\/packages\/silinx-fpga\/research\/s3e-route\/quality\.mjs';\n/);
});
