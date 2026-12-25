// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The waits of a Zynq PS's compiled program passed without running each of their turns (#10589, packages/silinx-cortexa's
// idle.js): against the same program with every turn run (`pass: false`), the registers, the clocks, the instructions, the
// bytes, the pins' changes and the accesses to the PL are the same at the end of every window; what is no wait is run.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PsArm } from '../core/zynq-ps-arm.js';
import { psOfBoard } from '../core/zynq-ps.js';
import { ZynqPsArmNode } from '../core/bench-sim-zynq-arm.js';
import { build as assemble } from './cortexa-lib.mjs';
import { compilePs } from './zynq-ps-arm-lib.mjs';
import { loopBench, randomProgram } from './zynq-run-ahead-lib.mjs';

const PS = psOfBoard('zybo-z7', '20');
const asm = (body) => assemble({ asm: `.global _start\n_start:\n${body}\n.ltorg\n` });
const state = (p) => ({ r: [...p.cpu.r], pc: p.cpu.pc, cpsr: p.cpu.cpsr, cycles: p.cpu.cycles, instructions: p.cpu.instructions, stopped: p.cpu.stopped, error: p.error, uart: p.model.uart.bytes, gpio: p.model.gpio, emio: p.model.emio, pl: p.model.pl, said: p.cpu.log });

/** The program run by windows of `steps` (ps) with its waits passed and with every turn run, the same at each window's end: the
 *  passed one's Idle. `o`: PsArm's, made for each. */
async function same(elf, steps, o = () => ({})) {
  const data = await elf, [a, b] = [true, false].map((pass) => new PsArm({ ps: PS, elf: data, pass, ...o() }));
  let t = 0;
  for (const s of steps) { t += s; a.runTo(t); b.runTo(t); assert.deepEqual(state(a), state(b), `at ${t} ps`); }
  assert.equal(b.idle, null);
  return { passed: a.idle.passed, cpu: a.cpu };
}
const windows = (n, step = 1e6) => Array.from({ length: n }, (_, i) => step + (i % 7) * 1501);

test('#10589 a loop that does nothing is passed: all but a few of its turns, the time and the instructions as if each had run', async () => {
  const { passed, cpu } = await same(asm(' mov r0, #1\nloop: b loop'), windows(20, 1e8));
  assert.ok(cpu.instructions > 1.3e6, String(cpu.instructions));
  assert.ok(cpu.instructions - passed < 200, `${cpu.instructions - passed} run`);
});

test('#10589 the UART\'s waits, its FIFO full and its transmitter emptying: the same bytes at the same times, the waits passed', async () => {
  const src = `#include <stdint.h>
#define U(o) (*(volatile uint32_t *)(0xE0001000u + (o)))
int main(void) {
  U(0) = 0x28; U(4) = 0x20; U(0x18) = 124; U(0x34) = 6; U(0) = 0x14;
  for (int k = 0; k < 100; k++) { while (U(0x2C) & 16u) { } U(0x30) = 'a' + k % 26; }
  while (!(U(0x2C) & 8u)) { }
  for (int k = 0; k < 3; k++) { U(0x30) = 'z'; while (!(U(0x2C) & 8u)) { } }
  return 0;
}`;
  const { passed, cpu } = await same(compilePs(src), windows(1200, 1e7));
  assert.ok(passed * 4 > cpu.instructions * 0.9, `${passed} turns of ${cpu.instructions} instructions`);
});

test('#10589 what is no wait is run: a count in a register, in the memory, a byte\'s store, the PL\'s registers, a pin that toggles, the status written', async () => {
  const pl = () => { let n = 0; return { pl: { read: () => BigInt(n++ & 0xff), write: () => {} } }; };
  const G = ' ldr r1, =0xE000A000\n mov r2, #0x80\n str r2, [r1, #0x204]\n str r2, [r1, #0x208]\n';
  for (const [what, body, o] of [
    ['a register', 'loop: add r0, r0, #1\n b loop'],
    ['the memory', ' ldr r1, =0x20000\nloop: ldr r0, [r1]\n add r0, r0, #1\n str r0, [r1]\n mov r0, #0\n b loop'],
    ['a byte', ' ldr r1, =0x20000\nloop: ldrb r0, [r1]\n add r0, r0, #1\n strb r0, [r1]\n mov r0, #0\n b loop'],
    ['the PL read', ' ldr r1, =0x40000000\nloop: ldr r0, [r1]\n mov r0, #0\n b loop', pl],
    ['the PL written', ' ldr r1, =0x40000000\nloop: str r1, [r1]\n b loop', pl],
    ['a pin', `${G}loop: ldr r0, [r1, #0x40]\n eor r0, r0, r2\n str r0, [r1, #0x40]\n mov r0, #0\n b loop`],
    ['a pin there and back', `${G} mov r3, #0\nloop: str r2, [r1, #0x40]\n str r3, [r1, #0x40]\n b loop`],
    ['the flags', 'loop: mrs r2, cpsr\n eor r2, r2, #0x80000000\n msr cpsr_f, r2\n b loop'],
    ['a CP15 register', ' mov r2, #0\nloop: mcr p15, 0, r2, c13, c0, 2\n b loop'],
  ]) assert.equal((await same(asm(body), windows(30), o)).passed, 0, what);
});

test('#10589 a store that leaves the memory as it was is a wait\'s; a wait of an EMIO line is passed only when the line is still in a window', async () => {
  assert.ok((await same(asm(' ldr r1, =0x20000\n mov r0, #7\n str r0, [r1]\nloop: str r0, [r1]\n b loop'), windows(10, 1e7))).passed > 1000);
  const body = asm(' ldr r1, =0xE000A000\nloop: ldr r0, [r1, #0x68]\n tst r0, #2\n beq loop\n mov r5, #1\nend: b end');
  // (the line moves between windows: at the fifth one)
  const line = (still) => () => { let reads = 0; return { emio: { ...(still ? { still } : {}), read: (bank, t) => { reads++; return bank === 2 && t >= 5e7 ? 2 : 0; } } }; };
  const steps = Array(10).fill(1e7);
  assert.ok((await same(body, steps, line(true))).passed > 1000);
  const loose = await same(body, steps, line(false));
  assert.equal(loose.cpu.r[5], 1);
});

test('#10589 a debugger\'s run is instruction by instruction: a breakpoint in a wait stops at each turn, none passed', async () => {
  const p = new PsArm({ ps: PS, elf: await asm('loop: nop\n b loop') });
  let seen = 0;
  p.runTo(1e7, () => { seen++; }, () => {});
  assert.ok(seen >= p.cpu.instructions - 1 && seen > 1000, `${seen} of ${p.cpu.instructions}`);
  assert.equal(p.idle.passed, 0);
});

test('#10589 a device whose registers are in the waves runs every turn', async () => {
  const node = new ZynqPsArmNode({ id: 'ps', ps: PS, program: { name: 'a.elf', data: await asm('loop: b loop') } });
  node.watchRegs(() => {});
  node.advanceTo(1e7);
  assert.equal(node.run.idle.passed, 0);
  node.watchRegs(null);
  node.advanceTo(2e7);
  assert.ok(node.run.idle.passed > 1000);
});

test('#10589 random programs beside a PL and an Arduino whose interrupt answers them, with and without a breakpoint: the run with every turn run', { timeout: 300000 }, async () => {
  let passed = 0;
  for (let seed = 21; seed <= 32; seed++) {
    const src = randomProgram(seed).replace(/static void/g, 'static __attribute__((unused)) void').replace('R(0xF8000000u) = 1;', '$& return 0;'), elf = await compilePs(src);
    for (const breaks of [false, true]) {
      const [every, some] = await Promise.all([false, true].map(async (pass) => {
        let node = null;
        // (its registers' waves, a recorded device's, watch every instruction: none here, as in Try it)
        const make = (q) => Object.assign(node = new ZynqPsArmNode({ ...q, pass }), { regNames: null });
        const r = await loopBench(elf, 3e9, { name: 'out/zybo.elf', breaks, make });
        if (pass) passed += node.run.idle.passed;
        return r;
      }));
      assert.deepEqual(some, every, `seed ${seed}${breaks ? ', a breakpoint' : ''}`);
    }
  }
  assert.ok(passed > 10000, String(passed));
});
