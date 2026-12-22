// The Cortex-A9 emulator's loads and stores (#4690; DDI 0406C A8.8): each addressing mode, LDM and STM in their four
// orders, the exclusives, the aborts (the base register left as it was), and the encodings the architecture calls
// UNPREDICTABLE, which stop the run. The programs assembled by LLVM; the expected values worked out by hand here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build, core, run } from './cortexa-lib.mjs';

const DATA = '\n bkpt #0\n .balign 8\ndata: .word 0x83828180, 0x87868584, 0x8b8a8988, 0x8f8e8d8c\n';
const D = [0x83828180, 0x87868584, 0x8b8a8988, 0x8f8e8d8c];
const word = (cpu, a) => cpu.bus.read(a, 4);

/** `asm` run with R1 the data's address + 4 and R2 4; the core, halted, with no message. */
async function go(asm) {
  const cpu = await run(` ldr r1, =data + 4\n mov r2, #4\n${asm}${DATA} .ltorg\n`);
  assert.deepEqual([cpu.stopped, cpu.halted?.reason, cpu.log], [null, 'breakpoint', []], asm);
  return cpu;
}

test('#4690 the loads: word, byte, halfword, signed, doubleword, every addressing mode and its write back', async () => {
  // [the load, R0, R1's change]
  const LOADS = [
    ['ldr r0, [r1]', D[1], 0], ['ldr r0, [r1, #4]', D[2], 0], ['ldr r0, [r1, #-4]', D[0], 0], ['ldr r0, [r1, #4]!', D[2], 4], ['ldr r0, [r1], #-4', D[1], -4],
    ['ldr r0, [r1, r2]', D[2], 0], ['ldr r0, [r1, -r2]!', D[0], -4], ['ldr r0, [r1, r2, lsl #1]', D[3], 0], ['ldr r0, [r1], r2, lsr #1', D[1], 2],
    ['ldr r0, [r1, r2, lsr #32]', D[1], 0], ['ldr r0, data + 12', D[3], 0], ['ldrt r0, [r1], #4', D[1], 4],
    ['ldrb r0, [r1, #1]', 0x85, 0], ['ldrb r0, [r1, -r2]', 0x80, 0], ['ldrb r0, [r1], #3', 0x84, 3], ['ldrbt r0, [r1], #1', 0x84, 1],
    ['ldrh r0, [r1, #2]', 0x8786, 0], ['ldrh r0, [r1, r2]!', 0x8988, 4], ['ldrh r0, [r1], #-2', 0x8584, -2], ['ldrh r0, data + 2', 0x8382, 0],
    ['ldrsb r0, [r1, #3]', 0xffffff87, 0], ['ldrsb r0, [r1, -r2]!', 0xffffff80, -4], ['ldrsh r0, [r1, #2]', 0xffff8786, 0], ['ldrsh r0, [r1], r2', 0xffff8584, 4],
    ['ldrht r0, [r1], #2', 0x8584, 2],
  ];
  const cpu = core(await build({ asm: `.global _start\n_start:\n${LOADS.map(([t], i) => `t${i}: ${t}\n bkpt #0\n`).join('')}${DATA}` }));
  for (const [i, [t, v, change]] of LOADS.entries()) {
    const at = cpu.sym('data') + 4;
    cpu.r[1] = at; cpu.r[2] = 4; cpu.pc = cpu.sym(`t${i}`); cpu.halted = null;
    cpu.run(3);
    assert.deepEqual([cpu.r[0], cpu.r[1] - at, cpu.stopped], [v, change, null], t);
  }
  const d = await go(' ldrd r4, r5, [r1, #4]!\n ldrd r6, r7, [r1, -r2]\n ldrd r8, r9, [r1], #-8\n');
  assert.deepEqual([...d.r.slice(4, 10), d.r[1]], [D[2], D[3], D[1], D[2], D[2], D[3], d.sym('data')]);
  assert.deepEqual(cpu.log, []);
});

test('#4690 the stores: their bytes alone changed, the PC stored as the instruction and 8', async () => {
  const cpu = await go(' ldr r0, =0x11223344\n mov r5, r0, ror #16\n strb r0, [r1, #-3]\n strh r0, [r1, #2]\n str r0, [r1, #4]!\n strd r4, r5, [r1, #4]\n');
  const at = cpu.sym('data');
  // (STRD over the last word and the one past the data)
  assert.deepEqual([0, 4, 8, 12, 16].map((o) => word(cpu, at + o)), [0x83824480, 0x33448584, 0x11223344, 0, 0x33441122]);
  const pc = await go('here: str pc, [r1]\n');
  assert.equal(word(pc, pc.sym('data') + 4), pc.sym('here') + 8);
});

test('#4690 LDM and STM: the four orders, the lowest register at the lowest address, the base written back', async () => {
  for (const [mode, first, back] of [['ia', 0, 12], ['ib', 4, 12], ['da', -8, -12], ['db', -12, -12]]) {
    const cpu = await go(` add r1, r1, #64\n mov r6, r1\n mov r3, #3\n mov r5, #5\n mov lr, #14\n stm${mode} r1!, {r3, r5, lr}\n mov r7, r1\n ldm${mode === 'ia' ? 'db' : mode === 'ib' ? 'da' : mode === 'da' ? 'ib' : 'ia'} r1!, {r8, r9, r10}\n`);
    const base = cpu.r[6];
    assert.deepEqual([word(cpu, base + first), word(cpu, base + first + 4), word(cpu, base + first + 8)], [3, 5, 14], mode);
    assert.deepEqual([cpu.r[7] - base, cpu.r[1] - base, ...cpu.r.slice(8, 11)], [back, 0, 3, 5, 14], mode);
  }
  // the base stored first is the one before; a load without write back may have it in its list
  const cpu = await go(' add r1, r1, #32\n mov r6, r1\n stmia r1!, {r1, r2}\n ldr r1, =data\n ldmia r1, {r0, r1, r2}\n');
  assert.equal(word(cpu, cpu.r[6]), cpu.r[6]);
  assert.deepEqual([...cpu.r.slice(0, 3)], D.slice(0, 3));
});

test('#4690 the PC loaded: LDR, LDM (a return), a table\'s branch', async () => {
  const cpu = await run(' ldr sp, =0x1000\n bl f\n mov r5, #5\n ldr pc, =g\n mov r6, #1\ng: mov r0, #1\n ldr pc, [pc, r0, lsl #2]\n nop\n .word a, b\na: mov r7, #1\n bkpt #0\nb: mov r7, #2\n bkpt #0\nf: push {r4, lr}\n mov r4, #4\n pop {r4, pc}\n');
  assert.deepEqual([cpu.r[4], cpu.r[5], cpu.r[6], cpu.r[7], cpu.r[13], cpu.stopped], [0, 5, 0, 2, 0x1000, null]);
});

test('#4690 the exclusives: one store for each load, none without it or after CLREX; SWP undefined until enabled', async () => {
  const cpu = await go(` mov r3, #7
 strex r4, r3, [r1]
 ldrex r5, [r1]
 strex r6, r3, [r1]
 strex r7, r3, [r1]
 ldrexb r8, [r1]
 clrex
 strexb r8, r2, [r1]
 ldrexh r9, [r1]
 strexh r9, r2, [r1]
 add r1, r1, #4
 ldrexd r10, r11, [r1]
 strexd r12, r2, r3, [r1]
`);
  const at = cpu.sym('data');
  assert.deepEqual([...cpu.r.slice(4, 13)], [1, D[1], 0, 1, 1, 0, D[2], D[3], 0]);
  assert.deepEqual([4, 8, 12].map((o) => word(cpu, at + o)), [4, 4, 7]);
  const swp = await go(' mrc p15, 0, r0, c1, c0, 0\n orr r0, r0, #0x400\n mcr p15, 0, r0, c1, c0, 0\n swp r3, r2, [r1]\n swpb r4, r0, [r1]\n');
  assert.deepEqual([swp.r[3], swp.r[4], word(swp, swp.sym('data') + 4)], [D[1], 4, swp.r[0] & 255]);
});

const ABORT = (asm) => ` b start\n b und\n b .\n b pre\n b abt\nund: mov r11, #1\n b end\npre: mov r11, #3\n b end\nabt: mov r11, #4\nend: mrs r10, spsr\n mov r9, lr\n mrc p15, 0, r8, c5, c0, 0\n mrc p15, 0, r7, c6, c0, 0\n bkpt #0\nstart: ldr r1, =data + 4\n mov r2, #4\nat: ${asm}\n bkpt #1${DATA} .ltorg\n`;

test('#4690 a data abort: no memory, not aligned; the registers as they were, the LR, the SPSR, DFSR and DFAR; said', async () => {
  const at = 'data + 4';
  for (const [asm, status, address, says] of [
    ['ldr r0, [r1, #2]!', 0x001, 6, /^load of 4 bytes at 0x[0-9A-F]{8}, not aligned \(the MMU is off\), at 0x/], ['strh r0, [r1, #-1]!', 0x801, 3, /^store of 2 bytes at/],
    ['ldrd r4, r5, [r1, #2]', 0x001, 6, /not aligned/], ['ldmia r3!, {r4, r5}', 0x008, null, /^data abort: read of 0x40000000: no memory or device there, at 0x/],
    ['str r0, [r3], #4', 0x808, null, /^data abort: write to 0x40000000: no memory/], ['ldrex r0, [r1]', null], ['pop {r4, r5}', 0x001, null, /not aligned/],
  ]) {
    const cpu = core(await build({ asm: `.global _start\n_start:\n${ABORT(asm)}` }));
    const pc = cpu.sym('at');
    cpu.run(3);
    assert.equal(cpu.pc, pc);
    cpu.r[3] = 0x40000000; cpu.r[13] = 0x1002;
    const before = [...cpu.r.slice(0, 7), cpu.r[13]];
    cpu.run(20);
    if (status === null) { assert.deepEqual([cpu.r[11], cpu.log], [0, []], asm); continue; }
    assert.equal(cpu.psr.mode, 0x17);
    cpu.psr.setMode(0x13);
    assert.deepEqual([...cpu.r.slice(0, 7), cpu.r[13]], before, `${asm}: the registers before`);
    assert.deepEqual([cpu.r[11], cpu.r[9], cpu.r[10], cpu.r[8]], [4, pc + 8, 0x1d3, status], asm);
    assert.equal(cpu.r[7], address === null ? (asm.startsWith('pop') ? 0x1002 : 0x40000000) : cpu.sym('data') + address, `${asm} ${at}`);
    assert.equal(cpu.log.length, 1);
    assert.match(cpu.log[0].message, says);
  }
});

test('#4690 what the architecture calls UNPREDICTABLE stops the run, said, nothing changed', async () => {
  // (as words: an assembler refuses most of them)
  const CASES = [
    [0xe5b11004, /written back/], [0xe4911004, /written back/], [0xe8b10002, /in the list/], [0xe8910000, /empty list/], [0xe0100190 | 15 << 16, /PC as a multiply/],
    [0xe0811092, /one register/], [0xe1c130d0 & ~0xf000 | 0x1000, /doubleword in R1/], [0xe1a0f211, /PC with a shift/], [0xe7ff0fd1, /past bit 31/],
    [0xe5d1f000, /byte/], [0xe15a1001, /comparison/], [0xe12fff12, /not a multiple of 4/, 2],
  ];
  for (const [w, says, r2 = 4] of CASES) {
    const cpu = core(await build({ asm: `.global _start\n_start: .word 0x${(w >>> 0).toString(16)}\n` }));
    cpu.r[1] = 0x100; cpu.r[2] = r2;
    const before = [...cpu.r.slice(0, 15), cpu.cpsr];
    cpu.run(1);
    const name = `0x${(w >>> 0).toString(16)}`;
    assert.equal(cpu.stopped?.kind, 'unpredictable', name);
    assert.match(cpu.stopped.reason, says, name);
    assert.ok(cpu.stopped.reason.endsWith(`: the instruction 0x${(w >>> 0).toString(16).toUpperCase()} at 0x00000000`), cpu.stopped.reason);
    assert.deepEqual([[...cpu.r.slice(0, 15), cpu.cpsr], cpu.pc, cpu.cycles], [before, 0, 0], name);
    assert.deepEqual(cpu.log.map((l) => l.message), [`stopped: ${cpu.stopped.reason}`]);
  }
});
