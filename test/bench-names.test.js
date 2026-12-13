// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The engine's modules renamed into the bench's words (#7926, the System's retirement, #7925): each old module stays
// one release as a re-export of its new one, for the branches that still import it there. Every name the old module
// exported is still exported there, the same binding as the new module's; the old module holds nothing of its own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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
    const a = await import(path.join(ROOT, old)), b = await import(path.join(ROOT, nw));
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

test('no module of the repository imports a renamed module by its old place but the others\' files', () => {
  // (the files other work changes at the same time keep the old places until it lands: #7926's last part)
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
    for (const m of t.matchAll(/\bfrom\s*['"](\.{1,2}\/[^'"]+)['"]|\bimport\(\s*['"](\.{1,2}\/[^'"]+)['"]/g)) {
      const p = path.posix.normalize(path.posix.join(path.posix.dirname(f), m[1] ?? m[2]));
      if (olds.has(p)) users.push(`${f} -> ${p}`);
    }
  }
  assert.deepEqual(users.filter((u) => !LATER.some((l) => u.startsWith(l))), []);
});

// the files other work is changing tonight (#8232, #8234, #8236, #8241, the Show inside's): their imports are renamed in
// #7926's last part, after they land; this list then empties
const LATER = [
  'core/system-top.js', 'core/system-program.js', 'core/system-usb.js', 'core/module-moves.js',
  'server/system-program.js', 'server/mcp-system-top.js', 'server/projects.js',
  'web/js/design-system.js', 'web/js/system-top-ui.js', 'web/js/system-program-ui.js', 'web/js/circuit-node-props.js',
  'test/system-usb.test.js', 'test/mcp-system-top.test.js', 'test/system-top.test.js', 'test/ui/circuit-node-psclocks-usb.test.js',
  'test/ui/system-boards.test.js', 'test/ui/library-top-node.test.js', 'test/ui/system-top.test.js',
  'core/board-chip-', 'web/js/circuit-draw-board',   // (a name's beginning: the Show inside's modules)
];
