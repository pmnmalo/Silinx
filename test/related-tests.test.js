// The test files of the modules a pull request changes, run before the merge (#637): scripts/related-tests.mjs
// and .github/workflows/pr-tests.yml.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import './git-env.js';   // (git's own variables taken out, #10549)
import { readTimings } from '../scripts/test-shard.mjs';
import { imports, dataPaths, entryFiles, relatedTests, toolNames, reexportsOnly, reexported, pageImports, shardOf, planShards, PART_MINUTES, MAX_PARTS, sources, REPO_WIDE, withRepoWide, mcpTools, mcpToolModules, MCP_TOOL_TESTS, UNTESTED_DEPTH, HUBS, HUB_IMPORTERS, BOARD_LOOKS, BOARD_LOOK_TESTS, BOARD_TESTS, FAMILY_FLOWS, familyExamples, exampleFamilies, mcpFlowTests, flowWorkerTests, changedFiles, nearestUiTests, NEAR_UI_TESTS, wrapped, TIMED_MODEL, TIMED_MODEL_TESTS, namedToolTests, NAMED_TOOL_TESTS, libraryLists } from '../scripts/related-tests.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// the repository's sources, read once for every test (#11478); none writes in them (a changed file is a copy's: { ...repository(), … })
let read = null;
const repository = () => read ??= Object.freeze(sources());

test('#11478 the names a test may call a tool by: a whole word between quotes, or a helper\'s first argument; a text changed is read again', () => {
  const { quoted, called } = toolNames("call('new_source', { kind: 'b' }); await ok( \"simulate\"); fetch(`/git`); callTool('verify'); x('hls'); // no('a-b'), 'two words', 'try_it");
  assert.deepEqual([...called].sort(), ['new_source', 'simulate', 'verify']);
  for (const n of ['new_source', 'b', 'simulate', 'git', 'verify', 'hls']) assert.ok(quoted.has(n), n);
  for (const n of ['a', 'two', 'words', 'try_it', 'kind']) assert.ok(!quoted.has(n), n);
  const files = { 'core/a.js': '', 'core/b.js': '', 'test/x.test.js': "import '../core/a.js';" };
  assert.deepEqual(relatedTests(files, ['core/a.js']).unit, ['test/x.test.js']);
  const now = { ...files, 'test/x.test.js': "import '../core/b.js';" };
  assert.deepEqual(['core/a.js', 'core/b.js'].map(f => relatedTests(now, [f]).unit), [[], ['test/x.test.js']]);
  assert.deepEqual(relatedTests(files, ['core/a.js']).unit, ['test/x.test.js'], 'the first again');
});

test('related tests: the relative imports of a source (static, re-exports, import() of a literal)', () => {
  const text = [
    "import fs from 'node:fs';",
    "import { a, b } from '../core/a.js';",
    "import * as c from \"./c-lib.mjs\";",
    "export { d } from '../core/d.js';",
    "import '../core/side.js';",
    "const e = await import('../core/e.js');",
    "const f = await import(name);",
    "// from '../core/comment.js' in a comment of no import",
  ].join('\n');
  assert.deepEqual(imports(text).sort(), ['../core/a.js', '../core/d.js', '../core/e.js', '../core/side.js', './c-lib.mjs']);
  assert.deepEqual(imports("import x from 'pkg';"), [], 'a package, not a file of the repository');
});

test('related tests: the unit tests that import a changed module, directly or through a helper; a changed test; the test of the same name', () => {
  const files = {
    'core/a.js': "import { b } from './b.js';",
    'core/b.js': '',
    'core/c.js': '',
    'web/js/menus.js': '',
    'test/a.test.js': "import { a } from '../core/a.js';",
    'test/b.test.js': "import { b } from '../core/b.js';",
    'test/lib.mjs': "export { c } from '../core/c.js';",
    'test/c.test.js': "import { c } from './lib.mjs';",
    'test/other.test.js': "import x from 'node:fs';",
    'test/ui/menus.test.js': "import { uiTest } from './harness.js';",
    'test/ui/app.test.js': "import { uiTest } from './harness.js';",
    'test/ui/harness.js': '',
  };
  // a module: its direct importers only (core/b.js is imported by core/a.js, not test/a.test.js)
  assert.deepEqual(relatedTests(files, ['core/b.js']), { unit: ['test/b.test.js'], ui: [] });
  assert.deepEqual(relatedTests(files, ['core/a.js']), { unit: ['test/a.test.js'], ui: [] });
  // through a test helper; the helper changed itself
  assert.deepEqual(relatedTests(files, ['core/c.js']), { unit: ['test/c.test.js'], ui: [] });
  assert.deepEqual(relatedTests(files, ['test/lib.mjs']), { unit: ['test/c.test.js'], ui: [] });
  // a test changed; a UI test changed; a page script with a UI test of its name
  assert.deepEqual(relatedTests(files, ['test/other.test.js', 'test/ui/app.test.js']), { unit: ['test/other.test.js'], ui: ['test/ui/app.test.js'] });
  assert.deepEqual(relatedTests(files, ['web/js/menus.js']), { unit: [], ui: ['test/ui/menus.test.js'] });
  // the test of the same name, though it does not import the module (scripts run as programs)
  assert.deepEqual(relatedTests({ ...files, 'scripts/other.mjs': '' }, ['scripts/other.mjs']), { unit: ['test/other.test.js'], ui: [] });
  // a test that names a file it reads, by its path or its name, in quotes
  const reads = { ...files, 'test/docs.test.js': "const DOCS = ['README.md', 'CLAUDE.md'];", 'test/wf.test.js': "read('.github/workflows/ci.yml')", 'test/ui/notes.test.js': "page.open('/notes/README.md')" };
  assert.deepEqual(relatedTests(reads, ['CLAUDE.md']), { unit: ['test/docs.test.js'], ui: [] });
  assert.deepEqual(relatedTests(reads, ['.github/workflows/ci.yml']), { unit: ['test/wf.test.js'], ui: [] });
  assert.deepEqual(relatedTests(reads, ['README.md']), { unit: ['test/docs.test.js'], ui: ['test/ui/notes.test.js'] });
  assert.deepEqual(relatedTests(reads, ['docs/CLAUDE.mdx']), { unit: [], ui: [] }, 'the whole name, not a part of it');
  // a module's name that another source has too (#7167): a quoted path names that module only ('../core/asm.js' is not the
  // MSP430's asm.js); the test of its name only when it imports no other module of that name
  const twins = { ...files, 'core/asm.js': '', 'packages/silinx-msp430/src/asm.js': '', 'test/asm.test.js': "import { a } from '../core/asm.js';",
    'test/asm-chain.test.js': "import { a } from '../core/asm.js';", 'test/ui/asm-render.test.js': "await page.eval(() => import('/core/asm.js'));",
    'test/msp430-asm.test.js': "import { a } from '../packages/silinx-msp430/src/asm.js';", 'test/asm-list.test.js': "const NAMES = ['asm.js'];" };
  assert.deepEqual(relatedTests(twins, ['packages/silinx-msp430/src/asm.js']), { unit: ['test/asm-list.test.js', 'test/msp430-asm.test.js'], ui: [] });
  assert.deepEqual(relatedTests(twins, ['core/asm.js']), { unit: ['test/asm-chain.test.js', 'test/asm-list.test.js', 'test/asm.test.js'], ui: ['test/ui/asm-render.test.js'] });
  // (a page script whose name a server module has too: its own UI test, and the UI tests that import it in the page,
  // '/js/git.js'; not server/git.js's)
  const pages = { ...files, 'web/js/git.js': '', 'server/git.js': '', 'web/js/silinx.js': '', 'bin/silinx.js': '',
    'test/ui/git.test.js': "await page.eval(async () => (await import('/js/api.js')).api);", 'test/ui/stm32-program.test.js': "await import('/js/git.js');",
    'test/git-server.test.js': "import { status } from '../server/git.js';", 'test/ui/silinx.test.js': "await import('/js/silinx.js');",
    'test/ui/skins.test.js': "page.eval(() => import('/js/silinx.js'))", 'test/cli.test.js': "spawn(path.join(ROOT, 'bin', 'silinx.js'))" };
  assert.deepEqual(relatedTests(pages, ['web/js/git.js']), { unit: [], ui: ['test/ui/git.test.js', 'test/ui/stm32-program.test.js'] });
  assert.deepEqual(relatedTests(pages, ['server/git.js']), { unit: ['test/git-server.test.js'], ui: [] });
  assert.deepEqual(relatedTests(pages, ['web/js/silinx.js']), { unit: ['test/cli.test.js'], ui: ['test/ui/silinx.test.js', 'test/ui/skins.test.js'] });
  // (a page script served at a path a template or a message gives: `${siteUrl}sw.js`, 'unreachable /sw.js'; not after a
  // word, an apostrophe's "app.js's")
  const served = { ...files, 'web/js/sw.js': '', 'web/js/app.js': '', 'test/ui/standalone.test.js': 'assert.equal(url, `${siteUrl}sw.js`);',
    'test/ui/offline.test.js': "assert.deepEqual(served, ['unreachable /sw.js']);", 'test/instances.test.js': "// the same as app.js's of before" };
  assert.deepEqual(relatedTests(served, ['web/js/sw.js']).ui, ['test/ui/offline.test.js', 'test/ui/standalone.test.js']);
  assert.deepEqual(relatedTests(served, ['web/js/app.js']).unit, []);
  // (a path in a comment, after a parenthesis: that module's, not its twin's)
  const noted = { ...twins, 'test/asm-notes.test.js': "// (core/asm.js's errors)" };
  assert.ok(relatedTests(noted, ['core/asm.js']).unit.includes('test/asm-notes.test.js'));
  assert.ok(!relatedTests(noted, ['packages/silinx-msp430/src/asm.js']).unit.includes('test/asm-notes.test.js'));
  // (a data file's name in a path served elsewhere, as before; the whole name)
  assert.deepEqual(relatedTests({ ...reads, 'test/ui/x.test.js': "open('/NOTCLAUDE.md')" }, ['CLAUDE.md']).ui, []);
  // nothing related: documentation, a file no test reads; a deleted file is no test
  assert.deepEqual(relatedTests(files, ['README.md', 'changes/1-x.md', 'core/gone.js']), { unit: [], ui: [] });
  // the size of the sources (#405): test/code-size.test.js for any source of core/, web/js/, server/, scripts/
  const sized = { ...files, 'test/code-size.test.js': "const DIRS = ['core', 'web/js'];" };
  assert.deepEqual(relatedTests(sized, ['core/b.js']), { unit: ['test/b.test.js', 'test/code-size.test.js'], ui: [] });
  assert.deepEqual(relatedTests(sized, ['web/js/menus.js']), { unit: ['test/code-size.test.js'], ui: ['test/ui/menus.test.js'] });
  assert.deepEqual(relatedTests(sized, ['README.md', 'test/other.test.js', 'web/css/app.css']), { unit: ['test/other.test.js'], ui: [] });
  // the imports of the sources (#2356): the API boundary and the layering for a source of the IDE or the package
  const scanned = { ...files, 'test/toolchain-boundary.test.js': '', 'test/layering.test.js': '', 'scripts/package-release.mjs': '', 'packages/silinx-fpga/src/node.js': '' };
  const both = ['test/layering.test.js', 'test/toolchain-boundary.test.js'];
  assert.deepEqual(relatedTests(scanned, ['scripts/package-release.mjs']).unit.filter(t => both.includes(t)), both, 'a script');
  assert.deepEqual(relatedTests(scanned, ['packages/silinx-fpga/src/node.js']).unit.filter(t => both.includes(t)), both, 'the package');
  assert.deepEqual(relatedTests(scanned, ['README.md', 'web/css/app.css', 'test/other.test.js']).unit.filter(t => both.includes(t)), [], 'no source');
});

test('related tests: the data a source reads, named from its own place (#772)', () => {
  const here = 'path.dirname(fileURLToPath(import.meta.url))';
  // the folder of the source joined with literal parts; a constant holding a path, then joined; path.resolve
  assert.deepEqual(dataPaths('core/fpga/db-node.js', `export const DB_DIR = path.join(${here}, '..', '..', 'research', 's3e-bitstream', 'db');`), ['research/s3e-bitstream/db']);
  assert.deepEqual(dataPaths('core/fpga/dev-node.js', `export const SHIPPED = path.join(${here}, 'devices');`), ['core/fpga/devices']);
  assert.deepEqual(dataPaths('server/projects.js', `const HERE = ${here};\nexport const EXAMPLES_DIR = path.join(HERE, '..', 'examples');`), ['examples']);
  assert.deepEqual(dataPaths('test/a.test.js', `const ROOT = path.resolve(${here}, '..');\nconst f = path.join(ROOT, 'research/s6/measured', name);\nconst g = path.join(ROOT, "docs", 'A.md');`).sort(), ['docs/A.md', 'research/s6/measured']);
  assert.deepEqual(dataPaths('test/a.test.js', `const ROOT = fileURLToPath(new URL('..', import.meta.url));\nread(path.join(ROOT, 'package.json'));`), ['package.json']);
  assert.deepEqual(dataPaths('test/a.test.js', `const R = path.join(path.dirname(new URL(import.meta.url).pathname), '..');\nread(path.join(R, 'x', 'y.json'));`), ['x/y.json']);
  assert.deepEqual(dataPaths('test/a.test.js', `const FIX = path.join(${here}, 'fixtures', 'fpga');`), ['test/fixtures/fpga']);
  // new URL of a literal, of a template (its folder before the first \${…}), of a template with no \${…}
  assert.deepEqual(dataPaths('research/s3e-bitstream/pad-delays.mjs', "JSON.parse(fs.readFileSync(new URL('./measured/fix-28.json', import.meta.url)));"), ['research/s3e-bitstream/measured/fix-28.json']);
  assert.deepEqual(dataPaths('test/a.test.js', 'const p = new URL(`../research/s3e-bitstream/db/${f}`, import.meta.url);'), ['research/s3e-bitstream/db']);
  assert.deepEqual(dataPaths('test/a.test.js', 'const p = new URL(`../research/s3e-bitstream/db-${f}.json`, import.meta.url);'), ['research/s3e-bitstream']);
  assert.deepEqual(dataPaths('test/a.test.js', 'const p = new URL(`../CHANGELOG.md`, import.meta.url);'), ['CHANGELOG.md']);
  // no data: the root, a folder of the sources as a whole, a path out of the repository, a constant not known,
  // a part that is no literal (the path up to it), a join of no path (an array's), a comment of no call
  assert.deepEqual(dataPaths('scripts/x.mjs', `const ROOT = path.join(${here}, '..');\nconst y = path.join(ROOT, name);`), []);
  assert.deepEqual(dataPaths('server/server.js', `const ROOT = path.join(${here}, '..');\napp.use('/', express.static(path.join(ROOT, 'web')));\napp.use(path.join(ROOT, 'core'));`), []);
  assert.deepEqual(dataPaths('scripts/x.mjs', `const out = path.join(${here}, '..', '..', 'elsewhere');`), []);
  assert.deepEqual(dataPaths('scripts/x.mjs', "const f = path.join(dir, 'a.json'); const g = path.join(os.tmpdir(), 'b');"), []);
  assert.deepEqual(dataPaths('core/a.js', `const d = path.join(${here}, 'db', \`\${device}-lut.json\`);`), ['core/db']);
  assert.deepEqual(dataPaths('core/a.js', "const s = parts.join(', '); const t = names.join(sep);"), []);
  assert.deepEqual(dataPaths('core/a.js', ''), []);
});

test('#6292 related tests: a worker\'s or a child process\'s entry file, an edge as an import is', () => {
  const here = 'path.dirname(fileURLToPath(import.meta.url))';
  assert.deepEqual(entryFiles('server/ngspice.js', "const w = new Worker(new URL('./ngspice-worker.js', import.meta.url), { workerData });"), ['server/ngspice-worker.js']);
  assert.deepEqual(entryFiles('core/bench-sim-zynq.js', "const w = new Worker('/js/zynq-ps-worker.js', { type: 'module' });"), ['web/js/zynq-ps-worker.js']);
  assert.deepEqual(entryFiles('core/a.js', "new Worker('/core/b-worker.js'); new SharedWorker(\"/packages/p/src/w.mjs\");").sort(), ['core/b-worker.js', 'packages/p/src/w.mjs']);
  assert.deepEqual(entryFiles('server/grade.js', `const HERE = ${here};\nspawn(process.execPath, [path.join(HERE, 'grade-run.js')]);`), ['server/grade-run.js']);
  // data, a package's name, a worker of a variable: no entry file
  assert.deepEqual(entryFiles('server/a.js', `const d = path.join(${here}, 'db'); new Worker(file); new Worker('x.js'); new URL('./w.json', import.meta.url);`), []);
  const files = {
    'server/ngspice.js': "export function run() { return new Worker(new URL('./ngspice-worker.js', import.meta.url)); }",
    'server/ngspice-worker.js': "import { parse } from '../core/spice.js';",
    'core/spice.js': '',
    'server/grade.js': `const HERE = ${here};\nexport const go = () => spawn(process.execPath, [path.join(HERE, 'grade-run.js')]);`,
    'server/grade-run.js': '',
    'test/ngspice.test.js': "import { run } from '../server/ngspice.js';",
    'test/grade-server.test.js': "import { go } from '../server/grade.js';",
    'test/other.test.js': '',
  };
  assert.deepEqual(relatedTests(files, ['server/ngspice-worker.js']), { unit: ['test/ngspice.test.js'], ui: [] });
  assert.deepEqual(relatedTests(files, ['core/spice.js']), { unit: ['test/ngspice.test.js'], ui: [] }, 'what the worker imports, through it');
  assert.deepEqual(relatedTests(files, ['server/grade-run.js']), { unit: ['test/grade-server.test.js'], ui: [] });
  // the repository's: each entry file the audit found selects its tests
  const repo = repository();
  for (const [f, t] of [['server/esp32-worker.js', 'test/system-sim-esp32.test.js'], ['server/ngspice-worker.js', 'test/ngspice.test.js'],
    ['server/zynq-ps-worker.js', 'test/system-sim-zynq.test.js'], ['core/zynq-ps-engine.js', 'test/system-sim-zynq.test.js'],
    ['server/grade-run.js', 'test/grade-server.test.js'], ['packages/silinx-fpga/src/nextpnr-xc7-node-worker.js', 'test/xc7-routed.test.js'],
    ['packages/silinx-fpga/src/synth-open-node-worker.js', 'test/synth-open.test.js']])
    assert.ok(relatedTests(repo, [f]).unit.includes(t), `${f}: ${t}`);
});

test('#9732 related tests: import.meta.dirname is a source\'s own folder, as path.dirname(fileURLToPath(import.meta.url)) is', () => {
  // in a constant, in the call itself, with resolve; a constant of a constant
  assert.deepEqual(entryFiles('test/a.test.js', "const ROOT = path.join(import.meta.dirname, '..');\nspawnSync(process.execPath, [path.join(ROOT, 'scripts/a.mjs')]);"), ['scripts/a.mjs']);
  assert.deepEqual(entryFiles('test/a.test.js', "spawn(process.execPath, [path.resolve(import.meta.dirname, '..', 'bin', 'silinx.js')]);"), ['bin/silinx.js']);
  assert.deepEqual(entryFiles('server/grade.js', "const HERE = import.meta.dirname;\nspawn(process.execPath, [path.join(HERE, 'grade-run.js')]);"), ['server/grade-run.js']);
  assert.deepEqual(dataPaths('test/a.test.js', "const FX = join(import.meta.dirname, 'fixtures', 'a.json');"), ['test/fixtures/a.json']);
  // the root and another property of import.meta are no data
  assert.deepEqual(dataPaths('test/a.test.js', "const ROOT = path.join(import.meta.dirname, '..');"), []);
  assert.deepEqual(dataPaths('test/a.test.js', "path.join(import.meta.dirnames, 'x.json'); path.join(import.meta.filename, 'y.json');"), []);
  // the script a test starts, the module only that script imports, and the data the test reads
  const files = {
    'core/assemblies.js': '',
    'scripts/benches.mjs': "import { a } from '../core/assemblies.js';",
    'test/benches.test.js': "const ROOT = path.join(import.meta.dirname, '..');\nspawnSync(process.execPath, [path.join(ROOT, 'scripts/benches.mjs')]); fs.readFileSync(path.join(ROOT, 'examples/a.json'));",
    'test/other.test.js': '',
  };
  for (const f of ['scripts/benches.mjs', 'core/assemblies.js', 'examples/a.json'])
    assert.deepEqual(relatedTests(files, [f]), { unit: ['test/benches.test.js'], ui: [] }, f);
  // the repository's: each test that lost the program it starts, and #9669's change selects its test
  const repo = repository();
  for (const [t, f] of [['checksums', 'scripts/checksums.mjs'], ['grade-server', 'bin/silinx.js'], ['installed-packages', 'test/designs-corpus/run.mjs'],
    ['mcp-circuit-example-bench', 'scripts/circuit-example-benches.mjs'], ['private-data', 'scripts/check-private-data.mjs'],
    ['release-workflow', 'scripts/package-release.mjs'], ['xc16-open-build', 'scripts/build-standalone.mjs'], ['xc16-open-build', 'web/js/xc16-worker.js']])
    assert.ok(entryFiles(`test/${t}.test.js`, repo[`test/${t}.test.js`]).includes(f), `${t}: ${f}`);
  assert.ok(relatedTests(repo, ['core/circuit-assemblies.js']).unit.includes('test/mcp-circuit-example-bench.test.js'));
});

test('#9732 related tests: a module a program of scripts/ reaches, at any depth, selects the tests that start it; bin/\'s and server/\'s do not', () => {
  const start = p => `const ROOT = path.join(import.meta.dirname, '..');\nspawnSync(process.execPath, [path.join(ROOT, '${p}')]);`;
  const files = {
    'core/deep.js': '', 'core/wide.js': "import { d } from './deep.js';", 'core/served.js': '', 'core/apart.js': '',
    'core/old.js': "export { d } from './deep.js';",
    'scripts/make.mjs': "import { w } from './lib.mjs';", 'scripts/lib.mjs': "import { w } from '../core/wide.js';",
    'bin/app.js': "import { s } from '../core/served.js';", 'server/run.js': "import { s } from '../core/served.js';",
    'test/deep.test.js': "import { d } from '../core/deep.js';", 'test/wide.test.js': "import { w } from '../core/wide.js';",
    'test/served.test.js': "import { s } from '../core/served.js';", 'test/apart.test.js': "import { a } from '../core/apart.js';",
    'test/make.test.js': start('scripts/make.mjs'), 'test/app.test.js': start('bin/app.js'), 'test/run.test.js': start('server/run.js'),
    'test/make-lib.mjs': start('scripts/make.mjs'), 'test/by-helper.test.js': "import { go } from './make-lib.mjs';",
    'test/imports-it.test.js': "import { w } from '../scripts/make.mjs';",   // (imported, not started: as any module's importer)
  };
  const its = f => relatedTests(files, [f]).unit;
  assert.deepEqual(its('core/wide.js'), ['test/by-helper.test.js', 'test/make.test.js', 'test/wide.test.js'], 'two imports down');
  assert.deepEqual(its('core/deep.js'), ['test/by-helper.test.js', 'test/deep.test.js', 'test/make.test.js'], 'three imports down');
  assert.deepEqual(its('core/served.js'), ['test/served.test.js'], 'reached by bin/ and server/ only');
  assert.deepEqual(its('core/apart.js'), ['test/apart.test.js'], 'reached by no program');
  // the repository's: the script's other two modules, which have tests of their own; bin/silinx.js reaches core/circuit.js too
  const { unit } = relatedTests(repository(), ['core/circuit-templates.js']), circuit = relatedTests(repository(), ['core/circuit.js']).unit;
  for (const its of [unit, circuit]) assert.ok(its.includes('test/mcp-circuit-example-bench.test.js'));
  assert.ok(!circuit.includes('test/server-open-code.test.js'));
});

test('related tests: a changed data file, the tests of the sources that read it and of their importers (#772)', () => {
  const here = 'path.dirname(fileURLToPath(import.meta.url))';
  const files = {
    'core/fpga/bitdb-node.js': `export const DB_DIR = path.join(${here}, '..', '..', 'research', 's3e-bitstream', 'db');`,
    'core/fpga/device-node.js': `export const SHIPPED = path.join(${here}, 'devices');`,
    'core/fpga/bitgen.js': '',
    'server/open-flow.js': "import { DB_DIR } from '../core/fpga/bitdb-node.js';",
    'server/server.js': "import { run } from './open-flow.js';",
    'research/s3e-bitstream/db.mjs': "export { DB_DIR } from '../../core/fpga/bitdb-node.js';",
    'research/s3e-bitstream/pad-delays.mjs': "const m = JSON.parse(fs.readFileSync(new URL('./measured/delays.json', import.meta.url)));",
    'test/bitdb-node.test.js': '',
    'test/fpga-hard.test.js': "import { DB_DIR } from '../core/fpga/bitdb-node.js';",
    'test/open-flow.test.js': "import { run } from '../server/open-flow.js';",
    'test/server.test.js': "import { start } from '../server/server.js';",
    'test/s3e-devices.test.js': "import { DB_DIR } from '../research/s3e-bitstream/db.mjs';",
    'test/fpga-bitgen.test.js': "import { bitgen } from '../core/fpga/bitgen.js';\nconst dbDir = new URL('../research/s3e-bitstream/db/', import.meta.url);",
    'test/fpga-device.test.js': "import { SHIPPED } from '../core/fpga/device-node.js';",
    'test/flow-lib.mjs': "import { DB_DIR } from '../core/fpga/bitdb-node.js';",
    'test/flow.test.js': "import { flow } from './flow-lib.mjs';",
    'test/iob-reg.test.js': "const tool = s => fileURLToPath(new URL(`../research/s3e-bitstream/${s}`, import.meta.url));",
    'test/other.test.js': "import { bitgen } from '../core/fpga/bitgen.js';",
    'test/ui/open-toolchain.test.js': "const db = new URL('../../research/s3e-bitstream/db/', import.meta.url);",
    'test/ui/app.test.js': '',
  };
  const db = ['test/bitdb-node.test.js', 'test/fpga-bitgen.test.js', 'test/fpga-hard.test.js', 'test/flow.test.js', 'test/iob-reg.test.js',
    'test/open-flow.test.js', 'test/s3e-devices.test.js', 'test/server.test.js'].sort();
  // the bit database's JSON: the loader's tests and its importers', at any depth; through a helper; the tests that
  // read the folder themselves (a unit test, a UI test); the test of the loader's name
  assert.deepEqual(relatedTests(files, ['research/s3e-bitstream/db/xc3s1200e-layout.json']), { unit: db, ui: ['test/ui/open-toolchain.test.js'] });
  // a new file of the database, which no source names: the same
  assert.deepEqual(relatedTests(files, ['research/s3e-bitstream/db/xc3s1600e-lut.json']), { unit: db, ui: ['test/ui/open-toolchain.test.js'] });
  // a device description: device-node.js's tests
  assert.deepEqual(relatedTests(files, ['core/fpga/devices/xc3s500efg320-4.json.gz']), { unit: ['test/fpga-device.test.js'], ui: [] });
  // a file a research tool reads: the tests that run the tools of its folder
  assert.deepEqual(relatedTests(files, ['research/s3e-bitstream/measured/delays.json']), { unit: ['test/iob-reg.test.js'], ui: [] });
  // not the folder: a name that only begins like it; another folder; JavaScript in the folder (its importers only)
  assert.deepEqual(relatedTests(files, ['research/s3e-bitstream/db2/x.json']), { unit: ['test/iob-reg.test.js'], ui: [] });
  assert.deepEqual(relatedTests(files, ['research/other/db/x.json', 'docs/x.md']), { unit: [], ui: [] });
  assert.deepEqual(relatedTests(files, ['core/fpga/devices/make.js']), { unit: [], ui: [] });
});

test('related tests: the repository — the bit database, a device description, an example select the tests that read them (#772)', () => {
  const files = repository();
  assert.ok(Object.keys(files).includes('packages/silinx-fpga/research/s3e-bitstream/db.mjs'), 'the research tools, which read the database too');
  // #748: the database alone changed, its tests not run; a file of the database that is not there yet, the same
  for (const f of ['packages/silinx-fpga/bitdb/xc3s1200e-tiles.json', 'packages/silinx-fpga/bitdb/xc3s9999e-lut.json']) {
    const { unit } = relatedTests(files, [f]);
    for (const t of ['packages/silinx-fpga/test/fpga-hard.test.js', 'test/open-flow.test.js', 'packages/silinx-fpga/test/s3e-devices.test.js', 'packages/silinx-fpga/test/fpga-bitgen.test.js', 'test/open-flow-core.test.js']) assert.ok(unit.includes(t), `${f}: ${t}`);
    assert.ok(!unit.includes('test/schdoc.test.js') && !unit.includes('test/code-size.test.js'), f);
  }
  const dev = relatedTests(files, ['packages/silinx-fpga/devices/xc3s500efg320-4.json.gz']).unit;
  for (const t of ['packages/silinx-fpga/test/fpga-device.test.js', 'test/open-flow.test.js', 'packages/silinx-fpga/test/s3e-devices.test.js']) assert.ok(dev.includes(t), t);
  const ex = relatedTests(files, ['examples/gates-fpga/silinx.json']).unit;
  for (const t of ['test/examples.test.js', 'test/gates-example.test.js']) assert.ok(ex.includes(t), t);
  // the measurements a research tool reads; a test's fixture
  assert.ok(relatedTests(files, ['packages/silinx-fpga/research/s3e-bitstream/measured/fix-28-pad-delays.json']).unit.includes('packages/silinx-fpga/test/iob-reg.test.js'));
  assert.ok(relatedTests(files, ['packages/silinx-fpga/test/fixtures/fpga/new.xdl']).unit.includes('packages/silinx-fpga/test/fpga-pack.test.js'));
  // a style sheet: no server test (a server serves web/ as a whole), documentation: none of the flow's
  assert.ok(!relatedTests(files, ['web/css/app.css']).unit.includes('test/server.test.js'));
  assert.ok(!relatedTests(files, ['changes/1-x.md']).unit.includes('test/open-flow.test.js'));
});

test('related tests: in parts of about the same time, the UI tests balanced too, the heaviest with the lightest unit part (#1032)', () => {
  const all = { unit: ['test/a.test.js', 'test/b.test.js', 'test/c.test.js'], ui: ['test/ui/x.test.js'] };
  const t = { 'test/a.test.js': 10, 'test/b.test.js': 6, 'test/c.test.js': 5 };
  // (one UI test: with the lighter unit part, 10 against 11)
  assert.deepEqual(shardOf(all, { i: 1, n: 2 }, t), { unit: ['test/a.test.js'], ui: ['test/ui/x.test.js'] });
  assert.deepEqual(shardOf(all, { i: 2, n: 2 }, t), { unit: ['test/b.test.js', 'test/c.test.js'], ui: [] });
  assert.deepEqual(shardOf(all, { i: 1, n: 2 }, { ...t, 'test/c.test.js': 3 }).ui, [], 'b and c the lighter: 9 against 10');
  assert.deepEqual(shardOf({ unit: [], ui: [] }, { i: 3, n: 3 }), { unit: [], ui: [] });
  // many UI tests (#983's 22: all of them in part 1 passed its 45 minutes): spread over the parts, every test once
  const ui = Array.from({ length: 22 }, (_, k) => `test/ui/u${String(k).padStart(2, '0')}.test.js`);
  const tu = { ...t, ...Object.fromEntries(ui.map((f, k) => [f, 60 + 10 * k])) };
  const parts = [1, 2, 3].map((i) => shardOf({ unit: all.unit, ui }, { i, n: 3 }, tu));
  assert.deepEqual(parts.flatMap((p) => p.ui).sort(), ui);
  assert.deepEqual(parts.flatMap((p) => p.unit).sort(), all.unit);
  const time = (p) => [...p.unit, ...p.ui].reduce((s, f) => s + tu[f], 0);
  const times = parts.map(time), total = times.reduce((a, b) => a + b, 0);
  assert.ok(Math.max(...times) < 0.4 * total, `${times} of ${total}`);
  assert.ok(parts.every((p) => p.ui.length >= 7), parts.map((p) => p.ui.length).join(' '));
});

test('#1982 related tests: the parts planned by the tests\' measured time — one for a few, none for none, more for many, at most MAX_PARTS', () => {
  const unit = (k, n) => Array.from({ length: n }, (_, j) => `test/${k}${String(j).padStart(3, '0')}.test.js`);
  // none: no part (the PR tests run no job but the verdict)
  assert.deepEqual(planShards({ unit: [], ui: [] }, { 'test/a.test.js': 600 }), { n: 0, minutes: 0 });
  // a few: one part (as before #1982), the unit tests' time halved (two at once in effect), the UI tests' whole
  const t = { 'test/a.test.js': 600, 'test/b.test.js': 300, 'test/ui/x.test.js': 120 };
  assert.deepEqual(planShards({ unit: ['test/a.test.js', 'test/b.test.js'], ui: ['test/ui/x.test.js'] }, t), { n: 1, minutes: 9.5 });
  // an unmeasured file (a new test) weighs the median of the measured ones of its kind (the lower of two): 300, the UI's 120; (1200 / 2 + 240) / 60
  assert.deepEqual(planShards({ unit: ['test/a.test.js', 'test/b.test.js', 'test/new.test.js'], ui: ['test/ui/x.test.js', 'test/ui/new.test.js'] }, t), { n: 1, minutes: 14 });
  // nothing measured: a second each
  assert.deepEqual(planShards({ unit: unit('u', 4), ui: [] }), { n: 1, minutes: 2 / 60 });
  // past a part's minutes: one more part for every PART_MINUTES of estimate
  assert.equal(PART_MINUTES, 20);
  const big = Object.fromEntries(unit('u', 30).map((f) => [f, 120]));   // 60 min measured, 30 estimated
  assert.deepEqual(planShards({ unit: unit('u', 30), ui: [] }, big), { n: 2, minutes: 30 });
  assert.equal(planShards({ unit: unit('u', 30), ui: [] }, big, { minutes: 10 }).n, 3);
  assert.equal(planShards({ unit: unit('u', 30), ui: [] }, big, { minutes: 10, concurrency: 1 }).n, 6);
  // never more parts than files: two files of an hour each
  assert.equal(planShards({ unit: ['test/a.test.js', 'test/b.test.js'], ui: [] }, { 'test/a.test.js': 7200, 'test/b.test.js': 7200 }).n, 2);
  // a huge selection: at most MAX_PARTS
  assert.equal(MAX_PARTS, 40);   // (20 until #5961, 24 until #9257, 32 until #9262, 36 until #11452)
  const huge = Object.fromEntries(unit('u', 500).map((f) => [f, 600]));
  assert.equal(planShards({ unit: unit('u', 500), ui: [] }, huge).n, MAX_PARTS);
  // the repository's whole suite by its timings: every part under 45 minutes estimated, a part of #3311's 161 files more than one
  const timings = JSON.parse(fs.readFileSync(path.join(ROOT, 'test/timings.json'), 'utf8'));
  const all = { unit: Object.keys(timings).filter((f) => !f.startsWith('test/ui/')), ui: Object.keys(timings).filter((f) => f.startsWith('test/ui/')) };
  const plan = planShards(all, timings);
  assert.ok(plan.n > 3 && plan.n <= MAX_PARTS, `${plan.n}`);
  // (45 as said above: v15.29.0's timings, every UI file measured, gave 28.5, #4822)
  assert.ok(plan.minutes / plan.n < 45, `${plan.minutes} / ${plan.n}`);
  // each part's files, balanced: every file once
  const parts = Array.from({ length: plan.n }, (_, k) => shardOf(all, { i: k + 1, n: plan.n }, timings));
  assert.deepEqual(parts.flatMap((p) => p.unit).sort(), [...all.unit].sort());
  assert.deepEqual(parts.flatMap((p) => p.ui).sort(), [...all.ui].sort());
});

test('related tests: the repository — the synthesis\'s tests for a change of the package\'s synth-open.js (#635\'s), its helpers read', () => {
  const files = repository();
  assert.ok(Object.keys(files).some(f => f === 'test/examples-lib.mjs'), 'the helpers');
  assert.ok(!Object.keys(files).some(f => f.startsWith('node_modules/') || f.includes('/fixtures/')));
  const { unit } = relatedTests(files, ['packages/silinx-fpga/src/synth-open.js']);
  for (const f of ['test/synth-open.test.js', 'test/carry-chain.test.js']) assert.ok(unit.includes(f), f);
  assert.ok(!unit.includes('test/schdoc.test.js'));
});

test('#2058 related tests: through a helper in a subfolder of the tests (not the UI tests\' harness); the repository\'s schematic corpus for core/schdoc.js', () => {
  const files = {
    'core/d.js': '', 'core/e.js': '',
    'test/corpus/lib.mjs': "import { d } from '../../core/d.js';",
    'test/corpus.test.js': "import { run } from './corpus/lib.mjs';",
    'test/ui/harness.js': "import { e } from '../../core/e.js';",
    'test/ui/app.test.js': "import { uiTest } from './harness.js';",
  };
  assert.deepEqual(relatedTests(files, ['core/d.js']), { unit: ['test/corpus.test.js'], ui: [] });
  assert.deepEqual(relatedTests(files, ['test/corpus/lib.mjs']), { unit: ['test/corpus.test.js'], ui: [] });
  assert.deepEqual(relatedTests(files, ['core/e.js']), { unit: [], ui: [] }, 'the UI harness is not a unit test\'s helper');
  // #1988's change of core/schdoc.js skipped the corpus (#2055): its helper test/schematic-corpus/lib.mjs imports it
  assert.ok(relatedTests(repository(), ['core/schdoc.js']).unit.includes('test/schematic-corpus.test.js'));
});

test('related tests: a module of the toolchain\'s package, through core/\'s old path that re-exports it (#1677)', () => {
  assert.equal(reexportsOnly("// moved\nexport * from '../packages/p/src/a.js';\nexport { b, c } from './b.js';\n"), true);
  assert.equal(reexportsOnly("export * from './a.js';\nexport const x = 1;\n"), false);
  assert.equal(reexportsOnly("import { a } from './a.js';\nexport { a };\n"), false);
  assert.equal(reexportsOnly('// nothing\n'), false);
  const files = {
    'packages/p/src/fpga/route.js': '',
    'packages/p/src/fpga/place.js': "import { r } from './route.js';",
    'core/fpga/route.js': "// moved\nexport * from '../../packages/p/src/fpga/route.js';\n",
    'core/fpga/place.js': "export * from '../../packages/p/src/fpga/place.js';\n",
    'core/flow.js': "import { r } from './fpga/route.js';\nexport const flow = r;",
    'test/fpga-route.test.js': "import { r } from '../core/fpga/route.js';",
    'test/fpga-place.test.js': "import { p } from '../core/fpga/place.js';",
    'test/flow.test.js': "import { flow } from '../core/flow.js';",
  };
  // the module, its re-export, the tests that import the re-export; not the importers of a module that does more
  assert.deepEqual(relatedTests(files, ['packages/p/src/fpga/route.js']).unit, ['test/fpga-route.test.js']);
  assert.deepEqual(relatedTests(files, ['packages/p/src/fpga/place.js']).unit, ['test/fpga-place.test.js']);
  // the repository: a change of the package's routing check runs its tests, in the package's folder of tests too (#1680)
  const { unit } = relatedTests(repository(), ['packages/silinx-fpga/src/fpga/route-check.js']);
  for (const f of ['packages/silinx-fpga/test/engine-shared-parts.test.js', 'test/fpga-timing.test.js', 'test/code-size.test.js']) assert.ok(unit.includes(f), f);
  // its test helper changed: the tests that import it, in both folders
  const sim = relatedTests(repository(), ['packages/silinx-fpga/test/fpga-sim.js']).unit;
  for (const f of ['packages/silinx-fpga/test/fpga-pack.test.js', 'test/iob-pack.test.js']) assert.ok(sim.includes(f), f);
});

test('related tests: a module of the HDL front end\'s package, through core/\'s old path that re-exports it (#1710)', () => {
  const { unit } = relatedTests(repository(), ['packages/silinx-hdl/src/vhdl/parser.js']);
  // the tests of core/vhdl/parser.js (its old path) and of its importers, the size and the boundaries
  for (const f of ['test/vhdl-parser.test.js', 'test/vhdl-parser-parts.test.js', 'test/code-size.test.js', 'test/hdl-boundary.test.js',
    'test/toolchain-boundary.test.js', 'test/layering.test.js']) assert.ok(unit.includes(f), f);
  assert.ok(relatedTests(repository(), ['packages/silinx-hdl/src/unisim.js']).unit.includes('test/blockram.test.js'));
});

test('related tests: the command line, in a repository of its own — the list, a part, a failing test, no test', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-related-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { cwd: dir, encoding: 'utf8' }).trim();
  fs.mkdirSync(path.join(dir, 'scripts')); fs.mkdirSync(path.join(dir, 'core')); fs.mkdirSync(path.join(dir, 'test'));
  for (const f of ['related-tests.mjs', 'test-shard.mjs']) fs.copyFileSync(path.join(ROOT, 'scripts', f), path.join(dir, 'scripts', f));
  fs.writeFileSync(path.join(dir, 'core', 'a.js'), 'export const a = 1;\n');
  fs.writeFileSync(path.join(dir, 'test', 'a.test.js'), "import { test } from 'node:test'; import assert from 'node:assert'; import { a } from '../core/a.js'; test('a', () => assert.equal(a, 1));\n");
  fs.writeFileSync(path.join(dir, 'README.md'), 'x\n');
  git('init', '-q'); git('add', '.'); git('commit', '-q', '-m', '1');
  const base = git('rev-parse', 'HEAD');
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const run = (...a) => spawnSync(process.execPath, ['scripts/related-tests.mjs', ...a], { cwd: dir, encoding: 'utf8', env });
  // documentation only: nothing to run
  fs.writeFileSync(path.join(dir, 'README.md'), 'y\n'); git('commit', '-qam', '2');
  let r = run(base, 'HEAD');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '1 file(s) changed; the tests of their modules and the repository-wide tests: 0 unit, 0 UI\n');
  // its plan (#1982): no part
  r = run(base, 'HEAD', '--plan');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, 'parts=0\nshards=[]\n');
  assert.equal(r.stderr, '1 file(s) changed; the tests of their modules and the repository-wide tests: 0 unit, 0 UI, ~0 min: 0 part(s)\n');
  // the module changed, wrongly: its test listed, then failing
  fs.writeFileSync(path.join(dir, 'core', 'a.js'), 'export const a = 2;\n'); git('commit', '-qam', '3');
  r = run(base, 'HEAD', '--list');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '2 file(s) changed; the tests of their modules and the repository-wide tests: 1 unit, 0 UI\n  test/a.test.js\n');
  r = run(base, 'HEAD', '--plan');
  assert.equal(r.stdout, 'parts=1\nshards=[1]\n');
  assert.equal(r.stderr, '2 file(s) changed; the tests of their modules and the repository-wide tests: 1 unit, 0 UI, ~0 min: 1 part(s)\n');
  assert.equal(run(base, 'HEAD', '--shard', '2/2', '--list').stdout, '2 file(s) changed; the tests of their modules and the repository-wide tests: 1 unit, 0 UI; part 2/2: 0 unit, 0 UI\n');
  r = run(base, 'HEAD', '--test-reporter=tap');
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stdout, /^not ok 1 - a$/m);
  // errors: no arguments; a base that is not there; a bad part
  r = run();
  assert.equal(r.status, 2);
  assert.equal(r.stderr, 'usage: node scripts/related-tests.mjs <base> <head> [--shard i/n] [--list | --plan] [node --test options …]\n');
  r = run('f'.repeat(40), 'HEAD');
  assert.equal(r.status, 2);
  assert.equal(r.stderr, `the files changed from ${'f'.repeat(40)} to HEAD are not known (is ${'f'.repeat(40)} fetched?)\n`);
  assert.equal(run(base, 'HEAD', '--shard', '4/3').status, 2);
  // #3461: a repository's check of REPO_WIDE runs for any change, documentation only too
  fs.writeFileSync(path.join(dir, 'core', 'a.js'), 'export const a = 1;\n');
  fs.writeFileSync(path.join(dir, 'test', 'old-name.test.js'), "import { test } from 'node:test'; test('scan', () => {});\n");
  git('add', '.'); git('commit', '-qm', '4');
  const before = git('rev-parse', 'HEAD');
  fs.writeFileSync(path.join(dir, 'README.md'), 'z\n'); git('commit', '-qam', '5');
  r = run(before, 'HEAD', '--list');
  assert.equal(r.stdout, '1 file(s) changed; the tests of their modules and the repository-wide tests: 1 unit, 0 UI\n  test/old-name.test.js\n');
  assert.equal(run(before, 'HEAD', '--plan').stdout, 'parts=1\nshards=[1]\n');
  r = run(before, 'HEAD', '--test-reporter=tap');
  assert.equal(r.status, 0, r.stdout);
  assert.match(r.stdout, /^ok 1 - scan$/m);
});

test('#3461 related tests: the repository\'s checks, for every change — each one there and scanning the repository', () => {
  assert.deepEqual(REPO_WIDE, [...new Set(REPO_WIDE)].sort(), 'sorted, each once');
  for (const f of REPO_WIDE) {
    assert.match(f, /^test\/[^/]+\.test\.js$/, f);
    assert.ok(fs.existsSync(path.join(ROOT, f)), `${f} is there`);
    // it reads the tracked files or a folder of the repository, not one module; or every MCP tool (#5096); every pin the
    // tracked files declare, every workflow (#5951); the page's whole static closure, bundled (#6056)
    assert.match(fs.readFileSync(path.join(ROOT, f), 'utf8'), /\breaddirSync\(|'ls-files'|'git ls-files |\bscanRepo\(|import \{ TOOLS \} from '\.\.\/server\/mcp\.js'|\bcollectPins\(ROOT\)|\bworkflowFiles\(DIR\)|\bbootSize\(\)/, f);
  }
  // added to the tests of a change, each once; those not in the repository left out
  const files = { 'test/a.test.js': '', 'test/old-name.test.js': '', 'test/docs.test.js': '' };
  assert.deepEqual(withRepoWide({ unit: [], ui: [] }, files), { unit: ['test/docs.test.js', 'test/old-name.test.js'], ui: [] });
  assert.deepEqual(withRepoWide({ unit: ['test/old-name.test.js', 'test/a.test.js'], ui: ['test/ui/x.test.js'] }, files),
    { unit: ['test/a.test.js', 'test/docs.test.js', 'test/old-name.test.js'], ui: ['test/ui/x.test.js'] });
  // the repository: a fragment alone (the changelog's, #3454's break) runs every one, in one part
  const repo = repository();
  const all = withRepoWide(relatedTests(repo, ['changes/1-x.md']), repo);
  for (const f of REPO_WIDE) assert.ok(all.unit.includes(f), f);
  assert.ok(!all.unit.includes('test/hdl-boundary.test.js'), 'the front end\'s boundary: its modules named in it');
  assert.equal(planShards(all, readTimings()).n, 1);
});

// #5096: the MCP tools' descriptions checked (test/mcp-tools-size.test.js, server/mcp.js's TOOLS) for a change to one
// tool's module, which that test does not import: program_board's (server/mcp-board.js, #5089's break), new_project's
test('#5096 related tests: a change to one MCP tool\'s module selects mcp-tools-size', () => {
  const repo = repository();
  for (const changed of ['server/mcp-board.js', 'server/mcp-projects.js', 'README.md']) {
    assert.ok(withRepoWide(relatedTests(repo, [changed]), repo).unit.includes('test/mcp-tools-size.test.js'), changed);
  }
  assert.ok(!relatedTests(repo, ['server/mcp-board.js']).unit.includes('test/mcp-tools-size.test.js'), 'not through its imports');
});

// #5951: the checks of the whole repository that broke main on 2026-11-27 though no pull request's tests selected them
test('#5951 related tests: the repository\'s checks of #5951 run for every change', () => {
  for (const f of ['test/i18n-templates.test.js', 'test/hex-colours.test.js', 'test/check-pins.test.js', 'test/docs-images.test.js',
    'test/build-docs-site.test.js', 'test/workflows.test.js', 'test/workflows-permissions.test.js', 'test/code-size.test.js',
    'test/web-i18n.test.js', 'test/unused-exports.test.js', 'test/mcp-tools-size.test.js']) assert.ok(REPO_WIDE.includes(f), f);
  // a new workflow, named by no test, runs the workflows' checks
  const repo = repository();
  const all = withRepoWide(relatedTests(repo, ['.github/workflows/new.yml']), repo);
  for (const f of ['test/workflows.test.js', 'test/workflows-permissions.test.js']) assert.ok(all.unit.includes(f), f);
});

// #9518: the tests that read web/js, core/ or server/ by folder: no change of a file there selects them by its imports (a
// dictionary's sentence broke test/bench-name.test.js on main, its pull request's check green)
test('#9518 related tests: a change to a dictionary runs the tests that scan the page\'s modules', () => {
  const repo = repository(), one = relatedTests(repo, ['web/js/i18n-build.js']);
  assert.ok(!one.unit.includes('test/bench-name.test.js'), 'not through its imports');
  const all = withRepoWide(one, repo);
  for (const n of ['base64', 'bench-name', 'kind-conditions', 'proto-names', 'web-i18n-templates', 'web-toasts']) assert.ok(all.unit.includes(`test/${n}.test.js`), n);
});

// #10637: the engines' warnings, read from the packages' folders: a change selects their test only when the test names the
// file (its samples), never a new module's (the PIC18's core broke it on main, its pull request's check green)
test('#10637 related tests: a change to an engine\'s module runs the test of its warnings\' Portuguese', () => {
  const repo = repository(), warnings = 'test/i18n-engine-warnings.test.js';
  const pic18 = relatedTests(repo, ['packages/silinx-pic24/src/pic18/cpu.js']);
  assert.ok(!pic18.unit.includes(warnings), 'not named there, nor imported');
  assert.ok(withRepoWide(pic18, repo).unit.includes(warnings));
  assert.ok(REPO_WIDE.includes(warnings), 'every other engine\'s too');
});

// #11750: the tests that read the front end's, the core's or a package's modules from their folder: a change to one selected none of
// them (the synthesis's new messages had no Portuguese on main, their pull request's check green)
test('#11750 related tests: a change to a module that a test reads from its folder runs that test', () => {
  const repo = repository();
  for (const [changed, ...tests] of [['packages/silinx-hdl/src/synth-stmts.js', 'i18n-synth', 'i18n-hdl'], ['packages/silinx-hdl/src/vhdl/parse-expr.js', 'i18n-hdl-syntax'],
    ['core/grade-new.js', 'texts-device', 'zip-trim', 'circuit-hdl-lazy', 'i18n-fidelity'], ['web/js/new-view.js', 'elk-lazy', 'asset-routes'], ['packages/silinx-riscv/src/new.js', 'silinx-riscv-package']]) {
    const files = { ...repo, [changed]: repo[changed] ?? '' }, one = relatedTests(files, [changed]), all = withRepoWide(one, files);
    for (const n of tests) {
      assert.ok(!one.unit.includes(`test/${n}.test.js`), `${changed}: ${n} not through its imports`);
      assert.ok(all.unit.includes(`test/${n}.test.js`), `${changed}: ${n}`);
    }
  }
});

// #5951: a change to an MCP tool's module selects the MCP tests that call its tools by name, through server/mcp.js
test('#5951 related tests: an MCP tool module\'s change selects the MCP tests that call its tools', () => {
  assert.deepEqual(mcpTools("export const T = [{\n    name: 'new_source', title: 'New Source',\n  }, { name: 'a_b2',\n title: 'A' }];\n"
    + "const ports = [{ name: 'clk', dir: 'in' }];\n"), ['new_source', 'a_b2']);
  assert.deepEqual(mcpTools('export const x = 1;\n'), []);
  const files = {
    'server/mcp.js': "import { T } from './mcp-new-source.js';\nexport const TOOLS = [...T];\n",
    'server/mcp-new-source.js': "export const T = [{ name: 'new_source', title: 'New Source' }];\n",
    'server/mcp-util.js': 'export const u = 1;\n',
    'test/mcp-a.test.js': "import { call } from './mcp-lib.js';\nawait call('new_source', {});\n",
    'test/mcp-b.test.js': "import { call } from './mcp-lib.js';\nawait call('new_sources', {});\n",
    'test/mcp-c.test.js': "import { T } from '../server/mcp-new-source.js';\n",
    'test/other.test.js': "await call('new_source', {});\n",
    'test/named.test.js': "const tools = ['new_source'];\n",
    'test/ui/drawn.test.js': "await ok('new_source', {});\n",
  };
  // the test that calls it, the one that imports it, another unit test that calls it through a helper (#8675); not a
  // tool of a longer name, nor a test that only names it out of the MCP's tests, nor a UI test
  assert.deepEqual(relatedTests(files, ['server/mcp-new-source.js']).unit, ['test/mcp-a.test.js', 'test/mcp-c.test.js', 'test/other.test.js']);
  // a module of no tool, a deleted one: through their imports only
  assert.deepEqual(relatedTests(files, ['server/mcp-util.js']).unit, []);
  assert.deepEqual(relatedTests(files, ['server/mcp-gone.js']).unit, []);
  // the repository: New Source's change selects the MCP tests that create a source (five broke on 2026-11-27)
  const repo = repository();
  const unit = relatedTests(repo, ['server/mcp-new-source.js']).unit;
  for (const t of ['test/mcp-design-only.test.js', 'test/mcp-wizards.test.js', 'test/mcp-system-folders.test.js']) {
    assert.ok(unit.includes(t), t);
    assert.doesNotMatch(repo[t], /mcp-new-source\.js/, `${t}: by its call, not an import`);
  }
  // (another unit test that calls it, #8675: before, the MCP tests only)
  assert.ok(unit.includes('test/circuit-modules.test.js'), 'ok(\'new_source\', …)');
  assert.ok(unit.every((t) => !t.startsWith('test/ui/')));
  // #8675: the Process Properties' change selects test/system-example.test.js, which calls set_process_properties
  assert.ok(relatedTests(repo, ['server/mcp-settings.js']).unit.includes('test/system-example.test.js'));
});

// #7918: PR 7916 changed core modules the MCP's tools import (core/project-open.js, device-settings.js) and broke MCP tests
// that reach them through server/mcp.js and a tool's module, no import of theirs: a changed module selects the MCP tests of
// the tools whose modules import it, at any depth, up to MCP_TOOL_TESTS tests
test('#7918 related tests: a module the MCP\'s tools import selects their tests, the walk stopping at a tool module, a wide one none', () => {
  const files = {
    'server/mcp.js': "import { T } from './mcp-dev.js';\nimport { O } from './mcp-other.js';\nexport const TOOLS = [{ name: 'core_tool', title: 'C' }, ...T, ...O];\n",
    'server/mcp-dev.js': "import { apply } from '../core/dev-apply.js';\nexport const T = [{ name: 'change_device', title: 'Change' }];\n",
    'server/mcp-other.js': "import { u } from './projects.js';\nexport const O = [{ name: 'other_tool', title: 'O' }];\n",
    'server/projects.js': "export const u = 1;\n",
    'core/dev-apply.js': "import { s } from './dev-settings.js';\nexport const apply = s;\n",
    'core/dev-settings.js': "export const s = 1;\n",
    'core/alone.js': "export const a = 1;\n",
    'test/mcp-a.test.js': "import { call } from './mcp-lib.js';\nawait call('change_device', {});\n",
    'test/mcp-b.test.js': "import { call } from './mcp-lib.js';\nawait call('other_tool', {});\n",
    'test/mcp-c.test.js': "import { call } from './mcp-lib.js';\nawait call('core_tool', {});\n",
    'test/mcp-lib.js': "export const call = () => {};\n",
    'test/other.test.js': "await ok('change_device', {});\n",
    'test/named.test.js': "const tools = ['change_device'];\n",
  };
  // (the MCP tests run the server through a helper of theirs, as the repository's: they import none of its modules)
  const above = {};
  for (const [f, t] of Object.entries(files)) for (const m of t.matchAll(/from '(.+?)'/g)) (above[m[1].replace(/^\.\.\//, '').replace(/^\.\//, f.startsWith('server/') ? 'server/' : 'core/')] ||= []).push(f);
  const tool = (f) => /^server\/mcp[^/]*\.js$/.test(f) && mcpTools(files[f]).length > 0;
  // (the tool modules above it, not server/mcp.js above them: its own tools' tests are not selected)
  assert.deepEqual(mcpToolModules('core/dev-settings.js', above, tool), ['server/mcp-dev.js']);
  assert.deepEqual(mcpToolModules('server/projects.js', above, tool), ['server/mcp-other.js']);
  assert.deepEqual(mcpToolModules('core/alone.js', above, tool), []);
  // a core module two levels under the tool's: the MCP test that calls it, the other unit test that calls it through a helper
  // (#8675); not another tool's test, nor server/mcp.js's own tool's, nor a test that only names the tool
  assert.deepEqual(relatedTests(files, ['core/dev-settings.js']).unit, ['test/mcp-a.test.js', 'test/other.test.js']);
  assert.deepEqual(relatedTests(files, ['server/projects.js']).unit, ['test/mcp-b.test.js']);
  assert.deepEqual(relatedTests(files, ['core/alone.js']).unit, []);
  // more than MCP_TOOL_TESTS tests to select: none (a hub's, the nightly's)
  const wide = { ...files };
  for (let i = 0; i < MCP_TOOL_TESTS; i++) wide[`test/mcp-w${i}.test.js`] = "await call('change_device', {});\n";
  assert.deepEqual(relatedTests(wide, ['core/dev-settings.js']).unit, []);
  // the repository: core/device-change-apply.js selects change_device's test (none before #7918); core/project-open.js,
  // which the whole server imports through server/projects.js, no MCP test by this rule
  const repo = repository();
  const unit = relatedTests(repo, ['core/device-change-apply.js']).unit;
  assert.ok(unit.includes('test/mcp-device-change.test.js'));
  assert.doesNotMatch(repo['test/mcp-device-change.test.js'], /device-change-apply\.js/, 'by its call, not an import');
  assert.ok(relatedTests(repo, ['core/project-open.js']).unit.every((t) => !t.startsWith('test/mcp')));
});

// #6905: a board added to core/boards-tangnano9k.js broke test/mcp-tangprimer20k.test.js (its list_devices filter took the
// new boards too), which imports no board module: a changed board or device description selects the MCP tests that list
// them all and its boards' and parts' own
test('#6905 related tests: a board or device description\'s change selects the MCP tests that list them and those of its boards', () => {
  const files = {
    'core/boards-x.js': "export const X_BOARDS = [{ id: 'xboard', name: 'X' }, { id: 'xboard-vga', name: 'X + VGA' }];\n",
    'core/devices-y.js': "export const Y = [{ part: 'ypart', luts: 1 }];\n",
    'core/other.js': "export const O = [{ id: 'xboard' }];\n",
    'test/mcp-list.test.js': "await call('list_devices');\n",
    'test/mcp-xboard.test.js': "await call('new_project', { board: 'xboard' });\n",
    'test/mcp-ypart.test.js': "await call('new_project', { part: 'ypart' });\n",
    'test/mcp-zboard.test.js': "await call('new_project', { board: 'zboard' });\n",
    'test/lists.test.js': "await call('list_devices');\n",
  };
  // the list's test and the board's own; not another board's, nor a test of another family
  assert.deepEqual(relatedTests(files, ['core/boards-x.js']).unit, ['test/mcp-list.test.js', 'test/mcp-xboard.test.js']);
  assert.deepEqual(relatedTests(files, ['core/devices-y.js']).unit, ['test/mcp-list.test.js', 'test/mcp-ypart.test.js']);
  // a module that is no board or device description, a deleted one: through their imports only
  assert.deepEqual(relatedTests(files, ['core/other.js']).unit, []);
  assert.deepEqual(relatedTests(files, ['core/boards-gone.js']).unit, []);
  // the repository: the Tang Primer 25K's change (core/boards-tangnano9k.js) selects the Tang Primer 20K's MCP test, by its
  // list, not an import; the Tang Nano 20K's, its own; and every MCP test of list_devices
  const repo = repository(), unit = relatedTests(repo, ['core/boards-tangnano9k.js']).unit;
  for (const t of ['test/mcp-tangprimer20k.test.js', 'test/mcp-tangnano20k.test.js', 'test/mcp-gowin.test.js', 'test/mcp.test.js']) assert.ok(unit.includes(t), t);
  assert.doesNotMatch(repo['test/mcp-tangprimer20k.test.js'], /boards-tangnano9k/);
  const lists = Object.keys(repo).filter((t) => /^test\/mcp[^/]*\.test\.js$/.test(t) && /'list_devices'/.test(repo[t]));
  assert.ok(lists.length >= 10 && lists.every((t) => unit.includes(t)), lists.join(' '));
});

// #10962: four switches of the ULX3S moved to its header (core/boards-ulx3s.js, #10932) broke test/web-emulator.test.js, which reads the
// boards through the server's database, and the pull request's check did not run it
test('#10962 related tests: a board\'s description selects the quick unit tests that check every board; another module of core/ none of them', () => {
  const files = { 'core/boards-xfamily.js': 'export const X = [];\n', 'core/board-xother.js': 'export const o = 1;\n', 'test/xother.test.js': "import '../server/xdb.js';\n",
    ...Object.fromEntries(BOARD_TESTS.map((t) => [t, "import '../server/xdb.js';\n"])) };
  const its = (f) => relatedTests(files, [f]).unit.filter((t) => t in files);
  assert.deepEqual(its('core/boards-xfamily.js'), [...BOARD_TESTS].sort());
  assert.deepEqual(its('core/board-xother.js').filter((t) => BOARD_TESTS.includes(t)), []);
  // (a test of the list not in the repository: not selected)
  const { [BOARD_TESTS[0]]: _, ...less } = files;
  assert.ok(!relatedTests(less, ['core/boards-xfamily.js']).unit.includes(BOARD_TESTS[0]));
  // the repository: every one of the list is there, once; the change that broke one selects them all
  const repo = repository();
  assert.deepEqual(BOARD_TESTS.filter((t) => repo[t] == null), []);
  assert.equal(new Set(BOARD_TESTS).size, BOARD_TESTS.length);
  const unit = relatedTests(repo, ['core/boards-ulx3s.js']).unit;
  assert.deepEqual(BOARD_TESTS.filter((t) => !unit.includes(t)), []);
});

// #8382: PRs 8367 and 8369 changed boards' drawn parts (web/js/circuit-draw-board.js, the emulators' drawings) and broke
// test/ui/circuit-board-look.test.js and test/ui/cmod-a7.test.js, which load those drawings in the page, no import of theirs
test('#8382 related tests: a board\'s description or drawing selects the UI tests that draw the boards, an emulator\'s its board\'s', () => {
  const files = {
    'web/js/circuit-draw-board.js': 'export const draw = 1;\n',
    'web/js/emulator-xboard.js': 'export const art = 1;\n',
    'web/js/emulator-yboard.js': 'export const art = 1;\n',
    'web/js/other.js': 'export const o = 1;\n',
    'core/circuit-boards.js': 'export const BOARD_ART = {};\n',
    'test/ui/circuit-board-look.test.js': "await import('/core/circuit.js');\n",
    'test/ui/circuit-board-look-s6.test.js': "await import('/core/circuit.js');\n",
    'test/ui/circuit-parts-panel.test.js': "await import('/core/circuit.js');\n",
    'test/ui/xboard.test.js': "await import('/core/circuit.js');\n",
    'test/ui/emu-yboard.test.js': "await import('/core/circuit.js');\n",
    'test/ui/circuit-wires.test.js': "await import('/core/circuit.js');\n",
  };
  const looks = ['test/ui/circuit-board-look-s6.test.js', 'test/ui/circuit-board-look.test.js', 'test/ui/circuit-parts-panel.test.js'];
  assert.deepEqual(relatedTests(files, ['web/js/circuit-draw-board.js']).ui, looks);
  assert.deepEqual(relatedTests(files, ['core/circuit-boards.js']).ui, looks);
  // an emulator's drawing: the boards' looks and its board's own test (test/ui/<id>.test.js or test/ui/emu-<id>.test.js)
  assert.deepEqual(relatedTests(files, ['web/js/emulator-xboard.js']).ui, [...looks, 'test/ui/xboard.test.js'].sort());
  assert.deepEqual(relatedTests(files, ['web/js/emulator-yboard.js']).ui, [...looks, 'test/ui/emu-yboard.test.js'].sort());
  // another page script: none of them
  assert.deepEqual(relatedTests(files, ['web/js/other.js']).ui, []);
  for (const f of ['core/boards.js', 'core/boards-ulx3s.js', 'core/circuit-boards.js', 'core/circuit-boards-grid.js', 'core/circuit-boards-mcu.js', 'web/js/circuit-draw-board-chip.js', 'web/js/circuit-draw-explorer.js', 'web/js/emulator-pcb.js'])
    assert.match(f, BOARD_LOOKS, f);
  for (const f of ['core/board-constraints.js', 'web/js/circuit-draw-wires.js', 'web/js/emulator-pcb.css']) assert.doesNotMatch(f, BOARD_LOOKS, f);
  assert.doesNotMatch('test/ui/circuit-wires.test.js', BOARD_LOOK_TESTS);
  // the repository: the two pull requests' changes select the tests they broke
  const repo = repository();
  const pr8367 = ['web/js/bench-emu-view.js', 'web/js/circuit-draw-board.js', 'web/js/circuit-draw-explorer.js', 'web/js/circuit-try.js', 'web/js/emulator-explorer.js'];
  const pr8369 = ['web/js/emulator-arty-a7.js', 'web/js/emulator-cmod-a7.js', 'web/js/emulator-pcb.js', 'web/js/emulator-realdigital.js'];
  assert.ok(relatedTests(repo, pr8367).ui.includes('test/ui/circuit-board-look.test.js'));
  const ui = relatedTests(repo, pr8369).ui;
  for (const t of ['test/ui/cmod-a7.test.js', 'test/ui/emu-realdigital.test.js', 'test/ui/emu-arty-a7.test.js', 'test/ui/circuit-board-look.test.js', 'test/ui/circuit-parts-panel.test.js'])
    assert.ok(ui.includes(t), t);
});

test('PR tests: every pull request, its parts planned (#1982), the related-tests verdict main requires', () => {
  const yml = fs.readFileSync(path.join(ROOT, '.github/workflows/pr-tests.yml'), 'utf8');
  assert.match(yml, /^on:\n {2}pull_request:\n {4}types: \[opened, synchronize, reopened, ready_for_review, converted_to_draft\]\npermissions:\n {2}contents: read\n/m);
  assert.match(yml, /^concurrency:\n {2}group: pr-tests-\$\{\{ github\.ref \}\}\n {2}cancel-in-progress: true\n/m);
  assert.equal(yml.match(/^ {4}runs-on: .*$/gm).join('\n'), Array(4).fill('    runs-on: ubuntu-latest').join('\n'), "GitHub's runner, never the self-hosted one");
  // the plan: the parts the related tests need, as the job's outputs
  assert.match(yml, /\n {2}plan:\n {4}needs: \[draft\]\n {4}if: needs\.draft\.outputs\.draft == 'false'\n {4}runs-on: ubuntu-latest\n {4}timeout-minutes: 10\n {4}outputs:\n {6}parts: \$\{\{ steps\.plan\.outputs\.parts \}\}\n {6}shards: \$\{\{ steps\.plan\.outputs\.shards \}\}\n/);
  assert.match(yml, /- id: plan\n\s+run: node scripts\/related-tests\.mjs "origin\/\$BASE" HEAD --plan >> "\$GITHUB_OUTPUT"\n\s+env:\n\s+BASE: \$\{\{ github\.base_ref \}\}\n/);
  // the parts: one job each, none when no test is related; a part's limit well past its planned 20 minutes
  assert.match(yml, /\n {2}tests:\n {4}needs: \[plan\]\n {4}if: needs\.plan\.outputs\.parts != '0'\n {4}strategy:\n {6}fail-fast: false\n(?: {6}#[^\n]*\n)+ {6}max-parallel: 12\n {6}matrix:\n {8}shard: \$\{\{ fromJSON\(needs\.plan\.outputs\.shards\) \}\}\n {4}runs-on: ubuntu-latest\n {4}# [^\n]*#1982\)\n {4}timeout-minutes: 60\n {4}name: tests \(\$\{\{ matrix\.shard \}\}\/\$\{\{ needs\.plan\.outputs\.parts \}\}\)\n/);
  assert.match(yml, /fetch-depth: 0\n\s+- uses: \.\/\.github\/actions\/setup\n\s+with:\n\s+firmwares: 'true'\n\s+- run: >-\n\s+node scripts\/related-tests\.mjs "origin\/\$BASE" HEAD --shard "\$SHARD\/\$PARTS"\n\s+--test-reporter=tap --test-reporter-destination=stdout\n\s+env:\n\s+BASE: \$\{\{ github\.base_ref \}\}\n\s+SHARD: \$\{\{ matrix\.shard \}\}\n\s+PARTS: \$\{\{ needs\.plan\.outputs\.parts \}\}\n/);
  // the verdict: a failed plan or part fails it, no part passes it
  assert.match(yml, /\n {2}related-tests:\n {4}if: always\(\)\n {4}needs: \[draft, plan, tests\]\n[\s\S]*- if: contains\(needs\.\*\.result, 'failure'\) \|\| contains\(needs\.\*\.result, 'cancelled'\)\n\s+run: exit 1\n/);
  for (const f of ['CLAUDE.md', 'ONBOARDING.md']) assert.match(fs.readFileSync(path.join(ROOT, f), 'utf8'), /related-tests/, f);
});

test('#4166 PR tests: a draft runs no test and fails the check main requires; at most 12 parts at once, each under its limit', () => {
  const yml = fs.readFileSync(path.join(ROOT, '.github/workflows/pr-tests.yml'), 'utf8');
  // a draft: no plan (so no part), and the verdict fails first, never green nor missing (an admin's merge would pass it)
  assert.match(yml, /\n {2}plan:\n {4}needs: \[draft\]\n {4}if: needs\.draft\.outputs\.draft == 'false'\n/);
  assert.match(yml, /\n {2}related-tests:\n {4}if: always\(\)\n {4}needs: \[draft, plan, tests\]\n {4}runs-on: ubuntu-latest\n {4}timeout-minutes: 10\n {4}steps:\n {6}- if: needs\.draft\.outputs\.draft != 'false'\n {8}run: >-\n {10}echo "::error::[^"\n]*gh pr ready\." && exit 1\n {6}- if: contains\(needs\.\*\.result, 'failure'\)/);
  // marked ready, the tests run; turned back into a draft, the check fails again; no other trigger, no pull_request_target
  assert.match(yml, /types: \[[^\]]*\bready_for_review\b[^\]]*\bconverted_to_draft\b[^\]]*\]/);
  assert.doesNotMatch(yml, /pull_request_target|workflow_dispatch|\n {2}push:/);
  // the workflow's security as it was: read-only contents, no credentials kept, actions pinned by their commit
  assert.match(yml, /^permissions:\n {2}contents: read\n(?! )/m);
  assert.equal(yml.match(/persist-credentials: false/g).length, 2);
  for (const u of yml.match(/uses: [^\s]+/g)) assert.match(u, /^uses: (?:\.\/\.github\/actions\/setup|[\w-]+\/[\w-]+@[0-9a-f]{40})$/, u);
  // the cap: max-parallel rather than fewer, longer parts, which the whole suite would take past the part's 60 minutes;
  // 12 since #5951 (6 since #4166), under the account's 20 runners
  const parallel = Number(yml.match(/max-parallel: (\d+)/)[1]);
  assert.equal(parallel, 12);
  const timings = JSON.parse(fs.readFileSync(path.join(ROOT, 'test/timings.json'), 'utf8'));
  const all = { unit: Object.keys(timings).filter((f) => !f.startsWith('test/ui/')), ui: Object.keys(timings).filter((f) => f.startsWith('test/ui/')) };
  const limit = Number(yml.match(/\n {2}tests:[\s\S]*?timeout-minutes: (\d+)/)[1]);
  assert.ok(planShards(all, timings, { max: 6 }).minutes / 6 > limit * 0.75, 'six parts of the whole suite would near the limit');
  const plan = planShards(all, timings);
  assert.ok(plan.minutes / plan.n < limit / 2, `${plan.minutes} / ${plan.n}`);
  // the sessions open their pull request as a draft and mark it ready when it is done
  for (const f of ['CLAUDE.md', 'ONBOARDING.md']) assert.match(fs.readFileSync(path.join(ROOT, f), 'utf8'), /gh pr ready/, f);
});

test('#4427 PR tests: the draft check reads the pull request as it is now, not the event that started the run', () => {
  const yml = fs.readFileSync(path.join(ROOT, '.github/workflows/pr-tests.yml'), 'utf8');
  // a push then gh pr ready within seconds: the concurrency group keeps the run queued last, maybe the push's (a draft
  // in its payload); so no job decides on the event's draft flag
  assert.doesNotMatch(yml, /^(?!#).*github\.event\.pull_request\.draft/m);
  assert.match(yml, /^concurrency:\n {2}group: pr-tests-\$\{\{ github\.ref \}\}\n {2}cancel-in-progress: true\n/m);
  // the state asked of the API, with the one permission it needs (read), on its own job; a failed call fails the step
  assert.match(yml, /\njobs:\n(?: {2}#[^\n]*\n)* {2}draft:\n {4}runs-on: ubuntu-latest\n {4}timeout-minutes: 5\n {4}permissions:\n {6}pull-requests: read\n {4}outputs:\n {6}draft: \$\{\{ steps\.draft\.outputs\.draft \}\}\n {4}steps:\n {6}- id: draft\n {8}run: \|\n {10}draft=\$\(gh api "repos\/\$REPO\/pulls\/\$PR" --jq \.draft\)\n {10}echo "draft=\$draft" >> "\$GITHUB_OUTPUT"\n {8}env:\n {10}GH_TOKEN: \$\{\{ github\.token \}\}\n {10}REPO: \$\{\{ github\.repository \}\}\n {10}PR: \$\{\{ github\.event\.pull_request\.number \}\}\n/);
  assert.equal(yml.match(/^ +permissions:\n(?: {6,}.*\n)+/gm).join(''), '    permissions:\n      pull-requests: read\n', 'no other job asks for more');
  // the tests run only on a pull request known to be ready; anything else (a draft, an unknown state) fails the verdict
  assert.match(yml, /\n {2}plan:\n {4}needs: \[draft\]\n {4}if: needs\.draft\.outputs\.draft == 'false'\n/);
  assert.match(yml, /\n {6}- if: needs\.draft\.outputs\.draft != 'false'\n {8}run: >-\n {10}echo "::error::A draft pull request runs no test/);
});

test('#4166 related tests: a hub selects its own UI test only; the UI tests that import it, name it or test its importers are the nightly\'s; the unit tests as before', () => {
  const files = {
    'web/js/hub.js': "export { part } from './part.js';\nexport const h = 1;",
    'web/js/part.js': 'export const part = 1;',
    'web/js/ed.js': "import { h } from './hub.js';",
    'web/js/panel.js': "import { e } from './ed.js';",
    'web/js/solo.js': "import { part } from './part.js';",
    'test/hub.test.js': "import { h } from '../web/js/hub.js';",
    'test/names.test.js': "const HUB = 'web/js/hub.js';",
    'test/ui/harness.js': '',
    'test/ui/hub.test.js': "import { uiTest } from './harness.js';",
    'test/ui/ed.test.js': "import { uiTest } from './harness.js';",
    'test/ui/panel.test.js': "import { uiTest } from './harness.js';",
    'test/ui/solo.test.js': "import { uiTest } from './harness.js';",
    'test/ui/lang.test.js': "await page.eval(async () => (await import('/js/hub.js')).h);",
    'test/ui/direct.test.js': "import { h } from '../../web/js/hub.js';",
  };
  const hubs = ['web/js/hub.js'];
  // no hub (the selection before #4166): the hub's importers', the tests that import it or name it
  assert.deepEqual(relatedTests(files, ['web/js/hub.js'], { hubs: [] }).ui, ['test/ui/direct.test.js', 'test/ui/ed.test.js', 'test/ui/hub.test.js', 'test/ui/lang.test.js']);
  // a hub: its own UI test, the unit tests the same (the one that imports it, the one that names it)
  const changedHub = relatedTests(files, ['web/js/hub.js'], { hubs });
  assert.deepEqual(changedHub, { unit: ['test/hub.test.js', 'test/names.test.js'], ui: ['test/ui/hub.test.js'] });
  assert.deepEqual(changedHub.unit, relatedTests(files, ['web/js/hub.js'], { hubs: [] }).unit);
  // a module the hub re-exports: the UI tests of its importers (the hub's own among them), not of the hub's importers
  assert.deepEqual(relatedTests(files, ['web/js/part.js'], { hubs: [] }).ui, ['test/ui/direct.test.js', 'test/ui/ed.test.js', 'test/ui/hub.test.js', 'test/ui/solo.test.js']);
  assert.deepEqual(relatedTests(files, ['web/js/part.js'], { hubs }), { unit: ['test/hub.test.js'], ui: ['test/ui/hub.test.js', 'test/ui/solo.test.js'] });
  // a page script that is no hub: its own UI test and its importers', as before
  assert.deepEqual(relatedTests(files, ['web/js/ed.js'], { hubs }).ui, ['test/ui/ed.test.js', 'test/ui/panel.test.js']);
  // a hub and a page script: each one's; a changed UI test still runs
  assert.deepEqual(relatedTests(files, ['web/js/hub.js', 'web/js/ed.js', 'test/ui/lang.test.js'], { hubs }).ui, ['test/ui/ed.test.js', 'test/ui/hub.test.js', 'test/ui/lang.test.js', 'test/ui/panel.test.js']);
  // a hub with no UI test of its name: none
  const { 'test/ui/hub.test.js': _, ...noOwn } = files;
  assert.deepEqual(relatedTests(noOwn, ['web/js/hub.js'], { hubs }).ui, []);
});

test('#4166 related tests: the repository — every hub imported by HUB_IMPORTERS page scripts or more; i18n.js, app.js and PR 4160\'s change select a few UI tests', () => {
  const files = repository();
  assert.equal(new Set(HUBS).size, HUBS.length);
  for (const h of HUBS) {
    assert.ok(files[h] != null, h);
    // (its imports as relatedTests reads them: relative, import() of a literal, a page script's /js/…)
    const deps = (f) => [...imports(files[f]).map((s) => path.posix.join('web/js', s)), ...pageImports(files[f]).map((s) => `web${s}`)];
    const importers = Object.keys(files).filter((f) => /^web\/js\/[^/]+\.m?js$/.test(f) && deps(f).includes(h));
    assert.ok(importers.length >= HUB_IMPORTERS, `${h}: ${importers.length}`);
  }
  // web/js/i18n.js selected 202 UI tests (each one names it: import('/js/i18n.js')), app.js 37, before #4166
  const i18n = relatedTests(files, ['web/js/i18n.js']);
  assert.ok(i18n.ui.length <= 2, i18n.ui.join(' '));
  assert.deepEqual(i18n.unit, relatedTests(files, ['web/js/i18n.js'], { hubs: [] }).unit);
  assert.deepEqual(relatedTests(files, ['web/js/app.js']).ui, ['test/ui/app.test.js']);
  // PR 4160's: 14 UI tests before, the tests of the page scripts it changed and of their importers now
  // (its drawing-lang-menu.js since removed, its UI test renamed, #4240)
  const pr = relatedTests(files, ['web/js/drawings-tt.js', 'web/js/drawings.js', 'test/ui/drawing-source-language.test.js']);
  for (const t of ['test/ui/drawing-source-language.test.js', 'test/ui/related-views.test.js']) assert.ok(pr.ui.includes(t), t);
  assert.ok(pr.ui.length <= 8, pr.ui.join(' '));
  assert.ok(!pr.ui.includes('test/ui/app.test.js'), 'app.js imports the hub drawings.js: the nightly\'s');
});

test('#2093 related tests: through a module re-exporting names of a changed one; a UI test importing a changed module; a page script\'s absolute imports', () => {
  assert.deepEqual(reexported("export { a, b } from './x.js';\nexport * from '../y.js';\nexport * as z from './z.js';\nimport { c } from './c.js';\nexport const d = 1;\n"), ['./x.js', '../y.js', './z.js']);
  assert.deepEqual(pageImports("import { S } from '/core/schdoc.js';\nimport { h } from './dom.js';\nconst m = await import('/js/i18n.js');\n"), ['/core/schdoc.js']);
  const files = {
    'core/sym.js': 'export const SYMBOLS = {};',
    'core/doc.js': "export { SYMBOLS } from './sym.js';\nexport const newDoc = () => ({});",
    'test/multi.test.js': "import { SYMBOLS } from '../core/doc.js';",
    'test/ui/sch-bits.test.js': "import { newDoc } from '../../core/doc.js';",
    'test/ui/harness.js': '',
    'web/js/props.js': "import { SYMBOLS } from '/core/doc.js';\nimport { h } from './dom.js';",
    'web/js/dom.js': '',
    'test/ui/props.test.js': "import { uiTest } from './harness.js';",
    'test/ui/dom-free.test.js': "import { uiTest } from './harness.js';",
  };
  // core/sym.js changed: core/doc.js re-exports it (a split module's old one): its importers' unit and UI tests, and the
  // UI test of the page script importing it by its absolute path
  assert.deepEqual(relatedTests(files, ['core/sym.js']), { unit: ['test/multi.test.js'], ui: ['test/ui/props.test.js', 'test/ui/sch-bits.test.js'] });
  // the repository: the symbols' module selects the tests that list the symbols' parameters (#2079's, #2081's breaks)
  const real = relatedTests(repository(), ['core/schdoc-symbols.js']);
  for (const t of ['test/schmulti.test.js', 'test/schsymbols.test.js', 'test/symdocs.test.js', 'test/inv-bits.test.js']) assert.ok(real.unit.includes(t), t);
  for (const t of ['test/ui/sch-props.test.js', 'test/ui/sch-inv-bits.test.js']) assert.ok(real.ui.includes(t), t);
});

test('#3544 related tests: a changed module no test imports, through its importers up to the modules the tests import (at most UNTESTED_DEPTH levels)', () => {
  const files = {
    'core/translate.js': "import { toV } from './translate-to-verilog.js';\nimport { toVhdl } from './translate-to-vhdl.js';",
    'core/translate-to-verilog.js': "import { expr } from './translate-expr.js';",
    'core/translate-to-vhdl.js': "import { expr } from './translate-expr.js';",
    'core/translate-expr.js': '',
    'core/views.js': "import { translate } from './translate.js';",
    'core/tested-too.js': "import { expr } from './translate-expr.js';",
    'core/lone.js': '',
    'core/d1.js': "import './d2.js';", 'core/d2.js': "import './d3.js';", 'core/d3.js': "import './d4.js';", 'core/d4.js': "import './d5.js';", 'core/d5.js': '',
    'web/js/page.js': "import { expr } from '/core/translate-expr.js';",
    'server/srv.js': "import { expr } from '../core/translate-expr.js';",
    'test/translate.test.js': "import { translate } from '../core/translate.js';",
    'test/views.test.js': "import { views } from '../core/views.js';",
    'test/lib.mjs': "export * from '../core/tested-too.js';",
    'test/via-helper.test.js': "import './lib.mjs';",
    'test/page.test.js': "import '../web/js/page.js';",
    'test/d1.test.js': "import '../core/d1.js';",
  };
  // core/translate-to-verilog.js: no test imports it; core/translate.js does: its tests, not those of core/views.js beyond it
  assert.deepEqual(relatedTests(files, ['core/translate-to-verilog.js']), { unit: ['test/translate.test.js'], ui: [] });
  // two levels up, both ways: core/translate.js (through either translator) and core/tested-too.js, through a helper;
  // the page script (web/) and the server's module (no test imports it, and nothing imports it) not followed
  assert.deepEqual(relatedTests(files, ['core/translate-expr.js']), { unit: ['test/translate.test.js', 'test/via-helper.test.js'], ui: [] });
  // a module a test imports: its own tests only, as before; a module nothing imports: none
  assert.deepEqual(relatedTests(files, ['core/translate.js']), { unit: ['test/translate.test.js'], ui: [] });
  assert.deepEqual(relatedTests(files, ['core/lone.js']), { unit: [], ui: [] });
  // bounded: core/d1.js is 4 levels above core/d5.js, 3 above core/d4.js, 5 above core/d6.js
  assert.equal(UNTESTED_DEPTH, 4);
  assert.deepEqual(relatedTests(files, ['core/d4.js']), { unit: ['test/d1.test.js'], ui: [] });
  assert.deepEqual(relatedTests(files, ['core/d5.js']), { unit: ['test/d1.test.js'], ui: [] });
  assert.deepEqual(relatedTests({ ...files, 'core/d5.js': "import './d6.js';", 'core/d6.js': '' }, ['core/d6.js']), { unit: [], ui: [] });
  // the repository: the audit's modules (#3544) now run their importers' tests, besides the repository's checks
  const repo = repository();
  const of = (f) => relatedTests(repo, [f]).unit;
  for (const [f, t] of [['core/translate-to-verilog.js', 'test/translate.test.js'], ['core/translate-to-vhdl.js', 'test/translate.test.js'],
    ['core/translate-vhdl-expr.js', 'test/translate.test.js'], ['core/cpp-tb-parse.js', 'test/cpp.test.js'], ['core/c-fsmd.js', 'test/c-schedule.test.js'],
    ['packages/silinx-hdl/src/vhdl/purity.js', 'test/elab-call.test.js'], ['core/cpp-tb-run.js', 'test/c-tb-files.test.js']])
    assert.ok(of(f).includes(t), `${f}: ${t}`);
  // and a change of one stays far from the whole suite
  for (const f of ['core/c-fsmd.js', 'core/cpp-tb-run.js']) assert.ok(of(f).length < 30, `${f}: ${of(f).length}`);
  // (the translator's own tests are many, those that load it to make the library chips' Verilog among them, #10009, and one more
  // is no fault: not counted, #10288. They are not the climb through the circuits' modules, when one that no test imports
  // imports it, #9688: that one is known by the circuits' tests it brings, whatever their number)
  const T = 'core/translate-to-verilog.js', CLIMB = ['circuit-live-model', 'circuit-module-bench', 'circuit-nested', 'part-logic'].map((t) => `test/${t}.test.js`);
  for (const t of CLIMB) assert.ok(repo[t], `${t}: no such test: name another the climb brings`);
  assert.deepEqual(of(T).filter((t) => CLIMB.includes(t)), [], 'the climb through the circuits\' modules');
  // (such a module put in, under a circuits' module: seen)
  for (const via of ['core/circuit-chip.js', 'core/circuit-live-model.js']) {
    const climb = relatedTests({ ...repo, 'core/untested.js': `import './${T.slice(5)}';`, [via]: `import './untested.js';\n${repo[via]}` }, [T]).unit;
    assert.ok(climb.some((t) => CLIMB.includes(t)), `${via}: ${climb.length}`);
  }
});

test('related tests: a module of a family\'s flow selects the examples\' tests of that family\'s boards, one they share one file of each (#9363)', () => {
  const src = 'packages/silinx-fpga/src';
  const files = {
    [`${src}/open-flow-core.js`]: "import './open-flow-backends.js';\nimport './power.js';",
    [`${src}/open-flow-backends.js`]: "import './open-flow-a.js';\nimport './open-flow-b.js';\nimport './open-flow-c.js';\nimport './open-steps.js';",
    [`${src}/open-flow-a.js`]: "import './a-pins.js';\nimport './ab.js';\nimport './steps.js';\nimport './open-steps.js';",
    [`${src}/open-flow-b.js`]: "import './ab.js';\nimport './steps.js';",
    [`${src}/open-flow-c.js`]: "import './open-flow-b.js';\nimport './steps.js';",
    [`${src}/a-pins.js`]: "import './a-words.js';", [`${src}/a-words.js`]: '', [`${src}/ab.js`]: '', [`${src}/steps.js`]: '',
    [`${src}/open-steps.js`]: '', [`${src}/power.js`]: '', [`${src}/apart.js`]: '',
    'server/open-flow.js': "import '../packages/silinx-fpga/src/open-flow-core.js';",
    'test/a-pins.test.js': "import '../packages/silinx-fpga/src/a-pins.js';",
    'test/a1.test.js': '', 'test/a2.test.js': '', 'test/b1.test.js': '', 'test/b2.test.js': '', 'test/c1.test.js': '',
  };
  const deps = Object.fromEntries(Object.entries(files).map(([f, t]) => [f, imports(t).map(s => path.posix.join(path.posix.dirname(f), s))]));
  const built = { a: ['test/a1.test.js', 'test/a2.test.js'], b: ['test/b1.test.js', 'test/b2.test.js'], c: ['test/c1.test.js', 'test/gone.test.js'] };
  const families = Object.fromEntries(Object.entries(built).map(([id, tests]) => [id, { own: new RegExp(`^open-flow-${id}\\.js$`), quick: tests[0] }]));
  const of = (...changed) => familyExamples(changed.map(f => (f.includes('/') ? f : `${src}/${f}`)), deps, () => built, families).map(t => t.slice(5, -8));
  // its flow, and what only its flow imports, at any depth, a unit test importing it or not
  for (const f of ['open-flow-a.js', 'a-pins.js', 'a-words.js']) assert.deepEqual(of(f), ['a1', 'a2'], f);
  // a family's flow another's imports: its own files, and one of the other's; a file that is not there is not selected
  assert.deepEqual(of('open-flow-b.js'), ['b1', 'b2', 'c1']);
  assert.deepEqual(of('open-flow-c.js'), ['c1']);
  // shared: one file of each family that imports it (c through b); by the flow of them all, one of each
  assert.deepEqual(of('ab.js'), ['a1', 'b1', 'c1']);
  for (const f of ['steps.js', 'open-steps.js', 'power.js', 'open-flow-core.js', 'open-flow-backends.js']) assert.deepEqual(of(f), ['a1', 'b1', 'c1'], f);
  assert.deepEqual(of('a-words.js', 'steps.js'), ['a1', 'a2', 'b1', 'c1'], 'two modules: both\'s');
  // no module of the flow's, one of no family, a removed one: none
  for (const f of ['apart.js', 'gone.js', 'server/open-flow.js', 'test/a-pins.test.js', 'README.md']) assert.deepEqual(of(f), [], f);
});

test('related tests: the families an examples\' test file builds for, read from its targets, not its name (#9363)', () => {
  const families = { a: { targets: ['A_TARGETS', 'A_KIT_TARGETS'] }, b: { targets: ['B_TARGETS'] }, c: { targets: ['C_TARGETS'] } };
  const files = {
    'test/examples-lib.mjs': `export const A_TARGETS = [{ board: 'a-one' }, { board: 'a-two', variant: '2' }];   // the A's
export const A_KIT_TARGETS = [{ board: 'a-kit' }];
export const B_TARGETS = [{ board: 'b-one' }];
export const C_TARGETS = [{ board: 'c-one' }];
export const TARGETS = [...A_TARGETS, ...B_TARGETS];
export async function silinxFlow(dir, project) {
  return runOpenImplementation(dir, project);
}`,
    'test/boards-lib.mjs': `import { TARGETS, C_TARGETS, exampleProject, silinxFlow } from './examples-lib.mjs';
async function build(t) {
  return silinxFlow(exampleProject('gates', t));
}
export function boardTests(boards) {
  for (const t of TARGETS.filter(x => boards.includes(x.board))) test('(', () => build(t));
}
export function cTests() {
  for (const t of C_TARGETS) build(t);
}
export function names() {
  return TARGETS;
}`,
    // by a board's name; by the helper's own targets; both, in a file named after one; by a list in the arguments, after a string with a parenthesis
    'test/examples-a.test.js': "import { boardTests } from './boards-lib.mjs';\nboardTests(['a-two']);",
    'test/examples-one.test.js': "import { boardTests, cTests } from './boards-lib.mjs';\n// boardTests(['b-one'])\nboardTests(['a-one']);\ncTests();",
    'test/examples-every.test.js': "import { boardTests } from './boards-lib.mjs';\nboardTests('every board :)', [...B_TARGETS, ...C_TARGETS]);",
    // a constant of the file followed, one that hides the list of its name; the flow run by the file itself
    'test/examples-own.test.js': "import { C_TARGETS, exampleProject, silinxFlow } from './examples-lib.mjs';\nconst TARGETS = C_TARGETS.filter(Boolean);\nfor (const t of TARGETS) silinxFlow(exampleProject('gates', t));",
    // a board with its VGA connector: its board's family
    'test/examples-vga.test.js': "import { exampleProject, silinxFlow } from './examples-lib.mjs';\nfor (const board of ['b-one-vga', 'x-vga']) silinxFlow(exampleProject('vga', { board }));",
    // no build: the lists read, a helper's function that builds nothing, the flow on no example
    'test/pins.test.js': "import { A_TARGETS, exampleProject } from './examples-lib.mjs';\nexampleProject('gates', A_TARGETS[0]);",
    'test/names.test.js': "import { names } from './boards-lib.mjs';\nnames('a-one');",
    'test/flow.test.js': "import { silinxFlow } from './examples-lib.mjs';\nsilinxFlow('a-one');",
  };
  assert.deepEqual(exampleFamilies(files, families), {
    a: ['test/examples-a.test.js', 'test/examples-one.test.js'], b: ['test/examples-every.test.js', 'test/examples-vga.test.js'],
    c: ['test/examples-one.test.js', 'test/examples-every.test.js', 'test/examples-own.test.js'] });
});

test('related tests: every examples\' test file that builds on a family\'s boards is that family\'s, and #9336\'s and #9406\'s changes select theirs (#9363)', () => {
  const repo = repository(), all = Object.values(FAMILY_FLOWS), built = exampleFamilies(repo);
  for (const [id, fam] of Object.entries(FAMILY_FLOWS)) assert.ok(built[id].includes(fam.quick), `${id}: its quick file builds on its boards`);
  const familiesOf = t => Object.keys(built).filter(id => built[id].includes(`test/${t}.test.js`));
  // (the iCE40's builds in the Nexys3's file; examples.test.js the Basys2's alone, whatever lists it reads)
  assert.deepEqual(familiesOf('examples-nexys3'), ['spartan6', 'ice40']);
  assert.deepEqual(familiesOf('examples'), ['spartan3e']);
  assert.deepEqual(familiesOf('examples-sv-lattice'), ['ice40', 'ecp5', 'machxo', 'gatemate']);
  assert.deepEqual(familiesOf('examples-sv-s3e-s6'), ['spartan3e', 'spartan6']);
  assert.deepEqual(familiesOf('open-flow-zynq-server'), ['xc7']);
  assert.deepEqual(familiesOf('examples-pixel-clock'), ['gowin']);   // (the boards with a VGA connector, #11068)
  // the examples' files of no family, each with its reason: a new one that builds is read as a family's, or is added here
  const NONE = {
    'examples-bare-chips': 'a chip of every family', 'examples-bench-top': 'the benches', 'examples-compilers': 'the processors\' compilers',
    'examples-device-standard': 'the devices\' VHDL standard', 'examples-intel': 'Quartus\'s boards', 'examples-not-met': 'the warnings expected, none built', 'examples-tb-levels': 'the test benches, simulated',
    'examples-xst-registers': 'ISE\'s warnings, from the sources',
  };
  const names = Object.keys(repo).map(f => /^test\/(examples[^/]*)\.test\.js$/.exec(f)?.[1]).filter(Boolean);
  assert.deepEqual(names.filter(t => !familiesOf(t).length).sort(), Object.keys(NONE).sort());
  // every flow file is one family's, or the flow's of them all
  const src = 'packages/silinx-fpga/src/';
  const flows = Object.keys(repo).filter(f => f.startsWith(`${src}open-flow-`)).map(f => f.slice(src.length));
  assert.deepEqual(flows.filter(f => all.filter(fam => fam.own.test(f)).length !== 1).sort(), ['open-flow-backends.js', 'open-flow-core.js', 'open-flow-reports.js', 'open-flow-steps.js']);
  const deps = Object.fromEntries(Object.entries(repo).map(([f, t]) => [f, imports(t).map(s => path.posix.join(path.posix.dirname(f), s))]));
  const of = (...changed) => familyExamples(changed.map(f => src + f), deps, () => built);
  for (const [f, id] of [['qsf.js', 'cyclone5'], ['cst.js', 'gowin'], ['ccf.js', 'gatemate'], ['pdc.js', 'nexus'], ['fpga/xc7/fasm.js', 'xc7'], ['fpga/s6/bitgen.js', 'spartan6'], ['fpga/bitgen.js', 'spartan3e']])
    assert.deepEqual(of(f), [...built[id]].sort(), f);
  // shared by every family: its quick files alone, under 45 minutes of tests, no family's whole
  const quick = [...new Set(all.map(f => f.quick))].sort();
  for (const f of ['open-flow-core.js', 'open-flow-backends.js', 'synth-open.js', 'power.js']) assert.deepEqual(of(f), quick, f);
  const timings = readTimings();
  assert.ok(quick.reduce((s, t) => s + (timings[t] ?? 0), 0) < 45 * 60, 'the quick files\' time');
  // #9336's change (180cd1c4): the examples it broke on the DE0-CV and the DE10-Nano (examples-cyclone5) and the DE1-SoC (-2)
  const { unit } = relatedTests(repo, [`${src}mistral-constraints.js`, `${src}open-flow-mistral.js`, 'test/mistral-constraints.test.js']);
  for (const t of ['examples-cyclone5', 'examples-cyclone5-2', 'examples-sv-cyclone5']) assert.ok(unit.includes(`test/${t}.test.js`), t);
  for (const t of ['examples-ecp5', 'examples-gowin', 'examples-atlys']) assert.ok(!unit.includes(`test/${t}.test.js`), `not ${t}`);
  // #9406's: seven families' flows and what they share, each family's builds, the iCE40's in the Nexys3's file
  const its = of('nextpnr-timing.js', ...['ecp5', 'gatemate', 'gowin', 'ice40', 'machxo2', 'nexus', 'xc7'].map(f => `open-flow-${f}.js`));
  for (const id of ['ice40', 'ecp5', 'machxo', 'gatemate', 'nexus', 'gowin', 'xc7']) for (const t of built[id]) assert.ok(its.includes(t), `${id}: ${t}`);
  for (const t of ['examples', 'examples-atlys', 'examples-cyclone5']) assert.ok(!its.includes(`test/${t}.test.js`), `not ${t}`);
});

test('related tests: a renamed file is changed under both its names, so a test that still names the old one is selected (#9445)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-related-'));
  try {
    const git = (...a) => execFileSync('git', ['-c', 'user.name=x', '-c', 'user.email=x@localhost', '-c', 'commit.gpgsign=false', ...a], { cwd: dir, stdio: 'pipe' });
    const text = Array.from({ length: 30 }, (_, i) => `export const n${i} = ${i};`).join('\n');
    git('init', '-q');
    fs.mkdirSync(path.join(dir, 'core'));
    fs.writeFileSync(path.join(dir, 'core/old.js'), text);
    fs.writeFileSync(path.join(dir, 'core/gone.js'), 'x\n');
    git('add', '.'); git('commit', '-qm', 'a');
    git('mv', 'core/old.js', 'core/new.js'); git('rm', '-q', 'core/gone.js'); git('commit', '-qm', 'b');
    const changed = changedFiles('HEAD~1', 'HEAD', dir);
    assert.deepEqual(changed, ['core/gone.js', 'core/new.js', 'core/old.js']);
    const files = { 'core/new.js': text, 'test/a.test.js': "import '../core/old.js';", 'test/b.test.js': "read('core/old.js');", 'test/c.test.js': "import '../core/other.js';" };
    assert.deepEqual(relatedTests(files, changed).unit, ['test/a.test.js', 'test/b.test.js']);
    assert.equal(changedFiles('no-such-base', 'HEAD', dir), null);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('related tests: a page script with no UI test of its name selects the nearest by name (#9446)', () => {
  const ui = (...names) => Object.fromEntries(names.map(n => [`test/ui/${n}.test.js`, '']));
  const near = (name, tests) => nearestUiTests(`web/js/${name}.js`, tests).map(t => t.slice(8, -8));
  const tests = ui('petri', 'petri-fsm', 'try-routine', 'try-it', 'coverage-report', 'merge-view', 'merge-contribution', 'fsm', 'i18n-messages', 'sch-a', 'sch-b', 'sch-c', 'sch-d', 'sch-e');
  assert.deepEqual(near('petri-pointer', tests), ['petri']);
  assert.deepEqual(near('try-routine-ui', tests), ['try-routine']);
  assert.deepEqual(near('coverage-ui', tests), ['coverage-report']);
  assert.deepEqual(near('merge-dialog', tests), ['merge-contribution', 'merge-view']);
  // its own test's name, the labels, too many of a beginning, none of it, no page script: none
  for (const n of ['fsm', 'i18n-fsm', 'sch-view', 'about-dialog', 'petrify']) assert.deepEqual(near(n, tests), [], n);
  assert.deepEqual(nearestUiTests('core/petri-pointer.js', tests), []);
  assert.equal(NEAR_UI_TESTS, 4);
  // on the repository: the audit's three, each with its nearest among the selected (the exact choice is asserted above: a new UI
  // test that imports or names the script is rightly selected too, #11734), a removed script none
  const repo = repository(), of = f => relatedTests(repo, [`web/js/${f}.js`]).ui;
  for (const [f, t] of [['petri-pointer', 'petri'], ['try-routine-ui', 'try-routine'], ['coverage-ui', 'coverage-report']]) assert.ok(of(f).includes(`test/ui/${t}.test.js`), `${f}: ${of(f)}`);
  assert.deepEqual(of('petri-no-such-script'), []);
});

test('#11520 related tests: a UI test that names a page script by its path in a comment is selected when the script changes; not a hub\'s', () => {
  const files = {
    'web/js/task-rows.js': '', 'web/js/hub.js': '', 'core/rows.js': '',
    'test/ui/trees.test.js': '// The trees of the tabs (web/js/hub.js, web/js/task-rows.js) as the Design pane\'s\n',
    'test/ui/sentence.test.js': '// The rows of web/js/task-rows.js.\n',
    'test/ui/others.test.js': '// web/js/task-rows.json, web/js/task-rows.js-old, old/web/js/task-rows.js, my-web/js/task-rows.js, web/js/more-task-rows.js, task-rows.js, core/rows.js\n',
    'test/rows.test.js': '// web/js/task-rows.js\n',
  };
  const of = (...changed) => relatedTests(files, changed, { hubs: ['web/js/hub.js'] });
  assert.deepEqual(of('web/js/task-rows.js'), { unit: [], ui: ['test/ui/sentence.test.js', 'test/ui/trees.test.js'] });
  // a hub: the nightly's (#4166); a module of core/ named in a comment: as before
  assert.deepEqual(of('web/js/hub.js').ui, []);
  assert.deepEqual(of('core/rows.js').ui, []);
  // on the repository: the two that #11282's and #11307's pull requests did not run
  const repo = repository();
  assert.ok(relatedTests(repo, ['web/js/tree-badges.js']).ui.includes('test/ui/task-trees-bench.test.js'));
  assert.ok(relatedTests(repo, ['web/js/task-hierarchy.js']).ui.includes('test/ui/view-trees.test.js'));
});

test('related tests: a core change selects the unit tests that reach it through a page module\'s wrapper (#9472)', () => {
  const page = "import { check, other as o } from '/core/check.js';\nimport { size } from '/core/size.js';\nexport const pcf = (text, ports = [], opts) => check('pcf', text, { ports, ...opts });\nexport function f() { return size(1); }\n";
  assert.deepEqual(wrapped(page), ['/core/check.js']);
  assert.deepEqual(wrapped("import { a as b } from './a.js';\nexport const c = async x => b(x);\n"), ['./a.js']);
  assert.deepEqual(wrapped("import { a } from './a.js';\nexport const c = a(1);\nconst d = x => a(x);\n"), []);
  const files = { 'core/check.js': '', 'core/size.js': '', 'web/js/page.js': page, 'web/js/ui.js': page, 'test/page.test.js': "await import('../web/js/page.js');", 'test/ui-x.test.js': "import '../web/js/ui.js';" };
  assert.deepEqual(relatedTests(files, ['core/check.js']).unit, ['test/page.test.js']);
  // (a module it only uses inside a function: its importers' tests, not selected, as before)
  assert.deepEqual(relatedTests(files, ['core/size.js']).unit, []);
  // on the repository: the test 9414 broke
  assert.ok(relatedTests(repository(), ['core/constraints-check.js']).unit.includes('test/constraints-format.test.js'));
});

test('#9628 related tests: a family\'s flow module selects the MCP tests that run its flow on its boards', () => {
  const families = { a: { own: /^open-flow-a\.js$/, targets: ['A_TARGETS'], quick: 'test/examples-a.test.js' }, b: { own: /^open-flow-b\.js$/, targets: ['B_TARGETS'], quick: 'test/examples-a.test.js' } };
  const files = {
    'test/examples-lib.mjs': "export const A_TARGETS = [\n  { board: 'a1' }, { board: 'a2' },\n];\nexport const B_TARGETS = [\n  { board: 'b1' },\n];\n",
    'test/mcp-runs.test.js': "test('x', async () => {\n  await ok('set_design_properties', { project: 'p', board: 'a1' });\n  await ok('run_process', { project: 'p', process: 'bitstream' });\n});\n",
    // the board in a table, the run in a helper of the file, its process a variable
    'test/mcp-table.test.js': "const BOARDS = [\n  { board: 'a2' },\n  { board: 'b1' },\n];\nasync function run(process) {\n  return ok('run_process', { project: 'p', process });\n}\nfor (const b of BOARDS) {\n  test(b.board, () => run('timing'));\n}\n",
    // named and never run: in another test, refused, a process that is no flow's, in a comment; no board
    'test/mcp-apart.test.js': "test('lists', () => ok('list_devices', { board: 'a1' }));\ntest('runs', () => ok('run_process', { project: 'p', process: 'implement' }));\n",
    'test/mcp-refused.test.js': "test('x', async () => {\n  await ok('set_design_properties', { board: 'a1' });\n  await fails('run_process', { project: 'p', process: 'power' }, 'no step');\n});\n",
    'test/mcp-firmware.test.js': "test('x', () => ok('run_process', { board: 'a1', process: 'firmware' }));\n",
    'test/mcp-comment.test.js': "test('x', () => {\n  // as 'a1'\n  return ok('run_process', { project: 'p', process: 'implement' });\n});\n",
    'test/other.test.js': "test('x', () => ok('run_process', { board: 'a1', process: 'implement' }));\n",
  };
  assert.deepEqual(mcpFlowTests(files, families), { a: ['test/mcp-runs.test.js', 'test/mcp-table.test.js'], b: ['test/mcp-table.test.js'] });
  // the repository's: #9541's change selects the two files it broke; a module every family shares, none
  const repo = repository(), of = f => relatedTests(repo, [`packages/silinx-fpga/src/${f}`]).unit;
  const gowin = of('open-flow-gowin.js'), core = of('open-flow-core.js'), byFamily = mcpFlowTests(repo);
  assert.deepEqual(byFamily.gowin, ['test/mcp-gowin.test.js', 'test/mcp-nextpnr-reports.test.js']);
  for (const t of byFamily.gowin) assert.ok(gowin.includes(t) && !core.includes(t), t);
  for (const [id, t] of [['ice40', 'ice40'], ['ecp5', 'ecp5'], ['machxo', 'machxo2'], ['gatemate', 'gatemate'], ['nexus', 'nexus'], ['spartan6', 'mimas-v2'], ['xc7', 'xc7']])
    assert.ok(byFamily[id].includes(`test/mcp-${t}.test.js`), id);
  // bounded: no family's take more than seven minutes (five until #10331: the Spartan-3E's 302 s once every file of theirs was
  // measured, test/mcp-circuit-to-sch.test.js among them; six until #12061: 363 s, two files more measured)
  const timings = readTimings();
  for (const [id, l] of Object.entries(byFamily)) assert.ok(l.reduce((a, t) => a + (timings[t] ?? 0), 0) < 420, id);
});

test('#9808 related tests: a module of a family\'s flow that the browser\'s worker loads selects the family\'s UI test in the worker', () => {
  const src = 'packages/silinx-fpga/src/', ui = (...names) => names.map(n => `test/ui/flow-worker-${n}.test.js`);
  const repo = repository(), of = f => relatedTests(repo, [src + f]).ui.filter(t => /flow-worker/.test(t));
  assert.deepEqual(of('nextpnr-gowin-io.js'), ui('gowin'), 'PR 9665\'s');
  // every module, by the function alone (its absolute imports as the page's)
  const at = (f, s) => (s.startsWith('/js/') ? `web${s}` : s.startsWith('/') ? s.slice(1) : path.posix.join(path.posix.dirname(f), s));
  const deps = Object.fromEntries(Object.entries(repo).map(([f, t]) => [f, [...imports(t), ...(f.startsWith('web/js/') ? pageImports(t) : [])].map(s => at(f, s))]));
  const its = (...changed) => flowWorkerTests(changed.map(f => src + f), deps);
  for (const [f, n] of [['open-flow-gowin.js', 'gowin'], ['cst.js', 'gowin'], ['open-flow-ecp5.js', 'ecp5'], ['nextpnr-ecp5-io.js', 'ecp5'], ['open-flow-ice40.js', 'ice40'],
    ['pcf.js', 'ice40'], ['open-flow-gatemate.js', 'gatemate'], ['ccf.js', 'gatemate'], ['open-flow-machxo2.js', 'machxo2']]) assert.deepEqual(its(f), ui(n), f);
  assert.deepEqual(its('lpf.js'), ui('ecp5', 'machxo2'), 'two families\'');
  assert.deepEqual(its('open-flow-core.js'), ui('backend'), 'every family\'s: the short one alone');
  assert.deepEqual(its('open-flow-gowin.js', 'open-flow-core.js'), ui('backend', 'gowin'));
  // the server's, which the worker does not load; a family with no such test; no module of the toolchain
  for (const f of ['nextpnr-gowin-node.js', 'open-flow-xc7.js', 'open-flow-s6.js', 'open-flow-nextpnr.js']) assert.deepEqual(its(f), [], f);
  assert.deepEqual(flowWorkerTests(['core/circuit.js', 'web/js/open-flow-worker.js'], deps), []);
  // each family's file is there, and each file is a family's or the shared one
  const files = Object.keys(repo).filter(f => /^test\/ui\/flow-worker-/.test(f)).sort();
  assert.deepEqual([...ui('backend'), ...Object.values(FAMILY_FLOWS).flatMap(f => f.worker ?? [])].sort(), files);
});

// (the modules' names below made by js(): one quoted whole would select this file, 14 minutes, for each change of the module)
const js = (name) => `${name}.js`;

// #10211: PR 10137 (1a9ef504b) changed the Spartan-3E's static timing and broke test/sim-model-par-vga.test.js, which reaches
// it through core/flow-ide.js only; so did #10200's own correction, of core/sim-model.js
test('#10211 related tests: the static timing or the post-place & route model selects the short timed simulation and vga-fpga\'s', () => {
  const files = { [js('core/sdf')]: '', [js('core/sdf-other')]: '', [js('packages/silinx-fpga/src/fpga/timing')]: '', [js('packages/silinx-fpga/src/fpga/s6/timing')]: '',
    ...Object.fromEntries(TIMED_MODEL_TESTS.map((t) => [t, ''])), 'test/sim-model-par-micro80.test.js': '' };
  for (const f of ['core/sdf', 'packages/silinx-fpga/src/fpga/timing'].map(js)) assert.deepEqual(relatedTests(files, [f]).unit, [...TIMED_MODEL_TESTS].sort(), f);
  // not another module of such a name, nor the Spartan-6's timing (those examples are the Spartan-3E's)
  for (const f of ['core/sdf-other', 'packages/silinx-fpga/src/fpga/s6/timing'].map(js)) assert.deepEqual(relatedTests(files, [f]).unit, [], f);
  // the repository: each named module and test there; PR 10137's files
  const repo = repository(), fpga = 'packages/silinx-fpga/src/fpga/';
  for (const t of TIMED_MODEL_TESTS) assert.ok(repo[t] != null, t);
  assert.deepEqual(Object.keys(repo).filter((f) => TIMED_MODEL.test(f)).sort(),
    [...['core/sdf', 'core/sim-model'].map(js), ...['timing-arcs', 'timing-checks', 'timing-clocks', 'timing-reach', 'timing'].map((n) => js(fpga + n))]);
  const { unit } = relatedTests(repo, ['timing-arcs', 'timing'].map((n) => js(fpga + n)));
  for (const t of TIMED_MODEL_TESTS) assert.ok(unit.includes(t), t);
  assert.ok(!unit.includes('test/sim-model-par-micro80.test.js'), 'the longer ones are the nightly\'s');
  assert.ok(!unit.includes('test/related-tests.test.js'), 'nor this file, by a name in it');
});

// #10065: PR 10017 changed server/own-model.js and server/mcp-bench-sim.js, which try_it runs; their tools' MCP tests are over
// MCP_TOOL_TESTS, so none was selected, and test/mcp-try-it.test.js failed on main
test('#10065 related tests: over MCP_TOOL_TESTS, the MCP tests named after a tool or the changed module are still selected', () => {
  const tests = ['test/mcp-try-it.test.js', 'test/mcp-try-it-board.test.js', 'test/mcp-try-items.test.js', 'test/mcp-try-own-model.test.js', 'test/mcp-a.test.js', 'test/own-model.test.js'];
  assert.deepEqual(namedToolTests(js('server/own-model'), ['try_it'], tests), ['test/mcp-try-it.test.js', 'test/mcp-try-it-board.test.js', 'test/mcp-try-own-model.test.js']);
  assert.deepEqual(namedToolTests('server/mcp-a.js', ['other'], tests), ['test/mcp-a.test.js']);
  assert.deepEqual(namedToolTests('core/x.js', ['other'], tests), []);
  // more than NAMED_TOOL_TESTS: none
  const many = Array.from({ length: NAMED_TOOL_TESTS + 1 }, (_, i) => `test/mcp-try-it-${i}.test.js`);
  assert.equal(namedToolTests('core/x.js', ['try_it'], many.slice(1)).length, NAMED_TOOL_TESTS);
  assert.deepEqual(namedToolTests('core/x.js', ['try_it'], many), []);
  // the tools of the nearest modules: one import away, not two
  const above = { 'core/x.js': ['server/mcp-near.js', 'core/y.js'], 'core/y.js': ['server/mcp-far.js'] }, tool = (f) => f.startsWith('server/mcp-');
  assert.deepEqual(mcpToolModules('core/x.js', above, tool), ['server/mcp-far.js', 'server/mcp-near.js']);
  assert.deepEqual(mcpToolModules('core/x.js', above, tool, { nearest: true }), ['server/mcp-near.js']);
  assert.deepEqual(mcpToolModules('core/y.js', above, tool, { nearest: true }), ['server/mcp-far.js']);
  // the selection: a tool with more tests than MCP_TOOL_TESTS
  const files = { 'server/mcp-dev.js': "import { a } from '../core/apply.js';\nexport const T = [{ name: 'change_device', title: 'C' }];\n", 'core/apply.js': 'export const a = 1;\n',
    'test/mcp-change-device.test.js': "await call('change_device', {});\n", 'test/mcp-change-device-old.test.js': 'nothing of it;\n' };
  for (let i = 0; i < MCP_TOOL_TESTS; i++) files[`test/mcp-w${i}.test.js`] = "await call('change_device', {});\n";
  assert.deepEqual(relatedTests(files, ['core/apply.js']).unit, ['test/mcp-change-device.test.js'], 'one that calls no tool of it is not');
  // the repository: PR 10017's two modules
  const { unit } = relatedTests(repository(), ['server/own-model', 'server/mcp-bench-sim'].map(js));
  assert.ok(unit.includes('test/mcp-try-it.test.js'));
  assert.ok(unit.filter((t) => t.startsWith('test/mcp-')).length <= MCP_TOOL_TESTS, 'not all of them');
  assert.ok(!unit.includes('test/related-tests.test.js'), 'nor this file, by a name in it');
});

// #10010: an IC added to a list that core/circuit-parts.js spreads into PARTS broke the UI tests that count or check the whole
// library, three times (PRs 9669, 9877, 9933): none imports the list
test('#10010 related tests: a list of the circuit parts\' library selects the tests that read it whole and the lists\' UI tests', () => {
  const LIB = js('core/circuit-parts'), [ICS, MUX, LCD] = ['ics', 'mux', 'lcd'].map((n) => js(`core/circuit-${n}`));
  const files = {
    [LIB]: `import { ICS, dip } from '../${ICS}';\nimport { A as MUX } from '../${MUX}';\nimport { LCD } from '../${LCD}';\nconst OTHERS = [LCD];\nexport const PARTS = Object.fromEntries([...OTHERS, ...ICS, ...MUX].map((d) => [d.type, d]));\n`,
    [ICS]: '', [MUX]: '', [LCD]: '',
    // (each list and the LCD's module imported by a test of its own: else #3544's rule selects the library's importers)
    'test/lists.test.js': `import '../${ICS}';\nimport '../${LCD}';\n`,
    'test/whole.test.js': `import { PARTS } from '../${LIB}';\nfor (const d of Object.values(PARTS)) ok(d);\n`,
    'test/one.test.js': `import { PARTS } from '../${LIB}';\n// Object.values(PARTS)\nok(PARTS['7447']);\n`,
    'test/ui/order.test.js': `const { PART_ORDER } = await import('/${LIB}');\n`,
    'test/ui/circuit-mux.test.js': '', 'test/ui/circuit-lcd.test.js': '', 'test/ui/other.test.js': '',
  };
  assert.deepEqual(libraryLists(files[LIB]), [ICS, MUX]);
  assert.deepEqual(libraryLists(undefined), []);
  assert.deepEqual(relatedTests(files, [ICS]), { unit: ['test/lists.test.js', 'test/whole.test.js'], ui: ['test/ui/circuit-mux.test.js', 'test/ui/order.test.js'] });
  // a core module that is no list: the UI test of its name alone
  assert.deepEqual(relatedTests(files, [LCD]), { unit: ['test/lists.test.js'], ui: ['test/ui/circuit-lcd.test.js'] });
  // the repository: the lists read from the code, the three pull requests' among them; PR 9933's, the tests they broke
  const repo = repository(), lists = libraryLists(repo[LIB]);
  for (const n of ['ics', 'msi', 'seq', 'model-ics', 'model-counters', 'model-shift', 'model-decoders', 'model-mux', 'model-memory']) assert.ok(lists.includes(js(`core/circuit-${n}`)), n);
  const { unit, ui } = relatedTests(repo, ['model-counters', 'model-decoders', 'model-mux'].map((n) => js(`core/circuit-${n}`)));
  for (const t of ['circuit-parts', 'circuit-model-memory', 'circuit-model-mux', 'circuit-aoi']) assert.ok(ui.includes(`test/ui/${t}.test.js`), t);
  for (const t of ['circuit-to-sch', 'circuit-to-sch-sim']) assert.ok(unit.includes(`test/${t}.test.js`), t);
  assert.ok(!unit.includes('test/related-tests.test.js'), 'nor this file, by a name in it');
});
