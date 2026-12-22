// The RISC-V emulator's encodings (#9232, packages/silinx-riscv): the tests' assembler (test/riscv-asm.mjs) checked
// against the encodings LLVM's assembler gives (test/fixtures/riscv/llvm-encodings.json: from LLVM's own MC tests), and
// the emulator's expansion of each 16-bit instruction against the 32-bit one LLVM compresses into it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { expand } from '../packages/silinx-riscv/src/compressed.js';
import { assemble, scatter, evaluate } from './riscv-asm.mjs';
import { FIXTURES, hart } from './riscv-lib.mjs';

const llvm = JSON.parse(fs.readFileSync(path.join(FIXTURES, 'llvm-encodings.json'), 'utf8'));
const hex = (bytes) => Buffer.from(bytes).toString('hex');
const word = (bytes) => bytes.reduce((v, b, i) => v + b * 2 ** (8 * i), 0);
const bytesOf = (text) => [...Buffer.from(text, 'hex')];

test('#9232 the tests\' assembler encodes as LLVM\'s does', () => {
  const wrong = [];
  for (const [asm, bytes] of llvm.encodings) {
    let got;
    try { got = hex(assemble(asm).bytes.subarray(0, bytes.length / 2)); } catch (e) { got = e.message; }
    if (got !== bytes) wrong.push(`${asm}: ${got}, LLVM ${bytes}`);
  }
  assert.deepEqual(wrong, []);
  assert.ok(llvm.encodings.length > 150);
});

test('#9232 a 16-bit instruction expands into the 32-bit one LLVM compresses into it', () => {
  // (LLVM compresses an instruction with x0 or its operands swapped too: the same instruction in the form the manual
  // expands it into)
  const as = { 'addi a0, a1, 0': 'add a0, zero, a1', 'xor s0, a5, s0': 'xor s0, s0, a5', 'or s0, s1, s0': 'or s0, s0, s1', 'and s0, a5, s0': 'and s0, s0, a5',
    'beq zero, s0, -256': 'beq s0, zero, -256', 'bne zero, s0, 254': 'bne s0, zero, 254', 'add ra, tp, zero': 'add ra, zero, tp', 'add s0, a5, s0': 'add s0, s0, a5',
    'li ra, -31': 'addi ra, zero, -31' };
  assert.equal(llvm.compressed.length, 34);
  for (const [asm, bits] of llvm.compressed) {
    const want = word(assemble(as[asm] ?? asm).bytes.subarray(0, 4));
    assert.equal(expand(parseInt(bits, 16)).toString(16), want.toString(16), `${asm} (${bits})`);
  }
});

test('#9232 every immediate of the 16-bit instructions: expanded as its 32-bit form is encoded', () => {
  const forms = [
    ['c.addi4spn a3, sp, N', 'addi a3, sp, N', 4, 1020, 4], ['c.lw a2, N(s1)', 'lw a2, N(s1)', 0, 124, 4], ['c.sw a2, N(s1)', 'sw a2, N(s1)', 0, 124, 4],
    ['c.addi t3, N', 'addi t3, t3, N', -32, 31, 1], ['c.li t3, N', 'addi t3, zero, N', -32, 31, 1], ['c.addi16sp sp, N', 'addi sp, sp, N', -512, 496, 16, 0],
    ['c.andi a4, N', 'andi a4, a4, N', -32, 31, 1], ['c.srli a4, N', 'srli a4, a4, N', 1, 31, 1], ['c.srai a4, N', 'srai a4, a4, N', 1, 31, 1], ['c.slli t4, N', 'slli t4, t4, N', 1, 31, 1],
    ['c.j N', 'jal zero, N', -2048, 2046, 2], ['c.jal N', 'jal ra, N', -2048, 2046, 2], ['c.beqz a5, N', 'beq a5, zero, N', -256, 254, 2], ['c.bnez a5, N', 'bne a5, zero, N', -256, 254, 2],
    ['c.lwsp t5, N(sp)', 'lw t5, N(sp)', 0, 252, 4], ['c.swsp t5, N(sp)', 'sw t5, N(sp)', 0, 252, 4], ['c.lui t3, N', 'lui t3, N', 1, 31, 1], ['c.lui t3, N', 'lui t3, N', 0xfffe0, 0xfffff, 1],
  ];
  for (const [short, long, lo, hi, step, not] of forms) {
    for (let n = lo; n <= hi; n += step) {
      if (n === not) continue;
      const h = word(assemble(short.replace('N', n)).bytes.subarray(0, 2)), w = word(assemble(long.replace('N', n)).bytes.subarray(0, 4));
      if (expand(h) !== w) assert.fail(`${short} with ${n}: ${expand(h).toString(16)}, not ${w.toString(16)}`);
    }
  }
});

test('#9232 the 16-bit encodings the manual reserves, RV64\'s and the floating-point ones: no instruction', () => {
  const none = {
    'all zeros': 0x0000, 'c.addi4spn of 0': 0x0004, 'c.addi16sp of 0': 0x6101, 'c.lui of 0': 0x6081, 'c.lwsp to x0': 0x4002, 'c.jr of x0': 0x8002,
    'c.slli of 32 (RV64)': 0x1082, 'c.srli of 32 (RV64)': 0x9001, 'c.srai of 32 (RV64)': 0x9401, 'c.subw (RV64)': 0x9c05, 'c.addw (RV64)': 0x9c25, 'reserved arithmetic': 0x9c45,
    'c.fld': 0x2000, 'c.flw': 0x6000, 'reserved quadrant 0': 0x8000, 'c.fsd': 0xa000, 'c.fsw': 0xe000, 'c.fldsp': 0x2002, 'c.flwsp': 0x6002, 'c.fsdsp': 0xa002, 'c.fswsp': 0xe002,
  };
  for (const [name, h] of Object.entries(none)) assert.equal(expand(h), 0, name);
});

test('#9232 the instructions of what the core has not (supervisor mode, F, unimp): illegal, mtval their bits', () => {
  for (const [asm, bytes] of llvm.illegal) {
    const cpu = hart('la t0, handler\n csrw mtvec, t0\n program: .word 0\n .word 0\n .align 2\n handler: ebreak');
    cpu.bus.load(cpu.sym('program'), bytesOf(bytes));
    cpu.run(100);
    assert.equal(cpu.halted?.pc, cpu.sym('handler'), asm);
    assert.equal(cpu.mcause, 2, asm);
    assert.equal(cpu.mtval, word(bytesOf(bytes)), asm);
    assert.equal(cpu.mepc, cpu.sym('program'), asm);
  }
});

test('#9232 the tests\' assembler: the manual\'s bit order, GNU\'s precedence, its refusals', () => {
  assert.equal(scatter(0b1010_0000_0000, '11|4|9:8'), 0b1010);
  assert.equal(evaluate('1 + 2 * 3'), 7n);
  assert.equal(evaluate('0xffffffff80000000'), -0x80000000n);
  assert.equal(evaluate('4 - 1 | 2'), 1n);   // (GNU's | before its -)
  assert.throws(() => assemble('addi a0, a0, 2048'), /addi a0, a0, 2048: immediate 2048: from -2048 to 2047/);
  assert.throws(() => assemble('c.lw t0, 0(a0)'), /register x 5: from 8 to 15/);
  assert.throws(() => assemble('j nowhere'), /no symbol nowhere/);
  // (a macro's call over two lines, with no backslash; one never closed)
  assert.deepEqual(assemble('#define TWO(a, code...) a; code\nTWO(nop, \\\n1: addi a0, a0, 1; \\\n  bnez a0, 1b\n)').bytes, assemble('nop\n1: addi a0, a0, 1\nbnez a0, 1b').bytes);
  assert.throws(() => assemble('nop\nTWO(nop'), /no \) for: TWO\(nop/);
  assert.throws(() => assemble('frob a0'), /frob a0: no such instruction/);
});
