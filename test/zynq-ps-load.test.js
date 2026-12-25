// A Zynq board's PS program loaded over JTAG and started (#4687, part 3; core/arm-dap.js, core/zynq-ps-load.js), on a
// simulated Zybo Z7 chain (test/fixtures/zynq-dap-sim.js: the ARM DAP's JTAG-DP, its AHB-AP with the OCM and the SLCR,
// its APB-AP with CPU 0's debug registers, beside the PL's TAP): the DAP powered up, its words and blocks (across the
// 1 KB wrap), a WAIT retried, a FAULT said; the plan's bounds refused before any write, every write the DAP makes
// inside them (the OCM's low 192 KB, ps7_init's registers of the SLCR, CPU 0's debug registers); CPU 0 halted before
// the first, its MMU and caches off, ps7_init's values, the program read back, CPU 0 started at its entry in the
// Supervisor mode.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Adept, Djtg, Chain } from '../core/adept.js';
import { ArmDap, CortexA9, AHB_AP, APB_AP, CPU0_DEBUG, DBG, OP } from '../core/arm-dap.js';
import { psLoadPlan, planRefusal, writeGuard, loadPs, wordsOf, SLCR_WINDOW } from '../core/zynq-ps-load.js';
import { psElf } from '../core/zynq-ps-compile.js';
import { psOfBoard } from '../core/zynq-ps.js';
import { ps7Init } from '../core/zynq-ps7.js';
import { ddrInit, ddrTest, DDRC_WINDOW, DDR_START } from '../core/zynq-ps-ddr.js';
import { psMemory } from '../core/zynq-ps-memory.js';
import { nodePs } from '../core/zynq-ps-clocks.js';
import { simZynqBoard } from './fixtures/zynq-dap-sim.js';
import { SimAdeptBoard } from './fixtures/adept-sim.js';
import { writeElf32 } from './fixtures/arm-gcc-stub/elf.mjs';

async function chainOf(opts) {
  const sim = simZynqBoard(opts);
  const chain = new Chain(new Djtg(await new Adept(sim.board).open(), 0));
  await chain.init();
  return { ...sim, chain };
}
const ZYBO = psOfBoard('zybo-z7');
const program = (n = 3000, addr = 0, entry = addr) => writeElf32([{ addr, bytes: Uint8Array.from({ length: n }, (_, i) => (i * 7) & 0xff) }, { addr: addr + n + 4, bytes: new Uint8Array(0), memsz: 0x4000 }], { entry });
const planOf = (elf = program()) => psLoadPlan({ elf: psElf(elf), ps: ZYBO });
const ARTY = nodePs({ board: 'arty-z7', variant: '20', psMem: 'ddr' });
const ddrPlan = () => psLoadPlan({ elf: psElf(program(3000, DDR_START, DDR_START + 0x20), psMemory(ARTY)), ps: ARTY });
const DEBUG = new Set(Object.values(DBG).map((r) => CPU0_DEBUG + r));

test('#4687 the DAP: on the chain beside the PL, powered up; words and a block across the 1 KB wrap written and read', async () => {
  const { chain, dap: sim } = await chainOf();
  assert.deepEqual(chain.devices.map((d) => d.name), ['xc7z020', 'arm_dap']);
  const dap = new ArmDap(chain);
  await dap.powerUp();
  await dap.write(AHB_AP, [[0x100, 0x11223344], [0x104, 0xdeadbeef]]);
  assert.deepEqual([await dap.read(AHB_AP, 0x100), await dap.read(AHB_AP, 0x104)], [0x11223344, 0xdeadbeef]);
  const words = Uint32Array.from({ length: 600 }, (_, i) => (i * 0x01010101) >>> 0);
  await dap.writeBlock(AHB_AP, 0x3f0, words);
  assert.deepEqual([...sim.ocm.subarray(0x3f0 / 4, 0x3f0 / 4 + 600)], [...words]);
  assert.deepEqual([...await dap.readBlock(AHB_AP, 0x3f0, 600)], [...words]);
  // (its writes at the addresses written, one each: the TAR set again at each 1 KB)
  assert.deepEqual(sim.writes.filter((w) => w.addr >= 0x3f0).map((w) => w.addr), Array.from(words, (_, i) => 0x3f0 + i * 4));
});

test('#4687 the DAP: a WAIT retried with more idle clocks; one that does not end, said; no DAP on a Basys 2\'s chain', async () => {
  const w = await chainOf({ waits: 3 });
  const dap = new ArmDap(w.chain);
  await dap.write(AHB_AP, [[0x200, 0xcafe]]);
  assert.equal(w.dap.ocm[0x200 / 4], 0xcafe);
  const stuck = await chainOf({ waits: 1000 });
  await assert.rejects(new ArmDap(stuck.chain, { retries: 2 }).write(AHB_AP, [[0x200, 1]]), { message: 'ARM DAP: the DAP still answers WAIT after 3 attempts' });
  const basys = new Chain(new Djtg(await new Adept(new SimAdeptBoard()).open(), 0));
  await basys.init();
  assert.throws(() => new ArmDap(basys), { message: 'ARM DAP: no ARM DAP on the JTAG chain (a Zynq-7000\'s board?)' });
});

test('#4687 CPU 0: halted (its locks opened, halting debug on), r0 set and read, started at an address in the Supervisor mode', async () => {
  const { chain, dap: sim } = await chainOf();
  const dap = new ArmDap(chain), cpu = new CortexA9(dap);
  await dap.powerUp();
  await cpu.halt();
  assert.equal(sim.cpu.halted, true);
  await cpu.setR0(0x12345678);
  assert.equal(await cpu.getR0(), 0x12345678);
  await cpu.plainMemory();
  assert.equal(sim.cpu.sctlr, 0x00c51878 & ~0x1005);
  await cpu.startAt(0x40);
  assert.deepEqual(sim.cpu.started, { pc: 0x40, cpsr: 0x1d3, sctlr: 0x00c50878 });
  assert.deepEqual(sim.cpu.ops.slice(-9), [OP.SCTLR_FROM_R0, OP.ICIALLU, OP.BPIALL, OP.ISB, OP.R0_FROM_DTRRX, OP.CPSR_FROM_R0, OP.ISB, OP.R0_FROM_DTRRX, OP.PC_FROM_R0]);
});

test('#4687 the plan: ps7_init\'s writes, the ELF\'s segments as words, its entry; refused out of its bounds', () => {
  const plan = planOf();
  assert.equal(plan.error, undefined);
  assert.deepEqual(plan.init, ps7Init(ZYBO).init);
  assert.deepEqual([plan.blocks.length, plan.blocks[0].addr, plan.blocks[0].words.length, plan.entry], [1, 0, 750, 0]);
  assert.deepEqual([...wordsOf(new Uint8Array([1, 2, 3, 4, 5]))], [0x04030201, 5]);
  const p = (over) => planRefusal({ ...plan, ...over });
  assert.equal(p({}), null);
  assert.equal(p({ blocks: [{ addr: 0x2fffc, words: new Uint32Array(2) }] }), 'a segment at 0x0002FFFC–0x00030003: outside the on-chip memory\'s 0x00000000–0x0002FFFF');
  assert.equal(p({ blocks: [{ addr: 0xfffff000, words: new Uint32Array(1) }] }), 'a segment at 0xFFFFF000–0xFFFFF003: outside the on-chip memory\'s 0x00000000–0x0002FFFF');
  assert.equal(p({ blocks: [{ addr: 0x102, words: new Uint32Array(1) }] }), 'a segment at 0x00000102: not 4-aligned');
  assert.equal(p({ entry: 0x00100000 }), 'its entry 0x00100000: outside the on-chip memory');
  assert.equal(p({ init: [{ op: 'write', addr: 0xf8006000, reg: 'DDRC', value: 1 }] }), 'ps7_init: 0xF8006000 (DDRC) is not a register of the SLCR');
  assert.equal(p({ init: [{ op: 'erase', addr: SLCR_WINDOW[0], reg: 'X' }] }), 'ps7_init: an operation erase not known');
  assert.deepEqual(psLoadPlan({ elf: psElf(program(16, 0x30000)), ps: ZYBO }), { error: 'its ELF: a segment at 0x00030000–0x0003000F, outside the on-chip memory\'s 0x00000000–0x0002FFFF (its linker script)' });
  assert.deepEqual(psLoadPlan({ elf: psElf(program()), ps: { ...ZYBO, armFdiv: 99 } }), { error: 'its PS cannot be set up: the ARM PLL\'s FDIV 99: no PLL settings known for it (FDIV 26, 30, 32, 40)' });
  assert.deepEqual(psLoadPlan({ elf: null, ps: ZYBO }), { error: 'no program to load' });
});

test('#4692 a program in the DDR: its plan, the DDR\'s set-up after ps7_init, its bounds the DDR\'s; refused out of them', () => {
  const plan = ddrPlan();
  assert.equal(plan.error, undefined);
  assert.deepEqual([plan.memory.start, plan.memory.end, plan.memory.name, plan.entry], [DDR_START, 2 ** 29, 'the DDR', DDR_START + 0x20]);
  assert.deepEqual([plan.init, plan.ddr], [ps7Init(ARTY).init, { init: ddrInit(ARTY).init, test: ddrTest(2 ** 29) }]);
  assert.equal(planOf().ddr, undefined, 'none for a program in the on-chip memory');
  const p = (over) => planRefusal({ ...plan, ...over });
  assert.equal(p({}), null);
  assert.equal(p({ blocks: [{ addr: 0, words: new Uint32Array(1) }] }), 'a segment at 0x00000000–0x00000003: outside the DDR\'s 0x00100000–0x1FFFFFFF');
  assert.equal(p({ blocks: [{ addr: 0x1ffffffc, words: new Uint32Array(2) }] }), 'a segment at 0x1FFFFFFC–0x20000003: outside the DDR\'s 0x00100000–0x1FFFFFFF');
  assert.equal(p({ entry: 0 }), 'its entry 0x00000000: outside the DDR');
  // (the DDR with no set-up; a memory of another place; the DDR controller's registers only in the DDR's set-up)
  assert.equal(p({ ddr: null }), 'its memory 0x00100000–0x1FFFFFFF: neither the on-chip memory nor a DDR set up');
  assert.equal(p({ memory: { ...plan.memory, end: 0xffffffff } }), 'its memory 0x00100000–0xFFFFFFFE: neither the on-chip memory nor a DDR set up');
  assert.equal(p({ memory: { ...plan.memory, id: '' } }), 'its memory 0x00100000–0x1FFFFFFF: neither the on-chip memory nor a DDR set up');
  assert.equal(p({ init: [{ op: 'write', addr: DDRC_WINDOW[0], reg: 'ddrc_ctrl', value: 1 }] }), 'ps7_init: 0xF8006000 (ddrc_ctrl) is not a register of the SLCR');
  assert.equal(p({ ddr: { ...plan.ddr, init: [{ op: 'write', addr: 0xe0001000, reg: 'UART', value: 1 }] } }), 'the DDR\'s set-up: 0xE0001000 (UART) is not a register of the SLCR or of the DDR controller');
  assert.equal(p({ ddr: { ...plan.ddr, init: [{ op: 'erase', addr: DDRC_WINDOW[0], reg: 'X' }] } }), 'the DDR\'s set-up: an operation erase not known');
  assert.equal(p({ ddr: { ...plan.ddr, test: [[0x100, 1]] } }), 'the DDR\'s test at 0x00000100: outside it');
  const g = writeGuard(plan);
  for (const ok of [[AHB_AP, DDR_START, 750], [AHB_AP, DDRC_WINDOW[0], 1], [AHB_AP, plan.init[0].addr, 1]]) g(...ok);
  for (const [a, n] of [[0x100, 1], [0x1ffffffc, 2], [DDRC_WINDOW[0] + 0xffc, 1]]) assert.throws(() => g(AHB_AP, a, n), /refused: outside the PS program's bounds$/);
  assert.throws(() => writeGuard(planOf())(AHB_AP, DDR_START, 1), /refused/);
  assert.deepEqual(psLoadPlan({ elf: psElf(program()), ps: { ...ZYBO, mem: 'ddr' } }), { error: 'its DDR cannot be used: its DDR: not described for this board' });
});

test('#4692 the load in the DDR: set up and trained after ps7_init, tried, then the program written and read back, and started there', async () => {
  const { chain, dap: sim } = await chainOf(), plan = ddrPlan(), lines = [];
  assert.deepEqual(await loadPs(chain, plan, { log: (l) => lines.push(l) }), { words: 750, entry: DDR_START + 0x20 });
  assert.deepEqual(lines, ['CPU 0 halted, its MMU and caches off.', `ps7_init: ${plan.init.length} register operations of the SLCR (the MIO, the PLLs, the clocks).`,
    `The DDR: set up by ${plan.ddr.init.length} register operations, trained, and tried with ${plan.ddr.test.length} words over its 512 MB.`,
    'The program: 3000 bytes written to the DDR and read back.', 'CPU 0 started at 0x00100020.']);
  assert.deepEqual(Array.from(plan.blocks[0].words, (_, i) => sim.ddrWords.get(DDR_START + 4 * i)), [...plan.blocks[0].words]);
  assert.deepEqual([sim.cpu.started.pc, sim.ocm.every((w) => w === 0)], [DDR_START + 0x20, true]);
  // (its controller's last write its reset released, before any word of the DDR)
  const ahb = sim.writes.filter((w) => w.ap === 0), up = ahb.findLastIndex((w) => w.addr === DDRC_WINDOW[0]);
  assert.equal(ahb[up].value & 1, 1);
  assert.ok(up < ahb.findIndex((w) => w.addr >= DDR_START && w.addr < 2 ** 29));
  assert.ok(ahb.findIndex((w) => w.addr >= DDRC_WINDOW[0] && w.addr < DDRC_WINDOW[1]) >= plan.init.filter((o) => o.op !== 'poll').length, 'after ps7_init');
});

test('#4692 a DDR that does not train, a byte lane or an address line that is wrong: said, the program not written nor started', async () => {
  const fails = async (ddr, message) => {
    const s = await chainOf({ ddr });
    await assert.rejects(loadPs(s.chain, ddrPlan(), { pollTries: 2 }), { message });
    assert.equal(s.dap.cpu.started, null);
    const first = ddrPlan().blocks[0].words[1];
    assert.ok(!s.dap.writes.some((w) => w.ap === 0 && w.addr === DDR_START + 4 && w.value === first), 'the program not written');
  };
  await fails(false, 'the DDR\'s set-up: mode_sts_reg (0xF8006054) never read 0x00000001 in its bits 0x00000007 (the DDR not started or not trained?)');
  await fails({ keep: 0xff00ff00 }, 'the DDR at 0x00100000 reads 0x00000000, not 0x00000001 (its byte lane 0): the program not loaded');
  await fails({ keep: 0x00ff00ff }, 'the DDR at 0x00100020 reads 0x00000000, not 0x00000100 (its byte lane 1): the program not loaded');
  // (the memory with no address bit 24: 0x01100000's word over 0x00100000's)
  await fails({ alias: 1 << 24 }, 'the DDR at 0x00100000 reads 0xA5181818, not 0x00000001 (its byte lane 0 and 1): the program not loaded');
});

test('#4687 the guard: every write of the DAP inside the plan\'s bounds; another refused before it is made', async () => {
  const plan = planOf(), g = writeGuard(plan);
  for (const ok of [[AHB_AP, 0, 750], [AHB_AP, 0x2fffc, 1], [AHB_AP, plan.init[0].addr, 1], [APB_AP, CPU0_DEBUG + DBG.ITR, 1]]) g(...ok);
  for (const [ap, a, n, what] of [[AHB_AP, 0x2fffc, 2, '0x0002FFFC (2 words) on the AHB-AP'], [AHB_AP, 0xf8000004 + 0x200, 1, '0xF8000204 on the AHB-AP'], [AHB_AP, 0xe0001000, 1, '0xE0001000 on the AHB-AP'],
    [APB_AP, 0x80092000, 1, '0x80092000 on the APB-AP'], [2, 0, 1, '0x00000000 on the AP 2-AP']]) {
    assert.throws(() => g(ap, a, n), { message: `ARM DAP: a write to ${what} refused: outside the PS program's bounds` });
  }
  const { chain, dap: sim } = await chainOf();
  const dap = new ArmDap(chain, { guard: g });
  await assert.rejects(dap.write(AHB_AP, [[0x100, 1], [0xe0001000, 2]]), /refused/);
  await assert.rejects(dap.writeBlock(AHB_AP, 0x2fff0, new Uint32Array(8)), /refused/);
  assert.deepEqual(sim.writes, [], 'nothing written: the batch refused whole');
});

test('#4687 the load: CPU 0 halted first, its MMU and caches off, ps7_init, the program written and read back, CPU 0 started at its entry; every write in bounds', async () => {
  const { chain, dap: sim } = await chainOf();
  const lines = [];
  const elf = program(3000, 0, 0x20);
  const plan = planOf(elf);
  assert.deepEqual(await loadPs(chain, plan, { log: (l) => lines.push(l) }), { words: 750, entry: 0x20 });
  assert.deepEqual(lines, ['CPU 0 halted, its MMU and caches off.', `ps7_init: ${plan.init.length} register operations of the SLCR (the MIO, the PLLs, the clocks).`,
    'The program: 3000 bytes written to the on-chip memory and read back.', 'CPU 0 started at 0x00000020.']);
  assert.deepEqual([...sim.ocm.subarray(0, 750)], [...plan.blocks[0].words]);
  assert.deepEqual(sim.cpu.started, { pc: 0x20, cpsr: 0x1d3, sctlr: 0x00c50878 });
  // (every write in its bounds: the OCM, ps7_init's registers, CPU 0's debug registers)
  const regs = new Set(plan.init.map((o) => o.addr));
  for (const w of sim.writes) assert.ok(w.ap === 0 ? w.addr < 0x30000 || regs.has(w.addr) : DEBUG.has(w.addr), `${w.ap}: 0x${w.addr.toString(16)}`);
  // (CPU 0 halted before the first write of the AHB-AP; ps7_init's last write the SLCR locked again)
  const halt = sim.writes.findIndex((w) => w.ap === 1 && w.addr === CPU0_DEBUG + DBG.DRCR && w.value === 1);
  assert.ok(halt >= 0 && halt < sim.writes.findIndex((w) => w.ap === 0));
  const slcr = sim.writes.filter((w) => w.ap === 0 && w.addr >= SLCR_WINDOW[0]);
  assert.deepEqual([slcr[0], slcr.at(-1)].map((w) => [w.addr, w.value]), [[0xf8000008, 0xdf0d], [0xf8000004, 0x767b]]);
  assert.equal(sim.slcr.get(0xf8000154) & 0x3f33, ps7Init(ZYBO).init.find((o) => o.reg === 'UART_CLK_CTRL').value);
});

test('#4687 the load refused before any JTAG write: a plan out of bounds; a PLL that does not lock and a word not written, said', async () => {
  const s = await chainOf();
  const bad = { ...planOf(), entry: 0xffff0000 };
  await assert.rejects(loadPs(s.chain, bad), { message: 'the PS program is not loaded: its entry 0xFFFF0000: outside the on-chip memory' });
  assert.deepEqual([s.dap.writes, s.dap.cpu.halted], [[], false]);
  const p = await chainOf({ pllLocks: false });
  await assert.rejects(loadPs(p.chain, planOf(), { pollTries: 5 }), { message: 'ps7_init: PLL_STATUS (0xF800010C) never set its bits 0x00000001 (a PLL not locked?)' });
  assert.equal(p.dap.writes.filter((w) => w.ap === 0 && w.addr < 0x30000).length, 0, 'the program not written');
  assert.equal(p.dap.cpu.started, null);
  const v = await chainOf({ stuck: 0x40 });
  await assert.rejects(loadPs(v.chain, planOf()), /^Error: the on-chip memory at 0x00000040 reads 0x00000000, not 0x[0-9A-F]{8}: the program not loaded$/);
  assert.equal(v.dap.cpu.started, null, 'not started');
});
