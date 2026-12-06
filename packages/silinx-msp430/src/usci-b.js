// silinx-msp430 - the USCI_B0 and the eUSCI_B0 (#7360): their registers, in SPI mode (spi.js) or in I²C mode (i2c.js,
// UCMODEx 11). The G2553's USCI_B0 (SLAU144 chapters 16-17): UCB0CTL0, UCB0CTL1, UCB0BR0/1, UCB0I2CIE, UCB0STAT,
// UCB0RXBUF, UCB0TXBUF, UCB0I2COA, UCB0I2CSA; its flags and enables IFG2's and IE2's (UCB0RXIFG, UCB0TXIFG); in SPI mode
// its receive flag on the USCI_A0/USCI_B0 receive vector and its transmit flag on the transmit one, in I²C mode both on
// the transmit vector and the state flags (UCNACKIFG…, UCB0STAT's, enabled by UCB0I2CIE) on the receive one (SLAU144
// §17.3.7). The FR2433's eUSCI_B0 (SLAU445 chapters 23-24): UCB0CTLW0, UCB0CTLW1, UCB0BRW, UCB0STATW, UCB0TBCNT,
// UCB0RXBUF, UCB0TXBUF, UCB0I2COA0..3, UCB0ADDRX, UCB0ADDMASK, UCB0I2CSA, UCB0IE, UCB0IFG, UCB0IV, its interrupt the
// eUSCI_B0 vector. Their pins (SLAS735J table 19, SLASE59F table 6-17): the G2553's UCB0CLK P1.5, UCB0SOMI/UCB0SCL P1.6,
// UCB0SIMO/UCB0SDA P1.7 (P1SEL and P1SEL2 set); the FR2433's UCB0CLK P1.1, UCB0SIMO/UCB0SDA P1.2, UCB0SOMI/UCB0SCL P1.3
// (P1SEL0 set).
//
//   const b = cpu.usciB0      b.spi.onTransfer(fn(byte) -> reply)      b.i2c.attach(0x48, { start, write, read, stop })

import { spiEngine } from './spi.js';
import { i2cEngine } from './i2c.js';

const SWRST = 0x0001, UCOE = 0x20, BUSY = 0x01;
const i2cMode = (ctl) => ((ctl >> 9) & 3) === 3;
const merge = (old, v, mask) => (old & ~mask) | (v & mask);
const vectorOf = (cpu, name) => Object.keys(cpu.device.interrupts).map(Number).find((v) => cpu.device.interrupts[v] === name);

// the two engines on the module's state, its pins, its flags
function engines(cpu, name, s, pins, regs) {
  const spi = spiEngine(cpu, {
    name, s, flags: regs.flags, rxFlag: regs.rxFlag,
    pins: { clk: pins.clk[0], simo: pins.sda[0], somi: pins.scl[0] },
    fns: { clk: pins.clk[1], simo: pins.sda[1], somi: pins.scl[1] },
    labels: { clk: 'UCB0CLK', simo: 'UCB0SIMO', somi: 'UCB0SOMI' },
  });
  const i2c = i2cEngine(cpu, {
    name, s, flags: regs.flags, rxFlag: regs.rxFlag, sa: regs.sa, state: regs.state, counter: regs.counter,
    pins: { scl: pins.scl[0], sda: pins.sda[0] }, fns: { scl: pins.scl[1], sda: pins.sda[1] }, labels: { scl: 'UCB0SCL', sda: 'UCB0SDA' },
  });
  // UCBxCTL written: UCSWRST set (or the mode changed while it is), everything reset, the flags as the mode's (in I²C mode
  // the transmit flag clear until a START); released, the master's lines; a START or a STOP
  const ctl = (v) => {
    const was = s.ctl;
    s.ctl = v;
    if (v & SWRST) {
      if (!(was & SWRST) || i2cMode(v) !== i2cMode(was)) { spi.reset(); i2c.reset(); regs.cleared(); }
      return;
    }
    if (i2cMode(v)) i2c.control(); else spi.idle();
  };
  const readRx = () => {
    if (i2cMode(s.ctl)) return i2c.read();
    if (!(s.ctl & SWRST)) { regs.flags(false, null); s.stat &= ~UCOE; }
    return s.rx;
  };
  const writeTx = (v) => (i2cMode(s.ctl) ? i2c.write(v) : spi.write(v));
  const reset = () => { spi.reset(); i2c.reset(); };
  return { spi, i2c, ctl, readRx, writeTx, reset };
}

/** The G2553's USCI_B0: its registers bytes (UCB0I2COA and UCB0I2CSA words), its flags IFG2's. */
function usciB0(cpu) {
  const sfr = cpu.sfr, bus = cpu.bus;
  const s = { ctl: 0x0101, br: 0, stat: 0, rx: 0 }, r = { ie: 0, oa: 0, sa: 0 };
  // (UCSWRST: in SPI mode the transmit flag set, in I²C mode both cleared)
  const flags = (rx, tx) => { if (rx !== null) sfr.set('UCB0RXIFG', rx); if (tx !== null) sfr.set('UCB0TXIFG', tx); };
  const STATE = { nack: 0x08, stp: 0x04 };
  const e = engines(cpu, 'USCI_B0', s, { clk: ['P1.5', 'UCB0CLK/UCA0STE'], scl: ['P1.6', 'UCB0SOMI/UCB0SCL'], sda: ['P1.7', 'UCB0SIMO/UCB0SDA'] }, {
    flags, rxFlag: () => sfr.get('UCB0RXIFG'), sa: () => r.sa,
    state: (f, on) => { if (STATE[f]) s.stat = on ? s.stat | STATE[f] : s.stat & ~STATE[f]; },
    counter: () => null,
    cleared: () => { s.stat &= 0x80; flags(false, !i2cMode(s.ctl)); },
  });
  const status = () => (i2cMode(s.ctl) ? (s.stat & 0x0f) | (e.i2c.busy ? 0x10 : 0) | (e.i2c.sclLow ? 0x40 : 0) : s.stat | (e.spi.busy() ? BUSY : 0));
  bus.attach(0x68, { size: 1, read: () => s.ctl >> 8, write: (v) => e.ctl((v << 8) | (s.ctl & 0xff)),
    reset: () => { e.reset(); Object.assign(s, { ctl: 0x0101, br: 0, stat: 0, rx: 0 }); Object.assign(r, { ie: 0, oa: 0, sa: 0 }); flags(false, true); } });
  bus.attach(0x69, { size: 1, read: () => s.ctl & 0xff, write: (v) => e.ctl((s.ctl & 0xff00) | v) });
  bus.attach(0x6a, { size: 1, read: () => s.br & 0xff, write: (v) => { s.br = (s.br & 0xff00) | v; } });
  bus.attach(0x6b, { size: 1, read: () => s.br >> 8, write: (v) => { s.br = (s.br & 0xff) | (v << 8); } });
  bus.attach(0x6c, { size: 1, read: () => r.ie, write: (v) => { r.ie = v & 0x0f; } });
  bus.attach(0x6d, { size: 1, read: status, write: (v) => { s.stat = i2cMode(s.ctl) ? (s.stat & ~0x0f) | (v & 0x0f) : v & 0xe0; } });
  bus.attach(0x6e, { size: 1, read: e.readRx });
  bus.attach(0x6f, { size: 1, read: () => 0, write: e.writeTx });
  bus.attach(0x118, { read: () => r.oa, write: (v, mask) => { r.oa = merge(r.oa, v, mask) & 0x83ff; } });
  bus.attach(0x11a, { read: () => r.sa, write: (v, mask) => { r.sa = merge(r.sa, v, mask) & 0x03ff; } });
  const rx = vectorOf(cpu, 'USCI_A0/USCI_B0 receive'), tx = vectorOf(cpu, 'USCI_A0/USCI_B0 transmit');
  const on = (f) => sfr.get(`UCB0${f}IFG`) && sfr.get(`UCB0${f}IE`);
  cpu.addInterrupt({ vector: rx, pending: () => (i2cMode(s.ctl) ? !!(s.stat & r.ie & 0x0f) : on('RX')) });
  cpu.addInterrupt({ vector: tx, pending: () => (i2cMode(s.ctl) ? on('RX') || on('TX') : on('TX')) });
  flags(false, true);
  return { name: 'USCI_B0', spi: e.spi, i2c: e.i2c };
}

// the eUSCI_B's UCBxIV in I²C mode: its flags by priority (UCALIFG first, UCBIT9IFG last) and their values
const IV_I2C = [[0x0010, 0x02], [0x0020, 0x04], [0x0004, 0x06], [0x0008, 0x08], [0x1000, 0x0a], [0x2000, 0x0c], [0x0400, 0x0e],
  [0x0800, 0x10], [0x0100, 0x12], [0x0200, 0x14], [0x0001, 0x16], [0x0002, 0x18], [0x0040, 0x1a], [0x0080, 0x1c], [0x4000, 0x1e]];
const IV_SPI = [[0x0001, 0x02], [0x0002, 0x04]];

/** The FR2433's eUSCI_B0: its registers words at 0x0540, its flags UCB0IFG's. */
function eusciB0(cpu) {
  const b = 0x0540;
  const s = { ctl: 0x01c1, br: 0, stat: 0, rx: 0 }, r = { ctlw1: 0x0003, tbcnt: 0, oa: [0, 0, 0, 0], addmask: 0x03ff, sa: 0, ie: 0, ifg: 0x0002 };
  const set = (bit, on) => { r.ifg = on ? r.ifg | bit : r.ifg & ~bit; };
  const flags = (rx, tx) => { if (rx !== null) set(1, rx); if (tx !== null) set(2, tx); };
  const STATE = { nack: 0x20, stp: 0x08, bcnt: 0x40 };
  const e = engines(cpu, 'eUSCI_B0', s, { clk: ['P1.1', 'UCB0CLK'], scl: ['P1.3', 'UCB0SOMI/UCB0SCL'], sda: ['P1.2', 'UCB0SIMO/UCB0SDA'] }, {
    flags, rxFlag: () => !!(r.ifg & 1), sa: () => r.sa,
    state: (f, on) => { if (STATE[f]) set(STATE[f], on); },
    counter: () => (r.tbcnt ? { astp: (r.ctlw1 >> 2) & 3, tbcnt: r.tbcnt } : null),
    cleared: () => { s.stat &= 0x80; r.ifg = i2cMode(s.ctl) ? 0 : 0x0002; },
  });
  const word = (off, read, write, reset) => cpu.bus.attach(b + off, { read, write: write ?? (() => {}), reset });
  const status = () => (i2cMode(s.ctl) ? ((e.i2c.count & 0xff) << 8) | (e.i2c.sclLow ? 0x40 : 0) | (e.i2c.busy ? 0x10 : 0) : s.stat | (e.spi.busy() ? BUSY : 0));
  word(0x00, () => s.ctl, (v, mask) => e.ctl(merge(s.ctl, v, mask)), () => {
    e.reset();
    Object.assign(s, { ctl: 0x01c1, br: 0, stat: 0, rx: 0 });
    Object.assign(r, { ctlw1: 0x0003, tbcnt: 0, oa: [0, 0, 0, 0], addmask: 0x03ff, sa: 0, ie: 0, ifg: 0x0002 });
  });
  word(0x02, () => r.ctlw1, (v, mask) => { r.ctlw1 = merge(r.ctlw1, v, mask) & 0x01ff; });
  word(0x06, () => s.br, (v, mask) => { s.br = merge(s.br, v, mask); });
  word(0x08, status, (v, mask) => { if (!i2cMode(s.ctl)) s.stat = merge(s.stat, v, mask) & 0xe0; });
  word(0x0a, () => r.tbcnt, (v, mask) => { r.tbcnt = merge(r.tbcnt, v, mask) & 0xff; });
  word(0x0c, e.readRx);
  word(0x0e, () => 0, (v) => e.writeTx(v));
  for (let i = 0; i < 4; i++) word(0x14 + 2 * i, () => r.oa[i], (v, mask) => { r.oa[i] = merge(r.oa[i], v, mask) & 0x87ff; });
  word(0x1c, () => 0);
  word(0x1e, () => r.addmask, (v, mask) => { r.addmask = merge(r.addmask, v, mask) & 0x03ff; });
  word(0x20, () => r.sa, (v, mask) => { r.sa = merge(r.sa, v, mask) & 0x03ff; });
  word(0x2a, () => r.ie, (v, mask) => { r.ie = merge(r.ie, v, mask) & 0x7fff; });
  word(0x2c, () => r.ifg, (v, mask) => { r.ifg = merge(r.ifg, v, mask) & 0x7fff; });
  // UCB0IV: the highest priority flag enabled, cleared by the read
  word(0x2e, () => {
    const hit = (i2cMode(s.ctl) ? IV_I2C : IV_SPI).find(([bit]) => r.ifg & r.ie & bit);
    if (!hit) return 0;
    r.ifg &= ~hit[0];
    return hit[1];
  });
  cpu.addInterrupt({ vector: vectorOf(cpu, 'eUSCI_B0'), pending: () => !!(r.ifg & r.ie) });
  return { name: 'eUSCI_B0', spi: e.spi, i2c: e.i2c };
}

export function attachUsciB(cpu) {
  cpu.usciB0 = cpu.device.x ? eusciB0(cpu) : usciB0(cpu);
  return cpu.usciB0;
}
