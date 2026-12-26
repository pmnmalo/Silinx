// @silinx/mips-gcc's #pragma config (#11103, packages/silinx-mips-gcc/src/config.js), which the build reads itself: the settings' bits none
// over another, the data sheet's values; the pragmas of a preprocessed source, by its line markers; the words, as silinx-pic24's PIC32 takes
// them (the starter's clock, the PLL's); the errors, exact; the source with those lines blank, so that the compiler has nothing to warn of.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Pic32Mcu, writeHex, device } from '../packages/silinx-pic24/src/pic32/index.js';
import { CONFIG, configPragmas, configWords, withoutConfig, configOptions } from '../packages/silinx-mips-gcc/src/config.js';
import { MEMORY } from '../packages/silinx-mips-gcc/build/mx360.mjs';

const ERASED = { DEVCFG0: 0x7fffffff, DEVCFG1: 0xffffffff, DEVCFG2: 0xffffffff, DEVCFG3: 0xffffffff };
const words = (...texts) => configWords(texts.map((text, i) => ({ file: 'main.c', line: i + 1, text })));
/** The emulator with a program of no code and these words. */
const chip = (w) => new Pic32Mcu(writeHex({ [device.PIC32MX360F512L.config.DEVCFG3]: ['DEVCFG3', 'DEVCFG2', 'DEVCFG1', 'DEVCFG0'].flatMap((n) => [0, 8, 16, 24].map((s) => (w[n] >>> s) & 255)) }));

test('#11103 the settings: none over another, their values within their bits; the bits no setting has are 1, but DEVCFG0\'s bit 31', () => {
  assert.deepEqual(Object.keys(CONFIG), ['DEVCFG0', 'DEVCFG1', 'DEVCFG2', 'DEVCFG3']);
  const all = [];
  for (const [word, [erased, settings]] of Object.entries(CONFIG)) {
    assert.equal(erased, ERASED[word]);
    let used = 0;
    for (const [name, bit, width, values] of settings) {
      const mask = (2 ** width - 1) * 2 ** bit;
      assert.ok(bit + width <= 32 && !(used & mask), `${word}.${name}`);
      used |= mask;
      all.push(name);
      for (const [v, n] of Object.entries(values)) assert.ok(Number.isInteger(n) && n >= 0 && n < 2 ** width, `${name} = ${v}`);
      assert.equal(new Set(Object.values(values)).size, Object.keys(values).length, name);
    }
  }
  assert.equal(new Set(all).size, 18);
  // (the sheet's own lines, registers 26-1 to 26-3)
  const v = (word, name) => CONFIG[word][1].find(([n]) => n === name)[3];
  assert.deepEqual([v('DEVCFG0', 'PWP').OFF, v('DEVCFG0', 'PWP').PWP4K, v('DEVCFG0', 'PWP').PWP64K, v('DEVCFG0', 'PWP').PWP512K], [0b11111111, 0b11111110, 0b11101111, 0b01111111]);
  assert.deepEqual([v('DEVCFG1', 'WDTPS').PS1, v('DEVCFG1', 'WDTPS').PS1024, v('DEVCFG1', 'WDTPS').PS1048576], [0, 0b01010, 0b10100]);
  assert.deepEqual([v('DEVCFG2', 'FPLLMUL').MUL_24, v('DEVCFG2', 'FPLLIDIV').DIV_12, v('DEVCFG2', 'FPLLODIV').DIV_256, v('DEVCFG1', 'FPBDIV').DIV_8], [7, 7, 7, 3]);
});

test('#11103 the pragmas of a preprocessed source: their files and lines by its line markers, a header\'s too', () => {
  const text = ['# 0 "main.c"', '# 1 "main.c"', '# 1 "board.h" 1', '', '#pragma config FWDTEN = OFF', '# 2 "main.c" 2', '#pragma config FNOSC = FRC, FPBDIV = DIV_1', '#pragma once_more config', 'int x;',
    '# 40 "dir\\\\a \\"b\\".c"', '  #  pragma   config IESO=OFF  '].join('\n');
  assert.deepEqual(configPragmas(text), [{ file: 'board.h', line: 2, text: 'FWDTEN = OFF' }, { file: 'main.c', line: 2, text: 'FNOSC = FRC, FPBDIV = DIV_1' }, { file: 'dir\\a "b".c', line: 40, text: 'IESO=OFF' }]);
  assert.deepEqual(configPragmas('int x;\r\n#pragma config CP = OFF\r\n', 'a.c'), [{ file: 'a.c', line: 2, text: 'CP = OFF' }]);
  assert.deepEqual(configPragmas('int main(void) { return 0; }\n'), []);
});

test('#11103 the words: none set, the starter\'s, the PLL\'s 80 MHz, as the emulator takes them; the linker\'s options', () => {
  assert.deepEqual(configWords([]), { words: ERASED, log: '' });
  const starter = words('FNOSC = FRC', 'FPBDIV = DIV_1', 'FWDTEN = OFF');
  assert.deepEqual(starter, { words: { ...ERASED, DEVCFG1: 0xff7fcff8 }, log: '' });
  assert.deepEqual([chip(starter.words).clock.hz, chip(starter.words).clock.pb], [8e6, 1]);
  const pll = words('FPLLIDIV = DIV_2, FPLLMUL = MUL_20, FPLLODIV = DIV_1, FNOSC = PRIPLL, POSCMOD = XT, FPBDIV = DIV_2, FWDTEN = OFF, USERID = 0x1234');
  assert.deepEqual(pll, { words: { DEVCFG0: 0x7fffffff, DEVCFG1: 0xff7fddfb, DEVCFG2: 0xfff8ffd9, DEVCFG3: 0xffff1234 }, log: '' });
  assert.deepEqual([chip(pll.words).clock.hz, chip(pll.words).clock.pb], [80e6, 2]);
  assert.deepEqual(words('DEBUG = ON', 'ICESEL = ICS_PGx1', 'PWP = PWP4K', 'BWP = ON', 'CP = ON').words.DEVCFG0, 0x6effeff6);
  assert.deepEqual(configOptions(pll.words), ['--defsym=__DEVCFG0=0x7fffffff', '--defsym=__DEVCFG1=0xff7fddfb', '--defsym=__DEVCFG2=0xfff8ffd9', '--defsym=__DEVCFG3=0xffff1234']);
  assert.equal(MEMORY.config.size, 16);
});

test('#11103 the errors: a setting and a value that are not the chip\'s, one that is no assignment, two values for one; a header\'s said once', () => {
  const log = (...t) => words(...t).log.split('\n');
  assert.deepEqual(log('FNOSC = FAST'), ['main.c:1: error: #pragma config: \'FAST\' is no value of FNOSC (FRC, FRCPLL, PRI, PRIPLL, SOSC, LPRC, FRCDIV16, FRCDIV)']);
  // (one the PIC32MX4XX alone has)
  assert.deepEqual(log('UPLLEN = OFF'), ['main.c:1: error: #pragma config: this chip has no setting \'UPLLEN\' (DEBUG, ICESEL, PWP, BWP, CP, FNOSC, FSOSCEN, IESO, POSCMOD, OSCIOFNC, FPBDIV, FCKSM, WDTPS, FWDTEN, FPLLIDIV, FPLLMUL, FPLLODIV, USERID)']);
  assert.deepEqual(log('PWP = PWP5K'), ['main.c:1: error: #pragma config: \'PWP5K\' is no value of PWP (OFF, PWP4K, PWP8K, …, PWP512K)']);
  assert.deepEqual(log('USERID = 65536', 'USERID = ON', 'USERID = 0b11u'), ['main.c:1: error: #pragma config: \'65536\' is no value of USERID (a number from 0 to 65535)', 'main.c:2: error: #pragma config: \'ON\' is no value of USERID (a number from 0 to 65535)']);
  assert.deepEqual(log('FWDTEN', 'IESO = ON,'), ['main.c:1: error: #pragma config takes SETTING = VALUE, not \'FWDTEN\'', 'main.c:2: error: #pragma config takes SETTING = VALUE, not \'\'']);
  assert.deepEqual(log('FWDTEN = OFF', 'FWDTEN = OFF', 'FWDTEN = ON'), ['main.c:3: error: #pragma config: FWDTEN is OFF at main.c:1 already']);
  // names of every object are no values: toString, constructor
  assert.deepEqual(log('FWDTEN = toString'), ['main.c:1: error: #pragma config: \'toString\' is no value of FWDTEN (OFF, ON)']);
  const header = { file: 'board.h', line: 3, text: 'FOO = 1' };
  assert.equal(configWords([header, header]).log.split('\n').length, 1);
});

test('#11103 the source for the compiler: its #pragma config lines blank, every other line and column where it was', () => {
  const same = (a, b) => { assert.equal(b.length, a.length); assert.deepEqual([...b.matchAll(/\n/g)].map((m) => m.index), [...a.matchAll(/\n/g)].map((m) => m.index)); };
  for (const [source, want] of [
    ['#pragma config FNOSC = FRC\nint x;\n', '                          \nint x;\n'],
    ['  #  pragma  config A = B /* why\n and more */ int x;\n', '                          /* why\n and more */ int x;\n'],
    ['#pragma config A = B, \\\n  C = D // the two\r\nint x;', '                       \n        // the two\r\nint x;'],
    ['#pragma once\n#pragma configure\n#pragma GCC config\n', null],
    ['/*\n#pragma config A = B\n*/\n// \\\n#pragma config A = B\nchar *s = "\\\n#pragma config A = B";\n', null],
    ['int a; /* never ended\n#pragma config A = B\n', null],
    ['char c = \'"\';\n#pragma config A = B\nchar d = \'"\';\n', 'char c = \'"\';\n                    \nchar d = \'"\';\n'],
  ]) {
    const got = withoutConfig(source);
    assert.equal(got, want ?? source);
    same(source, got);
  }
});
