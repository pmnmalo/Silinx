// The PIC18's Intel HEX and its configuration registers (#5506, packages/silinx-pic24/src/pic18/hex.js, config.js): byte
// addresses, the ID locations, the configuration bytes and the data EEPROM past the program memory (DS39576C), the
// configuration's bits (DS39564C section 19.1); the exact warnings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHex, writeHex, wordBytes, readConfig, DEFAULT_CONFIG, Pic18Cpu } from '../packages/silinx-pic24/src/pic18/index.js';

const NO_CONFIG = 'no configuration bytes (0x300000) in the .hex: the unprogrammed ones are used (the RC oscillator, the watchdog on, RB5 kept for low-voltage programming)';

test('#5506 a .hex by hand: MOVLW 0x5A, BRA to itself, CONFIG1H 0x22 (HS) and CONFIG2H 0x0E at 0x300001; it runs', () => {
  const h = parseHex(':040000005A0EFFD7BE\n:020000040030CA\n:03000100220F0EBD\n:00000001FF\n');
  assert.deepEqual([h.program[0], h.program[1], h.program[2], h.program.length, h.bytes, h.warnings], [0x0e5a, 0xd7ff, 0xffff, 0x4000, 4, []]);
  assert.deepEqual([...h.config], [0, 0x22, 0x0f, 0x0e, ...DEFAULT_CONFIG.slice(4)]);
  const cpu = new Pic18Cpu(h.program, { config: h.config, ids: h.ids });
  cpu.run(10);
  assert.deepEqual([cpu.w, cpu.pc, cpu.config.oscillator, cpu.config.watchdog, cpu.log], [0x5a, 2, 'HS', false, []]);
});

test('#5506 the ID locations and the data EEPROM; a round trip, across 64 KiB too; what is missing or outside, said', () => {
  const words = Array.from({ length: 21 }, (_, i) => (i * 0x1235) & 0xffff);
  const h = parseHex(writeHex({ 0x7fd0: wordBytes(words), 0x200000: [1, 2, 3, 4, 5, 6, 7, 8], 0x300000: [0, 0x21], 0xf00000: [0x41, 0x42], 0xf000ff: [0x43] }));
  assert.deepEqual([...h.program.subarray(0x3fe8, 0x3fe8 + 21)], words);
  assert.deepEqual([[...h.ids], h.config[1], h.eeprom[0], h.eeprom[1], h.eeprom[2], h.eeprom[255], h.bytes, h.warnings], [[1, 2, 3, 4, 5, 6, 7, 8], 0x21, 0x41, 0x42, 0xff, 0x43, 42, []]);
  assert.deepEqual(parseHex(writeHex({ 0: [0] })).warnings, [NO_CONFIG]);
  assert.deepEqual(parseHex(writeHex({ 0x7fff: [1, 2, 3], 0x300000: [0], 0xf00100: [0] })).warnings, ['3 byte(s) outside the PIC18F452\'s memories ignored']);
  assert.equal(writeHex({ 0xfffe: [1, 2, 3] }), ':02FFFE000102FE\n:020000040001F9\n:0100000003FC\n:00000001FF\n');
});

test('#5506 a malformed .hex is refused by its line, as the other families\'', () => {
  assert.throws(() => parseHex(':0200000000283F\n:00000001FF\n'), /line 1: a wrong checksum/);
  assert.throws(() => parseHex(':020000000028D6\n'), /no end-of-file record/);
});

test('#5506 the configuration: unprogrammed, each oscillator, and each bit alone (section 19.1)', () => {
  const open = [false, false, false, false];
  const { bytes, ...plain } = readConfig();
  assert.deepEqual([...bytes], [...DEFAULT_CONFIG]);
  assert.deepEqual(plain, {
    oscillator: 'RC', pll: false, ra6: true, oscillatorSwitch: false, powerUpTimer: false, brownOut: true, brownOutVolts: 2.5,
    watchdog: true, watchdogPostscaler: 128, ccp2Pin: 'RC1', stackReset: true, lowVoltageProgramming: true, debugger: false,
    codeProtected: open, bootCodeProtected: false, dataProtected: false, writeProtected: open, configWriteProtected: false,
    bootWriteProtected: false, dataWriteProtected: false, tableReadProtected: open, bootTableReadProtected: false,
  });
  const osc = [0, 1, 2, 3, 4, 5, 6, 7].map((f) => { const c = readConfig([0, 0x20 | f]); return `${c.oscillator}${c.pll ? '+pll' : ''}${c.ra6 ? '+ra6' : ''}`; });
  assert.deepEqual(osc, ['LP', 'XT', 'HS', 'RC', 'EC', 'EC+ra6', 'HS+pll', 'RC+ra6']);
  const one = (n) => open.map((_, i) => i === n);
  const change = [[1, 5, 'oscillatorSwitch', true], [2, 0, 'powerUpTimer', true], [2, 1, 'brownOut', false], [3, 0, 'watchdog', false], [5, 0, 'ccp2Pin', 'RB3'],
    [6, 0, 'stackReset', false], [6, 2, 'lowVoltageProgramming', false], [6, 7, 'debugger', true], [9, 6, 'bootCodeProtected', true], [9, 7, 'dataProtected', true],
    [11, 5, 'configWriteProtected', true], [11, 6, 'bootWriteProtected', true], [11, 7, 'dataWriteProtected', true], [13, 6, 'bootTableReadProtected', true],
    ...open.flatMap((_, n) => [[8, n, 'codeProtected', one(n)], [10, n, 'writeProtected', one(n)], [12, n, 'tableReadProtected', one(n)]])];
  for (const [byte, bit, name, v] of change) {
    const b = DEFAULT_CONFIG.slice();
    b[byte] &= ~(1 << bit);
    const { bytes: _, ...got } = readConfig(b);
    assert.deepEqual(got, { ...plain, [name]: v }, name);
  }
  assert.deepEqual([0, 1, 2, 3].map((v) => readConfig([, , 3 | (v << 2)]).brownOutVolts), [4.5, 4.2, 2.7, 2.5]);
  assert.deepEqual([0, 3, 7].map((v) => readConfig([, , , 1 | (v << 1)]).watchdogPostscaler), [1, 8, 128]);
});
