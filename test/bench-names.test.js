// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The engine's modules renamed into the bench's words (#7926, the System's retirement, #7925): each old module stays
// one release as a re-export of its new one, for the branches that still import it there. Every name the old module
// exported is still exported there, the same binding as the new module's; the old module holds nothing of its own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

/** The old modules re-exporting a new one: [old, new], each in the repository. */
function moved() {
  const out = [];
  for (const dir of ['core', 'server', 'web/js']) {
    for (const f of fs.readdirSync(path.join(ROOT, dir))) {
      if (!f.endsWith('.js')) continue;
      const t = fs.readFileSync(path.join(ROOT, dir, f), 'utf8');
      const m = /^\/\/ Moved to (\S+?\.js) \(#7926/m.exec(t);
      if (m) out.push([`${dir}/${f}`, m[1]]);
    }
  }
  return out;
}

test('every renamed module: its old place re-exports all of the new one\'s names, the same bindings', async () => {
  const pairs = moved();
  assert.ok(pairs.length > 0);
  for (const [old, nw] of pairs) {
    if (old.startsWith('web/')) continue;   // (a browser module: checked by its text below)
    const a = await import(pathToFileURL(path.join(ROOT, old))), b = await import(pathToFileURL(path.join(ROOT, nw)));   // (a URL: a Windows path is not one, #8315)
    assert.deepEqual(Object.keys(a).sort(), Object.keys(b).sort(), old);
    for (const k of Object.keys(b)) assert.equal(a[k], b[k], `${old} ${k}`);
  }
});

test('every renamed module: its old place holds only the re-export, in the new module\'s directory', () => {
  for (const [old, nw] of moved()) {
    assert.equal(path.posix.dirname(old), path.posix.dirname(nw), old);
    assert.ok(fs.existsSync(path.join(ROOT, nw)), nw);
    const code = fs.readFileSync(path.join(ROOT, old), 'utf8').split('\n').filter((l) => l.trim() && !l.startsWith('//'));
    const rel = './' + path.posix.basename(nw);
    assert.ok(code.length >= 1 && code.every((l) => l === `export * from '${rel}';` || l === `export { default } from '${rel}';`), old);
  }
});

test('no module of the repository imports a renamed module by its old place', () => {
  // (#7926's last part: the files other work was changing renamed too once it landed, no exception left)
  const olds = new Set(moved().map(([o]) => o));
  const files = [];
  const walk = (d) => { for (const e of fs.readdirSync(path.join(ROOT, d), { withFileTypes: true })) {
    if (e.isDirectory()) { if (!['node_modules', 'vendor', 'devices'].includes(e.name)) walk(`${d}/${e.name}`); }
    else if (/\.(m?js)$/.test(e.name)) files.push(`${d}/${e.name}`);
  } };
  for (const d of ['core', 'server', 'web/js', 'test', 'scripts', 'bin']) if (fs.existsSync(path.join(ROOT, d))) walk(d);
  const users = [];
  for (const f of files) {
    if (olds.has(f)) continue;
    const t = fs.readFileSync(path.join(ROOT, f), 'utf8');
    for (const m of t.matchAll(/\bfrom\s*['"]((?:\.{1,2}|\/js|\/core)\/[^'"]+)['"]|\bimport\(\s*['"]((?:\.{1,2}|\/js|\/core)\/[^'"]+)['"]/g)) {
      const s = m[1] ?? m[2];   // (a page's module by the server's path: /js/ is web/js/, /core/ core/)
      const p = s.startsWith('/js/') ? `web${s}` : s.startsWith('/core/') ? s.slice(1) : path.posix.normalize(path.posix.join(path.posix.dirname(f), s));
      if (olds.has(p)) users.push(`${f} -> ${p}`);
    }
  }
  assert.deepEqual(users, []);
});
