// A System's MSP430 node (#6648, phase 4a; core/bench-sim-msp430.js, packages/silinx-msp430/src/node.js): the node
// contract met (its ports, the device's pins at 3.3 V; its fidelity notes), C built by TI's msp430-elf-gcc in WebAssembly
// (@silinx/msp430-gcc, the version core/msp430-gcc-pin.js pins, kept in a folder the tests share) run by the contract's
// run(t1, inputEvents) as the scheduler runs it: the G2553's P1.0 toggled by Timer0_A3 every millisecond, its P1.3
// pressed by an input event switching it to every 4 ms; a UART frame received on P1.1 from input events at 9600 baud and
// answered on P1.2, its bits at their times; its state saved and restored (the same inputs, the same outputs); its
// messages with their times and kinds (the watchdog's reset a warning, the PC out of range an error); a firmware of
// another kind, or the G2553's on the FR2433 (its code at 0xC000, vacant there), refused and said; the FR2433's pins driven once LOCKLPM5 is cleared.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { contractProblems, fidelityProblem } from '../core/bench-contract.js';
import { msp430Contract, msp430Image, Msp430Board, MSP430_FIDELITY } from '../core/bench-sim-msp430.js';
import { MSP430_GCC } from '../core/msp430-gcc-pin.js';

process.env.SILINX_MSP430_GCC_DIR ??= path.join(os.tmpdir(), 'silinx-msp430-gcc-tests', MSP430_GCC.version);
const { serverMsp430Gcc } = await import('../server/msp430-gcc.js');
const gcc = await serverMsp430Gcc();

async function firmware(c, device = 'msp430g2553') {
  const r = await gcc.build({ files: { 'main.c': c }, device });
  assert.equal(r.ok, true, r.log);
  assert.equal(r.log.trim().split('\n').length, 1, `no warning: ${r.log}`);
  return { name: 'n/n.hex', data: r.hex };
}
const ms = (t) => Math.round(t / 1e6) / 1e3;
const MHZ1 = 'WDTCTL = WDTPW | WDTHOLD; BCSCTL1 = CALBC1_1MHZ; DCOCTL = CALDCO_1MHZ;';
const BLINK = `#include <msp430.h>
volatile unsigned every = 1, n;
int main(void) {
  ${MHZ1}
  P1DIR |= BIT0; P1OUT &= ~BIT0;
  P1REN |= BIT3; P1OUT |= BIT3; P1IES |= BIT3; P1IFG = 0; P1IE |= BIT3;
  TA0CCR0 = 999; TA0CCTL0 = CCIE; TA0CTL = TASSEL_2 | MC_1;
  __bis_SR_register(LPM0_bits | GIE);
  return 0;
}
// (no division in the handler: the runtime's takes a time that depends on its operands, the toggles' with it)
__attribute__((interrupt(TIMER0_A0_VECTOR))) void tick(void) { if (++n >= every) { n = 0; P1OUT ^= BIT0; } }
__attribute__((interrupt(PORT1_VECTOR))) void button(void) { P1IFG = 0; every = every == 1 ? 4 : 1; }
`;

test('#6648 the MSP430 node meets the node contract: its ports the device\'s pins at 3.3 V, its fidelity notes', async () => {
  const node = msp430Contract({ device: 'MSP430G2553', firmware: await firmware(BLINK) });
  assert.deepEqual(contractProblems(node), []);
  assert.equal(fidelityProblem(MSP430_FIDELITY), null);
  const pins = node.ports.filter((p) => p.kind === 'pin');
  assert.deepEqual(pins.map((p) => p.name), ['P1_0', 'P1_1', 'P1_2', 'P1_3', 'P1_4', 'P1_5', 'P1_6', 'P1_7', 'P2_0', 'P2_1', 'P2_2', 'P2_3', 'P2_4', 'P2_5', 'P2_6', 'P2_7']);
  assert.ok(pins.every((p) => p.volts === 3.3 && p.dir === 'inout'), JSON.stringify(pins[0]));
  // (its ADC's voltage pins, A0..A7 on P1.0..P1.7, #9268: analog inputs)
  assert.deepEqual(node.ports.filter((p) => p.kind === 'analog').map((p) => [p.name, p.dir]), pins.slice(0, 8).map((p) => [`~${p.name}`, 'in']));
  assert.equal(new Msp430Board({ device: 'MSP430FR2433', firmware: await firmware('int main(void) { for (;;); }', 'msp430fr2433') }).inputs.length, 19 + 8);
});

test('#6648 run(t1, inputEvents): P1.0 toggled every millisecond, P1.3 pressed at 5.5 ms switching it to every 4 ms; saved and restored', async () => {
  const node = msp430Contract({ device: 'MSP430G2553', firmware: await firmware(BLINK) });
  const a = node.run(5.5e9);
  const edges = (outs) => outs.filter((o) => o.pin === 'P1_0').map((o) => [o.t, o.value]);
  const first = edges(a.outputs);
  // (P1.0 an output at 0, then the timer's toggles from its start, after the C runtime's start-up, a millisecond apart)
  const start = first[1][0] - 1e9;
  assert.ok(start > 0 && start < 1e9, `${start}`);
  assert.ok(first[0][0] < start && first[0][1] === 0, 'P1.0 made an output, low');
  assert.deepEqual(first.slice(1).map(([t, v]) => [ms(t - start), v]), [[1, 1], [2, 0], [3, 1], [4, 0], [5, 1]]);
  assert.equal(node.value('P1_3'), 1, 'its pull-up');
  assert.equal(node.engine.pulled('P1_3'), true);
  const saved = node.save();
  const press = [{ pin: 'P1_3', t: 5.5e9, value: 0 }, { pin: 'P1_3', t: 5.6e9, value: null }];
  const b = node.run(20e9, press);
  // (its counter restarted at the toggle of 5 ms: from the press on, the fourth tick after it, then every 4 ms)
  assert.deepEqual(edges(b.outputs).map(([t, v]) => [ms(t - start), v]), [[9, 0], [13, 1], [17, 0]], 'from the press on, every 4 ms');
  node.restore(saved);
  const again = node.run(20e9, press);
  assert.deepEqual(again.outputs, b.outputs, 'deterministic');
  assert.deepEqual(node.messages(), []);
});

test('#6648 a UART frame received on P1.1 at 9600 baud from input events, answered on P1.2 (the character + 1), its bits at their times', async () => {
  const node = msp430Contract({ device: 'MSP430G2553', firmware: await firmware(`#include <msp430.h>
int main(void) {
  ${MHZ1}
  P1SEL = BIT1 | BIT2; P1SEL2 = BIT1 | BIT2;
  UCA0CTL1 |= UCSSEL_2; UCA0BR0 = 104; UCA0BR1 = 0; UCA0MCTL = UCBRS0;
  UCA0CTL1 &= ~UCSWRST;
  IE2 |= UCA0RXIE;
  __bis_SR_register(LPM0_bits | GIE);
  return 0;
}
__attribute__((interrupt(USCIAB0RX_VECTOR))) void rx(void) { UCA0TXBUF = UCA0RXBUF + 1; }
`) });
  const bit = 1e12 / 9600, t0 = 2e9;
  // 'A' (0x41) on P1.1: idle, start, its bits LSB first, stop
  const levels = [0, ...[...Array(8).keys()].map((i) => (0x41 >> i) & 1), 1];
  const inputs = [{ pin: 'P1_1', t: 0, value: 1 }, ...levels.map((v, i) => ({ pin: 'P1_1', t: Math.round(t0 + i * bit), value: v }))];
  const { outputs } = node.run(5e9, inputs);
  const tx = outputs.filter((o) => o.pin === 'P1_2');
  assert.equal(tx[0].value, 1, 'TXD idle high once P1.2 is the UART\'s');
  // the answer's frame, sampled at its bits' middles from its start bit's edge
  const startEdge = tx.find((o) => o.value === 0).t, rate = 1e6 / 104.125;
  const at = (t) => tx.filter((o) => o.t <= t).at(-1).value;
  const byte = [...Array(8).keys()].reduce((v, i) => v | (at(startEdge + ((i + 1.5) * 1e12) / rate) << i), 0);
  assert.equal(byte, 0x42);
  assert.equal(at(startEdge + (9.5 * 1e12) / rate), 1, 'its stop bit');
  assert.ok(startEdge > t0 + 9.5 * bit && startEdge < t0 + 11 * bit, 'answered once the frame was in');
  assert.deepEqual(node.messages(), []);
});

test('#6648 its messages at their times: the watchdog\'s reset (a warning), the PC out of range (an error)', async () => {
  const dog = msp430Contract({ device: 'MSP430G2553', firmware: await firmware('#include <msp430.h>\nint main(void) { P1DIR |= BIT0; for (;;); }') });
  dog.run(40e9);
  const m = dog.messages();
  assert.deepEqual(m.map((x) => [x.kind, x.text]), [['warning', 'reset: the watchdog timer expired (WDTCTL: neither held, WDTHOLD, nor cleared, WDTCNTCL, in time)']]);
  // (32768 cycles of SMCLK, the reset DCO's about 1.1 MHz: about 30 ms)
  assert.ok(Math.abs(m[0].time / 1e9 - 29.8) < 0.5, `${m[0].time} ps`);
  const wild = msp430Contract({ device: 'MSP430G2553', firmware: await firmware('#include <msp430.h>\nint main(void) { WDTCTL = WDTPW | WDTHOLD; ((void (*)(void))0x0100)(); return 0; }') });
  wild.run(1e8);
  const w = wild.messages();
  assert.deepEqual([w[0].kind, w[0].text], ['error', 'reset: the PC out of range, 0x0100']);
});

test('#6648 a firmware of another kind, or of the other device, refused and said; the FR2433\'s pins driven once LOCKLPM5 is cleared', async () => {
  const none = new Msp430Board({ device: 'MSP430G2553', firmware: { name: 'n/main.c', data: 'int main;' } });
  assert.equal(none.finished, 'error');
  assert.deepEqual(none.messages(), [{ kind: 'error', time: 0, text: 'its firmware n/main.c: n/main.c is not an .elf, a .hex (Intel HEX) or a .txt (TI-TXT)' }]);
  assert.deepEqual(none.run(1e9).outputs, []);
  const fr = await firmware('#include <msp430.h>\nint main(void) { WDTCTL = WDTPW | WDTHOLD; P1DIR |= BIT0; P1OUT |= BIT0; PM5CTL0 &= ~LOCKLPM5; for (;;); }', 'msp430fr2433');
  // (the G2553's program from 0xC000, vacant on the FR2433, whose FRAM starts at 0xC400)
  const wrong = new Msp430Board({ device: 'MSP430FR2433', firmware: await firmware('int main(void) { for (;;); }') });
  assert.equal(wrong.finished, 'error');
  assert.deepEqual(wrong.messages()[0].text, 'its firmware n/n.hex: the program has a byte at 0xC000, outside the MSP430FR2433\'s memory');
  const board = new Msp430Board({ device: 'MSP430FR2433', firmware: fr });
  const { outputs } = board.run(1e9);
  assert.deepEqual(outputs.filter((o) => o.pin === 'P1_0').map((o) => o.value), [1], 'driven once unlocked, at its PxOUT');
  assert.deepEqual(Object.keys(board.registers()), ['R4', 'R5', 'R6', 'R7', 'R8', 'R9', 'R10', 'R11', 'R12', 'R13', 'R14', 'R15', 'PC', 'SP', 'SR']);
  assert.deepEqual([...msp430Image({ name: 'p.txt', data: '@C000\n01 02\nq\n' })], [[0xc000, 1], [0xc001, 2]]);
});

test('#9268 a voltage pin\'s events: A4\'s voltage (P1.4) from its time, its LED\'s blinking the same', async () => {
  const node = msp430Contract({ device: 'MSP430G2553', firmware: await firmware(BLINK) });
  const a = node.run(1.5e9, [{ pin: '~P1_4', t: 0.5e9, value: 1.2 }]);
  assert.equal(node.engine.node.cpu.adc.voltage('P1.4'), 1.2);
  assert.deepEqual(a.outputs.filter((o) => o.pin === 'P1_0').map((o) => o.t), msp430Contract({ device: 'MSP430G2553', firmware: await firmware(BLINK) }).run(1.5e9).outputs.filter((o) => o.pin === 'P1_0').map((o) => o.t), 'its digital run the same');
});
