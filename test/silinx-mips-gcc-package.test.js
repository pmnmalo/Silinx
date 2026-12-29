// @silinx/mips-gcc (#11103): its package, and, where its dist/ is built (packages/silinx-mips-gcc/build/build.sh, the workflow
// silinx-mips-gcc's: not on a developer's machine), the programs of build/oracle/ built at three levels with no warning and
// run in the PIC32 emulator, what they compute compared with JavaScript's own; the errors a program may have, each at its
// file and line; its files and their sums.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { Pic32Mcu } from '../packages/silinx-pic24/src/pic32/index.js';

const ROOT = path.join(import.meta.dirname, '..'), PKG = path.join(ROOT, 'packages/silinx-mips-gcc'), DIST = path.join(PKG, 'dist');
const BUILT = fs.existsSync(path.join(DIST, 'manifest.json')) ? false : 'its dist/ is not built here (packages/silinx-mips-gcc/build/build.sh, the workflow\'s)';
const LEVELS = ['-O0', '-Os', '-O2'], WARN = ['-Wall', '-Wextra'];
const PROGRAMS = ['blink', 'math', 'multi', 'text', 'timer'];

test('#11103 @silinx/mips-gcc\'s modules import one another only; its package.json, its licences\' texts, its oracle\'s programs', () => {
  const pj = JSON.parse(fs.readFileSync(path.join(PKG, 'package.json'), 'utf8'));
  assert.equal(pj.name, '@silinx/mips-gcc');
  assert.deepEqual(pj.files, ['src', 'dist', 'LICENSE', 'README.md']);
  assert.deepEqual(pj.exports, { '.': './src/index.js' });
  assert.equal(pj.publishConfig.provenance, true);
  assert.equal(pj.license, 'AGPL-3.0-only AND GPL-3.0-or-later AND LGPL-3.0-or-later AND BSD-3-Clause AND BSD-2-Clause AND MIT');
  assert.equal(fs.readFileSync(path.join(PKG, 'LICENSE'), 'utf8'), fs.readFileSync(path.join(ROOT, 'LICENSE'), 'utf8'));
  assert.equal(fs.readFileSync(path.join(PKG, '.gitignore'), 'utf8'), 'dist/\n');
  for (const f of fs.readdirSync(path.join(PKG, 'src'))) {
    for (const [, spec] of fs.readFileSync(path.join(PKG, 'src', f), 'utf8').matchAll(/\b(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)) assert.ok(spec.startsWith('./') || spec === 'node:module', `${f}: ${spec}`);
  }
  assert.match(fs.readFileSync(path.join(PKG, 'build/runtime-licence.txt'), 'utf8'), /MIT License\n\nCopyright 2026 Pedro Maló\n/);
  assert.deepEqual(fs.readdirSync(path.join(PKG, 'build/oracle')).sort(), PROGRAMS);
  assert.deepEqual(fs.readdirSync(path.join(PKG, 'build/oracle/multi')).sort(), ['board.h', 'counter.c', 'main.c', 'swap.S']);
});

test('#11103 the libraries in the compiler are named with the versions built, their licence\'s text copied from their source', () => {
  const read = (f) => fs.readFileSync(path.join(PKG, f), 'utf8'), sources = read('build/sources.sh');
  const libs = ['gmp', 'mpfr', 'mpc'].map((l) => `${l.toUpperCase()} ${new RegExp(`/${l}-([\\d.]+)\\.tar\\.xz"`).exec(sources)[1]}`), named = `${libs[0]}, ${libs[1]} and ${libs[2]}`;
  for (const f of ['README.md', 'build/SOURCES.md']) assert.ok(read(f).includes(named), `${f}: ${named}`);
  assert.ok(read('build/tools.sh').includes(`cp "$B/gmp-${libs[0].slice(4)}/COPYING.LESSERv3" "$OUT/licences/LGPL-3.0-gmp-mpfr-mpc.txt"`));
  // (each text SOURCES.md names is one the build writes)
  const made = [...(read('build/tools.sh') + read('build/build.sh')).matchAll(/"\$OUT\/(?:licences|LICENSES)\/([^"$*]+)"/g)].map((m) => m[1]);
  const said = [...read('build/SOURCES.md').matchAll(/LICENSES\/([\w.-]+\.txt)/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(said)].sort(), made.filter((f) => f !== 'SOURCES.md').sort());
});

const mod = BUILT ? null : await import('../packages/silinx-mips-gcc/src/index.js');
const gcc = BUILT ? null : await mod.createMipsGcc({ read: (p) => fs.readFileSync(path.join(DIST, p)) });
const program = (name) => Object.fromEntries(fs.readdirSync(path.join(PKG, 'build/oracle', name)).map((f) => [f, fs.readFileSync(path.join(PKG, 'build/oracle', name, f), 'utf8')]));
const sizes = (r) => `Program: ${r.size} bytes of pic32mx360f512l's 524288 (${Math.round((100 * r.size) / 524288)}%), static data ${r.data} bytes of its 32768 of RAM (${Math.round((100 * r.data) / 32768)}%)\n`;
const main = (body, before = '') => ({ 'main.c': `#include <xc.h>\n${before}int main(void) { ${body} }\n` });

/** A program built with no word but its sizes, in an emulator that has said nothing yet: { r, mcu, said, at (a symbol's address), word }. */
async function start(files, optimize) {
  const r = await gcc.build({ files, optimize, extra: WARN });
  assert.equal(r.ok, true, `${optimize}: ${r.log}`);
  assert.equal(r.log, sizes(r), optimize);
  assert.ok(r.size > 200 && r.data <= 32768 - 1024, r.log);
  assert.match(r.hex, /:00000001FF\r?\n$/);
  const mcu = new Pic32Mcu(r.hex), said = [], say = mcu.cpu.say.bind(mcu.cpu), names = new Map(mod.symbols(r.elf).map((s) => [s.name, s.value]));
  mcu.cpu.say = (...a) => { said.push(a.slice(0, 2).join(': ')); return say(...a); };
  const at = (name) => { assert.ok(names.has(name), name); return names.get(name); };
  return { r, mcu, said, at, word: (name, i = 0) => mcu.cpu.load(at(name) + 4 * i, 4) >>> 0 };
}

test('#11103 blink: RA0 changes every half second of the FRC, its configuration words in the flash', { skip: BUILT }, async () => {
  for (const o of LEVELS) {
    const { r, mcu, said } = await start(program('blink'), o), edges = [];
    assert.deepEqual([r.config.DEVCFG1, mcu.config.DEVCFG1].map((w) => w >>> 0), [0xff7fcff8, 0xff7fcff8], o);
    let was = 0;
    for (let i = 0; i < 1300; i++) { mcu.run(10000); const v = mcu.cpu.load(0xbf886020, 4) & 1; if (v !== was) edges.push(mcu.cpu.now); was = v; }
    assert.equal(edges.length, 3, o);
    for (const k of [1, 2]) assert.ok(Math.abs(edges[k] - edges[k - 1] - 4e6) <= 20000, `${o}: ${edges}`);
    assert.deepEqual(said, [], o);
  }
});

test('#11103 timer: two interrupts, one taken in the other\'s, the C data, a constructor, an exception', { skip: BUILT }, async () => {
  let sum = 0;
  for (let i = 0; i < 20000; i++) sum = (Math.imul(sum, 33) ^ i) >>> 0;
  sum = (sum + 5 + 50) >>> 0;     // (table[4], '2')
  for (const o of LEVELS) {
    for (const p of [7, 5]) {
      const files = program('timer');
      files['main.c'] = `#define P1 ${p}\n${files['main.c']}`;
      const { mcu, said, word } = await start(files, o);
      mcu.run(1e6);
      const w = Array.from({ length: 8 }, (_, i) => word('res', i));
      assert.deepEqual(w.slice(3), [sum, 0x5150, 77, 8, 1], `${o}, priority ${p}`);
      assert.ok(w[0] > 1100 && w[2] >= 3, `${o}, priority ${p}: ${w[0] - 1000} and ${w[2]} interrupts`);
      // (what timer 2's handler computes, interrupted by timer 1's)
      let s = 0;
      for (let n = 0; n < w[2]; n++) for (let i = 0; i < 40; i++) s = (Math.imul(s, 5) + i) >>> 0;
      assert.equal(w[1], s, `${o}, priority ${p}`);
      assert.deepEqual(said, [], `${o}, priority ${p}`);
    }
  }
});

test('#11103 math: float, double and 64-bit arithmetic as JavaScript\'s, the square root and the sine', { skip: BUILT }, async () => {
  const x = [1.0, -2.5, 3.141592653589793, 1e10, 1.0e-10, 123456789.125, -0.1, 7.0], big = [1234567890123456789n, -987654321n, 77n, -5000000000n];
  for (const o of LEVELS) {
    const { mcu, said, at, word } = await start(program('math'), o);
    for (let i = 0; i < 200 && word('done') !== 0x600d; i++) mcu.run(50000);
    assert.equal(word('done'), 0x600d, `${o}: it ended`);
    const bytes = (name, n) => { const v = new DataView(new ArrayBuffer(4 * n)); for (let i = 0; i < n; i++) v.setUint32(4 * i, word(name, i), true); return v; };
    const f64 = (name, n) => { const v = bytes(name, 2 * n); return Array.from({ length: n }, (_, i) => v.getFloat64(8 * i, true)); };
    const f32 = (name, n) => { const v = bytes(name, n); return Array.from({ length: n }, (_, i) => v.getFloat32(4 * i, true)); };
    const i32 = (name, n) => { const v = bytes(name, n); return Array.from({ length: n }, (_, i) => v.getInt32(4 * i, true)); };
    const i64 = (name, n) => { const v = bytes(name, 2 * n); return Array.from({ length: n }, (_, i) => v.getBigInt64(8 * i, true)); };
    const pairs = (list, f) => list.flatMap((a) => list.map((b) => f(a, b)));
    assert.deepEqual(f64('sum', 64), pairs(x, (a, b) => a + b), o);
    assert.deepEqual(f64('difference', 64), pairs(x, (a, b) => a - b), o);
    assert.deepEqual(f64('product', 64), pairs(x, (a, b) => a * b), o);
    assert.deepEqual(f64('quotient', 64), pairs(x, (a, b) => a / b), o);
    assert.deepEqual(f32('ratio', 64), pairs(x, (a, b) => Math.fround(Math.fround(a) / Math.fround(b))), o);
    assert.deepEqual(i32('order', 64), pairs(x, (a, b) => (a < b ? 1 : 0) - (a > b ? 1 : 0)), o);
    assert.deepEqual(f64('root', 8), x.map((a) => Math.sqrt(Math.abs(a))), o);
    f64('sine', 8).forEach((s, i) => assert.ok(Math.abs(s - Math.sin(x[i])) <= 4e-16, `${o}: sin(${x[i]}) is ${s}, not ${Math.sin(x[i])}`));
    assert.deepEqual(f32('narrow', 8), x.map(Math.fround), o);
    assert.deepEqual(i32('whole', 8), x.map((a) => (Math.abs(a) < 2e9 ? Math.trunc(a) + 0 : -1)), o);
    assert.deepEqual(i64('times', 16), pairs(big, (a, b) => BigInt.asIntN(64, a * b)), o);
    assert.deepEqual(i64('over', 16), pairs(big, (a, b) => a / b), o);
    assert.deepEqual(i64('rest', 16), pairs(big, (a, b) => a % b), o);
    assert.deepEqual(i64('down', 4), big.map((a) => a >> 7n), o);
    assert.ok(at('done') >= 0x80000000 && at('done') < 0xc0000000);
    assert.deepEqual(said, [], o);
  }
});

test('#11103 text: the C library\'s printf on UART2, numbers read and written, strings, sorting, the heap and its end, setjmp', { skip: BUILT }, async () => {
  for (const o of LEVELS) {
    const { mcu, said } = await start(program('text'), o);
    let out = '';
    mcu.uarts[1].onTransmit((c) => { out += typeof c === 'number' ? String.fromCharCode(c) : c; });
    for (let i = 0; i < 200 && !out.endsWith('back 3\n'); i++) mcu.run(50000);
    assert.deepEqual(out.split('\n'), ['hello -42 42 beef PIC32 !%', '3.142 0.1 1.234568e+04  -2.2|17    |000017', '1234567890123456789 123456789abcdef', '-3 0 5 7 9',
      'one two 7 1 two', 'xxabcxxxxx 0', '1 1', '2.718281828 -127 2147483647', 'back 3', ''], o);
    assert.deepEqual(said, [], o);
  }
});

test('#11103 multi: a header\'s configuration words, a source of its own, an assembly routine', { skip: BUILT }, async () => {
  for (const o of LEVELS) {
    const { r, mcu, said, word } = await start(program('multi'), o);
    assert.deepEqual(Object.values(r.config).map((w) => w >>> 0), [0x7fffffff, 0xff7fdedb, 0xfff8ffd9, 0xffffffff], o);
    assert.deepEqual(['DEVCFG1', 'DEVCFG2'].map((w) => mcu.config[w] >>> 0), [0xff7fdedb, 0xfff8ffd9], o);
    mcu.run(20000);
    assert.deepEqual([word('result', 0), word('result', 1)], [0x01020304, 0x04030201], o);
    assert.deepEqual(said, [], o);
  }
});

test('#11103 a program\'s errors and warnings, each at its file and line; nothing else said', { skip: BUILT }, async () => {
  const lines = async (files, extra = WARN) => { const r = await gcc.build({ files, extra }); return [r.ok, r.log.split('\n').filter((l) => !/^ *\d* \|/.test(l)).filter((l) => /(warning|error|undefined|overflowed|will not fit|bytes of RAM|multiple definition)/.test(l))]; };
  assert.deepEqual(await lines(main('LATAINV = nothing;')), [false, ["main.c:2:28: error: 'nothing' undeclared (first use in this function)"]]);
  assert.deepEqual(await lines({ 'main.c': '#include "util.h"\nint main(void) { return twice(2); }\n', 'util.h': '\n\nstatic int twice(int x) { return x * ; }\n' }),
    [false, ["util.h:3:38: error: expected expression before ';' token"]]);
  const [ok, warned] = await lines(main('int unused; return 0;', '#warning check the clock\n'));
  assert.equal(ok, true);
  assert.deepEqual(warned, ['main.c:2:2: warning: #warning check the clock [-Wcpp]', "main.c:3:22: warning: unused variable 'unused' [-Wunused-variable]"]);
  // the build's own: the configuration, two handlers of a vector
  assert.deepEqual(await lines(main('return 0;', '#pragma config FWDTEN = NO\n')), [false, ["main.c:2: error: #pragma config: 'NO' is no value of FWDTEN (OFF, ON)"]]);
  const isr = (name) => `#include <xc.h>\nvoid __ISR(_TIMER_1_VECTOR, IPL3SOFT) ${name}(void) { IFS0CLR = _IFS0_T1IF_MASK; }\n`;
  assert.deepEqual(await lines({ ...main('return 0;'), 'a.c': isr('one'), 'b.c': isr('two') }), [false, ['b.c: error: vector 4 has two interrupt handlers (__ISR): one (a.c) and two']]);
  // the linker's: a function that is nowhere, no RAM left
  const [no, missing] = await lines(main('missing(); return 0;', 'void missing(void);\n'));
  assert.equal(no, false);
  assert.deepEqual(missing, ["main.c:3:(.text.startup.main+0x8): undefined reference to `missing'"]);
  const [full, ram] = await lines(main('big[LATA & 1] = 1; return big[3];', 'volatile char big[32000];\n'));
  assert.equal(full, false);
  assert.equal(ram.at(-1), "mipsel-elf-ld: the program's data leave less than 1024 bytes of RAM for its stack");
  assert.deepEqual(await gcc.build({ files: { 'notes.txt': 'x' } }), { ok: false, hex: null, size: 0, data: 0, config: null, log: 'no C or assembly file to build' });
  await assert.rejects(gcc.build({ files: main('return 0;'), device: 'pic32mz' }), /no device 'pic32mz' \(pic32mx360f512l\)/);
});

test('#11103 its files and their sums; its headers\' warnings are not a program\'s (-pedantic); exit code kept', { skip: BUILT }, async () => {
  const sums = Object.fromEntries(fs.readFileSync(path.join(DIST, 'SHA256SUMS'), 'utf8').trim().split('\n').map((l) => l.split(/\s+/).reverse()));
  const { files } = JSON.parse(fs.readFileSync(path.join(DIST, 'manifest.json'), 'utf8'));
  assert.deepEqual(Object.keys(sums).sort(), [...files].sort());
  for (const f of [...['cc1', 'as', 'ld', 'ar', 'objcopy'].flatMap((t) => [`tools/${t}.js`, `tools/${t}.wasm`]), 'sysroot/pic32/pic32mx360f512l.ld', 'sysroot/pic32/crt0.o', 'sysroot/pic32/include/xc.h',
    'sysroot/pic32/include/sys/attribs.h', 'sysroot/gcc/include/stddef.h', 'sysroot/gcc/include/limits.h', 'sysroot/gcc/lib/libgcc.a', 'sysroot/picolibc/lib/libc.a', 'sysroot/picolibc/lib/libm.a', 'sysroot/picolibc/include/stdio.h',
    'sysroot/picolibc/include/picolibc.h', 'LICENSES/GPL-3.0-gcc-binutils.txt', 'LICENSES/GCC-runtime-library-exception.txt', 'LICENSES/LGPL-3.0-gmp-mpfr-mpc.txt', 'LICENSES/picolibc.txt', 'LICENSES/silinx-runtime-MIT.txt', 'LICENSES/SOURCES.md']) {
    assert.ok(files.includes(f), f);
    assert.equal(createHash('sha256').update(fs.readFileSync(path.join(DIST, f))).digest('hex'), sums[f], f);
  }
  assert.match(fs.readFileSync(path.join(DIST, 'LICENSES/LGPL-3.0-gmp-mpfr-mpc.txt'), 'utf8'), /^\s*GNU LESSER GENERAL PUBLIC LICENSE\s+Version 3, 29 June 2007\n/);
  assert.match(fs.readFileSync(path.join(DIST, 'LICENSES/GPL-3.0-gcc-binutils.txt'), 'utf8'), /^\s*GNU GENERAL PUBLIC LICENSE\s+Version 3, 29 June 2007\n/);
  const code = process.exitCode;
  const r = await gcc.build({ files: main('return 0;'), extra: ['-Wall', '-Wextra', '-pedantic', '-std=c99'] });
  assert.equal(r.log, sizes(r));
  assert.equal((await gcc.build({ files: main('return x;') })).ok, false);
  assert.equal(process.exitCode, code);
});
