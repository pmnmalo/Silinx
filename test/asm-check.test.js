// An assembly program's check (#6465, core/asm-check.js): which assembly a file is (an AVR's .asm, a PIC24's .s or .asm);
// every example's program checked clean, as Compile Firmware builds it; an error and a warning of each assembler, by line,
// their column the statement's, the same messages as Compile Firmware's (core/avr-compile.js assembleNode,
// core/pic24-asm-device.js assemblePic24Node, the independent reference).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { asmOf, asmName, checkAsm } from '../core/asm-check.js';
import { assembleNode } from '../core/avr-compile.js';
import { assemblePic24Node } from '../core/pic24-asm-device.js';
import { avrMessage } from '../core/avr-asm.js';

const ROOT = path.resolve(import.meta.dirname, '..');

test('asmOf: an AVR\'s .asm, a PIC24\'s .s and .asm; an Arduino\'s .S, another processor\'s or none\'s, another file: none', () => {
  assert.equal(asmOf('uno/blink.asm', 'avr'), 'avr');
  assert.equal(asmOf('uno/BLINK.ASM', 'avr'), 'avr');
  assert.equal(asmOf('uno/isr.S', 'avr'), null);
  assert.equal(asmOf('uno/old.s', 'avr'), null);
  assert.equal(asmOf('pic/blink.s', 'pic24'), 'pic24');
  assert.equal(asmOf('pic/blink.asm', 'pic24'), 'pic24');
  assert.equal(asmOf('pic/main.c', 'pic24'), null);
  assert.equal(asmOf('ps/start.S', 'ps'), null);
  assert.equal(asmOf('src/a.asm', null), null);
  assert.equal(asmOf(undefined, 'avr'), null);
  assert.equal(asmName('avr'), 'AVR assembly');
  assert.equal(asmName('pic24'), 'PIC24 assembly');
});

// (the examples' assembly programs: the AVR's; the PIC24 examples' programs are in C since #7898, their assembly kept as
// the tests' programs, test/fixtures/pic24-asm/, checked here as Compile Firmware builds them, #7972)
const AVR_EXAMPLES = ['i2c-avr/uno/i2c.asm', 'regs-avr/uno/regs.asm', 'spi-avr/uno/spi.asm', 'uart-avr/uno/hello.asm'];
const PIC24_PROGRAMS = ['blinky.asm', 'clock.asm', 'lcd_uart.asm', 'lock.asm', 'stopwatch.asm', 'traffic.asm'];

test('every example\'s assembly program checked clean (no error, no warning), as Compile Firmware builds it; the PIC24\'s kept as the tests\' programs too', () => {
  const found = [];
  for (const ex of fs.readdirSync(path.join(ROOT, 'examples'))) {
    for (const dir of ['uno', 'pic']) {
      const d = path.join(ROOT, 'examples', ex, dir);
      if (!fs.existsSync(d)) continue;
      for (const f of fs.readdirSync(d).filter((x) => /\.(asm|s)$/.test(x))) {
        const kind = dir === 'uno' ? 'avr' : 'pic24', rel = `${dir}/${f}`;
        found.push(`${ex}/${rel}`);
        assert.deepEqual(checkAsm(fs.readFileSync(path.join(d, f), 'utf8'), rel, kind), [], `${ex}/${rel}`);
      }
    }
  }
  assert.deepEqual(found.sort(), AVR_EXAMPLES);
  const fixtures = path.join(ROOT, 'test/fixtures/pic24-asm');
  assert.deepEqual(fs.readdirSync(fixtures).sort(), PIC24_PROGRAMS);
  for (const f of PIC24_PROGRAMS) assert.deepEqual(checkAsm(fs.readFileSync(path.join(fixtures, f), 'utf8'), `pic/${f}`, 'pic24'), [], f);
});

test('an AVR\'s errors and warning: by line, the statement\'s column, Compile Firmware\'s messages; CRLF; an empty file', async () => {
  const src = '.include "m328Pdef.inc"\r\nreset:\r\n  ldi r16, 0x20\r\n  rjmp nowhere\r\n    ldi r33, 1\r\n  .db 1, 2, 3\r\n';
  const d = checkAsm(src, 'uno/blink.asm', 'avr');
  assert.deepEqual(d, [
    { file: 'uno/blink.asm', line: 4, col: 3, message: 'unknown name: nowhere', severity: 'error' },
    { file: 'uno/blink.asm', line: 5, col: 5, message: 'not a register: r33', severity: 'error' },
    { file: 'uno/blink.asm', line: 6, col: 3, message: '.db with an odd number of bytes (3): a 0 byte is added to fill its last word', severity: 'warning' },
  ]);
  // (Compile Firmware's lines: the same messages)
  const built = (await assembleNode({ id: 'uno', board: 'arduino-uno' }, { main: 'uno/blink.asm', hex: 'uno/blink.hex' }, src)).lines;
  assert.deepEqual(built.filter((l) => /^(ERROR|WARNING)/.test(l)), d.map((x) => `${x.severity === 'error' ? 'ERROR' : 'WARNING'}: ${avrMessage(x)}`));
  assert.deepEqual(checkAsm('', 'uno/e.asm', 'avr'), []);
  assert.deepEqual(checkAsm(undefined, 'uno/e.asm', 'avr'), []);
});

test('a PIC24\'s errors and warning: by line, the statement\'s column, Compile Firmware\'s messages (but its watchdog\'s)', () => {
  const src = '    .global __reset\n__reset:\n    mov #0x8030, W0\n    frob W1\nloop: bra nowhere\n';
  const d = checkAsm(src, 'pic/blink.s', 'pic24');
  assert.deepEqual(d.map((x) => [x.line, x.col, x.severity]), [[4, 5, 'error'], [5, 1, 'error']]);
  assert.match(d[0].message, /^no instruction FROB/);
  assert.match(d[1].message, /unknown symbol: nowhere/);
  const built = assemblePic24Node({ id: 'pic' }, { main: 'pic/blink.s', hex: 'pic/blink.hex' }, src).lines;
  assert.deepEqual(built.filter((l) => /^ERROR/.test(l)), d.map((x) => `ERROR: pic/blink.s:${x.line}: ${x.message}`));
  // (a warning: __reset not .global, as xc16-as's linker would not see it)
  const w = checkAsm('__reset:\n    bra __reset\n', 'pic/w.s', 'pic24');
  assert.deepEqual(w, [{ file: 'pic/w.s', line: 1, col: 1, message: '__reset is not .global: XC16\'s linker would not see the entry', severity: 'warning' }]);
});
