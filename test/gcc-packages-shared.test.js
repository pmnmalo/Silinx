// The four compilers in WebAssembly (@silinx/avr-gcc, @silinx/msp430-gcc, @silinx/xc16, #11032, @silinx/mips-gcc, #11103) are published apart and depend on
// nothing, so what they share is a file each has: src/tools.js (the tools' run) in the four, src/sizes.js in the three whose sizes
// are read from the ELF. The copies are the same, and no driver has its own; the tools' run on a package made here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
// (each copy imported, so that a change to one alone runs this test on its pull request: scripts/related-tests.mjs)
import { createTools } from '../packages/silinx-xc16/src/tools.js';
import * as avrTools from '../packages/silinx-avr-gcc/src/tools.js';
import * as msp430Tools from '../packages/silinx-msp430-gcc/src/tools.js';
import * as avrSizes from '../packages/silinx-avr-gcc/src/sizes.js';
import * as msp430Sizes from '../packages/silinx-msp430-gcc/src/sizes.js';

const ROOT = path.join(import.meta.dirname, '..');
const read = (p, f) => fs.readFileSync(path.join(ROOT, 'packages', `silinx-${p}`, 'src', f), 'utf8');

test('the shared files: the same in each package, no copy of their functions in its driver', () => {
  for (const [f, packages] of [['tools.js', ['avr-gcc', 'msp430-gcc', 'xc16', 'mips-gcc']], ['sizes.js', ['avr-gcc', 'msp430-gcc', 'mips-gcc']]]) {
    for (const p of packages) {
      assert.ok(read(p, f) === read(packages[0], f), `packages/silinx-${p}/src/${f} is not packages/silinx-${packages[0]}/src/${f}: change them together`);
      assert.match(read(p, 'index.js'), new RegExp(`from '\\./${f}'`), `${p} uses ${f}`);
    }
  }
  for (const p of ['avr-gcc', 'msp430-gcc', 'xc16', 'mips-gcc']) assert.doesNotMatch(read(p, 'index.js'), /function (?:factoryOf|tool|runTool|hexSize)\b|callMain/, p);
});

// a package: a tool whose module writes what it was given to /w/said.json, and exits with its first argument
const TOOL = `#!/usr/bin/env node
var createTool = async (o) => {
  const files = {}, dirs = new Set(['/']);
  const FS = {
    mkdirTree: (d) => { let at = ''; for (const x of d.split('/').filter(Boolean)) { at += '/' + x; dirs.add(at); } },
    writeFile: (p, b) => { files[p] = b; }, readFile: (p) => files[p], chdir: () => {}, isDir: (m) => m === 1, stat: (p) => ({ mode: dirs.has(p) ? 1 : 0 }),
    readdir: (d) => ['.', '..', ...new Set([...Object.keys(files), ...dirs].filter((p) => p.startsWith(d + '/')).map((p) => p.slice(d.length + 1).split('/')[0]))],
  };
  return { FS, callMain: (args) => {
    o.print('hello'); o.printErr('warning: unsupported syscall: __syscall_prlimit64'); o.printErr('oops');
    files['/w/said.json'] = JSON.stringify({ args, program: o.thisProgram ?? null, given: Object.keys(files).filter((p) => !p.startsWith('/w/')) });
    if (globalThis.process) process.exitCode = 3;
    if (args[0] === 'exit') throw Object.assign(new Error('exit'), { status: 5 });
    if (args[0] === 'crash') throw new Error('unreachable');
    return 0;
  } };
};`;
const DIST = { 'manifest.json': JSON.stringify({ files: ['inc/a.h', 'lib/one/x.a', 'lib/two/y.a'] }), 'tools/ld.js': TOOL, 'tools/ld.wasm': new Uint8Array([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0]), 'inc/a.h': 'a', 'lib/one/x.a': 'x', 'lib/two/y.a': 'y' };
const bytes = (p) => (DIST[p] === undefined ? null : typeof DIST[p] === 'string' ? new TextEncoder().encode(DIST[p]) : DIST[p]);

test('the sizes: an Intel HEX\'s data bytes; an ELF\'s .data, .bss and .noinit, no other section', () => {
  // (an ELF of three sections and its names: .bss of 6 bytes, .text of 40)
  const names = '\0.bss\0.text\0.shstrtab\0', elf = new Uint8Array(52 + names.length + 4 * 40), v = new DataView(elf.buffer), sh = 52 + names.length;
  elf.set(new TextEncoder().encode(names), 52);
  v.setUint32(32, sh, true); v.setUint16(48, 4, true); v.setUint16(50, 3, true);
  [[0, 0, 0], [1, 0, 6], [6, 0, 40], [12, 52, names.length]].forEach(([name, offset, size], i) => { v.setUint32(sh + i * 40, name, true); v.setUint32(sh + i * 40 + 16, offset, true); v.setUint32(sh + i * 40 + 20, size, true); });
  for (const s of [avrSizes, msp430Sizes]) {
    assert.equal(s.dataSize(elf), 6);
    assert.equal(s.hexSize(':0400000001020304F2\r\n:020000040000FA\n:02000400AABB95\n:00000001FF\n'), 6);
  }
  for (const t of [avrTools, msp430Tools]) assert.deepEqual(Object.keys(t), ['createTools']);
});

test('a tool\'s run: its files, its name, its messages, what it leaves in its folder; the process\'s exit code kept', async () => {
  const before = process.exitCode, asked = [];
  const { run, manifest } = await createTools({ name: '@x/y', read: (p) => { asked.push(p); return bytes(p); }, needs: { ld: /^lib\// }, programName: (t) => `x-${t}` });
  assert.deepEqual(manifest.files.length, 3);
  const r = await run('ld', ['-o', 'p'], { 'sub/m.o': new Uint8Array([1, 2]) });
  assert.deepEqual([r.code, r.log, Object.keys(r.work).sort()], [0, 'hello\noops', ['said.json', 'sub/m.o']]);
  assert.deepEqual(JSON.parse(r.work['said.json']), { args: ['-o', 'p'], program: 'x-ld', given: ['/lib/one/x.a', '/lib/two/y.a'] });
  assert.equal((await run('ld', ['exit'], {})).code, 5);
  const crash = await run('ld', ['crash'], {});
  assert.deepEqual([crash.code, crash.log], [1, 'hello\noops\nunreachable']);
  assert.equal(process.exitCode, before);
  assert.deepEqual(asked.sort(), ['lib/one/x.a', 'lib/two/y.a', 'manifest.json', 'tools/ld.js', 'tools/ld.wasm'], 'each file read once');
});

test('the options: no name, the files a run is given, the files\' list, the page\'s functions; a file that is missing', async () => {
  let made = 0;
  const { run, manifest } = await createTools({ name: '@x/y', read: bytes, files: ['lib/one/x.a', 'lib/two/y.a'], needs: { ld: /^lib\// }, filesFor: (tool, files, args) => files.filter(([p]) => p.startsWith(args[0])),
    scriptFunction: (params, body) => { made++; return new Function(...params, body); } });
  assert.deepEqual(manifest, { files: ['lib/one/x.a', 'lib/two/y.a'] });
  assert.deepEqual(JSON.parse((await run('ld', ['/lib/two'], {})).work['said.json']), { args: ['/lib/two'], program: null, given: ['/lib/two/y.a'] });
  assert.equal(made, 1);
  await assert.rejects(run('as', [], {}), { message: '@x/y: no tools/as.js in the package' });
  await assert.rejects(createTools({ name: '@x/y', read: () => null, needs: {} }), { message: '@x/y: no manifest.json in the package' });
});
