// The PIC16 C compiler's first values given by an index or a name, [2] = 5 and .x = 5 (#10325, cc/parse-types.js): what every byte holds,
// against avr-gcc's, for the program's variables, a function's own and a table of the program memory. The exact errors.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { avrValues, built, errorsOf, ran } from './pic24-pic16-cc-lib.mjs';

const TYPES = `struct p { unsigned char x; unsigned char y[3]; unsigned int z; };
union u { unsigned char b; struct { unsigned char lo, hi; } h; unsigned int w; };
struct q { struct p a[2]; union u u; unsigned char end; };\n`;
// (each: a declaration of v, and what C says of it)
const LIST = [
  'unsigned char v[5] = { [2] = 5 }', 'unsigned char v[] = { [6] = 1, [1] = 2, 3 }', 'unsigned int v[4] = { 1, 2, [0] = 7, 8, 9 }',
  'unsigned char v[8] = { [1] = 1, 2, [6] = 6, 7 }', 'unsigned char v[6] = { [1 + 1] = \'a\', [5] = 300 - 45 }', 'unsigned char v[2][3] = { [1] = { 1, 2 }, [0][2] = 9, 8 }',
  'unsigned char v[2][3] = { [0][1] = 4, 5, 6, 7 }', 'char v[2][4] = { [1] = "abc", [0][3] = 1, 2 }', 'char v[2][4] = { [1] = "abc", [1] = "d" }', 'unsigned char v[3][2] = { 1, 2, 3, [2] = { [1] = 5 }, }', 'char v[8] = { [2] = \'x\', \'y\', [0] = \'z\' }', 'char v[2][5] = { [1] = "abc", [0] = "de", [1][1] = \'Z\' }',
  'struct p v = { .z = 0x1234, .x = 1 }', 'struct p v = { .y = { 1, 2 }, 3, .x = 4 }', 'struct p v = { .y[1] = 7, 8, 0x909 }', 'struct p v = { 1, .y = { [2] = 3 }, 4 }',
  'struct p v = { .y = { 1, 2, 3 }, .y = { [1] = 9 } }', 'struct p v = { .y = { 1, 2, 3 }, .y[1] = 9 }', 'struct p v = { .x = 1, .x = 2 }',
  'struct p v[] = { [1].z = 3, [0] = { 1 }, [0].y[2] = 2 }', 'struct p v[3] = { [1] = { .x = 1, .z = 2 }, { .z = 5 } }', 'struct p v[2] = { [0].x = 1, 2, 3, 4, 5, 6 }',
  'union u v = { .w = 0x1234 }', 'union u v = { 5 }', 'union u v = { .w = 0x1234, .b = 5 }', 'struct q v = { .u.w = 0x1234, .u.h.lo = 5 }', 'union u v = { .h = { 1, 2 } }', 'union u v = { .h.hi = 9 }', 'union u v = { .h.lo = 1, .h.hi = 2 }', 'union u v[2] = { [1].w = 0x506, [0].b = 3 }',
  'struct q v = { .u.w = 0x102, 3, .a[1].y[0] = 4 }', 'struct q v = { .a = { [1] = { .z = 1 } }, .end = 2, .u = { .h = { .hi = 6 } } }', 'struct q v = { .a[0].x = 1, .a[1].z = 0xABCD, 7 }',
];
const LOOK = 'unsigned int look(const unsigned char *p, unsigned char n) { unsigned int r = 1; while (n--) r = r * 31 + *p++; return r; }\n';
const named = LIST.map((d, i) => d.replace(/\bv\b/, `v${i}`));

test('#10325 [2] = 5 and .x = 5: every byte as avr-gcc has it, in a variable of the program, in one of a function, in a const table', async () => {
  const names = LIST.map((_, i) => `g${i}`), out = `${names.map((n) => `unsigned int ${n};`).join(' ')}\n`;
  const calls = (from, to) => names.slice(from, to).map((n, k) => `${n} = look((const unsigned char *)&v${from + k}, sizeof v${from + k});`).join('\n');
  const program = (before, bodies) => ({ mine: `${TYPES}${out}${before}${LOOK}${bodies.map((b, i) => `void f${i}(void) { ${b} }`).join('\n')}\nunsigned char done;\nvoid main(void) { ${bodies.map((_, i) => `f${i}();`).join(' ')} done = 1; for (;;); }`,
    avr: `${TYPES}${out}${before}${LOOK}${bodies.map((b, i) => `void f${i}(void) { ${b} }`).join('\n')}\nvoid main1(void) { ${bodies.map((_, i) => `f${i}();`).join(' ')} }` });
  const parts = Array.from({ length: Math.ceil(LIST.length / 5) }, (_, i) => [5 * i, 5 * i + 5]);
  const file = (word) => program(named.map((d) => `${word}${d};\n`).join(''), parts.map(([a, b]) => calls(a, b)));
  const own = program('', parts.map(([a, b]) => `${named.slice(a, b).join('; ')};\n${calls(a, b)}`));
  const want = await avrValues(own.avr, names);
  assert.equal(new Set(want).size > 24, true);
  for (const [what, { mine, avr }] of Object.entries({ 'the program\'s': file(''), 'a const table': file('const '), 'a function\'s': own })) {
    const { get, log } = ran(mine, { cycles: 4e6 }), got = names.map(get);
    for (const [i, d] of LIST.entries()) assert.equal(got[i], want[i], `${what}: ${d}`);
    assert.deepEqual([await avrValues(avr, names), log], [want, []]);
  }
});

test('#10325 in a function, by a value that is not constant: the others 0; a table\'s size counted; pointers and strings by their index', () => {
  const run = (globals, body, names) => names.map(ran(`${globals}\nunsigned char done;\nvoid main(void) {\n${body}\ndone = 1;\nfor (;;);\n}`).get);
  assert.deepEqual(run(`${TYPES}unsigned char k = 3; unsigned int r1, r2, r3, r4;`, 'unsigned char a[4] = { [2] = k + 1, k }; struct p s = { .y[1] = k, .z = k * 300 };\nr1 = a[0] + a[1]; r2 = a[2] * 16 + a[3]; r3 = s.x + s.y[0] + s.y[2] + s.y[1] * 16; r4 = s.z;', ['r1', 'r2', 'r3', 'r4']), [0, 0x43, 0x30, 900]);
  assert.deepEqual(run('enum { RED, GREEN = 3, BLUE }; const char *const name[] = { [BLUE] = "blue", [RED] = "red", [GREEN] = "green" };\nunsigned int r1, r2, r3, r4;',
    'r1 = sizeof name / sizeof name[0]; r2 = name[BLUE][0]; r3 = name[GREEN][4]; r4 = name[1] == 0;', ['r1', 'r2', 'r3', 'r4']), [5, 98, 110, 1]);
  // (the 7 segments of a digit, as a course writes them)
  assert.deepEqual(run('const unsigned char seg[16] = { [0] = 0x3F, 0x06, 0x5B, [8] = 0x7F, 0x6F }; unsigned int r1, r2;', 'r1 = seg[2] * 256 + seg[9]; r2 = seg[3] + seg[15];', ['r1', 'r2']), [0x5b6f, 0]);
  assert.equal(built('struct { char a, b; } s = { .b = 1 };\nvoid main(void) { s.a = 2; }').ram > 0, true);
});

test('#10325 the errors of an index and of a name, each on its line', () => {
  const top = (text) => errorsOf(`${TYPES}${text};\nvoid main(void) { }`).map((x) => x.replace(/^4: /, ''));
  assert.deepEqual(top('int v[3] = { [3] = 1 }'), ['v: there is no [3]: it has 3 elements']);
  assert.deepEqual([top('int v[3] = { [-1] = 1 }'), top('int v[] = { [-1] = 1 }')], [['v: there is no [-1]: it has 3 elements'], ['v: there is no [-1]']]);
  assert.deepEqual(top('int k; int v[3] = { [k] = 1 }'), ['v: what is in [ ] is not a constant']);
  assert.deepEqual(top('int v[3] = { [2] = 1, 2 }'), ['v has 3 and more values than that are given']);
  assert.deepEqual(top('int v[3] = { .x = 1 }'), ['v: a .x is for a struct, and this is an array of int']);
  assert.deepEqual(top('struct p v = { [0] = 1 }'), ['v: a [ ] is for an array, and this is struct p']);
  assert.deepEqual(top('struct p v = { .w = 1 }'), ['struct p has no member w: it has x, y, z']);
  assert.deepEqual(top('struct p v = { .x.y = 1 }'), ['v: \'.\' is of a value that is no array and no struct']);
  assert.deepEqual(top('struct p v = { .x 1 }'), ['= is missing before \'1\'']);
  assert.deepEqual(top('struct p v = { .z = 1, 2 }'), ['v has 3 and more values than that are given']);
  assert.deepEqual(top('union u v = { .b = 1, 2 }'), ['v has 1 and more values than that are given']);
  assert.deepEqual(top('int v[4] = { [0 ... 2] = 1 }'), ['] is missing before \'...\'']);
  assert.deepEqual(top('int v[2][2] = { [1][2] = 1 }'), ['v: there is no [2]: it has 2 elements']);
});
