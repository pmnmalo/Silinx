// The MSP430 emulator's SPI (#7360, packages/silinx-msp430/src/spi.js, usci-b.js, uart.js's UCSYNC): the G2553's USCI_B0
// a master at 125 kHz (SMCLK 1 MHz / UCB0BR 8) on P1.5-P1.7 (P1SEL and P1SEL2, SLAS735J table 19), a byte sent and the
// byte received read from RXBUF (SLAU144 §16.3.4: UCB0RXIFG at its end); its waveform against an SPI slave on the pins
// that answers by the clock's edges alone (mode 0, UCCKPH 1: data before the first edge, captured on it; mode 1,
// UCCKPH 0: changed on the first edge, captured on the following one); LSB first without UCMSB; UCOE when RXBUF was not
// read (§16.3.6); UCLISTEN's loop back; a slave's byte lost and said; the FR2433's eUSCI_A0 and eUSCI_B0 (SLAU445
// chapter 23) with UCAxIFG / UCBxIV.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { G2553, FR2433, cpuWith } from './msp430-lib.mjs';
import { Msp430Node, assemble } from '../packages/silinx-msp430/src/index.js';

// SMCLK 1 MHz; USCI_B0 held in reset, then CTL0 (its argument), SMCLK, UCB0BR 8; P1.5-P1.7 its pins; released
const G2553_SPI = (ctl0) => `
      mov.b &0x10FF, &0x0057
      mov.b &0x10FE, &0x0056
      mov.b #0x81, &0x0069        ; UCSSEL_2 (SMCLK), UCSWRST
      mov.b #${ctl0}, &0x0068
      mov.b #8, &0x006A
      mov.b #0, &0x006B
      bis.b #0xE0, &0x0026        ; P1SEL and P1SEL2: UCB0CLK, UCB0SOMI, UCB0SIMO
      bis.b #0xE0, &0x0041
      bic.b #0x01, &0x0069        ; UCSWRST cleared
`;
// a byte (R4) sent, the byte received to R5 once UCB0RXIFG says it is there
const XFER = `
xfer: mov.b R4, &0x006F
wait: bit.b #0x04, &0x0003        ; UCB0RXIFG
      jz wait
      mov.b &0x006E, R5
      ret`;

// an SPI slave on the pins (CLK, SIMO, SOMI): mode 0 (cpha 0: its bit out before the first edge, SIMO read on the first
// edge) or 1 (cpha 1: its bit out on the first edge, SIMO read on the following one); its byte `reply` MSB first, what it
// read; `edges` the clock's edges with their times
function slave(cpu, { clk, simo, somi, reply, cpha = 0, cpol = 0 }) {
  const me = { got: [], edges: [], out: [...Array(8).keys()].map((i) => (reply >> (7 - i)) & 1) };
  let n = 0, last = null;
  cpu.ports.setInput(somi, cpha ? null : me.out[0]);
  cpu.ports.onLevel((pin, level) => {
    // (an edge: 0 to 1 or 1 to 0; the clock's first level, from floating, is none)
    if (pin !== clk) return;
    const was = last;
    last = level;
    if (level === null || was === null || was === level) return;
    me.edges.push([level, cpu.clocks.seconds()]);
    const first = level !== cpol;
    if (first === !cpha) me.got.push(cpu.ports.level(simo));
    if (first && cpha) cpu.ports.setInput(somi, me.out[n]);
    if (!first && !cpha) cpu.ports.setInput(somi, me.out[n + 1] ?? 0);
    if (!first) n++;
  });
  return me;
}
const byte = (bits) => bits.reduce((v, b) => v * 2 + b, 0);

// (the CPU asleep while the byte shifts, LPM0: the edges at their times; awake polling, an edge waits for the instruction
// under way to end)
test('#7360 the G2553\'s USCI_B0 an SPI master, mode 0 (UCCKPH, UCMSB): 0x3C out on P1.7 MSB first, the slave\'s 0xA5 in from P1.6, 8 clocks on P1.5 at 125 kHz; its receive interrupt', () => {
  const { cpu } = cpuWith(G2553, `${G2553_SPI(0xa9)}
      bis.b #0x04, &0x0001        ; UCB0RXIE
      mov.b #0x3C, &0x006F
      bis #0x18, SR               ; LPM0, GIE
      jmp $
rx:   mov.b &0x006E, R5
      reti`, { vectors: '\t.org 0xFFEE\n\t.word rx', init: true });
  const s = slave(cpu, { clk: 'P1.5', simo: 'P1.7', somi: 'P1.6', reply: 0xa5 });
  cpu.run(4000);
  assert.equal(cpu.r[5], 0xa5, 'what the master read');
  assert.equal(byte(s.got), 0x3c, 'what the slave read');
  assert.equal(s.edges.length, 16);
  assert.deepEqual(s.edges.map(([l]) => l), Array.from({ length: 16 }, (_, i) => (i + 1) & 1));
  // (a clock's period 8 µs: SMCLK / 8; from the third cycle on, the CPU asleep)
  const T = (s.edges[14][1] - s.edges[4][1]) / 5;
  assert.ok(Math.abs(T - 8 / cpu.clocks.freq('SMCLK')) < 1e-7, `${T} s`);
  assert.equal(cpu.usciB0.spi.rate, cpu.clocks.freq('SMCLK') / 8);
  // (the clock at rest after it, UCCKPL 0; UCBUSY clear, UCB0TXIFG set)
  assert.deepEqual([cpu.ports.level('P1.5'), cpu.bus.read8(0x006d) & 1, cpu.bus.read8(0x0003) & 0x08], [0, 0, 0x08]);
  assert.deepEqual(cpu.log, []);
});

test('#7360 USCI_B0 in mode 1 (UCCKPH 0) and LSB first (UCMSB 0): the slave changes its bit on the first edge, the master reads it on the following one', () => {
  const { cpu } = cpuWith(G2553, `${G2553_SPI(0x09)}
      mov.b #0x3C, R4
      call #xfer
      jmp $
${XFER}`, { init: true });
  const s = slave(cpu, { clk: 'P1.5', simo: 'P1.7', somi: 'P1.6', reply: 0x81, cpha: 1 });
  cpu.run(4000);
  // (LSB first: 0x3C's bits on the line 0 0 1 1 1 1 0 0 from bit 0; the slave's 1 0 0 0 0 0 0 1 into bits 0..7)
  assert.equal(byte(s.got), 0x3c, 'its bits on the line, bit 0 first: 0x3C reversed is 0x3C');
  assert.equal(cpu.r[5], 0x81);
  assert.deepEqual(cpu.log, []);
});

test('#7360 USCI_B0: two bytes in a row, the second waiting in TXBUF (UCB0TXIFG clear) then shifted; RXBUF not read: UCOE; UCLISTEN reads back what it sends', () => {
  const { cpu } = cpuWith(G2553, `${G2553_SPI(0xa9)}
      mov.b #0x11, &0x006F
      mov.b &0x0003, R6           ; IFG2 just after: UCB0TXIFG set again (the byte in the shift register)
      mov.b #0x22, &0x006F
      mov.b &0x0003, R7           ; the second waits in TXBUF: UCB0TXIFG clear
w1:   bit.b #0x01, &0x006D        ; UCBUSY
      jnz w1
      mov.b &0x006D, R8           ; UCOE (bit 5): RXBUF not read between them
      mov.b &0x006E, R9
      bis.b #0x80, &0x006D        ; UCLISTEN
      mov.b #0x5A, R4
      call #xfer
      jmp $
${XFER}`, { init: true });
  cpu.ports.setInput('P1.6', 0);
  cpu.run(8000);
  assert.deepEqual([cpu.r[6] & 0x08, cpu.r[7] & 0x08, cpu.r[8] & 0x20, cpu.r[9]], [0x08, 0, 0x20, 0]);
  assert.equal(cpu.r[5], 0x5a, 'the loop back');
  assert.deepEqual(cpu.log, []);
});

test('#7360 USCI_B0 an SPI slave (UCMST 0): its byte lost, said; P1.7 not its function: the byte exchanged inside, said', () => {
  const { cpu } = cpuWith(G2553, `${G2553_SPI(0xa1)}
      mov.b #0x3C, &0x006F
      bis.b #0x81, &0x0069
      mov.b #0xA9, &0x0068
      bic.b #0x80, &0x0026        ; P1.7 a port pin again
      bic.b #0x01, &0x0069
      mov.b #0x3C, R4
      call #xfer
      jmp $
${XFER}`, { init: true });
  cpu.usciB0.spi.onTransfer((b) => (b === 0x3c ? 0x77 : undefined));
  cpu.run(6000);
  assert.equal(cpu.r[5], 0x77, 'a device of the bus answers');
  assert.deepEqual(cpu.log, [
    'USCI_B0 as an SPI slave (UCMST 0) is not emulated: the byte written to its TXBUF is lost',
    'USCI_B0 shifts a byte, but P1.7 is not its UCB0SIMO (its PxSEL bits): the byte is not on the pin',
  ]);
});

test('#7360 the G2553\'s USCI_A0 an SPI master (UCSYNC): UCA0CLK on P1.4, UCA0SIMO on P1.2, UCA0SOMI on P1.1; its receive interrupt', () => {
  const { cpu } = cpuWith(G2553, `
      mov.b &0x10FF, &0x0057
      mov.b &0x10FE, &0x0056
      mov.b #0x81, &0x0061        ; UCSSEL_2, UCSWRST
      mov.b #0xA9, &0x0060        ; UCCKPH, UCMSB, UCMST, UCSYNC
      mov.b #4, &0x0062
      bis.b #0x16, &0x0026        ; P1.1, P1.2, P1.4
      bis.b #0x16, &0x0041
      bic.b #0x01, &0x0061
      bis.b #0x01, &0x0001        ; UCA0RXIE
      mov.b #0xC3, &0x0067
      bis #0x18, SR               ; LPM0, GIE
      jmp $
rx:   mov.b &0x0066, R5
      reti`, { vectors: '\t.org 0xFFEE\n\t.word rx', init: true });
  const s = slave(cpu, { clk: 'P1.4', simo: 'P1.2', somi: 'P1.1', reply: 0x5a });
  cpu.run(3000);
  assert.deepEqual([byte(s.got), cpu.r[5], s.edges.length], [0xc3, 0x5a, 16]);
  assert.equal(cpu.uarts[0].spi.rate, cpu.clocks.freq('SMCLK') / 4);
  assert.deepEqual(cpu.log, []);
});

test('#7360 the FR2433\'s eUSCI_A0 (P1.4-P1.6) and eUSCI_B0 (P1.1-P1.3) SPI masters: their bytes and answers, UCA0IFG\'s and UCB0IV\'s receive flag', () => {
  const { cpu } = cpuWith(FR2433, `
      bic.w #1, &0x0130           ; LOCKLPM5 cleared
      mov.w #0xA981, &0x0500      ; UCA0CTLW0: UCCKPH, UCMSB, UCMST, UCSYNC, SMCLK, UCSWRST
      mov.w #8, &0x0506
      mov.w #0xA981, &0x0540      ; UCB0CTLW0 the same
      mov.w #8, &0x0546
      bis.b #0x7E, &0x020A        ; P1SEL0: P1.1-P1.6
      bic.w #1, &0x0500
      bic.w #1, &0x0540
      mov.w #0x3C, &0x050E
a:    bit.w #1, &0x051C           ; UCA0IFG's UCRXIFG
      jz a
      mov.w &0x050C, R5
      mov.w #0x01, &0x056A        ; UCB0IE's UCRXIE
      mov.w #0x96, &0x054E
b:    mov.w &0x056E, R6           ; UCB0IV: 2, its receive flag
      tst R6
      jz b
      mov.w &0x054C, R7
      jmp $`, { init: true });
  const a = slave(cpu, { clk: 'P1.6', simo: 'P1.4', somi: 'P1.5', reply: 0xa5 });
  const b = slave(cpu, { clk: 'P1.1', simo: 'P1.2', somi: 'P1.3', reply: 0x69 });
  cpu.run(20000);
  assert.deepEqual([byte(a.got), cpu.r[5], byte(b.got), cpu.r[6], cpu.r[7]], [0x3c, 0xa5, 0x96, 2, 0x69]);
  assert.deepEqual(cpu.log, []);
});

// a System's node (Msp430Node): a pin's change a clock event makes stamped with the event's own time, not the end of the
// instruction it waited for: the clock's edges 4 µs apart while the CPU polls (each poll 4 or 2 cycles at 1 MHz)
test('#7360 a System\'s MSP430 node: UCB0CLK\'s edges at their times while the program polls, each half period 4 µs', () => {
  const { bytes } = assemble(`\t.org 0xc000\n__start:\n\tmov.w #0x5A80, &0x0120\n\tmov.w #0x0400, SP\n${G2553_SPI(0xa9)}
      mov.b #0x3C, R4
      call #xfer
      jmp $
${XFER}\n\t.org 0xFFFE\n\t.word __start`);
  const node = new Msp430Node({ device: G2553, image: bytes });
  const edges = node.run(1e9).outputs.filter((o) => o.pin === 'P1_5' && o.value !== null).map((o) => o.t);
  assert.equal(edges.length, 17, 'its rest level, then 16 edges');
  const half = 1e12 / node.cpu.clocks.freq('SMCLK') * 4;
  for (let i = 2; i < edges.length; i++) assert.ok(Math.abs(edges[i] - edges[i - 1] - half) <= 1e12 / node.cpu.clocks.freq('MCLK'), `${edges[i] - edges[i - 1]} ps`);
});
