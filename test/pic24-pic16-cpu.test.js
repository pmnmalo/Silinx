// The mid-range PIC's core (#5506, packages/silinx-pic24/src/pic16): the 35 instructions, their flags and cycles, on
// every value against a reference computed here bit by bit; the banks and indirect addressing; STATUS and PCL as
// destinations; the stack; the interrupts and their latency; Sleep, the watchdog and the resets. The expected values
// are the PIC16F87XA data sheet's (DS39582C), by section. Its warnings, exact.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpuWith, op, steps, texts, R, TABLE } from './pic24-pic16-lib.mjs';
import { device } from '../packages/silinx-pic24/src/pic16/index.js';

const C = 1, DC = 2, Z = 4, PD = 8, TO = 16;
const st = (cpu) => cpu.mem[R.STATUS] & (C | DC | Z);

// a ripple adder: the sum, the carries out of bits 7 and 3
function adder(a, b, c) {
  let sum = 0, dc = 0;
  for (let i = 0; i < 8; i++) {
    const x = (a >> i) & 1, y = (b >> i) & 1;
    sum |= (x ^ y ^ c) << i;
    c = (x & y) | (c & (x ^ y));
    if (i === 3) dc = c;
  }
  return { res: sum, st: (c ? C : 0) | (dc ? DC : 0) | (sum === 0 ? Z : 0) };
}
const logic = (res) => ({ res, st: res === 0 ? Z : 0, mask: Z });

test('#5506 every instruction of table 15-2 has its opcode, 35 of them, none shared', () => {
  assert.equal(Object.keys(TABLE).length, 35);
  assert.deepEqual([op('ADDWF', 0x20, 1), op('BSF', 3, 5), op('GOTO', 0x7ff), op('MOVLW', 0x5a), op('CLRF', 0x7f)], [0x07a0, 0x1683, 0x2fff, 0x305a, 0x01ff]);
});

test('#5506 the two-operand instructions on every pair of values: the result, C, DC and Z, W or f, 1 cycle', () => {
  const REF = {
    ADDWF: (w, f) => adder(f, w, 0), SUBWF: (w, f) => adder(f, ~w & 0xff, 1),
    ANDWF: (w, f) => logic(f & w), IORWF: (w, f) => logic(f | w), XORWF: (w, f) => logic(f ^ w),
    ADDLW: (w, k) => adder(w, k, 0), SUBLW: (w, k) => adder(k, ~w & 0xff, 1),
    ANDLW: (w, k) => logic(w & k), IORLW: (w, k) => logic(w | k), XORLW: (w, k) => logic(w ^ k),
  };
  const cpu = cpuWith([]);
  for (const [name, ref] of Object.entries(REF)) {
    const literal = name.endsWith('LW'), codes = literal ? [] : [op(name, 0x20, 0), op(name, 0x20, 1)];
    for (let w = 0; w < 256; w++) for (let v = 0; v < 256; v++) {
      const want = ref(w, v), mask = want.mask ?? (C | DC | Z);
      for (let d = 0; d < (literal ? 1 : 2); d++) {
        const before = (w ^ v) & 7;   // (the flags it does not affect stay)
        cpu.prog[0] = literal ? op(name, v) : codes[d];
        cpu.pc = 0; cpu.w = w; cpu.mem[0x20] = v; cpu.mem[R.STATUS] = TO | PD | before;
        const n = cpu.step();
        const got = [n, d ? cpu.mem[0x20] : cpu.w, st(cpu), d ? cpu.w : cpu.mem[0x20]];
        const exp = [1, want.res, (want.st & mask) | (before & ~mask), d ? w : v];
        if (got.join() !== exp.join()) assert.deepEqual(got, exp, `${name} w=${w} v=${v} d=${d}`);
      }
    }
  }
  assert.deepEqual(texts(cpu), []);
});

test('#5506 the one-operand instructions on every value, C 0 and 1, to W and to f; the skips take 2 cycles', () => {
  const none = (res) => ({ res, st: 0, mask: 0 });
  const REF = {
    COMF: (f) => logic(255 - f), DECF: (f) => logic((f + 255) % 256), INCF: (f) => logic((f + 1) % 256), MOVF: (f) => logic(f),
    SWAPF: (f) => none((f % 16) * 16 + Math.floor(f / 16)),
    RLF: (f, c) => ({ res: (f * 2) % 256 + c, st: f > 127 ? C : 0, mask: C }),
    RRF: (f, c) => ({ res: Math.floor(f / 2) + 128 * c, st: f % 2 ? C : 0, mask: C }),
    DECFSZ: (f) => ({ ...none((f + 255) % 256), skip: f === 1 }), INCFSZ: (f) => ({ ...none((f + 1) % 256), skip: f === 255 }),
  };
  const cpu = cpuWith([]);
  for (const [name, ref] of Object.entries(REF)) for (let f = 0; f < 256; f++) for (let before = 0; before < 8; before++) for (let d = 0; d < 2; d++) {
    const want = ref(f, before & 1);
    cpu.prog[0] = op(name, 0x20, d);
    cpu.pc = 0; cpu.w = 0xa5; cpu.mem[0x20] = f; cpu.mem[R.STATUS] = TO | PD | before;
    const n = cpu.step();
    assert.deepEqual([n, cpu.pc, d ? cpu.mem[0x20] : cpu.w, d ? cpu.w : cpu.mem[0x20], st(cpu)],
      [want.skip ? 2 : 1, want.skip ? 2 : 1, want.res, d ? 0xa5 : f, (want.st & want.mask) | (before & ~want.mask)], `${name} ${f} C,DC,Z=${before} d=${d}`);
  }
});

test('#5506 the bit instructions on every bit; CLRF, CLRW, MOVWF, MOVLW, NOP and its other encodings', () => {
  const cpu = cpuWith([]);
  const run = (word, f = 0) => { cpu.prog[0] = word; cpu.pc = 0; cpu.mem[0x20] = f; cpu.mem[R.STATUS] = TO | PD | C | DC; const n = cpu.step(); return [n, cpu.pc, cpu.mem[0x20], st(cpu)]; };
  for (let b = 0; b < 8; b++) for (const f of [0, 0xff, 0x5a, 0xa5]) {
    const m = 2 ** b, set = Math.floor(f / m) % 2 === 1;
    assert.deepEqual(run(op('BCF', 0x20, b), f), [1, 1, set ? f - m : f, C | DC]);
    assert.deepEqual(run(op('BSF', 0x20, b), f), [1, 1, set ? f : f + m, C | DC]);
    assert.deepEqual(run(op('BTFSC', 0x20, b), f), set ? [1, 1, f, C | DC] : [2, 2, f, C | DC]);
    assert.deepEqual(run(op('BTFSS', 0x20, b), f), set ? [2, 2, f, C | DC] : [1, 1, f, C | DC]);
  }
  cpu.w = 0x77;
  assert.deepEqual(run(op('CLRF', 0x20), 9), [1, 1, 0, C | DC | Z]);
  assert.deepEqual(run(op('MOVWF', 0x20), 9), [1, 1, 0x77, C | DC]);
  for (const nop of [0x0000, 0x0020, 0x0040, 0x0060]) assert.deepEqual(run(nop, 9), [1, 1, 9, C | DC]);
  assert.deepEqual([run(op('CLRW'), 9), cpu.w], [[1, 1, 9, C | DC | Z], 0]);
  for (const x of [0, 0x100, 0x200, 0x300]) { run(op('MOVLW', 0x3c) | x); assert.equal(cpu.w, 0x3c); }   // (its don't cares)
  assert.deepEqual(texts(cpu), []);
});

test('#5506 the register file (figure 2-3): 368 bytes, 0x70-0x7F and the core\'s registers in every bank, the holes read 0', () => {
  const { map, writable, sfrs } = device.PIC16F877A;
  const ram = new Set([...map].filter((a) => a >= 0 && !sfrs.includes(a)));
  assert.equal(ram.size, 368);
  for (const [a, b] of [[0x170, 0x70], [0x1ff, 0x7f], [0xf5, 0x75], [0x103, 3], [0x18b, 0x0b], [0x101, 1], [0x186, 0x86], [0x181, 0x81], [0x106, 6]]) assert.equal(map[a], b, a.toString(16));
  for (const hole of [0x00, 0x80, 0x100, 0x180, 0x8f, 0x90, 0x95, 0x97, 0x9a, 0x9b, 0x105, 0x107, 0x109, 0x185, 0x187, 0x189, 0x18e, 0x18f]) assert.equal(map[hole], -1, hole.toString(16));
  assert.equal(writable[0x20], 0xff);
  // by the bank bits: 0x20 in each bank a byte of its own, 0x7F the same one
  const cpu = cpuWith([]);
  for (let bank = 0; bank < 4; bank++) {
    cpu.prog.set([op('MOVWF', 0x20), op('MOVWF', 0x7f)]);
    cpu.pc = 0; cpu.w = 0x40 + bank; cpu.mem[R.STATUS] = bank << 5;
    steps(cpu, 2);
  }
  assert.deepEqual([0x20, 0xa0, 0x120, 0x1a0, 0x7f, 0xff].map((a) => cpu.mem[a]), [0x40, 0x41, 0x42, 0x43, 0x43, 0]);
  // a hole: a write lost, Z by the 0 read
  cpu.prog.set([op('MOVWF', 0x05), op('MOVF', 0x05, 0)]);
  cpu.pc = 0; cpu.w = 9; cpu.mem[R.STATUS] = 0x40;   // (0x105)
  steps(cpu, 2);
  assert.deepEqual([cpu.w, st(cpu)], [0, Z]);
});

test('#5506 INDF: the register at IRP:FSR, 0 through itself (section 2.5); the data sheet\'s example 2-2 clears 0x20-0x2F', () => {
  const cpu = cpuWith([['MOVLW', 0x20], ['MOVWF', 4], ['CLRF', 0], ['INCF', 4, 1], ['BTFSS', 4, 4], ['GOTO', 2], ['NOP']]);
  cpu.mem.fill(0xee, 0x1f + 1, 0x32);
  while (cpu.pc !== 6) cpu.step();
  assert.deepEqual([...cpu.mem.slice(0x20, 0x32)], [...Array(16).fill(0), 0xee, 0xee]);
  assert.equal(cpu.cycles, 2 + 15 * 5 + 4);   // (15 loops of 1+1+1+2, the last 1+1+2: it skips the GOTO)
  const at = (irp, fsr, word, w = 0) => { cpu.prog[0] = word; cpu.pc = 0; cpu.w = w; cpu.mem[R.STATUS] = irp << 7; cpu.mem[R.FSR] = fsr; cpu.step(); };
  at(1, 0x20, op('MOVWF', 0), 0x99);
  assert.equal(cpu.mem[0x120], 0x99);
  at(1, 0xa0, op('MOVWF', 0), 0x98);
  assert.equal(cpu.mem[0x1a0], 0x98);
  at(0, 0, op('MOVF', 0, 0), 5);
  assert.deepEqual([cpu.w, st(cpu)], [0, Z]);
  at(0, 0x80, op('INCF', 0, 1));
  assert.deepEqual([st(cpu), cpu.mem[R.FSR]], [0, 0x80], 'a write through itself is lost');
  at(0, R.FSR, op('MOVWF', 0), 0x33);
  assert.equal(cpu.mem[R.FSR], 0x33);
});

test('#5506 STATUS as a destination (register 2-1): TO and PD kept, Z, DC and C the instruction\'s own', () => {
  const cpu = cpuWith([]);
  const run = (word, status, w = 0) => { cpu.prog[0] = word; cpu.pc = 0; cpu.w = w; cpu.mem[R.STATUS] = status; cpu.step(); return cpu.mem[R.STATUS]; };
  assert.equal(run(op('CLRF', 3), 0xff), 0x1f, 'CLRF STATUS: 000u u1uu');
  assert.equal(run(op('CLRF', 3), 0xe0), 0x04);
  assert.equal(run(op('MOVWF', 3), 0x00, 0xff), 0xe7);
  assert.equal(run(op('MOVWF', 3), 0x18, 0x00), 0x18);
  assert.equal(run(op('BSF', 3, 5), 0x1c), 0x3c);
  assert.equal(run(op('BCF', 3, 4), 0x1c), 0x1c, 'TO is not writable');
  assert.equal(run(op('SWAPF', 3, 1), 0x1a), 0xb9 & 0xe7 | 0x18);
  assert.equal(run(op('IORWF', 3, 1), 0x18, 0x07), 0x18, 'no flag written; Z the result\'s');
  assert.equal(run(op('RLF', 3, 1), 0x9a), 0x3b, 'bits 7-5 the rotated ones, C the bit out, DC kept');
});

test('#5506 the read-only bits of the special function registers stay as they are', () => {
  const cpu = cpuWith([]);
  for (const [name, all] of [['PIR1', 0xcf], ['PIR2', 0x59], ['TXSTA', 0xf7], ['RCSTA', 0xf8], ['TRISE', 0x37], ['PCLATH', 0x1f], ['SSPSTAT', 0xc0], ['T2CON', 0x7f], ['RCREG', 0], ['EECON2', 0]]) {
    cpu.wr(R[name], 0xff);
    assert.equal(cpu.rd(R[name]), all, name);
    cpu.mem[R.INTCON] = 0;
  }
});

test('#5506 PCL (section 2.3): read as the next instruction\'s, a write takes PCLATH<4:0> and 2 cycles; a RETLW table', () => {
  const cpu = cpuWith({ 0x120: [['MOVF', 2, 0]], 0x150: [['ADDWF', 2, 1], ['RETLW', 0x11], ['RETLW', 0x22], ['RETLW', 0x33]] });
  cpu.pc = 0x120;
  assert.deepEqual([steps(cpu), cpu.w], [1, 0x21]);
  cpu.mem[R.PCLATH] = 1;
  cpu.push(0x0007);
  cpu.pc = 0x150; cpu.w = 2;
  assert.deepEqual([steps(cpu), cpu.pc], [2, 0x153]);
  assert.deepEqual([steps(cpu), cpu.pc, cpu.w], [2, 7, 0x33]);
  // PCLATH not set: the table's call goes to page 0 (the usual mistake)
  cpu.mem[R.PCLATH] = 0; cpu.pc = 0x150; cpu.w = 2;
  steps(cpu);
  assert.equal(cpu.pc, 0x053);
  assert.deepEqual(texts(cpu), []);
});

test('#5506 CALL and GOTO take PCLATH<4:3>, RETURN the 13 bits pushed, PCLATH kept (section 2.4, example 2-1)', () => {
  const cpu = cpuWith({ 0x500: [['BCF', 0x0a, 4], ['BSF', 0x0a, 3], ['CALL', 0x100]], 0x900: [['RETURN']], 0x503: [['GOTO', 0x7ff]] });
  cpu.pc = 0x500;
  assert.deepEqual([steps(cpu, 3), cpu.pc], [4, 0x900]);
  assert.deepEqual([steps(cpu), cpu.pc, cpu.mem[R.PCLATH]], [2, 0x503, 8]);
  assert.deepEqual([steps(cpu), cpu.pc], [2, 0xfff]);
});

test('#5506 the 8-level stack is circular (section 2.3.2): the ninth address over the first, both ends said once', () => {
  const cpu = cpuWith({});
  for (let i = 1; i <= 8; i++) cpu.push(i);
  assert.deepEqual(texts(cpu), []);
  cpu.push(9);
  cpu.push(10);
  assert.deepEqual(Array.from({ length: 8 }, () => cpu.pop()), [10, 9, 8, 7, 6, 5, 4, 3]);
  assert.deepEqual(texts(cpu), ['warning: PC 0x0000: a ninth return address on the 8-level stack: the oldest one is overwritten']);
  cpu.prog[0] = op('RETURN');
  cpu.step();
  assert.equal(cpu.pc, 10);
  assert.deepEqual(texts(cpu).slice(1), ['warning: PC 0x0000: a return with no return address on the stack']);
});

test('#5506 the PC wraps at 8K; erased memory (ADDLW 0xFF) said once; no opcode of the set: a NOP, said', () => {
  const cpu = cpuWith({ 0x1ffe: [['NOP']], 0: [0x0062, 0x0066, 0x3b12, 0x0001, 0x0062, ['GOTO', 0]] });
  cpu.pc = 0x1ffe; cpu.w = 3;
  steps(cpu, 2);
  assert.deepEqual([cpu.pc, cpu.w], [0, 2]);
  assert.equal(steps(cpu, 5), 5);
  assert.deepEqual([cpu.pc, cpu.w], [5, 2]);
  assert.deepEqual(texts(cpu), [
    'warning: PC 0x1FFF: the program runs into erased program memory',
    'warning: PC 0x0000: OPTION is not in the PIC16F87XA\'s instruction set (0x0062): done as a NOP',
    'warning: PC 0x0001: TRIS PORTB is not in the PIC16F87XA\'s instruction set (0x0066): done as a NOP',
    'warning: PC 0x0002: no instruction has this opcode (0x3B12): done as a NOP',
    'warning: PC 0x0003: no instruction has this opcode (0x0001): done as a NOP',
  ]);
});

// an interrupt's flag set `at` cycles from now: how many cycles from it to the vector's instruction
function latency(lines, at) {
  const cpu = cpuWith({ 4: [['NOP']], 0x100: lines });
  cpu.pc = 0x100;
  cpu.mem[R.INTCON] = 0x90;   // GIE, INTE
  cpu.addClockEvent(() => cpu.setFlag(R.INTCON, 0x02), at);
  while (cpu.pc !== 4) cpu.step();
  return [cpu.cycles - at, cpu.stack[0], cpu.mem[R.INTCON]];
}

test('#5506 an interrupt (section 14.11): 3 cycles to the vector for one and two-cycle instructions, the PC pushed, GIE cleared', () => {
  const nops = Array(20).fill(['NOP']);
  assert.deepEqual(latency(nops, 5), [3, 0x106, 0x12]);
  const gotos = Array.from({ length: 20 }, (_, i) => ['GOTO', 0x101 + i]);
  assert.deepEqual(latency(gotos, 8), [3, 0x105, 0x12], 'at a GOTO\'s first cycle');
  assert.deepEqual(latency(gotos, 9), [3, 0x105, 0x12], 'at its second');
});

test('#5506 which flags interrupt: each with its own enable, the peripherals\' with PEIE, all with GIE', () => {
  const entered = (intcon, regs = {}) => {
    const cpu = cpuWith(Array(12).fill(['NOP']));
    for (const [n, v] of Object.entries(regs)) cpu.mem[R[n]] = v;
    cpu.mem[R.INTCON] = intcon;
    cpu.irqDirty = true;
    steps(cpu, 3);
    return cpu.depth === 1;
  };
  for (const [en, flag] of [[0x20, 4], [0x10, 2], [0x08, 1]]) {
    assert.ok(entered(0x80 | en | flag));
    assert.ok(!entered(en | flag), 'GIE 0');
    assert.ok(!entered(0x80 | en), 'no flag');
    assert.ok(!entered(0x80 | (0x38 & ~en) | flag), 'another\'s enable');
  }
  for (let b = 0; b < 8; b++) {
    assert.ok(entered(0xc0, { PIR1: 1 << b, PIE1: 1 << b }));
    assert.ok(!entered(0x80, { PIR1: 1 << b, PIE1: 1 << b }), 'PEIE 0');
    assert.ok(!entered(0xc0, { PIR1: 1 << b, PIE1: 0xff & ~(1 << b) }));
  }
  for (const b of [0, 3, 4, 6]) assert.ok(entered(0xc0, { PIR2: 1 << b, PIE2: 1 << b }));
});

test('#5506 RETFIE: back with GIE set, 2 cycles; a flag left set interrupts again', () => {
  const cpu = cpuWith({ 0: Array(4).fill(['NOP']), 4: [['BCF', 0x0b, 1], ['RETFIE']] });
  cpu.mem[R.INTCON] = 0x90;
  cpu.setFlag(R.INTCON, 2);
  steps(cpu, 3);
  assert.equal(cpu.pc, 5);
  assert.deepEqual([steps(cpu), cpu.pc, cpu.mem[R.INTCON], cpu.depth], [2, 1, 0x90, 0]);
  steps(cpu, 2);
  assert.equal(cpu.pc, 3);
  const again = cpuWith({ 0: Array(4).fill(['NOP']), 4: [['RETFIE']] });
  again.mem[R.INTCON] = 0x90;
  again.setFlag(R.INTCON, 2);
  steps(again, 5);   // (NOP, the entry, RETFIE, a NOP, the entry again)
  assert.deepEqual([again.pc, again.stack[0]], [4, 2]);
  // GIE cleared by the instruction before the entry: no interrupt
  const off = cpuWith([['BCF', 0x0b, 7], ['NOP'], ['NOP']]);
  off.mem[R.INTCON] = 0x90;
  off.setFlag(R.INTCON, 2);
  steps(off, 3);
  assert.deepEqual([off.pc, off.depth], [3, 0]);
});

const SLEEPER = { 0: [['SLEEP'], ['INCF', 0x20, 1], ['NOP'], ['NOP']], 4: [['NOP']] };
test('#5506 Sleep (section 14.14): TO 1, PD 0; woken by an enabled flag, the next instruction run, then the vector if GIE', () => {
  for (const [config, startUp] of [[0x3ffb, 0], [0x3ffa, 256]]) for (const gie of [0, 0x80]) {   // RC; HS: 1024 Tosc more
    const cpu = cpuWith(SLEEPER, { config });
    const calls = [];
    cpu.onClrwdt = () => calls.push('clrwdt'); cpu.onSleep = () => calls.push('sleep'); cpu.onWake = () => calls.push('wake');
    cpu.mem[R.STATUS] = PD; cpu.mem[R.INTCON] = gie | 0x10;
    cpu.addClockEvent(() => cpu.setFlag(R.INTCON, 2), 1000);
    steps(cpu, 2);
    assert.deepEqual([cpu.cycles, cpu.sleeping, cpu.mem[R.STATUS] & 0x18], [1000, true, TO]);
    steps(cpu, 2);
    assert.deepEqual([cpu.cycles, cpu.pc, cpu.mem[0x20]], [1001 + startUp, 2, 1]);
    steps(cpu);
    assert.deepEqual([cpu.pc, cpu.cycles], gie ? [4, 1003 + startUp] : [3, 1002 + startUp]);
    assert.deepEqual(calls, ['clrwdt', 'sleep', 'wake']);
  }
  // a flag not enabled does not wake it; one already set makes SLEEP a NOP, TO and PD kept (section 14.14.2)
  const cpu = cpuWith(SLEEPER);
  cpu.addClockEvent(() => cpu.setFlag(R.INTCON, 2), 100);
  steps(cpu, 4);
  assert.equal(cpu.sleeping, true);
  const nop = cpuWith(SLEEPER);
  nop.mem[R.INTCON] = 0x12;
  steps(nop);
  assert.deepEqual([nop.sleeping, nop.pc, nop.mem[R.STATUS] & 0x18], [false, 1, TO | PD]);
});

test('#5506 the watchdog\'s time-out resets, or wakes from Sleep; CLRWDT; TO and PD say which (table 14-4)', () => {
  const cpu = cpuWith([['CLRWDT'], ['SLEEP'], ['NOP']]);
  let cleared = 0;
  cpu.onClrwdt = () => cleared++;
  cpu.mem[R.STATUS] = 0;
  assert.equal(steps(cpu), 1);
  assert.deepEqual([cleared, cpu.mem[R.STATUS] & 0x18], [1, TO | PD]);
  steps(cpu);
  cpu.watchdog();
  assert.deepEqual([cpu.sleeping, cpu.pc, cpu.mem[R.STATUS] & 0x18, cleared], [false, 2, 0, 2]);
  const causes = [];
  cpu.onReset = (c) => causes.push(c);
  cpu.watchdog();
  assert.deepEqual([cpu.pc, cpu.mem[R.STATUS] & 0x18, causes], [0, PD, ['watchdog']]);
});

test('#5506 the resets (tables 14-5, 14-6): what each clears, what it leaves', () => {
  const dirty = () => {
    const cpu = cpuWith([['SLEEP']]);
    cpu.w = 0x12; cpu.pc = 0x123;
    for (const a of [0x20, 0x1ef, R.FSR, R.TMR1L, R.PORTB, R.PORTA, R.T1CON, R.TRISB, R.PR2, R.TMR2, R.PCLATH, R.INTCON, R.EECON1, R.PIR1]) cpu.mem[a] = 0x5f;
    cpu.mem[R.PCON] = 3; cpu.mem[R.STATUS] = 0xe7 | TO;
    return cpu;
  };
  const see = (cpu) => [0x20, 0x1ef, R.FSR, R.TMR1L, R.PORTB, R.PORTA, R.T1CON, R.TRISB, R.PR2, R.TMR2, R.PCLATH, R.INTCON, R.EECON1, R.PIR1, R.STATUS, R.PCON].map((a) => cpu.mem[a]);
  const warm = [0x5f, 0x5f, 0x5f, 0x5f, 0x5f, 0x10, 0x1f, 0xff, 0xff, 0, 0, 0x01, 0x08, 0];
  let cpu = dirty();
  cpu.reset('MCLR');
  assert.deepEqual([...see(cpu), cpu.w, cpu.pc], [...warm, 0x17, 3, 0x12, 0]);
  cpu = dirty();
  cpu.reset('watchdog');
  assert.deepEqual(see(cpu), [...warm, 0x0f, 3]);
  cpu = dirty();
  cpu.mem[R.INTCON] = 0; cpu.pc = 0;
  steps(cpu);
  cpu.reset('MCLR');
  assert.deepEqual([cpu.mem[R.STATUS], cpu.sleeping], [0x17, false], 'MCLR during Sleep: 0001 0uuu');
  cpu = dirty();
  cpu.reset('brown-out');
  assert.deepEqual(see(cpu), [0x5f, 0x5f, 0, 0, 0, 0, 0, 0xff, 0xff, 0, 0, 0, 0, 0, 0x1f, 2]);
  cpu = dirty();
  cpu.reset('power-on');
  assert.deepEqual([...see(cpu), cpu.w], [0, 0, 0, 0, 0, 0, 0, 0xff, 0xff, 0, 0, 0, 0, 0, 0x18, 1, 0]);
});

test('#5506 a peripheral\'s hooks (a read-modify-write reads first, MOVWF too) and its clock events, each at its own time', () => {
  const cpu = cpuWith([['BSF', 6, 0], ['MOVWF', 6], ['MOVF', 6, 0], ['MOVWF', 7], ['GOTO', 5]]);
  const seen = [];
  cpu.readHooks[R.PORTB] = () => { seen.push('r'); return 0x80; };
  cpu.writeHooks[R.PORTB] = (v, old) => { seen.push([v, old]); return true; };
  cpu.writeHooks[R.PORTC] = () => false;
  cpu.w = 7;
  steps(cpu, 4);
  assert.deepEqual([seen, cpu.mem[R.PORTB], cpu.mem[R.PORTC]], [['r', [0x81, 0], 'r', [7, 0], 'r'], 0, 0x80]);
  const times = [], late = () => times.push('never');
  const every = () => { times.push(cpu.eventAt); if (times.length < 3) cpu.addClockEvent(every, 3); };
  cpu.addClockEvent(late, 50);
  cpu.addClockEvent(every, 1);
  assert.ok(cpu.clearClockEvent(late));
  assert.ok(!cpu.clearClockEvent(late));
  cpu.prog.fill(op('GOTO', 5), 5, 6);
  cpu.run(20);
  assert.deepEqual(times, [5, 8, 11], 'not at the GOTOs\' ends (6, 8, 12)');
});

test('#5506 the state saved and restored: the same run again', () => {
  const cpu = cpuWith([['INCF', 0x20, 1], ['RLF', 0x21, 1], ['CALL', 4], ['GOTO', 0], ['ADDWF', 0x20, 0], ['RETURN']]);
  cpu.mem[0x21] = 0x91;
  cpu.run(100);
  const s = cpu.save();
  const run = () => { cpu.run(333); return [cpu.cycles, cpu.pc, cpu.w, [...cpu.mem], [...cpu.stack], cpu.sp]; };
  const first = run();
  cpu.restore(s);
  assert.deepEqual(run(), first);
});
