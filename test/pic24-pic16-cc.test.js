// The PIC16 C compiler's language (#10325, packages/silinx-pic24/src/pic16/cc): integers of 8 and 16 bits, C's promotions and
// conversions, _Bool and __bit, the statements, functions and their memory, several files, the preprocessor; each program
// run on the emulator (its values written by hand), and what is not C or not supported refused, the exact text on its line.
// The random programs against avr-gcc are pic24-pic16-cc-random.test.js's, the chip's names pic24-pic16-cc-chip.test.js's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile } from '../packages/silinx-pic24/src/pic16/cc/index.js';
import { built, errorsOf, ran, said } from './pic24-pic16-cc-lib.mjs';

/** The values of `out`'s variables after main's body. */
function values(body, before = '', o = {}) {
  const names = [...new Set([...body.matchAll(/\br\d+\b/g)].map((m) => m[0]))];
  const src = `${before}\n${names.map((n) => `unsigned int ${n};`).join(' ')} unsigned char done;\nvoid main(void) {\n${body}\ndone = 1;\nfor (;;);\n}\n`;
  const { get, log } = ran(src, o);
  assert.deepEqual(log, []);
  return names.sort((a, b) => a.slice(1) - b.slice(1)).map((n) => get(n));
}
const u = (v) => v & 0xffff;

test('#10325 integers: plain char unsigned, int 16 bits, the promotions, a sum\'s wrap, signs kept by a shift and by a cast', () => {
  assert.deepEqual(values('r1 = c + 100; r2 = (char)(c + 100); c += 100; r3 = c; r4 = s; r5 = (unsigned char)s; r6 = s >> 1; r7 = (unsigned char)s >> 1; r8 = -s; r9 = ~c;',
    'char c = 200; signed char s = -128;'), [300, 44, 44, u(-128), 128, u(-64), 64, 128, u(~44)]);
  assert.deepEqual(values('r1 = i + 1; r2 = i + 1 < i; r3 = w - 1; r4 = w < -1; r5 = (int)w < -1; r6 = c - 1 < 0; r7 = c - 1u < 0; r8 = i >> 14; r9 = (i + 1) >> 15;',
    'int i = 32767; unsigned int w = 0; char c = 0;'), [0x8000, 1, 0xffff, 1, 0, 1, 0, 1, 0xffff]);
  assert.deepEqual(values('r1 = 0x7fff + 0; r2 = 40000 - 39999; r3 = 1UL << 20 >> 16; r4 = 100000 / 7 % 1000; r5 = -7 / 2; r6 = -7 % 2; r7 = \'A\' + \'\\n\' + \'\\x1f\'; r8 = 0b1010 + 017 + 0x1F; r9 = sizeof(int) + sizeof c * 10; r10 = 500000UL / 1000;',
    'char c;'), [32767, 1, 16, 285, u(-3), u(-1), 65 + 10 + 31, 10 + 15 + 31, 12, 500]);
});

test('#10325 comparisons at the ends of each type, signed and unsigned, with constants on both sides', () => {
  const cases = [], want = [];
  const list = [-32768, -32767, -129, -128, -1, 0, 1, 127, 128, 255, 256, 32767];
  for (const y of list) {
    const text = y === -32768 ? '(-32767 - 1)' : `(${y})`, bits = (f) => list.reduce((m, x, i) => m | (f(x, y) ? 1 << i : 0), 0);
    for (const [o, f] of [['<', (a, b) => a < b], ['>=', (a, b) => a >= b], ['==', (a, b) => a === b]]) {
      const n = cases.length;
      cases.push(`x = -32767 - 1; ${list.map((v, i) => `x = ${v === -32768 ? '-32767 - 1' : v}; if (${n % 2 ? `x ${o} ${text}` : `!(${text} ${{ '<': '<=', '>=': '>', '==': '!=' }[o]} x)`}) r${n + 1} |= ${2 ** i}u;`).join(' ')}`);
      // (!(y <= x) is x < y, !(y > x) is x >= y, !(y != x) is x == y)
      want.push(bits(f));
    }
  }
  for (let i = 0; i < cases.length; i += 6) assert.deepEqual(values(cases.slice(i, i + 6).join('\n'), 'int x;', { cycles: 1e6 }), want.slice(i, i + 6));
});

test('#10325 _Bool and __bit: a value made 0 or 1, or its low bit; ?:, the comma, && and || that stop early', () => {
  assert.deepEqual(values(`b = 0x40; r1 = b; f = 0x40; r2 = f; f = 0x41; r3 = f; b = !b; r4 = b; f = ~f; r5 = f; r6 = (bool)0x100; r7 = yes(4); r8 = low(6);
    r9 = zero() && count(); r10 = !zero() || count(); r11 = n; r12 = one && count(); r13 = n; r14 = (count(), count(), n); r15 = one ? 5 : count(); r16 = n; b = 3 > 2; r17 = b;`,
  `#include <stdbool.h>
bool b; __bit f; unsigned char n, one = 1;
bool yes(int x) { return x; }
__bit low(int x) { return x; }
char zero(void) { return 0; }
char count(void) { n++; return 0; }`), [1, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 1, 3, 5, 3, 1]);
});

test('#10325 the statements: if and else, while, do, for with its parts left out, break, continue, goto, nested blocks\' names', () => {
  assert.deepEqual(values(`int i; for (i = 0; i < 10; i++) { if (i == 3) continue; if (i == 6) break; r1 += i; } r2 = i;
    while (i) i--; r3 = i; do i += 7; while (i < 20); r4 = i; for (;;) { if (++i > 30) break; } r5 = i;
    for (unsigned char k = 250; k; k++) r6++; { int i = 5; { int i = 9; r7 = i; } r7 += i; } r8 = i;
    again: r9++; if (r9 < 4) goto again; if (r9 == 4) if (r9 == 5) r10 = 1; else r10 = 2;
    for (int a = 0, b = 10; a < b; a++, b--) r11 = a;`), [0 + 1 + 2 + 4 + 5, 6, 0, 21, 31, 6, 14, 31, 4, 2, 4]);
});

test('#10325 functions: arguments that call the same function, results used together, a static that stays, a parameter changed; each its own memory', () => {
  const src = 'int add(int a, unsigned char b) { return a + b; }\nint twice(int x) { x = add(x, 0) + add(x, 0); return x; }\nunsigned char next(void) { static unsigned char n = 10; return n++; }\nvoid put(void) { global = add(global, 5); }';
  const body = 'r1 = add(add(1, 2), add(3, add(4, 5))); r2 = twice(100) + twice(-3); r3 = next() + 0; r3 = next(); r4 = add(1, 1) - add(2, 5); put(); put(); r5 = global; next(); r6 = next();';
  const want = [15, 194, 11, u(-5), 10, 13];
  assert.deepEqual(values(body, `int global;\n${src}`), want);
  assert.deepEqual(values(body, `int global;\n${src}`, { apart: true }), want, 'with no memory shared, the same');
  const ram = (apart) => built('void a(void) { int x = 1; x++; } void b(void) { int y = 2; y++; } void main(void) { a(); b(); }', { apart }).ram;
  assert.deepEqual([ram(false), ram(true)], [2, 4], 'two functions never active together share theirs');
});

test('#10325 the calls: eight one inside another run, nine are refused with their chain; recursion refused, through another function too', () => {
  const chain = (n) => `${Array.from({ length: n }, (_, i) => `void f${i}(void) { ${i ? `f${i - 1}();` : 'n++;'} }\n`).join('')}`;
  assert.deepEqual(values('f7(); f7(); r1 = n;', `unsigned char n;\n${chain(8)}`), [2]);
  assert.deepEqual(errorsOf(`unsigned char n;\n${chain(9)}void main(void) { f8(); }`), ['11: main calls f8 calls f7 calls f6 calls f5 calls f4 calls f3 calls f2 calls f1 calls f0: 9 calls one inside another, and the chip\'s stack holds 8']);
  assert.deepEqual(errorsOf('int f(int n) { return n ? f(n - 1) : 0; }\nvoid main(void) { f(3); }'), ['1: f calls f: recursion is not supported']);
  assert.deepEqual(errorsOf('void b(void);\nvoid a(void) { b(); }\nvoid b(void) {\n  a();\n}\nvoid main(void) { a(); }'), ['4: a calls b calls a: recursion is not supported']);
  assert.deepEqual(errorsOf('void main(void);\nvoid f(void) { main(); }\nvoid main(void) { f(); }'), ['2: main cannot be called: recursion is not supported']);
});

test('#10325 a volatile variable is read each time: a loop that waits for it reads it, though W still holds its value', () => {
  const r = built('volatile unsigned char flag, x; void main(void) { flag = 0; while (!flag); x = flag; for (;;); }');
  const code = r.code.filter((i) => i.fn === 'main').map((i) => i.text);
  assert.deepEqual(code.slice(0, 7), ['CLRF flag', 'MOVF flag, W', 'BTFSC STATUS, 2', `GOTO 0x${(r.code.find((i) => i.fn === 'main').addr + 1).toString(16).toUpperCase().padStart(4, '0')}`, 'MOVF flag, W', 'MOVWF x', code[6]]);
});

test('#10325 several files: their functions, extern variables, a static of the same name in each, a header in a folder, included once', () => {
  const files = {
    'main.c': '#include "lib/led.h"\n#include "lib/led.h"\nstatic int n = 1;\nint shared = 5;\nunsigned char done;\nint out;\nvoid main(void) { step(); step(); out = n + total + twice(shared); done = 1; for (;;); }',
    'lib/led.h': '#ifndef LED_H\n#define LED_H\n#include "types.h"\nextern int total;\nvoid step(void);\nword twice(word x);\n#endif',
    'lib/types.h': 'typedef unsigned int word;',
    'lib/led.c': '#include "led.h"\nstatic int n = 100;\nextern int shared;\nint total;\nvoid step(void) { total += n; shared++; }\nword twice(word x) { return x + x; }',
  };
  assert.equal(ran(files).get('out'), 1 + 200 + 14);
  assert.deepEqual(errorsOf({ ...files, 'lib/led.c': '#include "led.h"\nint total;\nint twice(int x) { return x; }' }), ['lib/led.c:3: twice is declared otherwise in lib/led.h, line 6']);
  assert.deepEqual(errorsOf({ ...files, 'lib/led.c': '#include "led.h"\nint total;' }), ['7: step is declared and not defined: is its .c in the project?', '7: twice is declared and not defined: is its .c in the project?']);
  assert.deepEqual(errorsOf({ 'main.c': 'int x;\nvoid main(void) { x++; }', 'b.c': 'int x;' }), ['1: x is defined in b.c too: only one file defines it, the others say extern']);
  assert.deepEqual(errorsOf('extern int x;\nvoid main(void) { x = 1; }'), ['2: x is extern and no file defines it']);
  assert.deepEqual(errorsOf({ 'a.h': '' }), ['-: there is no .c file to compile']);
  assert.deepEqual(errorsOf('int f(void) { return 1; }'), ['-: there is no function main: void main(void)']);
});

test('#10325 the preprocessor: macros with arguments, in one another and over lines, #if and its family, #undef, the lines kept', () => {
  assert.deepEqual(values(`r1 = MAX(3, MAX(TEN, 4)); r2 = SQ(1 +
      2); r3 = LEVEL; r4 = NESTED; r5 = SELF; r6 = CALL (7);`, `#define TEN 10 /* ten */
#define MAX(a, b) ((a) > (b) ? (a) : (b))
#define SQ(x) ((x) * (x))
#define DEBUG
#if defined(DEBUG) && !defined NOTHING && (2 + 3 * 4 == 14)
#define LEVEL 2
#elif 1
#define LEVEL 3
#else
#error no
#endif
#ifdef NOTHING
# if 1
int bad bad;
# else
int bad bad;
# endif
#elif 0
#else
#define NESTED \\
  7
#endif
#define SELF self + 1
#define self 4
#define CALL(x) x
#undef DEBUG
#ifndef DEBUG
#pragma once
#endif`.replace('#pragma once\n', '')), [10, 9, 2, 7, 5, 7]);
  assert.deepEqual(errorsOf('#define A(x) x\n#if A(1\n#endif\nvoid main(void) {}'), ['2: A: its ) is missing']);
  assert.deepEqual(errorsOf('#include "no.h"\n#include <stdio.h>\n#if 1\n#foo\n#error stop here\nvoid main(void) {}'), ['1: there is no file "no.h"', '2: <stdio.h> is not a header this compiler has: it has <xc.h>, <stdint.h>, <stdbool.h>', '4: #foo is no directive of C', '5: #error stop here', '3: this #if has no #endif']);
  assert.deepEqual(errorsOf({ 'main.c': '#include "a.h"\nvoid main(void) {}', 'a.h': '#include "a.h"' }), ['a.h:1: #include "a.h": over 32 files deep, does it include itself?']);
  const w = compile({ files: { 'main.c': '#define A 1\n#define A 2\n#define B 1\n#define B 1\n#pragma once\n#warning look\nvoid main(void) {}' } });
  assert.deepEqual([said(w.warnings), w.ok], [['2: A is defined again, otherwise', '5: #pragma once is ignored', '6: #warning look'], true]);
});

test('#10325 what is not supported is refused by its name, on its line, and what follows is still read', () => {
  const inMain = (line) => errorsOf(`int x, y;\nvoid main(void) {\n${line}\n}`), top = (line) => errorsOf(`${line}\nvoid main(void) {}`);
  const milli = 'work in integers of a smaller unit, millivolts for volts';
  const cases = [
    ['x = y * 3;', '3: * of values that are not constant is not supported yet'], ['x /= 2;', '3: / of values that are not constant is not supported yet'], ['x = y % 10;', '3: % of values that are not constant is not supported yet'],
    ['switch (x) { case 1: break; }', '3: switch is not supported yet'], ['char a[4];', '3: arrays are not supported yet'], ['char *p;', '3: pointers are not supported yet'], ['x = *y;', '3: pointers are not supported yet'],
    ['f(&x);', '3: there is no function f: declare it before it is called'], ['x = &y;', '3: pointers are not supported yet'], ['x[0] = 1;', '3: arrays are not supported yet'], ['x.a = 1;', '3: struct is not supported yet'],
    ['float v;', `3: float is not supported: ${milli}`], ['double v;', `3: double is not supported: ${milli}`], ['x = 2.5;', '3: floating point is not supported: work in a smaller unit, millivolts for volts'], ['long n;', '3: n: a variable of 32 bits is not supported yet'], ['long long n;', '3: long long is not supported'],
    ['x = (long)y + 1;', '3: a value of 32 bits that is not constant is not supported yet'], ['if (y < 100000) x = 1;', '3: a comparison of 32 bits is not supported yet'], ['x = "a";', '3: strings are not supported yet'],
    ['printf("a");', '3: printf is not supported'], ['asm("nop");', '3: assembly in C is not supported, but NOP(), CLRWDT() and SLEEP()'], ['struct s v;', '3: struct is not supported yet'], ['enum { A };', '3: enum is not supported yet'],
  ];
  for (const [line, text] of cases) assert.deepEqual(inMain(line), [text], line);
  assert.deepEqual(top('void __interrupt() isr(void) { }'), ['1: an interrupt function is not supported yet']);
  assert.deepEqual(top('int f(int a, ...);'), ['1: functions with a variable number of arguments are not supported']);
  assert.deepEqual(top('int (*f)(void);'), ['1: pointers to functions are not supported']);
  assert.deepEqual(top('int a[3] = { 1, 2, 3 };\n__eeprom char e;\nfloat f(void) { return 1; }\nlong g(void);'), ['1: arrays are not supported yet', '2: __eeprom is not supported', `3: float is not supported: ${milli}`, '4: g: a value of 32 bits is not supported yet']);
  assert.deepEqual(errorsOf('void main(void) {\n  int a = b;\n  if (a) { c = 1; }\n  float z;\n  a = 1\n  a = 2;\n}'), ['2: there is no b here: it is not declared, and the chip\'s names need #include <xc.h>', '3: there is no c here: it is not declared, and the chip\'s names need #include <xc.h>', `4: float is not supported: ${milli}`, '6: ; is missing before \'a\'']);
});

test('#10325 what is not C is refused: its exact text and its line', () => {
  const cases = [
    ['5 = x;', 'only a variable, a register or a register\'s bit can be given a value'], ['k = 2;', 'k is const: it cannot be given a value'], ['x = v();', 'a void function gives no value'], ['if (v()) x = 1;', 'a void function gives no value'],
    ['x = one();', 'one takes 1 argument(s), not 0'], ['x = one(1, 2);', 'one takes 1 argument(s), not 2'], ['x = one;', 'one is a function: pointers to functions are not supported'], ['x(1);', 'x is no function'],
    ['break;', 'break is out of a loop'], ['continue;', 'continue is out of a loop'], ['return 1;', 'main is void: it returns no value'], ['goto there;', 'there is no label there in main'], ['l: x = 1; l: x = 2;', 'the label l is there twice'],
    ['else x = 1;', 'else without an if'], ['int a; int a;', 'a is declared twice'], ['x = 1 / 0;', 'division by zero'], ['x = x << 16;', 'a shift by 16 of a value of 16 bits: C does not say its result (1UL is a value of 32 bits)'], ['x = x >> 20;', 'a shift by 20 of a value of 16 bits: C does not say its result'],
    ['x = 09;', '\'09\' is no number of C'], ['x = 12ab;', '\'12ab\' is no number of C'], ['x = 0x1FFFFFFFF;', '0x1FFFFFFFF is over 32 bits'], ['x = 3000000000;', '3000000000 is over a signed long: write it 3000000000U'], ['x = \'ab\';', '\'ab\' is no character'],
    ['x = (1 + 2;', ') is missing before \';\''], ['x = ;', 'an expression is expected here, not \';\''], ['if (x) int z;', 'a declaration goes in a block, not alone here'], ['unsigned signed q;', '\'unsigned signed\' is no type'], ['void q;', 'q cannot be void'],
    ['uint8_t q;', 'there is no uint8_t here: it is not declared, and the chip\'s names need #include <xc.h>'], ['x = sizeof(void);', 'sizeof of void is no size'], ['PORTB = 1;', 'PORTB needs #include <xc.h>'], ['NOP();', 'NOP needs #include <xc.h>'], ['x = 1 @ 2;', '\'@\' is no character of C'],
  ];
  for (const [line, text] of cases) {
    const all = errorsOf(`int x; const int k = 1; void v(void) {} int one(int a) { return a; }\nvoid main(void) {\n${line}\n}`);
    assert.equal(all[0], `3: ${text}`, line);
    assert.equal(all.length, /uint8_t|12ab|@/.test(line) ? all.length : 1, `${line}: ${all}`);
  }
  assert.deepEqual(errorsOf('int f(void) { return; }\nint f(void) { return 1; }\nint a = f();\nstatic int a;\nvoid main(int x) {}'), ['1: f returns int: a value is missing', '2: f is defined twice, in main.c too', '3: a\'s first value is not a constant', '4: a is declared static after it was not', '5: main takes no parameters: void main(void)']);
  assert.deepEqual(errorsOf('void main(void) {\n  if (1) {\n'), ['2: a } is missing']);
  assert.deepEqual(errorsOf('/* no end\nvoid main(void) {}'), ['1: this comment has no end: */ is missing']);
  assert.throws(() => compile({ files: {}, chip: 'PIC18F452' }), /pic16-cc: no chip 'PIC18F452' \(PIC16F877A, PIC16F627A, PIC16F628A, PIC16F648A\)/);
});
