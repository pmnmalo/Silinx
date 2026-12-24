// The PIC16 C compiler (#10325) on programs whose results are worked out by hand from C's rules, not by another compiler: the
// signs kept over 32 bits, the division at its limits, comparisons of mixed signs, pointers to pointers, a pointer to a const
// in either memory, structs by value, a switch that falls, carries, unions and bit-fields. { name, main's body, what is before
// it, r1, r2… }. And what has no end: files that include themselves, macros that double, an expression nested too deep.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { errorsOf, values } from './pic24-pic16-cc-lib.mjs';

const PROGRAMS = [
 ['signed char to long, shifts', 'volatile signed char c = -5; long l = c; r1 = (unsigned int)(l >> 1); r2 = (unsigned int)(l >> 17); r3 = (unsigned int)((unsigned long)l >> 28);', '', [0xfffd, 0xffff, 15]],
 ['x = c ? x+1 : x; x = !x', 'volatile unsigned char k = 1; unsigned int x = 7; x = k ? x + 1 : x; r1 = x; x = !x; r2 = x; x = !x; r3 = x;', '', [8, 0, 1]],
 ['x=(int)(x>>8) in a long', 'volatile unsigned long v = 0x12F456UL; unsigned long x = v; x = (int)(x >> 8); r1 = (unsigned int)x; r2 = (unsigned int)(x >> 16); x = v; x = (signed char)(x >> 8); r3 = (unsigned int)(x >> 16);', '', [0x12f4, 0, 0xffff]],
 ['division extremes', 'volatile long a = -2147483647L - 1; volatile long b = 3; volatile unsigned long u = 0xFFFFFFFFUL, w = 0x80000001UL; r1 = (unsigned int)(a / b); r2 = (unsigned int)(a % b); r3 = (unsigned int)(u % w); r4 = (unsigned int)((u % w) >> 16); volatile int i = -7; r5 = i / 2; r6 = i % 4; r7 = i / -2;', '', [Number(BigInt.asUintN(16, -2147483648n / 3n)), 65534, 0xfffe, 0x7fff, 65533, 65533, 3]],
 ['signed/unsigned compares', 'volatile int a = -1; volatile unsigned int b = 1; volatile signed char c = -1; volatile unsigned char d = 255; volatile long l = -1; r1 = a > b; r2 = c == d; r3 = c < d; r4 = l < b; r5 = (unsigned char)c == d; r6 = a < c; r7 = l == a;', '', [1, 0, 1, 1, 1, 0, 1]],
 ['nested calls, args', 'r1 = sub(sub(9, 2), sub(3, sub(2, 1))); r2 = sub(g = 5, g2()); r3 = sum3(1, sum3(2, 3, 4), sum3(5, 6, 7));', 'unsigned int g; unsigned int g2(void) { return 2; } int sub(int a, int b) { return a - b; } int sum3(int a, int b, int c) { return a * 100 + b * 10 + c; }', [5, 3, 100 + 2340 + 567]],
 ['pointers to pointers, post increments', 'char b[4]; char *p = b; char **q = &p; *(*q)++ = 1; *(*q)++ = 2; *p++ = 3; *p = 4; r1 = b[0] * 1000 + b[1] * 100 + b[2] * 10 + b[3]; r2 = p - b; const char *s = "xyz"; s++; r3 = *s++; r4 = *s; r5 = ("abc")[1]; r6 = 2["abc"];', '', [1234, 3, 121, 122, 98, 99]],
 ['const pointer to data or program', 'char d[3] = {9, 8, 7}; volatile unsigned char k = 1; const char *p = k ? d : t; r1 = p[2]; p = k ? t : d; r2 = p[2]; r3 = total(d, 3); r4 = total(t, 3);', 'const char t[3] = {1, 2, 3}; unsigned int total(const char *p, unsigned char n) { unsigned int s = 0; while (n--) s += *p++; return s; }', [7, 3, 24, 6]],
 ['structs by value, nested, arrays', 'struct s a = mk(3), b; b = a; b.p.y += 5; struct s v[2]; v[1] = b; volatile unsigned char i = 1; r1 = v[i].p.x; r2 = v[i].p.y; r3 = v[i].c[2]; v[i].c[i + 1]--; r4 = v[1].c[2]; r5 = sizeof(struct s); r6 = a.p.y;', 'struct p { int x, y; }; struct s { char c[3]; struct p p; }; struct s mk(int n) { struct s r = {{1, 2, 3}, {n, n * 1000}}; return r; }', [3, 3005, 3, 2, 7, 3000]],
 ['switch: fall, default in the middle, loop', 'unsigned char i; r1 = 0; for (i = 0; i < 6; i++) { switch (i) { case 0: r1 += 1; case 1: r1 += 10; break; default: r1 += 100; continue; case 4: r1 += 1000; } r1 += 1; } volatile int m = -3; switch (m) { case -3: r2 = 1; break; default: r2 = 9; }', '', [1 + 10 + 1 + 10 + 1 + 300 + 1000 + 1, 1]],
 ['long add/sub carries', 'volatile unsigned long a = 0x00FFFFFFUL, b = 1, c = 0xFF00FFFFUL; unsigned long x = a + b; r1 = x >> 16; x = x - b; r2 = x >> 16; x += c; r3 = x; r4 = x >> 16; x = b - x; r5 = x; r6 = x >> 16; x = 5 - x; r7 = x;', '', [0x100, 0xff, 0xfffe, 0, 3, 0xffff, 2]],
 ['goto, do, comma, logical', 'int n = 0; again: n++; if (n < 5) goto again; r1 = n; do n--; while (n > 2 && n != 0); r2 = n; r3 = (n = 4, n + 1); r4 = (n == 4 || (n = 9)) + n;', '', [5, 2, 5, 5]],
 ['union, bit-fields', 'union { unsigned int w; unsigned char b[2]; struct { unsigned a : 3; unsigned b : 5; unsigned c : 1; } f; } u; u.w = 0; u.f.a = 5; u.f.b = 21; u.f.c = 1; r1 = u.w; u.f.b++; r2 = u.f.b; u.f.a--; r3 = u.b[0]; r4 = (u.f.a ^= 3);', '', [0x100 | (21 << 3) | 5, 22, (22 << 3) | 4, 7]],
];
for (const [name, body, before, want] of PROGRAMS) {
  test(`#10325 worked out by hand: ${name}`, () => assert.deepEqual(values(body, before, { quiet: true }), want));
}

const MAIN = 'void main(void) {}', times = (n, s) => Array.from({ length: n }, (_, i) => s(i)).join('\n');
const GROWS = 'this source grows past 200000 tokens with its #includes and its macros', DEEP = 'this is nested too deep';

test('#10325 files that include themselves twice, or each other: one error, at once; the next source is still read', () => {
  const over = (file, name) => `${file}:1: #include "${name}": over 32 files deep, does it include itself?`, twice = '#include "a.h"\n#include "a.h"\n';
  assert.deepEqual(errorsOf({ 'main.c': `#include "a.h"\n${MAIN}`, 'a.h': twice, 'z.c': '\nint $;' }), [over('a.h', 'a.h'), "z.c:2: '$' is no character of C"]);
  assert.deepEqual(errorsOf({ 'main.c': `#include "b.h"\n${MAIN}`, 'b.h': twice, 'a.h': '#include "b.h"\n' }), [over('a.h', 'b.h')]);
});

test('#10325 a source that doubles, by 30 files or by its macros: an error on a line, at once', () => {
  const files = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`h${i}.h`, i < 29 ? `#include "h${i + 1}.h"\n`.repeat(2) : '']));
  const [tree, ...more] = errorsOf({ 'main.c': `#include "h0.h"\n${MAIN}`, ...files });
  assert.deepEqual([tree.replace(/^h\d+\.h:[12]: /, ''), more], [GROWS, []]);
  assert.deepEqual(errorsOf(`#define A0 1\n${times(40, (i) => `#define A${i + 1} A${i} A${i}`)}\n${MAIN}\nint x = A40;`), [`43: ${GROWS}`]);
  assert.deepEqual(errorsOf(`#define D(x) x x x x x x x x\n${MAIN}\nint x = ${'D('.repeat(12)}1${')'.repeat(12)};`), [`3: ${GROWS}`]);
  // (a long table is no such thing)
  assert.deepEqual(errorsOf(`#define ONE 1,\n#include <xc.h>\nconst char t[] = { ${'ONE '.repeat(1500)} };\nvoid main(void) { PORTB = t[PORTC]; }`), []);
});

test('#10325 thousands of ( ), of { or of terms one inside another: an error on its line, in an #if and in a macro too', () => {
  const nest = (n) => `${'('.repeat(n)}1${')'.repeat(n)}`;
  assert.deepEqual(errorsOf(`void main(void) {\n  int x;\n  x = ${nest(50000)};\n}`), [`3: ${DEEP}`]);
  assert.deepEqual(errorsOf(`${MAIN}\n#if ${nest(50000)}\n#endif`), [`2: ${DEEP}`]);
  assert.deepEqual(errorsOf(`void main(void) {\n${'{'.repeat(50000)}`), [`2: ${DEEP}`]);
  // (a sum is read in a row, and nested in the code made of it: its function's line)
  assert.deepEqual(errorsOf(`int x;\nvoid main(void) {\n  x = x${' + x'.repeat(50000)};\n}`), [`2: ${DEEP}`]);
  assert.deepEqual(errorsOf(`#define D(x) x\n${MAIN}\nint x =\n${'D('.repeat(20000)}1${')'.repeat(20000)};`), [`4: ${DEEP}`]);
  assert.deepEqual(values(`r1 = ${nest(50)};`), [1]);
});
