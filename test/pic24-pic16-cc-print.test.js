// The PIC16 C compiler's printf and sprintf (#10325, cc/print.js): what they write against avr-gcc's with avr-libc's, for each
// conversion with its flags, widths and precisions, then random formats; printf by the program's putch and sprintf the same; what
// they give back; only what is asked for in the program; the interrupt's own copies; each chip. The exact errors and warnings.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { avrValues, built, errorsOf, nodeOf, ran, said } from './pic24-pic16-cc-lib.mjs';
import { CHIPS } from '../packages/silinx-pic24/src/pic16/cc/index.js';
import { partsOf } from '../packages/silinx-pic24/src/pic16/cc/print.js';

const PUTCH = 'char out[64]; unsigned char at;\nvoid putch(char c) { out[at] = c; at++; }\n';
/** The text that a program's printf sends, or its sprintf leaves in out; its r, and the program. */
function printed(body, { before = PUTCH, ...o } = {}) {
  const x = ran(`#include <stdio.h>\n${before}int r; unsigned char done;\nvoid main(void) {\n${body}\ndone = 1;\nfor (;;);\n}\n`, { cycles: 12e6, ...o }), { r } = x, v = r.variables.out, { mem } = x.node.mcu.cpu;
  assert.deepEqual(x.log, []);
  const end = r.variables.at ? x.get('at') : mem.indexOf(0, v.addr) - v.addr;
  return { text: String.fromCharCode(...mem.slice(v.addr, v.addr + end)), r: r.variables.r && x.get('r'), words: r.words, routines: r.debug.routines.map((f) => f.name) };
}
// (the same calls, each hashed, on both chips; ours by sprintf and by printf)
const NAMES = Array.from({ length: 12 }, (_, i) => `g${i}`);
async function same(calls) {
  const sum = (n) => `for (i = 0; i < 48; i++) ${n} = ${n} * 31 + (unsigned char)out[i]; for (i = 0; i < 48; i++) out[i] = 0;`;
  const head = `#include <stdio.h>\nchar out[48]; ${NAMES.map((n) => `unsigned int ${n};`).join(' ')} unsigned char i, at;\n`;
  const by = (call) => calls.map((c, k) => `at = 0; ${NAMES[k]} = ${call(c)}; ${sum(NAMES[k])}`).join('\n');
  const names = NAMES.slice(0, calls.length), memory = by((c) => `sprintf(out, ${c})`);
  const run = (before, body) => { const x = ran(`${head}${before}unsigned char done;\nvoid main(void) {\n${body}\ndone = 1;\nfor (;;);\n}\n`, { cycles: 3e7 }); assert.deepEqual(x.log, []); return names.map(x.get); };
  const avr = await avrValues(`${head}void main1(void) {\n${memory}\n}`, names);
  assert.deepEqual(run('', memory), avr, `sprintf: ${calls.join('; ')}`);
  assert.deepEqual(run('void putch(char c) { out[at] = c; at++; }\n', by((c) => `printf(${c})`)), avr, `printf: ${calls.join('; ')}`);
}
const inTens = (list, n = 10) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));

test('#10325 whole numbers: each conversion of 8, 16 and 32 bits at its limits, avr-gcc\'s text and count', async () => {
  const list = [];
  for (const v of ['0', '1', '-1', '32767', '-32767 - 1', '1234']) list.push(`"%d %i|%u %x %X %o", ${Array(6).fill(v).join(', ')}`);
  for (const v of ['0L', '-1L', '2147483647L', '-2147483647L - 1', '100000L']) list.push(`"%ld|%lu %lx %lo", ${Array(4).fill(v).join(', ')}`);
  list.push('"%hd %hu %hx", -129, -129, -129');
  for (const calls of inTens(list, 8)) await same(calls);
  // (avr-libc does not cut an hh to a char, C11 does)
  for (const [v, text] of [['0', '0 0 0'], ['200', '-56 200 c8'], ['-129', '127 127 7f'], ['0x1FF', '-1 255 ff']]) assert.equal(printed(`printf("%hhd %hhu %hhx", ${v}, ${v}, ${v});`).text, text);
});

test('#10325 widths, precisions and flags, alone and together, avr-gcc\'s', async () => {
  const list = [];
  for (const v of ['0', '-42', '12345']) for (const f of ['%5d', '%-5d|', '%05d', '%+d', '% d', '%.3d', '%7.3d', '%-7.3d|', '%+07d', '%-07d|', '%07.2d', '%.1d|', '%+ d']) list.push(`"${f}", ${v}`);
  for (const v of ['0', '10', '0xFFFF']) for (const f of ['%#x', '%#o', '%#8x', '%#08x', '%-#8X|', '%#.6x', '%#05o', '%#.2o', '%4x', '%04X', '%.1x|', '%3u']) list.push(`"${f}", ${v}`);
  for (const calls of inTens(list, 12)) await same(calls);
  // (a 0 with a precision of 0 is nothing in C11; avr-libc writes it)
  assert.equal(printed('printf("[%.0d][%3.0x][%+.0d][%#.0o][%.0d]", 0, 0, 0, 0, 7);').text, '[][   ][+][0][7]');
});

test('#10325 text and characters: from either memory, in a width, cut by a precision, avr-gcc\'s', async () => {
  const list = ['"plain"', '""', '"100%%"', '"%s", "in ROM"', '"%s%s", "", "x"', '"%c%c", 65, 0x142', '"%5c|%-5c|", \'a\', \'b\'', '"%8s|%-8s|", "abc", "de"', '"%.2s|%.0s|%.9s|", "abc", "abc", "abc"', '"%6.2s|%-6.2s|%2s", "abc", "abc", "long"', '"%s\\t\\x41\\n", "\\xE9"'];
  await same(list);
  assert.deepEqual(printed('char name[4]; name[0] = \'P\'; name[1] = \'I\'; name[2] = \'C\'; name[3] = 0; r = printf("[%s] [%5s]", name, name);').text, '[PIC] [  PIC]');
  assert.equal(printed('printf("%200s", "x");', { before: 'unsigned char at, out; void putch(char c) { at++; out = c; }\n' }).text.length, 200);
});

test('#10325 random formats of one to three values, avr-gcc\'s text and count', async () => {
  let seed = 10325;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n; }, pick = (l) => l[rnd(l.length)];
  const one = () => {
    const c = pick([...'ddiuxXocs']), long = !/[cs]/.test(c) && pick([true, false]);
    const flags = [...'-+ 0#'].filter((f) => !rnd(3) && (f === '-' || (/[+ ]/.test(f) ? /[di]/.test(c) : f === '#' ? /[xXo]/.test(c) : !/[cs]/.test(c)))).join('');
    const width = pick(['', '', 1 + rnd(12)]), digits = c === 'c' ? '' : pick(['', '', `.${1 + rnd(8)}`]);
    const v = c === 's' ? pick(['""', '"a"', '"seven c"']) : c === 'c' ? 33 + rnd(90) : long ? `${pick(['', '-'])}${rnd(2000000000)}L` : `${pick(['', '-'])}${rnd(pick([10, 32768]))}`;
    return [`%${flags}${width}${digits}${long ? 'l' : ''}${c}`, v];
  };
  for (let k = 0; k < 6; k++) await same(Array.from({ length: 8 }, () => { const l = Array.from({ length: 1 + rnd(3) }, one); return `"${l.map((x) => x[0]).join(pick(['', ' ', ', ']))}", ${l.map((x) => x[1]).join(', ')}`; }));
});

test('#10325 what is given back; the values worked out before a character is sent; the format cut at its 0; a format in pieces', () => {
  assert.deepEqual([printed('r = printf("%d+%s\\n", 12, "ab");').r, printed('r = sprintf(out, "%05d", 7);', { before: 'char out[9];\n' })].map((x) => x.text ?? x), [6, '00007']);
  assert.equal(printed('printf("%d%d", at, at);').text, '00');
  assert.equal(printed('printf("ab\\0c%d");').text, 'ab');
  assert.equal(printed('printf("T=" "%d" " C", -4);').text, 'T=-4 C');
  assert.equal(printed('unsigned char b = 7; _Bool on = 1; signed char s = -3; printf("%d %d %d", b, on, s);').text, '7 1 -3');
  assert.equal(printed('sprintf(out + 2, "%d", 5); out[0] = out[1] = \'-\';', { before: 'char out[4];\n' }).text, '--5');
});

test('#10325 a program has only what its formats ask for, and a format once; in the interrupt too, its own copies', () => {
  const text = printed('printf("Hello"); printf("Hello"); printf("!");');
  assert.deepEqual(text.text, 'HelloHello!');
  assert.deepEqual(text.routines.sort(), ['main', 'printf', 'printf', 'printf\'s text', 'putch', 'the reading of a const']);
  const [plain, wide, long] = ['printf("%d", r);', 'printf("%5d", r);', 'printf("%ld", (long)r);'].map((b) => printed(`r = 1; ${b}`).words);
  assert.ok(text.words < 110 && plain < 220 && plain < wide && plain < long, `${text.words} ${plain} ${wide} ${long}`);
  const r = built(`#include <xc.h>\n#include <stdio.h>\nchar a[8], b[8];\nvoid __interrupt() isr(void) { TMR0IF = 0; sprintf(b, "%d", 1); }\nvoid main(void) { TMR0IE = 1; ei(); for (;;) sprintf(a, "%d", 2); }`);
  assert.deepEqual(r.debug.routines.map((x) => x.name).sort(), ['isr', 'main', 'sprintf', 'sprintf (the interrupt\'s)', 'sprintf\'s number', 'sprintf\'s number (the interrupt\'s)']);
});

test('#10325 out of the serial port, by the guide\'s putch: the frames on RC6, 8N1, 104 cycles a bit', () => {
  const r = built(`#include <xc.h>\n#include <stdio.h>\nvoid putch(char c) { while (!TRMT) ; TXREG = c; }
void main(void) { int t = -25; SPBRG = 25; TXSTA = 0x24; RCSTA = 0x90; printf("T=%d C\\r\\n", t); for (;;); }`), { mcu } = nodeOf(r), at = [];
  mcu.ports.onChange((pin, v, t) => { if (pin === 'RC6') at.push([v, t / mcu.cyclePs]); });
  while (mcu.cpu.cycles < 20000) mcu.cpu.step();
  const level = (c) => at.findLast(([, t]) => t <= c)?.[0] ?? 1, sent = [];
  for (let c = at.find(([v]) => v === 0)[1]; c < 19000;) {
    if (level(c + 52)) { c += 26; continue; }
    sent.push(Array.from({ length: 8 }, (_, i) => level(c + 156 + 104 * i) << i).reduce((x, y) => x | y));
    assert.equal(level(c + 988), 1);
    c = at.find(([v, t]) => v === 0 && t > c + 988)?.[1] ?? 19000;
  }
  assert.equal(String.fromCharCode(...sent), 'T=-25 C\r\n');
});

test('#10325 on every chip it compiles for', () => {
  for (const chip of CHIPS) assert.equal(printed('r = -7; sprintf(out, "%d %x", r, 0xA5);', { before: 'char out[8];\n', chip }).text, '-7 a5', chip);
});

test('#10325 its exact errors: what a format or a value may not be, and a printf with no putch', () => {
  const NONE = 'printf sends its characters by the program\'s putch, and there is none: void putch(char c) { … }, which sends one';
  const err = (body, before = '#include <stdio.h>\nvoid putch(char c); int n; long l; char t[4]; const char *s; struct p { int x; } q; void putch(char c) { n = c; }') => errorsOf(`${before}\nvoid main(void) {\n${body}\n}`).map((e) => e.replace(/^4: /, ''));
  for (const [body, ...list] of [
    ['printf("%d", l);', '%d takes an int, not long: that is %ld'], ['printf("%lu", n);', '%lu takes a long, not int: that is %u'], ['printf("%c", l);', '%c takes an int, not long'],
    ['printf("%d", t);', '%d takes a number, not a pointer to unsigned char: a string is %s'], ['printf("%s", n);', '%s takes a string, not int: a character is %c'], ['printf("%s", &n);', '%s takes a string, not a pointer to int'],
    ['printf("%d", q);', '%d takes a number, not struct p'], ['printf("%d");', 'the format takes 1 value(s), and 0 are given'], ['printf("a", 1);', 'the format takes 0 value(s), and 1 is given'],
    ['printf("%f", 1);', '%f is not supported: there is no float; print the whole part and the rest, each a %d'], ['printf("%5.1f", 1);', '%5.1f is not supported: there is no float; print the whole part and the rest, each a %d'],
    ['printf("%p", s);', '%p is not supported: there are %d %i %u %x %X %o %c %s and %%'], ['printf("%n", &n);', '%n is not supported: there are %d %i %u %x %X %o %c %s and %%'],
    ['printf("%*d", 3, n);', '%*d: a width that is a value is not supported: write it as a number'], ['printf("%lld", l);', '%lld: ll is not supported there: h, hh and l are, before d i u x X o'], ['printf("%ls", s);', '%ls: l is not supported there: h, hh and l are, before d i u x X o'],
    ['printf("%#d", n);', '%#d: the flag \'#\' does nothing with %d'], ['printf("%05s", s);', '%05s: the flag \'0\' does nothing with %s'], ['printf("%+u", n);', '%+u: the flag \'+\' does nothing with %u'],
    ['printf("%.2c", n);', '%.2c: a character has no precision'], ['printf("%201d", n);', '%201d: 201 is over 200, the most here'], ['printf("100%");', 'the format ends in the middle of a conversion, %: a % alone is written %%'],
    ['printf(s);', 'printf\'s format is a string written there: a text of the program\'s is printf("%s", text)'], ['sprintf(t, s);', 'sprintf\'s format is a string written there: a text of the program\'s is sprintf(to, "%s", text)'], ['printf();', 'printf takes a format: printf("%d\\n", n)'],
    ['sprintf(t);', 'sprintf takes an array and a format: sprintf(text, "%d", n)'], ['sprintf("abc", "x");', 'a string is in the program memory: it goes in a const char *'],
    ['puts("a");', 'puts is not supported: <stdio.h> has printf, sprintf'], ['snprintf(t, 4, "a");', 'snprintf is not supported: <stdio.h> has printf, sprintf'],
  ]) assert.deepEqual(err(body), list, body);
  assert.deepEqual(errorsOf('void main(void) { printf("a"); }'), ['1: printf needs #include <stdio.h>']);
  assert.deepEqual(errorsOf('#include <stdio.h>\nvoid main(void) {\n printf("a"); }'), [`3: ${NONE}`]);
  assert.deepEqual(errorsOf('#include <stdio.h>\nstatic void putch(char c) { c = c; }\nvoid main(void) {\n printf("a"); }'), [`4: ${NONE}`]);
  assert.deepEqual(errorsOf('#include <stdio.h>\nvoid putch(char *c) { *c = 0; }\nvoid main(void) {\n printf("a"); }'), ['2: printf\'s putch takes a character and returns nothing: void putch(char c)']);
  assert.deepEqual(errorsOf('#include <stdio.h>\nvoid putch(char c) { printf("%c", c); }\nvoid main(void) { putch(1); }').map((e) => e.replace(/^\S+ /, '')), ['putch calls printf calls putch: recursion is not supported']);
  assert.deepEqual(errorsOf('#include <stdio.h>\nint printf(int a) { return a; }\nvoid main(void) { }'), ['2: printf is a function of <stdio.h>: this one needs another name']);
});

test('#10325 its exact warnings: an array that the shortest text does not fit in; none for one that may', () => {
  const warned = (body) => said(built(`#include <stdio.h>\nchar t[4], *p; int n;\nvoid main(void) {\n p = t; ${body}\n}`, { quiet: true }).warnings);
  assert.deepEqual(warned('sprintf(t, "%4d", n);'), ['4: sprintf writes 5 bytes at least, its 0 too, and t has 4']);
  assert.deepEqual(warned('sprintf(t + 2, "n=%d", n);'), ['4: sprintf writes 4 bytes at least, its 0 too, and t has 2 from there']);
  for (const b of ['sprintf(t, "%3d", n);', 'sprintf(t, "%d", n);', 'sprintf(p, "%9d", n);']) assert.deepEqual(warned(b), [], b);
  // (putch's own warnings are on its line, not on the compiler's)
  assert.deepEqual(said(built('#include <stdio.h>\n#include <xc.h>\nint putch(char c) {\n PORTB = c; }\nvoid main(void) { printf("a"); }', { quiet: true }).warnings), ['3: putch returns int, and may come to its end with no value']);
});

test('#10325 its size; a memory full, said by the function\'s own name, on the line that calls it', () => {
  const F675 = 'PIC12F675', HEAD = '#include <xc.h>\n#include <stdio.h>\nvoid putch(char c) { GPIO = c; }\n', words = (body) => built(`${HEAD}int n;\nvoid main(void) { n = GPIO; ${body} for (;;); }`, { chip: F675 }).words;
  const of = words('printf("%d", n);') - words('');
  assert.ok(of <= 84, `${of} words`);   // (the guide says about 80)
  assert.deepEqual(errorsOf(`${HEAD}int n; char t[50];\nvoid main(void) { n = GPIO; t[0] = n;\n printf("%ld", (long)t[0]); for (;;); }`, { chip: F675 }), ['6: the data memory is full: printf has no room in the PIC12F675\'s 60 bytes']);
  const texts = Array.from({ length: 9 }, (_, i) => ` printf("%d ${'x'.repeat(100 + i)}", n);`).join('\n');
  assert.deepEqual(errorsOf(`${HEAD}int n;\nvoid main(void) { n = GPIO;\n${texts} for (;;); }`, { chip: F675 }), ['-: the program memory is full: " xxxxxxxxxxxxxxxxxxx…" has no room in the PIC12F675\'s 1023 words']);
});

test('#10325 a format\'s parts', () => {
  const of = (s) => partsOf([...s].map((c) => c.charCodeAt(0)), (t) => { throw new Error(t); });
  assert.deepEqual(of('a%%b%-03.4ldc'), [{ text: [97, 37, 98] }, { said: '%-03.4ld', c: 'd', flags: new Set('-0'), width: 3, digits: 4, size: 4 }, { text: [99] }]);
  assert.deepEqual([of('%3c'), of('%.s')[0].digits, of('%d')[0].digits, of('')], [[{ text: [32, 32] }, { said: '%3c', c: 'c', flags: new Set(), width: 3, digits: null, size: 2 }], 0, null, []]);
});
