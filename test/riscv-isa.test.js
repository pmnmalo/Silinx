// The RISC-V emulator's instructions (#9232, packages/silinx-riscv): the programs of riscv-tests, the RISC-V project's
// own (test/fixtures/riscv/riscv-tests), run on both cores with no message; then what they leave out: the high words of
// the products against BigInt's, the misaligned accesses of each core, the performance of a loop in cycles.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mulh, mulhu, mulhsu, div, divu, rem, remu } from '../packages/silinx-riscv/src/alu.js';
import { riscvTests, runRiscvTest, run, hart, RAM } from './riscv-lib.mjs';

// (the number of the last test of each program that has a few: that they ran to their end, not to an early pass)
const LAST = { add: 38, ma_data: 128, ld_st: 49, div: 10, lrsc: 6, rvc: 42 };

function check(dir, names, core) {
  for (const name of names) {
    const r = runRiscvTest(`${dir}/${name}.S`, { core });
    assert.ok(r.passed, `${dir}/${name} on ${core}: test ${r.last} fails`);
    assert.deepEqual(r.log, [], `${dir}/${name} on ${core}`);
    if (LAST[name]) assert.equal(r.last, LAST[name], `${name}: its last test`);
  }
}

test('#9232 riscv-tests: RV32I on both cores', () => {
  const names = riscvTests('rv64ui');
  assert.equal(names.length, 43);
  check('rv64ui', names, 'esp32-c3');
  // (ma_data: misaligned accesses, which this core refuses: below)
  check('rv64ui', names.filter((n) => n !== 'ma_data'), 'rv32imac');
});

test('#9232 riscv-tests: the M and C extensions on both cores, A on the one that has it', () => {
  assert.equal(riscvTests('rv32um').length, 8);
  assert.equal(riscvTests('rv64ua').length, 10);
  for (const core of ['rv32imac', 'esp32-c3']) {
    check('rv32um', riscvTests('rv32um'), core);
    check('rv64uc', ['rvc'], core);
  }
  check('rv64ua', riscvTests('rv64ua'), 'rv32imac');
});

test('#9232 the products\' high words and the divisions, against BigInt\'s', () => {
  const edge = [0, 1, 2, -1, -2, 0x7fffffff, -0x80000000, 0xffff, 0x10000, -0x10000, 0x55555555, -0x55555556, 12345678, -987654321];
  let seed = 9232;
  const random = () => { seed = (Math.imul(seed, 1103515245) + 12345) | 0; return seed ^ (seed >>> 13); };
  const pairs = edge.flatMap((a) => edge.map((b) => [a, b]));
  for (let i = 0; i < 2000; i++) pairs.push([random(), random()]);
  const u = (v) => BigInt(v >>> 0), s = (v) => BigInt(v), int = (v) => Number(BigInt.asIntN(32, v));
  for (const [a, b] of pairs) {
    const at = `${a}, ${b}`;
    assert.equal(mulh(a, b), int((s(a) * s(b)) >> 32n), `mulh ${at}`);
    assert.equal(mulhu(a, b), int((u(a) * u(b)) >> 32n), `mulhu ${at}`);
    assert.equal(mulhsu(a, b), int((s(a) * u(b)) >> 32n), `mulhsu ${at}`);
    if (!b) continue;
    assert.equal(div(a, b), int(s(a) / s(b)), `div ${at}`);
    assert.equal(rem(a, b), int(s(a) % s(b)), `rem ${at}`);
    assert.equal(divu(a, b), int(u(a) / u(b)), `divu ${at}`);
    assert.equal(remu(a, b), int(u(a) % u(b)), `remu ${at}`);
  }
});

test('#9232 a misaligned load, store or AMO on the core that refuses them: its exception, the memory as it was', () => {
  const program = (access) => `la t0, handler\n csrw mtvec, t0\n la a1, data\n li a2, 0x11223344\n at: ${access}\n ebreak\n .align 2\n handler: ebreak\n .data\n data: .word 0x55667788, 0x99aabbcc`;
  const cases = [['lw a0, 1(a1)', 4, 1, 'misaligned load of 4 bytes'], ['lh a0, 3(a1)', 4, 3, 'misaligned load of 2 bytes'], ['sw a2, 2(a1)', 6, 2, 'misaligned store of 4 bytes'],
    ['sh a2, 1(a1)', 6, 1, 'misaligned store of 2 bytes']];
  for (const [access, cause, off, said] of cases) {
    const cpu = run(program(access));
    const data = cpu.sym('data');
    assert.deepEqual([cpu.halted.pc, cpu.mcause, cpu.mtval, cpu.mepc], [cpu.sym('handler'), cause, data + off, cpu.sym('at')], access);
    assert.deepEqual(cpu.log.map((m) => m.message), [`${said} at 0x${(data + off).toString(16).toUpperCase()}, at 0x${cpu.sym('at').toString(16).toUpperCase()}`]);
    assert.deepEqual([cpu.x[10], cpu.bus.read(data, 4), cpu.bus.read(data + 4, 4)], [0, 0x55667788, 0x99aabbcc]);
  }
  for (const [access, cause] of [['lr.w a0, (a1)', 4], ['sc.w a0, a2, (a1)', 6], ['amoadd.w a0, a2, (a1)', 6]]) {
    const cpu = run(program(`addi a1, a1, 2\n ${access}`));
    assert.deepEqual([cpu.mcause, cpu.mtval], [cause, cpu.sym('data') + 2], access);
  }
});

test('#9232 the A extension on the ESP32-C3\'s core, which has not it: an illegal instruction, said', () => {
  const cpu = run('la t0, handler\n csrw mtvec, t0\n la a1, data\n at: amoadd.w a0, a1, (a1)\n .align 8\n handler: ebreak\n .data\n data: .word 7', { core: 'esp32-c3' });
  assert.equal(cpu.mcause, 2);
  assert.equal(cpu.bus.read(cpu.sym('data'), 4), 7);
  assert.deepEqual(cpu.log.map((m) => m.message), [`illegal instruction 0x00B5A52F, at 0x${cpu.sym('at').toString(16).toUpperCase()}`]);
});

test('#9232 the cycles: one an instruction, a jump\'s and a taken branch\'s, a division\'s', () => {
  // 3 iterations: addi and bnez, taken twice; li is two instructions
  const loop = 'li a0, 3\n 1: addi a0, a0, -1\n bnez a0, 1b\n ebreak';
  const c3 = run(loop, { core: 'esp32-c3' }), imac = run(loop);
  assert.deepEqual([c3.instructions, c3.cycles], [8, 2 + 3 + 3 + 3 + 1]);
  assert.deepEqual([imac.instructions, imac.cycles], [8, 2 + 3 + 2 + 2 + 1]);
  assert.equal(run('li a0, 100\n li a1, 7\n div a2, a0, a1\n ebreak').cycles, 4 + 33);
});

test('#9232 a run: to its cycles, in pieces as in one; an EBREAK stops it before itself', () => {
  const source = 'li a0, 0\n 1: addi a0, a0, 1\n j 1b';
  const one = hart(source), many = hart(source);
  one.run(1000);
  for (let i = 0; i < 100; i++) many.run(1000 - many.cycles > 7 ? 7 : Math.max(0, 1000 - many.cycles));
  while (many.cycles < one.cycles) many.run(1);
  assert.deepEqual([many.x[10], many.pc, many.cycles], [one.x[10], one.pc, one.cycles]);
  assert.ok(one.cycles >= 1000 && one.cycles < 1003);
  const cpu = run('nop\n ebreak');
  assert.deepEqual(cpu.halted, { reason: 'breakpoint', pc: RAM + 4 });
  assert.equal(cpu.run(100), 0);
});
