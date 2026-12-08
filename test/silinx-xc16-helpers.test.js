// @silinx/xc16's runtime helpers (#7810, packages/silinx-xc16): GCC's libgcc2.c and fp-bit.c built by the package's own
// tools into sysroot/silinx/lib/libgcc.a (build/libgcc.mjs, build/libgcc/), linked by the driver (-lgcc). The helpers
// program (build/oracle-libs/helpers/helpers.c: 32-bit division, 64-bit integers, float and long double arithmetic,
// comparisons and conversions, bit counts, on edge cases) at every level, run in the PIC24 emulator: its ~8000 results
// as JavaScript's arithmetic gives them (build/oracle-libs/helpers.mjs), word for word; XC16 v2.10's own build (its
// libraries' helpers, build/oracle-libs.json by build/oracle.sh and oracle.mjs) the same, x != NaN included: false, as
// XC16 says (IEEE says true), and Silinx's __nesf2 and __nedf2 too (build/libgcc/fp-bit-pic24.c). On the built package
// only (dist/: skipped, said why, elsewhere); the reference checked everywhere.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Pic24Node } from '../packages/silinx-pic24/src/index.js';
import { expected, toFloat32, results, compare, isNaN } from '../packages/silinx-xc16/build/oracle-libs/helpers.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PKG = path.join(ROOT, 'packages/silinx-xc16');
const DIST = path.join(PKG, 'dist');
const BUILT = fs.existsSync(path.join(DIST, 'manifest.json')) ? false : 'its dist/ is not built here (packages/silinx-xc16/build/build.sh, the workflow\'s)';
const LEVELS = ['-O0', '-O1', '-O2', '-Os', '-O3'];
const SOURCE = { 'helpers.c': fs.readFileSync(path.join(PKG, 'build/oracle-libs/helpers/helpers.c'), 'utf8') };
const NOTICE = 'Options have been disabled due to restricted license\nVisit https://www.microchip.com/compilers to purchase a new key.';

test('#7810 the helpers\' reference: integers rounded once to float, NaNs recognised, the results\' layout', () => {
  // ties to even, and a sticky bit far below (2^60 + 2^36 + 1 is past the half way: up)
  assert.equal(toFloat32(16777217n), 16777216);
  assert.equal(toFloat32(16777219n), 16777220);
  assert.equal(toFloat32(-16777219n), -16777220);
  assert.equal(toFloat32((1n << 60n) + (1n << 36n)), 2 ** 60);
  assert.equal(toFloat32((1n << 60n) + (1n << 36n) + 1n), 2 ** 60 + 2 ** 37);
  assert.equal(toFloat32(0xffffffffffffffffn), 2 ** 64);
  assert.equal(toFloat32(0n), 0);
  // a float NaN (0x7fc00000), an infinity (0x7f800000), a long double NaN (0x7ff8…), the largest finite double
  assert.equal(isNaN([0, 0x7fc0], 0, 2), true);
  assert.equal(isNaN([0, 0x7f80], 0, 2), false);
  assert.equal(isNaN([1, 0x7f80], 0, 2), true);
  assert.equal(isNaN([0, 0, 0, 0x7ff8], 0, 4), true);
  assert.equal(isNaN([0xffff, 0xffff, 0xffff, 0x7fef], 0, 4), false);
  // Silinx's build: 7971 words, the end mark last; XC16's, without the bit counts (59 words), 7912
  const all = expected(), xc16 = expected({ bits: false });
  assert.equal(all.length, 7971);
  assert.equal(xc16.length, 7912);
  assert.equal(all.at(-1), 0xd0e5);
  assert.deepEqual(all.slice(0, xc16.length - 1), xc16.slice(0, -1));
  // the first results: 123456789 / 123456789 = 1 r 0, then unsigned 0xdeadbeef / itself = 1 r 0
  assert.deepEqual(all.slice(0, 8), [1, 0, 0, 0, 1, 0, 0, 0]);
  // out[] as the reference says (a NaN's words 0xffff: a NaN, float or long double), then one word changed, then cut short
  const words = all.map((w) => (typeof w === 'number' ? w : 0xffff));
  assert.deepEqual(compare(words, all), {});
  assert.deepEqual(compare([...words.slice(0, 3), 7, ...words.slice(4)], all), { 3: 7 });
  assert.deepEqual(compare(words.slice(0, 10), all), { length: 10 });
  // a NaN expected where the words are not one: the difference at its first word
  const nan = all.indexOf('nan2');
  assert.deepEqual(compare(words.map((w, i) => (i === nan + 1 ? 0 : w)), all), { [nan]: 0xffff });
});

test('#7810 XC16\'s own helpers (build/oracle-libs.json): the reference\'s results at every level, x != NaN false as XC16 says', () => {
  const libs = JSON.parse(fs.readFileSync(path.join(PKG, 'build/oracle-libs.json'), 'utf8'));
  assert.deepEqual(Object.keys(libs), ['helpers']);
  assert.deepEqual(Object.keys(libs.helpers), LEVELS);
  const want = expected({ bits: false });
  for (const O of LEVELS) {
    const { words, log, differences } = libs.helpers[O];
    assert.equal(words, want.length, O);
    assert.equal(log, ['-Os', '-O3'].includes(O) ? NOTICE : '', O);
    assert.deepEqual(differences, {}, O);
  }
  // x != NaN: XC16's 0 where IEEE says 0x20 (!= alone true), 27 times for float, 27 for long double; four of them
  for (const i of [2245, 3883, 4330, 7424]) assert.equal(want[i], 0, `word ${i}`);
});

test('#7810 the package\'s helpers: libgcc.a, linked; the helpers program\'s results JavaScript\'s at every level', { skip: BUILT }, async () => {
  const { createXc16 } = await import('../packages/silinx-xc16/src/index.js');
  const xc16 = await createXc16({ read: (p) => fs.readFileSync(path.join(DIST, p)) });
  assert.ok(xc16.manifest.files.includes('sysroot/silinx/lib/libgcc.a'));
  // the archive's objects: GCC's functions (libgcc2.c's by word size, fp-bit.c's by mode)
  const t = await xc16.run('ar', ['-mdfp=/xc16', 't', 'libgcc.a'], { 'libgcc.a': fs.readFileSync(path.join(DIST, 'sysroot/silinx/lib/libgcc.a')) });
  const objects = t.log.split('\n').filter((l) => l.endsWith('.o'));
  assert.equal(objects.length, 79);
  for (const o of ['divdi3-2.o', 'umoddi3-2.o', 'muldi3-4.o', 'udivdi3-4.o', 'addsub_sf-2.o', 'div_df-2.o', 'sf_to_df-2.o', 'fixdfdi-4.o', 'clz-2.o']) assert.ok(objects.includes(o), o);
  for (const O of LEVELS) {
    const r = await xc16.build({ files: SOURCE, optimize: O });
    assert.equal(r.ok, true, r.log);
    // no warning: the free edition's notice only where it limits the level
    assert.equal(r.log.split('\n').filter((l) => l && !l.startsWith('Program: ')).join('\n'), ['-Os', '-O3'].includes(O) ? NOTICE : '', O);
    const words = results(r.hex, Pic24Node);
    assert.ok(words, `${O}: never finished`);
    assert.deepEqual(compare(words, expected()), {}, O);
  }
  // a program with no helper call links none: its size as with no library
  const plain = await xc16.build({ files: { 'main.c': '#include <xc.h>\nint main(void) { LATA = 1; for (;;); }\n' } });
  const divide = await xc16.build({ files: { 'main.c': '#include <xc.h>\nvolatile long a = 100000, b = 7;\nint main(void) { LATA = a / b; for (;;); }\n' } });
  assert.equal(plain.ok && divide.ok, true);
  assert.match(divide.map, /___divsi3/);
  assert.doesNotMatch(plain.map, /___divsi3|___addsf3/);
  // (100000 / 7 = 14285 = 0x37cd: LATA's latch, its RA0..RA7)
  const node = new Pic24Node({ hex: divide.hex });
  node.run(1e9, []);
  assert.equal(node.mcu.get(0x666) & 0xff, 0xcd);
});
