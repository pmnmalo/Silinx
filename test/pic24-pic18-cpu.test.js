// The PIC18's core (#5506, packages/silinx-pic24/src/pic18): the data memory's banks and the access bank, the FSRs' five
// registers, STATUS and PCL as destinations, the branches and calls with their cycles, the 31-level stack and the fast
// one, the table reads and writes, the interrupts' two priorities and their latency, Sleep and the resets. The expected
// values are the PIC18FXX2 data sheet's (DS39564C), by section. Its warnings, exact.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpuWith, op, put, steps, texts, R } from './pic24-pic18-lib.mjs';
import { device } from '../packages/silinx-pic24/src/pic18/index.js';

const C = 1, DC = 2, Z = 4, OV = 8, N = 16;
const NO_RESET = [, , , , , , 0x84];   // CONFIG4L: STVREN 0
const nops = (n) => Array(n).fill(['NOP']);

test('#5506 the data memory (section 4.9): 1536 bytes in banks 0 to 5, the special function registers from 0xF80, the holes read 0', () => {
  const { map, sfrs, names } = device.PIC18F452;
  assert.equal([...map].filter((a) => a >= 0 && !sfrs.includes(a)).length, 1536);
  assert.deepEqual([map[0x5ff], map[0x600], map[0xeff], map[0xf7f], map[0xf80], map[0xfff]], [0x5ff, -1, -1, -1, 0xf80, 0xfff]);
  for (const hole of [0xfd4, 0xfc0, 0xfb9, 0xfb4, 0xfb0, 0xfaa, 0xfa5, 0xfa3, 0xf9c, 0xf97, 0xf91, 0xf8e, 0xf88, 0xf85]) assert.equal(map[hole], -1, hole.toString(16));
  assert.deepEqual([names.INDF0, names.PLUSW0, names.INDF1, names.PLUSW1, names.INDF2, names.PLUSW2], [0xfef, 0xfeb, 0xfe7, 0xfe3, 0xfdf, 0xfdb]);
  const cpu = cpuWith([['MOVLB', 7], ['MOVWF', 0x10, 1], ['MOVF', 0x10, 0, 1]]);
  cpu.w = 9;
  steps(cpu, 3);
  assert.deepEqual([cpu.w, cpu.mem[R.STATUS], cpu.mem[R.BSR]], [0, Z, 7]);
  assert.deepEqual(texts(cpu), []);
});

test('#5506 the access bank (section 4.10): a = 0 takes 0x000-0x07F and 0xF80-0xFFF whatever BSR is; a = 1 the bank BSR selects', () => {
  for (let bank = 0; bank < 16; bank++) for (const f of [0x00, 0x7f, 0x80, 0xc9]) for (const a of [0, 1]) {
    const cpu = cpuWith([['MOVLB', bank], ['SETF', f, a]]);
    const want = a ? bank * 256 + f : f < 0x80 ? f : 0xf00 + f, holds = want < 0x600 || want >= 0xf80;
    const before = cpu.mem.slice();
    assert.equal(steps(cpu, 2), 2);
    const changed = [...cpu.mem.keys()].filter((i) => cpu.mem[i] !== before[i] && i !== R.BSR);
    assert.deepEqual(changed, holds ? [want] : [], `bank ${bank} f ${f} a ${a}`);
  }
});

test('#5506 the FSRs (section 4.12): INDFn, POSTINCn, POSTDECn, PREINCn and PLUSWn of each, 12 bits, across the banks', () => {
  for (const n of [0, 1, 2]) {
    const fsr = (cpu) => cpu.mem[R[`FSR${n}H`]] * 256 + cpu.mem[R[`FSR${n}L`]];
    const go = (kind, at, w = 0x77) => {
      const cpu = cpuWith([['LFSR', n, at], ['MOVWF', R[kind + n] & 0xff]]);
      cpu.w = w;
      assert.equal(steps(cpu, 2), 3);
      return [[...cpu.mem.subarray(0, 0x600).entries()].filter(([, v]) => v).map(([a]) => a), fsr(cpu), cpu.mem[R.STATUS]];
    };
    assert.deepEqual(go('INDF', 0x234), [[0x234], 0x234, 0]);
    assert.deepEqual(go('POSTINC', 0x2ff), [[0x2ff], 0x300, 0]);
    assert.deepEqual(go('POSTDEC', 0x300), [[0x300], 0x2ff, 0]);
    assert.deepEqual(go('PREINC', 0x2ff), [[0x300], 0x300, 0]);
    assert.deepEqual(go('PLUSW', 0x234, 0x7f), [[0x2b3], 0x234, 0]);
    assert.deepEqual(go('PLUSW', 0x234, 0x80), [[0x1b4], 0x234, 0], 'W signed');
    assert.deepEqual(go('POSTINC', 0xfff).slice(1), [0, 0], 'FSRnH has 4 bits');
  }
  // a read-modify-write changes the pointer once
  const cpu = cpuWith([['LFSR', 0, 0x100], ['INCF', R.POSTINC0 & 0xff, 1], ['INCF', R.POSTINC0 & 0xff, 1]]);
  steps(cpu, 3);
  assert.deepEqual([cpu.mem[0x100], cpu.mem[0x101], cpu.mem[R.FSR0L]], [1, 1, 2]);
  // through one of the five: it reads 0, a write is lost
  const at = cpuWith([['LFSR', 0, R.INDF1], ['LFSR', 1, 0x55], ['SETF', R.INDF0 & 0xff], ['MOVF', R.INDF0 & 0xff, 0]]);
  at.w = 5;
  steps(at, 4);
  assert.deepEqual([at.mem[0x55], at.w, at.mem[R.STATUS]], [0, 0, Z]);
  // a write to the FSR itself wins over its increment
  const own = cpuWith([['LFSR', 0, R.FSR0L], ['MOVLW', 0x40], ['MOVWF', R.POSTINC0 & 0xff]]);
  steps(own, 3);
  assert.deepEqual([own.mem[R.FSR0L], own.mem[R.FSR0H]], [0x40, 0x0f]);
  assert.deepEqual([...texts(cpu), ...texts(at), ...texts(own)], []);
});

test('#5506 MOVFF: any address to any other, 2 cycles, no flag; not to PCL nor the top of the stack, said', () => {
  const cpu = cpuWith([['MOVFF', 0x5ff, 0x123], ['LFSR', 0, 0x200], ['LFSR', 1, 0x300], ['MOVFF', R.POSTINC0, R.PREINC1], ['MOVFF', 0x5ff, R.PCL], ['MOVFF', 0x5ff, R.TOSH], ['MOVFF', 0x5fe, R.STKPTR]]);
  cpu.mem[0x5ff] = 0xa9; cpu.mem[0x200] = 0x42; cpu.mem[0x5fe] = 3; cpu.mem[R.STATUS] = 0x1f;
  assert.deepEqual([steps(cpu), cpu.mem[0x123], cpu.pc, cpu.mem[R.STATUS]], [2, 0xa9, 4, 0x1f]);
  steps(cpu, 3);
  assert.deepEqual([cpu.mem[0x301], cpu.mem[R.FSR0L], cpu.mem[R.FSR1L]], [0x42, 1, 1]);
  assert.deepEqual(texts(cpu), []);
  assert.deepEqual([steps(cpu), cpu.pc], [2, 20]);
  assert.deepEqual([steps(cpu, 2), cpu.pc, cpu.mem[R.STKPTR]], [4, 28, 3]);
  assert.deepEqual(texts(cpu), ['warning: PC 0x0010: MOVFF cannot write PCL, TOSU, TOSH or TOSL: nothing is written']);
});

test('#5506 MOVFF to an interrupt control register with the interrupts enabled (section 8.0): done, and said once', () => {
  const cpu = cpuWith([['MOVFF', 0x20, R.PIE1], ['MOVLW', 0x80], ['MOVWF', 0xf2], ['MOVFF', 0x20, R.PIE1], ['MOVFF', 0x20, R.IPR1], ['MOVFF', 0x20, R.LATB]]);
  cpu.mem[0x20] = 5;
  steps(cpu, 3);
  assert.deepEqual([cpu.mem[R.PIE1], texts(cpu)], [5, []]);
  steps(cpu, 3);
  assert.equal(cpu.mem[R.IPR1], 5);
  assert.deepEqual(texts(cpu), ['warning: PC 0x0008: MOVFF writes an interrupt control register with the interrupts enabled: the device may misbehave (DS39564C section 8.0)']);
});

test('#5506 STATUS as a destination (register 4-2): its five bits the instruction\'s own, the upper three read 0', () => {
  const cpu = cpuWith([]);
  const run = (line, status, w = 0) => { put(cpu, [line]); cpu.w = w; cpu.mem[R.STATUS] = status; cpu.step(); return cpu.mem[R.STATUS]; };
  assert.equal(run(['CLRF', 0xd8], 0x1f), 0x1f, 'CLRF STATUS: 000u u1uu');
  assert.equal(run(['CLRF', 0xd8], 0x00), Z);
  assert.equal(run(['MOVWF', 0xd8], 0, 0xff), 0x1f);
  assert.equal(run(['BSF', 0xd8, 0], 0), C);
  assert.equal(run(['SWAPF', 0xd8, 1], 0x01), 0x10);
  assert.equal(run(['ADDWF', 0xd8, 1], 0x03, 0x7f), DC | OV | N, 'the sum 0x82 not written');
  assert.deepEqual(texts(cpu), []);
});

test('#5506 the read-only bits of the special function registers stay as they are', () => {
  const cpu = cpuWith([]);
  for (const [name, all] of [['PIR1', 0xcf], ['PIR2', 0x1f], ['TXSTA', 0xf7], ['RCSTA', 0xf8], ['TRISE', 0x37], ['PCLATU', 0x1f], ['SSPSTAT', 0xc0], ['T1CON', 0xbf], ['T2CON', 0x7f],
    ['RCREG', 0], ['EECON2', 0], ['BSR', 0x0f], ['FSR0H', 0x0f], ['TBLPTRU', 0x3f], ['INTCON2', 0xf5], ['INTCON3', 0xdb], ['RCON', 0x9f], ['LVDCON', 0x1f]]) {
    cpu.wr(R[name], 0xff);
    assert.equal(cpu.rd(R[name]), all, name);
  }
});

test('#5506 PCL (section 4.4): a read loads PCLATH and PCLATU, a write takes them, bit 0 always 0, 2 cycles; a RETLW table', () => {
  const cpu = cpuWith({ 0x1234: [['MOVF', 0xf9, 0]], 0x2150: [['ADDWF', 0xf9, 1], ['RETLW', 0x11], ['RETLW', 0x22], ['RETLW', 0x33]] });
  cpu.pc = 0x1234;
  assert.deepEqual([steps(cpu), cpu.w, cpu.mem[R.PCLATH], cpu.mem[R.PCLATU]], [1, 0x36, 0x12, 0]);
  cpu.push(0x0006);
  cpu.pc = 0x2150; cpu.w = 4; cpu.mem[R.PCLATH] = 0x21;
  assert.deepEqual([steps(cpu), cpu.pc, cpu.mem[R.PCLATH]], [2, 0x2156, 0x21]);
  assert.deepEqual([steps(cpu), cpu.pc, cpu.w], [2, 6, 0x33]);
  // PCLATH not set (section 4.8.1: ADDWF PCL does not load it): the table's jump goes to its page 0, the usual mistake
  cpu.mem[R.PCLATH] = 0; cpu.pc = 0x2150; cpu.w = 4;
  assert.deepEqual([steps(cpu), cpu.pc, cpu.mem[R.PCLATH]], [2, 0x0056, 0]);
  for (const line of [['BSF', 0xf9, 4], ['INCF', 0xf9, 1], ['NEGF', 0xf9], ['CLRF', 0xf9]]) {
    put(cpu, [line], 0x2150);
    cpu.mem[R.PCLATH] = 0x33;
    assert.deepEqual([steps(cpu), cpu.pc >> 8, cpu.mem[R.PCLATH]], [2, 0x33, 0x33], line[0]);
  }
  // MOVWF the same
  put(cpu, [['MOVWF', 0xf9]]);
  cpu.mem[R.PCLATH] = 0x21; cpu.w = 0x51;
  assert.deepEqual([steps(cpu), cpu.pc, cpu.mem[R.PCLATH]], [2, 0x2150, 0x21]);
  assert.deepEqual(texts(cpu), []);
});

test('#5506 the conditional branches on every STATUS: 2 cycles taken, 1 not, from -128 to 127 words; BRA -1024 to 1023', () => {
  const cpu = cpuWith([]);
  const WHEN = { BZ: [Z, 1], BNZ: [Z, 0], BC: [C, 1], BNC: [C, 0], BOV: [OV, 1], BNOV: [OV, 0], BN: [N, 1], BNN: [N, 0] };
  for (const [name, [bit, set]] of Object.entries(WHEN)) for (let s = 0; s < 32; s++) for (const n of [-128, -1, 0, 127]) {
    put(cpu, [[name, n]], 0x1000);
    cpu.mem[R.STATUS] = s;
    const taken = Math.floor(s / bit) % 2 === set;
    assert.deepEqual([cpu.step(), cpu.pc, cpu.mem[R.STATUS]], taken ? [2, 0x1002 + 2 * n, s] : [1, 0x1002, s], `${name} ${n} ${s}`);
  }
  for (const n of [-1024, -1, 0, 1023]) { put(cpu, [['BRA', n]], 0x1000); assert.deepEqual([cpu.step(), cpu.pc], [2, 0x1002 + 2 * n]); }
  assert.deepEqual(texts(cpu), []);
});

test('#5506 CALL, RCALL, GOTO, RETURN and RETLW, 2 cycles each; the fast ones save and give back WREG, STATUS and BSR', () => {
  const cpu = cpuWith({ 0: [['CALL', 0x7f00, 1], ['RCALL', 6]], 0x7f00: [['MOVLB', 9], ['ADDLW', 0x80], ['RETURN', 1]], 0x12: [['RETLW', 0x5a]], 6: [['GOTO', 0x2468]] });
  cpu.w = 0x81; cpu.mem[R.BSR] = 2; cpu.mem[R.STATUS] = N;
  assert.deepEqual([steps(cpu), cpu.pc, cpu.stack[1], cpu.mem[R.STKPTR]], [2, 0x7f00, 4, 1]);
  steps(cpu, 2);
  assert.deepEqual([cpu.w, cpu.mem[R.STATUS], cpu.mem[R.BSR]], [1, C | OV, 9]);
  assert.deepEqual([steps(cpu), cpu.pc, cpu.w, cpu.mem[R.STATUS], cpu.mem[R.BSR], cpu.mem[R.STKPTR]], [2, 4, 0x81, N, 2, 0]);
  assert.deepEqual([steps(cpu), cpu.pc, cpu.stack[1]], [2, 0x12, 6]);
  assert.deepEqual([steps(cpu), cpu.pc, cpu.w], [2, 6, 0x5a]);
  assert.deepEqual([steps(cpu), cpu.pc], [2, 0x2468]);
  assert.deepEqual(texts(cpu), []);
});

test('#5506 the stack (section 4.2): its top read and written as TOSU:TOSH:TOSL, PUSH and POP, STKPTR; nothing at 0', () => {
  const cpu = cpuWith([['PUSH'], ['PUSH'], ['MOVLW', 0x34], ['MOVWF', 0xfd], ['MOVLW', 0x12], ['MOVWF', 0xfe], ['POP'], ['POP'], ['SETF', 0xfd]]);
  steps(cpu, 2);
  assert.deepEqual([cpu.mem[R.STKPTR], cpu.rd(R.TOSL), cpu.stack[1]], [2, 4, 2]);
  steps(cpu, 4);
  assert.deepEqual([cpu.stack[2], cpu.rd(R.TOSH), cpu.rd(R.TOSU)], [0x1234, 0x12, 0]);
  assert.equal(steps(cpu), 1);
  assert.deepEqual([cpu.mem[R.STKPTR], cpu.rd(R.TOSL)], [1, 2]);
  steps(cpu, 2);
  assert.deepEqual([cpu.mem[R.STKPTR], cpu.rd(R.TOSL)], [0, 0]);
  assert.deepEqual(texts(cpu), []);
});

test('#5506 the stack full: with STVREN 1 the 31st address resets the device, with 0 it sets STKFUL and the 32nd is lost', () => {
  const full = cpuWith(Array(40).fill(['PUSH']));
  steps(full, 30);
  assert.deepEqual([full.mem[R.STKPTR], texts(full)], [30, []]);
  full.mem[0x20] = 7;
  steps(full);
  assert.deepEqual([full.pc, full.mem[R.STKPTR], full.mem[0x20]], [0, 0x80, 7]);
  assert.deepEqual(texts(full), ['warning: PC 0x003C: the 31-level stack is full: the device is reset (STVREN)']);
  const goes = cpuWith(Array(40).fill(['PUSH']), { config: NO_RESET });
  steps(goes, 31);
  assert.deepEqual([goes.mem[R.STKPTR], goes.stack[31], texts(goes)], [0x80 | 31, 62, []]);
  steps(goes, 2);
  assert.deepEqual([goes.mem[R.STKPTR], goes.stack[31], goes.pc], [0x80 | 31, 62, 66]);
  assert.deepEqual(texts(goes), ['warning: PC 0x003E: the 31-level stack is full: the return address is lost']);
  goes.wr(R.STKPTR, 0x5f);   // (its flags are cleared by the program, never set)
  assert.equal(goes.mem[R.STKPTR], 0x1f);
});

test('#5506 the stack empty: a return resets the device with STVREN 1, goes to 0 with 0; STKUNF kept by every reset but a power-on', () => {
  const cpu = cpuWith({ 0x100: [['RETURN']] });
  cpu.pc = 0x100;
  steps(cpu);
  assert.deepEqual([cpu.pc, cpu.mem[R.STKPTR]], [0, 0x40]);
  assert.deepEqual(texts(cpu), ['warning: PC 0x0100: a return with nothing on the stack: the device is reset (STVREN)']);
  cpu.reset('MCLR');
  assert.equal(cpu.mem[R.STKPTR], 0x40);
  cpu.reset('power-on');
  assert.equal(cpu.mem[R.STKPTR], 0);
  const goes = cpuWith({ 0x100: [['RETURN']] }, { config: NO_RESET }), causes = [];
  goes.onReset = (c) => causes.push(c);
  goes.pc = 0x100;
  steps(goes);
  assert.deepEqual([goes.pc, goes.mem[R.STKPTR], causes], [0, 0x40, []]);
  assert.deepEqual(texts(goes), ['warning: PC 0x0100: a return with nothing on the stack: to address 0']);
});

test('#5506 the table reads (section 5.0): the four forms, 2 cycles; the ID locations, the configuration, the device ID; the holes 0', () => {
  const cpu = cpuWith({ 0x1000: [0x2211, 0x4433] }, { ids: [1, 2, 3, 4, 5, 6, 7, 8], config: [0, 0x22] });
  const read = (form, at) => {
    cpu.mem[R.TBLPTRU] = at >> 16; cpu.mem[R.TBLPTRH] = (at >> 8) & 255; cpu.mem[R.TBLPTRL] = at & 255;
    put(cpu, [[`TBLRD${form}`]]);
    const n = cpu.step();
    return [n, cpu.mem[R.TABLAT], cpu.mem[R.TBLPTRU] * 65536 + cpu.mem[R.TBLPTRH] * 256 + cpu.mem[R.TBLPTRL]];
  };
  assert.deepEqual(read('*', 0x1001), [2, 0x22, 0x1001]);
  assert.deepEqual(read('*+', 0x1000), [2, 0x11, 0x1001]);
  assert.deepEqual(read('*-', 0x1002), [2, 0x33, 0x1001]);
  assert.deepEqual(read('+*', 0x1002), [2, 0x44, 0x1003]);
  assert.deepEqual(read('*+', 0x10ff), [2, 0xff, 0x1100]);
  assert.deepEqual(read('*', 0x200007), [2, 8, 0x200007]);
  assert.deepEqual([read('*', 0x300001)[1], read('*', 0x300006)[1]], [0x22, 0x85]);
  assert.deepEqual([read('*', 0x3ffffe)[1], read('*', 0x3fffff)[1]], [0x20, 0x04]);
  assert.deepEqual([read('*', 0x8000)[1], read('*', 0x200008)[1], read('*', 0x30000e)[1]], [0, 0, 0]);
  assert.deepEqual(texts(cpu), []);
});

test('#5506 a block protected from the others\' table reads gives 0 to them, its bytes to itself (section 19.4.1)', () => {
  const config = [, , , , , , , , , , , , 0x0d, 0x00];   // EBTR1 0, EBTRB 0
  const cpu = cpuWith({ 0x100: [0x1234], 0x2100: [0x5678], 0x4100: [0x9abc] }, { config });
  const from = (pc, at) => { cpu.mem[R.TBLPTRH] = at >> 8; cpu.mem[R.TBLPTRL] = at & 255; put(cpu, [['TBLRD*']], pc); cpu.step(); return cpu.mem[R.TABLAT]; };
  assert.deepEqual([from(0x0, 0x2100), from(0x2000, 0x2100), from(0x4000, 0x2100)], [0, 0x78, 0]);
  assert.deepEqual([from(0x0, 0x100), from(0x200, 0x100)], [0x34, 0]);
  assert.equal(from(0x0, 0x4100), 0xbc);
});

test('#5506 the table writes (section 5.2.4) fill the eight holding registers by the pointer\'s low 3 bits; the memory is as it was', () => {
  const cpu = cpuWith([]);
  assert.deepEqual([...cpu.holding], Array(8).fill(0xff));
  cpu.mem[R.TBLPTRL] = 6; cpu.mem[R.TBLPTRH] = 0x10;
  for (const [form, v] of [['*+', 1], ['*-', 2], ['+*', 3], ['*', 4]]) {
    cpu.mem[R.TABLAT] = v;
    put(cpu, [[`TBLWT${form}`]]);
    assert.equal(cpu.step(), 2);
  }
  assert.deepEqual([[...cpu.holding], cpu.mem[R.TBLPTRL], cpu.prog[0x803]], [[255, 255, 255, 255, 255, 255, 1, 4], 7, 0xffff]);
  assert.deepEqual(texts(cpu), []);
});

test('#5506 erased memory is NOPs, past the memory too, each said once; no opcode of the set: a NOP, said', () => {
  const cpu = cpuWith({ 0: [0x0014, 0x0110, 0xe812, 0xee30, 0x0014, 0xf123, ['GOTO', 0x7ffc]] });
  cpu.w = 3;
  assert.equal(steps(cpu, 6), 6);
  assert.deepEqual([cpu.pc, cpu.w], [12, 3]);
  steps(cpu, 5);
  assert.equal(cpu.pc, 0x8004);
  assert.deepEqual(texts(cpu), [
    'warning: PC 0x0000: no instruction has this opcode (0x0014): done as a NOP',
    'warning: PC 0x0002: no instruction has this opcode (0x0110): done as a NOP',
    'warning: PC 0x0004: no instruction has this opcode (0xE812): done as a NOP',
    'warning: PC 0x0006: no instruction has this opcode (0xEE30): done as a NOP',
    'warning: PC 0x7FFC: the program runs into erased program memory',
    'warning: PC 0x8000: the program runs past the PIC18F452\'s program memory',
  ]);
  const cut = cpuWith([op('GOTO', 0x40)[0], 0x0020]);
  steps(cut);
  assert.deepEqual([cut.pc, texts(cut)], [0x4040, ['warning: PC 0x0000: the instruction\'s second word, 0x0020, does not start with 1111']]);
});

// ---- the interrupts (section 8.0)
// an interrupt's flag set `at` cycles from now: how many cycles from it to the vector's instruction
function latency(lines, at, rcon, vector, intcon) {
  const cpu = cpuWith({ 8: nops(1), 0x18: nops(1), 0x100: lines });
  cpu.pc = 0x100; cpu.w = 0x42; cpu.mem[R.BSR] = 3; cpu.mem[R.STATUS] = 0x15;
  cpu.mem[R.INTCON] = intcon; cpu.mem[R.RCON] |= rcon; cpu.mem[R.PIE1] = 1; cpu.mem[R.IPR1] = vector === 8 ? 1 : 0;
  cpu.addClockEvent(() => cpu.setFlag(R.PIR1, 1), at);
  while (cpu.pc !== vector) { assert.ok(cpu.cycles < 50); cpu.step(); }
  assert.deepEqual([...cpu.fast], [0x42, 0x15, 3]);
  return [cpu.cycles - at, cpu.stack[1], cpu.mem[R.INTCON]];
}
test('#5506 an interrupt: 3 cycles to its vector for one and two-cycle instructions, the PC and the fast registers saved, its enable cleared', () => {
  const gotos = Array.from({ length: 20 }, () => ['BRA', 0]);
  for (const [rcon, vector, intcon, left] of [[0, 8, 0xc0, 0x40], [0x80, 8, 0x80, 0], [0x80, 0x18, 0xc0, 0x80]]) {
    assert.deepEqual(latency(nops(20), 5, rcon, vector, intcon), [3, 0x10c, left]);
    assert.deepEqual(latency(gotos, 8, rcon, vector, intcon), [3, 0x10a, left], 'at a BRA\'s first cycle');
    assert.deepEqual(latency(gotos, 9, rcon, vector, intcon), [3, 0x10a, left], 'at its second');
  }
});

// every source: [its flag's register and bit, its enable's, its priority's]
const SOURCES = [
  ['TMR0', 'INTCON', 2, 'INTCON', 5, 'INTCON2', 2], ['RB', 'INTCON', 0, 'INTCON', 3, 'INTCON2', 0],
  ['INT1', 'INTCON3', 0, 'INTCON3', 3, 'INTCON3', 6], ['INT2', 'INTCON3', 1, 'INTCON3', 4, 'INTCON3', 7],
  ...[0, 1, 2, 3, 4, 5, 6, 7].map((b) => [`PIR1.${b}`, 'PIR1', b, 'PIE1', b, 'IPR1', b]),
  ...[0, 1, 2, 3, 4].map((b) => [`PIR2.${b}`, 'PIR2', b, 'PIE2', b, 'IPR2', b]),
];
function goesTo(set, { ipen, gieh, giel }) {
  const cpu = cpuWith(nops(30));
  for (const r of ['INTCON2', 'INTCON3', 'IPR1', 'IPR2']) cpu.mem[R[r]] = 0;
  for (const [r, b] of set) cpu.mem[R[r]] |= 1 << b;
  cpu.mem[R.INTCON] |= (gieh ? 0x80 : 0) | (giel ? 0x40 : 0);
  cpu.mem[R.RCON] |= ipen ? 0x80 : 0;
  cpu.irqDirty = true;
  steps(cpu, 2);
  return cpu.mem[R.STKPTR] ? cpu.pc : null;
}
test('#5506 each source with IPEN 1: by its priority bit to 0x0008 or 0x0018, GIEH for both, GIEL for the low; its flag and its enable needed', () => {
  for (const [name, fr, fb, er, eb, pr, pb] of SOURCES) for (const high of [0, 1]) for (const gieh of [0, 1]) for (const giel of [0, 1]) {
    const set = [[fr, fb], [er, eb], ...(high ? [[pr, pb]] : [])], on = { ipen: 1, gieh, giel };
    assert.equal(goesTo(set, on), !gieh ? null : high ? 8 : giel ? 0x18 : null, `${name} ${high} ${gieh} ${giel}`);
    assert.equal(goesTo(set.slice(1), on), null, `${name}: no flag`);
    assert.equal(goesTo(set.filter((_, i) => i !== 1), on), null, `${name}: not enabled`);
  }
  assert.equal(goesTo([['INTCON', 1], ['INTCON', 4]], { ipen: 1, gieh: 1, giel: 0 }), 8, 'INT0: always the high priority');
});
test('#5506 with IPEN 0 all go to 0x0008, whatever the priority bits: GIE for all, PEIE for the peripherals\'', () => {
  for (const [name, fr, fb, er, eb, pr, pb] of SOURCES) for (const high of [0, 1]) for (const gieh of [0, 1]) for (const giel of [0, 1]) {
    const set = [[fr, fb], [er, eb], ...(high ? [[pr, pb]] : [])];
    assert.equal(goesTo(set, { ipen: 0, gieh, giel }), gieh && (giel || !name.startsWith('PIR')) ? 8 : null, `${name} ${high} ${gieh} ${giel}`);
  }
  assert.equal(goesTo([['INTCON', 1], ['INTCON', 4]], { ipen: 0, gieh: 1, giel: 0 }), 8);
});

test('#5506 a high priority interrupt comes in the low one\'s routine, not the other way; RETFIE sets the one it returns from', () => {
  const cpu = cpuWith({ 0: nops(4), 8: [['BCF', 0xf2, 1], ['RETFIE', 0]], 0x18: [['BCF', 0x9e, 0], ['NOP'], ['RETFIE', 0]] });
  cpu.mem[R.RCON] |= 0x80; cpu.mem[R.IPR1] = 0; cpu.mem[R.PIE1] = 1; cpu.mem[R.INTCON] = 0xd0;
  cpu.setFlag(R.PIR1, 1);
  steps(cpu, 2);
  assert.deepEqual([cpu.pc, cpu.mem[R.INTCON]], [0x18, 0x90]);
  cpu.setFlag(R.INTCON, 2);
  steps(cpu, 2);
  assert.deepEqual([cpu.pc, cpu.mem[R.INTCON], cpu.stack[2]], [8, 0x12, 0x1a]);
  cpu.setFlag(R.PIR1, 1);   // (the low one's again: it waits for both returns)
  steps(cpu, 2);
  assert.deepEqual([cpu.pc, cpu.mem[R.INTCON]], [0x1a, 0x90]);
  steps(cpu, 2);
  assert.deepEqual([cpu.pc, cpu.mem[R.INTCON]], [2, 0xd0]);
  steps(cpu, 2);
  assert.deepEqual([cpu.pc, cpu.stack[1]], [0x18, 4]);
  // both at once: the high one first, then the low one
  const both = cpuWith({ 0: nops(4), 8: [['BCF', 0xf2, 1], ['RETFIE', 1]], 0x18: nops(1) });
  both.mem[R.RCON] |= 0x80; both.mem[R.IPR1] = 0; both.mem[R.PIE1] = 1; both.mem[R.INTCON] = 0xd2;
  both.mem[R.PIR1] = 1; both.irqDirty = true;
  steps(both, 2);
  assert.equal(both.pc, 8);
  steps(both, 4);
  assert.deepEqual([both.pc, both.stack[1]], [0x18, 4]);
  assert.deepEqual([...texts(cpu), ...texts(both)], []);
});

test('#5506 RETFIE 1 gives back WREG, STATUS and BSR; GIE cleared by the instruction before the entry: no interrupt', () => {
  const cpu = cpuWith({ 0: nops(4), 8: [['CLRF', 0xf2], ['MOVLB', 5], ['ADDLW', 0xff], ['RETFIE', 1]] });
  cpu.w = 0x10; cpu.mem[R.STATUS] = OV; cpu.mem[R.BSR] = 1; cpu.mem[R.INTCON] = 0x90;
  cpu.setFlag(R.INTCON, 2);
  steps(cpu, 5);
  assert.deepEqual([cpu.w, cpu.mem[R.BSR]], [0x0f, 5]);
  assert.deepEqual([steps(cpu), cpu.pc, cpu.w, cpu.mem[R.STATUS], cpu.mem[R.BSR], cpu.mem[R.INTCON]], [2, 2, 0x10, OV, 1, 0x80]);
  const off = cpuWith([['BCF', 0xf2, 7], ...nops(3)]);
  off.mem[R.INTCON] = 0x90;
  off.setFlag(R.INTCON, 2);
  steps(off, 3);
  assert.deepEqual([off.pc, off.mem[R.STKPTR]], [6, 0]);
});

// ---- Sleep, the watchdog and the resets
const LP = 0, XT = 1, HSPLL = 6, EC = 4;
test('#5506 Sleep (section 19.3): TO 1, PD 0; woken by an enabled flag after the crystal\'s start-up, the next instruction run, then the vector if GIE', () => {
  for (const [fosc, startUp] of [[EC, 0], [LP, 256], [XT, 256], [HSPLL, 1024]]) for (const gie of [0, 0x80]) {
    const cpu = cpuWith({ 0: [['SLEEP'], ['INCF', 0x20, 1], ...nops(2)], 8: nops(1) }, { config: [0, fosc] }), calls = [];
    cpu.onClrwdt = () => calls.push('clrwdt'); cpu.onSleep = () => calls.push('sleep'); cpu.onWake = () => calls.push('wake');
    cpu.mem[R.RCON] = 0x17; cpu.mem[R.INTCON] = gie | 0x10;
    cpu.addClockEvent(() => cpu.setFlag(R.INTCON, 2), 1000);
    steps(cpu, 2);
    assert.deepEqual([cpu.cycles, cpu.sleeping, cpu.mem[R.RCON]], [1000, true, 0x1b]);
    steps(cpu, 2);
    assert.deepEqual([cpu.cycles, cpu.pc, cpu.mem[0x20]], [1001 + startUp, 4, 1]);
    steps(cpu);
    assert.deepEqual([cpu.pc, cpu.cycles], gie ? [8, 1003 + startUp] : [6, 1002 + startUp]);
    assert.deepEqual(calls, ['clrwdt', 'sleep', 'wake']);
  }
  // a flag not enabled does not wake it; one already set makes SLEEP a NOP, TO and PD kept
  const cpu = cpuWith([['SLEEP'], ...nops(2)]);
  cpu.addClockEvent(() => cpu.setFlag(R.INTCON, 2), 100);
  steps(cpu, 4);
  assert.equal(cpu.sleeping, true);
  const nop = cpuWith([['SLEEP'], ...nops(2)]);
  nop.mem[R.INTCON] = 0x12;
  steps(nop);
  assert.deepEqual([nop.sleeping, nop.pc, nop.mem[R.RCON]], [false, 2, 0x1c]);
});

test('#5506 a peripheral\'s flag wakes it with IPEN 0 only with PEIE, with IPEN 1 whatever GIEL is; the core\'s own always (figure 8-1)', () => {
  const woken = (ipen, intcon, reg) => {
    const cpu = cpuWith([['SLEEP'], ...nops(4)], { config: [0, EC] });
    cpu.mem[R.RCON] |= ipen << 7; cpu.mem[R.INTCON] = intcon | 0x10; cpu.mem[R.PIE1] = 1;
    cpu.addClockEvent(() => cpu.setFlag(R[reg], reg === 'PIR1' ? 1 : 2), 20);
    steps(cpu, 5);
    return !cpu.sleeping;
  };
  for (const priority of [0, 1]) for (const [peie, want] of [[0, priority === 1], [0x40, true]]) {
    assert.equal(woken(priority, peie, 'PIR1'), want, `IPEN ${priority} PEIE ${peie}`);
    assert.equal(woken(priority, peie, 'INTCON'), true);
  }
});

test('#5506 the watchdog\'s time-out resets, or wakes from Sleep; CLRWDT sets TO and PD', () => {
  const cpu = cpuWith([['CLRWDT'], ['SLEEP'], ['NOP']], { config: [0, EC] }), causes = [];
  let cleared = 0;
  cpu.onClrwdt = () => cleared++; cpu.onReset = (c) => causes.push(c);
  cpu.mem[R.RCON] = 0x13;
  assert.equal(steps(cpu), 1);
  assert.deepEqual([cleared, cpu.mem[R.RCON]], [1, 0x1f]);
  steps(cpu);
  cpu.watchdog();
  assert.deepEqual([cpu.sleeping, cpu.pc, cpu.mem[R.RCON], cleared, causes], [false, 4, 0x13, 2, []]);
  cpu.watchdog();
  assert.deepEqual([cpu.pc, cpu.mem[R.RCON], causes], [0, 0x17, ['watchdog']]);
});

test('#5506 the resets (tables 3-2, 3-3): RCON says which, what each clears and what it leaves', () => {
  const after = (cause, setup = () => {}) => {
    const cpu = cpuWith([['SLEEP']], { config: [0, EC] });
    for (const a of device.PIC18F452.sfrs) if (a !== R.STKPTR) cpu.mem[a] = 0xff & (cpu.device.writable[a] || 0xff);
    cpu.mem[0x20] = 0x5f; cpu.mem[R.RCON] = 0x9f; cpu.mem[R.INTCON] = 0; cpu.pc = 0;
    setup(cpu);
    cpu.reset(cause);
    return cpu;
  };
  const rcon = (cause, setup) => after(cause, setup).mem[R.RCON];
  assert.deepEqual(['power-on', 'brown-out', 'MCLR', 'watchdog', 'RESET', 'stack-full', 'stack-underflow'].map((c) => rcon(c)), [0x1c, 0x1e, 0x1f, 0x17, 0x0f, 0x1f, 0x1f]);
  assert.equal(rcon('MCLR', (cpu) => { cpu.sleeping = true; }), 0x1b);
  const see = (cpu) => [0x20, R.WREG, R.FSR0L, R.FSR0H, R.BSR, R.STATUS, R.PCLATH, R.TRISA, R.TRISB, R.LATB, R.T0CON, R.T1CON, R.T3CON, R.TMR0H, R.TMR0L, R.TMR1L, R.TMR2, R.PR2, R.IPR1, R.PIE1, R.INTCON2, R.INTCON3].map((a) => cpu.mem[a]);
  const warm = [0x5f, 0xff, 0xff, 0x0f, 0, 0x1f, 0, 0x7f, 0xff, 0xff, 0xff, 0xbf, 0xff, 0xff, 0xff, 0xff, 0, 0xff, 0xff, 0, 0xf5, 0xc0];
  for (const c of ['MCLR', 'watchdog', 'RESET', 'stack-full']) assert.deepEqual(see(after(c)), warm, c);
  const cold = [0, 0, 0, 0, 0, 0, 0, 0x7f, 0xff, 0, 0xff, 0, 0, 0, 0, 0, 0, 0xff, 0xff, 0, 0xf5, 0xc0];
  assert.deepEqual(see(after('power-on')), cold);
  assert.deepEqual(see(after('brown-out')), [0x5f, ...cold.slice(1)]);
  // the instruction
  const cpu = cpuWith({ 0x40: [['RESET']] });
  cpu.mem[R.RCON] = 0x1f; cpu.pc = 0x40;
  assert.deepEqual([steps(cpu), cpu.pc, cpu.mem[R.RCON]], [1, 0, 0x0f]);
  assert.deepEqual(texts(cpu), []);
});

test('#5506 a peripheral\'s hooks (a read-modify-write reads first, MOVWF too) and its clock events, each at its own time', () => {
  const cpu = cpuWith([['BSF', 0x81, 0], ['MOVWF', 0x81], ['MOVF', 0x81, 0], ['MOVWF', 0x8b], ['MOVFF', 0x20, R.PORTB], ['BRA', -1]]);
  const seen = [];
  cpu.readHooks[R.PORTB] = () => { seen.push('r'); return 0x80; };
  cpu.writeHooks[R.PORTB] = (v, old) => { seen.push([v, old, cpu.now]); return true; };
  cpu.writeHooks[R.LATC] = () => false;
  cpu.w = 7;
  steps(cpu, 5);
  assert.deepEqual([seen, cpu.mem[R.PORTB], cpu.mem[R.LATC]], [['r', [0x81, 0, 1], 'r', [7, 0, 2], 'r', [0, 0, 6]], 0, 0x80]);
  const times = [], late = () => times.push('never');
  const every = () => { times.push(cpu.eventAt); if (times.length < 3) cpu.addClockEvent(every, 3); };
  cpu.addClockEvent(late, 50);
  cpu.addClockEvent(every, 1);
  assert.ok(cpu.clearClockEvent(late));
  assert.ok(!cpu.clearClockEvent(late));
  cpu.run(20);
  assert.deepEqual(times, [7, 10, 13], 'not at the BRAs\' ends (8, 10, 14)');
});

test('#5506 the state saved and restored: the same run again', () => {
  const cpu = cpuWith([['INCF', 0x20, 1], ['RLCF', 0x21, 1], ['CALL', 0x0c, 1], ['TBLWT*+'], ['BRA', -6], ['ADDWF', 0x20, 0], ['RETURN', 1]]);
  cpu.mem[0x21] = 0x91;
  cpu.run(100);
  const s = cpu.save();
  const run = () => { cpu.run(333); return [cpu.cycles, cpu.pc, [...cpu.mem], [...cpu.stack], [...cpu.fast], [...cpu.holding]]; };
  const first = run();
  cpu.restore(s);
  assert.deepEqual(run(), first);
  assert.deepEqual(texts(cpu), []);
});
