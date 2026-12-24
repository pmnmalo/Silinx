// The PIC16F627A, PIC16F628A and PIC16F648A as chips of the mid-range core (#10068, packages/silinx-pic24/src/pic16's
// device.js, config.js, hex.js, cpu.js): their memories, their registers' places, reset values and read-only bits, their
// configuration word, their .hex, from their data sheet (DS40044G). Their
// peripherals: test/pic24-pic16-f628a-*.test.js. The exact warnings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { op, steps, texts, R } from './pic24-pic16-lib.mjs';
import { Pic16Cpu, parseHex, writeHex, readConfig, device } from '../packages/silinx-pic24/src/pic16/index.js';

const { PIC16F627A, PIC16F628A, PIC16F648A, PIC16F877A } = device;
const CHIPS = [PIC16F627A, PIC16F628A, PIC16F648A];
const cpuOf = (chip, words = [], more = {}) => new Pic16Cpu(words, { device: chip, ...more });

test('#10068 the memories (table 1-1): 1K, 2K and 4K words, 224, 224 and 256 bytes of RAM, 128, 128 and 256 of EEPROM', () => {
  const ram = ({ map, sfrs }) => new Set([...map].filter((a) => a >= 0 && !sfrs.includes(a))).size;
  assert.deepEqual(CHIPS.map((c) => [c.name, c.flashWords, ram(c), c.eepromBytes]),
    [['PIC16F627A', 1024, 224, 128], ['PIC16F628A', 2048, 224, 128], ['PIC16F648A', 4096, 256, 256]]);
  // (table 4-2: bank 2's own bytes, the common ones, bank 3 with those alone)
  assert.deepEqual([0x120, 0x14f, 0x150, 0x16f, 0x170, 0x1ff, 0xf0, 0x1a0, 0x1ef].map((a) => PIC16F628A.map[a]), [0x120, 0x14f, -1, -1, 0x70, 0x7f, 0x70, -1, -1]);
  assert.deepEqual([0x150, 0x16f, 0x1a0].map((a) => PIC16F648A.map[a]), [0x150, 0x16f, -1]);
});

test('#10068 the registers of tables 4-3 to 4-6 at their addresses, their values after a power-on; the other addresses hold nothing', () => {
  const POR = { TMR0: [0x01, 0], PCL: [0x02, 0], STATUS: [0x03, 0x18], FSR: [0x04, 0], PORTA: [0x05, 0], PORTB: [0x06, 0], PCLATH: [0x0a, 0], INTCON: [0x0b, 0], PIR1: [0x0c, 0],
    TMR1L: [0x0e, 0], TMR1H: [0x0f, 0], T1CON: [0x10, 0], TMR2: [0x11, 0], T2CON: [0x12, 0], CCPR1L: [0x15, 0], CCPR1H: [0x16, 0], CCP1CON: [0x17, 0], RCSTA: [0x18, 0], TXREG: [0x19, 0],
    RCREG: [0x1a, 0], CMCON: [0x1f, 0], OPTION_REG: [0x81, 0xff], TRISA: [0x85, 0xff], TRISB: [0x86, 0xff], PIE1: [0x8c, 0], PCON: [0x8e, 0x09], PR2: [0x92, 0xff], TXSTA: [0x98, 0x02],
    SPBRG: [0x99, 0], EEDATA: [0x9a, 0], EEADR: [0x9b, 0], EECON1: [0x9c, 0], EECON2: [0x9d, 0], VRCON: [0x9f, 0] };
  for (const c of CHIPS) {
    const cpu = cpuOf(c);
    assert.deepEqual(Object.fromEntries(Object.entries(c.names).map(([n, a]) => [n, [a, cpu.mem[a]]])), POR, c.name);
    for (const a of [0x00, 0x07, 0x08, 0x09, 0x0d, 0x13, 0x14, 0x1b, 0x1e, 0x87, 0x89, 0x8d, 0x8f, 0x91, 0x93, 0x97, 0x9e, 0x105, 0x107, 0x10c, 0x11f, 0x185, 0x187, 0x18c, 0x19f]) assert.equal(c.map[a], -1, a.toString(16));
    for (const [a, b] of [[0x101, 0x01], [0x106, 0x06], [0x181, 0x81], [0x186, 0x86], [0x183, 0x03], [0x10b, 0x0b]]) assert.equal(c.map[a], b, a.toString(16));
  }
});

test('#10068 every bit written: the read-only and the missing ones stay (PIR1, PIE1, RCSTA, CMCON, PCON, EECON1, VRCON…)', () => {
  const written = (name) => {
    const cpu = cpuOf(PIC16F628A, [op('MOVWF', PIC16F628A.names[name] & 0x7f)]), a = PIC16F628A.names[name];
    cpu.mem[R.STATUS] = (a >> 7) << 5; cpu.mem[a] = 0; cpu.w = 0xff;
    cpu.step();
    return cpu.mem[a];
  };
  assert.deepEqual(Object.fromEntries(['PIR1', 'PIE1', 'RCSTA', 'TXSTA', 'CMCON', 'VRCON', 'PCON', 'EECON1', 'EECON2', 'T1CON', 'T2CON', 'CCP1CON'].map((n) => [n, written(n)])),
    { PIR1: 0xc7, PIE1: 0xf7, RCSTA: 0xf8, TXSTA: 0xf5, CMCON: 0x3f, VRCON: 0xef, PCON: 0x0b, EECON1: 0x0f, EECON2: 0, T1CON: 0x3f, T2CON: 0x7f, CCP1CON: 0x3f });
});

test('#10068 table 14-7: every register after a power-on, and after MCLR, the watchdog or a brown-out, from all ones and from all zeros', () => {
  // [after a power-on, after the other resets]: x unknown (0 here), u unchanged, - missing (0); STATUS and PCON below
  const X = 'xxxx xxxx', U = 'uuuu uuuu', O = '0000 0000', I = '1111 1111';
  const TABLE = { TMR0: [X, U], FSR: [X, U], PORTB: [X, U], PCLATH: ['---0 0000', '---0 0000'], INTCON: ['0000 000x', '0000 000u'], PIR1: ['0000 -000', '0000 -000'],
    TMR1L: [X, U], TMR1H: [X, U], T1CON: ['--00 0000', '--uu uuuu'], TMR2: [O, O], T2CON: ['-000 0000', '-000 0000'], CCPR1L: [X, U], CCPR1H: [X, U],
    CCP1CON: ['--00 0000', '--00 0000'], RCSTA: ['0000 000x', '0000 000x'], TXREG: [O, O], RCREG: [O, O], CMCON: [O, O], OPTION_REG: [I, I], TRISA: [I, I], TRISB: [I, I],
    PIE1: ['0000 -000', '0000 -000'], PR2: [I, I], TXSTA: ['0000 -010', '0000 -010'], SPBRG: [O, O], EEDATA: [X, U], EEADR: [X, U], VRCON: ['000- 0000', '000- 0000'],
    PORTA: ['xxxx 0000', 'xxxu 0000'],          // (RA4 unchanged: table 5-2)
    EECON1: ['---- x000', '---- u000'] };       // (WRERR's q: set by a write the reset cuts, none here)
  const { names } = PIC16F628A;
  assert.deepEqual([...Object.keys(TABLE), 'STATUS', 'PCON', 'PCL', 'EECON2'].sort(), Object.keys(names).sort());
  const value = (bits, was) => bits.replace(' ', '').split('').reduce((v, b, i) => (v << 1) | (b === 'u' ? (was >> (7 - i)) & 1 : b === '1' ? 1 : 0), 0);
  const cpu = cpuOf(PIC16F628A), implemented = (n) => value(TABLE[n][1].replace(/[^- ]/g, '1'), 0);
  for (const [n, [por]] of Object.entries(TABLE)) assert.equal(cpu.mem[names[n]], value(por), n);
  for (const cause of ['MCLR', 'watchdog', 'brown-out']) for (const ones of [0xff, 0]) for (const [n, [por, other]] of Object.entries(TABLE)) {
    // (a brown-out: T1CON cleared, the table's note 6; what is unknown then, 0 here)
    const was = ones & implemented(n), want = cause === 'brown-out' && /x|T1CON/.test(n === 'T1CON' ? n : por) ? value(por) : value(other, was);
    cpu.mem[names[n]] = was;
    cpu.reset(cause);
    assert.equal(cpu.mem[names[n]], want, `${n} after ${cause}, ${was} before`);
  }
});

test('#10068 table 14-6: PCON after each reset, OSCF 1 again (the internal oscillator at 4 MHz); the PIC16F877A\'s as before', () => {
  const after = (chip, cause, pcon) => { const cpu = cpuOf(chip); cpu.mem[R.PCON] = pcon; cpu.reset(cause); return cpu.mem[R.PCON]; };
  for (const p of [0x00, 0x01, 0x02, 0x03, 0x0b]) {
    assert.deepEqual(['MCLR', 'watchdog', 'brown-out'].map((c) => after(PIC16F628A, c, p)), [0x08 | (p & 3), 0x08 | (p & 3), 0x08 | (p & 2)], p.toString(16));
    assert.deepEqual(['MCLR', 'watchdog', 'brown-out'].map((c) => after(PIC16F877A, c, p & 3)), [p & 3, p & 3, p & 2], p.toString(16));
  }
});

test('#10068 the program counter wraps around each chip\'s program memory (section 4.1); the PIC16F877A\'s 8K as before', () => {
  for (const [c, k] of [[PIC16F627A, 0x400], [PIC16F628A, 0x800], [PIC16F648A, 0x1000], [PIC16F877A, 0x2000]]) {
    const cpu = cpuOf(c, [op('MOVLW', 0x5a)]);
    cpu.prog[k - 1] = op('NOP');
    cpu.pc = k - 1;
    steps(cpu, 1);
    assert.equal(cpu.pc, 0, c.name);
    steps(cpu, 1);
    assert.deepEqual([cpu.w, cpu.pc, cpu.prog.length], [0x5a, 1, k], c.name);
  }
  // (a GOTO past the PIC16F627A's 1K: the same word 1K below)
  const cpu = cpuOf(PIC16F627A, [op('GOTO', 0x410)]);
  steps(cpu, 1);
  assert.deepEqual([cpu.pc, texts(cpu)], [0x10, []]);
});

test('#10068 the configuration word (register 14-1): the eight oscillators, each bit alone, bits 12 to 9 read as 0', () => {
  const erased = { word: 0x21ff, oscillator: 'RC', clockOut: true, masterClear: true, watchdog: true, powerUpTimer: false, brownOut: true, lowVoltageProgramming: true, dataProtected: false, writeProtected: 0, debugger: false, codeProtected: false };
  const read = (w) => readConfig(w, PIC16F628A);
  assert.deepEqual(read(0x3fff), erased);
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map((f) => { const c = read((0x3fff & ~0x13) | ((f & 4) << 2) | (f & 3)); return [c.oscillator, c.clockOut]; }),
    [['LP', false], ['XT', false], ['HS', false], ['EC', false], ['INTOSC', false], ['INTOSC', true], ['RC', false], ['RC', true]]);
  for (const [bit, [name, v]] of Object.entries({ 2: ['watchdog', false], 3: ['powerUpTimer', true], 5: ['masterClear', false], 6: ['brownOut', false], 7: ['lowVoltageProgramming', false], 8: ['dataProtected', true], 13: ['codeProtected', true] })) {
    assert.deepEqual(read(0x3fff & ~(1 << bit)), { ...erased, word: 0x21ff & ~(1 << bit), [name]: v }, name);
  }
});

test('#10068 Sleep: a crystal\'s 1024 periods to start again, none with the internal oscillator, an RC or a clock from outside', () => {
  const wake = (config) => {
    const cpu = cpuOf(PIC16F628A, [op('SLEEP'), op('NOP')], { config });
    steps(cpu, 1);
    const at = cpu.cycles;
    cpu.mem[R.INTCON] = 0x10;                                       // (INTE, GIE 0)
    cpu.addClockEvent(() => cpu.setFlag(R.INTCON, 0x02), 100);
    while (cpu.sleeping) cpu.step();
    return cpu.cycles - at;
  };
  const by = (f) => wake((0x3ffb & ~0x13) | ((f & 4) << 2) | (f & 3));   // (the watchdog off)
  const [lp, xt, hs, ec, int, intOut, rc] = [0, 1, 2, 3, 4, 5, 6].map(by);
  assert.deepEqual([xt, hs, intOut, rc], [lp, lp, int, int]);
  assert.deepEqual([ec, lp - int], [int, 256]);
});

test('#10068 a .hex for each chip: its own sizes, what is outside them and a missing configuration word said by its name', () => {
  const text = writeHex({ 0x7ff: [1], 0x2007: [0x3f10], 0x217f: [0x41], 0x2180: [0x42] });
  const of = (c) => { const h = parseHex(text, c); return [h.program.length, h.words, h.eeprom.length, h.warnings]; };
  assert.deepEqual(of(PIC16F627A), [0x400, 0, 128, ['2 word(s) outside the PIC16F627A\'s memories ignored']]);
  assert.deepEqual(of(PIC16F628A), [0x800, 1, 128, ['1 word(s) outside the PIC16F628A\'s memories ignored']]);
  assert.deepEqual(of(PIC16F648A), [0x1000, 1, 256, []]);
  assert.deepEqual(parseHex(writeHex({ 0: [0] }), PIC16F628A).warnings,
    ['no configuration word (0x2007) in the .hex: the erased one is used (the RC oscillator, the watchdog on, RB4 kept for low-voltage programming)']);
});
