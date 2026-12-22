// The ESP32-C3's clocks, system timer, interrupt matrix and watchdogs in the emulator (#9232, phase 2;
// packages/silinx-riscv/src/esp32c3*.js), against Espressif's Technical Reference Manual, version 1.4: chapters 6, 8,
// 10 and 12, and 1.5 for the interrupt controller.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chip, run, NO_WATCHDOGS, FAST, REGS, US, MS } from './esp32c3-lib.mjs';

const near = (v, want, by, what) => assert.ok(Math.abs(v - want) <= by, `${what}: ${v}, not ${want} ± ${by}`);

test('#9232 the ESP32-C3 at a reset: 20 MHz, its registers\' defaults', () => {
  const c = run(`li t0, SYSTEM
    lw a0, 0x58(t0)
    lw a1, 8(t0)
    lw a2, 0x10(t0)
    li t0, SYSTIMER
    lw a3, 0(t0)
    li t0, UART0
    lw a4, 0x20(t0)
    lw a5, 0x14(t0)
    li t0, IO_MUX_GPIO0
    lw a6, 36(t0)
    li t0, GPIO_FUNC0_OUT_SEL
    lw a7, 0(t0)
    ebreak`);
  assert.deepEqual([...c.cpu.x.slice(10, 18)].map((v) => v >>> 0), [1, 0x0c, 0xf9c1e06f, 0x46000000, 0x1000001c, 694, 0xb00, 0x80]);
  assert.equal(c.system.clocks.cpu, 20e6);
  assert.equal(c.now, c.cpu.cycles * 50000);
  assert.deepEqual(c.messages(), []);
});

test('#9232 the CPU\'s clock: the crystal divided, the PLL\'s 80 and 160 MHz, the RC oscillator; the time goes on', () => {
  const at = (conf, period) => { const c = run(`li t0, SYSTEM\n li t1, ${period}\n sw t1, 8(t0)\n li t1, ${conf}\n sw t1, 0x58(t0)\n ebreak`); return [c.system.clocks.cpu, c.system.clocks.apb]; };
  assert.deepEqual(at(0, 0), [40e6, 40e6]);
  assert.deepEqual(at(9, 0), [4e6, 4e6]);
  assert.deepEqual(at(0x400, 0xc), [80e6, 80e6]);
  assert.deepEqual(at(0x401, 0xd), [160e6, 80e6]);
  assert.deepEqual(at(0x801, 0), [8.75e6, 8.75e6]);
  // (1000 turns of 4 cycles: at 160 MHz, 25 µs, after the first instructions at 20 MHz)
  const c = run(`${FAST} li t1, 1000\n 1: addi t1, t1, -1\n bnez t1, 1b\n ebreak`);
  near(c.now, 25 * US, 0.6 * US, 'the time');
});

test('#9232 the system timer: a counter read through its latch, loaded, stopped', () => {
  const c = run(`li s0, SYSTIMER
    lw a0, 4(s0)
    li s1, 0x40000000
    sw s1, 4(s0)
    lw a1, 4(s0)
    lw a2, 0x44(s0)
    li t0, 1600
    1: addi t0, t0, -1
    bnez t0, 1b
    lw a3, 0x44(s0)
    sw s1, 4(s0)
    lw a4, 0x44(s0)
    li t0, 3
    sw t0, 0x0c(s0)
    li t0, 100
    sw t0, 0x10(s0)
    li t0, 1
    sw t0, 0x5c(s0)
    sw s1, 4(s0)
    lw a5, 0x40(s0)
    lw a6, 0x44(s0)
    sw zero, 0(s0)
    sw s1, 4(s0)
    lw s2, 0x44(s0)
    sw s1, 4(s0)
    lw s3, 0x44(s0)
    ebreak`);
  const x = c.cpu.x;
  assert.equal(x[10], 0, 'VALUE_VALID before an update');
  assert.equal(x[11], 1 << 29, 'and after one');
  assert.equal(x[13], x[12], 'the latch kept to the next update');
  near(x[14] - x[12], 1600 * 4 * 16 / 20, 10, 'the 16 MHz ticks of 6400 cycles at 20 MHz');
  assert.deepEqual([x[15], x[16] >= 100 && x[16] < 103], [3, true]);
  assert.equal(x[18], x[19], 'stopped');
  assert.deepEqual(c.messages(), []);
});

// a program with the system timer's comparator 0 on the CPU's interrupt 5: its handler counts in s2, its times in DATA
const alarm = (setup, { mie = 8, enable = 0x20, priority = 1, threshold = 0 } = {}) => `${NO_WATCHDOGS}
  la t0, vectors
  csrw mtvec, t0
  li s0, SYSTIMER
  li s3, DATA
  li s2, 0
  li t0, INTERRUPT
  li t1, 5
  sw t1, 0x94(t0)
  li t1, ${priority}
  sw t1, 0x128(t0)
  li t1, ${threshold}
  sw t1, 0x194(t0)
  li t1, ${enable}
  sw t1, 0x104(t0)
  li t1, 1
  sw t1, 0x64(s0)
  ${setup}
  csrwi mstatus, ${mie}
  1: wfi
  j 1b
  .align 8
  vectors: ebreak
  .rept 4
  .word 0x00100073
  .endr
  j handler
  handler: li t1, 1
  sw t1, 0x6c(s0)
  li t1, 0x40000000
  sw t1, 4(s0)
  lw t1, 0x44(s0)
  sw t1, 0(s3)
  addi s3, s3, 4
  addi s2, s2, 1
  mret`;
const ONCE = (count) => `li t1, ${count}\n sw t1, 0x20(s0)\n li t1, 1\n sw t1, 0x50(s0)\n li t1, 0x47000000\n sw t1, 0(s0)`;

test('#9232 an alarm at a value: once, at its count, through the interrupt matrix; one already passed, at once', () => {
  const c = chip(alarm(ONCE(16000)));   // 1 ms
  c.runTo(0.9 * MS);
  assert.deepEqual([c.cpu.x[18], c.cpu.sleeping], [0, true]);
  c.runTo(5 * MS);
  assert.equal(c.cpu.x[18], 1);
  near(c.word(REGS.DATA), 16000, 20, 'the counter in the handler');
  assert.equal(c.cpu.mcause, 0x80000005);
  assert.deepEqual(c.messages(), []);
  const late = chip(alarm(ONCE(1)));
  late.runTo(0.1 * MS);
  assert.equal(late.cpu.x[18], 1);
});

test('#9232 a periodic alarm: every period from its start', () => {
  const c = chip(alarm(`li t1, 1600
    sw t1, 0x34(s0)
    li t1, 1
    sw t1, 0x50(s0)
    li t1, 0x40000640
    sw t1, 0x34(s0)
    li t1, 0x47000000
    sw t1, 0(s0)`));
  c.runTo(1.05 * MS);
  assert.equal(c.cpu.x[18], 10);
  const times = Array.from({ length: 10 }, (_, i) => c.word(REGS.DATA + 4 * i));
  for (let i = 1; i < 10; i++) near(times[i] - times[i - 1], 1600, 2, `period ${i}`);
});

test('#9232 the interrupt controller: an interrupt disabled, of priority 0, under the threshold, or with MIE 0 is not taken', () => {
  const taken = (options) => { const c = chip(alarm(ONCE(160), options)); c.runTo(MS); return [c.cpu.x[18], c.intmtx.read(0x110)]; };
  assert.deepEqual(taken({}), [1, 0]);
  assert.deepEqual(taken({ enable: 0 }), [0, 0]);
  assert.deepEqual(taken({ priority: 0 }), [0, 0]);
  assert.deepEqual(taken({ priority: 3, threshold: 4 }), [0, 0]);
  assert.deepEqual(taken({ priority: 4, threshold: 4 }), [1, 0]);
  assert.deepEqual(taken({ mie: 0 }), [0, 0x20]);
});

test('#9232 the interrupt controller: the highest priority, then the lowest number; a source\'s status', () => {
  const c = chip('ebreak'), m = c.intmtx;
  const set = (source, n, priority) => { m.write(4 * source, n); m.write(0x114 + 4 * n, priority); };
  m.write(0x104, 0xfffffffe);
  set(50, 9, 2); set(51, 7, 2); set(52, 20, 3);
  c.bus.write(REGS.SYSTEM + 0x28, 4, 1);
  assert.deepEqual([m.next, m.read(0x110), m.read(0xf8), m.read(0xfc)], [9, 1 << 9, 0, 1 << 18]);
  c.bus.write(REGS.SYSTEM + 0x2c, 4, 1);
  assert.equal(m.next, 7);
  c.bus.write(REGS.SYSTEM + 0x30, 4, 1);
  assert.deepEqual([m.next, m.read(0x110)], [20, (1 << 7) | (1 << 9) | (1 << 20)]);
  c.bus.write(REGS.SYSTEM + 0x30, 4, 0);
  assert.equal(m.next, 7);
  m.write(4 * 51, 0);   // (its source routed nowhere)
  assert.equal(m.next, 9);
  // two sources on one interrupt: any of them
  m.write(4 * 51, 9);
  c.bus.write(REGS.SYSTEM + 0x28, 4, 0);
  assert.equal(m.next, 9);
  c.bus.write(REGS.SYSTEM + 0x2c, 4, 0);
  assert.equal(m.next, 0);
});

test('#9232 an edge interrupt: kept after its source falls, cleared by its clear bit once claimed or disabled', () => {
  const c = chip('ebreak'), m = c.intmtx;
  const raise = (v) => c.bus.write(REGS.SYSTEM + 0x28, 4, v);
  m.write(4 * 50, 3); m.write(0x114 + 12, 1); m.write(0x108, 8); m.write(0x104, 8);
  raise(1); raise(0);
  assert.equal(m.next, 3);
  const clear = () => { m.write(0x10c, 8); m.write(0x10c, 0); };
  clear();
  assert.equal(m.next, 3, 'not claimed yet: its clear bit has no effect');
  m.claim(3);
  clear();
  assert.equal(m.next, 0);
  raise(1);
  m.write(0x104, 0); clear(); m.write(0x104, 8);
  assert.equal(m.next, 0, 'disabled, cleared, enabled again: flushed');
  raise(0);
  m.write(0x104, 0); raise(1); m.write(0x104, 8);
  assert.equal(m.next, 0, 'an edge while disabled is not captured');
});

test('#9232 the watchdogs left on: the chip reset by the super watchdog, MWDT0 or the RTC\'s, said, its cause kept', () => {
  const loop = '1: j 1b';
  const c = chip(loop);
  c.runTo(0.9e12);
  assert.deepEqual(c.messages(), []);
  c.runTo(1.1e12);
  assert.deepEqual(c.messages(), ['the chip was reset: the super watchdog was not fed']);
  assert.equal(c.bus.read(REGS.RTC_CNTL + 0x38, 4), 0x12);
  // (the super watchdog fed by itself: MWDT0's 26,000,000 cycles of the APB's 20 MHz, 1.3 s)
  const swd = 'li t0, RTC_CNTL\n li t1, 0x8F1D312A\n sw t1, 0xb0(t0)\n li t1, 0x84b00000\n sw t1, 0xac(t0)\n';
  const g = chip(swd + loop);
  g.runTo(1.29e12);
  assert.deepEqual(g.messages(), []);
  g.runTo(1.31e12);
  assert.deepEqual([g.messages(), g.rtc.cause], [['the chip was reset: TIMG0\'s watchdog was not fed'], 7]);
  // (MWDT0 off too: the RTC's 400,000 cycles of 136 kHz, 2.94 s)
  const r = chip(`${swd} li t0, TIMG0\n sw zero, 0x48(t0)\n${loop}`);
  r.runTo(2.93e12);
  assert.deepEqual(r.messages(), []);
  r.runTo(2.95e12);
  assert.deepEqual([r.messages(), r.rtc.cause], [['the chip was reset: the RTC\'s watchdog was not fed'], 9]);
});

test('#9232 the watchdogs turned off: no reset; written without their key, still on', () => {
  const off = chip(`${NO_WATCHDOGS} 1: j 1b`);
  off.runTo(4e12);
  assert.deepEqual([off.messages(), off.rtc.cause], [[], 1]);
  const keyless = chip('li t0, RTC_CNTL\n li t1, 0x80000000\n sw t1, 0xac(t0)\n sw zero, 0x90(t0)\n li t0, TIMG0\n sw zero, 0x64(t0)\n sw zero, 0x48(t0)\n lw a0, 0x48(t0)\n 1: j 1b');
  keyless.runTo(1.1e12);
  assert.equal(keyless.cpu.x[10], 0x4c000);
  assert.deepEqual(keyless.messages(), ['the chip was reset: the super watchdog was not fed']);
});

test('#9232 a watchdog of the program\'s: its stages, an interrupt then a reset; fed, neither', () => {
  // MWDT1 on the crystal, 40,000 cycles a tick (1 ms): stage 0 an interrupt at 10 ms, stage 1 a CPU reset 5 ms later
  const program = (feed) => `${NO_WATCHDOGS} li t0, TIMG1
    li t1, 0x9c400000
    sw t1, 0x4c(t0)
    li t1, 10
    sw t1, 0x50(t0)
    li t1, 5
    sw t1, 0x54(t0)
    li t1, 0xB0200000
    sw t1, 0x48(t0)
    1: ${feed}
    j 1b`;
  const c = chip(program('nop'));
  c.runTo(9.9 * MS);
  assert.equal(c.word(REGS.TIMG1 + 0x74), 0);
  c.runTo(10.1 * MS);
  assert.equal(c.word(REGS.TIMG1 + 0x74), 2);
  c.runTo(15.1 * MS);
  assert.deepEqual([c.messages(), c.rtc.cause], [['the chip was reset: TIMG1\'s watchdog was not fed'], 0x11]);
  const fed = chip(program('sw zero, 0x60(t0)'));
  fed.runTo(50 * MS);
  assert.deepEqual([fed.messages(), fed.word(REGS.TIMG1 + 0x74)], [[], 0]);
});

test('#9232 a software reset: the program begun again, its cause; no message, the time going on', () => {
  const c = run(`li t0, RTC_CNTL
    lw a0, 0x38(t0)
    li t1, 3
    beq a0, t1, 1f
    li t1, 0x80000000
    sw t1, 0(t0)
    1: ebreak`);
  assert.deepEqual([c.cpu.x[10], c.messages(), c.cpu.x[6]], [3, [], 3]);
  assert.ok(c.now > 0.5 * US);
});

test('#9232 a program that crashes with no handler: said, then the watchdog\'s reset', () => {
  const c = chip('.word 0');
  c.runTo(1.05e12);
  const stopped = 'stopped: the exception handler at 0x00000000 raises an exception at its first instruction (instruction access fault: no memory there)';
  // (after the reset the same program crashes again: its first messages, of the same places, said once)
  assert.deepEqual(c.messages(), ['illegal instruction 0x0000, at 0x40380000', 'instruction access fault: no memory there, at 0x00000000', stopped,
    'the chip was reset: the super watchdog was not fed', stopped]);
  near(c.cpu.log[3].time, 1e12, US, 'the reset\'s time');
});

test('#9232 what the emulator has not: the ROM, a peripheral, a timer group\'s timer; bytes through the instruction bus', () => {
  const rom = chip('la t0, handler\n csrw mtvec, t0\n li t0, 0x40000050\n jr t0\n .align 8\n handler: ebreak');
  rom.runTo(MS);
  assert.deepEqual(rom.messages(), ['instruction access fault: the chip\'s ROM holds no program, at 0x40000050']);
  const other = run('li t0, 0x60019000\n lw a0, 0(t0)\n sw t0, 0(t0)\n lw a1, 0(t0)\n li t0, TIMG0\n li t1, 0x80000000\n sw t1, 0(t0)\n ebreak');
  assert.deepEqual([other.cpu.x[10], other.cpu.x[11]], [0, 0]);
  assert.deepEqual(other.messages(), ['the LED PWM is not modelled: its registers read 0 and ignore writes', 'TIMG0\'s general-purpose timer is not modelled: it does not count']);
  // (the radio's registers are at two places: said once)
  const radio = run('li t0, 0x60006000\n lw a0, 0(t0)\n li t0, 0x6001d000\n lw a1, 0(t0)\n ebreak');
  assert.deepEqual([radio.cpu.x[10], radio.cpu.x[11], radio.messages()], [0, 0, ['the radio is not modelled: its registers read 0 and ignore writes']]);
  const bytes = chip('la t0, handler\n csrw mtvec, t0\n la t0, handler\n lw a0, 0(t0)\n lbu a1, 0(t0)\n ebreak\n .align 8\n handler: ebreak');
  bytes.runTo(MS);
  assert.equal(bytes.cpu.mcause, 5);
  assert.match(bytes.messages()[0], /^load access fault: read of 0x403801[0-9A-F]{2}: the SRAM@0x40380000 gives aligned words only, at /);
  // (the same SRAM by the data bus: a byte)
  assert.equal(run('li t0, DATA\n li t1, 0x1234\n sw t1, 0(t0)\n lbu a0, 1(t0)\n ebreak').cpu.x[10], 0x12);
});
