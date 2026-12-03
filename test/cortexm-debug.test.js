// The Cortex-M emulator's halting debug (#6647, phase 4; packages/silinx-cortexm/src/debug.js), as a probe drives it
// over SWD (C1.6 of the ARMv7-M ARM): DHCSR's halt, resume and single step with DBGKEY, its status bits (S_HALT,
// S_REGRDY, S_RETIRE_ST, S_RESET_ST cleared by a read), DCRSR and DCRDR's register transfers while halted, DEMCR's
// VC_CORERESET halting the core as it leaves a system reset (AIRCR's SYSRESETREQ: the debug registers kept), and the
// probe's accesses privileged while the program's unprivileged ones are refused.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStm32 } from '../packages/silinx-cortexm/src/index.js';

const DHCSR = 0xe000edf0, DCRSR = 0xe000edf4, DCRDR = 0xe000edf8, DEMCR = 0xe000edfc, AIRCR = 0xe000ed0c;
const S_REGRDY = 1 << 16, S_HALT = 1 << 17, S_RETIRE = 1 << 24, S_RESET = 1 << 25;

/** A part running `adds r0, #1; b .-2` from its flash (its stack at 0x20005000). */
function counting(part = 'stm32f103c8') {
  const soc = createStm32(part);
  const b = new Uint8Array([0x00, 0x50, 0x00, 0x20, 0x09, 0x00, 0x00, 0x08, 0x01, 0x30, 0xfd, 0xe7]);
  soc.load({ segments: [{ address: 0x08000000, bytes: b }] });
  return soc;
}

const reg = (soc, sel) => { soc.bus.write(DCRSR, 4, sel); return soc.bus.read(DCRDR, 4); };

test('DHCSR halts, resumes and steps the core with DBGKEY; its status bits', () => {
  const soc = counting(), cpu = soc.cpu, bus = soc.bus;
  assert.equal(bus.read(DHCSR, 4), S_REGRDY | S_RESET, 'after its power-on: S_RESET_ST');
  assert.equal(bus.read(DHCSR, 4), S_REGRDY, 'cleared by the read');
  cpu.run(100);
  assert.equal(bus.read(DHCSR, 4), S_REGRDY | S_RETIRE, 'it ran');
  bus.write(DHCSR, 4, 0x00000003);
  assert.equal(cpu.halted, null, 'no DBGKEY: ignored');
  bus.write(DHCSR, 4, 0xa05f0003);
  assert.equal(bus.read(DHCSR, 4), 0x3 | S_REGRDY | S_HALT, 'halted (nothing ran since the last read)');
  const r0 = cpu.r[0], cycles = cpu.cycles;
  cpu.run(100);
  assert.deepEqual([cpu.r[0], cpu.cycles], [r0, cycles], 'halted: nothing runs');
  assert.equal(bus.read(DHCSR, 4) & S_RETIRE, 0);
  bus.write(DHCSR, 4, 0xa05f0005);   // C_STEP, C_HALT cleared
  assert.equal(cpu.halted.reason, 'step');
  assert.equal(cpu.r[0] + cpu.cycles - r0 - cycles > 0, true, 'one instruction stepped');
  bus.write(DHCSR, 4, 0xa05f0001);   // resumed
  cpu.run(100);
  assert.ok(cpu.r[0] > r0 + 10, 'it runs again');
  bus.write(DHCSR, 4, 0xa05f0000);
  assert.equal(bus.read(DHCSR, 4) & 0xf, 0, 'C_DEBUGEN cleared');
});

test('DCRSR and DCRDR: the registers read and written while halted; refused while running', () => {
  const soc = counting(), cpu = soc.cpu, bus = soc.bus;
  cpu.run(50);
  bus.write(DCRSR, 4, 0);
  assert.deepEqual(cpu.log.map((l) => l.message), ['DCRSR written while the core runs: no register transferred (halt it first, DHCSR\'s C_HALT)']);
  bus.write(DHCSR, 4, 0xa05f0003);
  assert.equal(reg(soc, 0), cpu.r[0]);
  assert.equal(reg(soc, 13), 0x20005000);
  assert.equal(reg(soc, 17), 0x20005000, 'the MSP');
  assert.ok([0x08000008, 0x0800000a].includes(reg(soc, 15)), 'the PC, in the loop');
  assert.equal(reg(soc, 16) >>> 24 & 1, 1, 'xPSR\'s T');
  bus.write(DCRDR, 4, 1234); bus.write(DCRSR, 4, 0x10000 | 0);
  bus.write(DCRDR, 4, 0x08000008); bus.write(DCRSR, 4, 0x10000 | 15);
  bus.write(DCRDR, 4, 1); bus.write(DCRSR, 4, 0x10000 | 20);   // PRIMASK
  assert.deepEqual([cpu.r[0], cpu.pc, cpu.primask], [1234, 0x08000008, 1]);
  bus.write(DHCSR, 4, 0xa05f0001);
  cpu.run(10);
  assert.ok(cpu.r[0] > 1234, 'it runs on from the PC written');
  bus.write(DHCSR, 4, 0xa05f0003);
  assert.equal(reg(soc, 40), 0);
  assert.equal(cpu.log.at(-1).message, 'DCRSR\'s REGSEL 40 names no register: it reads 0');
  const m4 = counting('stm32f401re');
  m4.cpu.fpu.s[3] = 0x3fc00000;
  m4.bus.write(DHCSR, 4, 0xa05f0003);
  assert.equal(reg(m4, 64 + 3), 0x3fc00000, 'a Cortex-M4F\'s S3');
});

test('DEMCR\'s VC_CORERESET halts the core as it leaves a system reset; the debug registers kept', () => {
  const soc = counting(), cpu = soc.cpu, bus = soc.bus;
  bus.write(DHCSR, 4, 0xa05f0003);
  bus.write(DEMCR, 4, 1);
  bus.write(AIRCR, 4, 0x05fa0004);
  bus.write(DHCSR, 4, 0xa05f0001);
  cpu.step();   // the reset taken
  assert.equal(cpu.halted?.reason, 'reset');
  assert.equal(cpu.pc, 0x08000008, 'at the reset vector');
  assert.equal(bus.read(DEMCR, 4), 1, 'DEMCR kept');
  assert.equal(bus.read(DHCSR, 4) & (S_HALT | S_RESET | 1), S_HALT | S_RESET | 1);
  bus.write(DEMCR, 4, 0);
  bus.write(DHCSR, 4, 0xa05f0000);
  cpu.run(20);
  assert.ok(cpu.r[0] > 0, 'released, it runs');
});

test('the probe\'s accesses are privileged; the unprivileged program\'s are refused', () => {
  const soc = counting(), cpu = soc.cpu;
  cpu.control = 1;   // thread mode, unprivileged
  assert.throws(() => soc.bus.read(DHCSR, 4), { message: 'read of 0xE000EDF0: the System Control Space is privileged' });
  assert.equal(cpu.dbg.probe((bus) => bus.read(DHCSR, 4)) & S_REGRDY, S_REGRDY);
  assert.equal(cpu.probing, false, 'back to the program\'s');
});
