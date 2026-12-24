// The PIC16F88 as a chip of the mid-range core and as a device (#10068, packages/silinx-pic24/src/pic16): its memories, its
// registers, its two configuration words, its .hex, its pins (ANSEL, CCPMX, RA4), its A/D converter's references, its
// comparators, its internal oscillator (clock.js), its watchdog (WDTCON), what it does not emulate; C compiled for it. From its
// data sheet (DS30487D). The exact warnings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { words, texts } from './pic24-pic16-lib.mjs';
import { errorsOf, ran, built } from './pic24-pic16-cc-lib.mjs';
import { Pic16Mcu, Pic16Node, parseHex, writeHex, readConfig, device } from '../packages/silinx-pic24/src/pic16/index.js';

const { PIC16F88, PIC16F628A } = device, R = PIC16F88.names;
const S = 1e12, MS = 1e9, US = 1e6;
// INTRC with RA6 and RA7 ports, no watchdog, no LVP, RA5 an input; a crystal (HS) from it
const INT = 0x3f58 & ~0x02 & ~0x01 & ~0x80, HS = (INT & ~0x13) | 2;
const mcuOf = (lines = [], more = {}) => new Pic16Mcu({ device: PIC16F88, program: words([...lines, ['GOTO', lines.length]]), config: INT, ...more });
const wr = (mcu, regs) => { for (const [n, v] of Object.entries(regs)) mcu.cpu.wr(R[n], v); };

test('#10068 the PIC16F88\'s memories (table 1-1, figure 2-3): 4K words, 368 bytes of RAM, 256 of EEPROM; the registers of each bank', () => {
  const { map, sfrs, flashWords, eepromBytes } = PIC16F88;
  assert.deepEqual([flashWords, new Set([...map].filter((a) => a >= 0 && !sfrs.includes(a))).size, eepromBytes], [4096, 368, 256]);
  for (const a of [0x00, 0x07, 0x08, 0x09, 0x1b, 0x1c, 0x1d, 0x87, 0x89, 0x91, 0x95, 0x97, 0x9a, 0x107, 0x109, 0x185, 0x187, 0x18e, 0x18f]) assert.equal(map[a], -1, a.toString(16));
  for (const [a, b] of [[0x101, 0x01], [0x105, 0x105], [0x106, 0x06], [0x181, 0x81], [0x186, 0x86], [0x18b, 0x0b], [0x110, 0x110], [0x16f, 0x16f], [0x190, 0x190], [0x1f0, 0x70], [0xff, 0x7f]]) assert.equal(map[a], b, a.toString(16));
});

test('#10068 table 15-4: every register after a power-on and after another reset; every bit written, the read-only ones stay', () => {
  // [address, after a power-on, after another reset, its writable bits]: x unknown (0 here), u unchanged, - missing (0)
  const X = 'xxxxxxxx', U = 'uuuuuuuu', O = '00000000', I = '11111111';
  const TABLE = { TMR0: [0x01, X, U, 0xff], FSR: [0x04, X, U, 0xff], PORTA: [0x05, 'xxx00000', 'uuu00000', 0xff], PORTB: [0x06, '00xxxxxx', '00uuuuuu', 0xff], PCLATH: [0x0a, '---00000', '---00000', 0x1f],
    INTCON: [0x0b, '0000000x', '0000000u', 0xff], PIR1: [0x0c, '-0000000', '-0000000', 0x4f], PIR2: [0x0d, '00-0----', '00-0----', 0xd0], TMR1L: [0x0e, X, U, 0xff], TMR1H: [0x0f, X, U, 0xff],
    T1CON: [0x10, '-0000000', '-uuuuuuu', 0x3f], TMR2: [0x11, O, O, 0xff], T2CON: [0x12, '-0000000', '-0000000', 0x7f], SSPBUF: [0x13, X, U, 0xff], SSPCON: [0x14, O, O, 0xff],
    CCPR1L: [0x15, X, U, 0xff], CCPR1H: [0x16, X, U, 0xff], CCP1CON: [0x17, '--000000', '--000000', 0x3f], RCSTA: [0x18, '0000000x', '0000000x', 0xf8], TXREG: [0x19, O, O, 0xff], RCREG: [0x1a, O, O, 0],
    ADRESH: [0x1e, X, U, 0xff], ADCON0: [0x1f, '000000-0', '000000-0', 0xfd], OPTION_REG: [0x81, I, I, 0xff], TRISA: [0x85, I, I, 0xdf], TRISB: [0x86, I, I, 0xff], PIE1: [0x8c, '-0000000', '-0000000', 0x7f],
    PIE2: [0x8d, '00-0----', '00-0----', 0xd0], OSCCON: [0x8f, '-0000000', '-0000000', 0x73], OSCTUNE: [0x90, '--000000', '--000000', 0x3f], PR2: [0x92, I, I, 0xff], SSPADD: [0x93, O, O, 0xff],
    SSPSTAT: [0x94, O, O, 0xc0], TXSTA: [0x98, '0000-010', '0000-010', 0xf5], SPBRG: [0x99, O, O, 0xff], ANSEL: [0x9b, '-1111111', '-1111111', 0x7f], CMCON: [0x9c, '00000111', '00000111', 0x3f],
    CVRCON: [0x9d, '000-0000', '000-0000', 0xef], ADRESL: [0x9e, X, U, 0xff], ADCON1: [0x9f, '0000----', '0000----', 0xf0], WDTCON: [0x105, '---01000', '---01000', 0x1f], EEDATA: [0x10c, X, U, 0xff],
    EEADR: [0x10d, X, U, 0xff], EEDATH: [0x10e, '--xxxxxx', '--uuuuuu', 0x3f], EEADRH: [0x10f, '----xxxx', '----uuuu', 0x0f], EECON1: [0x18c, 'x--xx000', 'u--xu000', 0x9f] };
  const { names, por, kept, writable } = PIC16F88;
  assert.deepEqual([...Object.keys(TABLE), 'STATUS', 'PCON', 'PCL', 'EECON2'].sort(), Object.keys(names).sort());
  const bits = (s, one) => [...s].reduce((v, b) => (v << 1) | (one.includes(b) ? 1 : 0), 0);
  for (const [n, [a, cold, warm, w]] of Object.entries(TABLE)) {
    assert.deepEqual([names[n], por[a], kept[a], writable[a]], [a, bits(cold, '1'), bits(warm, 'u'), w], n);
    assert.equal(bits(warm, '1') & ~kept[a], por[a] & ~kept[a], n);
  }
  assert.deepEqual([names.PCON, por[names.PCON], writable[names.PCON]], [0x8e, 0x01, 0x03]);
});

test('#10068 the configuration words (registers 15-1 and 15-2) and their places in the .hex; the second one of another chip is outside it', () => {
  const read = (w, w2) => readConfig(w, PIC16F88, w2), erased = read(0x3fff);
  assert.deepEqual(erased, { word: 0x3fff, oscillator: 'RC', clockOut: true, masterClear: true, watchdog: true, powerUpTimer: false, brownOut: true, lowVoltageProgramming: true, dataProtected: false,
    writeProtected: 0, debugger: false, codeProtected: false, ccpOther: false, second: 0x3fff, twoSpeed: true, failSafe: true });
  for (const [bit, name, v] of [[2, 'watchdog', false], [3, 'powerUpTimer', true], [5, 'masterClear', false], [6, 'brownOut', false], [7, 'lowVoltageProgramming', false], [8, 'dataProtected', true], [11, 'debugger', true],
    [12, 'ccpOther', true], [13, 'codeProtected', true]]) assert.deepEqual(read(0x3fff & ~(1 << bit)), { ...erased, word: 0x3fff & ~(1 << bit), [name]: v }, name);
  assert.deepEqual([3, 2, 1, 0].map((b) => read((0x3fff & ~0x600) | (b << 9)).writeProtected), [0, 0x100, 0x800, 0x1000]);
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map((f) => { const c = read((0x3fff & ~0x13) | ((f & 4) << 2) | (f & 3)); return `${c.oscillator}${c.clockOut ? ' out' : ''}`; }),
    ['LP', 'XT', 'HS', 'EC', 'INTOSC', 'INTOSC out', 'RC', 'RC out']);
  assert.deepEqual([0x3ffd, 0x3ffe].map((w) => { const c = read(0x3fff, w); return [c.twoSpeed, c.failSafe]; }), [[false, true], [true, false]]);
  const hex = writeHex({ 0: [1, 2], 0x2007: [INT, 0x3ffc], 0x2100: [7] }), h = parseHex(hex, PIC16F88);
  assert.deepEqual([h.config, h.config2, h.eeprom[0], h.warnings], [INT, 0x3ffc, 7, []]);
  assert.equal(new Pic16Node({ device: PIC16F88, hex }).mcu.cpu.config.failSafe, false);
  assert.deepEqual([parseHex(writeHex({ 0x2007: [INT] }), PIC16F88).config2, parseHex(hex, PIC16F628A).warnings], [0x3fff, ['1 word(s) outside the PIC16F628A\'s memories ignored']]);
});

test('#10068 its pins: ANSEL\'s analog ones read 0 whatever is on them, and do not count or interrupt; RA4 a full output', () => {
  const PINS = ['RA0', 'RA1', 'RA2', 'RA3', 'RA4', 'RB6', 'RB7'], mcu = mcuOf(), read = () => mcu.cpu.rd(R.PORTA) | mcu.cpu.rd(R.PORTB) << 8;
  assert.deepEqual(mcu.ports.analogPins, PINS);
  for (const p of PINS) mcu.ports.setInput(p, 1);
  assert.equal(read(), 0, 'after a reset');
  PINS.forEach((p, i) => { wr(mcu, { ANSEL: 0x7f & ~(1 << i) }); assert.equal(read(), 1 << (+p[2] + (p[1] === 'B' ? 8 : 0)), p); });
  wr(mcu, { ANSEL: 0 });
  assert.equal(read(), 0xc01f);
  wr(mcu, { CMCON: 4 });   // (the comparators' mode makes RA0 to RA3 analog too)
  assert.equal(read(), 0xc010);
  // RB6's change interrupt, and Timer0 on RA4: only when they are digital
  const flags = (ansel) => {
    const m = mcuOf();
    wr(m, { ANSEL: ansel, OPTION_REG: 0xe8 }); m.cpu.rd(R.PORTB); wr(m, { INTCON: 0, TMR0: 0 });
    m.runTo(2 * MS);
    for (const v of [1, 0, 1, 0, 1]) { m.ports.setInput('RA4', v); m.ports.setInput('RB6', v); }
    return [m.get('INTCON') & 1, m.cpu.rd(R.TMR0)];
  };
  assert.deepEqual([flags(0), flags(0x30)], [[1, 3], [0, 0]]);
  wr(mcu, { CMCON: 7, TRISA: 0, PORTA: 0x10 });
  for (const p of PINS) mcu.ports.setInput(p, null);
  assert.equal(mcu.ports.driven.get('RA4'), 1);
  assert.deepEqual(texts(mcu.cpu), []);
});

test('#10068 CCP1\'s PWM on RB0, or on RB3 by CCPMX; the USART on RB5 and RB2', () => {
  const driven = (config) => {
    const mcu = mcuOf([], { config }), pins = new Set();
    mcu.ports.onChange((pin, v) => { if (v === 1) pins.add(pin); });
    wr(mcu, { TRISB: 0, PR2: 9, CCPR1L: 5, CCP1CON: 0x0c, T2CON: 0x04 });
    mcu.runTo(20 * MS);
    assert.deepEqual(texts(mcu.cpu), []);
    return [...pins];
  };
  assert.deepEqual([driven(INT), driven(INT & ~0x1000)], [['RB0'], ['RB3']]);
  const mcu = mcuOf([], { config: HS, fosc: 4e6 }), sent = [];
  mcu.ports.onChange((pin, v) => sent.push(`${pin} ${v}`));
  wr(mcu, { SPBRG: 25, TXSTA: 0x24, RCSTA: 0x90, TXREG: 0x0f });
  mcu.runTo(2 * MS);
  assert.deepEqual(sent, ['RB5 1', 'RB5 0', 'RB5 1', 'RB5 0', 'RB5 1']);
  const at = mcu.time;
  mcu.ports.setInput('RB2', 1);
  [0, 1, 1, 0, 0, 0, 1, 0, 1, 1].forEach((v, i) => mcu.scheduleTime(at + i * 104 * US, () => mcu.ports.setInput('RB2', v)));
  mcu.runTo(at + 2 * MS);
  assert.deepEqual([mcu.cpu.rd(R.RCREG), texts(mcu.cpu)], [0xa3, []]);
});

test('#10068 the A/D converter: its seven channels, its references by VCFG (register 12-3)', () => {
  const PINS = ['RA0', 'RA1', 'RA2', 'RA3', 'RA4', 'RB6', 'RB7'];
  const code = (channel, volts, vcfg = 0) => {
    const mcu = mcuOf([], { config: HS, fosc: 4e6 });
    for (const [p, v] of Object.entries(volts)) mcu.adc.setAnalog(p, v);
    wr(mcu, { ADCON1: 0x80 | vcfg << 4, ADCON0: 0x41 | channel << 3 });
    mcu.runTo(30 * US);
    wr(mcu, { ADCON0: 0x45 | channel << 3 });
    mcu.runTo(200 * US);
    assert.deepEqual([mcu.get('ADCON0') & 4, mcu.get('PIR1') & 0x40, texts(mcu.cpu)], [0, 0x40, []]);
    return mcu.get('ADRESH') << 8 | mcu.get('ADRESL');
  };
  const all = Object.fromEntries(PINS.map((p, i) => [p, (i + 1) * 0.5]));
  assert.deepEqual(PINS.map((_, i) => code(i, all)), PINS.map((_, i) => Math.floor((i + 1) * 102.4)));
  assert.deepEqual([0, 1, 2, 3].map((v) => code(0, { RA0: 2, RA2: 1, RA3: 4 }, v)), [409, 256, 512, 341]);
});

test('#10068 the A/D converter\'s channel 7, which the PIC16F88 does not have: said, 0 V converted', () => {
  const mcu = mcuOf([], { config: HS, fosc: 4e6 });
  wr(mcu, { ADCON1: 0x80, ADCON0: 0x79 }); mcu.cpu.mem[R.ADRESL] = 0xff;
  mcu.runTo(30 * US);
  wr(mcu, { ADCON0: 0x7d });
  mcu.runTo(200 * US);
  assert.deepEqual([mcu.get('ADRESL'), mcu.get('ADCON0') & 4, texts(mcu.cpu)], [0, 0, ['warning: the PIC16F88\'s A/D converter has no channel 7: it converts 0 V here']]);
});

test('#10068 the comparators: CMIF in PIR2, C2OUT driven on RA4 both ways, CVRCON\'s reference; CVROE said by its name', () => {
  const mcu = mcuOf();
  mcu.ports.setAnalog('RA0', 1); mcu.ports.setAnalog('RA1', 3); mcu.ports.setAnalog('RA2', 2);
  wr(mcu, { TRISA: 0xe7, CMCON: 6 });
  assert.deepEqual([mcu.get('CMCON') >> 6, mcu.ports.driven.get('RA3'), mcu.ports.driven.get('RA4')], [1, 1, 0]);
  wr(mcu, { PIR2: 0 });
  mcu.cpu.rd(R.CMCON);
  mcu.ports.setAnalog('RA1', 1);
  assert.deepEqual([mcu.get('PIR2'), mcu.ports.driven.get('RA4')], [0x40, 1]);
  wr(mcu, { CMCON: 2, CVRCON: 0xac });   // (12 / 24 of 5 V)
  assert.deepEqual([mcu.comparators.reference, mcu.get('CMCON') >> 6, texts(mcu.cpu)], [2.5, 3, []]);
  wr(mcu, { CVRCON: 0xec });
  assert.deepEqual(texts(mcu.cpu), ['warning: the voltage reference on RA2 (CVRCON\'s CVROE) is not shown outside the device: RA2 has no output']);
});

test('#10068 the internal oscillator: 31.25 kHz after a reset, OSCCON\'s eight frequencies, IOFS 4 ms after it leaves 31.25 kHz; a reset brings it back', () => {
  const mcu = mcuOf();
  assert.deepEqual([mcu.fosc, mcu.get('OSCCON')], [31250, 0x08]);
  wr(mcu, { OSCCON: 0x60 });
  const from = mcu.time;
  assert.deepEqual([mcu.fosc, mcu.get('OSCCON')], [4e6, 0x68]);
  mcu.runTo(from + 3.99 * MS);
  assert.equal(mcu.get('OSCCON'), 0x68);
  mcu.runTo(from + 4.01 * MS);
  assert.equal(mcu.get('OSCCON'), 0x6c);
  [31250, 125e3, 250e3, 500e3, 1e6, 2e6, 4e6, 8e6].forEach((f, i) => { if (i) { wr(mcu, { OSCCON: i << 4 }); assert.deepEqual([mcu.fosc, mcu.get('OSCCON')], [f, i << 4 | 0x0c]); } });
  const cycles = mcu.cpu.cycles, at = mcu.time;
  mcu.runTo(at + MS);
  assert.ok(Math.abs(mcu.cpu.cycles - cycles - 2000) <= 2, '2 million cycles a second at 8 MHz');
  mcu.masterClear();
  assert.deepEqual([mcu.fosc, mcu.get('OSCCON')], [31250, 0x08]);
  assert.deepEqual(texts(mcu.cpu), []);
});

test('#10068 SCS: a crystal\'s device on the internal oscillator and back, 1024 of the crystal\'s periods later (table 4-4); Timer1\'s oscillator and 11 said', () => {
  const mcu = mcuOf([], { config: HS, fosc: 20e6 });
  assert.deepEqual([mcu.fosc, mcu.get('OSCCON')], [20e6, 0x08]);
  wr(mcu, { OSCCON: 0x70 });
  assert.equal(mcu.fosc, 20e6, 'IRCF alone changes nothing');
  wr(mcu, { OSCCON: 0x72 });
  assert.deepEqual([mcu.fosc, mcu.get('OSCCON')], [8e6, 0x72]);
  mcu.runTo(mcu.time + 5 * MS);
  assert.equal(mcu.get('OSCCON'), 0x76);
  wr(mcu, { OSCCON: 0x70 });
  const at = mcu.time;
  mcu.runTo(at + 50 * US);
  assert.deepEqual([mcu.fosc, mcu.get('OSCCON') & 8], [8e6, 0]);
  mcu.runTo(at + 53 * US);
  assert.deepEqual([mcu.fosc, mcu.get('OSCCON')], [20e6, 0x78]);
  // (chosen again before the crystal has started: it stays)
  wr(mcu, { OSCCON: 0x72 }); wr(mcu, { OSCCON: 0x70 }); wr(mcu, { OSCCON: 0x72 });
  mcu.runTo(mcu.time + MS);
  assert.deepEqual([mcu.fosc, texts(mcu.cpu)], [8e6, []]);
  const said = mcuOf([], { config: HS, fosc: 20e6 });
  wr(said, { OSCCON: 1 }); wr(said, { OSCCON: 3 });
  assert.deepEqual([said.fosc, texts(said.cpu)], [20e6, ['warning: OSCCON\'s SCS 01 (Timer1\'s oscillator as the device\'s clock) is not emulated: the clock stays the configuration word\'s',
    'warning: OSCCON\'s SCS 11 is reserved: the clock stays the configuration word\'s']]);
});

test('#10068 the watchdog: 16.38 ms after a reset, WDTCON\'s periods and OPTION_REG\'s postscaler, SWDTEN; asleep it wakes the device', () => {
  const out = (regs, config = INT) => {
    const mcu = mcuOf([], { config });
    let at = null;
    wr(mcu, { OSCCON: 0x70 });
    mcu.cpu.watchdog = ((own) => function () { at ??= mcu.eventTime; own.call(this); })(mcu.cpu.watchdog);
    mcu.watchdog.clear();
    const from = mcu.time;
    wr(mcu, regs);
    mcu.runTo(from + 3 * S);
    return at && +((at - from) / MS).toFixed(1);
  };
  const ON = INT | 4;
  assert.deepEqual([out({ OPTION_REG: 0xf7 }), out({ OPTION_REG: 0xf7 }, ON), out({ OPTION_REG: 0xf7, WDTCON: 0x09 })], [null, 16.4, 16.4]);
  assert.deepEqual([out({ OPTION_REG: 0xf8 }, ON), out({ OPTION_REG: 0xfb }, ON)], [16.4, 131.1]);
  assert.deepEqual([0, 1, 5, 9, 11, 15].map((p) => out({ OPTION_REG: 0xf7, WDTCON: p << 1 }, ON)), [1, 2, 32.8, 524.3, 2097.2, 2097.2]);
  const mcu = mcuOf([['BSF', 3, 6], ['BSF', 5, 0], 0x0063, ['INCF', 0x70, 1]]);   // (bank 2: WDTCON; SLEEP)
  mcu.runTo(2000 * MS);
  assert.deepEqual([mcu.cpu.mem[0x70], mcu.cpu.sleeping], [0, true]);   // (its postscaler 1:128 after a reset: 2.1 s)
  mcu.runTo(2500 * MS);
  assert.deepEqual([mcu.cpu.mem[0x70], mcu.cpu.sleeping, texts(mcu.cpu)], [1, false, []]);
});

test('#10068 not emulated, each said once: the SSP, OSCTUNE, the program memory by EECON1; the data EEPROM is, FREE kept', () => {
  const mcu = mcuOf([], { eeprom: [9, 8] });
  wr(mcu, { SSPCON: 0x36, OSCTUNE: 1, EECON1: 0x81 }); wr(mcu, { SSPCON: 0x36, OSCTUNE: 2 });
  assert.deepEqual(texts(mcu.cpu), ['warning: the SSP (SSPCON\'s SSPEN: SPI, and I2C as a slave) is not emulated: RB1, RB2, RB4 and RB5 stay ports',
    'warning: the internal oscillator\'s tuning (OSCTUNE) is not emulated: it stays at its calibrated frequency',
    'warning: the program memory\'s access (EECON1\'s RD and WR with EEPGD 1) is not emulated: nothing is read or written']);
  wr(mcu, { EEADR: 1, EECON1: 0x11 });
  assert.deepEqual([mcu.get('EEDATA'), mcu.get('EECON1')], [8, 0x10]);
  assert.deepEqual(texts(mcuOf().cpu), []);
});

test('#10068 C for the PIC16F88: its registers and fields, its two configuration words, its clock; a name it has not is an error', () => {
  const CONFIG = '#pragma config FOSC = INTOSCIO, WDTE = OFF, PWRTE = OFF, MCLRE = OFF, BOREN = ON, LVP = OFF, CPD = OFF, WRT = OFF, CCPMX = RB3, CP = OFF\n#pragma config IESO = OFF, FCMEN = OFF\n';
  const chip = 'PIC16F88', XC = '#include <xc.h>\n#define _XTAL_FREQ 8000000\n';
  const { r, node, get, log } = ran(`${XC}${CONFIG}unsigned char a, b, done;
void main(void) {
  OSCCONbits.IRCF = 7;
  while (!OSCCONbits.IOFS) continue;
  ANSEL = 0; TRISB = 0xF7; TRISAbits.TRISA4 = 0; RA4 = 1; a = RA4;
  WDTCONbits.WDTPS = 5; b = WDTCON;
  __delay_ms(1);
  done = 1;
  for (;;);
}`, { chip });
  assert.deepEqual([r.config, r.config2, node.mcu.fosc, get('a'), get('b'), log], [0x2f58, 0x3ffc, 8e6, 1, 10, []]);
  const h = parseHex(r.hex, PIC16F88);
  assert.deepEqual([h.config, h.config2, h.warnings], [0x2f58, 0x3ffc, []]);
  assert.equal(built(`${XC}void main(void) { }`).config2, null);
  assert.deepEqual(errorsOf(`${XC}#pragma config CCPMX = RB1\nvoid main(void) { }`, { chip }), ['3: #pragma config CCPMX = RB1: it takes RB0, RB3, or a number up to 1']);
  assert.deepEqual(errorsOf(`${XC}void main(void) { PORTC = 1; }`, { chip }), ['3: there is no PORTC here: it is not declared']);
  assert.deepEqual(errorsOf(`${XC}#pragma config IESO = OFF\nvoid main(void) { }`, { chip: 'PIC16F628A' }), ['3: #pragma config: the PIC16F628A has no setting IESO: it has FOSC, WDTE, PWRTE, BOREN, LVP, CPD, CP, MCLRE']);
});
