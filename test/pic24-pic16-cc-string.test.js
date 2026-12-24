// The PIC16 C compiler's <string.h> (#10325, cc/library.js): each function's results against avr-gcc's with its own library, from strings
// of the program memory and of the data memory; each linked when it is called alone. The exact errors.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { avrValues, built, errorsOf, ran } from './pic24-pic16-cc-lib.mjs';

const run = (globals, body, names, o) => {
  const { get, log } = ran(`#include <string.h>\n${globals}\nunsigned char done;\nvoid main(void) {\n${body}\ndone = 1;\nfor (;;);\n}\n`, o);
  assert.deepEqual(log, []);
  return names.map(get);
};
// (C says a comparison's sign alone, and a pointer's place in its string)
const LIST = ['', 'a', 'ab', 'abc', 'abd', 'Abc', 'abc\\0z', 'a long one, 20 bytes', '\\xE9t\\xE9', '\\x7F'];
const NAMES = Array.from({ length: 24 }, (_, i) => `g${i}`);
const both = async (globals, body, names) => {
  const g = `${names.map((n) => `unsigned int ${n};`).join(' ')}\n${globals}`;
  const mine = run(g, body, names, { cycles: 8e6 }), avr = await avrValues(`#include <string.h>\n${g}\nvoid main1(void) {\n${body}\n}`, names);
  assert.deepEqual(mine, avr);
  return mine;
};

test('#10325 strlen, strcmp, strncmp, strchr and memcmp: avr-gcc\'s results, each pair of ten strings, from either memory', async () => {
  const text = `const char *const list[${LIST.length}] = { ${LIST.map((s) => `"${s}"`).join(', ')} };\nchar one[24], two[24];\nunsigned char i, j;`;
  const sum = (n, e) => `${n} = ${n} * 31 + (${e});`, sign = (e) => `(${e} < 0 ? 1 : ${e} > 0 ? 2 : 3)`;
  const g = await both(text, `
  for (i = 0; i < ${LIST.length}; i++) {
    strcpy(one, list[i]);
    ${sum('g0', 'strlen(list[i])')} ${sum('g1', 'strlen(one)')}
    ${sum('g2', 'strchr(one, \'c\') ? strchr(one, \'c\') - one : 99')} ${sum('g3', 'strchr(list[i], 0) - list[i]')} ${sum('g4', 'strchr(list[i], 0xE9) ? 1 : 2')}
    for (j = 0; j < ${LIST.length}; j++) {
      memset(two, 'x', sizeof two); strcpy(two, list[j]);
      ${sum('g5', sign('strcmp(list[i], list[j])'))} ${sum('g6', sign('strcmp(one, two)'))} ${sum('g7', sign('strcmp(list[i], two)'))}
      ${sum('g8', sign('strncmp(one, list[j], 2)'))} ${sum('g9', sign('strncmp(one, two, 0)'))} ${sum('g10', sign('strncmp(list[i], two, 200)'))}
      ${sum('g11', sign('memcmp(one, two, 1)'))} ${sum('g12', sign('memcmp(one, two, strlen(two) + 1)'))} ${sum('g13', sign('memcmp(one, two, 0)'))}
    }
  }
  g14 = strchr(list[8], 0x1E9) == list[8]; g15 = strchr(one, 0x100) - one;
  g16 = memcmp("a\\0b", "a\\0c", 3) < 0; g17 = memcmp("a\\0b", "a\\0c", 2);`.replaceAll('for (i = 0; i <', 'memset(one, 0, sizeof one);\n  for (i = 0; i <'), NAMES.slice(0, 18));
  assert.deepEqual(g.slice(14), [1, 1, 1, 0]);
  assert.equal(new Set(g).size > 6, true);
});

test('#10325 strcpy, strncpy, strcat, memcpy and memset: every byte as avr-gcc leaves it, past the end too, and what they return', async () => {
  const text = 'const char rom[] = "in ROM";\nconst unsigned int table[] = { 1, 0x203, 0xFFFF };\nchar b[40], c[12];\nunsigned int t[4];\nunsigned char i;';
  const look = (n, x, size) => `for (i = 0; i < ${size}; i++) ${n} = ${n} * 31 + ${x}[i];\n  memset(b, 0x55, sizeof b);`;
  const g = await both(text, `
  memset(b, 0x55, sizeof b);
  g0 = strcpy(b, rom) == b; ${look('g1', 'b', 40)}
  g2 = strncpy(b, rom, 3) == b; ${look('g3', 'b', 40)}
  strncpy(b, rom, 20); ${look('g4', 'b', 40)}
  strncpy(b, rom, 0); ${look('g5', 'b', 40)}
  strcpy(b, ""); strcat(b, rom); g6 = strcat(b, "") == b; strcat(strcat(b, "+"), rom); ${look('g7', 'b', 40)}
  strcpy(c, "0123456789"); g8 = memcpy(b + 3, c, 5) == b + 3; ${look('g9', 'b', 40)}
  memcpy(t, table, sizeof table); t[3] = 7; g10 = t[0] + t[1] + t[2] + t[3];
  g11 = memset(b + 1, 0x1FF, 3) == b + 1; ${look('g12', 'b', 40)}
  memcpy(b, rom, 0); memset(b, 1, 0); ${look('g13', 'b', 40)}`, NAMES.slice(0, 14));
  assert.deepEqual([g[0], g[2], g[6], g[8], g[10], g[11]], [1, 1, 1, 1, (1 + 0x203 + 0xffff + 7) & 0xffff, 1]);
});

test('#10325 a struct copied and compared whole; over 255 bytes of the program memory; the interrupt\'s own copy of a function', () => {
  const long = `const char rom[300] = { ${Array.from({ length: 299 }, (_, i) => 1 + (i % 200)).join(', ')} };`;
  assert.deepEqual(run(`struct p { int x; char n[4]; } a, b; ${long} unsigned int r1, r2, r3, r4;`,
    'a.x = -2; strcpy(a.n, "abc"); memcpy(&b, &a, sizeof b); r1 = b.x; r2 = memcmp(&a, &b, sizeof a); b.n[2]++; r3 = memcmp(&a, &b, sizeof a) < 0; r4 = strlen(rom);', ['r1', 'r2', 'r3', 'r4']), [0xfffe, 0, 1, 299]);
  const r = built(`#include <xc.h>\n#include <string.h>\nchar a[8], b[8]; volatile unsigned char n;
void __interrupt() isr(void) { TMR0IF = 0; strcpy(b, "isr"); }
void main(void) { TMR0IE = 1; ei(); for (;;) { strcpy(a, "main"); n = strlen(a); } }`);
  assert.deepEqual(r.debug.routines.map((x) => x.name).sort(), ['isr', 'main', 'strcpy', 'strcpy (the interrupt\'s)', 'strlen', 'the reading of a const']);
});

test('#10325 each is linked when it is called, alone; NULL and size_t with it; a name of the program\'s own without the header', () => {
  const names = (source) => built(source).debug.routines.map((x) => x.name).sort();
  assert.deepEqual(names('#include <string.h>\nsize_t n; void *p;\nvoid main(void) { n = 1; p = NULL; }'), ['main']);
  assert.deepEqual(names('#include <string.h>\n#include <stddef.h>\nsize_t n; char s[4];\nvoid main(void) { n = strlen(s); }'), ['main', 'strlen', 'the reading of a const']);
  assert.deepEqual(names('char n;\nchar strlen(char x) { return x; }\nvoid main(void) { n = strlen(1); }'), ['main', 'strlen']);
});

test('#10325 <string.h>\'s errors, each on its line', () => {
  const of = (line) => errorsOf(`#include <string.h>\nchar b[8]; const char rom[] = "x"; char *p; const char *q; int n;\nvoid main(void) {\n${line}\n}`);
  const CONST = 'what it points to is const, and may be in the program memory: it goes in a pointer to const unsigned char';
  assert.deepEqual(of('p = strchr(b, 1); q = strchr(rom, 1); q = strchr(b, 1);'), []);
  assert.deepEqual([of('p = strchr(rom, 1);'), of('p = strchr("abc", 1);'), of('p = strchr(q, 1);')], [[`4: ${CONST}`], [`4: ${CONST}`], [`4: ${CONST}`]]);
  assert.deepEqual([of('strcpy(rom, b);'), of('strcat("a", b);')], [[`4: ${CONST}`], ['4: a string is in the program memory: it goes in a const char *']]);
  assert.deepEqual([of('n = strlen(b[0]);'), of('n = strlen();'), of('strcpy(b, \'a\');')],
    [['4: a number is not a pointer: an address is written with an &'], ['4: strlen takes 1 argument(s), not 0'], ['4: a number is not a pointer: an address is written with a cast']]);
  const HAS = '<string.h> has strlen, strcpy, strncpy, strcat, strcmp, strncmp, strchr, memcpy, memset, memcmp';
  assert.deepEqual([of('n = strstr(b, rom) != 0;'), of('memmove(b, rom, 1);')], [[`4: strstr is not supported: ${HAS}`], [`4: memmove is not supported: ${HAS}`]]);
  assert.deepEqual(errorsOf('char b[4];\nvoid main(void) { strcpy(b, "a"); }'), ['2: strcpy needs #include <string.h>']);
  assert.deepEqual(errorsOf('#include <string.h>\nint strlen(char *s) { return 0; }\nvoid main(void) { }'), ['2: strlen is a function of <string.h>: this one needs another name']);
  assert.deepEqual(errorsOf('size_t n;\nvoid main(void) { }'), ['1: \'size_t\' is no type here']);
});
