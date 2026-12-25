// The PIC18F452's memories written by its program (#5506, packages/silinx-pic24/src/pic18/memory.js; DS39564C sections 5 and 6):
// the data EEPROM's read and write, the program memory's erase and write, the sequence that lets them, their times, the
// protections, a reset in one, and the exact warnings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mcuWith, write, read, steps, raised, texts, R } from './pic24-pic18-lib.mjs';

const MS = 1e9, E1 = R.EECON1 & 0xff, E2 = R.EECON2 & 0xff;
const UNLOCK = [['MOVLW', 0x55], ['MOVWF', E2], ['MOVLW', 0xaa], ['MOVWF', E2], ['BSF', E1, 1]];
const point = (mcu, a) => { write(mcu, 'TBLPTRU', a >> 16); write(mcu, 'TBLPTRH', (a >> 8) & 0xff); write(mcu, 'TBLPTRL', a & 0xff); };
const KEY = 'EECON1\'s WR set without 55h and AAh written to EECON2 right before it, with no interrupt between: the';

test('#5506 the data EEPROM read at the next instruction; written in 4 ms while the program runs, EEIF at its end', () => {
  const mcu = mcuWith([['BSF', E1, 0], ['MOVFF', R.EEDATA, 0x10]], { eeprom: [1, 2, 3] });
  write(mcu, 'EEADR', 2);
  steps(mcu.cpu, 2);
  assert.deepEqual([mcu.cpu.mem[0x10], read(mcu, 'EECON1') & 1], [3, 0]);
  const w = mcuWith(UNLOCK), ends = raised(w, 'PIR2', 0x10);
  write(w, 'EEADR', 0x92);
  write(w, 'EEDATA', 0xa7);
  write(w, 'EECON1', 0x04);
  steps(w.cpu, 5);
  assert.deepEqual([read(w, 'EECON1'), w.eeprom.bytes[0x92]], [0x06, 0xff]);
  for (const name of ['EEADR', 'EEDATA', 'EECON1']) write(w, name, 0);
  assert.deepEqual([read(w, 'EEADR'), read(w, 'EEDATA'), read(w, 'EECON1')], [0x92, 0xa7, 0x06], 'not changed in a write');
  w.runTo(5 * MS);
  assert.deepEqual([read(w, 'EECON1'), w.eeprom.bytes[0x92]], [0x04, 0xa7]);
  assert.equal(ends.length, 1);
  assert.ok(Math.abs(ends[0] - 4000) <= 5);
  assert.deepEqual(texts(w.cpu), ['warning: EEADR written while the EEPROM is being written (EECON1\'s WR 1): it keeps its value']);
});

test('#5506 a row of 64 bytes erased: the device halted 2 ms, its timers counting', () => {
  const mcu = mcuWith([...UNLOCK, ['SETF', 0x10]]);
  mcu.cpu.prog.fill(0x1234, 0x800, 0x880);
  point(mcu, 0x1055);
  write(mcu, 'EECON1', 0x94);
  write(mcu, 'T1CON', 0x01);
  steps(mcu.cpu, 5);
  const t = mcu.time;
  assert.equal(mcu.cpu.mem[0x10], 0);
  while (!mcu.cpu.mem[0x10]) steps(mcu.cpu);
  assert.equal(mcu.time - t, 2 * MS + mcu.cyclePs);
  assert.equal(mcu.timer1.value, mcu.cpu.cycles);
  const erased = [...mcu.cpu.prog.slice(0x800, 0x880)].map((w) => w === 0xffff);
  assert.deepEqual(erased, erased.map((_, i) => i >= 0x20 && i < 0x40));
  assert.deepEqual([read(mcu, 'EECON1'), read(mcu, 'PIR2') & 0x10, texts(mcu.cpu)], [0x84, 0x10, []]);
});

test('#5506 the eight holding registers written, by TBLWT and WR: only zeros go in; they are 0xFF after', () => {
  const load = Array.from({ length: 8 }, (_, i) => [['MOVLW', 0x11 * (i + 1)], ['MOVWF', R.TABLAT & 0xff], ['TBLWT+*']]).flat();
  const mcu = mcuWith([...load, ...UNLOCK]);
  mcu.cpu.prog.fill(0xffff, 0x800, 0x808);
  mcu.cpu.prog[0x803] = 0xff00;
  point(mcu, 0x0fff);
  write(mcu, 'EECON1', 0x84);
  steps(mcu.cpu, load.length + UNLOCK.length + 1);
  assert.deepEqual([...mcu.cpu.prog.slice(0x800, 0x808)], [0x2211, 0x4433, 0x6655, 0x8800, 0xffff, 0xffff, 0xffff, 0xffff]);
  assert.deepEqual([...mcu.cpu.holding], Array(8).fill(0xff));
  assert.deepEqual([read(mcu, 'EECON1'), texts(mcu.cpu)], [0x84, []]);
});

test('#5506 what is not written is said: no WREN, no sequence, a protected block, past the memory, the configuration', () => {
  const run = (eecon1, { lines = UNLOCK, at = 0x2100, bytes } = {}) => {
    const mcu = mcuWith(lines, { bytes });
    point(mcu, at);
    write(mcu, 'EECON1', eecon1);
    steps(mcu.cpu, lines.length + 1);
    assert.ok(!mcu.cpu.halted && mcu.cpu.prog.every((w) => w !== 0xffff) && mcu.eeprom.bytes.every((b) => b === 0xff));
    assert.equal(read(mcu, 'EECON1') & 2, 0);
    return texts(mcu.cpu);
  };
  const late = [...UNLOCK.slice(0, 4), ['NOP'], UNLOCK[4]];
  assert.deepEqual(run(0x00), ['warning: EECON1\'s WR set with WREN 0: the EEPROM is not written']);
  assert.deepEqual(run(0x90), ['warning: EECON1\'s WR set with WREN 0: the program memory is not written']);
  assert.deepEqual(run(0x04, { lines: late }), [`warning: ${KEY} EEPROM is not written`]);
  assert.deepEqual(run(0x94, { lines: late }), [`warning: ${KEY} program memory is not written`]);
  assert.deepEqual(run(0x94, { bytes: { 10: 0x0d } }), ['warning: a write at 0x2100, in a block of the program memory that the configuration protects (WRT): nothing is written']);
  assert.deepEqual(run(0x94, { at: 0x100, bytes: { 11: 0xa0 } }), ['warning: a write at 0x0100, in a block of the program memory that the configuration protects (WRT): nothing is written']);
  assert.deepEqual(run(0x94, { at: 0x8000 }), ['warning: a write at 0x8000, past the PIC18F452\'s program memory: nothing is written']);
  assert.deepEqual(run(0xc4), ['warning: the configuration registers written by the program (EECON1\'s CFGS) are not emulated: nothing is written']);
});

test('#5506 a reset in a write: WRERR, the memory as it was, the program from 0', () => {
  for (const eecon1 of [0x04, 0x94]) {
    const mcu = mcuWith(UNLOCK);
    point(mcu, 0x2100);
    write(mcu, 'EECON1', eecon1);
    steps(mcu.cpu, 5);
    mcu.masterClear();
    assert.deepEqual([read(mcu, 'EECON1') & 0x0a, mcu.cpu.halted, mcu.cpu.pc], [0x08, false, 0]);
    write(mcu, 'EECON1', 0x08);
    mcu.cpu.pc = 0x100;
    mcu.runTo(mcu.time + 5 * MS);
    assert.ok(mcu.cpu.prog.every((w) => w !== 0xffff) && mcu.eeprom.bytes.every((b) => b === 0xff));
  }
});
