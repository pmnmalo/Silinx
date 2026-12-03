// The Cortex-M emulator's exception model (#6647, packages/silinx-cortexm/src/exceptions.js, scs.js, systick.js):
// programs with their own vector table, assembled by LLVM's assembler (@silinx/clang-arm), whose handlers write a
// trace in the SRAM (each entry a word: an id or a value); the trace checked against the ARMv7-M ARM's rules (B1.5):
// SysTick's period (RVR + 1 ticks, on the core's clock or the reference clock, timed by the DWT's CYCCNT), the NVIC's
// priorities, preemption, tail-chaining and subpriorities under PRIGROUP, BASEPRI and PRIMASK, SVC and PendSV with the
// thread on the PSP (EXC_RETURN, the stacked frame), the faults (UsageFault, BusFault, MemManage, their CFSR bits,
// BFAR, the escalation to a HardFault with HFSR.FORCED, a lockup), WFI's sleep, VTOR, SYSRESETREQ, a level interrupt
// from a device on the bus.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './cortexm-lib.mjs';

const TRACE = 0x20000100;
const VECTORS = `
  .syntax unified
  .thumb
  .section .vectors, "a"
  .word __stack
  .word reset
  .word nmi_h, hard_h, mem_h, bus_h, usage_h, 0, 0, 0, 0, svc_h, 0, 0, pendsv_h, systick_h
  .word irq0_h, irq1_h, irq2_h, irq3_h
  .text
  .macro TRACE id
  ldr r0, =${TRACE}
  ldr r1, [r0]
  adds r1, #1
  str r1, [r0]
  ldr r2, =\\id
  str r2, [r0, r1, lsl #2]
  .endm
  .macro TRACEREG reg
  mov r3, \\reg
  ldr r0, =${TRACE}
  ldr r1, [r0]
  adds r1, #1
  str r1, [r0]
  str r3, [r0, r1, lsl #2]
  .endm
  .thumb_func
dflt:
  mrs r3, ipsr
  TRACEREG r3
  bkpt #2
  .ltorg
`;
const WEAK = ['nmi_h', 'hard_h', 'mem_h', 'bus_h', 'usage_h', 'svc_h', 'pendsv_h', 'systick_h', 'irq0_h', 'irq1_h', 'irq2_h', 'irq3_h']
  .map((h) => `  .weak ${h}\n  .thumb_set ${h}, dflt\n`).join('');

/** The program `body` (it defines `reset` and its handlers) built and run until it halts (BKPT #0: done; #2: an
 *  unexpected exception) or `cycles` pass; the MCU and its trace. */
async function run(body, { part = 'stm32f103c8', cycles = 200000, setup = null } = {}) {
  const mcu = await load({ asm: `${VECTORS}${WEAK}${body}\n  .ltorg\n`, part, runtime: false });
  setup?.(mcu);
  mcu.cpu.run(cycles);
  const n = mcu.bus.read(TRACE, 4);
  const trace = Array.from({ length: n }, (_, i) => mcu.bus.read(TRACE + 4 + 4 * i, 4));
  return { mcu, cpu: mcu.cpu, trace };
}

const SYSTICK = 0xe000e010, NVIC = 0xe000e100, SCB = 0xe000ed00;

test('#6647 SysTick: an interrupt every RVR + 1 ticks of the core\'s clock, or of the reference clock (/8); COUNTFLAG', async () => {
  const body = (clk) => `
  .thumb_func
reset:
  ldr r0, =0xe0001000
  movs r1, #1
  str r1, [r0]            @ DWT CYCCNT on
  ldr r0, =${SYSTICK}
  movs r1, #99
  str r1, [r0, #4]        @ RVR
  str r1, [r0, #8]        @ CVR cleared
  movs r1, #${clk ? 7 : 3}
  str r1, [r0]            @ ENABLE, TICKINT${clk ? ', the core\'s clock' : ''}
1:
  wfi                     @ (asleep, the interrupt's entry at its tick, its latency the same each time)
  ldr r0, =${TRACE}
  ldr r0, [r0]
  cmp r0, #5
  blt 1b
  bkpt #0
  .ltorg
  .thumb_func
systick_h:
  ldr r3, =0xe0001004
  ldr r3, [r3]
  TRACEREG r3
  bx lr
`;
  for (const [clk, period] of [[1, 100], [0, 800]]) {
    const { cpu, trace } = await run(body(clk));
    assert.deepEqual(cpu.halted?.imm, 0);
    assert.equal(trace.length, 5);
    assert.deepEqual(trace.slice(1).map((t, i) => t - trace[i]), [period, period, period, period], `CLKSOURCE ${clk}`);
    assert.deepEqual(cpu.log, []);
  }
  // COUNTFLAG: set at the count to 0, cleared by CSR's read; a CVR write clears it too
  const { mcu } = await run('  .thumb_func\nreset:\n  bkpt #0\n');
  const st = mcu.cpu.scs.systick;
  mcu.bus.write(SYSTICK + 4, 4, 9);
  mcu.bus.write(SYSTICK, 4, 5);
  mcu.cpu.advance(10);
  assert.equal(mcu.bus.read(SYSTICK + 8, 4), 0);
  assert.equal(mcu.bus.read(SYSTICK, 4), 0x10005);
  assert.equal(mcu.bus.read(SYSTICK, 4), 5);
  mcu.cpu.advance(3);
  assert.equal(st.cvr, 7);
  assert.equal(mcu.cpu.exceptions.pending[15], 0, 'TICKINT clear: not pending');
});

const NESTING = (pri0, pri1) => `
  .thumb_func
reset:
  ldr r0, =${NVIC}
  movs r1, #3
  str r1, [r0]               @ ISER0: IRQ0, IRQ1
  ldr r0, =${NVIC + 0x300}   @ IPR0
  movs r1, #${pri0}
  strb r1, [r0]
  movs r1, #${pri1}
  strb r1, [r0, #1]
  ldr r0, =${NVIC + 0x100}   @ ISPR0
  movs r1, #1
  str r1, [r0]
  TRACE 9
  bkpt #0
  .ltorg
  .thumb_func
irq0_h:
  push {lr}
  TRACE 1
  ldr r0, =${NVIC + 0x100}
  movs r1, #2
  str r1, [r0]               @ IRQ1 pending
  TRACE 3
  pop {pc}
  .ltorg
  .thumb_func
irq1_h:
  TRACE 2
  mrs r3, ipsr
  TRACEREG r3
  bx lr
`;

test('#6647 the NVIC: a higher-priority interrupt preempts its handler (nested), a lower one waits and is tail-chained', async () => {
  const nested = await run(NESTING(0x80, 0x40));
  assert.deepEqual(nested.trace, [1, 2, 17, 3, 9]);
  assert.equal(nested.cpu.r[13], 0x20000000 + 20 * 1024, 'the stack back to its top');
  const chained = await run(NESTING(0x40, 0x80));
  assert.deepEqual(chained.trace, [1, 3, 2, 17, 9]);
  // equal priorities: no preemption either
  assert.deepEqual((await run(NESTING(0x40, 0x40))).trace, [1, 3, 2, 17, 9]);
  // the priority's unimplemented low bits read as zero (4 bits on the STM32)
  assert.equal(chained.mcu.bus.read(NVIC + 0x300, 2), 0x8040);
  chained.mcu.bus.write(NVIC + 0x300, 1, 0x5f);
  assert.equal(chained.mcu.bus.read(NVIC + 0x300, 1), 0x50);
});

test('#6647 PRIGROUP: the subpriority orders two pending interrupts of one group, neither preempts the other', async () => {
  // PRIGROUP 5: bits 7:6 the group, 5:4 the subpriority; IRQ0 0x60 (group 1, sub 2), IRQ1 0x50 (group 1, sub 1)
  const body = `
  .thumb_func
reset:
  ldr r0, =${SCB + 0x0c}
  ldr r1, =0x05fa0500
  str r1, [r0]
  ldr r0, =${NVIC}
  movs r1, #3
  str r1, [r0]
  ldr r0, =${NVIC + 0x300}
  ldr r1, =0x5060
  strh r1, [r0]
  cpsid i
  ldr r0, =${NVIC + 0x100}
  movs r1, #3
  str r1, [r0]
  cpsie i
  TRACE 9
  bkpt #0
  .ltorg
  .thumb_func
irq0_h:
  TRACE 1
  bx lr
  .thumb_func
irq1_h:
  push {lr}
  TRACE 2
  ldr r0, =${NVIC + 0x100}
  movs r1, #1
  str r1, [r0]
  TRACE 3
  pop {pc}
`;
  const { trace, mcu } = await run(body);
  assert.deepEqual(trace, [2, 3, 1, 9]);
  assert.equal(mcu.bus.read(SCB + 0x0c, 4), 0xfa050500, 'AIRCR: VECTKEYSTAT, PRIGROUP');
});

test('#6647 BASEPRI and PRIMASK: an interrupt masked until they are lowered, then taken at once', async () => {
  const body = `
  .thumb_func
reset:
  ldr r0, =${NVIC}
  movs r1, #1
  str r1, [r0]
  ldr r0, =${NVIC + 0x300}
  movs r1, #0x80
  strb r1, [r0]
  movs r1, #0x80
  msr basepri, r1
  ldr r0, =${NVIC + 0x100}
  movs r1, #1
  str r1, [r0]
  TRACE 5
  movs r1, #0x90
  msr basepri_max, r1      @ (not lower: ignored)
  TRACE 6
  cpsid i
  movs r1, #0
  msr basepri, r1
  TRACE 7
  cpsie i
  TRACE 8
  bkpt #0
  .ltorg
  .thumb_func
irq0_h:
  TRACE 1
  bx lr
`;
  assert.deepEqual((await run(body)).trace, [5, 6, 7, 1, 8]);
});

test('#6647 SVC and PendSV: the thread on the PSP, the frame on it, EXC_RETURN 0xFFFFFFFD, a stacked R0 changed by the handler', async () => {
  const body = `
  .thumb_func
reset:
  ldr r0, =0x20004000
  msr psp, r0
  movs r0, #2
  msr control, r0
  isb
  movs r0, #7
  svc #42
  TRACEREG r0
  mrs r3, control
  TRACEREG r3
  mov r3, sp
  TRACEREG r3
  ldr r0, =${SCB + 4}
  ldr r1, =0x10000000
  str r1, [r0]              @ PENDSVSET
  TRACE 9
  bkpt #0
  .ltorg
  .thumb_func
svc_h:
  mov r3, lr
  TRACEREG r3
  tst lr, #4
  ite eq
  mrseq r12, msp
  mrsne r12, psp
  ldr r3, [r12, #24]        @ the stacked PC
  ldrb r3, [r3, #-2]        @ SVC's immediate
  TRACEREG r3
  ldr r3, [r12]
  adds r3, #100
  str r3, [r12]             @ the stacked R0: the result
  mov r3, sp
  TRACEREG r3
  bx lr
  .ltorg
  .thumb_func
pendsv_h:
  TRACE 14
  bx lr
`;
  const { trace, cpu } = await run(body);
  assert.deepEqual(trace.map((v) => v >>> 0), [0xfffffffd, 42, 0x20000000 + 20 * 1024, 107, 2, 0x20004000, 14, 9]);
  assert.equal(cpu.psp, 0x20004000);
  assert.equal(cpu.msp, 0x20000000 + 20 * 1024);
});

const FAULT = (code, setup = '') => `
  .thumb_func
reset:
${setup}
  TRACE 9
${code}
  TRACE 10
  bkpt #0
  .ltorg
  .thumb_func
hard_h:
  ldr r3, =${SCB + 0x2c}
  ldr r3, [r3]
  TRACEREG r3
  b report
  .thumb_func
usage_h:
bus_h:
mem_h:
  mrs r3, ipsr
  TRACEREG r3
report:
  ldr r3, =${SCB + 0x28}
  ldr r3, [r3]
  TRACEREG r3
  ldr r3, [sp, #24]          @ the stacked PC: the faulting instruction
  TRACEREG r3
  bkpt #3
  .ltorg
  .global here
here: .word 0
`;
const ENABLE_FAULTS = `
  ldr r0, =${SCB + 0x24}
  ldr r1, =0x70000
  str r1, [r0]`;

test('#6647 the faults: an undefined instruction, a division by zero (DIV_0_TRP), a bus error (BFAR), an execute-never fetch, the ARM state; their CFSR bits and stacked PC', async () => {
  const cases = [
    { code: 'fault: udf #7', exc: 6, cfsr: 1 << 16, message: /^UsageFault at 0x0800[0-9A-F]{4}: undefined instruction 0xDE07$/ },
    { code: `  ldr r0, =${SCB + 0x14}\n  ldr r1, =0x210\n  str r1, [r0]\n  movs r1, #0\nfault: udiv r0, r0, r1`, exc: 6, cfsr: 1 << 25, message: /division by zero/ },
    { code: '  ldr r0, =0x60000000\nfault: ldr r0, [r0]', exc: 5, cfsr: (1 << 9) | (1 << 15), message: /^BusFault at 0x0800[0-9A-F]{4}: bus error: read of 0x60000000: no memory or device there$/ },
    { code: `  ldr r0, =0xe0000001\nfault: blx r0`, exc: 4, cfsr: 1, message: /^MemManage at 0xE0000000: instruction fetch at 0xE0000000, an execute-never region$/, at: 0xe0000000 },
    { code: `  ldr r0, =0x08000100\nfault: bx r0`, exc: 6, cfsr: 1 << 17, message: /^UsageFault at 0x08000100: instruction at 0x08000100 in the ARM state/, at: 0x08000100 },
  ];
  for (const c of cases) {
    const { trace, cpu, mcu } = await run(FAULT(c.code, ENABLE_FAULTS));
    const at = c.at ?? (mcu.sym('fault') & ~1);
    assert.deepEqual(trace.map((v) => v >>> 0), [9, c.exc, c.cfsr, at], c.code);
    assert.equal(cpu.halted?.imm, 3);
    assert.equal(cpu.log.length, 1);
    assert.match(cpu.log[0].message, c.message);
    if (c.exc === 5) assert.equal(mcu.bus.read(SCB + 0x38, 4), 0x60000000, 'BFAR');
  }
});

test('#6647 a fault whose handler is disabled escalates to a HardFault (HFSR.FORCED); one in the HardFault is a lockup', async () => {
  const { trace, cpu, mcu } = await run(FAULT('fault: udf #1'));
  assert.deepEqual(trace.map((v) => v >>> 0), [9, 0x40000000, 1 << 16, mcu.sym('fault') & ~1]);
  assert.equal(cpu.halted?.imm, 3);
  const lock = await run(`
  .thumb_func
reset:
  udf #1
  .thumb_func
hard_h:
  udf #2
`);
  assert.equal(lock.cpu.lockup?.reason, 'a fault where a HardFault cannot be taken (undefined instruction 0xDE02)');
  assert.deepEqual(lock.cpu.log.map((l) => l.message), [
    'UsageFault at 0x0800004C: undefined instruction 0xDE01'.replace('0800004C', (lock.mcu.sym('reset') & ~1).toString(16).toUpperCase().padStart(8, '0')),
    `UsageFault at ${'0x' + (lock.mcu.sym('hard_h') & ~1).toString(16).toUpperCase().padStart(8, '0')}: undefined instruction 0xDE02`,
    'lockup: a fault where a HardFault cannot be taken (undefined instruction 0xDE02)']);
  // a stack overflowing the SRAM: the BusFault's stacking fails, a lockup
  const overflow = await run(`
  .thumb_func
reset:
  ldr r0, =0x20000008
  mov sp, r0
  push {r0-r7}
  bkpt #0
`);
  assert.match(overflow.cpu.lockup?.reason ?? '', /^stacking for HardFault failed: write to 0x1FFFFF[0-9A-F]{2}: no memory or device there \(a stack overflow\?\)$/);
});

test('#6647 SVC where it cannot preempt (PRIMASK set) and BKPT with no debugger: a HardFault, FORCED and DEBUGEVT', async () => {
  const svc = await run(FAULT('  cpsid i\nfault: svc #1'));
  assert.equal(svc.trace[1] >>> 0, 0x40000000);
  const bkpt = await run(FAULT('fault: bkpt #5'), { setup: (mcu) => { mcu.cpu.debug = false; } });
  assert.equal(bkpt.trace[1] >>> 0, 0x80000000);
  assert.equal(bkpt.trace[3], bkpt.mcu.sym('fault') & ~1);
});

test('#6647 WFI: the core sleeps until SysTick wakes it, the sleep run in stretches (few steps); SLEEPONEXIT', async () => {
  const body = (onExit) => `
  .thumb_func
reset:
  ldr r0, =${SYSTICK}
  ldr r1, =9999
  str r1, [r0, #4]
  movs r1, #7
  str r1, [r0]
${onExit ? `  ldr r0, =${SCB + 0x10}\n  movs r1, #2\n  str r1, [r0]` : ''}
1:
  wfi
  TRACE 1
  b 1b
  .ltorg
  .thumb_func
systick_h:
  TRACE 15
  bx lr
`;
  const { trace, cpu } = await run(body(false), { cycles: 50000 });
  assert.deepEqual(trace, [15, 1, 15, 1, 15, 1, 15, 1]);
  assert.ok(cpu.instructions < 200, `${cpu.instructions} instructions`);
  assert.equal(cpu.sleeping, 'wfi');
  const onExit = await run(body(true), { cycles: 50000 });
  assert.deepEqual(onExit.trace, [15, 15, 15, 15], 'the handler returns to sleep');
});

test('#6647 the SCB: CPUID by core, VTOR relocating the vector table to the SRAM, ICSR, SYSRESETREQ', async () => {
  const { mcu } = await run('  .thumb_func\nreset:\n  bkpt #0\n');
  assert.equal(mcu.bus.read(SCB, 4), 0x412fc231);
  const m4 = await run('  .thumb_func\nreset:\n  bkpt #0\n', { part: 'stm32f401re' });
  assert.equal(m4.mcu.bus.read(SCB, 4), 0x410fc241);
  const body = `
  .thumb_func
reset:
  ldr r0, =0x20002000       @ a table in the SRAM: SysTick's vector the only one
  ldr r1, =other_h
  str r1, [r0, #60]
  ldr r2, =${SCB + 8}
  str r0, [r2]
  ldr r0, =${SCB + 4}
  ldr r1, =0x04000000       @ PENDSTSET
  str r1, [r0]
  TRACE 9
  ldr r0, =${SCB + 0x0c}
  ldr r1, =0x05fa0004       @ SYSRESETREQ
  ldr r2, =${TRACE}
  ldr r3, [r2]
  cmp r3, #3
  it lt
  strlt r1, [r0]
  bkpt #0
  .ltorg
  .thumb_func
other_h:
  ldr r3, =${SCB + 4}
  ldr r3, [r3]
  TRACEREG r3
  bx lr
`;
  const { trace, cpu } = await run(body);
  // ICSR in the handler: VECTACTIVE 15, RETTOBASE; after the reset VTOR is 0 again, the SRAM kept
  assert.deepEqual(trace.map((v) => v >>> 0), [0x80f, 9, 0x80f, 9]);
  assert.equal(cpu.halted?.imm, 0);
  assert.equal(cpu.scs.vtor, 0x20002000);
});

test('#6647 a level interrupt from a device on the bus: pending while its line is high, again after its handler while it stays high', async () => {
  const body = `
  .thumb_func
reset:
  ldr r0, =${NVIC}
  movs r1, #4
  str r1, [r0]               @ IRQ2
1:
  ldr r0, =${TRACE}
  ldr r0, [r0]
  cmp r0, #3
  blt 1b
  bkpt #0
  .ltorg
  .thumb_func
irq2_h:
  TRACE 2
  ldr r0, =0x40000000
  ldr r1, [r0]
  subs r1, #1
  str r1, [r0]               @ the device's count: the line low at 0
  bx lr
`;
  const { trace, cpu, mcu } = await run(body, {
    setup: (m) => {
      let count = 3;
      m.bus.device('dev', 0x40000000, 0x400, {
        read: () => count,
        write: (off, size, v) => { count = v; m.cpu.exceptions.setLevel(2, count > 0); },
      });
      m.cpu.exceptions.setLevel(2, true);
    },
  });
  assert.deepEqual(trace, [2, 2, 2]);
  assert.equal(cpu.halted?.imm, 0);
  assert.equal(mcu.cpu.exceptions.pending[18], 0);
});
