// The ESP32-C3's busy waits passed without running each turn (#10385, packages/silinx-riscv/src/esp32c3-wait.js): the same
// programs with the pass and without it, in windows of every width, have the same registers, memory, pins, times, messages
// and counts; the instructions the core runs counted, not timed, so that a slow machine sees the same. The ranges'
// arithmetic against every value of the ranges.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chip, node, NO_WATCHDOGS, FAST, REGS, US, MS } from './esp32c3-lib.mjs';
import { operate, branch } from '../packages/silinx-riscv/src/esp32c3-wait.js';
import { exec } from '../packages/silinx-riscv/src/exec.js';

const START = `${NO_WATCHDOGS}${FAST}`;
// GPIO5 a plain output
const LED = `li t0, ${REGS.IO_MUX_GPIO0 + 20}\n li t1, 0x1a00\n sw t1, 0(t0)\n li t0, GPIO_ENABLE_W1TS\n li t1, 0x20\n sw t1, 0(t0)\n li s8, GPIO_OUT\n li s9, 0x20\n`;
const TOGGLE = 'lw t0, 0(s8)\n xor t0, t0, s9\n sw t0, 0(s8)\n';
// the time in µs in a1:a0, as time_us_64 (core/esp32c3-header.js)
const TIME = `now: li a4, SYSTIMER
  li a5, 0x40000000
  sw a5, 4(a4)
  2: lw a5, 4(a4)
  slli a5, a5, 2
  bgez a5, 2b
  lw a0, 0x44(a4)
  lw a1, 0x40(a4)
  srli a0, a0, 4
  slli a5, a1, 28
  or a0, a0, a5
  srli a1, a1, 4
  ret
`;
// wait: a0 µs, as busy_wait_us, its return address on the stack
const WAIT = `wait: addi sp, sp, -16
  sw ra, 12(sp)
  mv s0, a0
  jal ra, now
  add s0, a0, s0
  sltu s1, s0, a0
  add s1, s1, a1
  3: jal ra, now
  bltu a1, s1, 3b
  bne a1, s1, 4f
  bltu a0, s0, 3b
  4: lw ra, 12(sp)
  addi sp, sp, 16
  ret
${TIME}`;
const STACK = 'li sp, 0x3fcd0000\n';
const BLINK = `${START}${LED}${STACK}1: ${TOGGLE} li a0, 700\n jal ra, wait\n j 1b\n${WAIT}`;

// without the pass
const plain = (c) => { c.wait.enter = () => false; return c; };
const state = (c) => { const { cpu } = c; return { x: [...cpu.x], pc: cpu.pc, cycles: cpu.cycles, instructions: cpu.instructions, ps: c.ps, mode: cpu.mode, mie: cpu.mie, mcause: cpu.mcause, mepc: cpu.mepc,
  sram: Buffer.from(c.bus.find(0x3fc80000).bytes).toString('latin1'), units: structuredClone(c.systimer.units), comps: structuredClone(c.systimer.comps), raw: c.systimer.raw,
  level: [...c.gpio.level], seen: c.gpio.seen, status: c.gpio.status, uarts: c.uarts.map((u) => [u.raw, u.tx.length, u.rx.length, structuredClone(u.sending), u.line]), log: [...cpu.log] }; };
// the same numbers on every run
const random = (seed) => () => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return seed / 0x7fffffff; };

/** The program as a node with the pass and without it, `until` ps in windows of `widths`, its inputs' `events`, the state
 *  compared at every `look`th window: { passed, ran: the instructions the core ran with it, all: those of the program }. */
function same(source, { until, widths = [0.542535 * US], events = [], look = 50, seed = 1 }) {
  const a = node(source), b = node(source), next = random(seed), outs = [[], []];
  plain(b.chip);
  let ran = 0;
  const step = a.chip.cpu.step.bind(a.chip.cpu);
  a.chip.cpu.step = (n) => { ran++; return step(n); };
  let t = 0, k = 0;
  while (t < until) {
    const end = Math.min(until, t + widths[Math.floor(next() * widths.length)]), due = events.filter((e) => e.t >= t && e.t < end);
    const ra = a.run(end, due), rb = b.run(end, due);
    assert.equal(ra.t, rb.t, `the time at ${end}`);
    outs[0].push(...ra.outputs);
    outs[1].push(...rb.outputs);
    if (++k % look === 0) assert.deepEqual(state((a.cpu, a.chip)), state(b.chip), `at ${end}`);
    t = end;
  }
  assert.deepEqual(state((a.cpu, a.chip)), state(b.chip));
  assert.deepEqual(outs[0], outs[1]);
  assert.deepEqual(a.messages(), b.messages());
  return { passed: a.chip.wait.passed, ran, all: b.cpu.instructions, outputs: outs[0] };
}

test('#10385 a delay on the system timer: the same state in windows of every width, few instructions run', () => {
  for (const widths of [[0.542535 * US], [3000, 40000, 0.3 * US, 7 * US], [100 * US]]) {
    const r = same(BLINK, { until: 3 * MS, widths, look: 97 });
    assert.equal(r.outputs.filter((o) => o.pin === 'GPIO5').length, 6);
    assert.ok(r.all > 200000, `${r.all}`);
  }
  // (the state not looked at: nothing but the ends of the waits is run)
  const r = same(BLINK, { until: 10 * MS, look: Infinity });
  assert.ok(r.ran < r.all / 50, `${r.ran} of ${r.all}`);
});

test('#10385 half a second of a delay at the USB port\'s windows: thousands of instructions run, not millions', () => {
  const n = node(`${START}${LED}${STACK}1: ${TOGGLE} li a0, 500000\n jal ra, wait\n j 1b\n${WAIT}`), { cpu } = n;
  let ran = 0;
  const step = cpu.step.bind(cpu);
  cpu.step = (c) => { ran++; return step(c); };
  const { outputs } = n.run(1, []), changes = [...outputs];
  for (let t = 0; t < 750 * MS; t += 0.542535 * US) changes.push(...n.run(t, []).outputs);
  const led = changes.filter((o) => o.pin === 'GPIO5' && o.value !== null);
  assert.deepEqual(led.slice(-2).map((o) => [o.value, Math.round(o.t / MS)]), [[1, 0], [0, 500]]);
  assert.ok(ran < 20000, `${ran}`);
  assert.ok(n.cpu.instructions > 50e6, `${n.cpu.instructions}`);
  assert.deepEqual(n.messages(), []);
});

test('#10385 a timer\'s low word alone compared by its difference, a signed one, a bit of it, its tenths', () => {
  const read = 'sw s3, 4(s2)\n lw a0, 0x44(s2)\n', head = `${START}${LED}li s2, SYSTIMER\n li s3, 0x40000000\n`;
  for (const [name, body] of Object.entries({
    difference: `1: ${TOGGLE}${read} mv s4, a0\n li s5, 9000\n 2: ${read} sub a1, a0, s4\n bltu a1, s5, 2b\n j 1b\n`,
    signed: `1: ${TOGGLE}${read} li s5, 9000\n add s4, a0, s5\n 2: ${read} sub a1, a0, s4\n bltz a1, 2b\n j 1b\n`,
    bit: `1: ${TOGGLE} 2: ${read} srli a1, a0, 12\n andi a1, a1, 1\n beqz a1, 2b\n ${TOGGLE} 3: ${read} srli a1, a0, 12\n andi a1, a1, 1\n bnez a1, 3b\n j 1b\n`,
    tenths: `li s6, 160\n li s7, 0\n 1: ${TOGGLE} addi s7, s7, 50\n 2: ${read} divu a1, a0, s6\n bltu a1, s7, 2b\n j 1b\n`,
  })) {
    const r = same(head + body, { until: 3 * MS, widths: [0.5 * US, 13 * US], look: 61, seed: 7 });
    assert.ok(r.outputs.filter((o) => o.pin === 'GPIO5').length >= 4, name);
    assert.ok(r.passed > 1000, `${name}: ${r.passed}`);
  }
});

test('#10385 a counter that goes past 32 bits in the middle of a delay', () => {
  const load = 'li s2, SYSTIMER\n sw zero, 0x0c(s2)\n li t0, 0xffffe000\n sw t0, 0x10(s2)\n li t0, 1\n sw t0, 0x5c(s2)\n';
  const r = same(BLINK.replace(STACK, STACK + load), { until: 3 * MS, widths: [2 * US, 31 * US], look: 41, seed: 3 });
  assert.ok(r.outputs.filter((o) => o.pin === 'GPIO5').length >= 5);
  assert.ok(r.passed > 1000, `${r.passed}`);
});

test('#10385 a pin waited for, set again and again; an input at its time ends the wait', () => {
  const read = `${START}${LED} li s4, GPIO_IN\n li s5, GPIO_OUT_W1TS\n`;
  const events = [...Array(12)].map((_, i) => ({ pin: 'GPIO9', t: (100 + i * 77.3) * US, value: i & 1 }));
  const r = same(`${read} 1: sw s9, 0(s5)\n lw t0, 0(s4)\n andi t0, t0, 0x200\n bnez t0, 1b\n sw s9, 4(s5)\n 2: sw s9, 4(s5)\n lw t0, 0(s4)\n andi t0, t0, 0x200\n beqz t0, 2b\n j 1b\n`, { until: MS, widths: [0.5 * US, 9 * US], events, look: 37 });
  // (its first 0 when it is made an output, then one for each fall of GPIO9)
  assert.equal(r.outputs.filter((o) => o.pin === 'GPIO5' && o.value === 0).length, 7);
  assert.ok(r.passed > 1000, `${r.passed}`);
});

test('#10385 an alarm\'s interrupt in the middle of a delay, at its time; a watchdog\'s reset and its message', () => {
  // (the system timer's comparator 0 every 90 µs, its source 37 to the CPU's interrupt 5: GPIO5 changed by its handler)
  const irq = `la t0, vectors\n csrw mtvec, t0\n li t0, INTERRUPT\n li t1, 5\n sw t1, 0x94(t0)\n li t1, 1\n sw t1, 0x128(t0)\n li t1, 0x20\n sw t1, 0x104(t0)\n
    li s2, SYSTIMER\n li t1, 0x400005a0\n sw t1, 0x34(s2)\n li t1, 1\n sw t1, 0x50(s2)\n sw t1, 0x64(s2)\n li t1, 0x47000000\n sw t1, 0(s2)\n csrrsi zero, mstatus, 8\n`;
  const vectors = `.align 8\n vectors: ${'j trap\n'.repeat(32)}trap: li t2, SYSTIMER\n li t3, 1\n sw t3, 0x6c(t2)\n lw t3, 0(s8)\n xor t3, t3, s9\n sw t3, 0(s8)\n mret\n`;
  const r = same(`${START}${LED}${STACK}${irq}1: li a0, 700\n jal ra, wait\n j 1b\n${WAIT}${vectors}`, { until: 2 * MS, widths: [0.5 * US, 21 * US], look: 53 });
  assert.ok(r.outputs.filter((o) => o.pin === 'GPIO5').length >= 20, `${r.outputs.length}`);
  assert.ok(r.passed > 1000, `${r.passed}`);
  // (the watchdogs left on, at 20 MHz: a reset in the delay)
  const w = same(`${LED}${STACK}1: ${TOGGLE} li a0, 5000000\n jal ra, wait\n j 1b\n${WAIT}`, { until: 1100 * MS, widths: [MS], look: 200 });
  assert.ok(w.passed > 1000);
});

test('#10385 a UART\'s bytes waited for by their count, sent the same', () => {
  const send = `${START} li s2, SYSTEM\n li s3, UART0\n li a0, 85\n 1: sw a0, 0(s3)\n 2: lw t0, 0x1c(s3)\n srli t0, t0, 16\n andi t0, t0, 0x3ff\n bnez t0, 2b\n lw t0, 0x64(s3)\n addi a0, a0, 1\n j 1b\n`;
  const r = same(send, { until: 2 * MS, widths: [0.5 * US, 21 * US], look: 53 });
  assert.ok(r.outputs.filter((o) => o.pin === 'GPIO21').length > 20, `${r.outputs.length}`);
  assert.ok(r.passed > 1000, `${r.passed}`);
});

test('#10385 what is no wait is run: a count, a count in the memory, a time kept in it, a read that takes a byte, a cycle count', () => {
  const head = `${START}li s2, SYSTIMER\n li s3, 0x40000000\n li s4, DATA\n li s5, UART0\n`, time = 'sw s3, 4(s2)\n lw a0, 0x44(s2)\n';
  for (const [name, body] of Object.entries({
    count: `1: addi s6, s6, 1\n ${time} j 1b\n`,
    memory: `1: lw t0, 0(s4)\n addi t0, t0, 1\n sw t0, 0(s4)\n ${time} j 1b\n`,
    kept: `1: ${time} sw a0, 4(s4)\n j 1b\n`,
    fifo: `1: lw t0, 0(s5)\n ${time} j 1b\n`,
    cycles: `csrwi 0x7e0, 1\n 1: ${time} csrr t0, 0x7e2\n j 1b\n`,
    product: `li t1, 7\n 1: ${time} mul a1, a0, t1\n j 1b\n`,
  })) assert.equal(same(head + body, { until: 0.3 * MS, widths: [5 * US], look: 7 }).passed, 0, name);
});

test('#10385 runTo leaves the chip\'s own state, whatever its caller reads', () => {
  const a = chip(BLINK), b = plain(chip(BLINK));
  for (const t of [50, 300, 301, 699.9, 700.3, 1500, 1500.001].map((v) => v * US)) {
    a.runTo(t); b.runTo(t);
    assert.deepEqual(state(a), state(b), `${t}`);
  }
  assert.ok(a.wait.passed > 1000);
});

test('#10385 the ranges: every value of an operation is in its result\'s; a branch goes one way for all of them', () => {
  const next = random(11), pick = () => { const l = [0, 1, 4090, 0x7ffffff8, 0x80000000, 0xfffffff0, Math.floor(next() * 2 ** 32)][Math.floor(next() * 7)]; return [l, Math.min(2 ** 32 - 1, l + Math.floor(next() * 12))]; };
  const word = (f7, f3, op) => ((f7 << 25) | (3 << 20) | (2 << 15) | (f3 << 12) | (1 << 7) | op) >>> 0;
  const run = (w, a, b) => { const cpu = { x: new Int32Array(32), pc: 0, next: 4, timing: { mul: 1, div: 1, jump: 3 } }; cpu.x[2] = a; cpu.x[3] = b; exec(cpu, w); return { v: cpu.x[1] >>> 0, taken: cpu.next !== 4 }; };
  let known = 0;
  const given = (fn) => { try { return fn(); } catch (e) { assert.equal(e.message, 'no wait'); return null; } };
  for (let i = 0; i < 6000; i++) {
    const a = pick(), b = next() < 0.5 ? pick() : [0, 1, 4, 31, 0xfff, 0xf0000000].slice(Math.floor(next() * 6)).slice(0, 1).flatMap((v) => [v, v]);
    for (const [f7, f3] of [[0, 0], [32, 0], [0, 1], [0, 2], [0, 3], [0, 4], [0, 5], [32, 5], [0, 6], [0, 7], [1, 5]]) {
      const r = given(() => operate(f7, f3, a, b));
      if (!r) continue;
      known++;
      for (let x = a[0]; x <= a[1]; x++) for (let y = b[0]; y <= b[1]; y++) { const { v } = run(word(f7, f3, 0x33), x, y); assert.ok(v >= r[0] && v <= r[1], `${f7} ${f3}: ${x}, ${y} is ${v}, not in ${r}`); }
    }
    for (const f3 of [0, 1, 4, 5, 6, 7]) {
      const r = given(() => branch(f3, a, b));
      if (r === null) continue;
      known++;
      // (its offset 8: taken or not)
      for (let x = a[0]; x <= a[1]; x++) for (let y = b[0]; y <= b[1]; y++) assert.equal(run(((3 << 20) | (2 << 15) | (f3 << 12) | (4 << 8) | 0x63 | (1 << 25)) >>> 0, x, y).taken, r, `branch ${f3}: ${x}, ${y}`);
    }
  }
  assert.ok(known > 40000, `${known}`);
});
