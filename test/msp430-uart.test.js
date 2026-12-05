// The MSP430 emulator's UARTs (#6648, packages/silinx-msp430/src/uart.js): the G2553's USCI_A0 at 9600 baud from SMCLK at
// 1 MHz (UCBR 104, UCBRS 1, TI's table: 1 MHz / 104.125) sending "Hi" by polling UCA0TXIFG, each character 10 bits'
// time; an echo by the receive interrupt; UCOE when a character was not read; a character lost (and said) when its
// pin is not the UART's or the UART is held in reset (UCSWRST); the FR2433's eUSCI_A0 at 9600 baud from 1.048576 MHz
// (UCOS16, UCBR 6, UCBRF 13) with UCA0IV.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { G2553, FR2433, cpuWith } from './msp430-lib.mjs';

const G2553_9600 = `
      mov.b &0x10FF, &0x0057      ; 1 MHz
      mov.b &0x10FE, &0x0056
      bis.b #0x06, &0x0026        ; P1SEL and P1SEL2: P1.1 RXD, P1.2 TXD
      bis.b #0x06, &0x0041
      bis.b #0x80, &0x0061        ; UCSSEL_2 (SMCLK), UCSWRST still set
      mov.b #104, &0x0062
      mov.b #0, &0x0063
      mov.b #0x02, &0x0064        ; UCBRS_1
      bic.b #0x01, &0x0061        ; UCSWRST cleared
`;

test('#6648 the G2553\'s USCI_A0 at 9600 baud: "Hi" sent by polling UCA0TXIFG, each character its frame\'s 10 bits\' time', () => {
  const { cpu } = cpuWith(G2553, `${G2553_9600}
      mov.b #'H', R4
      call #send
      mov.b #'i', R4
      call #send
      jmp $
send: bit.b #0x02, &0x0003        ; UCA0TXIFG
      jz send
      mov.b R4, &0x0067
      ret`, { init: true });
  const sent = [];
  cpu.uarts[0].onTransmit((b, info) => sent.push([String.fromCharCode(b), info.baud, info.bits, cpu.clocks.seconds()]));
  cpu.run(40000);
  assert.deepEqual(sent.map(([c]) => c), ['H', 'i']);
  assert.ok(Math.abs(sent[0][1] - 1e6 / 104.125) < 1e-6);
  assert.equal(sent[0][2], 10);
  // (the second character waited in TXBUF while the first was shifted out: one frame after it)
  assert.ok(Math.abs(sent[1][3] - sent[0][3] - 10 / sent[0][1]) < 2e-6, `${sent[1][3] - sent[0][3]} s`);
  assert.equal(cpu.uarts[0].name, 'USCI_A0');
  assert.deepEqual(cpu.log, []);
});

test('#6648 the G2553\'s USCI_A0: an echo by its receive interrupt; UCOE when a character was not read; lost while held in reset', () => {
  const { cpu } = cpuWith(G2553, `${G2553_9600}
      bis.b #0x01, &0x0001        ; UCA0RXIE
      bis #0x18, SR               ; LPM0 with GIE
      jmp $
rx:   mov.b &0x0066, &0x0067      ; RXBUF to TXBUF
      reti`, { vectors: '\t.org 0xFFEE\n\t.word rx', init: true });
  const sent = [];
  cpu.uarts[0].onTransmit((b) => sent.push(b));
  while (!cpu.sleeping) cpu.step();
  assert.equal(cpu.uarts[0].receive(0x41), true);
  cpu.run(20000);
  assert.deepEqual(sent, [0x41]);
  // with its interrupt off, two characters: the second overruns the first
  cpu.bus.write8(0x0001, 0);
  cpu.uarts[0].receive(0x31);
  cpu.uarts[0].receive(0x32);
  assert.equal(cpu.bus.read8(0x0065) & 0x20, 0x20, 'UCOE');
  assert.equal(cpu.bus.read8(0x0066), 0x32);
  assert.equal(cpu.bus.read8(0x0065) & 0x20, 0, 'UCOE cleared by RXBUF\'s read');
  // held in reset: lost, said
  cpu.bus.write8(0x0061, 0x81);
  assert.equal(cpu.uarts[0].receive(0x33), false);
  assert.deepEqual(cpu.log, ['USCI_A0 received 0x33 while held in reset (UCSWRST): lost']);
  assert.equal(cpu.bus.read8(0x0003) & 0x03, 0x02, 'UCSWRST: UCA0TXIFG set, UCA0RXIFG cleared');
});

test('#6648 the G2553\'s USCI_A0 with P1.2 not its TXD: the character lost, the program told once', () => {
  const { cpu } = cpuWith(G2553, `${G2553_9600}
      bic.b #0x06, &0x0041        ; P1SEL2 cleared: P1.1 and P1.2 TA0's
      mov.b #'x', &0x0067
      mov.b #'y', &0x0067
      jmp $`, { init: true });
  const sent = [];
  cpu.uarts[0].onTransmit((b) => sent.push(b));
  cpu.run(40000);
  assert.deepEqual(sent, []);
  assert.deepEqual(cpu.log, ['USCI_A0 transmitted 0x78, but P1.2 is not its UCA0TXD (its PxSEL bits): the character is lost']);
});

test('#6648 the FR2433\'s eUSCI_A0 at 9600 baud from 1.048576 MHz (UCOS16, UCBR 6, UCBRF 13): sent, received, UCA0IV', () => {
  const { cpu } = cpuWith(FR2433, `
      bis.b #0x30, &0x020A        ; P1SEL0: P1.4 TXD, P1.5 RXD
      bic #1, &0x0130
      bis #0x0080, &0x0500        ; UCSSEL__SMCLK, UCSWRST still set
      mov #6, &0x0506
      mov #0x22D1, &0x0508        ; UCBRS 0x22, UCBRF 13, UCOS16
      bic #0x0001, &0x0500
      bis #0x0001, &0x051A        ; UCRXIE
      mov.b #'O', &0x050E
      bis #0x18, SR
      jmp $
rx:   mov &0x051E, R11            ; UCA0IV
      mov &0x050C, R12
      reti`, { vectors: '\t.org 0xFFE4\n\t.word rx', init: true });
  const sent = [];
  cpu.uarts[0].onTransmit((b, info) => sent.push([b, info.baud]));
  cpu.run(30000);
  assert.deepEqual(sent.map(([b]) => b), [0x4f]);
  assert.ok(Math.abs(sent[0][1] - 1048576 / 109) < 1e-6, `${sent[0][1]} baud`);
  cpu.uarts[0].receive(0x6b);
  cpu.run(1000);
  assert.deepEqual([cpu.r[11], cpu.r[12]], [2, 0x6b]);
  assert.deepEqual(cpu.uarts.map((u) => u.name), ['eUSCI_A0', 'eUSCI_A1']);
  assert.equal(cpu.bus.read16(0x051c) & 0x0008, 0x0008, 'UCTXCPTIFG: the transmission complete');
});
