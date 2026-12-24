// The PIC16F877A's data EEPROM (#5506, packages/silinx-pic24/src/pic16/eeprom.js), from its data sheet (DS39582C section 3:
// register 3-1, examples 3-1 and 3-2; parameter D122): its registers in banks 2 and 3, EEPGD, EEIF in PIR2. The exact warnings. What it has as the PIC16F62XA's
// is in pic24-pic16-f628a-analog.test.js.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Pic16Node, device, writeHex } from '../packages/silinx-pic24/src/pic16/index.js';
import { words } from './pic24-pic16-lib.mjs';

const R = device.PIC16F877A.names, MS = 1e9, EEIF = 0x10;
const bank = (n) => [[n & 1 ? 'BSF' : 'BCF', 3, 5], [n & 2 ? 'BSF' : 'BCF', 3, 6]];
// (example 3-2: 0xA7 at 0x92)
const WRITE = [...bank(2), ['MOVLW', 0x92], ['MOVWF', 0x0d], ['MOVLW', 0xa7], ['MOVWF', 0x0c], ...bank(3), ['BCF', 0x0c, 7], ['BSF', 0x0c, 2],
  ['BCF', 0x0b, 7], ['MOVLW', 0x55], ['MOVWF', 0x0d], ['MOVLW', 0xaa], ['MOVWF', 0x0d], ['BSF', 0x0c, 1]];
const running = (lines, more = {}) => {
  const node = new Pic16Node({ program: words([...lines, ['GOTO', lines.length]]), config: 0x3f39, ...more });
  node.run(1 * MS);
  return node;
};
const said = (node) => node.messages().map((m) => m.text);

test('#5506 the EEPROM of the .hex, 256 bytes, read as example 3-1 does, in the next instruction', () => {
  const lines = [...bank(2), ['MOVLW', 0xf5], ['MOVWF', 0x0d], ...bank(3), ['BCF', 0x0c, 7], ['BSF', 0x0c, 0], ['BCF', 3, 5], ['MOVF', 0x0c, 0], ['MOVWF', 0x70]];
  const node = new Pic16Node({ hex: writeHex({ 0: words([...lines, ['GOTO', lines.length]]), 0x2007: [0x3f39], 0x21f5: [0x3c] }) });
  node.run(1 * MS);
  assert.deepEqual([node.mcu.cpu.mem[0x70], node.mcu.get('EECON1'), node.mcu.eeprom.bytes.length, said(node)], [0x3c, 0, 256, []]);
  const erased = running(lines);
  assert.deepEqual([erased.mcu.cpu.mem[0x70], said(erased)], [0xff, []]);
});

test('#5506 a write as example 3-2 does: 4 ms, WR 1 until then, EEIF in PIR2 and none in PIR1; EEPGD does not change in it', () => {
  const node = running(WRITE), { mcu } = node;
  assert.deepEqual([mcu.get('EECON1'), mcu.eeprom.bytes[0x92], mcu.get('PIR2')], [0x06, 0xff, 0]);
  mcu.cpu.wr(R.EECON1, 0x80);
  assert.equal(mcu.get('EECON1'), 0x02);
  node.run(4 * MS);
  assert.equal(mcu.get('EECON1'), 0x02);
  node.run(4.1 * MS);
  assert.deepEqual([mcu.get('EECON1'), mcu.eeprom.bytes[0x92], mcu.get('PIR2'), mcu.get('PIR1') & 0x80, said(node)], [0, 0xa7, EEIF, 0, []]);
  mcu.cpu.wr(R.EECON1, 0x80);
  assert.equal(mcu.get('EECON1'), 0x80);
});

test('#5506 its end wakes the chip from Sleep, by PIE2\'s EEIE', () => {
  const node = running([...WRITE, ['BCF', 3, 6], ['MOVLW', 0x40], ['MOVWF', 0x0b], ['BSF', 0x0d, 4], ['SLEEP'], ['INCF', 0x70, 1]]);
  assert.equal(node.mcu.cpu.sleeping, true);
  node.run(6 * MS);
  assert.deepEqual([node.mcu.cpu.sleeping, node.mcu.cpu.mem[0x70], node.mcu.eeprom.bytes[0x92], said(node)], [false, 1, 0xa7, []]);
});

test('#5506 a reset in a write: WRERR; no write without WREN or the sequence, and the program memory\'s access: each said', () => {
  const node = running(WRITE);
  node.mcu.masterClear();
  assert.deepEqual([node.mcu.get('EECON1'), node.mcu.eeprom.bytes[0x92]], [0x08, 0xff]);
  const none = (lines, text) => { const n = running(lines); n.run(6 * MS); assert.deepEqual([n.mcu.eeprom.bytes.every((b) => b === 0xff), n.mcu.get('EECON1') & 3, said(n)], [true, 0, [text]]); };
  none(WRITE.filter((_, i) => i !== 9), 'EECON1\'s WR set with WREN 0: the EEPROM is not written');
  none(WRITE.filter((_, i) => i !== 11 && i !== 12), 'EECON1\'s WR set without 55h and AAh written to EECON2 right before it, with no interrupt between: the EEPROM is not written');
  none(WRITE.map((l, i) => (i === 8 ? ['BSF', 0x0c, 7] : l)), 'the program memory\'s access (EECON1\'s RD and WR with EEPGD 1) is not emulated: nothing is read or written');
});
