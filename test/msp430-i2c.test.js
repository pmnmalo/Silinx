// The MSP430 emulator's I²C (#7360, packages/silinx-msp430/src/i2c.js, usci-b.js): the G2553's USCI_B0 the master at
// 100 kHz (SMCLK 1 MHz / UCB0BR 10) on P1.6 (SCL) and P1.7 (SDA) (SLAS735J table 19), against an I²C slave on the pins
// that reads the bus alone (core/circuit-i2c.js, the circuits' I²C peripherals' bus side: START, address, ACK, bytes,
// STOP): as SLAU144 §17.3.4 has it, a write (UCTR, UCTXSTT; UCB0TXIFG with the START and as each byte moves to the
// shift register; UCTXSTP after the last), a repeated START into a read (UCTXSTT cleared when the address is acknowledged;
// the last byte NACKed with UCTXSTP set while it is received), an address nobody acknowledges (UCNACKIFG); in I²C mode
// UCB0RXIFG and UCB0TXIFG on the USCI_A0/USCI_B0 transmit vector, the state flags on the receive one (§17.3.7); a slave
// attached to the module (i2c.attach). The FR2433's eUSCI_B0 (SLAU445 §24.3.5: UCB0TBCNT and UCASTPx 10, the STOP sent
// after its count with UCSTPIFG and UCBCNTIFG; UCB0IV's order).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { G2553, FR2433, cpuWith } from './msp430-lib.mjs';
import { createI2cPeripheral } from '../core/circuit-i2c.js';

// SMCLK 1 MHz; USCI_B0 an I²C master at 100 kHz, its slave address 0x48; P1.6 and P1.7 its pins
const G2553_I2C = `
      mov.b &0x10FF, &0x0057
      mov.b &0x10FE, &0x0056
      mov.b #0x81, &0x0069        ; UCSSEL_2, UCSWRST
      mov.b #0x0F, &0x0068        ; UCMST, UCMODE_3 (I2C), UCSYNC
      mov.b #10, &0x006A
      mov.w #0x48, &0x011A        ; UCB0I2CSA
      bis.b #0xC0, &0x0026        ; P1SEL and P1SEL2: UCB0SCL, UCB0SDA
      bis.b #0xC0, &0x0041
      bic.b #0x01, &0x0069
`;
// a wait until a bit of a byte register is set (or clear: jnz)
let n = 0;
const until = (bit, reg, jump = 'jz') => { const l = `w${n++}`; return `${l}: bit.b #${bit}, &${reg}\n      ${jump} ${l}`; };

// an I²C slave on SCL and SDA (open drain: a released line its pull-up's 1): what it is written, its replies; the bus's
// changes [scl, sda] as it saw them, its STOPs
function slaveOnPins(cpu, address, { scl, sda, replies = [] }) {
  const me = { written: [], starts: [], stops: 0, bus: [] };
  const p = createI2cPeripheral(address, { onStart: (read) => me.starts.push(read ? 'R' : 'W'), onByte: (b) => me.written.push(b), onRead: () => replies.shift() ?? 0xff });
  const lvl = (pin) => (cpu.ports.level(pin) === 0 ? '0' : '1');
  let busy = false, pulled = null;
  // (the bus idle, both lines high)
  p.feed('1', '1');
  me.bus.push(['1', '1']);
  cpu.ports.onLevel((pin) => {
    if ((pin !== scl && pin !== sda) || busy) return;
    busy = true;
    for (;;) {
      const at = [lvl(scl), lvl(sda)];
      const was = me.bus.at(-1);
      if (was.join() !== at.join()) {
        me.bus.push(at);
        // (a STOP: SDA rising while SCL is high)
        if (was[0] === '1' && at[0] === '1' && was[1] === '0' && at[1] === '1') me.stops++;
      }
      const want = p.feed(...at) ? 0 : null;
      if (want === pulled) break;
      pulled = want;
      cpu.ports.setInput(sda, want);
    }
    busy = false;
  });
  return me;
}

test('#7360 the G2553\'s USCI_B0 an I²C master at 100 kHz: 0x12 0x34 written to 0x48, a repeated START, two bytes read (the last NACKed), a STOP; the slave on the pins reads them', () => {
  const { cpu } = cpuWith(G2553, `${G2553_I2C}
      mov.b &0x0003, R11          ; IFG2: in I2C mode UCB0TXIFG clear until a START
      bis.b #0x12, &0x0069        ; UCTR, UCTXSTT: a START, 0x48 W
      mov.b &0x0069, R10          ; UCTXSTT set while the address is sent
${until(0x08, '0x0003')}
      mov.b #0x12, &0x006F
${until(0x08, '0x0003')}
      mov.b #0x34, &0x006F
${until(0x08, '0x0003')}
      bic.b #0x10, &0x0069        ; a receiver
      bis.b #0x02, &0x0069        ; UCTXSTT again: a repeated START, 0x48 R
${until(0x02, '0x0069', 'jnz')}
${until(0x04, '0x0003')}
      mov.b &0x006E, R5
      bis.b #0x04, &0x0069        ; UCTXSTP: the next byte the last, NACKed, then the STOP
${until(0x04, '0x0003')}
      mov.b &0x006E, R6
${until(0x04, '0x0069', 'jnz')}
      mov.b &0x006D, R7           ; UCB0STAT: UCBBUSY clear after the STOP
      jmp $`, { init: true });
  const s = slaveOnPins(cpu, 0x48, { scl: 'P1.6', sda: 'P1.7', replies: [0xc3, 0x5a] });
  cpu.run(20000);
  assert.deepEqual([s.starts, s.written, s.stops], [['W', 'R'], [0x12, 0x34], 1]);
  assert.deepEqual([cpu.r[5], cpu.r[6], cpu.r[10] & 0x02, cpu.r[7] & 0x10, cpu.r[11] & 0x08], [0xc3, 0x5a, 0x02, 0, 0]);
  // (the bus: idle high; the START, SDA falling while SCL is high; ends with the STOP, SDA rising while SCL is high)
  assert.deepEqual(s.bus.slice(0, 3), [['1', '1'], ['1', '0'], ['0', '0']]);
  assert.deepEqual(s.bus.slice(-2), [['1', '0'], ['1', '1']]);
  // (SCL's rate: SMCLK / 10)
  assert.equal(cpu.usciB0.i2c.rate, cpu.clocks.freq('SMCLK') / 10);
  assert.deepEqual(cpu.log, []);
});

test('#7360 USCI_B0: an address nobody acknowledges, UCNACKIFG on the receive vector (UCNACKIE), the STOP; then one byte read by its interrupt on the transmit vector', () => {
  const { cpu } = cpuWith(G2553, `${G2553_I2C}
      bis.b #0x08, &0x006C        ; UCNACKIE
      bis.b #0x04, &0x0001        ; UCB0RXIE
      mov.w #0x50, &0x011A        ; nobody at 0x50
      bis.b #0x12, &0x0069
      bis #0x18, SR               ; LPM0, GIE: woken by the NACK
${until(0x04, '0x0069', 'jnz')}
      mov.w #0x48, &0x011A        ; one byte read from 0x48: UCTXSTT, then UCTXSTP once it is cleared
      bic.b #0x10, &0x0069
      bis.b #0x02, &0x0069
${until(0x02, '0x0069', 'jnz')}
      bis.b #0x04, &0x0069
      bis #0x18, SR
      jmp $
nack: mov.b &0x006D, R8           ; UCB0STAT: UCNACKIFG
      bic.b #0x08, &0x006D
      bis.b #0x04, &0x0069        ; UCTXSTP
      bic #0x10, 0(SP)            ; awake on return
      reti
rx:   mov.b &0x006E, R5           ; UCB0RXIFG on the transmit vector in I2C mode
      inc R9
      reti`, { vectors: '\t.org 0xFFEE\n\t.word nack\n\t.org 0xFFEC\n\t.word rx', init: true });
  const s = slaveOnPins(cpu, 0x48, { scl: 'P1.6', sda: 'P1.7', replies: [0x99] });
  cpu.run(20000);
  assert.deepEqual([cpu.r[8] & 0x08, cpu.r[5], cpu.r[9]], [0x08, 0x99, 1]);
  // (two STOPs: the NACKed address's, the read's)
  assert.deepEqual([s.starts, s.stops], [['R'], 2]);
  assert.equal(cpu.bus.read8(0x006D) & 0x10, 0, 'the bus free');
  assert.deepEqual(cpu.log, []);
});

test('#7360 USCI_B0 with a slave attached to the module (no pins): its ACKs and bytes; not its pins (P1SEL): said', () => {
  const { cpu } = cpuWith(G2553, `${G2553_I2C}
      bic.b #0xC0, &0x0026        ; P1.6 and P1.7 port pins again
      bic.b #0xC0, &0x0041
      mov.w #0x20, &0x011A
      bis.b #0x12, &0x0069
${until(0x08, '0x0003')}
      mov.b #0x7E, &0x006F
${until(0x08, '0x0003')}
      bis.b #0x04, &0x0069
${until(0x04, '0x0069', 'jnz')}
      jmp $`, { init: true });
  const got = [];
  cpu.usciB0.i2c.attach(0x20, { start: (read) => got.push(read ? 'R' : 'W'), write: (b) => { got.push(b); return true; }, stop: () => got.push('P') });
  cpu.run(10000);
  assert.deepEqual(got, ['W', 0x7e, 'P']);
  assert.deepEqual(cpu.log, ['USCI_B0 drives the I²C bus, but P1.6 is not its UCB0SCL (its PxSEL bits): the bus does not see it',
    'USCI_B0 drives the I²C bus, but P1.7 is not its UCB0SDA (its PxSEL bits): the bus does not see it']);
});

test('#7360 the FR2433\'s eUSCI_B0: UCB0TBCNT 2 with UCASTPx 10, two bytes written to 0x48 then the STOP on its own; UCSTPIFG and UCBCNTIFG by UCB0IV', () => {
  const { cpu } = cpuWith(FR2433, `
      bic.w #1, &0x0130           ; LOCKLPM5 cleared
      mov.w #0x0F81, &0x0540      ; UCB0CTLW0: UCMST, UCMODE_3, UCSYNC, SMCLK, UCSWRST
      mov.w #0x0008, &0x0542      ; UCB0CTLW1: UCASTP_2
      mov.w #10, &0x0546
      mov.w #2, &0x054A           ; UCB0TBCNT
      mov.w #0x48, &0x0560
      bis.b #0x0C, &0x020A        ; P1SEL0: P1.2 SDA, P1.3 SCL
      bic.w #1, &0x0540
      bis.w #0x12, &0x0540        ; UCTR, UCTXSTT
a:    bit.w #2, &0x056C           ; UCTXIFG0
      jz a
      mov.w #0xAB, &0x054E
b:    bit.w #2, &0x056C
      jz b
      mov.w #0xCD, &0x054E
c:    bit.w #8, &0x056C           ; UCSTPIFG
      jz c
      mov.w #0x48, &0x056A        ; UCB0IE: UCSTPIE, UCBCNTIE
      mov.w &0x056E, R5
      mov.w &0x056E, R6
      mov.w &0x0548, R7           ; UCB0STATW: UCBCNT 2, UCBBUSY clear
      jmp $`, { init: true });
  const s = slaveOnPins(cpu, 0x48, { scl: 'P1.3', sda: 'P1.2' });
  cpu.run(40000);
  assert.deepEqual([s.starts, s.written, s.stops], [['W'], [0xab, 0xcd], 1]);
  assert.deepEqual([cpu.r[5], cpu.r[6], cpu.r[7]], [0x08, 0x1a, 0x0200]);
  assert.deepEqual(cpu.log, []);
});
