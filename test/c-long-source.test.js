// Silinx HLS: a long C source is read in a time in proportion to its length (core/c-struct.js: the parentheses before a
// statement and the level of a function's name were looked for from the start again at each one, so twice the source took
// four times as long, #10641): nested parentheses, refused past their limit with its one error; many statements, with
// and without a struct, read with none. Each took over 20 s before; the time given is far over what they take.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse } from '../core/c-parse.js';
import { NESTING_MESSAGE } from '../core/c-limits.js';

const MAX_MS = 5000;
function read(src) {
  const t0 = performance.now(), r = parse(src, 't.c'), ms = performance.now() - t0;
  assert.ok(ms < MAX_MS, `${src.length} characters read in ${Math.round(ms)} ms`);
  return r.errors.map((e) => `${e.line}:${e.col}: ${e.message}`);
}

test('100 000 nested parentheses: refused in a moment, one error where they pass the limit', () => {
  const n = 100_000;
  assert.deepEqual(read(`int f() { return ${'('.repeat(n)}1${')'.repeat(n)}; }`), [`1:274: ${NESTING_MESSAGE}`]);
});

test('a function of 30 000 if statements, and one that sets a struct\'s member in each: read, no error', () => {
  const n = 30_000;
  assert.deepEqual(read(`void f(int a) {\n${'if ((a) && (a)) a = (a + 1);\n'.repeat(n)}}\n`), []);
  assert.deepEqual(read(`struct S { int x; };\nvoid f(int a) {\nstruct S s;\n${'if ((a)) { s.x = (a); }\n'.repeat(n)}}\n`), []);
});

test('a struct declared or copied right after a header whose condition has parentheses of its own: still a statement', () => {
  const src = (body) => `struct S { int x; };\nint f(int a) {\nstruct S s, u;\nu.x = 1; s.x = 0;\n${body}\nreturn s.x;\n}\n`;
  for (const head of ['if (((a) > (1)) && ((a) < (5)))', 'while (((a)--) > (0))', 'for (int i = 0; (i) < ((a)); i++)']) {
    const r = parse(src(`${head} s = u;`), 't.c');
    assert.deepEqual(r.errors, [], head);
    assert.match(JSON.stringify(r.items, (k, v) => (typeof v === 'bigint' ? String(v) : v)), /"s_x"/, head);
  }
});
