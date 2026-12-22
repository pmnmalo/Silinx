// The ESP32-C3's pins and UARTs in the emulator, and the chip behind the bench's node contract (#9232, phase 2;
// packages/silinx-riscv/src/esp32c3-gpio.js, esp32c3-uart.js, esp32c3-node.js, core/bench-sim-esp32c3.js), against
// Espressif's Technical Reference Manual, version 1.4: chapters 5 and 26.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chip, run, node, image, NO_WATCHDOGS, FAST, REGS, US, MS } from './esp32c3-lib.mjs';
import { esp32c3Contract, ESP32C3_FIDELITY } from '../core/bench-sim-esp32c3.js';
import { contractProblems, fidelityProblem } from '../core/bench-contract.js';

const near = (v, want, by, what) => assert.ok(Math.abs(v - want) <= by, `${what}: ${v}, not ${want} ± ${by}`);
/** A register's word stored: its address, its value. */
const put = (address, value) => `li t5, ${address}\n li t6, ${value}\n sw t6, 0(t5)\n`;
const get = (reg, address) => `li t5, ${address}\n lw ${reg}, 0(t5)\n`;
const pinReg = (name, n) => `0x${(REGS[name] + 4 * n).toString(16)}`;
const OUTPUT = (n) => put(pinReg('IO_MUX_GPIO0', n), 0x1a00) + put('GPIO_ENABLE_W1TS', 1 << n);

test('#9232 a pin as an output: driven when enabled, set, cleared, released; its level read back with its input on', () => {
  const c = run(`${put('GPIO_OUT_W1TS', 0x20)} ${OUTPUT(5)} ${get('a0', 'GPIO_IN')} ${put('GPIO_OUT_W1TC', 0x20)} ${get('a1', 'GPIO_IN')} ${put('GPIO_OUT', 0x20)} ${get('a2', 'GPIO_OUT')}
    ${put(pinReg('IO_MUX_GPIO0', 5), 0x1800)} ${get('a3', 'GPIO_IN')} ${put('GPIO_ENABLE_W1TC', 0x20)} ebreak`);
  assert.deepEqual(c.changes.filter(([p]) => p === 'GPIO5').map(([, v]) => v), [1, 0, 1, null]);
  assert.deepEqual([c.cpu.x[10] & 0x20, c.cpu.x[11] & 0x20, c.cpu.x[12], c.cpu.x[13] & 0x20], [0x20, 0, 0x20, 0]);
  assert.deepEqual(c.messages(), []);
});

test('#9232 the pins at a reset: GPIO9 pulled up, UART0\'s TX high on GPIO21, the others floating', () => {
  const c = chip('ebreak');
  const g = c.gpio;
  assert.deepEqual([g.level[9], g.level[21], g.drive[21], g.level[2], g.level[0]], [1, 1, 1, null, null]);
  assert.equal(g.read(0x3c) & 0x204, 0x200);
});

test('#9232 an open drain, an inverted output, the pulls', () => {
  const c = run(`${put(pinReg('GPIO_PIN0', 4), 4)} ${put('GPIO_OUT_W1TS', 0x10)} ${put(pinReg('IO_MUX_GPIO0', 4), 0x1b00)} ${put('GPIO_ENABLE_W1TS', 0x10)}
    ${get('a0', 'GPIO_IN')} ${put('GPIO_OUT_W1TC', 0x10)} ${get('a1', 'GPIO_IN')}
    ${put(pinReg('GPIO_FUNC0_OUT_SEL', 3), 0x180)} ${OUTPUT(3)} ${put(pinReg('IO_MUX_GPIO0', 2), 0x1a80)} ebreak`);
  assert.deepEqual([c.cpu.x[10] & 0x10, c.cpu.x[11] & 0x10], [0x10, 0]);
  assert.deepEqual(c.changes.filter(([p]) => p === 'GPIO4').map(([, v]) => v), [0]);
  assert.deepEqual([c.gpio.drive[3], c.gpio.level[2], c.gpio.drive[2]], [1, 0, null]);
});

test('#9232 an input from outside, over the pull; a signal of a peripheral that is not modelled, a function: said', () => {
  const c = chip(`1: ${get('a0', 'GPIO_IN')} j 1b`);
  c.runTo(10 * US);
  assert.equal(c.cpu.x[10] & 0x200, 0x200);
  c.setInput(9, 0);
  c.runTo(20 * US);
  assert.equal(c.cpu.x[10] & 0x200, 0);
  c.setInput(9, null);
  c.runTo(30 * US);
  assert.equal(c.cpu.x[10] & 0x200, 0x200);
  const other = run(`${put(pinReg('GPIO_FUNC0_OUT_SEL', 5), 45)} ${OUTPUT(5)} ${put(pinReg('IO_MUX_GPIO0', 6), 0x2000)} ebreak`);
  assert.deepEqual(other.messages(), ['GPIO5: the output signal 45 is of a peripheral that is not modelled: it drives nothing', 'GPIO6: the IO MUX\'s function 2 is not modelled: it drives nothing']);
});

test('#9232 the pins\' interrupts: each edge, each level; kept until cleared; to the CPU with their enable only', () => {
  const status = (type, levels, enable = 1) => {
    const c = chip(`${put(pinReg('GPIO_PIN0', 9), (type << 7) | (enable << 13))} ${put('GPIO_STATUS_W1TC', 0x3fffff)} 1: j 1b`);
    c.runTo(10 * US);
    let t = 10 * US;
    for (const v of levels) { c.setInput(9, v); c.runTo(t += US); }
    return [c.word(REGS.GPIO_STATUS) & 0x200, c.intmtx.source[16]];
  };
  assert.deepEqual(status(0, [0, 1]), [0, 0]);
  assert.deepEqual([status(1, [0]), status(1, [0, 1])], [[0, 0], [0x200, 1]]);
  assert.deepEqual([status(2, []), status(2, [0])], [[0, 0], [0x200, 1]]);
  assert.deepEqual([status(3, []), status(3, [0]), status(3, [0, 1])], [[0, 0], [0x200, 1], [0x200, 1]]);
  assert.deepEqual([status(4, []), status(4, [0, 1])], [[0, 0], [0x200, 1]]);
  assert.deepEqual(status(5, []), [0x200, 1]);
  assert.deepEqual(status(3, [0], 0), [0x200, 0]);
  const c = chip(`${put(pinReg('GPIO_PIN0', 9), (4 << 7) | (1 << 13))} 1: j 1b`);
  c.runTo(10 * US);
  c.setInput(9, 0);
  c.bus.write(REGS.GPIO_STATUS_W1TC, 4, 0x200);
  assert.equal(c.word(REGS.GPIO_STATUS), 0x200, 'a level that lasts sets it again');
  c.setInput(9, 1);
  c.bus.write(REGS.GPIO_STATUS_W1TC, 4, 0x200);
  assert.equal(c.word(REGS.GPIO_STATUS), 0);
});

// UART0 at 115,200 baud: its clock the crystal's 40 MHz, divided by 1, then by 347 + 4/16 (115,191 baud)
const BAUD = `li s0, UART0\n li t0, 0x03700000\n sw t0, 0x78(s0)\n li t0, 0x40015b\n sw t0, 0x14(s0)\n`;
const BIT = 1e12 * 347.25 / 40e6;

/** The frames on a pin, from its changes: each as its levels in the middle of its bits. */
function frames(changes, pin, bits, bit = BIT) {
  const own = changes.filter(([p]) => p === pin), out = [];
  const level = (t) => { let v = 1; for (const [, l, at] of own) if (at <= t) v = l; return v; };
  for (let i = 0, free = 0; i < own.length; i++) {
    const [, v, t] = own[i];
    if (v !== 0 || t < free) continue;
    out.push(Array.from({ length: bits }, (_, k) => level(t + (k + 0.5) * bit)).join(''));
    free = t + (bits - 0.5) * bit;
  }
  return out;
}

test('#9232 UART0 sends: its frames on GPIO21 at its baud rate, told to a terminal, TX_DONE at their end', () => {
  const sent = [];
  const c = chip(`${NO_WATCHDOGS}${FAST}${BAUD} li t0, 0x48\n sw t0, 0(s0)\n li t0, 0x69\n sw t0, 0(s0)\n lw a0, 0x1c(s0)\n li t2, 0x4000\n 1: lw t1, 4(s0)\n and t1, t1, t2\n beqz t1, 1b\n ebreak`);
  c.uarts[0].onTransmit((b, t) => sent.push([b, t]));
  c.runTo(MS);
  assert.equal(c.cpu.halted?.reason, 'breakpoint');
  assert.deepEqual(sent.map(([b]) => String.fromCharCode(b)).join(''), 'Hi');
  assert.deepEqual(frames(c.changes, 'GPIO21', 10), ['0000100101', '0100101101']);
  near(sent[1][1] - sent[0][1], 10 * BIT, 2, 'a frame\'s time');
  near(c.now, sent[1][1], US, 'the time at TX_DONE');
  assert.equal((c.cpu.x[10] >>> 16) & 0x3ff, 1, 'the FIFO\'s count: the second byte waiting');
  assert.deepEqual(c.messages(), []);
});

test('#9232 a frame\'s format: 7 bits, parity even and odd, 2 stop bits, TX inverted', () => {
  const send = (conf, byte = 0x55) => { const c = chip(`${NO_WATCHDOGS}${BAUD} li t0, ${conf}\n sw t0, 0x20(s0)\n li t0, ${byte}\n sw t0, 0(s0)\n sw t0, 0(s0)\n 1: j 1b`); const t = []; c.uarts[0].onTransmit((b, at) => t.push(at)); c.runTo(MS); return [c, t]; };
  assert.deepEqual(frames(send(0x1000001a)[0].changes, 'GPIO21', 10), ['0101010101', '0101010101'], '7 bits, even: 1010101, 0, 1');
  assert.deepEqual(frames(send(0x1000001b)[0].changes, 'GPIO21', 10), ['0101010111', '0101010111'], 'odd: 1');
  const [, two] = send(0x1000003c);
  near(two[1] - two[0], 11 * BIT, 2, 'with 2 stop bits');
  const [inverted] = send(0x1040001c);
  assert.equal(inverted.changes.find(([p]) => p === 'GPIO21')[1], 0, 'idle low');
});

test('#9232 UART0 receives from its pin and from a terminal: its FIFO, its interrupts, the errors', () => {
  const listen = (conf = 0x1000001c) => { const c = chip(`${NO_WATCHDOGS}${BAUD} li t0, ${conf}\n sw t0, 0x20(s0)\n li t0, 0x20c002\n sw t0, 0x24(s0)\n 1: j 1b`); c.runTo(20 * US); return c; };
  const drive = (c, levels) => { let t = c.now; for (const v of levels) { c.setInput(20, v); t += BIT; c.runTo(t); } c.setInput(20, 1); c.runTo(t + BIT); };
  const raw = (c) => c.word(REGS.UART0 + 4);
  const c = listen();
  drive(c, [0, 1, 0, 1, 0, 0, 1, 0, 1, 1]);   // 0xA5, LSB first
  assert.deepEqual([c.word(REGS.UART0 + 0x1c) & 0x3ff, raw(c) & 0x9d], [1, 0]);
  assert.equal(c.word(REGS.UART0), 0xa5);
  assert.equal(c.word(REGS.UART0 + 0x1c) & 0x3ff, 0);
  for (const b of [1, 2, 3]) c.type(0, b);
  c.runTo(c.now + 31 * BIT);
  assert.equal(raw(c) & 1, 1, 'more than 2 bytes: RXFIFO_FULL');
  c.runTo(c.now + 11 * BIT);
  assert.equal(raw(c) & 0x100, 0x100, 'quiet for 10 bits: RXFIFO_TOUT');
  assert.deepEqual([c.word(REGS.UART0), c.word(REGS.UART0), c.word(REGS.UART0), c.word(REGS.UART0)], [1, 2, 3, 0]);
  // no stop bit, a break, a wrong parity
  const bad = listen();
  drive(bad, [0, 1, 0, 1, 0, 0, 1, 0, 1, 0]);
  assert.equal(raw(bad) & 0x8c, 8);
  const brk = listen();
  drive(brk, new Array(12).fill(0));
  assert.equal(raw(brk) & 0x8c, 0x88);
  const parity = listen(0x1000001e);
  drive(parity, [0, 1, 0, 1, 0, 0, 1, 0, 1, 1, 1]);
  assert.equal(raw(parity) & 0x8c, 4);
  const right = listen(0x1000001e);
  drive(right, [0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 1]);
  assert.deepEqual([raw(right) & 0x8c, right.word(REGS.UART0)], [0, 0xa5]);
});

test('#9232 the FIFOs full: a byte sent is lost, said; one received sets RXFIFO_OVF', () => {
  const c = chip(`${NO_WATCHDOGS}${FAST}${BAUD} li t0, 140\n 1: sw t0, 0(s0)\n addi t0, t0, -1\n bnez t0, 1b\n ebreak`);
  c.runTo(MS);
  assert.deepEqual(c.messages(), ['UART0: a byte written with its TX FIFO full: it is lost']);
  const r = chip(`${NO_WATCHDOGS}${BAUD} 1: j 1b`);
  r.runTo(20 * US);
  for (let i = 0; i < 129; i++) r.type(0, i);
  r.runTo(r.now + 1300 * BIT);
  assert.deepEqual([r.word(REGS.UART0 + 0x1c) & 0x3ff, r.word(REGS.UART0 + 4) & 16], [128, 16]);
});

test('#9232 UART1 through the GPIO matrix to GPIO4, looped to UART1\'s input from GPIO5', () => {
  const c = chip(`${NO_WATCHDOGS}${BAUD.replace('UART0', 'UART1')} ${put(pinReg('GPIO_FUNC0_OUT_SEL', 4), 9)} ${put(pinReg('IO_MUX_GPIO0', 4), 0x1a00)}
    ${put(pinReg('IO_MUX_GPIO0', 5), 0x1b00)} ${put(pinReg('GPIO_FUNC0_IN_SEL', 9), 0x45)} li t0, 0x3c\n sw t0, 0(s0)\n 1: j 1b`);
  c.gpio.onChange((pin, v) => { if (pin === 'GPIO4') c.gpio.outside[5] = v; });
  c.runTo(30 * US);
  // (the wire from GPIO4 to GPIO5: each change given back to the chip)
  let n = c.changes.length;
  for (let t = c.now; t < 200 * US; t += US) {
    c.runTo(t);
    for (; n < c.changes.length; n++) if (c.changes[n][0] === 'GPIO4') c.setInput(5, c.changes[n][1]);
  }
  assert.equal(c.word(REGS.UART1), 0x3c);
  const loop = chip(`${NO_WATCHDOGS}${BAUD} li t0, 0x1000401c\n sw t0, 0x20(s0)\n li t0, 0x77\n sw t0, 0(s0)\n 1: j 1b`);
  loop.runTo(200 * US);
  assert.equal(loop.word(REGS.UART0), 0x77, 'the loopback');
});

test('#9232 what a UART does not model is said once; one with no clock keeps its byte', () => {
  const c = run(`li s0, UART0\n li t0, 0x1000801c\n sw t0, 0x20(s0)\n sw t0, 0x20(s0)\n li t0, 1\n sw t0, 0x4c(s0)\n ebreak`);
  assert.deepEqual(c.messages(), ['UART0: the hardware flow control is not modelled', 'UART0: RS485 is not modelled']);
  const none = run('li s0, UART0\n sw zero, 0x78(s0)\n sw s0, 0(s0)\n ebreak');
  assert.deepEqual(none.messages(), ['UART0: a byte to send with no clock (UART_CLK_CONF, UART_CLKDIV): it waits']);
});

const FOLLOW = `${NO_WATCHDOGS}${FAST}${OUTPUT(5)} li s0, GPIO_IN\n li s1, GPIO_OUT\n 1: lw t0, 0(s0)\n srli t0, t0, 4\n andi t0, t0, 0x20\n sw t0, 0(s1)\n j 1b`;

test('#9232 the chip as a node: its inputs at their times, its outputs\' changes in time order; a pin it has not', () => {
  const n = node(FOLLOW);
  const { outputs, t } = n.run(100 * US, [{ pin: 'GPIO9', t: 60 * US, value: 0 }, { pin: 'GPIO9', t: 80 * US, value: 1 }]);
  const own = outputs.filter((o) => o.pin === 'GPIO5');
  assert.deepEqual(own.map((o) => o.value), [0, 1, 0, 1]);
  near(own[2].t, 60 * US, 0.2 * US, 'the fall');
  near(own[3].t, 80 * US, 0.2 * US, 'the rise');
  assert.ok(t >= 100 * US && t < 100.2 * US);
  assert.deepEqual([n.value('GPIO5'), n.pulled('GPIO9'), n.pulled('GPIO5'), n.messages()], [1, true, false, []]);
  assert.throws(() => n.setInput('GPIO22', 1), /no pin GPIO22/);
  const crash = node('.word 0');
  crash.run(US);
  assert.deepEqual(crash.messages().map((m) => m.kind), ['error', 'error', 'error']);
});

test('#9232 behind the bench\'s contract: its ports, its fidelity notes, its state saved and restored', () => {
  const c = esp32c3Contract({ image: image(FOLLOW) });
  assert.deepEqual(contractProblems(c), []);
  assert.equal(fidelityProblem(ESP32C3_FIDELITY), null);
  assert.deepEqual([c.ports.length, c.ports[9].name, c.ports[9].dir, c.ports[9].volts], [22, 'GPIO9', 'inout', 3.3]);
  c.run(50 * US, [{ pin: 'GPIO9', t: 40 * US, value: 0 }]);
  const saved = c.save(), next = [{ pin: 'GPIO9', t: 70 * US, value: 1 }];
  const first = c.run(100 * US, next);
  c.restore(saved);
  assert.deepEqual(c.run(100 * US, next), first);
  assert.equal(first.outputs.length, 1);
  assert.deepEqual(c.messages(), []);
});

test('#9232 UART_ID: UART_REG_UPDATE before UART_UPDATE_CTRL is cleared is said, once; cleared first, it is not', () => {
  const start = `${NO_WATCHDOGS} li t0, UART0\n`, ask = 'lw t1, 0x80(t0)\n li t2, 0x80000000\n or t1, t1, t2\n sw t1, 0x80(t0)\n';
  const c = run(`${start}${ask}${ask} lw a0, 0x80(t0)\n ebreak`);
  assert.deepEqual(c.messages(), ['UART0: UART_REG_UPDATE set with UART_UPDATE_CTRL not cleared before: the chip may not take the new settings']);
  assert.equal(c.cpu.x[10] >>> 0, 0x40000500);
  assert.deepEqual(run(`${start} li t1, 0x500\n sw t1, 0x80(t0)\n ${ask} ebreak`).messages(), []);
});
