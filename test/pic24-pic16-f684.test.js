// The PIC16F684 as a chip of the mid-range core and as a device (#10068, packages/silinx-pic24/src/pic16): its memories, its
// registers, its configuration word, its two comparators (CMCON0), Timer1's gate, the enhanced CCP's PWM on one output, its
// internal oscillator (HTS, LTS, OSTS, SCS), its watchdog, its A/D converter, what is not emulated; C compiled for it. From its
// data sheet (DS41202F). The exact warnings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { words, texts } from './pic24-pic16-lib.mjs';
import { errorsOf, ran } from './pic24-pic16-cc-lib.mjs';
import { Pic16Mcu, readConfig, device } from '../packages/silinx-pic24/src/pic16/index.js';

const { PIC16F684, PIC16F676 } = device, R = PIC16F684.names, MS = 1e9, US = 1e6;
// INTOSCIO, no watchdog, RA3 an input; a crystal (HS), an external clock (EC) from it
const INT = 0x3fff & ~0x03 & ~0x08 & ~0x20, HS = (INT & ~7) | 2, EC = (INT & ~7) | 3;
const mcuOf = (config = INT, more = {}) => new Pic16Mcu({ device: PIC16F684, program: words([['GOTO', 0]]), config, ...more });
const wr = (mcu, regs) => { for (const [n, v] of Object.entries(regs)) mcu.cpu.wr(R[n], v); };
const rd = (mcu, n) => mcu.cpu.rd(R[n]);

test('#10068 figure 2-2, tables 2-1, 2-2 and 12-4: the memories, every register after a power-on and after another reset, its writable bits', () => {
  const { names, por, kept, writable, map, sfrs, flashWords, eepromBytes } = PIC16F684;
  assert.deepEqual([flashWords, new Set([...map].filter((a) => a >= 0 && !sfrs.includes(a))).size, eepromBytes], [2048, 128, 256]);
  assert.deepEqual([0xa0, 0xbf, 0xc0, 0xef, 0xf0, 0xff, 0x06, 0x1b, 0x93, 0x97, 0x120, 0x1a0, 0x103].map((a) => map[a]), [0xa0, 0xbf, -1, -1, 0x70, 0x7f, -1, -1, -1, -1, -1, -1, 0x03]);
  const X = 'xxxxxxxx', U = 'uuuuuuuu', O = '00000000', I = '11111111';
  const TABLE = { TMR0: [0x01, X, U, 0xff], FSR: [0x04, X, U, 0xff], PORTA: [0x05, '--x0x000', '--u0u000', 0x37], PORTC: [0x07, '--xx0000', '--uu0000', 0x3f], PCLATH: [0x0a, '---00000', '---00000', 0x1f],
    INTCON: [0x0b, O, O, 0xff], PIR1: [0x0c, O, O, 0xff], TMR1L: [0x0e, X, U, 0xff], TMR1H: [0x0f, X, U, 0xff], T1CON: [0x10, O, U, 0xff], TMR2: [0x11, O, O, 0xff], T2CON: [0x12, '-0000000', '-0000000', 0x7f],
    CCPR1L: [0x13, X, U, 0xff], CCPR1H: [0x14, X, U, 0xff], CCP1CON: [0x15, O, O, 0xff], PWM1CON: [0x16, O, O, 0xff], ECCPAS: [0x17, O, O, 0xff], WDTCON: [0x18, '---01000', '---01000', 0x1f],
    CMCON0: [0x19, O, O, 0x3f], CMCON1: [0x1a, '------10', '------10', 0x03], ADRESH: [0x1e, X, U, 0xff], ADCON0: [0x1f, '00-00000', '00-00000', 0xdf], OPTION_REG: [0x81, I, I, 0xff],
    TRISA: [0x85, '--111111', '--111111', 0x37], TRISC: [0x87, '--111111', '--111111', 0x3f], PIE1: [0x8c, O, O, 0xff], PCON: [0x8e, '--01--01', '--0u--uu', 0x33], OSCCON: [0x8f, '-110x000', '-1100000', 0x71],
    OSCTUNE: [0x90, '---00000', '---uuuuu', 0x1f], ANSEL: [0x91, I, I, 0xff], PR2: [0x92, I, I, 0xff], WPUA: [0x95, '--11-111', '--11-111', 0x37], IOCA: [0x96, '--000000', '--000000', 0x3f],
    VRCON: [0x99, '0-0-0000', '0-0-0000', 0xaf], EEDATA: [0x9a, O, O, 0xff], EEADR: [0x9b, O, O, 0xff], EECON1: [0x9c, '----x000', '----u000', 0x0f], ADRESL: [0x9e, X, U, 0xff], ADCON1: [0x9f, '-000----', '-000----', 0x70] };
  const bits = (s, one) => [...s].reduce((v, b) => (v << 1) | (one.includes(b) ? 1 : 0), 0);
  assert.deepEqual([...Object.keys(TABLE), 'STATUS', 'PCL', 'EECON2', 'EEDAT'].sort(), Object.keys(names).sort());
  for (const [n, [a, cold, warm, w]] of Object.entries(TABLE)) assert.deepEqual([names[n], por[a], kept[a], writable[a]], [a, bits(cold, '1'), bits(warm, 'u'), w], n);
  assert.deepEqual([names.EEDAT, PIC16F676.names.EEDAT], [0x9a, 0x9a]);
});

test('#10068 register 12-1, the configuration word: a bit each, FOSC, BOREN', () => {
  const read = (w) => readConfig(w, PIC16F684), erased = read(0x3fff);
  assert.deepEqual(erased, { word: 0x3fff, oscillator: 'RC', clockOut: true, masterClear: true, watchdog: true, powerUpTimer: false, brownOut: true, lowVoltageProgramming: false, dataProtected: false,
    writeProtected: 0, debugger: false, codeProtected: false, twoSpeed: true, failSafe: true });
  for (const [bit, name, v] of [[3, 'watchdog', false], [4, 'powerUpTimer', true], [5, 'masterClear', false], [6, 'codeProtected', true], [7, 'dataProtected', true], [10, 'twoSpeed', false], [11, 'failSafe', false]]) {
    assert.deepEqual(read(0x3fff & ~(1 << bit)), { ...erased, word: 0x3fff & ~(1 << bit), [name]: v }, name);
  }
  assert.deepEqual([0, 1, 2, 3].map((b) => read((0x3fff & ~0x300) | (b << 8)).brownOut), [false, true, true, true]);
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map((f) => { const c = read(0x3ff8 | f); return `${c.oscillator}${c.clockOut ? ' out' : ''}`; }), ['LP', 'XT', 'HS', 'EC', 'INTOSC', 'INTOSC out', 'RC', 'RC out']);
  assert.equal(read(0).word, 0x3000);
});

test('#10068 figure 8-5: each mode\'s inputs, analog ones and outputs; a comparator that is off reads its inversion', () => {
  const V = { RA0: 1, RA1: 2, RC0: 3, RC1: 4 };   // (C1IN+, C1IN-, C2IN+, C2IN-)
  const mcu = mcuOf(), { ports } = mcu;
  wr(mcu, { ANSEL: 0, VRCON: 0xac });   // (12 / 24 of 5 V: 2.5 V)
  const outputs = (cmcon0) => { wr(mcu, { CMCON0: cmcon0 }); return rd(mcu, 'CMCON0') >> 6; };
  for (const [p, v] of Object.entries(V)) ports.setAnalog(p, v);
  // (C2OUT, C1OUT; by mode, CIS 0 and 1)
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map((m) => [outputs(m), outputs(m | 8)]), [[0, 0], [1, 1], [1, 1], [1, 1], [0, 0], [0, 0], [1, 1], [0, 0]]);
  // (C1IN+ above the others: what CIS changes; the inputs of modes 1 and 2)
  ports.setAnalog('RA0', 3.5);
  assert.deepEqual([outputs(1), outputs(9), outputs(2), outputs(10), outputs(4)], [1, 0, 1, 0, 1]);
  ports.setAnalog('RC0', 2.2);
  assert.deepEqual([outputs(2), outputs(10)], [1, 2]);
  assert.deepEqual([0, 5, 7].map((m) => outputs(0x30 | m)), [3, 3, 3]);
  // (the pins that read as 0)
  const digital = mcuOf();
  wr(digital, { ANSEL: 0 });
  for (const p of Object.keys(V)) digital.ports.setInput(p, 1);
  const read = (m) => { wr(digital, { CMCON0: m }); return Object.keys(V).filter((p) => (rd(digital, `PORT${p[1]}`) >> p[2]) & 1).join(' '); };
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map(read), ['', '', '', 'RA0', '', 'RA0 RA1', 'RA0', 'RA0 RA1 RC0 RC1']);
  assert.deepEqual([texts(mcu.cpu), texts(digital.cpu)], [[], []]);
});

test('#10068 the comparators\' outputs on RA2 and RC4 in mode 110 alone; C1IF and C2IF, each its own', () => {
  const mcu = mcuOf(), { ports } = mcu, flags = () => { const v = mcu.get('PIR1') & 0x18; rd(mcu, 'CMCON0'); wr(mcu, { PIR1: 0 }); return v; };
  ports.setAnalog('RC0', 2); ports.setAnalog('RA1', 1); ports.setAnalog('RC1', 1);
  wr(mcu, { ANSEL: 0, TRISA: 0x3b, TRISC: 0x2f, PORTA: 0, PORTC: 0, CMCON0: 6 });
  assert.deepEqual([ports.driven.get('RA2'), ports.driven.get('RC4')], [1, 1]);
  flags();
  ports.setAnalog('RA1', 3);
  assert.deepEqual([ports.driven.get('RA2'), ports.driven.get('RC4'), flags()], [0, 1, 0x08]);
  ports.setAnalog('RC1', 3);
  assert.deepEqual([ports.driven.get('RA2'), ports.driven.get('RC4'), flags(), flags()], [0, 0, 0x10, 0]);
  wr(mcu, { CMCON0: 3 });
  ports.setAnalog('RA1', 1);
  assert.deepEqual([ports.driven.get('RA2'), mcu.get('CMCON0') >> 6, texts(mcu.cpu)], [0, 1, []]);
});

test('#10068 Timer1\'s gate: T1G low, or high with T1GINV; the comparator C2\'s output with T1GSS 0', () => {
  const mcu = mcuOf(), { ports } = mcu;
  const counts = () => { const from = mcu.get('T1CON') & 1 ? mcu.timer1.counter.value : 0; mcu.runTo(mcu.time + 100 * US); return mcu.timer1.counter.value > from; };
  wr(mcu, { ANSEL: 0, CMCON0: 7, T1CON: 0x41 });
  const t1g = [0, 1].map((v) => { ports.setInput('RA4', v); return counts(); });
  wr(mcu, { T1CON: 0xc1 });
  const inverted = [0, 1].map((v) => { ports.setInput('RA4', v); return counts(); });
  wr(mcu, { T1CON: 0x81 });
  ports.setInput('RA4', 0);
  assert.deepEqual([t1g, inverted, counts()], [[true, false], [false, true], true]);
  wr(mcu, { CMCON0: 4, CMCON1: 0, T1CON: 0x41 });
  ports.setAnalog('RC1', 2);
  const byC2 = [1, 3].map((v) => { ports.setAnalog('RC0', v); return counts(); });
  wr(mcu, { CMCON1: 2 });
  assert.deepEqual([byC2, counts(), texts(mcu.cpu)], [[true, false], true, []]);
});

test('#10068 the PWM on RC5, active-high and active-low; the bridges, the compare and the shutdown said', () => {
  const pwm = (ccp1con) => {
    const mcu = mcuOf(), out = [];
    wr(mcu, { TRISC: 0, PR2: 9, CCPR1L: 3, CCP1CON: ccp1con, T2CON: 0x04 });
    mcu.runTo(mcu.time + 100 * US);
    mcu.ports.onChange((pin, v, t) => out.push([pin, v, t / US]));
    mcu.runTo(mcu.time + 40 * US);
    const high = out.findIndex(([, v]) => v === 1);
    return [[...new Set(out.map(([p]) => p))], out.length > high + 2 ? [out[high + 1][2] - out[high][2], out[high + 2][2] - out[high][2]].map((x) => +x.toFixed(2)) : null, texts(mcu.cpu)];
  };
  assert.deepEqual([pwm(0x0c), pwm(0x3c), pwm(0x0d)], [[['RC5'], [3, 10], []], [['RC5'], [3.75, 10], []], [['RC5'], [3, 10], []]]);
  assert.deepEqual([pwm(0x0e), pwm(0x0f)], [[['RC5'], [7, 10], []], [['RC5'], [7, 10], []]]);
  const said = (b) => `warning: CCP1's PWM on more than one output (P1M ${b}) is not emulated: its pins stay ports`;
  assert.deepEqual([pwm(0x4c), pwm(0x8c), pwm(0xcc)], [[[], null, [said('01')]], [[], null, [said('10')]], [[], null, [said('11')]]]);
  assert.deepEqual([pwm(0x02)[2], pwm(0x03)[2]], [['warning: CCP1 in the compare mode (CCP1M 0010) is not emulated: RC5 stays a port'], ['warning: CCP1 in a reserved mode (CCP1M 0011) is not emulated: RC5 stays a port']]);
  // (its polarity changed while it runs: at once)
  const mcu = mcuOf();
  wr(mcu, { TRISC: 0, PR2: 9, CCPR1L: 0, CCP1CON: 0x0c, T2CON: 0x04 });
  mcu.runTo(50 * US);
  const before = mcu.ports.driven.get('RC5');
  wr(mcu, { CCP1CON: 0x0e });
  assert.deepEqual([before, mcu.ports.driven.get('RC5')], [0, 1]);
});

test('#10068 section 3: 4 MHz after a reset, OSCCON\'s frequencies, HTS, LTS and OSTS; SCS from a crystal and back; the external clock at once', () => {
  const mcu = mcuOf(), osccon = () => mcu.get('OSCCON');
  assert.deepEqual([mcu.fosc, osccon()], [4e6, 0x60]);
  mcu.runTo(2 * US);
  assert.equal(osccon(), 0x64);
  [null, 125e3, 250e3, 500e3, 1e6, 2e6, 4e6, 8e6].forEach((f, i) => { if (f) { wr(mcu, { OSCCON: i << 4 }); assert.deepEqual([mcu.fosc, osccon()], [f, i << 4 | 4]); } });
  wr(mcu, { OSCCON: 0 });
  assert.deepEqual([mcu.fosc, osccon()], [31e3, 0x02]);
  wr(mcu, { OSCCON: 0x70 });
  assert.deepEqual([mcu.fosc, osccon()], [8e6, 0x70]);
  mcu.runTo(mcu.time + 5 * US);
  assert.equal(osccon(), 0x74);
  mcu.masterClear();
  assert.deepEqual([mcu.fosc, osccon()], [4e6, 0x60]);
  mcu.runTo(mcu.time + 5 * US);
  assert.equal(osccon(), 0x64);
  const hs = mcuOf(HS, { fosc: 20e6 });
  assert.deepEqual([hs.fosc, hs.get('OSCCON')], [20e6, 0x68]);
  wr(hs, { OSCCON: 0x71 });
  hs.runTo(hs.time + 5 * US);
  assert.deepEqual([hs.fosc, hs.get('OSCCON')], [8e6, 0x75]);
  wr(hs, { OSCCON: 0x70 });
  const at = hs.time;
  hs.runTo(at + 50 * US);
  const still = hs.fosc;
  hs.runTo(at + 53 * US);
  assert.deepEqual([still, hs.fosc, hs.get('OSCCON')], [8e6, 20e6, 0x78]);
  const ec = mcuOf(EC, { fosc: 10e6 });
  wr(ec, { OSCCON: 0x01 }); wr(ec, { OSCCON: 0x00 });
  assert.deepEqual([ec.fosc, ec.get('OSCCON'), ...[mcu, hs, ec].map((m) => texts(m.cpu))], [10e6, 0x08, [], [], []]);
});

test('#10068 the watchdog on its 31 kHz clock: 512 periods after a reset, WDTPS, SWDTEN', () => {
  const out = (regs, config = INT | 8) => {
    const mcu = mcuOf(config);
    let at = null;
    mcu.cpu.watchdog = ((own) => function () { at ??= mcu.eventTime; own.call(this); })(mcu.cpu.watchdog);
    mcu.watchdog.clear();
    const from = mcu.time;
    wr(mcu, regs);
    mcu.runTo(from + 2.5e12);
    return at && +((at - from) / MS).toFixed(1);
  };
  assert.deepEqual([out({ OPTION_REG: 0xf7 }), out({ OPTION_REG: 0xf7 }, INT), out({ OPTION_REG: 0xf7, WDTCON: 0x09 }, INT), out({ OPTION_REG: 0xf7, WDTCON: 0 }), out({ OPTION_REG: 0xf7, WDTCON: 0x16 })],
    [16.5, null, 16.5, 1, 2114.1]);
});

test('#10068 its A/D converter, its pull-ups and INT are the PIC16F676\'s; not emulated, each said once', () => {
  const mcu = mcuOf(), { ports } = mcu;
  assert.deepEqual(ports.analogPins, PIC16F676.analogPins);
  ports.setAnalog('RC3', 2.5);
  wr(mcu, { ADCON1: 0x10, ADCON0: 0x9d });
  mcu.runTo(mcu.time + 20 * US);
  wr(mcu, { ADCON0: 0x9f });
  mcu.runTo(mcu.time + 40 * US);
  assert.deepEqual([rd(mcu, 'ADRESH') << 8 | rd(mcu, 'ADRESL'), mcu.get('PIR1') & 0x40], [512, 0x40]);
  wr(mcu, { ANSEL: 0, CMCON0: 7, OPTION_REG: 0x7f, WPUA: 0x04 });
  assert.equal(ports.pins.filter((p) => ports.pulled(p.name)).map((p) => p.name).join(' '), 'RA2');
  assert.deepEqual([mcu.get('INTCON') & 2, texts(mcu.cpu)], [2, []]);
  for (let i = 1; i < 3; i++) wr(mcu, { PCON: 0x20, CMCON1: 3, ECCPAS: 0x10 * i, OSCTUNE: i });
  assert.deepEqual(texts(mcu.cpu), ['warning: the ultra low-power wake-up (PCON\'s ULPWUE) is not emulated: RA0 is not discharged',
    'warning: comparator C2\'s output in step with Timer1 (CMCON1\'s C2SYNC) is not emulated: it changes at once',
    'warning: the PWM\'s automatic shutdown (ECCPAS) is not emulated: the PWM goes on',
    'warning: the internal oscillator\'s tuning (OSCTUNE) is not emulated: it stays at its calibrated frequency']);
});

test('#10068 C for the PIC16F684: its registers, fields and settings, a variable past bank 0; the names it does not have', () => {
  const chip = 'PIC16F684', src = `#pragma config FOSC = INTOSCIO, WDTE = OFF, PWRTE = OFF, MCLRE = OFF, CP = OFF, CPD = OFF, BOREN = OFF, IESO = OFF, FCMEN = OFF
#include <xc.h>
unsigned char t[60], sum, done, e;
void main(void) {
  unsigned char i;
  OSCCONbits.IRCF = 7;
  while (!HTS) continue;
  ANSEL = 0; CMCON0 = 7; TRISC = 0;
  for (i = 0; i < 60; i++) t[i] = i;
  for (i = 0; i < 60; i++) sum += t[i];
  PR2 = 99; CCPR1L = 25; CCP1CONbits.DC1B = 2; CCP1CONbits.CCP1M = 12; TMR2ON = 1;
  EEADR = 3; RD = 1; e = EEDAT;
  RC0 = 1; done = 1;
  for (;;);
}`;
  const { r, node, get, log } = ran(src, { chip });
  assert.deepEqual([r.config, node.mcu.fosc, get('sum'), get('e'), node.value('RC0'), rd(node.mcu, 'CCP1CON'), log], [0x30d4, 8e6, 1770 & 255, 255, 1, 0x2c, []]);
  assert.deepEqual(errorsOf('#include <xc.h>\nvoid main(void) { CMCON = 7; }', { chip }), ['2: there is no CMCON here: it is not declared']);
  assert.deepEqual(errorsOf('#include <xc.h>\nvoid main(void) { OSCCAL = 0; }', { chip }), ['2: there is no OSCCAL here: it is not declared']);
  assert.deepEqual(errorsOf('#include <xc.h>\n#pragma config LVP = OFF\nvoid main(void) { }', { chip }), ['2: #pragma config: the PIC16F684 has no setting LVP: it has FOSC, WDTE, PWRTE, MCLRE, CP, CPD, BOREN, IESO, FCMEN']);
});
