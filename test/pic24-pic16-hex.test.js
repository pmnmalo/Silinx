// The mid-range PIC's Intel HEX and its configuration word (#5506, packages/silinx-pic24/src/pic16/hex.js, config.js):
// two bytes a program word, the ID locations, the configuration word and the data EEPROM past the program memory
// (DS39589C sections 2.1, 4.0), the configuration's bits (DS39582C register 14-1); the exact warnings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHex, writeHex, readConfig, Pic16Cpu, device } from '../packages/silinx-pic24/src/pic16/index.js';

const NO_CONFIG = 'no configuration word (0x2007) in the .hex: the erased one is used (the RC oscillator, the watchdog on, RB3 kept for low-voltage programming)';

test('#5506 a .hex by hand: MOVLW 0x5A, GOTO 1, the configuration word 0x3F3A at the byte address 0x400E; it runs', () => {
  const h = parseHex(':040000005A300128 49\n:02400E003A3F37\n:00000001FF\n'.replace(' ', ''));
  assert.deepEqual([h.program[0], h.program[1], h.program[2], h.words, h.config, h.warnings], [0x305a, 0x2801, 0x3fff, 2, 0x3f3a, []]);
  const cpu = new Pic16Cpu(h.program, { config: h.config });
  cpu.run(10);
  assert.deepEqual([cpu.w, cpu.pc, cpu.config.oscillator, cpu.config.watchdog, cpu.log], [0x5a, 1, 'HS', false, []]);
});

test('#5506 the ID locations and the data EEPROM; a round trip; what is missing or outside, said', () => {
  const words = Array.from({ length: 20 }, (_, i) => (i * 0x123) & 0x3fff);
  const h = parseHex(writeHex({ 0x7f8: words, 0x2000: [1, 2, 3, 4], 0x2007: [0x3ff1], 0x2100: [0x41, 0x42], 0x21ff: [0x43] }));
  assert.deepEqual([...h.program.subarray(0x7f8, 0x7f8 + 20)], words);
  assert.deepEqual([[...h.ids], h.config, h.eeprom[0], h.eeprom[1], h.eeprom[2], h.eeprom[255], h.words, h.warnings], [[1, 2, 3, 4], 0x3ff1, 0x41, 0x42, 0xff, 0x43, 20, []]);
  assert.deepEqual(parseHex(writeHex({ 0: [0] })).warnings, [NO_CONFIG]);
  const other = parseHex(writeHex({ 0: [0xef12], 0x2007: [0x3fff], 0x2010: [0], 0x2200: [0] }));
  assert.deepEqual([other.program[0], other.warnings], [0x2f12, ['1 program word(s) wider than 14 bits: is the .hex another family\'s?', '2 word(s) outside the PIC16F877A\'s memories ignored']]);
});

test('#5506 a malformed .hex is refused by its line, as the PIC24\'s', () => {
  assert.throws(() => parseHex(':0200000000283F\n:00000001FF\n'), /line 1: a wrong checksum/);
  assert.throws(() => parseHex(':02000000002 8D6\n'), /line 1: not an Intel HEX record/);
  assert.throws(() => parseHex(':020000000028D6\n'), /no end-of-file record/);
  assert.throws(() => parseHex(':00000001FF\n:00000001FF\n'), /line 2: a record after the end of file/);
});

test('#5506 the configuration word: erased, and each bit alone (register 14-1)', () => {
  const erased = { word: 0x3fff, oscillator: 'RC', watchdog: true, powerUpTimer: false, brownOut: true, lowVoltageProgramming: true, dataProtected: false, writeProtected: 0, debugger: false, codeProtected: false };
  assert.deepEqual(readConfig(device.ERASED), erased);
  const change = { 2: ['watchdog', false], 3: ['powerUpTimer', true], 6: ['brownOut', false], 7: ['lowVoltageProgramming', false], 8: ['dataProtected', true], 11: ['debugger', true], 13: ['codeProtected', true] };
  for (const [bit, [name, v]] of Object.entries(change)) {
    const word = 0x3fff & ~(1 << bit);
    assert.deepEqual(readConfig(word), { ...erased, word, [name]: v }, name);
  }
  assert.deepEqual([0, 1, 2, 3].map((b) => readConfig(0x3ffc | b).oscillator), ['LP', 'XT', 'HS', 'RC']);
  assert.deepEqual([3, 2, 1, 0].map((b) => readConfig((0x3fff & ~0x600) | (b << 9)).writeProtected), [0, 0x100, 0x800, 0x1000]);
});
