// What the release zip leaves out of its node_modules (#3232, scripts/zip-trim.mjs): source maps and type declarations
// of every package, the tests, demos and coverage of the shared projects' packages; on a folder of the test's own, and
// on this checkout's packages: never an entry point, a target of the import map, a licence or a package.json.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { leaveOutUnused, unused, filesOf, NOT_RELEASED } from '../scripts/zip-trim.mjs';
import { importMap } from '../server/import-map.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('leaveOutUnused: maps, types, the shared packages\' tests, demos and coverage removed; the rest kept', () => {
  const app = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-trim-'));
  try {
    const files = {
      'node_modules/lib0/encoding.js': 'export {}', 'node_modules/lib0/encoding.d.ts': 'x', 'node_modules/lib0/dist/encoding.cjs': 'x', 'node_modules/lib0/dist/encoding.cjs.map': 'x',
      'node_modules/lib0/coverage/tmp/c.json': 'x'.repeat(100), 'node_modules/lib0/array.test.js': 'x', 'node_modules/lib0/dist/test.cjs': 'x', 'node_modules/lib0/testing.js': 'x',
      'node_modules/yjs/dist/yjs.mjs': 'x', 'node_modules/yjs/dist/yjs.mjs.map': 'x', 'node_modules/yjs/tests/a.js': 'x', 'node_modules/yjs/LICENSE': 'x',
      'node_modules/y-codemirror.next/src/index.js': 'x', 'node_modules/y-codemirror.next/dist/demo.js': 'x', 'node_modules/y-codemirror.next/dist/test.cjs': 'x', 'node_modules/y-codemirror.next/dist/y-codemirror.cjs': 'x',
      'node_modules/@scope/pkg/dist/index.js': 'x', 'node_modules/@scope/pkg/dist/index.d.mts': 'x', 'node_modules/@scope/pkg/test/keep.js': 'x', 'node_modules/@scope/pkg/package.json': '{}',
      'node_modules/other/coverage/keep.json': 'x', 'node_modules/other/node_modules/inner/x.js.map': 'x',
      'node_modules/@codemirror/legacy-modes/mode/vhdl.js': 'x', 'node_modules/@codemirror/legacy-modes/mode/cobol.js': 'x', 'node_modules/@codemirror/legacy-modes/package.json': '{}',
      // (the ESP32's MicroPython, #5816: its module and the settrace build kept, the three others out)
      'node_modules/@micropython/micropython-webassembly-pyscript/micropython.mjs': 'x', 'node_modules/@micropython/micropython-webassembly-pyscript/micropython-settrace.wasm': 'x',
      'node_modules/@micropython/micropython-webassembly-pyscript/micropython.wasm': 'x', 'node_modules/@micropython/micropython-webassembly-pyscript/micropython-ulab.wasm': 'x',
      'node_modules/@micropython/micropython-webassembly-pyscript/micropython-settrace-ulab.wasm': 'x',
    };
    for (const [f, t] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(app, f)), { recursive: true }); fs.writeFileSync(path.join(app, f), t); }
    const r = leaveOutUnused(app);
    const left = Object.keys(files).filter(f => fs.existsSync(path.join(app, f)));
    assert.deepEqual(left, ['node_modules/lib0/encoding.js', 'node_modules/lib0/dist/encoding.cjs', 'node_modules/lib0/testing.js',
      'node_modules/yjs/dist/yjs.mjs', 'node_modules/yjs/tests/a.js', 'node_modules/yjs/LICENSE', 'node_modules/y-codemirror.next/src/index.js', 'node_modules/y-codemirror.next/dist/y-codemirror.cjs',
      'node_modules/@scope/pkg/dist/index.js', 'node_modules/@scope/pkg/test/keep.js', 'node_modules/@scope/pkg/package.json', 'node_modules/other/coverage/keep.json',
      'node_modules/other/node_modules/inner/x.js.map', 'node_modules/@codemirror/legacy-modes/mode/vhdl.js', 'node_modules/@codemirror/legacy-modes/package.json',
      'node_modules/@micropython/micropython-webassembly-pyscript/micropython.mjs', 'node_modules/@micropython/micropython-webassembly-pyscript/micropython-settrace.wasm']);   // (a nested package: its parent's npm ci tree, left as it is)
    assert.equal(r.files, Object.keys(files).length - left.length);
    assert.equal(r.bytes, 112);
    assert.deepEqual(leaveOutUnused(app), { files: 0, bytes: 0 }, 'again: nothing');
  } finally { fs.rmSync(app, { recursive: true, force: true }); }
});

test('on this checkout\'s packages: no entry point, no import map target, no licence nor package.json left out', () => {
  // (the import map's targets: what the pages load)
  for (const [spec, url] of Object.entries(importMap())) {
    const m = /^\/vendor\/npm\/((?:@[^/]+\/)?[^/]+)\/(.*)$/.exec(url);
    if (m) assert.equal(unused(m[1], m[2]), false, `${spec} -> ${url}`);
  }
  // (each package's entry points: main, module, exports' targets; its licence and package.json)
  const lock = JSON.parse(fs.readFileSync(path.join(ROOT, 'package-lock.json'), 'utf8'));
  const targets = x => (typeof x === 'string' ? [x] : x && typeof x === 'object' ? Object.values(x).flatMap(targets) : []);
  let n = 0;
  for (const [key, e] of Object.entries(lock.packages)) {
    const m = /^node_modules\/((?:@[^/]+\/)?[^/]+)$/.exec(key);
    if (!m || e.dev || e.link || !fs.existsSync(path.join(ROOT, key, 'package.json'))) continue;
    const pj = JSON.parse(fs.readFileSync(path.join(ROOT, key, 'package.json'), 'utf8'));
    const entries = [pj.main, pj.module, pj.browser, ...targets(pj.exports)].filter(t => typeof t === 'string' && !t.includes('*')).map(t => t.replace(/^\.\//, ''));
    for (const t of entries) if (!/\.(d\.ts|d\.mts|d\.cts|map)$/.test(t)) assert.equal(unused(m[1], t), false, `${m[1]}: ${t}`);
    for (const f of filesOf(path.join(ROOT, key)).filter(f => /^(LICEN[CS]E|COPYING|NOTICE)|^package\.json$/i.test(f))) assert.equal(unused(m[1], f), false, `${m[1]}: ${f}`);
    n++;
  }
  assert.ok(n > 40, `${n} packages looked at`);
});

test('#10422 elkjs: its worker not minified left out, which none of its scripts, nor the app\'s code, loads; the four it loads stay', () => {
  const dir = path.join(ROOT, 'node_modules', 'elkjs');
  assert.deepEqual(filesOf(dir).filter(f => /\.js$/.test(f) && unused('elkjs', f)), ['lib/elk-worker.js']);
  for (const f of ['lib/elk-worker.min.js', 'lib/elk-api.js', 'lib/elk.bundled.js', 'lib/main.js', 'LICENSE.md', 'README.md']) assert.equal(unused('elkjs', f), false, f);
  assert.equal(unused('other', 'lib/elk-worker.js'), false);
  const names = /elk-worker(\.js)?['"`]/;
  assert.ok(names.test("require('./elk-worker.js')") && names.test("require('./elk-worker')") && !names.test("'elk-worker.min.js'"));
  assert.deepEqual(['main.js', 'elk-api.js', 'elk.bundled.js', 'elk-worker.min.js'].filter(f => names.test(fs.readFileSync(path.join(dir, 'lib', f), 'utf8'))), []);
  const code = tracked().filter(f => /^(server|core|web|bin|scripts|packages\/[^/]+\/(src|bin))\/.*\.(js|mjs|cjs|html)$/.test(f));
  assert.ok(code.length > 500, `${code.length} code files read`);
  assert.deepEqual(code.filter(f => names.test(read(f))), []);
});

// #10422: the repository's own files the zip leaves out (NOT_RELEASED): nothing in the zip needs one of them
const tracked = () => execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 }).split('\0').filter(f => f && fs.existsSync(path.join(ROOT, f)));
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

test('#10422 the audits, the research and the licences\' sources are left out of the zip; the guide, the notices and the scripts are not', () => {
  for (const f of ['docs/research/optimality-gaps/front.md', 'docs/audits/a.md', 'scripts/licences/adepttool.txt', 'research/README.md', 'test/a.test.js', 'packages/silinx-fpga/test/a.test.js', 'packages/silinx-fpga/research/s3e-device/data/a.json']) assert.ok(NOT_RELEASED.test(f), f);
  for (const f of ['THIRD-PARTY-NOTICES.md', 'NOTICE', 'LICENSE', 'docs/PROJECT.md', 'docs/user/en/README.md', 'docs/images/hero.webp', 'scripts/third-party.mjs', 'packages/silinx-fpga/LICENSE', 'packages/silinx-fpga/research/s3e-route/open-flow.mjs']) assert.ok(!NOT_RELEASED.test(f), f);
});

test('#10422 every licence kept in scripts/licences/ is whole in THIRD-PARTY-NOTICES.md, which the zip has', () => {
  const words = s => s.replace(/\s+/g, ' ').trim();
  const notices = words(read('THIRD-PARTY-NOTICES.md')), kept = tracked().filter(f => f.startsWith('scripts/licences/'));
  assert.ok(kept.length >= 34, `${kept.length} licences`);
  assert.deepEqual(kept.filter(f => !words(read(f)) || !notices.includes(words(read(f)))), []);
});

test('#10422 no page in the zip links to a file left out of it, and the app\'s code names none of the three folders', () => {
  const files = tracked().filter(f => !NOT_RELEASED.test(f) && !f.startsWith('.github/'));
  const links = files.filter(f => /\.(md|html)$/.test(f)).flatMap(f => [...read(f).matchAll(/\]\(<?([^)\s>]+)|^\s*\[[^\]]+\]:\s*(\S+)|(?:href|src)="([^"]+)"/gm)]
    .map(m => m[1] || m[2] || m[3]).filter(u => !/^([a-z]+:|#|\/)/i.test(u))
    .map(u => [f, path.posix.join(path.posix.dirname(f), u.split(/[#?]/)[0])]));
  assert.ok(links.length > 300, `${links.length} links read`);
  assert.deepEqual(links.filter(([, to]) => NOT_RELEASED.test(`${to}/`)), [], 'link to it on GitHub (https://github.com/pmnmalo/Silinx/blob/main/…)');
  const code = files.filter(f => /^(server|core|web|bin|packages\/[^/]+\/(src|bin))\/.*\.(js|mjs|cjs|html|json)$/.test(f));
  assert.ok(code.length > 500, `${code.length} code files read`);
  assert.deepEqual(code.filter(f => /docs\/(research|audits)|scripts\/licences/.test(read(f))), []);
});
