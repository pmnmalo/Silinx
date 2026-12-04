// Exports nothing imports (#3543): a module of server/, core/, web/, bin/, scripts/ or a package's src/ exports a name
// only when another module (or a test, a script, a workflow, a page) uses it. A name used only in its own file is not
// exported; one used nowhere is removed. The packages' public API (silinx-fpga's entries, src/index.js, parts.js,
// node.js) is used by definition. LEFT lists the exceptions, each with its reason; it only shrinks (as
// test/code-size.test.js's list).
//
// What counts as a use: a named import (`import { a } from`), a named re-export (`export { a } from`), and, for a
// module named in a file otherwise (a namespace import, a dynamic import, `export *`, a path in a test, a page or a
// workflow), the module's exported names that the file holds as words. web/js/api-local.js stands in for api.js in
// the standalone build: a use of api.js's name is one of its too.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

// the exceptions, `file: 'names'`
const LEFT = {
  // kept for compatibility, as its comment says (the Spartan-3E-only view of the database)
  'core/devices.js': 'DEVICES',
  // declared with MIN_ZOOM (`export const MAX_ZOOM = …, MIN_ZOOM = …`), which test/tasks.test.js reads: the check
  // takes a declaration's first name only
  'web/js/tasks-emu.js': 'MAX_ZOOM',
  // not a module of its own: appended to the MicroPython build's micropython.mjs (scripts/micropython-wasm/build.sh,
  // #5658), imported from that file
  'scripts/micropython-wasm/silinx-api.js': 'runPythonSuspending',
  // style-mod's class for @codemirror/view, which imports it by web/index.html's import map (a scope, #6926)
  'web/js/style-mod-adopted.js': 'StyleModule',
};

const PUBLIC = ['packages/silinx-fpga/src/index.js', 'packages/silinx-fpga/src/parts.js', 'packages/silinx-fpga/src/node.js'];
// a module's pins, `export const PINNED` (#5649): scripts/check-pins.mjs finds and imports every module that declares
// them (collectDeclared), without naming it
const DECLARED = { by: 'scripts/check-pins.mjs', name: 'PINNED' };
// (the Cloudflare relay's copies of core/'s modules, #4541: core/'s own are checked)
const CHECKED = f => (/^(server|core|web|bin|scripts)\//.test(f) || /^packages\/[^/]+\/(src|bin)\//.test(f)) && !f.startsWith('packages/silinx-relay-cloudflare/src/core/');
const SKIP = new Set(['node_modules', '.git', '.claude', 'devices', 'dist']);

/** The exports of the files (path -> text) that nothing uses: `file name` each. */
function unusedExports(text) {
  const resolve = (from, spec) => {
    let p;
    if (spec.startsWith('.')) p = path.posix.normalize(path.posix.join(path.posix.dirname(from), spec));
    else if (/^\/(core|packages|server)\//.test(spec)) p = spec.slice(1);
    else if (spec.startsWith('/')) p = 'web' + spec;   // (a page's /js/…)
    else if (spec === 'silinx-fpga') p = 'packages/silinx-fpga/src/index.js';
    else if (/^silinx-fpga\/(parts|node)$/.test(spec)) p = `packages/silinx-fpga/src/${spec.split('/')[1]}.js`;
    else return null;
    p = p.replace(/^(\.\.\/)+/, '');
    return text.has(p) ? p : null;
  };
  // each file's own exports (name -> local name), its named re-exports [name, from, its name there], its `export *`
  const defs = new Map(), reexp = new Map(), stars = new Map();
  for (const [f, t] of text) {
    const d = new Map(), r = [], s = [];
    // (the names it imports: an export list of one of them is a re-export, a moved module's old place's)
    const imported = new Map();
    for (const m of t.matchAll(/\bimport\s+(?:[\w$]+\s*,\s*)?\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/g)) {
      for (const part of m[1].split(',').map(x => x.trim()).filter(Boolean)) {
        const [a, b = a] = part.split(/\s+as\s+/).map(x => x.trim());
        imported.set(b, [resolve(f, m[2]), a]);
      }
    }
    for (const m of t.matchAll(/^export\s+(?:async\s+)?(?:function\s*\*?|const|let|var|class)\s+([A-Za-z_$][\w$]*)/gm)) d.set(m[1], m[1]);
    for (const m of t.matchAll(/^export\s*\{([^}]*)\}\s*(from\s*['"]([^'"]+)['"])?/gm)) {
      for (const part of m[1].split(',').map(x => x.trim()).filter(Boolean)) {
        const [a, b = a] = part.split(/\s+as\s+/).map(x => x.trim());
        if (m[2]) r.push([b, resolve(f, m[3]), a]);
        else if (imported.has(a)) r.push([b, ...imported.get(a)]);
        else d.set(b, a);
      }
    }
    for (const m of t.matchAll(/\bexport\s*\*\s*(as\s+\w+\s*)?from\s*['"]([^'"]+)['"]/g)) { const to = resolve(f, m[2]); if (to) s.push([to, !!m[1]]); }
    defs.set(f, d); reexp.set(f, r); stars.set(f, s);
  }
  const used = new Map([...text.keys()].map(f => [f, new Set()]));
  const mark = (f, n, seen = new Set()) => {
    if (!f || seen.has(`${f}:${n}`)) return;
    seen.add(`${f}:${n}`);
    used.get(f).add(n);
    if (f === 'web/js/api.js') mark('web/js/api-local.js', n, seen);
    for (const [b, to, a] of reexp.get(f)) if (b === n) mark(to, a, seen);
    for (const [to, ns] of stars.get(f)) if (!ns) mark(to, n, seen);
  };
  const exported = (f, seen = new Set()) => {
    if (seen.has(f)) return [];
    seen.add(f);
    return [...defs.get(f).keys(), ...reexp.get(f).map(x => x[0]), ...stars.get(f).flatMap(([to]) => exported(to, seen))];
  };
  for (const r of reexp.values()) for (const [, to, a] of r) if (to) mark(to, a);
  for (const [f, t] of text) {
    const named = new Set();
    for (const m of t.matchAll(/\bimport\s+([\w$]+\s*,\s*)?\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/g)) {
      const to = resolve(f, m[3]);
      if (!to) continue;
      named.add(m[3]);
      for (const part of m[2].split(',').map(x => x.trim()).filter(Boolean)) mark(to, part.split(/\s+as\s+/)[0].trim());
    }
    for (const m of t.matchAll(/\bexport\s*\*\s*as\s+\w+\s*from\s*['"]([^'"]+)['"]/g)) { const to = resolve(f, m[1]); if (to) for (const n of exported(to)) mark(to, n); }
    let words = null;
    for (const m of t.matchAll(/['"`]([^'"`\n$]+?\.m?js)(?=[?'"`])/g)) {
      const quoted = m[1].replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
      if (named.has(m[1]) && !new RegExp(`import\\s+\\*|import\\s*\\(\\s*['"\`]${quoted}`).test(t)) continue;
      // (a bare name, a piece of a path.join: every module whose path ends so, #3734)
      const to = resolve(f, m[1]);
      const tos = to ? [to] : /^[\w.-]+(\/[\w.-]+)*$/.test(m[1]) ? [...text.keys()].filter(p => p.endsWith(`/${m[1]}`)) : [];
      words ??= new Set(t.match(/[A-Za-z_$][\w$]*/g));
      for (const p of tos) if (p !== f) for (const n of exported(p)) if (words.has(n)) mark(p, n);
    }
  }
  for (const e of PUBLIC) if (text.has(e)) for (const n of exported(e)) mark(e, n);
  if (text.has(DECLARED.by)) for (const [f, d] of defs) if (d.has(DECLARED.name)) mark(f, DECLARED.name);
  const out = [];
  for (const [f, d] of defs) if (CHECKED(f)) for (const n of d.keys()) if (!used.get(f).has(n)) out.push(`${f} ${n}`);
  return out;
}

/** The names a file takes from a dynamic import (`const { a, b } = await import(…)`) that the module it names
 *  (its last quoted .js / .mjs, a bare one by its path's ending) does not export: `file name (module)` each. */
function missingDynamicImports(text) {
  const out = [];
  for (const [f, t] of text) {
    for (const m of t.matchAll(/\bconst\s*\{([^}]*)\}\s*=\s*await\s+import\s*\(([^;\n]*)/g)) {
      const spec = [...m[2].matchAll(/['"`]([\w./-]+\.m?js)['"`]/g)].pop()?.[1];
      if (!spec) continue;
      const mods = spec.startsWith('.') ? [path.posix.normalize(path.posix.join(path.posix.dirname(f), spec))].filter(p => text.has(p))
        : [...text.keys()].filter(p => p.endsWith(`/${spec}`));
      if (mods.length !== 1 || /\bexport\s*\*/.test(text.get(mods[0]))) continue;
      const src = text.get(mods[0]);
      // (its exports: a declaration's names, `export const A = 1, B = 2` too; an export list's, as they are named out)
      const names = new Set();
      for (const d of src.matchAll(/^export\s+(?:async\s+)?(?:function\s*\*?|class)\s+([\w$]+)/gm)) names.add(d[1]);
      for (const d of src.matchAll(/^export\s+(?:const|let|var)\s+([^;]*)/gm)) for (const v of d[1].matchAll(/(?:^|,)\s*([A-Za-z_$][\w$]*)\s*=/g)) names.add(v[1]);
      for (const d of src.matchAll(/^export\s*\{([^}]*)\}/gm)) for (const p of d[1].split(',').map(x => x.trim()).filter(Boolean)) names.add(p.split(/\s+as\s+/).pop().trim());
      for (const part of m[1].split(',').map(x => x.trim()).filter(Boolean)) {
        const n = part.split(/\s*[:=]\s*/)[0].trim();
        if (!names.has(n)) out.push(`${f} ${n} (${mods[0]})`);
      }
    }
  }
  return out;
}

// (#5560: a hidden folder below the top ones, as another test's temporary one, test/.tmp-times-*, left: it may go
// between the listing and the reading)
function repository() {
  const walk = dir => fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap(e => {
    const rel = path.posix.join(dir, e.name);
    if (e.isDirectory()) return SKIP.has(e.name) || e.name.startsWith('.') ? [] : walk(rel);
    return /\.(m?js|cjs|html|ya?ml|md)$/.test(e.name) || e.name === 'package.json' ? [rel] : [];
  });
  const files = ['server', 'core', 'web', 'packages', 'bin', 'scripts', 'test', 'research', 'relay', 'docs', '.github']
    .filter(d => fs.existsSync(path.join(ROOT, d))).flatMap(walk).concat(['package.json']);
  return new Map(files.map(f => [f, fs.readFileSync(path.join(ROOT, f), 'utf8')]));
}

test('no module exports a name nothing else uses, but the reviewed exceptions (#3543)', () => {
  const found = unusedExports(repository()).sort();
  const left = Object.entries(LEFT).flatMap(([f, ns]) => ns.split(' ').map(n => `${f} ${n}`)).sort();
  // (a name here and not in LEFT: un-export it, or remove it if its own file does not use it either; one in LEFT and
  // no longer found: take it out of LEFT)
  assert.deepEqual(found.filter(x => !left.includes(x)), [], 'exported, used by no other module');
  assert.deepEqual(left.filter(x => !found.includes(x)), [], 'in LEFT, no longer an unused export');
});

test('#5560 another test\'s temporary folder under test/ (.tmp-*) is not scanned: it may be removed meanwhile', () => {
  const dir = fs.mkdtempSync(path.join(ROOT, 'test', '.tmp-unused-'));
  try {
    fs.writeFileSync(path.join(dir, 'lib.mjs'), 'export const gone = 1;\n');
    const files = [...repository().keys()];
    assert.deepEqual(files.filter(f => f.includes('/.tmp-')), []);
    assert.ok(files.includes('test/unused-exports.test.js') && files.includes('.github/workflows/ci.yml'), 'the rest scanned');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('every name taken from a dynamic import is one its module exports (#3734)', () => {
  assert.deepEqual(missingDynamicImports(repository()), []);
  const files = new Map(Object.entries({
    'scripts/fetch.mjs': 'export async function fetchIt() {}\nexport const PIN = 1, DIRS = [];\nconst hidden = 2;\nexport { hidden as shown };',
    'test/corpus/run.mjs': "const { fetchIt, DIRS, PIN, shown, hidden } = await import(pathToFileURL(path.join(HERE, '..', '..', 'scripts', 'fetch.mjs')).href);",
    'core/c.js': "const { fetchIt: f, gone } = await import('../scripts/fetch.mjs');",
  }));
  assert.deepEqual(missingDynamicImports(files), ['test/corpus/run.mjs hidden (scripts/fetch.mjs)', 'core/c.js gone (scripts/fetch.mjs)']);
});

test('the check finds an export nothing uses, and sees each kind of use (#3543)', () => {
  const files = new Map(Object.entries({
    'core/a.js': 'export const A = 1;\nexport function unused() {}\nexport const viaNs = 2, viaDyn = 3;\nexport { A as B };\nexport const RE = 4;',
    'core/b.js': "import { A } from './a.js';\nimport * as M from './a.js';\nM.viaNs;\nexport { RE } from './a.js';",
    'core/c.js': "const { viaDyn } = await import('./a.js');\nexport const own = 1;\nown;",
    'core/old.js': "import { moved, gone } from './new.js';\nexport { moved };",
    'core/new.js': 'export const moved = 1, gone = 2;',
    'web/js/api.js': 'export const followJob = 1;',
    'web/js/api-local.js': 'export const followJob = 2;\nexport const extra = 3;',
    'web/js/x.js': "import { followJob } from './api.js';",
    'packages/silinx-fpga/src/index.js': "export * from './deep.js';",
    'packages/silinx-fpga/src/deep.js': 'export const api = 1;',
    'test/t.test.js': "import { B } from '../core/a.js';",
    // a module named by the pieces of its path (test/corpus/run-corpus.mjs's import of scripts/fetch-yosys-tests.mjs, #3734)
    'scripts/fetch.mjs': 'export async function fetchIt() {}\nexport const DIRS = [];\nexport const unseen = 1;',
    'test/corpus/run.mjs': "const { fetchIt, DIRS } = await import(pathToFileURL(path.join(HERE, '..', '..', 'scripts', 'fetch.mjs')).href);",
  }));
  assert.deepEqual(unusedExports(files).sort(), ['core/a.js unused', 'core/c.js own', 'scripts/fetch.mjs unseen', 'web/js/api-local.js extra']);
});

test('#5649 a module\'s PINNED is used when check-pins, which imports every module declaring one, is there', () => {
  const files = new Map(Object.entries({
    'core/pinned.js': "export const PINNED = [{ kind: 'reported' }];\nexport const TAG = '1.0';",
    'scripts/check-pins.mjs': 'export const x = 1;\nx;',
    'test/t.test.js': "import { x } from '../scripts/check-pins.mjs';",
  }));
  assert.deepEqual(unusedExports(files), ['core/pinned.js TAG'], 'PINNED used, another name of the module not');
  files.delete('scripts/check-pins.mjs');
  assert.deepEqual(unusedExports(files).sort(), ['core/pinned.js PINNED', 'core/pinned.js TAG'], 'without check-pins, unused');
});
