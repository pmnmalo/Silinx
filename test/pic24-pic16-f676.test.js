// The PIC16F676 and the PIC16F630 as chips of the mid-range core and as devices (#10068, packages/silinx-pic24/src/pic16): what
// they have that the PIC12F675 and PIC12F629 (pic24-pic16-f675.test.js) have elsewhere: PORTA and PORTC, the pull-ups by WPUA and
// the change interrupt by IOCA, the pins of INT, the timers, the gate, the oscillator and the comparator, the A/D converter's
// eight channels and its clock in ADCON1; C compiled for them. From their data sheet (DS40039F). The exact warnings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { words, texts } from './pic24-pic16-lib.mjs';
import { errorsOf, ran } from './pic24-pic16-cc-lib.mjs';
import { Pic16Mcu, Pic16Node, readConfig, writeHex, device } from '../packages/silinx-pic24/src/pic16/index.js';

const { PIC16F676, PIC16F630, PIC12F675 } = device, R = PIC16F676.names, US = 1e6;
const INT = 0x3fff & ~0x03 & ~0x08 & ~0x20, XT = (INT & ~7) | 1;   // (as the PIC12F675's test)
const mcuOf = (chip = PIC16F676, more = {}) => new Pic16Mcu({ device: chip, program: words([['GOTO', 0]]), config: INT, ...more });
const wr = (mcu, regs) => { for (const [n, v] of Object.entries(regs)) mcu.cpu.wr(mcu.regs[n], v); };
const rd = (mcu, n) => mcu.cpu.rd(mcu.regs[n]);

test('#10068 tables 2-1, 2-2 and 9-7: the PIC16F676\'s registers after a power-on and after another reset, their writable bits; the PIC16F630\'s have no A/D converter', () => {
  const X = 'xxxxxxxx', U = 'uuuuuuuu', O = '00000000', I = '11111111';
  const TABLE = { TMR0: [0x01, X, U, 0xff], FSR: [0x04, X, U, 0xff], PORTA: [0x05, '--xxxxxx', '--uuuuuu', 0x3f], PORTC: [0x07, '--xxxxxx', '--uuuuuu', 0x3f], PCLATH: [0x0a, '---00000', '---00000', 0x1f],
    INTCON: [0x0b, O, '0000000u', 0xff], PIR1: [0x0c, '00--0--0', '00--0--0', 0xc9], TMR1L: [0x0e, X, U, 0xff], TMR1H: [0x0f, X, U, 0xff], T1CON: [0x10, '-0000000', '-uuuuuuu', 0x7f],
    CMCON: [0x19, '-0-00000', '-0-00000', 0x1f], ADRESH: [0x1e, X, U, 0xff], ADCON0: [0x1f, '00-00000', '00-00000', 0xdf], OPTION_REG: [0x81, I, I, 0xff], TRISA: [0x85, '--111111', '--111111', 0x37],
    TRISC: [0x87, '--111111', '--111111', 0x3f], PIE1: [0x8c, '00--0--0', '00--0--0', 0xc9], OSCCAL: [0x90, '100000--', '100000--', 0xfc], ANSEL: [0x91, I, I, 0xff], WPUA: [0x95, '--11-111', '--11-111', 0x37],
    IOCA: [0x96, '--000000', '--000000', 0x3f], VRCON: [0x99, '0-0-0000', '0-0-0000', 0xaf], EEDATA: [0x9a, O, O, 0xff], EEADR: [0x9b, '-0000000', '-0000000', 0x7f], EECON1: [0x9c, '----x000', '----u000', 0x0f],
    ADRESL: [0x9e, X, U, 0xff], ADCON1: [0x9f, '-000----', '-000----', 0x70] };
  const { names, por, kept, writable } = PIC16F676, bits = (s, one) => [...s].reduce((v, b) => (v << 1) | (one.includes(b) ? 1 : 0), 0);
  assert.deepEqual([...Object.keys(TABLE), 'EEDAT', 'STATUS', 'PCON', 'PCL', 'EECON2'].sort(), Object.keys(names).sort());
  for (const [n, [a, cold, warm, w]] of Object.entries(TABLE)) {
    assert.deepEqual([names[n], por[a], kept[a], writable[a]], [a, bits(cold, '1'), bits(warm, 'u'), w], n);
    if (n in PIC16F630.names) assert.deepEqual([PIC16F630.por[a], PIC16F630.kept[a], PIC16F630.writable[a]], [por[a], kept[a], n === 'PIR1' || n === 'PIE1' ? 0x89 : w], n);
  }
  assert.deepEqual(Object.keys(names).filter((n) => !(n in PIC16F630.names)).sort(), ['ADCON0', 'ADCON1', 'ADRESH', 'ADRESL', 'ANSEL']);
  for (const chip of [PIC16F676, PIC16F630]) {
    assert.deepEqual([chip.flashWords, chip.eepromBytes, new Set([...chip.map].filter((a) => a >= 0 && !chip.sfrs.includes(a))).size, chip.map[0xdf], chip.map[0x70], chip.map[0x06]], [1024, 128, 64, 0x5f, -1, -1]);
    for (const w of [0x3fff, 0x31a4, 0x0001]) assert.deepEqual(readConfig(w, chip), readConfig(w, PIC12F675));   // (register 9-1)
  }
});

test('#10068 PORTA and PORTC: RA3 an input only; the analog ones by ANSEL and the comparator\'s mode; the oscillator\'s; MCLR', () => {
  const mcu = mcuOf(), { ports } = mcu;
  assert.deepEqual(ports.pins.map((p) => p.name).join(' '), 'RA0 RA1 RA2 RA3 RA4 RA5 RC0 RC1 RC2 RC3 RC4 RC5');
  for (const p of ports.pins) ports.setInput(p.name, 1);
  assert.deepEqual([rd(mcu, 'PORTA'), rd(mcu, 'PORTC')], [0x28, 0x30]);
  ports.analogPins.forEach((pin, i) => {
    wr(mcu, { ANSEL: 0xff & ~(1 << i), CMCON: 7 });
    const at = ports.byName.get(pin);
    assert.deepEqual([rd(mcu, 'PORTA'), rd(mcu, 'PORTC')], [0x28 | (at.port === 'A' ? 1 << at.bit : 0), 0x30 | (at.port === 'C' ? 1 << at.bit : 0)], pin);
  });
  wr(mcu, { ANSEL: 0, TRISA: 0, TRISC: 0, PORTA: 0x3f, PORTC: 0x2a });
  assert.deepEqual([rd(mcu, 'TRISA'), ports.pins.map((p) => ports.driven.get(p.name))], [0x08, [1, 1, 1, null, 1, 1, 0, 1, 0, 1, 0, 1]]);
  const xt = mcuOf(PIC16F676, { config: XT });
  wr(xt, { ANSEL: 0, CMCON: 7, TRISA: 0, PORTA: 0x3f });
  assert.deepEqual(['RA2', 'RA4', 'RA5'].map((p) => xt.ports.driven.get(p)), [1, null, null]);
  const reset = mcuOf(PIC16F630, { config: INT | 0x20 });
  wr(reset, { TRISC: 0 });
  reset.ports.setInput('RA3', 0);
  assert.equal(rd(reset, 'TRISC'), 0x3f);
});

test('#10068 PORTA\'s pull-ups by WPUA, its change interrupt by IOCA, INT and Timer0 on RA2, Timer1 on RA5 gated by RA4; PORTC has none', () => {
  const mcu = mcuOf(PIC16F630), { ports } = mcu, flags = () => { const v = mcu.get('INTCON') & 3; mcu.cpu.mem[R.INTCON] &= ~3; return v; };
  const pulse = (pin, n) => { for (let i = 0; i < n; i++) { ports.setInput(pin, 0); ports.setInput(pin, 1); } };
  wr(mcu, { CMCON: 7, OPTION_REG: 0x7f });
  assert.equal(ports.pins.filter((p) => ports.pulled(p.name)).map((p) => p.name).join(' '), 'RA0 RA1 RA2 RA4 RA5');
  wr(mcu, { WPUA: 0x02 });
  assert.equal(ports.pins.filter((p) => ports.pulled(p.name)).map((p) => p.name).join(' '), 'RA1');
  rd(mcu, 'PORTA'); wr(mcu, { OPTION_REG: 0xff, IOCA: 0x01 }); rd(mcu, 'PORTA'); flags();
  ports.setInput('RC0', 1); ports.setInput('RA4', 1);
  assert.equal(flags(), 0);
  ports.setInput('RA0', 1);
  assert.equal(flags(), 1);
  rd(mcu, 'PORTA'); flags();
  ports.setInput('RA2', 1);
  assert.equal(flags(), 2);
  wr(mcu, { OPTION_REG: 0xe8, TMR0: 0 });
  pulse('RA2', 3);
  assert.equal(rd(mcu, 'TMR0'), 3);
  ports.setInput('RA4', 0);
  wr(mcu, { T1CON: 0x47 });
  pulse('RA5', 3); ports.setInput('RA5', 0); ports.setInput('RA5', 1);
  const n = rd(mcu, 'TMR1L');
  ports.setInput('RA4', 1); pulse('RA5', 3);
  assert.deepEqual([n >= 3, rd(mcu, 'TMR1L') - n, texts(mcu.cpu)], [true, 0, []]);
});

test('#10068 Timer1\'s oscillator makes RA4 and RA5 inputs in TRISA alone: TRISC reads as it was written', () => {
  const mcu = mcuOf(PIC16F630);
  wr(mcu, { TRISA: 0, TRISC: 0, T1CON: 0x08 });
  assert.deepEqual([rd(mcu, 'TRISA'), rd(mcu, 'TRISC')], [0x38, 0]);
  wr(mcu, { T1CON: 0 });
  assert.deepEqual([rd(mcu, 'TRISA'), rd(mcu, 'TRISC')], [0x08, 0]);
});

test('#10068 the A/D converter: AN0 to AN7, RA1 as its reference, its clock by ADCON1; the comparator on RA0, RA1 and RA2', () => {
  const mcu = mcuOf(), { ports } = mcu;
  ports.analogPins.forEach((p, i) => ports.setAnalog(p, (i + 1) / 2));
  const convert = (adcon0, adcon1 = 0x10) => {
    wr(mcu, { ADCON1: adcon1, ADCON0: adcon0 | 1 });
    mcu.runTo(mcu.time + 20 * US);
    wr(mcu, { ADCON0: adcon0 | 3 });
    const from = mcu.time;
    while (rd(mcu, 'ADCON0') & 2) mcu.cpu.step();
    return [(rd(mcu, 'ADRESH') << 8) | rd(mcu, 'ADRESL'), (mcu.time - from) / US];
  };
  assert.deepEqual(ports.analogPins, ['RA0', 'RA1', 'RA2', 'RA4', 'RC0', 'RC1', 'RC2', 'RC3']);
  for (let i = 0; i < 8; i++) assert.equal(convert(0x80 | (i << 2))[0], Math.floor((i + 1) / 10 * 1024), `AN${i}`);
  ports.setAnalog('RA1', 4);
  assert.equal(convert(0xc0 | (3 << 2))[0], 512);           // (2 V of 4 V)
  const us = convert(0x80, 0x60)[1];
  assert.ok(us >= 176 && us <= 179, `${us} us at Fosc / 64`);
  wr(mcu, { ANSEL: 0, CMCON: 1, TRISA: 0x3b });
  assert.deepEqual([ports.driven.get('RA2'), rd(mcu, 'CMCON') & 0x40, texts(mcu.cpu)], [0, 0, []]);
  ports.setAnalog('RA0', 4.5);
  assert.deepEqual([ports.driven.get('RA2'), rd(mcu, 'CMCON') & 0x40, mcu.get('PIR1') & 8], [1, 0x40, 8]);
});

test('#10068 C for both: PORTC\'s pins, the names of PORTA\'s pull-ups and interrupt; an interrupt from RA0; the .hex run as a node', () => {
  const src = (adc) => `#pragma config FOSC = INTRCIO, WDTE = OFF, MCLRE = OFF\n#include <xc.h>\nvolatile unsigned char n; unsigned char done;
void __interrupt() isr(void) { if (RAIF) { n = PORTA; RAIF = 0; RC5 = !RC5; } }
void main(void) { ${adc}CMCON = 7; TRISC = 0; PORTC = 1; WPUAbits.WPUA1 = 0; IOCAbits.IOCA0 = 1; OPTION_REGbits.nRAPU = 1; n = PORTA; RAIE = 1; GIE = 1; done = 1; for (;;); }`;
  for (const [chip, adc] of [['PIC16F630', ''], ['PIC16F676', 'ANSEL = 0; ADCON1bits.ADCS = 1; ADCON0bits.CHS = 7; ']]) {
    const { r, log, node: first } = ran(src(adc), { chip });
    assert.deepEqual([r.config, first.mcu.get('OSCCAL'), log], [0x3fd4, 0x80, []], chip);
    const node = new Pic16Node({ device: device[chip], hex: r.hex }), edge = (t, value) => ({ pin: 'RA0', t: t * US, value });
    const { outputs } = node.run(1000 * US, [edge(300, 1), edge(500, 0), edge(700, 1)]);
    assert.deepEqual([outputs.filter((o) => o.pin === 'RC5').map((o) => o.value), node.value('RC0'), node.messages()], [[0, 1, 0, 1], 1, []], chip);
  }
  assert.deepEqual(errorsOf('#include <xc.h>\nvoid main(void) { ANSEL = 0; }', { chip: 'PIC16F630' }), ['2: there is no ANSEL here: it is not declared']);
  assert.deepEqual(errorsOf('#include <xc.h>\nvoid main(void) { GPIO = 0; }', { chip: 'PIC16F676' }), ['2: there is no GPIO here: it is not declared']);
  assert.deepEqual(new Pic16Node({ device: PIC16F676, hex: writeHex({ 0: [0x2800] }) }).messages().map((m) => m.text), ['no configuration word (0x2007) in the .hex: the erased one is used (the RC oscillator, the watchdog on)']);
});
