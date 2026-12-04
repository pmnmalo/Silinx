// The MSP430 emulator's assembler (#6648): instructions encoded as TI's and GNU's assemblers encode them (the words
// below as msp430-gcc's listings show them, and SLAU445's binary tables 4.6.1 for the MSP430X's), the constant
// generators, the emulated instructions, labels, expressions and directives; its errors by line. Then whole programs
// run on both devices, their results against JavaScript's and their cycles counted by hand from TI's tables.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { G2553, FR2433, DEVICES, ORG, RAM, cpuWith, runToSleep } from './msp430-lib.mjs';
import { assemble, MNEMONICS } from '../packages/silinx-msp430/src/index.js';

const words = (line, x = true, org = 0xc000) => {
  const { bytes } = assemble(`\t.org 0x${org.toString(16)}\n${line}\n`, { x });
  const out = [];
  for (let a = org; bytes.has(a); a += 2) out.push(bytes.get(a) | (bytes.get(a + 1) << 8));
  return out;
};

test('#6648 the MSP430 instructions\' encodings', () => {
  const cases = [
    ['nop', [0x4303]], ['ret', [0x4130]], ['reti', [0x1300]], ['eint', [0xd232]], ['dint', [0xc232]],
    ['jmp $', [0x3fff]], ['clr r15', [0x430f]], ['inc r15', [0x531f]], ['dec r15', [0x831f]], ['incd sp', [0x5321]],
    ['pop r10', [0x413a]], ['push r5', [0x1205]], ['push.b r5', [0x1245]], ['call #0xC100', [0x12b0, 0xc100]],
    ['call r12', [0x128c]], ['mov.w #0x5A80, &0x0120', [0x40b2, 0x5a80, 0x0120]], ['mov.b #-1, r5', [0x4375]],
    ['bis.b #8, &0x0022', [0xd2f2, 0x0022]], ['xor.b #1, &0x0021', [0xe3d2, 0x0021]], ['mov @r4+, r5', [0x4435]],
    ['mov 2(r4), 4(r5)', [0x4495, 0x0002, 0x0004]], ['add r4, r4', [0x5404]], ['rla r4', [0x5404]], ['rlc.b r4', [0x6444]],
    ['tst r4', [0x9304]], ['inv r4', [0xe334]], ['swpb r7', [0x1087]], ['sxt r7', [0x1187]], ['rra.b r7', [0x1147]],
    ['rrc @r7', [0x1027]], ['br #0xC000', [0x4030, 0xc000]], ['jne $-2', [0x23fe]], ['jge $+0x400', [0x35ff]],
    ['push #4', [0x1230, 0x0004]], ['push #2', [0x1223]], ['mov #4, r6', [0x4226]], ['mov #8, r6', [0x4236]],
    ['dadd #0, r6', [0xa306]], ['subc #0, r6', [0x7306]],
  ];
  for (const [line, want] of cases) assert.deepEqual(words(`\t${line}`, false), want, line);
  // symbolic: the index from its own word's address
  assert.deepEqual(words('\tmov var, r5\nvar: .word 7', false), [0x4015, 0x0002, 0x0007]);
  assert.deepEqual(words('\tmov r5, var\nvar: .word 7', false), [0x4580, 0x0002, 0x0007]);
});

test('#6648 the MSP430X instructions\' encodings (SLAU445 §4.6.1)', () => {
  const cases = [
    ['mova @r5, r8', [0x0508]], ['mova @r5+, r8', [0x0518]], ['mova &0x12345, r8', [0x0128, 0x2345]], ['mova 4(r5), r8', [0x0538, 0x0004]],
    ['mova r5, &0x12345', [0x0561, 0x2345]], ['mova r5, 4(r8)', [0x0578, 0x0004]], ['mova #0x23456, r5', [0x0285, 0x3456]],
    ['cmpa #0x23456, r5', [0x0295, 0x3456]], ['adda #2, r5', [0x00a5, 0x0002]], ['suba #2, r5', [0x00b5, 0x0002]],
    ['mova r5, r8', [0x05c8]], ['cmpa r5, r8', [0x05d8]], ['adda r5, r8', [0x05e8]], ['suba r5, r8', [0x05f8]],
    ['reta', [0x0110]], ['bra r5', [0x05c0]], ['tsta r5', [0x0095, 0x0000]],
    ['rrcm.a #3, r5', [0x0845]], ['rram.a #1, r5', [0x0145]], ['rlam.w #4, r5', [0x0e55]], ['rrum.w #2, r5', [0x0755]],
    ['calla r5', [0x1345]], ['calla 4(r5)', [0x1355, 0x0004]], ['calla @r5', [0x1365]], ['calla @r5+', [0x1375]],
    ['calla &0x12345', [0x1381, 0x2345]], ['calla #0x12345', [0x13b1, 0x2345]],
    ['pushm.a #5, r13', [0x144d]], ['pushm.w #5, r13', [0x154d]], ['popm.a #5, r13', [0x1649]], ['popm.w #5, r13', [0x1749]],
    ['movx.a #0x12345, r5', [0x1880, 0x4075, 0x2345]],
    ['movx.w r5, r6', [0x1840, 0x4506]], ['movx.b r5, r6', [0x1840, 0x4546]], ['addx.a r5, r6', [0x1800, 0x5546]],
    ['rpt #4\n\trrax.a r5', [0x1803, 0x1145]], ['rpt r9\n\trrcx.w r5', [0x18c9, 0x1005]],
    ['rrux.w r5', [0x1940, 0x1005]], ['swpbx.a r5', [0x1800, 0x1085]], ['sxtx.w r5', [0x1840, 0x1185]],
    ['pushx.a #0x12345', [0x1801, 0x1270, 0x2345]], ['popx.w r5', [0x1840, 0x4135]],
    ['movx.w &0x12345, r5', [0x18c0, 0x4215, 0x2345]],
  ];
  for (const [line, want] of cases) assert.deepEqual(words(`\t${line}`), want, line);
});

test('#6648 the assembler\'s labels, expressions, directives; its errors by line', () => {
  const { bytes, symbols } = assemble(`
        .equ BASE, 0x200
        .org 0xC000
start:  mov #BASE+2*3, r5      ; a comment
        mov #(1 << 4) | 0Fh, r6
        mov #'A', r7
        .byte 1, 2, 3
        .align
table:  .word start, table, $
`, { x: false });
  assert.deepEqual([...symbols], [['BASE', 0x200], ['start', 0xc000], ['table', 0xc010]]);
  assert.deepEqual([bytes.get(0xc002) | (bytes.get(0xc003) << 8), bytes.get(0xc006), bytes.get(0xc00a), bytes.get(0xc00c), bytes.get(0xc00e)], [0x206, 0x1f, 0x41, 1, 3]);
  assert.deepEqual([0xc010, 0xc012, 0xc014].map((a) => bytes.get(a) | (bytes.get(a + 1) << 8)), [0xc000, 0xc010, 0xc010], '$: the line\'s address');
  const errors = [
    ['\tmov r4', /^line 1: MOV takes 2 operands$/], ['\tfoo r4', /^line 1: an unknown instruction FOO$/],
    ['\tjmp nowhere', /^line 1: an undefined symbol in nowhere$/], ['a:\na:', /^line 2: a is defined twice$/],
    ['\tjmp $+0x800', /^line 1: JMP to \$\+0x800: out of reach$/], ['\tmov r4, #1', /^line 1: an immediate is not a destination$/],
    ['\tmov r4, @r5+', /^line 1: @Rn\+ is not a destination$/], ['\t.byte 1\n\tnop', /^line 2: an instruction at an odd address$/],
    ['\tpushm.a #17, r15', /^line 1: PUSHM #17: 1 to 16 registers$/], ['\tpopm.a #3, r1', /^line 1: POPM #3, R1: below R0$/],
    ['\trram.a #5, r4', /^line 1: RRAM #5: 1 to 4 bits$/], ['\tmov #1/0, r4', /^line 1: a division by zero$/],
    ['\tadd.a r4, r5', /^line 1: ADD\.A: \.A needs an MSP430X instruction$/],
  ];
  for (const [src, re] of errors) assert.throws(() => assemble(src, { x: true }), (e) => re.test(e.message), src);
  assert.ok(MNEMONICS.includes('MOVX') && MNEMONICS.includes('CALLA') && MNEMONICS.includes('NOP'));
  assert.deepEqual(MNEMONICS, [...MNEMONICS].sort());
});

for (const device of DEVICES) {
  test(`#6648 ${device}: whole programs: a 16x16 multiplication by shifts and adds, a BCD counter, a byte copy, a recursive factorial`, () => {
    const ram = RAM[device];
    const { cpu } = cpuWith(device, `
        mov #1234, R12
        mov #567, R13
        call #mul16          ; R15:R14 = R12 * R13
        mov R14, R10
        mov R15, R4
        mov #0, R5
        mov #37, R6
bcd:    clrc
        dadd #1, R5
        dec R6
        jnz bcd
        mov #src, R7
        mov #0x${(ram + 0x80).toString(16)}, R8
copy:   mov.b @R7+, 0(R8)
        inc R8
        tst.b -1(R7)
        jnz copy
        mov #7, R12
        call #fact
        mov R12, R9
        bis #0x10, SR
mul16:  clr R14
        clr R15
        clr R11
mloop:  bit #1, R13
        jz mskip
        add R12, R14
        addc R11, R15
mskip:  rla R12
        rlc R11
        clrc
        rrc R13
        jnz mloop
        ret
fact:   cmp #2, R12
        jl fdone
        push R12
        dec R12
        call #fact
        pop R13
        call #mul16
        mov R14, R12
fdone:  ret
src:    .byte 'H', 'i', '!', 0
        .align`, { init: true });
    runToSleep(cpu);
    assert.equal(cpu.r[4] * 65536 + cpu.r[10], 1234 * 567);
    assert.equal(cpu.r[5], 0x0037, '37 in BCD');
    assert.deepEqual([0, 1, 2, 3].map((i) => cpu.bus.read8(ram + 0x80 + i)), [0x48, 0x69, 0x21, 0]);
    assert.equal(cpu.r[9], 5040);
    assert.deepEqual(cpu.log, []);
  });
}

test('#6648 a program\'s cycles, counted by hand from TI\'s tables (SLAU144 3-15/3-16 for the G2553, SLAU445 4-9/4-10 for the FR2433)', () => {
  // mov #imm,&abs; mov #imm,SP; mov #10,R5; clr R6; 10 x (add R5,R6; dec R5; jnz); call #sub; inc R6; ret; push #imm;
  // pop R7; bis #0x10,SR
  // G2553: 5 + 2 + 2 + 1 + 10 x 4 + 5 + 1 + 3 + 4 + 2 + 2 = 67; FR2433: 4 + 2 + 2 + 1 + 40 + 4 + 1 + 4 + 3 + 2 + 2 = 65
  const want = { [G2553]: 67, [FR2433]: 65 };
  for (const device of DEVICES) {
    const { cpu } = cpuWith(device, `
        mov #10, R5
        clr R6
loop:   add R5, R6
        dec R5
        jnz loop
        call #sub
        push #0x1234
        pop R7
        bis #0x10, SR
sub:    inc R6
        ret`, { init: true });
    assert.equal(runToSleep(cpu), want[device], device);
    assert.deepEqual([cpu.r[6], cpu.r[7], cpu.pc - ORG[device] > 0], [56, 0x1234, true]);
  }
});

// #7145-#7147 (CodeQL js/polynomial-redos): the comment cut by /;.*$/, the mnemonic split by /^(\S+)\s*(.*)$/ and an
// immediate's constant generator tested by /^\s*-?\s*(…)\s*$/ backtracked quadratically on a line of many ';' or spaces
// that did not match (a lone carriage return, an expression): seconds on a line of 50 000; the same words now, at once
test('#7145 a line of many \';\' or spaces assembled at once', () => {
  const n = 50000, t0 = performance.now();
  assert.deepEqual(words(`\tnop${';'.repeat(n)}\rx`), [0x4303]);
  assert.deepEqual(words(`\tmov #${' '.repeat(n)}8, r6`), words('\tmov #8, r6'));
  assert.deepEqual(words(`\tmov #${' '.repeat(n)}1+1, r6`), words('\tmov #1+1, r6'));
  assert.deepEqual(words(`\tmov${' '.repeat(n)}r4, r5`), words('\tmov r4, r5'));
  assert.throws(() => assemble(`\t!${' '.repeat(n)}x\ry`), /^Error: line 1: an unknown instruction !$/);
  assert.ok(performance.now() - t0 < 2000, `${Math.round(performance.now() - t0)} ms`);
});
