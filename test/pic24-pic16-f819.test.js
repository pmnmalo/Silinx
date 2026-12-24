// The PIC16F819 and the PIC16F818 as chips of the mid-range core and as devices (#10068, packages/silinx-pic24/src/pic16): their
// memories and the banks that show another's, their registers, their configuration word, the A/D converter's five channels, CCP1
// on RB2 or RB3, the internal oscillator with no SCS, the watchdog, what is not emulated; C compiled for them. From their data
// sheet (DS39598F). The exact warnings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { words, texts } from './pic24-pic16-lib.mjs';
import { errorsOf, ran } from './pic24-pic16-cc-lib.mjs';
import { Pic16Mcu, readConfig, device } from '../packages/silinx-pic24/src/pic16/index.js';

const { PIC16F818, PIC16F819 } = device, R = PIC16F819.names, MS = 1e9, US = 1e6;
// INTRC with RA6 and RA7 ports, no watchdog, no LVP, RA5 an input; a crystal (HS) from it
const INT = 0x3f58 & ~0x83, HS = (INT & ~0x13) | 2;
const mcuOf = (chip = PIC16F819, more = {}) => new Pic16Mcu({ device: chip, program: words([['GOTO', 0]]), config: INT, ...more });
const wr = (mcu, regs) => { for (const [n, v] of Object.entries(regs)) mcu.cpu.wr(mcu.regs[n], v); };
const rd = (mcu, n) => mcu.cpu.rd(mcu.regs[n]);

test('#10068 figures 2-3 and 2-4: 128 bytes and 256, the banks that show another\'s; the program memory and the EEPROM', () => {
  const size = ({ map, sfrs, flashWords, eepromBytes }) => [flashWords, new Set([...map].filter((a) => a >= 0 && !sfrs.includes(a))).size, eepromBytes];
  assert.deepEqual([size(PIC16F818), size(PIC16F819)], [[1024, 128, 128], [2048, 256, 256]]);
  const at = ({ map }, list) => list.map((a) => map[a]);
  assert.deepEqual(at(PIC16F818, [0xa0, 0xbf, 0xc0, 0xff, 0x120, 0x13f, 0x140, 0x17f, 0x1a0, 0x1bf, 0x1c0, 0x1ff]), [0xa0, 0xbf, 0x40, 0x7f, 0x20, 0x3f, 0x40, 0x7f, 0x20, 0x3f, 0x40, 0x7f]);
  assert.deepEqual(at(PIC16F819, [0xa0, 0xef, 0xf0, 0xff, 0x120, 0x16f, 0x170, 0x17f, 0x1a0, 0x1ef, 0x1f0, 0x1ff]), [0xa0, 0xef, 0x70, 0x7f, 0x120, 0x16f, 0x70, 0x7f, 0x20, 0x6f, 0x70, 0x7f]);
  for (const chip of [PIC16F818, PIC16F819]) {
    assert.deepEqual(at(chip, [0x07, 0x18, 0x1d, 0x91, 0x95, 0x9d, 0x105, 0x110, 0x11f, 0x185, 0x18e, 0x18f, 0x190, 0x19f]), Array(14).fill(-1));
    assert.deepEqual(at(chip, [0x101, 0x106, 0x181, 0x186, 0x10b]), [0x01, 0x06, 0x81, 0x86, 0x0b]);
  }
  // (by a program: 0x5A to 0x1A5 through FSR and IRP, then read at 0x25)
  const mcu = mcuOf(PIC16F818, { program: words([['BSF', 3, 7], ['MOVLW', 0xa5], ['MOVWF', 4], ['MOVLW', 0x5a], ['MOVWF', 0], ['CLRW'], ['MOVF', 0x25, 0], ['GOTO', 7]]) });
  mcu.runTo(20 * MS);
  assert.deepEqual([mcu.cpu.w, mcu.cpu.mem[0x25]], [0x5a, 0x5a]);
});

test('#10068 tables 2-1 and 12-4: every register after a power-on and after another reset, its writable bits; the two chips\' the same', () => {
  const X = 'xxxxxxxx', U = 'uuuuuuuu', O = '00000000', I = '11111111';
  const TABLE = { TMR0: [0x01, X, U, 0xff], FSR: [0x04, X, U, 0xff], PORTA: [0x05, 'xxx00000', 'uuu00000', 0xff], PORTB: [0x06, X, U, 0xff], PCLATH: [0x0a, '---00000', '---00000', 0x1f],
    INTCON: [0x0b, '0000000x', '0000000u', 0xff], PIR1: [0x0c, '-0--0000', '-0--0000', 0x4f], PIR2: [0x0d, '---0----', '---0----', 0x10], TMR1L: [0x0e, X, U, 0xff], TMR1H: [0x0f, X, U, 0xff],
    T1CON: [0x10, '--000000', '--uuuuuu', 0x3f], TMR2: [0x11, O, O, 0xff], T2CON: [0x12, '-0000000', '-0000000', 0x7f], SSPBUF: [0x13, X, U, 0xff], SSPCON: [0x14, O, O, 0xff],
    CCPR1L: [0x15, X, U, 0xff], CCPR1H: [0x16, X, U, 0xff], CCP1CON: [0x17, '--000000', '--000000', 0x3f], ADRESH: [0x1e, X, U, 0xff], ADCON0: [0x1f, '000000-0', '000000-0', 0xfd],
    OPTION_REG: [0x81, I, I, 0xff], TRISA: [0x85, I, I, 0xdf], TRISB: [0x86, I, I, 0xff], PIE1: [0x8c, '-0--0000', '-0--0000', 0x4f], PIE2: [0x8d, '---0----', '---0----', 0x10],
    OSCCON: [0x8f, '-000-0--', '-000-0--', 0x70], OSCTUNE: [0x90, '--000000', '--000000', 0x3f], PR2: [0x92, I, I, 0xff], SSPADD: [0x93, O, O, 0xff], SSPSTAT: [0x94, O, O, 0xc0],
    ADRESL: [0x9e, X, U, 0xff], ADCON1: [0x9f, '00--0000', '00--0000', 0xcf], EEDATA: [0x10c, X, U, 0xff], EEADR: [0x10d, X, U, 0xff], EEDATH: [0x10e, '--xxxxxx', '--uuuuuu', 0x3f],
    EEADRH: [0x10f, '-----xxx', '-----uuu', 0x07], EECON1: [0x18c, 'x--xx000', 'u--xu000', 0x9f] };
  const { names, por, kept, writable } = PIC16F819, bits = (s, one) => [...s].reduce((v, b) => (v << 1) | (one.includes(b) ? 1 : 0), 0);
  assert.deepEqual([...Object.keys(TABLE), 'STATUS', 'PCON', 'PCL', 'EECON2'].sort(), Object.keys(names).sort());
  for (const [n, [a, cold, warm, w]] of Object.entries(TABLE)) assert.deepEqual([names[n], por[a], kept[a], writable[a]], [a, bits(cold, '1'), bits(warm, 'u'), w], n);
  for (const k of ['names', 'por', 'kept', 'sfrs']) assert.deepEqual(PIC16F818[k], PIC16F819[k], k);
});

test('#10068 register 12-1, the configuration word: a bit each, FOSC, what WRT protects on each', () => {
  const read = (w, chip = PIC16F819) => readConfig(w, chip), erased = read(0x3fff);
  assert.deepEqual(erased, { word: 0x3fff, oscillator: 'RC', clockOut: true, masterClear: true, watchdog: true, powerUpTimer: false, brownOut: true, lowVoltageProgramming: true, dataProtected: false,
    writeProtected: 0, debugger: false, codeProtected: false, ccpOther: false });
  for (const [bit, name, v] of [[2, 'watchdog', false], [3, 'powerUpTimer', true], [5, 'masterClear', false], [6, 'brownOut', false], [7, 'lowVoltageProgramming', false], [8, 'dataProtected', true], [11, 'debugger', true],
    [12, 'ccpOther', true], [13, 'codeProtected', true]]) assert.deepEqual(read(0x3fff & ~(1 << bit)), { ...erased, word: 0x3fff & ~(1 << bit), [name]: v }, name);
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map((f) => { const c = read((0x3fff & ~0x13) | ((f & 4) << 2) | (f & 3)); return `${c.oscillator}${c.clockOut ? ' out' : ''}`; }),
    ['LP', 'XT', 'HS', 'EC', 'INTOSC', 'INTOSC out', 'RC', 'RC out']);
  const wrt = (chip) => [3, 2, 1, 0].map((b) => read((0x3fff & ~0x600) | (b << 9), chip).writeProtected);
  assert.deepEqual([wrt(PIC16F819), wrt(PIC16F818)], [[0, 0x200, 0x400, 0x600], [0, 0x200, 0x400, 0x400]]);
});

test('#10068 register 11-2: PCFG\'s analog pins and references; the five channels; one it does not have is said', () => {
  // (AN4 to AN0; V+ and V-: a reference's pin, analog too)
  const ROWS = ['AAAAA', 'A+AAA', 'AAAAA', 'A+AAA', 'DADAA', 'D+DAA', 'DDDDD', 'DDDDD', 'A+-AA', 'AAAAA', 'A+AAA', 'A+-AA', 'A+-AA', 'D+-AA', 'DDDDA', 'D+-DA'];
  const mcu = mcuOf(PIC16F819, { config: HS });
  for (let i = 0; i < 5; i++) mcu.ports.setInput(`RA${i}`, 1);
  ROWS.forEach((row, pcfg) => {
    wr(mcu, { ADCON1: pcfg });
    assert.equal(rd(mcu, 'PORTA') & 0x1f, [...row].reduce((v, x) => v * 2 + (x === 'D' ? 1 : 0), 0), `PCFG ${pcfg}`);
  });
  [2, 2.5, 1, 4, 3].forEach((v, i) => mcu.ports.setAnalog(`RA${i}`, v));
  const convert = (channel, adcon1) => {
    wr(mcu, { ADCON1: adcon1, ADCON0: 0x41 | channel << 3 });
    mcu.runTo(mcu.time + 30 * US);
    wr(mcu, { ADCON0: 0x45 | channel << 3 });
    mcu.runTo(mcu.time + 60 * US);
    return rd(mcu, 'ADCON0') & 4 ? null : rd(mcu, 'ADRESH') << 8 | rd(mcu, 'ADRESL');
  };
  assert.deepEqual([0, 1, 2, 3, 4].map((c) => convert(c, 0x80)), [409, 512, 204, 819, 614]);
  assert.deepEqual([convert(0, 0x81), convert(0, 0x88), texts(mcu.cpu)], [512, 341, []]);
  assert.deepEqual([convert(5, 0x80), texts(mcu.cpu)], [0, ['warning: the PIC16F819\'s A/D converter has no channel 5: it converts 0 V here']]);
});

test('#10068 CCP1\'s PWM on RB2, or on RB3 by CCPMX; RB3 the low-voltage programming\'s; Timer1 on RB6, Timer0 on RA4', () => {
  const driven = (config) => {
    const mcu = mcuOf(PIC16F818, { config }), pins = new Set();
    mcu.ports.onChange((pin, v) => { if (v === 1) pins.add(pin); });
    wr(mcu, { TRISB: 0, PR2: 9, CCPR1L: 5, CCP1CON: 0x0c, T2CON: 0x04 });
    mcu.runTo(20 * MS);
    return [[...pins], texts(mcu.cpu)];
  };
  assert.deepEqual([driven(INT), driven(INT & ~0x1000)], [[['RB2'], []], [['RB3'], []]]);
  assert.deepEqual(driven(INT | 0x80)[1], ['warning: RB3 is low-voltage programming (LVP)\'s in the configuration word: the program does not drive it']);
  const mcu = mcuOf();
  wr(mcu, { ADCON1: 6, OPTION_REG: 0xe8, T1CON: 0x07, TMR0: 0 });
  mcu.runTo(2 * MS);
  for (const v of [1, 0, 1, 0, 1, 0, 1]) { mcu.ports.setInput('RA4', v); mcu.ports.setInput('RB6', v); }
  assert.deepEqual([rd(mcu, 'TMR0'), rd(mcu, 'TMR1L') >= 3, texts(mcu.cpu)], [4, true, []]);
});

test('#10068 section 4.5: 31.25 kHz after a reset, OSCCON\'s frequencies, IOFS 4 ms after, no OSTS; on a crystal IRCF changes nothing; the watchdog\'s 16 ms', () => {
  const mcu = mcuOf();
  assert.deepEqual([mcu.fosc, mcu.get('OSCCON')], [31250, 0]);
  wr(mcu, { OSCCON: 0xff });
  const from = mcu.time;
  assert.deepEqual([mcu.fosc, mcu.get('OSCCON')], [8e6, 0x70]);
  mcu.runTo(from + 3.99 * MS);
  assert.equal(mcu.get('OSCCON'), 0x70);
  mcu.runTo(from + 4.01 * MS);
  assert.equal(mcu.get('OSCCON'), 0x74);
  [125e3, 250e3, 500e3, 1e6, 2e6, 4e6].forEach((f, i) => { wr(mcu, { OSCCON: (i + 1) << 4 }); assert.deepEqual([mcu.fosc, mcu.get('OSCCON')], [f, (i + 1) << 4 | 4]); });
  wr(mcu, { OSCCON: 0 });
  assert.deepEqual([mcu.fosc, mcu.get('OSCCON')], [31250, 0]);
  const hs = mcuOf(PIC16F818, { config: HS, fosc: 20e6 });
  wr(hs, { OSCCON: 0x73 });
  hs.runTo(5 * MS);
  assert.deepEqual([hs.fosc, hs.get('OSCCON')], [20e6, 0x70]);
  const dog = mcuOf(PIC16F819, { config: HS | 4 }), at = [];
  wr(dog, { OPTION_REG: 0xf7 });
  dog.cpu.watchdog = ((own) => function () { at.push(Math.round(dog.eventTime / 1e8) / 10); own.call(this); })(dog.cpu.watchdog);
  dog.runTo(20 * MS);
  assert.deepEqual([at, texts(mcu.cpu), texts(hs.cpu)], [[16], [], []]);
});

test('#10068 not emulated, each said once: the SSP, OSCTUNE, the program memory by EECON1; the data EEPROM is, to each chip\'s size', () => {
  const mcu = mcuOf(PIC16F818, { eeprom: [9, 8] });
  for (let i = 0; i < 2; i++) wr(mcu, { SSPCON: 0x36, OSCTUNE: 1 + i, EECON1: 0x81 });
  wr(mcu, { EEADR: 1, EECON1: 0x01 });
  assert.equal(mcu.get('EEDATA'), 8);
  wr(mcu, { EEADR: 0x80, EECON1: 0x01 });
  assert.deepEqual(texts(mcu.cpu), ['warning: the SSP (SSPCON\'s SSPEN: SPI, and I2C as a slave) is not emulated: RB1, RB2, RB4 and RB5 stay ports',
    'warning: the internal oscillator\'s tuning (OSCTUNE) is not emulated: it stays at its calibrated frequency',
    'warning: the program memory\'s access (EECON1\'s RD and WR with EEPGD 1) is not emulated: nothing is read or written',
    'warning: EEADR 0x80 is past the PIC16F818\'s 128 bytes of EEPROM: it reads as 0 and is not written']);
});

test('#10068 C for both: the clock, the converter, CCPMX, a table past bank 0; the names they do not have', () => {
  const src = `#pragma config FOSC = INTOSCIO, WDTE = OFF, PWRTE = OFF, MCLRE = OFF, BOREN = ON, LVP = OFF, CPD = OFF, WRT = OFF, CCPMX = RB3, CP = OFF
#include <xc.h>
unsigned char t[60], sum, done; unsigned int v;
void main(void) {
  unsigned char i;
  OSCCONbits.IRCF = 7;
  while (!OSCCONbits.IOFS) continue;
  ADCON1 = 0x8E; TRISB = 0; ADCON0 = 0x81;
  for (i = 0; i < 60; i++) t[i] = i;
  for (i = 0; i < 60; i++) sum += t[i];
  GO = 1;
  while (GO) continue;
  v = ((unsigned int)ADRESH << 8) | ADRESL;
  RB5 = 1; done = 1;
  for (;;);
}`;
  for (const chip of ['PIC16F818', 'PIC16F819']) {
    const { r, node, get, log } = ran(src, { chip });
    assert.deepEqual([r.config, node.mcu.fosc, get('sum'), get('v'), node.value('RB5'), log], [0x2f58, 8e6, 1770 & 255, 0, 1, []], chip);
  }
  const chip = 'PIC16F819';
  assert.deepEqual(errorsOf('#include <xc.h>\nvoid main(void) { CMCON = 7; }', { chip }), ['2: there is no CMCON here: it is not declared']);
  assert.deepEqual(errorsOf('#include <xc.h>\nvoid main(void) { OSCCONbits.SCS = 2; }', { chip }).length, 1);
  assert.deepEqual(errorsOf('#include <xc.h>\n#pragma config CCPMX = RB0\nvoid main(void) { }', { chip }), ['2: #pragma config CCPMX = RB0: it takes RB2, RB3, or a number up to 1']);
});
