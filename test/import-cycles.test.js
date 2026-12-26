// The modules' import cycles (#10853's phase 4, the audit's 2.7): the static imports of core/, web/js, server/ and the
// packages' src/ make groups whose modules all reach each other; how many groups there are, and the largest of each, may go
// down, never up. A module of a large one cannot be read, tested or loaded without the others. A change that goes over: the
// shared helper in a small module of its own, what is defined later passed in, or an import() where it is first used.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
// The largest cycle's size, MARGIN above what it was (61, 17, 14, 3 and 8 modules on 2026-12-26), so that two pull requests
// that each add a module to one do not fail each other. A number goes down whenever its cycle shrinks (the test says it);
// the number of cycles has no margin.
const MARGIN = 4;
const LIMITS = { 'web/js': 65, core: 21, 'packages/silinx-fpga': 18, server: 7, others: 12 }, GROUPS = 52;

/** The static imports of a module's text, `export … from` too; not import(), nor a comment's. */
const importsOf = (text) => [...text.matchAll(/^(?:import|export)\s(?:[^'"`;]*?\sfrom\s*)?['"]([^'"]+)['"]/gm)].map((m) => m[1]);
/** The file a specifier names from `from`: /core/…, /packages/… and /js/… as the page's server gives them; null, a package's. */
const fileOf = (from, spec) => (spec.startsWith('/js/') ? `web${spec}` : spec.startsWith('/') ? spec.slice(1)
  : spec.startsWith('.') ? path.posix.normalize(path.posix.join(path.posix.dirname(from), spec)) : null);

/** The cycles of { module: [the modules it imports] }: the groups of two or more that all reach each other, the largest first
 *  (Tarjan's strongly connected components, without recursion). */
function cycles(deps) {
  const index = new Map(), low = new Map(), stack = [], on = new Set(), out = [];
  for (const root of deps.keys()) {
    if (index.has(root)) continue;
    const work = [[root, 0]];
    while (work.length) {
      const top = work.at(-1), [v, k] = top;
      if (k === 0) { index.set(v, index.size); low.set(v, index.get(v)); stack.push(v); on.add(v); }
      const w = deps.get(v)[k];
      if (w !== undefined) {
        top[1]++;
        if (!index.has(w)) work.push([w, 0]);
        else if (on.has(w)) low.set(v, Math.min(low.get(v), index.get(w)));
        continue;
      }
      work.pop();
      if (work.length) { const [p] = work.at(-1); low.set(p, Math.min(low.get(p), low.get(v))); }
      if (low.get(v) !== index.get(v)) continue;
      const group = stack.splice(stack.indexOf(v));
      for (const x of group) on.delete(x);
      if (group.length > 1) out.push(group.sort());
    }
  }
  return out.sort((a, b) => b.length - a.length);
}

test('what a cycle is: modules that all reach each other, one that only imports them out of it', () => {
  const of = (o) => cycles(new Map(Object.entries(o)));
  assert.deepEqual(of({ a: ['b'], b: ['c'], c: [] }), []);
  assert.deepEqual(of({ a: ['b'], b: ['a'], c: ['a'] }), [['a', 'b']]);
  assert.deepEqual(of({ a: ['b', 'd'], b: ['c'], c: ['a', 'd'], d: ['e'], e: ['d'], f: ['a', 'e'] }), [['a', 'b', 'c'], ['d', 'e']]);
  assert.deepEqual(of({ a: ['b'], b: ['c', 'd'], c: ['a'], d: ['b'] }), [['a', 'b', 'c', 'd']], 'two that share a module: one');
  assert.deepEqual(importsOf("import { a } from './a.js';\nimport './b.js';\nexport { c } from '/core/c.js';\n// import './d.js';\nconst e = () => import('./e.js');\nimport {\n  f,\n} from './f.js';\n"), ['./a.js', './b.js', '/core/c.js', './f.js']);
  assert.deepEqual([fileOf('web/js/x.js', './y.js'), fileOf('web/js/x.js', '/core/z.js'), fileOf('web/js/x.js', '/js/w.js'), fileOf('server/x.js', 'node:fs')], ['web/js/y.js', 'core/z.js', 'web/js/w.js', null]);
});

test('no import cycle larger than its limit, and no more of them', () => {
  const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', 'core', 'web/js', 'server', 'packages'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 })
    .split('\n').filter((f) => /^(?:core|web\/js|server)\/.*\.js$|^packages\/[^/]+\/src\/.*\.js$/.test(f) && fs.existsSync(ROOT + f));
  assert.ok(files.length > 2000, `${files.length} files`);
  const known = new Set(files);
  const found = cycles(new Map(files.map((f) => [f, importsOf(fs.readFileSync(ROOT + f, 'utf8')).map((s) => fileOf(f, s)).filter((x) => known.has(x))])));
  // (a cycle's part: its first module's; the layers keep one from crossing them, test/layering.test.js)
  const part = (f) => Object.keys(LIMITS).find((p) => f.startsWith(`${p}/`)) ?? 'others';
  const largest = Object.fromEntries(Object.keys(LIMITS).map((p) => [p, found.find((c) => part(c[0]) === p) ?? []]));
  for (const [p, limit] of Object.entries(LIMITS)) assert.ok(largest[p].length <= limit, `${p}: a cycle of ${largest[p].length} modules, ${limit} at most: ${largest[p].join(', ')}`);
  assert.ok(found.length <= GROUPS, `${found.length} cycles, ${GROUPS} at most`);
  for (const [p, limit] of Object.entries(LIMITS)) assert.ok(largest[p].length >= limit - MARGIN, `${p}: its largest cycle has ${largest[p].length} modules now: lower its limit to ${largest[p].length + MARGIN}`);
});
