// The PIC16 C compiler's warnings, each its exact text and its line, and what is written so and is right, with none; and what
// it gives a debugger: each line's instructions, the functions and the variables (#10325, packages/silinx-pic24/src/pic16/cc:
// warnings.js, debug.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile } from '../packages/silinx-pic24/src/pic16/cc/index.js';
import { built, nodeOf, said } from './pic24-pic16-cc-lib.mjs';

const TOP = '#include <xc.h>\nint x, y; unsigned char c; signed char s; unsigned int w; long n; __bit f; volatile unsigned char v; _Bool b; int *p; const int k = 5; int g(int a) { return a; } unsigned char h(unsigned char a) { return a; }';
const warned = (source) => { const r = compile({ files: { 'main.c': source } }); assert.deepEqual(r.errors, []); return said(r.warnings); };
const inMain = (line) => warned(`${TOP}\nvoid main(void) {\n${line}\nfor (;;);\n}`);

test('#10325 a comparison that is always the same: by the types\' ends, whichever side the constant is on', () => {
  const always = (is, lo, hi, v) => [`4: this comparison is always ${is}: its other side goes from ${lo} to ${hi}, and ${v} is compared with it`];
  for (const [line, ...a] of [
    ['for (c = 0; c < 256; c++) x++;', 'true', 0, 255, 256], ['while (c >= 0) c--;', 'true', 0, 255, 0], ['if (c == -1) x = 1;', 'false', 0, 255, -1], ['if (300 != c) x = 1;', 'true', 0, 255, 300], ['if (256 > c) x = 1;', 'true', 0, 255, 256],
    ['if (s > 127) x = 1;', 'false', -128, 127, 127], ['if (s == 0x80) x = 1;', 'false', -128, 127, 128], ['if (w < 0) x = 1;', 'false', 0, 65535, 0], ['if (x < 40000) x = 1;', 'true', -32768, 32767, 40000], ['if ((x > y) == 2) x = 1;', 'false', 0, 1, 2],
    ['if (RB0 > 1) x = 1;', 'false', 0, 1, 1], ['if (ADCON0bits.CHS < 8) x = 1;', 'true', 0, 7, 8],
  ]) assert.deepEqual(inMain(line), always(...a), line);
  for (const line of ['for (c = 0; c < 255; c++) x++;', 'if (c <= 254 || c >= 1) x = 1;', 'if (s < 127 && s >= -127) x = 1;', 'if (w == 65535 || w == -1) x = 1;', 'if (x == -32767) x = 1;', 'if (c == 255 || c + 1 == 256) x = 1;', 'while (1) x++;', 'if (n < 40000) x = 1;', 'if (!c == 1) x = 1;', 'if (p == 0) x = 1;', 'if (c == s) x = 1;', 'if (s < 200U) x = 1;', 'if (x > 40000U) x = 1;', 'if (RB0 == 1) x = 1;']) assert.deepEqual(inMain(line), [], line);
});

test('#10325 a constant that its place does not hold: an assignment, a first value, an argument, a result; a sum of constants over its type', () => {
  for (const [line, text] of [
    ['c = 256;', '256 does not fit in unsigned char: it becomes 0'], ['s = 300;', '300 does not fit in signed char: it becomes 44'], ['x = 70000;', '70000 does not fit in int: it becomes 4464'], ['PORTB = 0x1FF;', '511 does not fit in unsigned char: it becomes 255'],
    ['RB0 = 2;', '2 does not fit in a bit: it becomes 0'], ['f = 3;', '3 does not fit in a bit: it becomes 1'], ['ADCON0bits.CHS = 9;', '9 does not fit in a field of 3 bits: it becomes 1'], ['unsigned char a[2] = { 1, 1000 }; x = a[c];', '1000 does not fit in unsigned char: it becomes 232'],
    ['x = h(500);', '500 does not fit in unsigned char: it becomes 244'], ['c = -129;', '-129 does not fit in unsigned char: it becomes 127'],
    ['n = 1000 * 60;', '1000 * 60 is 60000, over an int: it becomes -5536 (1000L makes it a long)'], ['x = 32767 + 1;', '32767 + 1 is 32768, over an int: it becomes -32768 (32767L makes it a long)'], ['n = 2000000000 + 2000000000;', '2000000000 + 2000000000 is 4000000000, over a long: it becomes -294967296'],
  ]) assert.deepEqual(inMain(line), [`4: ${text}`], line);
  assert.deepEqual(warned('unsigned char t[] = { 255, 256 };\nunsigned char f(void) { return 999; }\nvoid main(void) { t[0] = f(); }'), ['1: 256 does not fit in unsigned char: it becomes 0', '2: 999 does not fit in unsigned char: it becomes 231']);
  for (const line of ['c = 255;', 'c = -1;', 'c = ~0x0F;', 's = 0xFF;', 'x = 0xFFFF;', 'x = 1 << 15;', 'RB0 = 1;', 'RB0 = ~0;', 'c = (unsigned char)500;', 'b = 500;', 'n = 1000L * 60;', 'w = 65535;', 'w = 1000U * 60;', 'c = x;', 'ADCON0bits.CHS = 7;']) assert.deepEqual(inMain(line), [], line);
});

test('#10325 = in a condition, and a statement that does nothing', () => {
  const meant = '4: this = gives a value, and the condition is that value: == compares (or a second pair of ( ), if it is meant)';
  for (const line of ['if (x = 1) y = 2;', 'while (x = y) y--;', 'do y--; while (x = y);']) assert.deepEqual(inMain(line), [meant], line);
  for (const line of ['if ((x = y)) y = 2;', 'if ((x = y) > 1) y = 2;', 'if (x += y) y = 2;', 'if (x == 1) y = 2;']) assert.deepEqual(inMain(line), [], line);
  assert.deepEqual(inMain('x == 1;'), ['4: this compares and does nothing with it: = gives a value']);
  for (const line of ['x;', 'x + 1;', '5;', '-x;', 'x < y;', '(long)x;']) assert.deepEqual(inMain(line), ['4: this does nothing'], line);
  for (const line of ['v;', 'PORTB;', '(void)x;', 'g(1);', 'x++;', 'x && g(1);', ';', 'g(1) == 2;', 'x ? g(1) : g(2);']) assert.deepEqual(inMain(line), [], line);
});

test('#10325 a variable that nothing gives a value, and a function that ends without its own', () => {
  assert.deepEqual(inMain('int q; x = q;'), ['4: q is read and nothing gives it a value']);
  assert.deepEqual(inMain('int q;\nif (x)\n  y = q + 1;'), ['6: q is read and nothing gives it a value']);
  assert.deepEqual(inMain('int q[3]; x = q[1];'), ['4: q is read and nothing gives it a value']);
  for (const line of ['int q; q = 1; x = q;', 'int q; if (y) q = 1; x = q;', 'int q; p = &q; x = q;', 'static int q; x = q;', 'int q[3]; q[c] = 1; x = q[1];', 'int q;']) assert.deepEqual(inMain(line), [], line);
  const f = (body) => warned(`int x;\nint\nf(int a) { ${body} }\nvoid main(void) { x = f(1); }`), text = '3: f returns int, and may come to its end with no value';
  for (const body of ['x = a;', 'if (a) return 1;', 'while (a) { return 1; }', 'switch (a) { case 1: return 1; }', 'for (;;) if (a) break;']) assert.deepEqual(f(body), [text], body);
  for (const body of ['return a;', 'if (a) return 1; else return 2;', 'for (;;) x++;', 'while (1) if (a) return 1;', 'switch (a) { case 1: return 1; default: return 2; }', 'goto end; end: return 1;']) assert.deepEqual(f(body), [], body);
  assert.deepEqual(warned('int main(void) { for (;;) break; }'), []);
});

test('#10325 a variable that the interrupt changes and the program uses, not volatile', () => {
  const text = (line, n) => `${line}: ${n} is changed in the interrupt and is not volatile: the program may go on with its old value`;
  const w = (decl, isr, main, more = '') => warned(`#include <xc.h>\n${decl}\n${more}\nvoid __interrupt() isr(void) { ${isr} }\nvoid main(void) { ei(); for (;;) { ${main} } }`);
  assert.deepEqual(w('unsigned char t;', 't++;', 'if (t) PORTB = 1;'), [text(2, 't')]);
  assert.deepEqual(w('unsigned char t[4], i;', 't[i] = RCREG;', 'PORTB = t[0];'), [text(2, 't')]);
  assert.deepEqual(w('unsigned char t;', 'tick();', 'PORTB = t;', 'void tick(void) { t = 1; }'), [text(2, 't')]);
  assert.deepEqual(w('struct { int a; } t;', 't.a = 1;', 't.a = 2;'), [text(2, 't')]);
  assert.deepEqual(w('volatile unsigned char t;', 't++;', 'PORTB = t;'), []);
  assert.deepEqual(w('unsigned char t;', 'PORTB = t;', 't++;'), []);
  assert.deepEqual(w('unsigned char t, u;', 't++;', 'u++;'), []);
  assert.deepEqual(w('unsigned char t[4], i;', 'PORTB = t[i];', 't[i]++;'), []);
  assert.deepEqual(w('struct { volatile unsigned char a; } t;', 't.a = 1;', 'PORTB = t.a;'), []);
});

// ---- the debugger's
const PROGRAM = `#include "led.h"
int count = 3;
unsigned char seen[4];
const char text[] = "ab";
int twice(int v) {
  int r;
  r = v + v;
  return r;
}
void main(void) {
  static signed char calls;
  unsigned char i;
  for (i = 0; i < 2; i++) {
    count = twice(count);
    seen[i] = led(i) + text[i];
  }
  calls = -1;
  while (1);
}
`;
const files = { 'main.c': PROGRAM, 'led.h': 'unsigned char led(unsigned char n);\n', 'led.c': '#include "led.h"\nunsigned char led(unsigned char n)\n{\n  return n + 1;\n}\n' };
test('#10325 a debugger\'s lines: each statement\'s is reached at its first instruction, in the order that the program runs them, in every file', () => {
  // (a call's return is in the middle of its line: no beginning)
  const r = built(files), node = nodeOf(r), { cpu } = node.mcu, seen = [];
  const at = new Map(r.debug.lines.map((l) => [l.addr, `${l.file}:${l.line}`]));
  assert.equal(at.size, r.debug.lines.length);
  while (seen.length < 20) { const l = at.get(cpu.pc); if (l && l !== seen.at(-1)) seen.push(l); cpu.step(); if (cpu.cycles > 5000) break; }
  const turn = ['main.c:14', 'main.c:7', 'main.c:8', 'main.c:15', 'led.c:4', 'main.c:13'];
  assert.deepEqual(seen, ['main.c:13', ...turn, ...turn, 'main.c:17', 'main.c:18']);
  // every instruction of a function has its line
  for (const i of r.code.filter((x) => ['main', 'twice', 'led'].includes(x.fn))) assert.ok(i.at?.file && i.at.line, i.text);
});
test('#10325 ... its functions and its variables, where they are, with their types; a static one by its function\'s name, a const none', () => {
  const r = built(files), { routines, data, locals } = r.debug;
  for (const f of routines) assert.deepEqual(r.code.filter((i) => i.addr >= f.addr && i.addr < f.addr + f.size).map((i) => i.fn), new Array(f.size).fill(f.name));
  assert.deepEqual(routines.map((f) => f.name).sort(), ['led', 'main', 'the reading of a const', 'twice']);
  assert.deepEqual(data.map(({ addr, ...d }) => d).sort((a, b) => (a.name < b.name ? -1 : 1)), [{ name: 'count', size: 2, type: 'int', signed: true }, { name: 'main.calls', size: 1, type: 'signed char', signed: true }, { name: 'seen', size: 4, type: 'an array of unsigned char', signed: false }]);
  assert.deepEqual(locals.map(({ addr, ...d }) => d).sort((a, b) => (a.fn + a.name < b.fn + b.name ? -1 : 1)), [{ name: 'n', size: 1, type: 'unsigned char', signed: false, fn: 'led' }, { name: 'i', size: 1, type: 'unsigned char', signed: false, fn: 'main' },
    { name: 'r', size: 2, type: 'int', signed: true, fn: 'twice' }, { name: 'v', size: 2, type: 'int', signed: true, fn: 'twice' }]);
  const node = nodeOf(r), { mem } = node.mcu.cpu, of = (name) => data.find((d) => d.name === name).addr;
  while (node.mcu.cpu.cycles < 5000) node.mcu.cpu.step();
  assert.deepEqual([mem[of('count')], ...mem.slice(of('seen'), of('seen') + 4), mem[of('main.calls')]], [12, 98, 100, 0, 0, 255]);
  // with an error there is none of it
  assert.deepEqual(compile({ files: { 'main.c': 'x' } }).debug, { lines: [], routines: [], data: [], locals: [] });
});
