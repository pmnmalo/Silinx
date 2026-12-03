// The MSP430 emulator's addressing modes and cycles (#6648): every source and destination mode (SLAU144 §3.3, SLAU445
// §4.4) with its operand, its length and the instruction's MCLK cycles, against TI's tables typed here as the guides
// print them (SLAU144 tables 3-15 and 3-16 for the G2553; SLAU445 tables 4-9 and 4-10 for the FR2433, MOV, BIT and
// CMP one cycle less to memory); the jumps, CALL, RET, PUSH and POP; the constant generators.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { G2553, FR2433, DEVICES, ORG, RAM, cpuWith, exec1 } from './msp430-lib.mjs';

// Format I: source -> [Rm, PC, x(Rm), EDE, &EDE] (the PC destination by BR's forms)
const TABLE_FORMAT1 = {
  [G2553]: { Rn: [1, 2, 4, 4, 4], '@Rn': [2, 2, 5, 5, 5], '@Rn+': [2, 3, 5, 5, 5], '#N': [2, 3, 5, 5, 5], 'x(Rn)': [3, 3, 6, 6, 6], EDE: [3, 3, 6, 6, 6], '&EDE': [3, 3, 6, 6, 6] },
  [FR2433]: { Rn: [1, 3, 4, 4, 4], '@Rn': [2, 4, 5, 5, 5], '@Rn+': [2, 4, 5, 5, 5], '#N': [2, 3, 5, 5, 5], 'x(Rn)': [3, 5, 6, 6, 6], EDE: [3, 5, 6, 6, 6], '&EDE': [3, 5, 6, 6, 6] },
};
// Format II: mode -> [RRA/RRC/SWPB/SXT, PUSH, CALL]
const TABLE_FORMAT2 = {
  [G2553]: { Rn: [1, 3, 4], '@Rn': [3, 4, 4], '@Rn+': [3, 5, 5], '#N': [null, 4, 5], 'x(Rn)': [4, 5, 5], EDE: [4, 5, 5], '&EDE': [4, 5, 5] },
  [FR2433]: { Rn: [1, 3, 4], '@Rn': [3, 3, 4], '@Rn+': [3, 3, 4], '#N': [null, 3, 4], 'x(Rn)': [4, 4, 5], EDE: [4, 4, 5], '&EDE': [4, 4, 6] },
};

for (const device of DEVICES) {
  const ram = RAM[device], data = ram + 0x100;
  const SRC = { Rn: 'R4', '@Rn': '@R4', '@Rn+': '@R4+', '#N': '#0x1234', 'x(Rn)': '2(R4)', EDE: 'var', '&EDE': `&0x${(data + 4).toString(16)}` };
  const DST = ['R5', 'PC', '4(R6)', 'var', `&0x${(data + 8).toString(16)}`];

  test(`#6648 ${device}: Format I's cycles and lengths, every source mode to every destination, as TI's table (MOV, BIT, CMP to memory too)`, () => {
    for (const [s, row] of Object.entries(TABLE_FORMAT1[device])) {
      for (let k = 0; k < 5; k++) {
        for (const op of ['ADD', 'MOV', 'CMP']) {
          if (k === 1 && op === 'CMP') continue;
          const { cpu } = cpuWith(device, `\t${op} ${SRC[s]}, ${DST[k]}\n\tjmp $\nvar: .word 0`);
          Object.assign(cpu.r, { 4: data, 6: data });
          const cycles = cpu.step();
          const fewer = device === FR2433 && k >= 2 && op !== 'ADD' ? 1 : 0;
          assert.equal(cycles, row[k] - fewer, `${op} ${SRC[s]}, ${DST[k]}`);
          const length = 1 + (['#N', 'x(Rn)', 'EDE', '&EDE'].includes(s) ? 1 : 0) + (k >= 2 ? 1 : 0);
          if (k !== 1) assert.equal(cpu.pc - ORG[device], 2 * length, `${op} ${SRC[s]}, ${DST[k]}: its length`);
        }
      }
    }
  });

  test(`#6648 ${device}: Format II's cycles, every mode, as TI's table; the jumps 2 cycles, taken or not`, () => {
    for (const [m, [shift, push, call]] of Object.entries(TABLE_FORMAT2[device])) {
      const operand = m === '#N' ? '#0xC100' : SRC[m];
      if (shift !== null) assert.equal(cpuStep(device, `RRA ${operand}`), shift, `RRA ${operand}`);
      if (shift !== null) assert.equal(cpuStep(device, `SXT ${operand}`), shift, `SXT ${operand}`);
      assert.equal(cpuStep(device, `PUSH ${operand}`), push, `PUSH ${operand}`);
      assert.equal(cpuStep(device, `CALL ${operand}`), call, `CALL ${operand}`);
    }
    for (const j of ['JMP', 'JNE', 'JEQ', 'JC', 'JNC', 'JN', 'JGE', 'JL']) assert.equal(exec1(device, `${j} $+4`).cycles, 2, j);
  });

  function cpuStep(dev, line) {
    const { cpu } = cpuWith(dev, `\t${line}\n\tjmp $\nvar: .word 0xC100`);
    Object.assign(cpu.r, { 4: data, 6: data });
    cpu.bus.write16(data, 0xc100); cpu.bus.write16(data + 2, 0xc100); cpu.bus.write16(data + 4, 0xc100);
    return cpu.step();
  }

  test(`#6648 ${device}: the operands each mode reads and writes; @Rn+ by 1 for a byte, by 2 for a word and for SP's byte`, () => {
    // (a symbolic word written: the G2553's in its RAM, its 16-bit address wrapping; the FR2433's in its FRAM, SYSCFG0
    // opened, the RAM beyond PC ± 32 KB)
    const { cpu, symbols } = cpuWith(device, `
      ${device === G2553 ? `.equ wvar, 0x${(data + 6).toString(16)}` : 'mov #0xA500, &0x0160'}
      mov #0x${data.toString(16)}, R4
      mov #0x1111, 0(R4)
      mov #0x2222, 2(R4)
      mov @R4+, R5
      mov.b @R4+, R6
      mov.b @R4+, R7
      mov &0x${(data + 2).toString(16)}, R8
      mov var, R9
      mov #0xABCD, wvar
      mov.b #0x55, &0x${(data + 3).toString(16)}
      mov wvar, R10
here: mov PC, R11
      push.b #0x1EE
      mov.b @SP+, R12
      mov #7, R3
      jmp $
var:  .word 0x5A5A
${device === FR2433 ? 'wvar: .word 0' : ''}`);
    const sp = cpu.r[1];
    for (let i = 0; i < (device === FR2433 ? 15 : 14); i++) cpu.step();
    assert.equal(cpu.r[4], data + 4);
    assert.deepEqual([...cpu.r.slice(5, 13)], [0x1111, 0x22, 0x22, 0x2222, 0x5a5a, 0xabcd, symbols.get('here') + 2, 0xee]);
    assert.equal(cpu.bus.read16(data + 2), 0x5522, 'a byte written leaves its neighbour');
    assert.equal(cpu.r[1], sp, 'PUSH.B and @SP+ by 2');
    assert.equal(cpu.r[3], 0, 'R3 is not written');
    assert.deepEqual(cpu.log, []);
  });
}

test('#6648 the constant generators: #0, #1, #2, #4, #8, #-1 take no word (one-word instructions) and give their values', () => {
  for (const device of DEVICES) {
    for (const [v, want] of [['0', 0], ['1', 1], ['2', 2], ['4', 4], ['8', 8], ['-1', 0xffff]]) {
      const { cpu, cycles } = exec1(device, `mov #${v}, R5`);
      assert.equal(cpu.r[5], want);
      assert.equal(cpu.pc, ORG[device] + 2, `#${v}: one word`);
      assert.equal(cycles, 1);
    }
    assert.equal(exec1(device, 'mov.b #-1, R5').cpu.r[5], 0xff);
  }
});

test('#6648 CALL pushes the next instruction\'s address, RET returns to it; PUSH and POP the stack, SP by 2', () => {
  for (const device of DEVICES) {
    const { cpu, symbols } = cpuWith(device, `
      push #0x1234
      call #sub
after: pop R5
      jmp $
sub:  mov @SP, R6
      ret`);
    const sp = cpu.r[1];
    cpu.step();
    assert.equal(cpu.r[1], sp - 2);
    cpu.step();
    assert.equal(cpu.pc, symbols.get('sub'));
    assert.equal(cpu.bus.read16(cpu.r[1]), symbols.get('after'));
    cpu.step(); cpu.step(); cpu.step();
    assert.deepEqual([cpu.r[5], cpu.r[6], cpu.r[1]], [0x1234, symbols.get('after'), sp]);
  }
});

test('#6648 the jumps: each condition on the flags, the offset from the next instruction, back and forth', () => {
  const COND = { JNE: (f) => !(f & 2), JEQ: (f) => f & 2, JNC: (f) => !(f & 1), JC: (f) => f & 1, JN: (f) => f & 4,
    JGE: (f) => !(f & 4) === !(f & 0x100), JL: (f) => !(f & 4) !== !(f & 0x100), JMP: () => true };
  for (const device of DEVICES) {
    for (const [j, cond] of Object.entries(COND)) {
      for (let sr = 0; sr < 16; sr++) {
        const f = (sr & 7) | (sr & 8 ? 0x100 : 0);
        const { cpu } = exec1(device, `${j} $+0x20`, { SR: f });
        assert.equal(cpu.pc, ORG[device] + (cond(f) ? 0x20 : 2), `${j} SR ${f.toString(16)}`);
      }
    }
    const { cpu } = cpuWith(device, 'back: nop\n\tjmp back');
    cpu.step(); cpu.step();
    assert.equal(cpu.pc, ORG[device]);
  }
});
