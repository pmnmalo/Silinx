// A source's symbols (#6518, core/source-symbols.js): C's (functions, not prototypes; globals, not locals; #define,
// struct, typedef; XC16's interrupt attribute; comments and strings left out), an assembly's (labels and .equ / .set /
// .def; every example's labels its assembler's, the reference), Python's (def, class, globals); every example's sketch
// its setup and loop; none for another language.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { symbolsOf, hasSymbols } from '../core/source-symbols.js';
import { avrAssemble } from '../core/avr-asm.js';
import { assembleProgram } from '../packages/silinx-pic24/src/asm.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const s = (text, syntax) => symbolsOf(text, syntax).map((x) => `${x.name}:${x.kind}:${x.line}:${x.col}`);
const files = (re) => {
  const out = [];
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name).replaceAll('\\', '/'); if (e.isDirectory()) walk(p); else if (re.test(p)) out.push(p); } };
  walk(path.join(ROOT, 'examples'));
  walk(path.join(ROOT, 'test/fixtures/pic24-asm'));   // (the PIC24 examples' programs in assembly until #7898)
  return out;
};

test('C: functions (not prototypes), globals (not locals), #define, struct, typedef; comments, strings and attributes left out', () => {
  const c = '#include <xc.h>\n#define FCY 16000000UL\nvolatile int ticks;\nstatic const uint8_t table[4] = {1, 2, 3, 4};\n'
    + 'struct point { int x; };\ntypedef unsigned char byte;\n// int commented(void) {\nchar *msg = "int s(void) {";\n'
    + 'void __attribute__((interrupt, no_auto_psv)) _T1Interrupt(void)\n{\n  int local = 0;\n  ticks++;\n}\n'
    + 'int add(int a, int b);\nint add(int a, int b) {\n  return a + b;\n}\nint main(void) {\n  if (ticks) { add(1, 2); }\n  while (1) {}\n}\n';
  assert.deepEqual(s(c, 'c'), ['FCY:macro:2:9', 'ticks:variable:3:14', 'table:variable:4:22', 'point:struct:5:8', 'byte:type:6:23',
    'msg:variable:8:7', '_T1Interrupt:function:9:46', 'add:function:15:5', 'main:function:18:5']);
  assert.deepEqual(s('int a;\r\nvoid f() {\r\n}\r\n', 'cpp'), ['a:variable:1:5', 'f:function:2:6']);
  assert.deepEqual(s('', 'c'), []);
});

test('every example\'s sketch: its setup and loop', () => {
  const found = files(/\.ino$/);
  assert.ok(found.length >= 5, String(found.length));
  for (const f of found) {
    const names = symbolsOf(fs.readFileSync(f, 'utf8'), 'arduino').filter((x) => x.kind === 'function').map((x) => x.name);
    assert.ok(names.includes('setup') && names.includes('loop'), `${f}: ${names.join(' ')}`);
  }
});

test('an assembly: labels, .equ, .set, .def; every example\'s labels its assembler\'s (the reference)', () => {
  assert.deepEqual(s('.include "m328Pdef.inc"\n.equ LED = 5\n.def tmp = r16\nreset:\n  ldi tmp, 1 ; not: a label\nloop: rjmp loop\n', 'asm-avr'),
    ['LED:constant:2:6', 'tmp:register:3:6', 'reset:label:4:1', 'loop:label:6:1']);
  assert.deepEqual(s('    .equ LED, 5\n__reset:\n    bra __reset\n', 'asm-pic24'), ['LED:constant:1:10', '__reset:label:2:1']);
  const asm = files(/\/(uno|pic|pic24-asm)\/[^/]+\.(asm|s)$/);
  assert.ok(asm.length >= 10, String(asm.length));
  for (const f of asm) {
    const text = fs.readFileSync(f, 'utf8'), avr = /\/uno\//.test(f);
    const ref = Object.keys((avr ? avrAssemble(text, { file: f }) : assembleProgram(text, { file: f })).labels).sort();
    const mine = symbolsOf(text, avr ? 'asm-avr' : 'asm-pic24').filter((x) => x.kind === 'label').map((x) => x.name).sort();
    assert.deepEqual(mine, ref, f);
  }
});

test('Python: def, class, its methods, globals (each of a tuple); not an indented assignment; none for another language', () => {
  assert.deepEqual(s('from machine import Pin\nLEDS = []\na, b = 1, 2\nclass Light:\n    def on(self):\n        x = 1\nasync def main():\n    pass\nif a == 1:\n    pass\n', 'python'),
    ['LEDS:variable:2:1', 'a:variable:3:1', 'b:variable:3:4', 'Light:class:4:7', 'on:method:5:9', 'main:function:7:11']);
  assert.equal(hasSymbols('python'), true);
  assert.equal(hasSymbols('vhdl'), false);
  assert.deepEqual(symbolsOf('entity a is end;', 'vhdl'), []);
});
