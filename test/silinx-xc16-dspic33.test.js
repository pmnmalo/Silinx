// @silinx/xc16's built package for the dsPIC33EP512MU810 (#11044): C programs built with its own libraries (GCC's helpers, picolibc,
// <libpic30.h>) and the archive's devices' database, at every level of the free edition, run on silinx-pic24's dsPIC33. There is no
// XC16 .hex to compare them with: what they compute is held against this file's own arithmetic. On the built package only (dist/:
// skipped, said why, elsewhere).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DspicNode } from '../packages/silinx-pic24/src/dspic/index.js';
import { VECTORS } from '../packages/silinx-xc16/build/mu810.mjs';
import { readDatabase } from '../packages/silinx-xc16/build/devices.mjs';

const PKG = path.join(import.meta.dirname, '../packages/silinx-xc16'), DIST = path.join(PKG, 'dist'), device = '33EP512MU810';
const BUILT = fs.existsSync(path.join(DIST, 'manifest.json')) ? false : 'its dist/ is not built here (packages/silinx-xc16/build/build.sh, the workflow\'s)';
const LEVELS = ['-O0', '-O1', '-O2', '-Os', '-O3'];
const NOTICE = 'Options have been disabled due to restricted license\nVisit https://www.microchip.com/compilers to purchase a new key.\n';
const xc16 = async () => (await import('../packages/silinx-xc16/src/index.js')).createXc16({ read: (p) => fs.readFileSync(path.join(DIST, p)) });

/** A program built with no message but its size's, run until `ready` is 1: { at(name, i) (a word of a variable) }. */
async function ran(x, source, level, steps = 3e6) {
  const r = await x.build({ files: { 'main.c': source }, device, optimize: level, extra: ['-Wall'] });
  assert.ok(r.ok, `${level}: ${r.log}`);
  // (every message of the build in the failure, not the pattern alone)
  assert.ok(new RegExp(`^${['-Os', '-O3'].includes(level) ? NOTICE.replace(/[./]/g, '\\$&') : ''}Program: \\d+ instruction words of 33EP512MU810's 175104 \\(\\d+%\\), static data \\d+ bytes of its 53248 of RAM \\(\\d+%\\)\\n$`).test(r.log), `${level}: ${r.log}`);
  const sym = (n) => parseInt(new RegExp(`0x([0-9a-f]+)\\s+_${n}\\b`).exec(r.map)[1], 16);
  const { cpu } = new DspicNode({ hex: r.hex }), at = (n, i = 0) => cpu.mem[(sym(n) >> 1) + i];
  for (let i = 0; i < steps && at('ready') !== 1; i++) cpu.step();
  assert.equal(at('ready'), 1, `${level}: main ran to its end`);
  assert.deepEqual(cpu.log.filter((l) => l.kind !== 'info').map((l) => l.text), [], level);
  return { at };
}

/** A check at every level, the failed ones told together (a build of the package waits long: one run says them all). */
async function everyLevel(check) {
  const failed = [];
  for (const level of LEVELS) await check(level).catch((e) => failed.push(e.message.startsWith(level) ? e.message : `${level}: ${e.message}`));
  assert.equal(failed.length, 0, failed.join('\n'));
}

const HEAD = `#include <xc.h>
#include <stdio.h>
#include <string.h>
#include <stdlib.h>
#pragma config FWDTEN = OFF
volatile int ready, ticks; volatile unsigned out[96]; char text[96]; static int n;
static void put(unsigned long q) { out[n++] = q; out[n++] = q >> 16; }
`;

test('#11044 32-bit and 64-bit division, floats and doubles, a structure by value, pointers above 0x7FFF, with an interrupt that uses them too', { skip: BUILT }, async () => {
  const L = [[-123456789, 98765], [2147483647, -7], [-2147483647, 65537], [5, 100000]], U = [[4000000000, 98765], [4294967295, 7], [65536, 65537]];
  const F = [[1.5, -2.25], [1e10, 3], [0.1, 0.2], [-7.75, 1e-3], [123456.79, 0.3333]], f = Math.fround;
  const program = `${HEAD}
    typedef struct { float a; long b; unsigned char c[5]; } S;
    __eds__ long far[60] __attribute__((eds, space(eds), address(0xc100)));
    volatile long l[] = { ${L.flat().map((v) => `${v}L`)} }; volatile unsigned long u[] = { ${U.flat().map((v) => `${v}UL`)} };
    volatile float f[] = { ${F.flat().map((v) => `${Number.isInteger(v) ? v.toFixed(1) : v}f`)} }; volatile long long big = -1234567890123456789LL;
    static unsigned long bits(float x) { unsigned long q; memcpy(&q, &x, 4); return q; }
    void __attribute__((interrupt, no_auto_psv)) _T1Interrupt(void) {
      static long d = 1000003L; static float g = 1.0f;
      IFS0bits.T1IF = 0; d = d / 3 + 1000003L % (d + 1); g = g * 1.5f / 1.25f;
      if (g > 1e6f) g = 1.0f;
      ticks++;
    }
    static __attribute__((noinline)) S turn(S s, long by) { s.a *= by; s.b /= by; s.c[4] ^= by; return s; }
    int main(void) {
      int i; S s = { 0.5f, 100000L, { 1, 2, 3, 4, 5 } }; long t = 0; __eds__ long *p = far;
      PR1 = 1999; T1CONbits.TON = 1; IEC0bits.T1IE = 1; INTCON2bits.GIE = 1;
      for (i = 0; i < ${L.length}; i++) { put(l[2 * i] / l[2 * i + 1]); put(l[2 * i] % l[2 * i + 1]); }
      for (i = 0; i < ${U.length}; i++) { put(u[2 * i] / u[2 * i + 1]); put(u[2 * i] % u[2 * i + 1]); }
      for (i = 0; i < ${F.length}; i++) { float a = f[2 * i], b = f[2 * i + 1]; put(bits(a + b)); put(bits(a - b)); put(bits(a * b)); put(bits(a / b)); put(a < b); }
      put((unsigned long)(big / 1000003LL)); put((unsigned long)((big / 1000003LL) >> 32)); put((long)(f[8] * 10)); put(bits((float)l[0]));
      for (i = 0; i < 60; i++) *p++ = (i - 20) * 100003L;
      for (i = 0; i < 60; i++) t += far[i] / 7;
      put(t);
      s = turn(s, 7); put(bits(s.a)); put(s.b); put(s.c[4]);
      while (ticks < 20) ;
      ready = 1;
      while (1) ;
    }`;
  const bits = (v) => new Uint32Array(new Float32Array([v]).buffer)[0], q = -1234567890123456789n / 1000003n;
  let sum = 0;
  for (let i = 0; i < 60; i++) sum += Math.trunc(((i - 20) * 100003) / 7);
  const want = [...L.flatMap(([a, b]) => [Math.trunc(a / b), a % b]), ...U.flatMap(([a, b]) => [Math.floor(a / b), a % b]),
    ...F.flatMap(([a, b]) => [bits(f(a) + f(b)), bits(f(a) - f(b)), bits(f(a) * f(b)), bits(f(a) / f(b)), a < b ? 1 : 0]),
    Number(BigInt.asUintN(32, q)), Number(BigInt.asUintN(32, q >> 32n)), Math.trunc(f(f(123456.79) * 10)), bits(-123456789), sum, bits(3.5), 14285, 5 ^ 7].map((x) => x >>> 0);
  assert.ok(2 * want.length <= 96);
  const x = await xc16();
  await everyLevel(async (level) => {
    const { at } = await ran(x, program, level);
    assert.deepEqual(want.map((_, i) => at('out', 2 * i) + 65536 * at('out', 2 * i + 1)), want, level);
  });
});

test('#11044 the C library and <libpic30.h>: snprintf, strtol, malloc, setjmp; __delay_us by Timer1', { skip: BUILT }, async () => {
  const program = `${HEAD}
    #include <setjmp.h>
    #define FCY 70000000UL
    #include <libpic30.h>
    static jmp_buf back;
    static __attribute__((noinline)) void leave(int k) { char frame[20]; memset(frame, k, sizeof frame); if (frame[3] == k) longjmp(back, k); }
    int main(void) {
      int again; char *m = malloc(100);
      snprintf(text, sizeof text, "%d %ld %x %.3f %s", -5, 1234567L, 0xbeef, 2.5, "ok");
      put(m != NULL); free(m); put(strtol("-70000", NULL, 10));
      again = setjmp(back); if (!again) leave(9);
      put(again);
      T1CON = 0x8000; __delay_us(10); T1CON = 0; put(TMR1);
      ready = 1;
      while (1) ;
    }`;
  const x = await xc16();
  await everyLevel(async (level) => {
    const { at } = await ran(x, program, level), long = (i) => at('out', 2 * i) + 65536 * at('out', 2 * i + 1);
    let s = '';
    for (let i = 0; i < 96 && !s.includes('\0'); i++) s += String.fromCharCode((at('text', i >> 1) >> (8 * (i & 1))) & 0xff);
    assert.equal(s.split('\0')[0], '-5 1234567 beef 2.500 ok', level);
    assert.deepEqual([long(0), long(1), long(2)], [1, (-70000) >>> 0, 9], level);
    assert.ok(long(3) >= 700 && long(3) < 712, `${level}: ${long(3)} cycles for 700`);
  });
});

test('#11044 the interrupt vectors of Silinx\'s header and linker script are the compiler\'s for this chip: each name at its address', { skip: BUILT }, () => {
  const { records } = readDatabase(fs.readFileSync(path.join(DIST, 'xc16/bin/c30_device.info'))), id = records.find((r) => r.kind === 4 && r.name === device).id;
  // (a vector's record: its address less the reset's GOTO, 4; the alternate table's, AltT1Interrupt, one more)
  const known = {};
  for (const r of records) if (r.kind === 2 && r.id === id && !/^_+Alt/.test(r.name)) (known[r.bytes.readUInt16LE(33) + 4] ??= []).push(r.name.replace(/^_+/, ''));
  assert.ok(Object.keys(known).length > 80, 'the records read');
  const other = Object.entries(VECTORS).filter(([k, a]) => !known[a]?.includes(k.replace(/^_+/, ''))).map(([k, a]) => `${k} at 0x${a.toString(16)}: ${known[a]?.join(', ') ?? 'none'}`);
  assert.deepEqual(other, []);
});
