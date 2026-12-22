// Test helper (not a test file): the RISC-V emulator's tests' harness (#9232, test/riscv-*.test.js): a program of
// test/riscv-asm.mjs in a hart with one memory, run until its EBREAK (the debugger's halt); the programs of riscv-tests
// (test/fixtures/riscv/riscv-tests) run as they are, with this file's riscv_test.h.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Cpu, Bus } from '../packages/silinx-riscv/src/index.js';
import { assemble } from './riscv-asm.mjs';

export const FIXTURES = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'riscv');
export const RAM = 0x80000000;

/** A hart of `core` with `size` bytes of memory at RAM holding the program `source`, about to run it; hart.sym(name) a
 *  symbol's address; its options are Cpu's. */
export function hart(source, { core = 'rv32imac', size = 64 * 1024, defines = {}, debug = true, ...options } = {}) {
  const bus = new Bus();
  bus.memory('ram', RAM, size);
  const { bytes, symbols } = assemble(source, { base: RAM, defines });
  bus.load(RAM, bytes);
  const cpu = new Cpu({ bus, core, pc: RAM, debug, ...options });
  cpu.sym = (n) => { if (!symbols.has(n)) throw new Error(`no symbol ${n}`); return symbols.get(n); };
  return cpu;
}

/** The program run to its EBREAK; the hart. */
export function run(source, options = {}) {
  const cpu = hart(source, options);
  cpu.run(options.cycles ?? 1e6);
  if (!cpu.halted) throw new Error(`no EBREAK in ${cpu.cycles} cycles: pc 0x${cpu.pc.toString(16)}${cpu.stuck ? `, ${cpu.stuck.reason}` : ''}`);
  return cpu;
}

// riscv-tests' riscv_test.h, its environment, for this harness: a pass is EBREAK with 1 in a0, a failure 2, the number
// of the test in gp (TESTNUM)
const ENVIRONMENT = {
  __riscv_xlen: '32', TESTNUM: 'gp', RVTEST_RV64U: '', RVTEST_RV32U: '', RVTEST_CODE_BEGIN: '', RVTEST_CODE_END: '', RVTEST_DATA_BEGIN: '', RVTEST_DATA_END: '',
  RVTEST_PASS: 'li a0, 1; ebreak', RVTEST_FAIL: 'li a0, 2; ebreak',
};
const MACROS = fs.readFileSync(path.join(FIXTURES, 'riscv-tests/isa/macros/scalar/test_macros.h'), 'utf8');

/** The test programs of riscv-tests in isa/`dir`, by name. */
export const riscvTests = (dir) => fs.readdirSync(path.join(FIXTURES, 'riscv-tests/isa', dir)).filter((f) => f.endsWith('.S')).map((f) => f.slice(0, -2)).sort();

/** riscv-tests' program isa/`file` run on `core`: { passed, last (the last test's number), log }. */
export function runRiscvTest(file, { core = 'rv32imac' } = {}) {
  const source = fs.readFileSync(path.join(FIXTURES, 'riscv-tests/isa', file), 'utf8');
  const cpu = run(`${MACROS}\n${source}`, { core, defines: ENVIRONMENT });
  return { passed: cpu.x[10] === 1, last: cpu.x[3], log: cpu.log };
}
