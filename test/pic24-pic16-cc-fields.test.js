// The PIC16 C compiler's bit-fields (#10325): packed in bytes from bit 0 as the C guide says (DS50002737, "Bit-fields In Structures"), their values against
// avr-gcc's by programs made at random (the same seeds each time), a volatile's byte read and written as often as is said. The exact errors.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile } from '../packages/silinx-pic24/src/pic16/cc/index.js';
import { avrValues, built, errorsOf, ran, said, values } from './pic24-pic16-cc-lib.mjs';

const S = 'struct f { unsigned a : 1; unsigned b : 3; unsigned char c : 4; unsigned d : 8; _Bool e : 1; unsigned g : 7; };\n';
const run = (globals, body, names) => { const x = ran(`${globals}\nunsigned char done;\nvoid main(void) {\n${body}\ndone = 1;\nfor (;;);\n}`); assert.deepEqual(x.log, []); return names.map(x.get); };

test('#10325 where each bit-field is: from bit 0, in the byte before it where it fits, never over two; : 0 and unnamed ones; in a union', () => {
  const bytes = (fields, set, n) => values(`${set}\nr0 = sizeof v; ${Array.from({ length: n }, (_, i) => `r${i + 1} = ((unsigned char *)&v)[${i}];`).join(' ')}`, `struct { ${fields} } v;`);
  assert.deepEqual(bytes('unsigned lo : 1; unsigned dummy : 6; unsigned hi : 1;', 'v.lo = 1; v.hi = 1;', 1), [1, 0x81]);          // (the guide's own)
  assert.deepEqual(bytes('unsigned a : 3; unsigned b : 4; unsigned c : 2; unsigned d : 6; unsigned e : 1;', 'v.a = 5; v.b = 9; v.c = 3; v.d = 33; v.e = 1;', 3), [3, 0x4d, 0x87, 1]);
  assert.deepEqual(bytes('unsigned a : 2; unsigned : 3; unsigned b : 2; unsigned : 0; unsigned c : 1;', 'v.a = 3; v.b = 3; v.c = 1;', 2), [2, 0x63, 1]);
  assert.deepEqual(bytes('unsigned a : 2; unsigned char k; unsigned b : 2, c : 3; int w; _Bool d : 1;', 'v.a = 1; v.k = 0x77; v.b = 2; v.c = 5; v.w = 0x1234; v.d = 8;', 6), [6, 1, 0x77, 0x16, 0x34, 0x12, 1]);
  assert.deepEqual(values('v.all = 0xB6; r1 = v.bits.a; r2 = v.bits.b; r3 = v.bits.c; r4 = v.low; r5 = sizeof v; v.bits.b = 1; r6 = v.all;',
    'union { struct { unsigned a : 2; unsigned b : 5; unsigned c : 1; } bits; unsigned low : 3; unsigned char all; } v;'), [2, 13, 1, 6, 1, 0x86]);
});

test('#10325 a value too big is cut to its bits, a _Bool\'s is 1; what an assignment, ++ and -- give; a field in a condition, in a sum', () => {
  const g = `${S}struct f v; unsigned int k = 300;`;
  assert.deepEqual(values('v.b = k; r1 = v.b; v.e = k; r2 = v.e; v.a = k + 1; r3 = v.a; r4 = (v.b = k + 1) + 1; r5 = v.c = v.b = 3;', g), [4, 1, 1, 6, 3]);
  assert.deepEqual(values('v.b = 7; r1 = v.b++; r2 = v.b; r3 = --v.b; r4 = v.b--; r5 = ++v.b; v.a = 0; r6 = v.a--; r7 = v.a; v.e = 0; v.e++; v.e++; r8 = v.e;', g), [7, 0, 7, 7, 7, 0, 1, 1]);
  assert.deepEqual(values('v.c = 9; v.a = 1; r1 = v.a ? 5 : 6; r2 = !v.c; r3 = v.c && !v.e; r4 = v.c > 8; r5 = v.a - v.c; r6 = v.c << 8; if (v.b) r7 = 1; else r7 = 2; r8 = v.d == 0;', g), [5, 0, 1, 1, 0xfff8, 0x900, 2, 1]);
  assert.deepEqual(values('v.b = 5; v.b |= 2; r1 = v.b; v.b &= 3; r2 = v.b; v.b ^= 7; r3 = v.b; v.b += 6; r4 = v.b; v.d = 200; v.d *= 3; r5 = v.d; v.g = 100; v.g /= 7; r6 = v.g; v.c = 15; v.c >>= 2; r7 = v.c; r8 = v.a + v.e;', g), [7, 3, 4, 2, 88, 14, 3, 0]);
});

test('#10325 the first values: the program\'s, a function\'s own, a table\'s in the program memory; by name; unnamed ones passed over', () => {
  const T = `${S}struct h { unsigned lo : 1; unsigned : 6; unsigned hi : 1; };\n`;
  const see = '#define SEE(v) (v.a + 2 * v.b + 16 * v.c + v.d * 256)\n';
  assert.deepEqual(run(`${T}${see}struct f x = { 1, 5, 9, 0x42, 7, 100 }, y = { .d = 3, .b = 6, .b = 2, 1 }; const struct f t[2] = { { 1, 2 }, { .c = 15, .g = 127 } }; struct h z = { 1, 1 }; unsigned char i = 1; unsigned int r1, r2, r3, r4, r5, r6, r7;`,
    'r1 = SEE(x); r2 = x.e * 256 + x.g; r3 = SEE(y); r4 = SEE(t[0]); r5 = t[i].c * 256 + t[i].g; r6 = *(unsigned char *)&z; r7 = t[i - 1].b;', ['r1', 'r2', 'r3', 'r4', 'r5', 'r6', 'r7']),
  [1 + 10 + 144 + 0x4200, 256 + 100, 4 + 16 + 3 * 256, 5, 15 * 256 + 127, 0x81, 2]);
  assert.deepEqual(run(`${T}${see}unsigned char k = 3; struct f w = { 1, 1, 1, 1 }; unsigned int r1, r2, r3, r4, r5;`,
    'struct f x = { k, k, 9, k }; const struct f c = { .b = 7 }; struct f a[2] = { [0] = w, [0].b = 4, [1].c = k, [1].a = 1 }; struct h z = { .hi = k };\nr1 = SEE(x); r2 = SEE(c); r3 = SEE(a[0]); r4 = SEE(a[1]); r5 = *(unsigned char *)&z;', ['r1', 'r2', 'r3', 'r4', 'r5']),
  [1 + 6 + 144 + 768, 14, 1 + 8 + 16 + 256, 1 + 48, 0x80]);
});

test('#10325 by a pointer, in an array, a struct of structs, a struct that a function gives; a pointer moved once by p++->b = 2', () => {
  assert.deepEqual(run(`${S}struct f v[3], *p; struct { unsigned char n; struct f in; } o; unsigned char i = 2, calls; unsigned int r1, r2, r3, r4, r5, r6, r7;
struct f made(unsigned char n) { struct f x; x.a = n; x.b = n; x.c = n; x.d = n; x.e = 0; x.g = n; return x; }
unsigned char next(void) { calls++; v[1].c = 6; return 1; }`,
  `p = v; p++->b = 2; p++->b = i + 3; p->b = 7; p->c = i; r1 = v[0].b * 256 + v[1].b * 16 + v[2].b; r2 = p - v;
  v[i].g = 77; v[i].g += i; r3 = v[2].g; o.in.c = 5; o.in.c++; r4 = o.in.c; r5 = made(13).c * 256 + made(3).b; v[next()].b += next(); r6 = calls; r7 = v[1].b * 16 + v[1].c;`, ['r1', 'r2', 'r3', 'r4', 'r5', 'r6', 'r7']),
  [0x257, 2, 79, 6, 13 * 256 + 3, 2, 6 * 16 + 6]);
  // (a call that moves the pointer or the index: the field read is the one written)
  assert.deepEqual(run(`${S}struct f v[3], *p; unsigned char i; unsigned int r1, r2, r3; unsigned char moved(void) { p = &v[2]; i = 2; return 1; }
#define ALL (v[0].b * 256 + v[1].b * 16 + v[2].b)`,
    'v[0].b = 2; v[1].b = 3; v[2].b = 5; p = v; p->b += moved(); r1 = ALL; i = 1; v[i].b -= moved(); r2 = ALL; i = 0; v[i].a ^= moved(); r3 = v[0].a * 4 + v[1].a * 2 + v[2].a;', ['r1', 'r2', 'r3']), [0x335, 0x325, 4]);
  // (one bit, 1 and 0 by a value that is not constant, its neighbours as they were)
  assert.deepEqual(run(`${S}struct f v = { 0, 7, 15 }, *p; unsigned char k; unsigned int r1, r2, r3, r4, r5;
#define BYTE (*(unsigned char *)&v)`,
    'p = &v; k = 1; v.a = k; r1 = BYTE; k = 2; v.a = k; r2 = BYTE; v.b &= 5; r3 = BYTE; p->b &= 4; p->a = k > 1; r4 = BYTE; p->a = k > 2; v.c ^= 3; r5 = BYTE;', ['r1', 'r2', 'r3', 'r4', 'r5']), [0xff, 0xfe, 0xfa, 0xf9, 0xc8]);
});

// ---- at random
const random = (seed) => () => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) / 2 ** 24; };
function program(seed) {
  const next = random(seed), of = (list) => list[Math.floor(next() * list.length)], upTo = (n) => Math.floor(next() * n);
  const fields = Array.from({ length: 5 + upTo(4) }, (_, i) => ({ n: `f${i}`, w: next() < 0.4 ? 1 : 1 + upTo(8), bool: next() < 0.15 }));
  const type = `struct s { ${fields.map((f) => `${f.bool ? '_Bool' : of(['unsigned', 'unsigned char'])} ${f.n} : ${f.bool ? 1 : f.w};${next() < 0.2 ? ` ${of(['unsigned char', 'int'])} m${f.n};` : ''}`).join(' ')} };`;
  const place = () => `${of(['x.', 'y.', 'p->', 'v[1].', 'v[k & 1].'])}${of(fields).n}`;
  const expr = (d) => (d < 1 || next() < 0.25 ? of([place, place, () => String(upTo(300)), () => 'k', () => 'n'])() : of([() => `(${expr(d - 1)} ${of(['+', '-', '*', '&', '|', '^', '<', '==', '&&'])} ${expr(d - 1)})`, () => `(${expr(d - 1)} >> ${upTo(7)})`, () => `(~${expr(d - 1)} & ${upTo(999)})`, () => `(${expr(d - 1)} ? ${expr(d - 1)} : ${expr(d - 1)})`])());
  const line = () => of([() => `${place()} = ${expr(2)};`, () => `${place()} ${of(['+=', '-=', '|=', '&=', '^='])} ${expr(1)};`, () => `n += ${place()}${of(['++', '--'])};`, () => `${place()} = ${upTo(256)};`, () => `if (${place()}) ${place()} = ${expr(1)}; else k++;`,
    () => `n = n * 31 + (${place()} = ${expr(1)});`, () => `${place()} ${of(['|=', '^=', '&='])} ${upTo(256)};`])();
  const all = (v) => fields.map((f) => `n = n * 31 + ${v}${f.n};`).join(' ');
  return `${type}\nstruct s x${next() < 0.5 ? ` = { ${upTo(2)}, .${fields[2].n} = 1 }` : ''}, v[2], *p; unsigned char k; unsigned int n, g0, g1;
void one(void) { struct s y = { .${fields[1].n} = k + ${upTo(9)}, ${upTo(2)} };\n${Array.from({ length: 12 }, line).join('\n')}\n${all('y.')} g0 = n; }
void main1(void) { p = &v[${upTo(2)}]; k = ${upTo(256)}; n = 1; one(); ${all('x.')} ${all('v[0].')} ${all('v[1].')} g1 = n; }`;
}

test('#10325 bit-fields in programs made at random: avr-gcc\'s values', async () => {
  for (let seed = 1; seed <= 40; seed++) {
    const p = program(seed), { get, log } = ran(`${p}\nunsigned char done;\nvoid main(void) { main1(); done = 1; for (;;); }`, { quiet: true, cycles: 4e6 });
    assert.deepEqual([['g0', 'g1'].map(get), log], [await avrValues(p, ['g0', 'g1']), []], `seed ${seed}\n${p}`);
  }
});

test('#10325 a bit of a flags\' struct set, cleared and tested by one instruction each, which changes no other bit; a volatile\'s byte read once', () => {
  const lines = (body, q = 'volatile ', m = '') => {
    const r = built(`#include <xc.h>\n${q}struct { unsigned a : 1; unsigned b : 1; ${m}unsigned n : 3; } f; unsigned char k;\nvoid main(void) {\n${body}\nfor (;;);\n}`);
    return r.code.filter((i) => i.fn === 'main' && i.at?.line === 4).map((i) => i.text.replace(/_\w+/g, ''));
  };
  assert.deepEqual(lines('f.b = 1;'), ['BSF f, 1']);
  assert.deepEqual(lines('f.b = 0;'), ['BCF f, 1']);
  assert.deepEqual(lines('while (!f.a);').map((t) => t.replace(/0x.*/, '')), ['BTFSS f, 0', 'GOTO ']);
  for (const [body, reads, writes] of [['k = f.n;', 1, 0], ['f.n = k;', 1, 1], ['f.n = 5;', 1, 1], ['f.n = 7;', 1, 1], ['if (f.n) k = 1;', 1, 0]]) for (const how of [[], ['', 'volatile ']]) {
    const all = lines(body, ...how).filter((t) => / f\b/.test(t)), wrote = all.filter((t) => /^(MOVWF|BSF|BCF|CLRF)|, F$/.test(t)), read = all.filter((t) => !/^(MOVWF|CLRF)/.test(t));
    assert.deepEqual([read.length, wrote.length], [reads, writes], `${body} ${all}`);
  }
});

test('#10325 a flag that the interrupt sets and the program clears: none is lost', () => {
  const x = ran(`#include <xc.h>
volatile struct { unsigned tick : 1; unsigned other : 1; unsigned n : 3; } f; unsigned char k; unsigned int seen, came; unsigned char done;
void __interrupt() isr(void) { TMR0IF = 0; came++; f.tick = 1; }
void main(void) {
  OPTION_REG = 0xD8; TMR0IE = 1; ei();
  while (seen < 40) { k++; f.other = k; f.other = 0; if (f.tick) { f.tick = 0; seen++; } }
  di(); done = 1; for (;;);
}`, { cycles: 2e5 });
  assert.deepEqual([x.get('seen'), x.get('came') - x.get('seen') <= 1, x.log], [40, true, []]);
});

test('#10325 a bit-field of several bits in a byte that the interrupt writes too: warned of on the program\'s line, once; not what cannot be lost', () => {
  const both = (inIsr, inMain, before = '') => said(compile({ files: { 'main.c': `#include <xc.h>
struct s { unsigned a : 1; unsigned n : 3; unsigned m : 2; unsigned : 0; unsigned z : 5; }; volatile union { struct s in; unsigned char all; } u;
volatile struct s f, v[3]; volatile struct { struct s p, q; } o; volatile unsigned char i, k; ${before}
void __interrupt() isr(void) { INTF = 0; ${inIsr} }
void main(void) { ei(); for (;;) {
${inMain}
} }` } }).warnings);
  const text = (name, other, line = 6) => [`${line}: ${name} is changed by reading its byte and writing it back, and the interrupt changes ${other}, in the same byte, too: what the interrupt writes in between is lost: di() before and ei() after, or the two in different bytes`];
  assert.deepEqual(both('f.m = k;', 'f.n = k;'), text('f.n', 'f.m'));
  assert.deepEqual(both('f.a = 1;', 'f.n = k; f.n++; f.n = 2;'), text('f.n', 'f.a'));
  assert.deepEqual(both('f.m = k;', 'f.n = k;\nf.n = i;'), text('f.n', 'f.m'));
  assert.deepEqual(both('f.n++;', 'f.n = k;'), ['6: f.n is changed by reading its byte and writing it back, and the interrupt changes it too: what the interrupt writes in between is lost: di() before and ei() after, or a variable of its own']);
  assert.deepEqual([both('v[1].a = 1;', 'v[1].n = k;'), both('v[i].a = 1;', 'v[2].n = k;'), both('v[1].a = 1;', 'v[i].n = k;')], [text('v[].n', 'v[].a'), text('v[].n', 'v[].a'), text('v[].n', 'v[].a')]);
  assert.deepEqual([both('u.all = 0;', 'u.in.n = k;'), both('g();', 'f.n = k;', 'void g(void) { f.m++; }')], [text('u.in.n', 'u'), text('f.n', 'f.m')]);
  // (one instruction; another byte, element or variable; read alone; the interrupts off)
  for (const [inIsr, inMain] of [['f.m = k;', 'f.a = k;'], ['f.m = k;', 'f.n = 0; f.n = 7; f.n |= 2; f.n &= 5; f.n ^= 3;'], ['f.z = k;', 'f.n = k;'], ['v[1].a = 1;', 'v[2].n = k;'], ['v[i].z = k;', 'v[i].n = k;'], ['v[0].m = k;', 'f.n = k;'],
    ['k = f.m;', 'f.n = i;'], ['f.m = k;', 'k = f.n;'], ['o.p.m = k;', 'o.q.n = k;'], ['f.m = k;', 'di(); f.n = k; ei();'], ['f.m = k;', 'di(); f.n = k; f.n++; ei();']]) assert.deepEqual(both(inIsr, inMain), [], `${inIsr} / ${inMain}`);
  for (const line of ['if (k) di(); f.n = k;', 'di(); ei(); f.n = k;', 'di(); if (k) ei(); f.n = k;', 'di(); h(); f.n = k;']) assert.deepEqual(both('f.m = k;', line, 'void h(void) { ei(); }'), text('f.n', 'f.m'), line);
});

test('#10325 the errors and the warnings of a bit-field, each on its line', () => {
  const m = (text) => errorsOf(`struct { ${text} } v;\nvoid main(void) { }`).map((x) => x.replace(/^1: /, ''));
  assert.deepEqual([m('int a : 3;'), m('signed char : 2;')], [['a: a bit-field has no sign here: unsigned a : 3'], ['a bit-field has no sign here: unsigned : 3']]);
  assert.deepEqual([m('unsigned a : 9;'), m('unsigned a : 8;'), m('_Bool a : 2;')], [['a has 9 bits: 8 at most, a bit-field is within a byte'], [], ['a has 2 bits: a _Bool has 1']]);
  assert.deepEqual([m('unsigned a : 0;'), m('unsigned a : -1;'), m('unsigned : 3;')], [['a has 0 bits: 1 at least'], ['a has -1 bits: 1 at least'], ['a struct has a member at least']]);
  assert.deepEqual([m('unsigned *a : 1;'), m('unsigned a[2] : 1;'), m('__bit a : 1;')],
    [['a: a bit-field is an unsigned integer or a _Bool, not a pointer to unsigned int'], ['a: a bit-field is an unsigned integer or a _Bool, not an array of unsigned int'], ['a: a bit-field is an unsigned integer or a _Bool, not __bit']]);
  assert.deepEqual([m('unsigned a : 1; unsigned a : 2;'), errorsOf('int k; struct { unsigned a : k; } v;\nvoid main(void) { }')], [['a is a member twice'], ['1: a: its number of bits is not a constant']]);
  const of = (line) => errorsOf(`${S}struct f v; const struct f c = { 1 }; unsigned char *p; int n;\nvoid main(void) {\n${line}\n}`);
  assert.deepEqual([of('p = &v.b;'), of('n = sizeof v.b;'), of('n = sizeof v.e;'), of('c.b = 1;')],
    [['4: a bit-field has no address'], ['4: sizeof of a bit is no size'], ['4: sizeof of a bit is no size'], ['4: what is given a value here is const']]);
  assert.throws(() => built(`${S}struct f v; unsigned char k;\nvoid main(void) {\nv.b = 9;\nif (v.b > 7) k = 1;\nif (v.b == 7) k = 1;\n}`),
    { message: 'not compiled clean:\n4: 9 does not fit in a field of 3 bits: it becomes 1\n5: this comparison is always false: its other side goes from 0 to 7, and 7 is compared with it' });
});
