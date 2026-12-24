// The PIC16 C compiler's objects (#10325, packages/silinx-pic24/src/pic16/cc): 32 bits, * / %, switch and enum, arrays, strings,
// pointers, struct and union; the program memory's tables; and what no other compiler can be compared for: the banks, FSR and
// IRP that a pointer changes, and a volatile object read and written as many times as the program says. The values by hand.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assemble } from '../packages/silinx-pic24/src/pic16/cc/asm.js';
import { device } from '../packages/silinx-pic24/src/pic16/index.js';
import { built, errorsOf, nodeOf, ran, values } from './pic24-pic16-cc-lib.mjs';

const u = (v) => v & 0xffff;
const texts = (r, fn = 'main') => r.code.filter((i) => i.fn === fn).map((i) => i.text);
const uses = (r, f, fn) => texts(r, fn).filter((t) => f.test(t));

test('#10325 32 bits: the carry through every byte, both ways, by a variable, a constant and ++', () => {
  const both = (n) => `(unsigned int)${n}, r2 = ${n} >> 16`;
  const to = (v) => [v & 0xffff, v >>> 16];
  for (const [first, op, want] of [['0xffff', 'n++', 0x10000], ['0xffffff', 'n++', 0x1000000], ['0xffffffff', 'n++', 0], ['0x10000', 'n--', 0xffff], ['0x1000000', '--n', 0xffffff], ['0', 'n--', 0xffffffff],
    ['0x00ffff01', 'n += 0xff', 0x1000000], ['0x01000000', 'n -= 1', 0xffffff], ['0x1234ff80', 'n += m', 0x12350080], ['0x12000000', 'n -= m', 0x11ffff00], ['0x00ff0001', 'n += 0xff00ffff', 0], ['5', 'n = m - n', 0xfb], ['5', 'n = n + n', 10],
    ['1', 'n = n - 0xff00ff', 0xff00ff02], ['0x8000', 'n = -n', 0xffff8000], ['0xf0f0f0f0', 'n = ~n ^ m', 0x0f0f0e0f]]) {
    assert.deepEqual(values(`${op}; r1 = ${both('n')};`, `unsigned long n = ${first}UL, m = 0x100;`), to(want), `${first}: ${op}`);
  }
  assert.deepEqual(values('r1 = a < b; r2 = a > b; r3 = (unsigned long)a < b; r4 = a == -70000L; r5 = a != b; r6 = a >> 12; r7 = a >> 31; r8 = (unsigned long)a >> 28; r9 = b << n >> 16;',
    'long a = -70000L, b = 70000L; unsigned char n = 9;'), [1, 0, 0, 1, 1, u(-70000 >> 12), 0xffff, 15, (70000 << 9) >>> 16]);
});

test('#10325 * / %: each size and each sign, a divisor with its top bit, by powers of 2', () => {
  assert.deepEqual(values('r1 = a * b; r2 = a / b; r3 = a % b; r4 = -a / b; r5 = -a % b; r6 = a / -b; r7 = a % -b; r8 = -a / -b;', 'int a = 1234, b = 100;'), [u(123400), 12, 34, u(-12), u(-34), u(-12), 34, 12]);
  assert.deepEqual(values('r1 = c * d; r2 = c / d; r3 = c % d; r4 = w / v; r5 = w % v; r6 = n / m; r7 = n % m >> 16; r8 = n / 1000 % 10; r9 = (long)c * w >> 8; r10 = w / 100000; r11 = w % 0x10001L;',
    'unsigned char c = 250, d = 7; unsigned int w = 0xffff, v = 0x9000; unsigned long n = 0xfffffffe, m = 0x90000000;'), [1750, 35, 5, 1, 0x6fff, 1, 0x6fff, 7, (250 * 65535 >> 8) & 0xffff, 0, 0xffff]);
  assert.deepEqual(values('r1 = s / 4; r2 = s % 4; r3 = s * 8; r4 = c / 4; r5 = c % 4; r6 = c * 16; r7 = w / 256; r8 = w % 1; r9 = 3 * s; r10 = s * 0;', 'int s = -7; unsigned char c = 103; unsigned int w = 0xabcd;'),
    [u(-1), u(-3), u(-56), 25, 3, 1648, 0xab, 0, u(-21), 0]);
  // (a power of 2 on what is not negative calls nothing)
  assert.deepEqual(uses(built('unsigned char c; unsigned int w; void main(void) { w = c * 8 + w / 4 + c % 16; }'), /^CALL/), []);
  assert.deepEqual(values('r1 = f(3) * f(4) + f(5) * f(6); r2 = f(100) / f(7) % f(5);', 'int f(int x) { return x * 2 - x; }'), [42, 4]);
});

test('#10325 switch: its cases, falling through, default anywhere, one in another, break and continue; enum and its type', () => {
  const f = 'int f(int x) { int r = 0; switch (x) { case 1: r = 10; break; default: r = 1; case 2: r += 5; break; case -3: case 300: return 7; } return r; }';
  assert.deepEqual(values('r1 = f(1); r2 = f(2); r3 = f(9); r4 = f(-3); r5 = f(300); r6 = f(44);', f), [10, 5, 6, 7, 7, 6]);
  assert.deepEqual(values('for (i = 0; i < 6; i++) { switch (i) { case 1: continue; case 2: switch (r1) { case 2: r2 = 9; break; default: r2 = 8; } break; case 4: { r3 = i; } } r1++; if (i == 4) break; }', 'unsigned char i;'), [4, 8, 4]);
  assert.deepEqual(values('unsigned char c = 255; switch (c) { case -1: r1 = 1; break; case 255: r1 = 2; } switch (n) { case 0x12345: r2 = 3; break; case 0x2345: r2 = 4; }', 'long n = 0x12345;'), [2, 3]);
  assert.deepEqual(values('enum e v = LOW; r1 = v < 0; r2 = v; r3 = sizeof(enum e); r4 = sizeof(enum { P = 255 }); r5 = sizeof(enum { Q = 256 }); r6 = B; r7 = C; enum { B = 9 }; r8 = B; r9 = sizeof(enum { M = -1, N = 200 });',
    'enum e { LOW = -2, A, B = A + 5, C, };'), [1, u(-2), 1, 1, 2, 4, 5, 9, 2]);
});

test('#10325 arrays and their first values: in the function, before main, in the program memory; the rest 0, long runs of 0 too', () => {
  assert.deepEqual(values('int a[5] = { 1, k }; char s[] = "hey"; r1 = a[0]; r2 = a[1]; r3 = a[2] | a[3] | a[4]; r4 = sizeof s; r5 = s[2]; r6 = s[3]; r7 = sizeof a / sizeof a[0];', 'int k = 7;'), [1, 7, 0, 4, 121, 0, 5]);
  assert.deepEqual(values('for (i = 0; i < 30; i++) r1 += big[i] != 0; r2 = big[20]; r3 = big[21]; r4 = big[0]; r5 = m[1][2]; r6 = m[1][0]; r7 = z[39]; r8 = m[k][k + 1];',
    'unsigned char i; char big[30] = { 3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 9, 8 }; int m[2][3] = { { 1, 2 }, 4, 5, 6 }; int z[40]; int k = 1;'), [3, 9, 8, 3, 6, 4, 0, 6]);
  assert.deepEqual(values('r1 = t[i]; r2 = t[i + 1] >> 16; r3 = sizeof t; r4 = msg[i]; r5 = "PIC"[i]; r6 = *names[i]; r7 = names[1][1]; const int here[] = { 5, 6, 7 }; r8 = here[i];',
    'unsigned char i = 1; const long t[] = { 1, -2, 0x30000L }; const char msg[8] = "a" "\\x41\\n"; const char *const names[] = { "one", "two" };'), [u(-2), 3, 12, 65, 73, 116, 119, 6]);
  // a function's own array is apart from the program's, and from its caller's
  assert.deepEqual(values('int a[6]; for (i = 0; i < 6; i++) a[i] = i; r1 = f(); r2 = all[0] + all[9]; r3 = a[0] + a[5];', 'unsigned char i; int all[10] = { 1, 1, 1, 1, 1, 1, 1, 1, 1, 1 }; int f(void) { int b[6]; for (i = 0; i < 6; i++) b[i] = 50; return b[5]; }'), [50, 2, 5]);
  // a table over a page's end, read through
  const r = ran(`const unsigned int t[1200] = { ${Array.from({ length: 1200 }, (_, i) => i * 7).join(', ')} };` + '\nunsigned int i, bad; unsigned char done;\nvoid main(void) { for (i = 0; i < 1200; i++) if (t[i] != i * 7) bad++; done = 1; for (;;); }', { cycles: 3e6 });
  assert.deepEqual([r.get('bad'), r.log, r.r.code.filter((i) => i.fn === 't' && i.addr >= 0x800).length > 300], [0, [], true]);
});

test('#10325 pointers: both memories by one const pointer, arithmetic, comparisons, to pointers, to structs; what a function writes', () => {
  assert.deepEqual(values('r1 = sum(ram, 3); r2 = sum(rom, 3); r3 = sum(ram + 1, 1); p = &ram[3]; r4 = p - ram; r5 = p > ram; r6 = *--p; r7 = p[-1]; r8 = p == &ram[2]; r9 = !p; p = 0; r10 = !p; pp = &p; *pp = ram; r11 = **pp; r12 = *p++ + *p;',
    'int ram[4] = { 1, 2, 3, 4 }; const int rom[] = { 100, 200, 300 }; int *p, **pp; int sum(const int *q, char n) { int s = 0; while (n--) s += *q++; return s; }'), [6, 600, 2, 3, 1, 3, 2, 1, 0, 1, 1, 3]);
  assert.deepEqual(values('swap(&a, &b); r1 = a; r2 = b; r3 = length("four"); copy(buf, "xyz"); r4 = buf[2]; r5 = buf[3];',
    'int a = 1, b = 2; char buf[4] = { 1, 1, 1, 1 }; void swap(int *x, int *y) { int t = *x; *x = *y; *y = t; } int length(const char *s) { const char *q = s; while (*q) q++; return q - s; } void copy(char *d, const char *s) { while ((*d++ = *s++)); }'), [2, 1, 4, 122, 0]);
  assert.deepEqual(values('*p = 7; r1 = g; g = 5; *q = 9; r2 = g; a[i] += f(); r3 = a[0]; r4 = a[1]; r5 = i; a[i++]++; r6 = a[1]; r7 = i; j = 0; b[j] += k(); r8 = b[0]; r9 = b[1];',
    'int g, *p = &g, a[3] = { 10, 20, 30 }; char i; int *q = &g; int f(void) { i = 1; return 1; } char b[2] = { 10, 20 }, j; int k(void) { j = 1; return 1; }'), [7, 9, 11, 20, 1, 21, 2, 11, 20]);   // (a[i] += f(): the element read is the one written, though f changes i)
});

test('#10325 struct and union: members, copies whole, as arguments and results, lists of them, a type of its own by a typedef', () => {
  assert.deepEqual(values('q = p; q.y++; r1 = p.y; r2 = q.y; q = moved(p, 10); r3 = q.x; r4 = p.x; r5 = moved(q, 1).y; l[1].at.x = 8; r6 = pl[1].at.x; r7 = l[0].at.y; r8 = sizeof(struct item); v.w = 0x1234; r9 = v.b[1]; r10 = l[k].next->at.y; r11 = c.at.x + cs[k].x;',
    `typedef struct { int x; long y; } point; point p = { 1, 2 }, q; struct item { point at; struct item *next; } l[2] = { { { 3, 4 }, &l[1] }, { { 5, 6 }, l } }, *pl = l; union { unsigned int w; unsigned char b[2]; } v; char k = 1;
    const struct item c = { { 70, 1 }, 0 }; const point cs[] = { { 1, 1 }, { 30, 1 } }; point moved(point a, int by) { a.x += by; a.y += by; return a; }`), [2, 3, 11, 1, 13, 8, 4, 8, 0x12, 4, 100]);
  assert.deepEqual(values('r1 = f(&a);', 'struct s; int f(struct s *p); struct s { int v[3]; } a = { { 4, 5, 6 } }; int f(struct s *p) { return p->v[2] * p->v[0]; }'), [24]);
});

// ---- the banks, FSR and IRP: an object in each bank, by its name and by a pointer, one after another
const FOUR = 'volatile unsigned char a[75], b[70], c[90], d[90]; unsigned char i;';
test('#10325 a pointer leaves the banks as they are followed: objects of all four, each written by FSR and read by its name, and back', () => {
  const names = ['a', 'b', 'c', 'd'], lines = [];
  for (const x of names) for (const y of names) lines.push(`${x}[i] = ${lines.length + 1}; ${y}[3] = 90; bad += ${x}[2] != ${lines.length + 1}; p = &${y}[1]; p[2] = 77; bad += ${y}[3] != 77;`);
  const r = ran(`${FOUR.replace('i;', 'i = 2, bad, done;')} volatile unsigned char *p;\nvoid main(void) {\n${lines.join('\n')}\ndone = 1; for (;;); }`);
  assert.deepEqual([r.get('bad'), r.log], [0, []]);
  // (they are in the four banks: two under IRP = 0, two under IRP = 1)
  assert.deepEqual(names.map((x) => r.r.variables[x].addr >> 7).sort(), [0, 1, 2, 3]);
});
test('#10325 IRP is set when it changes and only then; after a call, and where two ways meet, it is set again', () => {
  const order = built(`${FOUR} void main(void) { a[0] = b[0] = c[0] = d[0] = 1; }`).variables;
  const low = Object.keys(order).filter((x) => 'abcd'.includes(x) && order[x].addr < 0x100), high = 'abcd'.split('').filter((x) => !low.includes(x));
  assert.equal(low.length, 2);
  const irp = (body, more = '') => uses(built(`${FOUR} ${more}void main(void) { a[0] = b[0] = c[0] = d[0] = 1; ${body} for (;;); }`), /^B[CS]F STATUS, 7$/).map((t) => t.slice(0, 3));
  assert.deepEqual(irp(`${low[0]}[i] = 1; ${low[1]}[i] = 2;`), []);   // (a reset leaves it at 0)
  assert.deepEqual(irp(`${high[0]}[i] = 1; ${high[1]}[i] = 2; ${low[0]}[i] = 3; ${low[1]}[i] = 4;`), ['BSF', 'BCF']);
  assert.deepEqual(irp(`if (i) ${high[0]}[i] = 1; ${low[0]}[i] = 2;`), ['BSF', 'BCF']);
  assert.deepEqual(irp(`f(); ${high[0]}[i] = 2;`, `void f(void) { ${high[1]}[i] = 1; } `), []);
  assert.deepEqual(irp(`f(); ${high[0]}[i] = 2;`, `void f(void) { if (i) ${high[1]}[i] = 1; } `), ['BSF']);
  // (a const read by a pointer may leave it either way)
  assert.deepEqual(irp(`${high[0]}[i] = 1; i = *p; ${high[0]}[i] = 2;`, 'const unsigned char t = 1, *p = &t; '), ['BSF', 'BSF']);
});
test('#10325 ... and a pointer whose bank is known as the program runs sets IRP by its bit 8, each time', () => {
  const r = built('int x; int *p = &x; void main(void) { *p = 1; for (;;); }');
  assert.deepEqual(uses(r, /STATUS, 7|, 0$/).map((t) => t.replace(/^(\w+) (?!STATUS).*, 0$/, '$1 its bit 8')), ['BCF STATUS, 7', 'BTFSC its bit 8', 'BSF STATUS, 7']);
});
test('#10325 a byte written by FSR may be any variable: W is not taken to hold one still; a bank is never chosen after a skip', () => {
  assert.deepEqual(values('g = 5; *p = 9; r1 = g; h[i] = 3; g = 3; h[i + 1] = 4; r2 = g + h[1]; g = 6; *p += g; r3 = g; *p ^= g; r4 = g;', 'unsigned char g, h[3], i, *p = &g;'), [9, 7, 12, 0]);
  const f = (code) => assemble(device.PIC16F877A, [{ name: 'main', fn: 'main', code }], []);
  assert.throws(() => f([{ op: 'BTFSC', f: { sfr: 3 }, b: 0 }, { op: 'INCF', f: { sfr: 0x85 }, d: 'F' }, { op: 'GOTO', l: 'x' }, { label: 'x' }]), /pic16-cc: a bank to select after a skip/);
  // (INDF is in every bank: nothing is selected for it)
  assert.deepEqual(f([{ op: 'CLRF', f: { sfr: 0x85 } }, { op: 'CLRF', f: { sfr: 0 } }, { label: 'x' }, { op: 'GOTO', l: 'x' }]).code.filter((i) => i.fn === 'main').map((i) => i.text.split(',')[0]).slice(0, 3), ['BSF STATUS', 'CLRF TRISA', 'CLRF INDF']);
});

test('#10325 volatile through a pointer, an index and a member: read and written as many times as the program says, in its order', () => {
  const indf = (body, before) => uses(built(`#include <xc.h>\n${before} void main(void) { ${body} for (;;); }`), /INDF/).map((t) => t.split(' ')[0]);
  const p = 'volatile unsigned char *p = &PORTB; unsigned char x;';
  assert.deepEqual(indf('*p;', p), ['MOVF']);
  assert.deepEqual(indf('*p; *p;', p), ['MOVF', 'MOVF']);
  assert.deepEqual(indf('x = *p + *p;', p), ['MOVF', 'MOVF']);
  assert.deepEqual(indf('*p = 1; *p = 1;', p), ['MOVWF', 'MOVWF']);
  assert.deepEqual(indf('*p = 0; *p = 0;', p), ['CLRF', 'CLRF']);
  assert.equal(indf('*p |= 2;', p).length, 1);   // (one instruction reads it, changes it and writes it)
  assert.deepEqual(indf('while (!*p);', p), ['MOVF']);
  const a = 'volatile unsigned char a[4]; unsigned char i, x; volatile struct { unsigned char b, c; } s[2], one;';
  assert.deepEqual(indf('a[i]; a[i] = 3; x = a[i];', a), ['MOVF', 'MOVWF', 'MOVF']);
  assert.deepEqual(indf('s[i].c; s[i].c = 1;', a), ['MOVF', 'MOVWF']);
  const named = built(`${a} void main(void) { one.c; one.c = 5; one.c = 5; x = one.c; for (;;); }`), at = named.variables.one.addr + 1;
  assert.equal(named.code.filter((i) => i.fn === 'main' && i.word < 0x1000 && (i.word & 0x7f) === (at & 0x7f)).length, 4);
  // a register by its address: the pin is driven
  const node = nodeOf(built(`#include <xc.h>\n${p} void main(void) { volatile unsigned char *t = &TRISB; *t = 0xF0; *p = 0x05; for (;;); }`));
  for (let i = 0; i < 200; i++) node.mcu.cpu.step();
  assert.deepEqual([node.mcu.cpu.mem[0x86], node.mcu.cpu.mem[0x06] & 0x0f], [0xf0, 5]);
});

test('#10325 what these do not take is refused: its exact text and its line', () => {
  const inMain = (line) => errorsOf(`int x, y; struct t { int a; } v; int m[2][3];\nvoid main(void) {\n${line}\n}`);
  for (const [line, text] of [
    ['int a[4]; a[4] = 1;', 'this is outside a: it has 4 elements'], ['x = m[1][3];', 'this is outside m: it has 2 x 3 elements'], ['int a[4]; x = a[-1];', 'this is outside a: it has 4 elements'],
    ['char *p = "ab";', 'a string is in the program memory: it goes in a const char *'], ['const int k[2] = { 1, 2 }; int *p = k;', 'what it points to is const, and may be in the program memory: it goes in a pointer to const int'],
    ['const int k[2] = { 1, 2 }; int *p = (int *)k;', 'what it points to is const, and may be in the program memory: it goes in a pointer to const int'],
    ['int *p = &x; char *q = p;', 'a pointer to int is not a pointer to unsigned char'], ['int *p = 5;', 'a number is not a pointer: an address is written with a cast'], ['int *p = (int *)0x200;', '512 is no address of the data memory'],
    ['int *p = x;', 'a number is not a pointer: an address is written with an &'], ['x = &y;', 'a pointer is not a number: what it points to is written with a *'], ['x = "A";', 'a string is not a character: one is written in single quotes, \'A\''], ['x = *y;', 'what a * goes to is no pointer'], ['x[0] = 1;', 'what is before the [ is no array and no pointer'],
    ['x.a = 1;', '.a: what is before it is no struct'], ['x = v.b;', 'struct t has no member b: it has a'], ['struct s w;', 'w: struct s is not defined'], ['x = v + 1;', '+ does not take a whole struct t'], ['if (v) x = 1;', 'a whole struct t is not a condition'],
    ['int a[2] = { 1, 2, 3 };', 'a has 2 and more values than that are given'], ['int a[];', 'a: its size is missing'], ['int a[0];', 'the size of a is 0: it is 1 at least'], ['int a[x];', 'the size of a is not a constant'], ['char s[2] = "abc";', 's: a string of 3 characters in an array of 2'],
    ['int a[2] = 5;', 'a: an array\'s values are in { }'], ['int a[2]; a = 0;', 'an array is not given a value whole: element by element'], ['void *p = &x; x = *p;', 'a void * is not read: a cast says what it points to'],
    ['int *p = &x; p = p * 2;', '* does not take a pointer'], ['int *p = &x; p = p + p;', '+ does not take two pointers'], ['int *p = &x; if (p == 5) x = 1;', 'a pointer and a number: they do not go together'], ['x = &(x + 1);', 'only what is in the memory has an address'],
    ['const char *p = "a"; *p = 1;', 'what is given a value here is const'], ['case 1: x = 1;', 'case is out of a switch'], ['default: x = 1;', 'default is out of a switch'], ['switch (x) { case 1: case 1: break; }', 'case 1 is there twice'],
    ['switch (x) { case y: break; }', 'a case is not a constant'], ['switch (x) { default: break; default: x = 1; }', 'default is there twice'], ['switch (x) { case 1: continue; }', 'continue is out of a loop'], ['switch (&x) { }', 'a switch takes a number, not a pointer'],
    ['enum { A = 40000 };', 'A is 40000: an enum\'s values are ints'], ['enum { A, A };', 'A is declared twice'], ['enum none e;', 'there is no enum none here'],
  ]) assert.deepEqual(inMain(line), [`3: ${text}`], line);
  assert.deepEqual(errorsOf('const int big[9000] = { 1 };\nint x;\nvoid main(void) { x = big[x]; }'), ['1: the program memory is full: big has no room in the PIC16F877A\'s 8192 words']);
  assert.deepEqual(errorsOf('int b[90];\nvoid main(void) { b[0] = 1; }'), ['1: b has 180 bytes, and the PIC16F877A has 96 together at most']);
  assert.deepEqual(errorsOf('struct s { int a; };\nstruct s { int a; };\nvoid main(void) { }'), ['2: struct s is defined twice']);
});
