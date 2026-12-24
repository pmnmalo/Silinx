// The PIC16F62XA's comparators with their voltage reference, and its data EEPROM (#10068, packages/silinx-pic24/src/pic16's
// comparators.js, eeprom.js), from its data sheet (DS40044G sections 10, 11 and 13). The exact warnings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { words, texts } from './pic24-pic16-lib.mjs';
import { Pic16Mcu, Pic16Node, writeHex, device } from '../packages/silinx-pic24/src/pic16/index.js';

const { PIC16F628A, PIC16F648A } = device, R = PIC16F628A.names;
const MS = 1e9, INT = 0x3f10, CMIF = 0x40, EEIF = 0x80;
const wr = (mcu, regs) => { for (const [n, v] of Object.entries(regs)) mcu.cpu.wr(R[n], v); };
const mcuOf = (volts = {}, more = {}) => {
  const mcu = new Pic16Mcu({ device: PIC16F628A, program: words([['GOTO', 0]]), config: INT, ...more });
  for (const [pin, v] of Object.entries(volts)) mcu.ports.setAnalog(pin, v);
  return mcu;
};
const outs = (mcu) => mcu.cpu.rd(R.CMCON) >> 6;   // (C2OUT, C1OUT)

test('#10068 the eight modes (figure 10-1): each output from its two inputs, at every order of the four voltages, by CIS, inverted or not', () => {
  // [C1's VIN+, VIN- with CIS 0 and 1], the same for C2; null: off
  const FIGURE = { 0: null, 7: null, 4: [['RA3', 'RA0', 'RA0'], ['RA2', 'RA1', 'RA1']], 3: [['RA2', 'RA0', 'RA0'], ['RA2', 'RA1', 'RA1']], 6: [['RA2', 'RA0', 'RA0'], ['RA2', 'RA1', 'RA1']],
    5: [null, ['RA2', 'RA1', 'RA1']], 2: [['V', 'RA0', 'RA3'], ['V', 'RA1', 'RA2']], 1: [['RA2', 'RA0', 'RA3'], ['RA2', 'RA1', 'RA1']] };
  const orders = (xs) => (xs.length < 2 ? [xs] : xs.flatMap((x, i) => orders([...xs.slice(0, i), ...xs.slice(i + 1)]).map((r) => [x, ...r])));
  for (const [a, b, c, d] of orders([0.5, 1.5, 3, 4.5])) {
    const v = { RA0: a, RA1: b, RA2: c, RA3: d, V: 2.5 }, { V, ...pins } = v, mcu = mcuOf(pins);
    wr(mcu, { VRCON: 0xac });                                      // (the low range, 12 / 24 of 5 V)
    for (let mode = 0; mode < 8; mode++) for (const cis of [0, 1]) for (const inv of [0, 1, 2, 3]) {
      wr(mcu, { CMCON: (inv << 4) | (cis << 3) | mode });
      const want = [0, 1].map((i) => { const x = FIGURE[mode]?.[i]; return x ? Number(v[x[0]] > v[x[1 + cis]]) ^ ((inv >> i) & 1) : 0; });
      assert.equal(outs(mcu), want[0] | (want[1] << 1), `mode ${mode}, CIS ${cis}, inversions ${inv}, ${JSON.stringify(pins)}`);
    }
    assert.deepEqual(texts(mcu.cpu), []);
  }
});

test('#10068 the reference (register 11-1): the 32 steps of its two ranges, 0 with it off, a share of the supply', () => {
  for (const vdd of [5, 3]) {
    const mcu = mcuOf({}, { vdd });
    for (let n = 0; n < 16; n++) {
      wr(mcu, { VRCON: 0xa0 | n });
      assert.ok(Math.abs(mcu.comparators.reference - n / 24 * vdd) < 1e-9);
      wr(mcu, { VRCON: 0x80 | n });
      assert.ok(Math.abs(mcu.comparators.reference - (vdd / 4 + n / 32 * vdd)) < 1e-9);
      wr(mcu, { VRCON: n });
      assert.equal(mcu.comparators.reference, 0);
    }
  }
  const mcu = mcuOf();   // (example 11-1: 1.25 V)
  wr(mcu, { VRCON: 0xa6 });
  assert.equal(mcu.comparators.reference, 1.25);
});

test('#10068 the reference on RA2 (VROE): RA2\'s voltage for the comparators, not shown outside (said)', () => {
  const mcu = mcuOf({ RA0: 2, RA1: 3, RA2: 5 });
  wr(mcu, { CMCON: 3, VRCON: 0xec });
  assert.deepEqual([outs(mcu), mcu.ports.driven.get('RA2')], [1, null]);
  assert.deepEqual(texts(mcu.cpu), ['warning: the voltage reference on RA2 (VRCON\'s VROE) is not shown outside the device: RA2 has no output']);
});

test('#10068 after a reset the comparators\' pins are analog: RA0 to RA3 read as 0 until CMCON is 7; by mode, those of figure 10-1', () => {
  const mcu = mcuOf();
  for (const p of ['RA0', 'RA1', 'RA2', 'RA3', 'RA4']) mcu.ports.setInput(p, 1);
  const read = (mode) => { wr(mcu, { CMCON: mode }); return mcu.cpu.rd(R.PORTA) & 0x1f; };
  assert.equal(mcu.cpu.rd(R.PORTA) & 0x1f, 0x10);
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map(read), [0x10, 0x10, 0x10, 0x18, 0x10, 0x19, 0x18, 0x1f]);
});

test('#10068 the outputs on RA3 and RA4 in mode 110 alone: RA4 an open drain, TRISA their enable, the port\'s latches back after it', () => {
  const mcu = mcuOf({ RA0: 1, RA1: 4, RA2: 2.5 }), pins = () => ['RA3', 'RA4'].map((p) => mcu.ports.driven.get(p));
  wr(mcu, { TRISA: 0xe7, PORTA: 0, CMCON: 6 });
  assert.deepEqual(pins(), [1, 0]);
  mcu.ports.setAnalog('RA2', 0.5);
  assert.deepEqual(pins(), [0, 0]);
  mcu.ports.setAnalog('RA2', 4.5);
  assert.deepEqual(pins(), [1, null]);
  wr(mcu, { TRISA: 0xff });
  assert.deepEqual(pins(), [null, null]);
  wr(mcu, { TRISA: 0xe7, CMCON: 1 });
  assert.deepEqual(pins(), [0, 0]);
  wr(mcu, { CMCON: 6 });
  assert.deepEqual(pins(), [1, null]);
  mcu.masterClear();
  assert.deepEqual([pins(), outs(mcu), texts(mcu.cpu)], [[null, null], 0, []]);
});

test('#10068 CMIF: at each change since CMCON was read, again while it differs; an interrupt that wakes the device', () => {
  const mcu = mcuOf({ RA0: 1, RA1: 1, RA2: 0 }), flag = () => mcu.cpu.rd(R.PIR1) & CMIF;
  wr(mcu, { CMCON: 3 });
  mcu.cpu.rd(R.CMCON);
  wr(mcu, { PIR1: 0 });
  assert.equal(flag(), 0);
  mcu.ports.setAnalog('RA2', 2);
  assert.equal(flag(), CMIF);
  wr(mcu, { PIR1: 0 });
  assert.equal(flag(), CMIF, 'a mismatch sets it again');
  assert.equal(outs(mcu), 3);
  wr(mcu, { PIR1: 0 });
  assert.equal(flag(), 0);
  // asleep with CMIE and PEIE: it wakes
  const node = new Pic16Node({ device: PIC16F628A, config: INT, program: words([['MOVLW', 3], ['MOVWF', 0x1f], ['MOVF', 0x1f, 1], ['CLRF', 0x0c], ['MOVLW', 0x40], ['MOVWF', 0x0b], ['BSF', 3, 5], ['MOVWF', 0x0c], ['BCF', 3, 5], ['SLEEP'], ['INCF', 0x20, 1], ['GOTO', 11]]) });
  node.setAnalog('RA0', 1); node.setAnalog('RA2', 0);
  node.run(1 * MS);
  assert.deepEqual([node.mcu.cpu.sleeping, node.mcu.cpu.mem[0x20]], [true, 0]);
  node.setAnalog('RA2', 3);
  node.run(2 * MS);
  assert.deepEqual([node.mcu.cpu.sleeping, node.mcu.cpu.mem[0x20], node.messages()], [false, 1, []]);
});

test('#10068 CMIF set by a comparator interrupts the program at once', () => {
  const node = new Pic16Node({ device: PIC16F628A, config: INT, program: words([['GOTO', 8], ['NOP'], ['NOP'], ['NOP'], ['MOVF', 0x1f, 1], ['BCF', 0x0c, 6], ['INCF', 0x70, 1], ['RETFIE'],
    ['MOVLW', 3], ['MOVWF', 0x1f], ['MOVF', 0x1f, 1], ['CLRF', 0x0c], ['BSF', 3, 5], ['BSF', 0x0c, 6], ['BCF', 3, 5], ['MOVLW', 0xc0], ['MOVWF', 0x0b], ['GOTO', 17]]) });
  node.setAnalog('RA0', 1); node.setAnalog('RA2', 0);
  node.run(1 * MS);
  for (const [i, v] of [3, 0, 3].entries()) { node.setAnalog('RA2', v); node.run((2 + i) * MS); assert.equal(node.mcu.cpu.mem[0x70], i + 1); }
  assert.deepEqual(node.messages(), []);
});

// ---- the data EEPROM
const WRITE = [['BSF', 3, 5], ['MOVLW', 0x12], ['MOVWF', 0x1b], ['MOVLW', 0xa7], ['MOVWF', 0x1a], ['BSF', 0x1c, 2], ['MOVLW', 0x55], ['MOVWF', 0x1d], ['MOVLW', 0xaa], ['MOVWF', 0x1d], ['BSF', 0x1c, 1]];
const written = (lines, more = {}) => {
  const node = new Pic16Node({ device: PIC16F628A, config: INT, program: words([...lines, ['GOTO', lines.length]]), ...more });
  node.run(1 * MS);
  return node;
};
const NO_KEY = 'EECON1\'s WR set without 55h and AAh written to EECON2 right before it, with no interrupt between: the EEPROM is not written';

test('#10068 the EEPROM of the .hex read by RD in the next instruction; erased, 0xFF; past the 628A\'s 128 bytes said', () => {
  const hex = writeHex({ 0: words([['BSF', 3, 5], ['MOVLW', 5], ['MOVWF', 0x1b], ['BSF', 0x1c, 0], ['MOVF', 0x1a, 0], ['MOVWF', 0x70], ['GOTO', 6]]), 0x2007: [INT], 0x2105: [0x3c] });
  const node = new Pic16Node({ device: PIC16F628A, hex });
  node.run(20e6);
  assert.deepEqual([node.mcu.cpu.mem[0x70], node.mcu.get('EECON1'), node.messages()], [0x3c, 0, []]);
  const read = (mcu, a) => { wr(mcu, { EEADR: a, EECON1: 1 }); return mcu.cpu.rd(R.EEDATA); };
  assert.deepEqual([read(node.mcu, 6), read(node.mcu, 0x85), texts(node.mcu.cpu)], [0xff, 0, ['warning: EEADR 0x85 is past the PIC16F628A\'s 128 bytes of EEPROM: it reads as 0 and is not written']]);
  const big = new Pic16Mcu({ device: PIC16F648A, config: INT, eeprom: Object.assign(new Uint8Array(256), { 0x85: 9 }) });
  assert.deepEqual([read(big, 0x85), texts(big.cpu)], [9, []]);
});

test('#10068 a write by the data sheet\'s sequence: 4 ms, WR 1 until then, EEIF; the address and the data taken at its start; it goes on asleep', () => {
  const node = written(WRITE), { mcu } = node;
  assert.deepEqual([mcu.get('EECON1'), mcu.eeprom.bytes[0x12], mcu.get('PIR1') & EEIF], [0x06, 0xff, 0]);
  wr(mcu, { EECON1: 0, EEADR: 1, EEDATA: 1 });            // (WR not cleared by the program)
  assert.equal(mcu.get('EECON1'), 0x02);
  node.run(4 * MS);
  assert.equal(mcu.get('EECON1'), 0x02);
  node.run(4.1 * MS);
  assert.deepEqual([mcu.get('EECON1'), mcu.eeprom.bytes[0x12], mcu.eeprom.bytes[1], mcu.get('PIR1') & EEIF, node.messages()], [0, 0xa7, 0xff, EEIF, []]);
  const asleep = written([...WRITE, ['BCF', 3, 5], ['MOVLW', 0x40], ['MOVWF', 0x0b], ['BSF', 3, 5], ['BSF', 0x0c, 7], ['SLEEP'], ['INCF', 0x70, 1]]);
  assert.equal(asleep.mcu.cpu.sleeping, true);
  asleep.run(5 * MS);
  assert.deepEqual([asleep.mcu.cpu.sleeping, asleep.mcu.cpu.mem[0x70], asleep.mcu.eeprom.bytes[0x12], asleep.messages()], [false, 1, 0xa7, []]);
});

test('#10068 no write without WREN, without the sequence, out of order, late, or for an address past the memory: each said', () => {
  const none = (lines, text) => {
    const node = written(lines);
    node.run(6 * MS);
    assert.deepEqual([node.mcu.eeprom.bytes.every((b) => b === 0xff), node.mcu.get('EECON1') & 2, node.messages().map((m) => m.text)], [true, 0, [text]]);
  };
  const without = (i, n = 1) => WRITE.filter((_, k) => k < i || k >= i + n), at = (i, ...more) => [...WRITE.slice(0, i), ...more, ...WRITE.slice(i)];
  none(without(5), 'EECON1\'s WR set with WREN 0: the EEPROM is not written');
  none(without(6, 4), NO_KEY);
  none(without(6, 2), NO_KEY);
  none(without(8, 2), NO_KEY);
  none(at(8, ['NOP']), NO_KEY);
  none(at(10, ['NOP']), NO_KEY);
  none([...WRITE.slice(0, 6), ...WRITE.slice(8, 10), ...WRITE.slice(6, 8), WRITE[10]], NO_KEY);
  none([['BSF', 3, 5], ['MOVLW', 0x80], ...WRITE.slice(2)], 'EEADR 0x80 is past the PIC16F628A\'s 128 bytes of EEPROM: it reads as 0 and is not written');
  // (WREN and WR set together: WREN was 0)
  none([...WRITE.slice(0, 5), ...WRITE.slice(6, 9), ['MOVLW', 0xaa], ['MOVWF', 0x1d], ['MOVLW', 6], ['MOVWF', 0x1c]], 'EECON1\'s WR set with WREN 0: the EEPROM is not written');
});

test('#10068 a reset in a write: WRERR, the byte as it was; the bytes written kept through it', () => {
  const node = written(WRITE);
  node.mcu.masterClear();
  assert.deepEqual([node.mcu.get('EECON1'), node.mcu.eeprom.bytes[0x12]], [0x08, 0xff]);
  node.run(9 * MS);
  assert.equal(node.mcu.eeprom.bytes[0x12], 0xa7, 'the program again: its write done');
  node.mcu.masterClear();
  assert.deepEqual([node.mcu.eeprom.bytes[0x12], node.messages()], [0xa7, []]);
});
