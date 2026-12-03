// The MSP430X's instructions on the FR2433's CPUXv2 (#6648, SLAU445 §4.5.2 and §4.6): the extension word (20-bit
// data, the operands' bits 19:16, RPT's repetitions and ZC), the address instructions MOVA, CMPA, ADDA, SUBA, CALLA
// and RETA, PUSHM and POPM, RRCM, RRAM, RLAM, RRUM; their results, status bits and cycles (tables 4-17 to 4-19); the
// G2553's MSP430 CPU refusing them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { G2553, FR2433, ORG, cpuWith, exec1, flags } from './msp430-lib.mjs';
import { assemble } from '../packages/silinx-msp430/src/index.js';

const x1 = (line, regs) => exec1(FR2433, line, regs);

test('#6648 extended Format I: .A on 20 bits (N bit 19, C out of bit 19), .W and .B clear a register\'s bits 19:16, their cycles', () => {
  let r = x1('MOVX.A #0x12345, R5');
  assert.deepEqual([r.cpu.r[5], r.cycles, r.cpu.pc - ORG[FR2433]], [0x12345, 3, 6]);
  r = x1('ADDX.A R5, R6', { 5: 0x80000, 6: 0x80001 });
  assert.deepEqual([r.cpu.r[6], flags(r.cpu), r.cycles], [0x00001, 'VnzC', 2]);
  r = x1('SUBX.A R5, R6', { 5: 1, 6: 0 });
  assert.deepEqual([r.cpu.r[6], flags(r.cpu)], [0xfffff, 'vNzc']);
  r = x1('ADDX.W R5, R6', { 5: 0x1ffff, 6: 0x30001 });
  assert.deepEqual([r.cpu.r[6], flags(r.cpu)], [0x0000, 'vnZC']);
  r = x1('MOV.W R5, R6', { 5: 0x12345 });
  assert.equal(r.cpu.r[6], 0x2345, 'an MSP430 word into a register clears bits 19:16');
  r = x1('MOVX.B R5, R6', { 5: 0x123c5, 6: 0xfffff });
  assert.equal(r.cpu.r[6], 0xc5);
  r = x1('CMPX.A #0x80000, R5', { 5: 0x80000 });
  assert.deepEqual([r.cpu.r[5], flags(r.cpu), r.cycles], [0x80000, 'vnZC', 3]);
});

test('#6648 extended Format I to memory: an address word is two words (bits 19:16 in the second), the cycles .A against .W', () => {
  const { cpu } = cpuWith(FR2433, `
    movx.a #0xABCDE, &0x2100
    movx.a &0x2100, R7
    movx.w #0x1234, &0x2104
    addx.a #1, &0x2100
    jmp $`);
  const c = [cpu.step(), cpu.step(), cpu.step(), cpu.step()];
  assert.deepEqual([cpu.bus.read16(0x2100), cpu.bus.read16(0x2102), cpu.r[7], cpu.bus.read16(0x2104)], [0xbcdf, 0x000a, 0xabcde, 0x1234]);
  // MOVX.A #N,&EDE 8 - 2; MOVX.A &EDE,Rm 5; MOVX.W #N,&EDE 6 - 1; ADDX.A #1 (the constant generator: a register's) to &EDE 7
  assert.deepEqual(c, [6, 5, 5, 7]);
});

test('#6648 the extension word\'s index bits: a 20-bit index added to the register, wrapping in 1 MB; an MSP430 instruction\'s index in the lower 64 KB', () => {
  let r = x1('MOVX.W 0xF0100(R4), R5', { 4: 0x12000, 'mem 0x2100': 0x5a5a });
  assert.equal(r.cpu.r[5], 0x5a5a);
  r = x1('MOV.W 0x3100(R4), R5', { 4: 0xf000, 'mem 0x2100': 0x6b6b });
  assert.equal(r.cpu.r[5], 0x6b6b, 'the base in the lower 64 KB: the 16-bit sum');
  r = x1('MOV.W -0x10(R4), R5', { 4: 0x12110, 'mem 0x2100': 0x7c7c });
  assert.notEqual(r.cpu.r[5], 0x7c7c, 'a base above 64 KB: a 20-bit address, 0x12100');
  assert.throws(() => assemble('\t.org 0xC400\n\tmov &0x2100, R5\n\tmov far, R5\n\t.equ far, 0x2100\n', { x: true }), /line 3: far is out of reach of the symbolic mode \(PC ± 32 KB\): &far, or an extended instruction/);
});

test('#6648 RPT: an extended register-mode instruction repeated n times (#n or Rn\'s bits 3:0 + 1), n + 1 cycles; RRUX shifts in zeros', () => {
  let r = x1('RPT #4\n\tRRAX.A R5', { 5: 0x80010 });
  assert.deepEqual([r.cpu.r[5], r.cycles], [0xf8001, 5]);
  r = x1('RPT R4\n\tRRCX.W R5', { 4: 0x0f2, 5: 0x8000, SR: 1 });
  assert.deepEqual([r.cpu.r[5], r.cycles], [0x3000, 4], 'R4\'s 2 + 1: three rotations, the carry in first');
  r = x1('RPT #3\n\tRRUX.W R5', { 5: 0x8008, SR: 1 });
  assert.deepEqual([r.cpu.r[5], r.cpu.r[2] & 1], [0x1001, 0]);
  r = x1('RPT #16\n\tRLAX.A R5', { 5: 1 });
  assert.equal(r.cpu.r[5], 0x10000);
  assert.throws(() => assemble('\tRPT #2\n\tMOVX.W &0x200, R5\n', { x: true }), /line 2: RPT repeats a register mode instruction only/);
  assert.throws(() => assemble('\tRPT #17\n\tRRAX R5\n', { x: true }), /line 1: RPT #17: 1 to 16 repetitions/);
});

test('#6648 SWPBX.A keeps bits 19:16, SWPBX.W clears them; SXTX.A to memory: the sign into bits 19:8, bits 31:20 0', () => {
  assert.equal(x1('SWPBX.A R5', { 5: 0x51234 }).cpu.r[5], 0x53412);
  assert.equal(x1('SWPBX.W R5', { 5: 0x51234 }).cpu.r[5], 0x3412);
  const r = x1('SXTX.A &0x2100', { 'mem 0x2100': 0x0080, 'mem 0x2102': 0xffff });
  assert.deepEqual([r.cpu.bus.read16(0x2100), r.cpu.bus.read16(0x2102)], [0xff80, 0x000f]);
});

test('#6648 the address instructions: MOVA\'s every mode, CMPA, ADDA, SUBA on 20 bits, their cycles (table 4-19)', () => {
  const m = { 'mem 0x2100': 0x4567, 'mem 0x2102': 0x0003 };
  const cases = [
    ['MOVA R4, R5', { 4: 0xabcde }, 0xabcde, 1], ['MOVA #0x23456, R5', {}, 0x23456, 2],
    ['MOVA @R4, R5', { 4: 0x2100, ...m }, 0x34567, 3], ['MOVA &0x2100, R5', m, 0x34567, 4],
    ['MOVA 2(R4), R5', { 4: 0x20fe, ...m }, 0x34567, 4],
  ];
  for (const [line, regs, want, cycles] of cases) {
    const r = x1(line, regs);
    assert.deepEqual([r.cpu.r[5], r.cycles], [want, cycles], line);
  }
  let r = x1('MOVA @R4+, R5', { 4: 0x2100, ...m });
  assert.deepEqual([r.cpu.r[5], r.cpu.r[4], r.cycles], [0x34567, 0x2104, 3]);
  r = x1('MOVA R4, &0x2108', { 4: 0x9abcd });
  assert.deepEqual([r.cpu.bus.read20(0x2108), r.cycles], [0x9abcd, 4]);
  r = x1('MOVA R4, 4(R6)', { 4: 0x12345, 6: 0x2100 });
  assert.deepEqual([r.cpu.bus.read20(0x2104), r.cycles], [0x12345, 4]);
  r = x1('ADDA #0x10000, R5', { 5: 0xf0000 });
  assert.deepEqual([r.cpu.r[5], flags(r.cpu), r.cycles], [0, 'vnZC', 3]);
  r = x1('SUBA R4, R5', { 4: 1, 5: 0x80000 });
  assert.deepEqual([r.cpu.r[5], flags(r.cpu), r.cycles], [0x7ffff, 'VnzC', 1]);
  r = x1('CMPA #0x12345, R5', { 5: 0x12345 });
  assert.deepEqual([r.cpu.r[5], flags(r.cpu)], [0x12345, 'vnZC']);
  r = x1('MOVA R4, PC', { 4: 0xc500 });
  assert.deepEqual([r.cpu.pc, r.cycles], [0xc500, 3]);
});

test('#6648 CALLA pushes the 20-bit return address (4 bytes), RETA returns to it; CALLA\'s cycles by its mode', () => {
  const { cpu, symbols } = cpuWith(FR2433, `
      calla #sub
back: jmp $
sub:  mova @SP, R6
      reta`);
  const sp = cpu.r[1];
  assert.equal(cpu.step(), 5);
  assert.deepEqual([cpu.pc, cpu.r[1], cpu.bus.read20(cpu.r[1])], [symbols.get('sub'), sp - 4, symbols.get('back')]);
  cpu.step();
  assert.equal(cpu.r[6], symbols.get('back'));
  assert.equal(cpu.step(), 5, 'RETA: MOVA @SP+,PC');
  assert.deepEqual([cpu.pc, cpu.r[1]], [symbols.get('back'), sp]);
  const calla = (op, regs) => x1(op, regs).cycles;
  assert.deepEqual([calla('CALLA R4', { 4: 0xc500 }), calla('CALLA @R4', { 4: 0x2100 }), calla('CALLA @R4+', { 4: 0x2100 }),
    calla('CALLA 2(R4)', { 4: 0x2100 }), calla('CALLA &0x2100')], [5, 6, 6, 5, 7]);
});

test('#6648 PUSHM and POPM: the highest register first pushed, the lowest first popped; .W\'s 16 bits; 2 + n and 2 + 2n cycles', () => {
  const { cpu } = cpuWith(FR2433, `
    pushm.a #3, R10
    pushm.w #2, R13
    popm.w #2, R6
    popm.a #3, R9
    jmp $`);
  Object.assign(cpu.r, { 8: 0x18888, 9: 0x29999, 10: 0x3aaaa, 12: 0x4cccc, 13: 0x5dddd });
  const sp = cpu.r[1];
  const c = [cpu.step()];
  assert.equal(cpu.r[1], sp - 12);
  assert.deepEqual([cpu.bus.read20(cpu.r[1]), cpu.bus.read20(cpu.r[1] + 8)], [0x18888, 0x3aaaa]);
  c.push(cpu.step(), cpu.step(), cpu.step());
  assert.deepEqual([...cpu.r.slice(5, 10)], [0xcccc, 0xdddd, 0x18888, 0x29999, 0x3aaaa]);
  assert.equal(cpu.r[1], sp);
  assert.deepEqual(c, [8, 4, 4, 8]);
});

test('#6648 RRCM, RRAM, RLAM, RRUM: 1 to 4 bits, .A 20 and .W 16 (bits 19:16 cleared), C the last bit out, RLAM\'s V, n cycles', () => {
  const cases = [
    ['RRCM.A #3, R5', { 5: 0x0000c, SR: 1 }, 0x20001, 'vnzC', 3],     // (SLAU445's example: R5 >> 3 + 20000h)
    ['RRCM.W #2, R5', { 5: 0x50006 }, 0x0001, 'vnzC', 2],
    ['RRAM.A #4, R5', { 5: 0x80010 }, 0xf8001, 'vNzc', 4],
    ['RRUM.W #1, R5', { 5: 0x8001, SR: 1 }, 0x4000, 'vnzC', 1],
    // (RLAM's V is undefined, SLAU445's RLAM: not asserted)
    ['RLAM.A #3, R5', { 5: 0x12345 }, 0x91a28, 'Nzc', 3],
    ['RLAM.W #4, R5', { 5: 0x0fff }, 0xfff0, 'Nzc', 4],
  ];
  for (const [line, regs, want, f, cycles] of cases) {
    const r = x1(line, regs);
    assert.deepEqual([r.cpu.r[5], f.length === 3 ? flags(r.cpu).slice(1) : flags(r.cpu), r.cycles], [want, f, cycles], line);
  }
});

test('#6648 the G2553\'s MSP430 CPU: an MSP430X instruction is illegal, a PUC said in the log; the assembler refuses them for it', () => {
  const { cpu } = cpuWith(G2553, '\t.word 0x1800, 0x4505\n\tjmp $');
  cpu.step();
  assert.equal(cpu.pc, ORG[G2553]);
  assert.deepEqual(cpu.log, ['reset: an illegal instruction 0x1800 at 0xC000']);
  const { cpu: c2 } = cpuWith(G2553, '\t.word 0x0185, 0x2345\n\tjmp $');
  c2.step();
  assert.deepEqual(c2.log, ['reset: an illegal instruction 0x0185 at 0xC000']);
  assert.throws(() => assemble('\tmovx.w r4, r5\n', { x: false }), /line 1: MOVX\.W is an MSP430X instruction/);
  assert.throws(() => assemble('\tmova r4, r5\n', { x: false }), /line 1: MOVA is not an MSP430 instruction/);
});
