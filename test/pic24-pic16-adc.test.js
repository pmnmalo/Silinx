// The PIC16F877A's A/D converter (#5506, silinx-pic24/pic16's adc.js), from the data sheet (DS39582C section 11): the
// channels and their pins, the references, the justifications, the conversion's time on each clock, GO/DONE and ADIF, an
// abort, Sleep, a reset; the warnings, exact.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Pic16f877a, Pic16Node } from '../packages/silinx-pic24/src/pic16/index.js';
import { words, R, texts } from './pic24-pic16-lib.mjs';

const US = 1e6, HS = 0x3f3a, BANK1 = ['BSF', 3, 5], BANK0 = ['BCF', 3, 5], ADON = 0x01, GO = 0x04, ADIF = 0x40;
const mcuWith = (lines, options) => new Pic16f877a({ program: words(lines), config: HS, ...options });
const go = (mcu) => (mcu.cpu.mem[R.ADCON0] & GO) !== 0;
const result = ({ cpu: { mem } }) => [mem[R.ADRESH], mem[R.ADRESL]];

/** ADCON1 and ADCON0 set up (ADON too), 21 us waited, GO; then a stop. */
const convert = (adcon1, adcon0, after = []) => [BANK1, ['MOVLW', adcon1], ['MOVWF', 0x1f], BANK0, ['MOVLW', adcon0 | ADON], ['MOVWF', 0x1f],
  ['MOVLW', 7], ['MOVWF', 0x20], ['DECFSZ', 0x20, 1], ['GOTO', 8], ['BSF', 0x1f, 2], ...after, ['GOTO', 11 + after.length]];
/** The code of a conversion, right justified. */
const code = (volts, { pcfg = 0, channel = 0, vdd, setUp } = {}) => {
  const mcu = mcuWith(convert(0x80 | pcfg, 0x40 | channel << 3), { vdd });
  for (const [pin, v] of Object.entries(volts)) mcu.adc.setAnalog(pin, v);
  setUp?.(mcu);
  mcu.runTo(100 * US);
  assert.ok(!go(mcu) && mcu.cpu.mem[R.PIR1] & ADIF);
  const [h, l] = result(mcu);
  return { code: h << 8 | l, said: texts(mcu.cpu) };
};

test('#5506 a channel\'s voltage as 10 bits of VDD, AN0 to AN7 on RA0 to RA3, RA5 and RE0 to RE2', () => {
  for (const [v, want] of [[0, 0], [5 / 1024, 1], [1, 204], [2.5, 512], [4.99, 1021], [5, 1023], [9, 1023], [-1, 0]]) assert.deepEqual(code({ RA0: v }), { code: want, said: [] }, `${v} V`);
  const pins = ['RA0', 'RA1', 'RA2', 'RA3', 'RA5', 'RE0', 'RE1', 'RE2'];
  pins.forEach((pin, channel) => assert.deepEqual(code(Object.fromEntries(pins.map((p, i) => [p, (i + 1) * 0.5])), { channel }).code, Math.floor((channel + 1) * 102.4), pin));
  assert.equal(code({ RA0: 1.5 }, { vdd: 3 }).code, 512);
});

test('#5506 every PCFG\'s references (register 11-2): VDD and VSS, or RA3 and RA2', () => {
  const plus = [1, 3, 5, 8, 10, 11, 12, 13, 15], minus = [8, 11, 12, 13, 15];
  for (let pcfg = 0; pcfg < 16; pcfg++) {
    const high = plus.includes(pcfg) ? 4 : 5, low = minus.includes(pcfg) ? 1 : 0;
    assert.deepEqual(code({ RA0: 2, RA3: 4, RA2: 1 }, { pcfg }), { code: Math.floor((2 - low) / (high - low) * 1024), said: [] }, `PCFG ${pcfg}`);
  }
  assert.deepEqual(code({ RA0: 1, RA3: 1.5 }, { pcfg: 1 }), { code: 682, said: ['warning: the A/D converter\'s reference is 1.5 V: 2 V at least'] });
  assert.deepEqual(code({ RA0: 1, RA3: 1, RA2: 1 }, { pcfg: 8 }), { code: 0, said: ['warning: the A/D converter\'s reference is 0 V: 2 V at least'] });
});

test('#5506 a pin with no voltage given: its level\'s; one the device drives, the device\'s; a pin that is not analog refused', () => {
  assert.equal(code({}).code, 0);
  assert.equal(code({}, { setUp: (m) => m.ports.setInput('RA0', 1) }).code, 1023);
  assert.equal(code({ RA0: 1 }, { setUp: (m) => { m.cpu.wr(R.PORTA, 1); m.cpu.wr(R.TRISA, 0x3e); } }).code, 1023);
  const mcu = mcuWith([['GOTO', 0]]);
  mcu.adc.setAnalog('RA0', 2);
  mcu.adc.setAnalog('RA0', null);
  assert.equal(mcu.adc.voltage('RA0'), 0);
  assert.throws(() => mcu.adc.setAnalog('RA4', 1), /^Error: RA4 is not an analog pin of the PIC16F877A \(RA0, RA1, RA2, RA3, RA5, RE0, RE1, RE2\)$/);
});

test('#5506 the result left justified (ADFM 0) or right', () => {
  for (const [adfm, want] of [[0, [0xb6, 0xc0]], [0x80, [0x02, 0xdb]]]) {   // 731 = 0b1011011011
    const mcu = mcuWith(convert(adfm, 0x40));
    mcu.adc.setAnalog('RA0', 731.5 * 5 / 1024);
    mcu.runTo(100 * US);
    assert.deepEqual(result(mcu), want);
  }
});

test('#5506 a conversion\'s 12 TAD on each clock, from GO set to GO clear; the RC\'s one cycle more; too fast a clock said', () => {
  // (GO set at the end of BSF's cycle)
  const cycles = (adcs, fosc) => {
    // (20 MHz: a wait five times as long)
    const mcu = mcuWith(convert(adcs & 4 ? 0x40 : 0, (adcs & 3) << 6).map((l) => (l[0] === 'MOVLW' && l[1] === 7 && fosc > 4e6 ? ['MOVLW', 35] : l)), { fosc });
    while (!go(mcu)) mcu.cpu.step();
    const from = mcu.cpu.cycles;
    mcu.cpu.mem[R.PIR1] = 0;
    while (go(mcu)) { assert.equal(mcu.cpu.mem[R.PIR1] & ADIF, 0); mcu.cpu.step(); }
    assert.equal(mcu.cpu.mem[R.PIR1] & ADIF, ADIF);
    return [mcu.cpu.cycles - from, texts(mcu.cpu)];
  };
  const near = ([got, said], want, warn = []) => { assert.ok(got >= want && got <= want + 1, `${got}, not ${want}`); assert.deepEqual(said, warn); };
  const fast = (us, d) => [`warning: the A/D converter's clock is too fast: TAD ${us} us (Fosc / ${d}), 1.6 us at least`];
  near(cycles(0, 4e6), 6, fast(0.5, 2));
  near(cycles(4, 4e6), 12, fast(1, 4));
  near(cycles(1, 4e6), 24);
  near(cycles(5, 4e6), 48);
  near(cycles(2, 4e6), 96);
  near(cycles(6, 4e6), 192);
  near(cycles(3, 4e6), 49);
  near(cycles(7, 4e6), 49);
  near(cycles(0, 1e6), 6);      // (2 us)
  near(cycles(2, 20e6), 96);    // (1.6 us)
});

test('#5506 GO with the converter off, and in the instruction that turns it on: said; the channel sampled when it starts', () => {
  const off = mcuWith([['BSF', 0x1f, 2], ['GOTO', 1]]);
  off.runTo(200 * US);
  assert.deepEqual([go(off), off.cpu.mem[R.PIR1] & ADIF, texts(off.cpu)], [true, 0, ['warning: ADCON0\'s GO set with the A/D converter off (ADON 0): no conversion']]);
  const both = mcuWith([['MOVLW', 0x45], ['MOVWF', 0x1f], ['GOTO', 2]]);
  both.runTo(200 * US);
  assert.deepEqual([go(both), texts(both.cpu)], [false, ['warning: an A/D conversion of RA0 0 us after its channel was selected: it needs 10 us at least to acquire it']]);
  // another channel selected, then GO at once: said too
  const soon = mcuWith(convert(0, 0x40, [...Array(30).fill(['NOP']), ['BSF', 0x1f, 3], ['NOP'], ['NOP'], ['BSF', 0x1f, 2]]));
  soon.runTo(200 * US);
  assert.deepEqual(texts(soon.cpu), ['warning: an A/D conversion of RA1 3 us after its channel was selected: it needs 10 us at least to acquire it']);
  const m = mcuWith(convert(0, 0x40));
  m.adc.setAnalog('RA0', 2.5);
  while (!go(m)) m.cpu.step();
  m.adc.setAnalog('RA0', 0);
  m.runTo(200 * US);
  assert.deepEqual(result(m), [0x80, 0]);
});

test('#5506 a conversion aborted: GO cleared, ADON cleared, a reset; the last result kept, no ADIF', () => {
  for (const abort of [['BCF', 0x1f, 2], ['BCF', 0x1f, 0]]) {
    const mcu = mcuWith(convert(0, 0x40, [['NOP'], abort]));
    mcu.adc.setAnalog('RA0', 5);
    mcu.cpu.mem[R.ADRESH] = 0x12;
    mcu.runTo(200 * US);
    assert.deepEqual([go(mcu), result(mcu), mcu.cpu.mem[R.PIR1] & ADIF, texts(mcu.cpu)], [false, [0x12, 0], 0, []], abort.join(' '));
  }
  const mcu = mcuWith(convert(0, 0x40));
  while (!go(mcu)) mcu.cpu.step();
  mcu.masterClear();
  assert.deepEqual([mcu.cpu.mem[R.ADCON0], mcu.adc.running], [0, null]);
});

test('#5506 asleep: the RC clock goes on, and its interrupt wakes the device; another\'s conversion is aborted', () => {
  // ADIE and PEIE, GO, SLEEP; awake, 0x21 counts
  const p = (adcs) => {
    const lines = convert(0x80, adcs, [['SLEEP'], ['INCF', 0x21, 1]]);
    return [BANK1, ['BSF', 0x0c, 6], BANK0, ['BSF', 0x0b, 6], ...lines.map((l) => (l[0] === 'GOTO' ? ['GOTO', l[1] + 4] : l))];
  };
  const rc = mcuWith(p(0xc0));
  rc.adc.setAnalog('RA0', 2.5);
  rc.runTo(20000 * US);
  assert.deepEqual([rc.cpu.sleeping, rc.cpu.mem[0x21], result(rc), go(rc), texts(rc.cpu)], [false, 1, [2, 0], false, []]);
  const fosc = mcuWith(p(0x40));
  fosc.adc.setAnalog('RA0', 2.5);
  fosc.runTo(20000 * US);
  assert.deepEqual([fosc.cpu.sleeping, fosc.cpu.mem[0x21], result(fosc), go(fosc), texts(fosc.cpu)], [true, 0, [0, 0], false, []]);
});

test('#5506 a node\'s analog pins: a voltage given between two runs, read by the program as a byte on PORTB', () => {
  // AN0 converted over and over, ADRESH to PORTB
  const p = [BANK1, ['CLRF', 6], ['CLRF', 0x1f], BANK0, ['MOVLW', 0x41], ['MOVWF', 0x1f], ['MOVLW', 7], ['MOVWF', 0x20], ['DECFSZ', 0x20, 1], ['GOTO', 8],
    ['BSF', 0x1f, 2], ['BTFSC', 0x1f, 2], ['GOTO', 11], ['MOVF', 0x1e, 0], ['MOVWF', 6], ['GOTO', 6]];
  const node = new Pic16Node({ program: words(p), config: HS });
  assert.deepEqual(node.analogPins, ['RA0', 'RA1', 'RA2', 'RA3', 'RA5', 'RE0', 'RE1', 'RE2']);
  const portb = () => Array.from({ length: 8 }, (_, i) => node.value(`RB${i}`) << i).reduce((a, b) => a | b);
  node.setAnalog('RA0', 1.25);
  node.run(200 * US);
  assert.equal(portb(), 0x40);
  node.setAnalog('RA0', 3.75);
  node.run(400 * US);
  assert.deepEqual([portb(), node.messages()], [0xc0, []]);
});
