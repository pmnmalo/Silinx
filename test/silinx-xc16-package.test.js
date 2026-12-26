// @silinx/xc16 (#7812, packages/silinx-xc16): its modules import one another only (no Silinx module, no npm package); its
// package.json's files, exports and licence. On the built package (dist/, built by build/build.sh: the workflow's; skipped,
// said why, elsewhere): every oracle program at each of the free edition's levels, the same .hex and messages as XC16 v2.10's
// own on the same runtime (build/oracle.json, recorded by build/oracle.sh in XC16's image), no warning; each one run in the
// PIC24 emulator (silinx-pic24), its LEDs as the program says, the arithmetic's results against JavaScript's; a program's
// error and warning at its own file and line, the RAM overflowed, said by the linker; its files' list and sums.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Pic24Node } from '../packages/silinx-pic24/src/index.js';
import { oracleXc16 } from '../packages/silinx-xc16/build/oracle-crt0.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PKG = path.join(ROOT, 'packages/silinx-xc16');
const DIST = path.join(PKG, 'dist');
const BUILT = fs.existsSync(path.join(DIST, 'manifest.json')) ? false : 'its dist/ is not built here (packages/silinx-xc16/build/build.sh, the workflow\'s)';
const LEVELS = ['-O0', '-O1', '-O2', '-Os', '-O3'];
const PROGRAMS = ['blink', 'data', 'init', 'math', 'multi', 'structs', 'timer'];
const sha = (b) => createHash('sha256').update(b).digest('hex');
/** XC16's messages for a program with no warning: its free edition's notice where it limits the level (-Os, -O3: patch 07). */
const messages = (O, sources = 1) => (['-Os', '-O3'].includes(O)
  ? Array(sources).fill('Options have been disabled due to restricted license\nVisit https://www.microchip.com/compilers to purchase a new key.').join('\n') : '');
/** A program's C sources (the notice is cc1's, once for each). */
const cSources = (p) => fs.readdirSync(path.join(PKG, 'build/oracle', p)).filter((f) => f.endsWith('.c')).length;

test('#7812 @silinx/xc16\'s modules import one another only; its package.json; its oracle', () => {
  const pj = JSON.parse(fs.readFileSync(path.join(PKG, 'package.json'), 'utf8'));
  assert.equal(pj.name, '@silinx/xc16');
  assert.deepEqual(pj.files, ['src', 'dist', 'LICENSE', 'README.md']);
  assert.deepEqual(pj.exports, { '.': './src/index.js' });
  assert.equal(pj.publishConfig.provenance, true);
  // its JavaScript AGPL-3.0 (Silinx's LICENSE), the compiler's GPL-3.0, the binutils' GPL-2.0, the runtime's MIT (the
  // devices' database, with no licence of its own, goes with the GPL source archive's terms: #7811)
  assert.equal(pj.license, 'AGPL-3.0-only AND GPL-3.0-or-later AND GPL-2.0-or-later AND MIT AND BSD-3-Clause AND BSD-2-Clause');
  assert.equal(fs.readFileSync(path.join(PKG, 'LICENSE'), 'utf8'), fs.readFileSync(path.join(ROOT, 'LICENSE'), 'utf8'));
  assert.equal(fs.readFileSync(path.join(PKG, '.gitignore'), 'utf8'), 'dist/\n');
  for (const f of fs.readdirSync(path.join(PKG, 'src'))) {
    for (const [, spec] of fs.readFileSync(path.join(PKG, 'src', f), 'utf8').matchAll(/\b(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)) {
      assert.ok(spec.startsWith('./') || spec === 'node:module', `${f}: ${spec}`);
    }
  }
  // the oracle's programs: C, a header, an assembly routine; XC16's results for each at each level, no warning (its free
  // edition's notice at -Os and -O3 only)
  assert.deepEqual(fs.readdirSync(path.join(PKG, 'build/oracle')).sort(), PROGRAMS);
  assert.deepEqual(fs.readdirSync(path.join(PKG, 'build/oracle/multi')).sort(), ['counter.c', 'counter.h', 'main.c', 'swap.s']);
  const oracle = JSON.parse(fs.readFileSync(path.join(PKG, 'build/oracle.json'), 'utf8'));
  assert.deepEqual(Object.keys(oracle), PROGRAMS);
  for (const p of PROGRAMS) {
    assert.deepEqual(Object.keys(oracle[p]), LEVELS, p);
    for (const O of LEVELS) assert.deepEqual([/^[0-9a-f]{64}$/.test(oracle[p][O].hex), oracle[p][O].log], [true, messages(O, cSources(p))], `${p} ${O}`);
  }
  // XC16 optimises -O3 as -O2 in its free edition (patch 07): the same .hex
  for (const p of PROGRAMS) assert.equal(oracle[p]['-O3'].hex, oracle[p]['-O2'].hex, p);
  // Microchip's files are never in the repository: the database and the libraries come from the source at build time
  assert.deepEqual(fs.readdirSync(path.join(PKG, 'build')).sort(), ['SOURCES.md', 'assemble.mjs', 'build.sh', 'config.mjs', 'devices.mjs', 'expat', 'fields.mjs',
    'gen-config-programs.mjs', 'gen-fields-program.mjs', 'gen-runtime.mjs', 'libgcc', 'libgcc.mjs', 'libpic30', 'libpic30.mjs', 'mu810-registers.txt', 'mu810.mjs', 'oracle', 'oracle-config',
    'oracle-config.json', 'oracle-crt0.mjs', 'oracle-crt0.s',
    'oracle-libc', 'oracle-libc.json', 'oracle-libs', 'oracle-libs.json', 'oracle-reactive', 'oracle-reactive.json', 'oracle-xc',
    'oracle-xc.json', 'oracle.json', 'oracle.mjs', 'oracle.sh', 'patches', 'picolibc', 'picolibc.mjs', 'targets.mjs']);
});

const mod = BUILT ? null : await import('../packages/silinx-xc16/src/index.js');
const xc16 = BUILT ? null : await mod.createXc16({ read: (p) => fs.readFileSync(path.join(DIST, p)) });
const program = (name) => Object.fromEntries(fs.readdirSync(path.join(PKG, 'build/oracle', name)).map((f) => [f, fs.readFileSync(path.join(PKG, 'build/oracle', name, f), 'utf8')]));
const sizes = (r) => {
  const d = mod.DEVICES['24FJ1024GB610'];
  return `Program: ${r.words} instruction words of 24FJ1024GB610's ${d.words} (${Math.round((100 * r.words) / d.words)}%), static data ${r.data} bytes of its ${d.ram} of RAM (${Math.round((100 * r.data) / d.ram)}%)`;
};
/** A .hex run in the PIC24 emulator for `ms`: the LEDs' (RA0..RA7) values as they change, [ms, byte]. */
function leds(hex, ms) {
  const node = new Pic24Node({ hex });
  const level = new Array(8).fill(0), seen = [];
  for (const o of node.run(ms * 1e9, []).outputs) {
    const m = /^RA([0-7])$/.exec(o.pin);
    if (!m) continue;
    level[m[1]] = o.value;
    const v = level.reduce((a, b, i) => a | (b << i), 0), t = o.t / 1e9;
    if (seen.length && seen.at(-1)[0] === t) seen.at(-1)[1] = v; else seen.push([t, v]);
  }
  assert.deepEqual(node.log.filter((l) => l.kind !== 'info'), [], 'the emulator: no warning, no trap');
  return seen.filter((s, i) => i === 0 || s[1] !== seen[i - 1][1]);
}

test('#7812 every oracle program at each level: XC16\'s own .hex, no warning; its sizes; its files and their sums', { skip: BUILT }, async () => {
  const oracle = JSON.parse(fs.readFileSync(path.join(PKG, 'build/oracle.json'), 'utf8'));
  const same = await oracleXc16(DIST);   // (#11063: linked with the start-up code XC16's builds are)
  for (const p of PROGRAMS) {
    for (const O of LEVELS) {
      const r = await same.build({ files: program(p), optimize: O });
      assert.equal(r.ok, true, `${p} ${O}: ${r.log}`);
      assert.deepEqual(r.log.split('\n').filter((l) => l.trim()), [...messages(O, cSources(p)).split('\n').filter(Boolean), sizes(r)], `${p} ${O}`);
      assert.equal(sha(r.hex), oracle[p][O].hex, `${p} ${O}: XC16's .hex`);
      assert.ok(r.words > 20 && r.words < 2000 && r.data >= 0 && r.data < 200, `${p} ${O}: ${r.words} words, ${r.data} bytes`);
      assert.match(r.hex, /:00000001FF\r?\n?$/);
      assert.deepEqual([...r.elf.subarray(0, 4)], [0x7f, 0x45, 0x4c, 0x46]);
    }
  }
  const sums = Object.fromEntries(fs.readFileSync(path.join(DIST, 'SHA256SUMS'), 'utf8').trim().split('\n').map((l) => l.split(/\s+/).reverse()));
  const { files } = JSON.parse(fs.readFileSync(path.join(DIST, 'manifest.json'), 'utf8'));
  assert.deepEqual(Object.keys(sums).sort(), [...files].sort());
  for (const f of ['tools/cc1.js', 'tools/cc1.wasm', 'tools/as.wasm', 'tools/ld.wasm', 'tools/ar.wasm', 'tools/bin2hex.wasm', 'xc16/bin/c30_device.info',
    'sysroot/include/stdint.h', 'sysroot/include/stdint-gcc.h', 'sysroot/include/limits.h', 'sysroot/silinx/include/xc.h', 'sysroot/silinx/include/p24FJ1024GB610.h',
    'sysroot/silinx/p24FJ1024GB610.gld', 'sysroot/silinx/silinx-crt0.s', 'sysroot/silinx/lib/silinx-crt0.o', 'sysroot/silinx/lib/libgcc.a',
    'sysroot/silinx/lib/libc.a', 'sysroot/silinx/lib/libm.a', 'sysroot/picolibc/include/stdio.h', 'sysroot/picolibc/include/picolibc.h',
    'sysroot/silinx/lib/libpic30.a', 'sysroot/silinx/include/libpic30.h', 'xc16/bin/config/24FJ1024GB610/configuration.data',
    'LICENSES/SOURCES.md', 'LICENSES/picolibc.txt', 'LICENSES/GPL-3.0-gcc.txt', 'LICENSES/GPL-2.0-binutils.txt', 'LICENSES/GCC-runtime-library-exception.txt', 'LICENSES/MIT-silinx-runtime.txt']) {
    assert.ok(files.includes(f), f);
    assert.equal(sha(fs.readFileSync(path.join(DIST, f))), sums[f], f);
  }
  // no Microchip library, no Microchip header: the runtime is Silinx's, the C library picolibc's (#7816)
  assert.deepEqual(files.filter((f) => /\.(a|gld|h)$/.test(f) && !/^sysroot\/(include|silinx|picolibc)\//.test(f)), []);
});

test('#7812 the oracle\'s programs run in the PIC24 emulator: their LEDs as the C says, the arithmetic as JavaScript\'s', { skip: BUILT }, async () => {
  const run = async (p, ms, O = '-O1') => { const r = await xc16.build({ files: program(p), optimize: O }); assert.equal(r.ok, true, r.log); return leds(r.hex, ms); };
  // blink: a light going round, a step every 100 ms (its first value from .dinit's copy)
  for (const O of ['-O0', '-O1', '-O2']) {
    const b = await run('blink', 750, O);
    // (0: the port's outputs enabled before the light's first value)
    assert.deepEqual(b.map(([, v]) => v), [0, 1, 2, 4, 8, 16, 32, 64, 128], `blink ${O}`);
    for (let i = 2; i < b.length; i++) assert.ok(Math.abs(b[i][0] - b[i - 1][0] - 100) < 1, `blink ${O}: ${b[i][0] - b[i - 1][0]} ms`);
  }
  // timer: the interrupt's handler counts, every 10 ms
  const t = await run('timer', 55);
  assert.deepEqual(t.map(([, v]) => v), [0, 1, 2, 3, 4, 5]);
  // (each program's first value 0: the port's outputs enabled before it writes them)
  // multi: the counter (0x0100, +0x0101 a step) with its bytes swapped, the low byte shown: 1, 2, 3…
  assert.deepEqual((await run('multi', 45)).map(([, v]) => v), [0, 1, 2, 3, 4, 5]);
  // data: the initialised structures' LEDs, then a byte of the initialised array plus a zeroed one's index
  assert.deepEqual((await run('data', 135)).map(([, v]) => v), [0, 0x81, 0x42, 0x24, 0x18, 0xff, 1, 0x81]);
  // init (#7810: crt0's .dinit call records): the priority functions in their order (100, 200, 300: the last one's
  // record past the first 64K words), their count, then the initialised value as the data's records left it after them
  for (const O of LEVELS) {
    assert.deepEqual((await run('init', 75, O)).map(([, v]) => v).slice(0, 7), [0, 0x11, 0x22, 0x33, 0x43, 0x34, 0x12], `init ${O}`);
  }
  // structs (a structure's assignment crashed cc1 before patch 09): a copy's exponent (5 + 3), its fraction's high half
  // shifted (0x1234 >> 4), its sign (1 & 0) on 0x40; a three-byte one swapped by value; a seven-byte one copied, its last
  // byte + 3; two cleared (0x30 + 0, 0x50 + 0); the first copy's fraction's low byte
  for (const O of LEVELS) {
    // (the first round, then it starts again)
    assert.deepEqual((await run('structs', 115, O)).map(([, v]) => v).slice(0, 12), [0, 8, 0x23, 0x40, 0x42, 3, 9, 6, 0x30, 0x50, 0x78, 8], `structs ${O}`);
  }
  // math: each result's low byte, as C's arithmetic gives it (16-bit int, 32-bit long, two's complement)
  const lo = (x) => Number(BigInt.asUintN(8, BigInt(x)));
  const a = -1234, b = 37, u = 60000, v = 7, l = 123456n, m = -789n, ul = 0xdeadbeefn;
  const expected = [lo(BigInt.asIntN(16, BigInt(a * b))), lo(Math.trunc(a / b)), lo(a % b), lo(Math.trunc(u / v)), lo(u % v), lo(l + m),
    lo(BigInt.asIntN(32, l * m) >> 8n), lo(ul >> 13n), lo(BigInt.asUintN(32, ul * 3n) >> 24n), lo(BigInt(a * b) >> 4n), lo(-l >> 3n), lo((BigInt(u) * BigInt(v)) >> 16n)];
  for (const O of LEVELS) {
    const shown = (await run('math', 115, O)).map(([, x]) => x);
    // (the LEDs show a value when it differs from the last one: equal neighbours merge)
    assert.deepEqual(shown, [0, ...expected].filter((x, i, all) => i === 0 || x !== all[i - 1]), `math ${O}`);
  }
});

test('#5938 a program with no C data to initialise runs: crt0 reads no .dinit records where the linker made none', { skip: BUILT }, async () => {
  // (the linker's __dinit_tbloffset and __dinit_tblpage 0: crt0 read the reset's GOTO as records and went astray)
  const main = '#include <xc.h>\n#pragma config JTAGEN = OFF\nint main(void) {\n  TRISA = 0;\n  LATA = 0xa5;\n  for (;;) { }\n}\n';
  for (const O of LEVELS) {
    const r = await xc16.build({ files: { 'main.c': main }, optimize: O });
    assert.equal(r.ok, true, r.log);
    assert.equal(r.data, 0, O);
    assert.doesNotMatch(r.map, /^\.dinit /m, O);
    const node = new Pic24Node({ hex: r.hex });
    node.run(1e9);
    assert.equal(node.mcu.get(0x0666) & 0xff, 0xa5, O);
    assert.deepEqual(node.messages().filter((m) => m.kind !== 'info'), [], `${O}: no stray read`);
  }
  // crt0's test: no .dinit, no call
  assert.match(fs.readFileSync(path.join(DIST, 'sysroot/silinx/silinx-crt0.s'), 'utf8'), /\n {4}ior w0, w1, w2 +; no \.dinit[^\n]*\n {4}bra z, 1f\n {4}rcall __data_init\n1: {2}call _main\n/);
});

test('#7812 a program\'s error and warning at its own file and line; the RAM overflowed; an unknown device or level', { skip: BUILT }, async () => {
  const bad = await xc16.build({ files: { 'main.c': '#include <xc.h>\nint main(void)\n{\n#warning check the clock\n    LATA = nothing;\n    return 0;\n}\n' } });
  assert.equal(bad.ok, false);
  assert.match(bad.log, /^main\.c:4:2: warning: #warning check the clock$/m);
  assert.match(bad.log, /^main\.c:5:12: error: 'nothing' undeclared \(first use in this function\)$/m);
  // (a header's line)
  const two = await xc16.build({ files: { 'main.c': '#include "util.h"\nint main(void) { return twice(2); }\n', 'util.h': '\n\nstatic int twice(int x) { return x * ; }\n' } });
  assert.equal(two.ok, false);
  assert.match(two.log, /^util\.h:3:38: error: expected expression before ';' token$/m);
  // the 32 KB of RAM overflowed: the linker says so
  // (two arrays: one is at most 32767 bytes, size_t's 16 bits)
  const ram = await xc16.build({ files: { 'main.c': '#include <xc.h>\nvolatile char a[20000], b[20000];\nint main(void) { a[PORTA] = b[PORTB]; for (;;); }\n' } });
  assert.equal(ram.ok, false);
  assert.deepEqual(ram.log.split('\n').map((l) => l.trim()).filter(Boolean), ['main.c.o: Link Error: Could not allocate section .bss, size = 40000 bytes, attributes = bss',
    'heap: Link Error: Could not allocate section .heap, size = 512 bytes, attributes = heap keep', 'Link Error: Could not allocate data memory']);
  // a warning only: built, the warning said
  const warn = await xc16.build({ files: { 'main.c': '#include <xc.h>\nint main(void) { int unused; LATA = 1; for (;;); }\n' }, extra: ['-Wall'] });
  assert.equal(warn.ok, true, warn.log);
  assert.match(warn.log, /^main\.c:2:22: warning: unused variable 'unused'$/m);
  assert.deepEqual(await xc16.build({ files: { 'notes.txt': 'x' } }), { ok: false, hex: null, words: 0, data: 0, log: 'no C or assembly file to build' });
  await assert.rejects(xc16.build({ files: { 'main.c': 'int main(void) { return 0; }\n' }, device: '33FJ128GP802' }), /no device '33FJ128GP802' \(24FJ1024GB610, 33EP512MU810\)/);
  await assert.rejects(xc16.build({ files: { 'main.c': 'int main(void) { return 0; }\n' }, optimize: '-O9' }), /no optimisation level '-O9' \(-O0, -O1, -O2, -Os, -O3\)/);
});
