// The Cortex-A9 emulator's modes and exceptions (#4690; DDI 0406C B1.3, B1.8, B1.9), CP15, the sleeps, and what the engine
// does not have, which stops the run. The programs assembled by LLVM; the expected values worked out by hand; the
// exceptions' entry and return addresses compared with Arm's pseudocode (DDI 0597).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build, core, run } from './cortexa-lib.mjs';

const messages = (cpu) => cpu.log.map((l) => l.message);
const halted = (cpu) => assert.deepEqual([cpu.stopped, cpu.halted?.reason], [null, 'breakpoint']);

test('#4690 a reset: the Supervisor mode, interrupts masked, the ARM state, at the start given', async () => {
  const cpu = await run(' mrs r0, cpsr\n bkpt #0\n');
  halted(cpu);
  assert.deepEqual([cpu.r[0], cpu.pc, cpu.instructions, cpu.cycles, cpu.log], [0x1d3, 4, 1, 1, []]);
});

test('#4690 the registers banked: each mode its SP and LR, FIQ its R8 to R12, System the User ones; the SPSRs', async () => {
  const MODES = { fiq: 0x11, irq: 0x12, svc: 0x13, abt: 0x17, und: 0x1b, sys: 0x1f };
  const cpu = await run(` mov r8, #8
 mov r12, #12
${Object.values(MODES).map((m) => ` cps #${m}\n mov sp, #${m * 256}\n mov lr, #${m}\n${m === 0x1f ? '' : ` mov r0, #${m * 2}\n msr spsr_fsxc, r0\n`}`).join('')} cps #0x11
 mov r8, #80
 mov r12, #120
 mov r7, r8
 cps #0x1f
 mov r6, r8
 cps #0x13
 bkpt #0
`);
  halted(cpu);
  assert.deepEqual([cpu.r[6], cpu.r[7], cpu.r[8], cpu.r[12]], [8, 80, 8, 12]);
  for (const m of Object.values(MODES)) {
    cpu.psr.setMode(m);
    assert.deepEqual([cpu.r[13], cpu.r[14], m === 0x1f ? null : cpu.psr.spsr], [m * 256, m, m === 0x1f ? null : m * 2], `mode ${m}`);
  }
  assert.deepEqual([cpu.psr.user(13), cpu.psr.user(14)], [0x1f00, 0x1f]);
  cpu.psr.setMode(0x11);
  assert.deepEqual([cpu.r[8], cpu.r[12], cpu.psr.user(8), cpu.psr.user(12)], [80, 120, 8, 12]);
});

test('#4690 MSR: the fields named alone; the User mode the flags alone, CPS nothing there; the SPSR\'s bytes', async () => {
  const cpu = await run(' msr cpsr_f, #0xf0000000\n mrs r0, cpsr\n ldr r1, =0x080f0000\n msr cpsr_s, r1\n mrs r2, cpsr\n msr cpsr_c, #0x10\n mvn r3, #0x200\n msr cpsr_fc, r3\n cpsid if\n mrs r4, cpsr\n bkpt #0\n .ltorg\n');
  halted(cpu);
  assert.deepEqual([cpu.r[0], cpu.r[2], cpu.r[4]], [0xf00001d3, 0xf00f01d3, 0xf80f0110]);
  const s = await run(' mvn r0, #0\n msr spsr_fsxc, #0\n msr spsr_x, r0\n mrs r1, spsr\n msr spsr_f, r0\n mrs r2, spsr\n bkpt #0\n');
  assert.deepEqual([s.r[1], s.r[2]], [0xff00, 0xff00ff00]);
});

test('#4690 SVC and an undefined instruction: the mode, the LR, the masks, the return with SUBS and MOVS', async () => {
  const cpu = await run(` b start
 b und
 b svc
und: mrs r4, spsr
 mrs r5, cpsr
 mov r6, lr
 movs pc, lr
svc: ldr r7, [lr, #-4]
 mrs r8, cpsr
 mov r9, #1
 movs pc, lr
start: cps #0x1f
 cpsie if
 msr cpsr_f, #0x60000000
u: udf #1
s: svc #0x1234
 mrs r10, cpsr
 bkpt #0
`);
  halted(cpu);
  assert.deepEqual([cpu.r[4], cpu.r[5], cpu.r[6], cpu.r[7] & 0xffffff, cpu.r[8], cpu.r[9], cpu.r[10]], [0x6000011f, 0x6000019b, cpu.sym('u') + 4, 0x1234, 0x60000193, 1, 0x6000011f]);
  assert.deepEqual(messages(cpu), [`undefined instruction: UDF, at 0x${cpu.sym('u').toString(16).toUpperCase().padStart(8, '0')}`]);
});

test('#4690 RFE and SRS, LDM with the CPSR, LDM and STM of the User registers', async () => {
  const cpu = await run(` b start
 nop
 b svc
svc: srsdb sp!, #0x1f
 cps #0x1f
 push {r0, r1}
 mov r0, #99
 pop {r0, r1}
 rfeia sp!
start: mov sp, #0x1000
 cps #0x1f
 mov sp, #0x2000
 mov lr, #77
 mov r0, #1
 mov r1, #2
 svc #0
 mov r2, sp
 mrs r3, cpsr
 cps #0x13
 ldr r4, =data
 stmia r4, {r0, sp, lr}^
 add r5, r4, #12
 ldmia r5, {r6, lr}^
 ldr r7, =0x6000001f
 msr spsr_fsxc, r7
 adr r8, back
 push {r8}
 ldm sp!, {pc}^
 nop
back: mrs r9, cpsr
 mov r10, lr
 bkpt #0
data: .word 0, 0, 0, 6, 55
 .ltorg
`);
  halted(cpu);
  const at = cpu.sym('data');
  assert.deepEqual([...cpu.r.slice(0, 4)], [1, 2, 0x2000, 0x1df]);
  assert.deepEqual([0, 4, 8].map((o) => cpu.bus.read(at + o, 4)), [1, 0x2000, 77]);
  assert.deepEqual([cpu.r[6], cpu.r[9], cpu.r[10], cpu.psr.banks[0x13].r13], [6, 0x6000001f, 55, 0x1000]);
});

const INTERRUPTS = ` b start
 .rept 5
 b .
 .endr
 b irq
fiq: mov r8, #1
 mrs r9, cpsr
 str r8, [r10]
 subs pc, lr, #4
irq: mrs r5, cpsr
 mov r6, lr
 str r6, [r4]
 subs pc, lr, #4
start: ldr r4, =0x50000000
 cps #0x11
 ldr r10, =0x50000004
 cps #0x1f
`;
/** A timer whose lines rise at `at` cycles, IRQ's and FIQ's, and fall when their registers are written. */
function timer(at) {
  let now = 0;
  const t = { cpu: null, raised: [], tick(n) { now += n; for (const x of ['irq', 'fiq']) if (at[x] != null && now >= at[x]) { t.cpu[x] = true; t.raised.push([x, now]); at[x] = null; } },
    next: () => Math.min(...['irq', 'fiq'].map((x) => (at[x] == null ? Infinity : Math.max(1, at[x] - now)))) };
  t.device = [0x50000000, 8, { write: (off) => { t.cpu[off ? 'fiq' : 'irq'] = false; } }];
  return t;
}
async function interrupted(asm, at, cycles = 1000) {
  const t = timer(at), cpu = core(await build({ asm: `.global _start\n_start:\n${INTERRUPTS}${asm}\n bkpt #0\n .ltorg\n` }), { devices: { timer: t.device } });
  t.cpu = cpu;
  cpu.tickers.push(t);
  cpu.run(cycles);
  return { cpu, t };
}

test('#4690 IRQ and FIQ: taken between two instructions, masked until enabled, FIQ first, their return', async () => {
  const { cpu, t } = await interrupted(' cpsie if\n mov r0, #0\nloop: add r0, r0, #1\n cmp r0, #30\n bne loop', { irq: 20 });
  halted(cpu);
  assert.deepEqual([cpu.r[0], cpu.r[5] & 0xfffffff, t.raised], [30, 0x192, [['irq', 20]]]);
  assert.ok(cpu.r[6] - 4 >= cpu.sym('loop') && cpu.r[6] - 4 < cpu.sym('loop') + 12);
  const both = await interrupted(' nop\n nop\n nop\n nop\nm: cpsie if\n mov r0, #7', { irq: 6, fiq: 6 });
  halted(both.cpu);
  both.cpu.psr.setMode(0x11);
  // (the FIQ's handler ran whole before the IRQ's: it masks both)
  assert.deepEqual([both.cpu.r[0], both.cpu.r[8], both.cpu.r[9] & 0x1ff, both.cpu.r[6]], [7, 1, 0x1d1, both.cpu.sym('m') + 8]);
  const masked = await interrupted(' mov r0, #0\n1: add r0, r0, #1\n cmp r0, #30\n bne 1b', { irq: 10 });
  halted(masked.cpu);
  assert.deepEqual([masked.cpu.r[5], masked.cpu.irq], [0, true]);
});

test('#4690 WFI sleeps to the next event, woken by a masked interrupt too; WFE by an event or one not masked', async () => {
  const wfi = await interrupted('w: wfi\n mov r0, #1', { irq: 500 });
  halted(wfi.cpu);
  assert.deepEqual([wfi.cpu.r[0], wfi.cpu.r[5], wfi.cpu.cycles], [1, 0, 501]);
  assert.ok(wfi.cpu.instructions < 12);
  const taken = await interrupted(' cpsie i\n wfi\n mov r0, #1', { irq: 500 });
  halted(taken.cpu);
  assert.equal(taken.cpu.r[0], 1);
  assert.equal(taken.cpu.r[5] & 0x1ff, 0x1d2);   // (the FIQ still masked)
  const sev = await run(' sev\n wfe\n mov r0, #1\n wfe\n mov r0, #2\n bkpt #0\n', { cycles: 5000 });
  assert.deepEqual([sev.r[0], sev.sleeping, sev.cycles, sev.stopped, sev.halted], [1, 'wfe', 5000, null, null]);
  const masked = await interrupted(' wfe\n mov r0, #1', { irq: 100 });
  assert.deepEqual([masked.cpu.r[0], masked.cpu.sleeping], [0, 'wfe']);
});

test('#4690 the vectors: VBAR\'s, the high ones; a prefetch abort; a handler that is none stops the run', async () => {
  const cpu = await run(' ldr r0, =table\n mcr p15, 0, r0, c12, c0, 0\n svc #0\n .balign 32\ntable: .word 0, 0\n b hit\nhit: mov r1, #1\n bkpt #0\n .ltorg\n');
  halted(cpu);
  assert.equal(cpu.r[1], 1);
  const pre = await run(' b start\n nop\n nop\n b pre\npre: mov r1, lr\n mrc p15, 0, r2, c5, c0, 1\n mrc p15, 0, r3, c6, c0, 2\n bkpt #0\nstart: ldr r0, =0x60000000\n bx r0\n .ltorg\n');
  halted(pre);
  assert.deepEqual([...pre.r.slice(1, 4)], [0x60000004, 8, 0x60000000]);
  assert.deepEqual(messages(pre), ['the program counter at 0x60000000: no memory there, at 0x60000000']);
  const high = await run(' mrc p15, 0, r0, c1, c0, 0\n orr r1, r0, #0x2000\n mcr p15, 0, r1, c1, c0, 0\n svc #0\n');
  assert.equal(high.r[0], 0x00c50078);
  assert.deepEqual([high.stopped.kind, high.stopped.pc], ['stuck', 0xffff000c]);
  assert.match(high.stopped.reason, /^the exception's vector at 0xFFFF000C raises the same exception \(the program counter at 0xFFFF000C: no memory there\)$/);
});

test('#4690 BKPT: the debugger\'s halt, or with none a prefetch abort (IFSR\'s debug event), said', async () => {
  const cpu = await run(' b start\n nop\n nop\n b pre\npre: mrc p15, 0, r2, c5, c0, 1\n1: b 1b\nstart: bkpt #7\n', { debug: false, cycles: 20 });
  assert.deepEqual([cpu.r[2], cpu.halted, cpu.r[14]], [2, null, cpu.sym('start') + 4]);
  assert.deepEqual(messages(cpu), [`BKPT #7 with no debugger, at 0x000000${cpu.sym('start').toString(16).toUpperCase()}`]);
});

test('#4690 CP15: the identification, the registers kept, the maintenance that does nothing; the User mode refused', async () => {
  const cpu = await run(` mrc p15, 0, r0, c0, c0, 0
 mrc p15, 0, r1, c0, c0, 5
 mrc p15, 4, r2, c15, c0, 0
 mov r3, #0x1234
 mcr p15, 0, r3, c13, c0, 2
 mcr p15, 0, r3, c7, c5, 0
 mcr p15, 0, r3, c8, c7, 0
 isb
 dsb
 dmb
 pld [r3]
 ldr r4, =0x00c5187d
 bic r4, r4, #1
 mcr p15, 0, r4, c1, c0, 0
 mrc p15, 0, r5, c1, c0, 0
 cps #0x10
 mrc p15, 0, r6, c13, c0, 2
 bkpt #0
 .ltorg
`);
  halted(cpu);
  assert.deepEqual([...cpu.r.slice(0, 3), cpu.r[5], cpu.r[6], cpu.log], [0x413fc090, 0x80000000, 0xf8f00000, 0x00c5187c, 0x1234, []]);
  const user = await run(' b start\n mov r1, #1\n bkpt #0\nstart: cps #0x10\nu: mrc p15, 0, r0, c1, c0, 0\n');
  assert.equal(user.r[1], 1);
  assert.deepEqual(messages(user), ['undefined instruction: MRC p15, 0, R0, c1, c0, 0 in the User mode, at 0x00000010']);
});

test('#4690 what the Cortex-A9 does not have is an undefined instruction, said: SDIV and UDIV, a coprocessor', async () => {
  for (const [w, says] of [['0xe710f211', 'SDIV, which the Cortex-A9 does not have'], ['0xe730f211', 'UDIV, which the Cortex-A9 does not have'], ['0xee000510', 'coprocessor 5, which the Cortex-A9 does not have'],
    ['0xe7f000f0', 'UDF'], ['0xe1400070', 'no miscellaneous instruction (0xE1400070)']]) {
    const cpu = await run(` b start\n mov r1, #1\n bkpt #0\nstart: .word ${w}\n`);
    halted(cpu);
    assert.deepEqual([cpu.r[1], messages(cpu)], [1, [`undefined instruction: ${says}, at 0x0000000C`]]);
  }
});

test('#4690 what the engine does not have stops the run, named, with its address; a condition that fails skips it', async () => {
  const CASES = [
    ['vadd.f32 s0, s1, s2', 'a floating-point (VFP) or Advanced SIMD (NEON) instruction'], ['vldr d0, [r0]', 'a floating-point (VFP) or Advanced SIMD (NEON) instruction'], ['vmrs r0, fpscr', 'a floating-point (VFP) or Advanced SIMD (NEON) instruction'],
    ['vadd.i32 q0, q1, q2', 'an Advanced SIMD (NEON) instruction'], ['vld1.8 {d0}, [r0]', 'an Advanced SIMD (NEON) instruction'],
    ['ldr r0, =0x101\n x: bx r0', 'the branch to 0x00000101, in the Thumb state'], ['setend be', 'SETEND BE (big-endian data)'], ['smc #0', 'SMC (the Security Extensions\' Monitor mode)', '.arch_extension sec\n'],
    ['cps #0x16', 'the Monitor mode (the Security Extensions)'], ['bxj r0', 'BXJ (the Jazelle state)'], ['mrc p14, 0, r0, c0, c0, 0', 'a CP14 instruction (the debug registers, ThumbEE, Jazelle)'],
    ['mrc p15, 0, r0, c9, c13, 0', 'MRC p15, 0, R0, c9, c13, 0, a CP15 register the engine does not have'], ['mov r0, #1\n x: mcr p15, 0, r0, c1, c0, 0', 'the MMU turned on (SCTLR.M)'],
    ['.word 0xfa000000', 'BLX to the Thumb state'],
  ];
  for (const [asm, what, head = ''] of CASES) {
    const cpu = core(await build({ asm: `${head}.fpu neon\n.global _start\n_start: nop\n${asm.includes('x:') ? '' : ' x: '}${asm}\n .ltorg\n` }));
    cpu.run(10);
    const at = cpu.sym('x'), h = (v) => `0x${v.toString(16).toUpperCase().padStart(8, '0')}`, w = cpu.bus.read(at, 4);
    assert.deepEqual(cpu.stopped, { kind: 'unsupported', reason: `the engine does not have ${what}: the instruction ${h(w)} at ${h(at)}`, pc: at, word: w }, asm);
    assert.deepEqual(messages(cpu), [`stopped: ${cpu.stopped.reason}`]);
    assert.equal(cpu.run(100), 0, 'stopped for good');
  }
  const skipped = await run(' .fpu neon\n cmp r0, #1\n vaddeq.f32 s0, s1, s2\n mov r1, #1\n bkpt #0\n');
  halted(skipped);
  assert.equal(skipped.r[1], 1);
});

// Arm's AArch32.ExceptionReturn (DDI 0597): "LR[1:0] … treated as being 0" in the ARM state, and the event register set
test('#4690 an exception\'s return: its address\'s low two bits ignored, by SUBS PC, LDM and RFE alike', async () => {
  const back = ' msr spsr_fsxc, #0x1f\n adr r1, there\n';
  const tail = '\n mov r0, #9\n bkpt #0\n .balign 4\nthere: mov r0, #1\n mrs r2, cpsr\n bkpt #0\n .balign 4\nframe: .space 8\n';
  for (const low of [0, 1, 2, 3]) {
    for (const [name, text] of Object.entries({
      'movs pc': `${back} orr lr, r1, #${low}\n movs pc, lr`,
      'subs pc': `${back} add lr, r1, #${low + 4}\n subs pc, lr, #4`,
      ldm: `${back} orr r1, r1, #${low}\n ldr r3, =frame\n str r1, [r3]\n ldm r3, {pc}^`,
      rfe: ` adr r1, there\n orr r1, r1, #${low}\n ldr r3, =frame\n mov r4, #0x1f\n stm r3, {r1, r4}\n rfeia r3`,
    })) {
      const cpu = await run(`${text}${tail} .ltorg\n`);
      halted(cpu);
      assert.deepEqual([cpu.r[0], cpu.r[2] & 0xff, cpu.log], [1, 0x1f, []], `${name}, bits ${low}`);
    }
  }
});

test('#4690 an exception\'s return sets the event register: the WFE after an interrupt\'s handler does not sleep, the next one does', async () => {
  const cpu = await run(' msr spsr_fsxc, #0x1f\n adr lr, there\n movs pc, lr\nthere: wfe\n mov r0, #1\n wfe\n mov r0, #2\n bkpt #0\n', { cycles: 1000 });
  assert.deepEqual([cpu.r[0], cpu.sleeping, cpu.stopped, cpu.halted], [1, 'wfe', null, null]);
});
