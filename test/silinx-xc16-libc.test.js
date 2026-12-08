// @silinx/xc16's C library (#7816, packages/silinx-xc16): picolibc 1.8.12 built by the package's own cc1 (build/picolibc.mjs,
// libc.a and libm.a), its headers in the sysroot. XC16's oracle (build/oracle-libc/, built by XC16 v2.10 with its own
// headers and libraries: build/oracle-libc.json): the libc program's text the same as XC16's at every level, %g's style
// XC16's (Pedro's choice). stdout, stderr and stdin on UART1, in the PIC24 emulator; setjmp and longjmp; picolibc's own
// tests, from its source (the workflow's, $SILINX_PICOLIBC_SRC). The builds on the built package only (dist/: skipped,
// said why, elsewhere).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Pic24Node } from '../packages/silinx-pic24/src/index.js';
import { text, compare } from '../packages/silinx-xc16/build/oracle-libc/text.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PKG = path.join(ROOT, 'packages/silinx-xc16');
const DIST = path.join(PKG, 'dist');
const BUILT = fs.existsSync(path.join(DIST, 'manifest.json')) ? false : 'its dist/ is not built here (packages/silinx-xc16/build/build.sh, the workflow\'s)';
const SRC = process.env.SILINX_PICOLIBC_SRC;
const PICOLIBC = BUILT || (SRC && fs.existsSync(path.join(SRC, 'test')) ? false
  : 'picolibc\'s source is not here (SILINX_PICOLIBC_SRC: the workflow\'s, build.sh\'s $WORK/picolibc-1.8.12)');
const LEVELS = ['-O0', '-O1', '-O2', '-Os', '-O3'];
const NOTICE = 'Options have been disabled due to restricted license\nVisit https://www.microchip.com/compilers to purchase a new key.';
const CONFIG = '__asm__(".section __FWDT.sec, code\\n\\t.pword 0xFFFF9F\\n\\t.section __FICD.sec, code\\n\\t.pword 0xFFFFDF\\n\\t.text");\n';
const LATA = 0x0666, U1TXREG = 0x039c;
const xc16 = async () => (await import('../packages/silinx-xc16/src/index.js')).createXc16({ read: (p) => fs.readFileSync(path.join(DIST, p)) });

/** A program run in the emulator until LATA is 0xa5 (at most `max` ms): what it sent on UART1, whether it finished. */
function run(hex, max = 2000, input = '') {
  const node = new Pic24Node({ hex });
  const tx = node.mcu.regs.get(U1TXREG), write = tx.write, sent = [];
  tx.write = (v, ...a) => { sent.push(v & 0xff); return write(v, ...a); };
  let ms;
  for (ms = 50; ms <= max && (node.mcu.get(LATA) & 0xff) !== 0xa5; ms += 50) node.run(ms * 1e9, []);
  return { node, done: (node.mcu.get(LATA) & 0xff) === 0xa5, sent: String.fromCharCode(...sent) };
}

test('#7816 the libc program: XC16\'s text at every level, %g\'s too (its style by the exponent before rounding)', { skip: BUILT }, async () => {
  const oracle = JSON.parse(fs.readFileSync(path.join(PKG, 'build/oracle-libc.json'), 'utf8')).libc;
  const files = { 'libc.c': fs.readFileSync(path.join(PKG, 'build/oracle-libc/libc/libc.c'), 'utf8') };
  const x = await xc16();
  for (const O of LEVELS) {
    // XC16's own build: its notice at -Os and -O3 (the free licence), no warning
    assert.equal(oracle[O].log, ['-Os', '-O3'].includes(O) ? NOTICE : '', O);
    // no difference: %g as XC16 prints it (0.0001f 1e-04, 999999.5f 1000000, %.4g of 9999.6f 10000), C's elsewhere
    assert.deepEqual(oracle[O].differences, {}, O);
    assert.deepEqual(oracle[O].text.split('|').slice(12, 14), ['100000 1e+06 1e-04 1e-05', '1000000 1e+07 1e-04 100 10000 -1e-04 9.9999e-05'], O);
    const r = await x.build({ files, optimize: O });
    assert.ok(r.ok, r.log);
    // the package's: the same notice (XC16's own cc1), then the program's size
    const [notice, size] = [r.log.slice(0, oracle[O].log.length), r.log.slice(oracle[O].log.length).replace(/^\n/, '')];
    assert.equal(notice, oracle[O].log, O);
    assert.match(size, /^Program: \d+ instruction words of 24FJ1024GB610's 352128 \(\d+%\), static data \d+ bytes of its 32768 of RAM \(\d+%\)\n$/, O);
    const mine = text(r.hex, Pic24Node);
    assert.deepEqual(compare(oracle[O].text, mine), oracle[O].differences, O);
    assert.equal(mine.split('|').length, 42, O);
  }
});

test('#5938 <libpic30.h>\'s delays: __delay32, __delay_ms and __delay_us timed by Timer1 as XC16\'s libpic30\'s at every level', { skip: BUILT }, async () => {
  const oracle = JSON.parse(fs.readFileSync(path.join(PKG, 'build/oracle-libc.json'), 'utf8')).delays;
  const files = { 'delays.c': fs.readFileSync(path.join(PKG, 'build/oracle-libc/delays/delays.c'), 'utf8') };
  const x = await xc16();
  for (const O of LEVELS) {
    assert.equal(oracle[O].log, ['-Os', '-O3'].includes(O) ? NOTICE : '', O);
    assert.deepEqual(oracle[O].differences, {}, O);
    const r = await x.build({ files, optimize: O });
    assert.ok(r.ok, r.log);
    const mine = text(r.hex, Pic24Node);
    assert.deepEqual(compare(oracle[O].text, mine), {}, O);
    // max(cycles, 12) a call, the caller's moves and Timer1's reads besides (4 cycles at -O0 and -O1, 2 above)
    const extra = ['-O0', '-O1'].includes(O) ? 4 : 2, cases = mine.split('|');
    assert.equal(cases[0], '3', O);
    for (const c of cases.slice(1, 22)) {
      const [n, t] = c.split(' ').map(Number);
      assert.equal(t, (Math.max(n, 12) + extra) % 65536, `${O}: __delay32(${n})`);
    }
    // __delay_us(1), (10), (250), __delay_ms(1), (25) at FCY 2 MHz: 2, 20, 500, 2000, 50000 cycles (12 at the least)
    assert.deepEqual(cases.slice(24, 29), ['16', '24', '504', '2004', '50004'], O);
  }
});

test('#7816 stdout, stderr and stdin on UART1: printf, puts, fputs, putchar, getchar; off when UART1 is', { skip: BUILT }, async () => {
  const x = await xc16();
  const program = (body) => `#include <xc.h>\n#include <stdio.h>\n${CONFIG}int main(void) {\n${body}\n  LATA = 0xa5;\n  for (;;) { }\n}\n`;
  const on = '  U1BRG = 0; U1MODE = 1u << UARTEN_BIT; U1STA = 1u << UTXEN_BIT;\n';
  const drain = '  while (!(U1STA & (1u << TRMT_BIT))) { }\n';
  const r = await x.build({ files: { 'main.c': program(`${on}  printf("Hello %d\\n", 42); puts("ok"); fputs("err\\n", stderr);
  putchar('!'); fflush(stdout);\n${drain}`) }, optimize: '-O1' });
  assert.ok(r.ok, r.log);
  const { done, sent } = run(r.hex);
  assert.ok(done);
  assert.equal(sent, 'Hello 42\nok\nerr\n!');
  // UART1 off: nothing sent, the program not held; getchar's EOF
  const off = await x.build({ files: { 'main.c': program('  printf("lost\\n");\n  c = getchar();').replace('int main', 'volatile int c __attribute__((address(0x1000)));\nint main') },
    optimize: '-O2' });
  assert.ok(off.ok, off.log);
  const o = run(off.hex);
  assert.ok(o.done);
  assert.equal(o.sent, '');
  assert.equal(o.node.mcu.get(0x1000), 0xffff);
});

test('#7816 setjmp and longjmp: a jump out of nested calls, the registers it keeps, longjmp(env, 0) returning 1', { skip: BUILT }, async () => {
  const x = await xc16();
  const main = `#include <xc.h>\n#include <setjmp.h>\n${CONFIG}static jmp_buf env;\nvolatile int r[4] __attribute__((address(0x1000)));
static void deep(int n, int v) { if (n == 0) longjmp(env, v); deep(n - 1, v); }
int main(void) {
  register int kept = 1234;
  volatile int k = 0;
  int v = setjmp(env);
  r[k++] = v;
  if (k == 1) deep(8, 42);
  if (k == 2) deep(3, 0);
  r[k++] = kept;
  LATA = 0xa5;
  for (;;) { }
}\n`;
  for (const O of LEVELS) {
    const b = await x.build({ files: { 'main.c': main }, optimize: O });
    assert.ok(b.ok, b.log);
    const { node, done } = run(b.hex);
    assert.ok(done, O);
    assert.deepEqual([0, 1, 2, 3].map((i) => node.mcu.get(0x1000 + 2 * i)), [0, 42, 1, 1234], O);
  }
});

// picolibc's own tests (its test/): main renamed, its exit status kept by a harness's _exit (at 0x1000, then LATA 0xa5),
// UART1 on for what they print. Those that need what Silinx's port has not (a file system's close, getentropy,
// setlocale, C23's SIZE_WIDTH) are not run, nor long-long (minutes of the emulator's time)
const HARNESS = `#undef main
#include <xc.h>
#include <stdlib.h>
int picolibc_test_main(void);
volatile int status __attribute__((address(0x1000)));
void _exit(int s) {
  status = s;
  while (!(U1STA & (1u << TRMT_BIT))) { }
  LATA = 0xa5;
  for (;;) { }
}
int main(void) {
  U1BRG = 0;
  U1MODE = 1u << UARTEN_BIT;
  U1STA = 1u << UTXEN_BIT;
  exit(picolibc_test_main());
}
`;
const TESTS = ['test-string/test-strncpy.c', 'test-string/test-ffs.c', 'test-setjmp.c', 'test-stdlib/test-malloc.c',
  'test-stdio/test-put.c', 'test-string/test-strchr.c', 'test-string/test-memchr-simple.c', 'test-stdlib/test-strtod.c',
  'test-stdlib/test-efcvt.c', 'test-stdlib/test-atexit.c', 'test-stdio/test-ungetc.c', 'test-stdio/test-fdevopen.c'];

test('#7816 picolibc\'s own tests pass in the emulator', { skip: PICOLIBC }, async () => {
  const x = await xc16();
  for (const t of TESTS) {
    const files = { 'harness.c': HARNESS, [path.basename(t)]: fs.readFileSync(path.join(SRC, 'test', t), 'utf8') };
    const r = await x.build({ files, optimize: '-O1', extra: ['-Dmain=picolibc_test_main', '-DTESTS_ENABLE_ALL'] });
    assert.ok(r.ok, `${t}: ${r.log}`);
    const { node, done, sent } = run(r.hex, 60000);
    assert.ok(done, `${t}: never finished; ${sent.slice(-200)}`);
    assert.equal(node.mcu.get(0x1000), 0, `${t}: ${sent.slice(-200)}`);
  }
});
