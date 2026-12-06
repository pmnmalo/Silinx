// silinx-msp430 - the UARTs (#6648): the G2553's USCI_A0 (SLAU144 chapter 15: UCA0CTL0, UCA0CTL1, UCA0BR0/1, UCA0MCTL,
// UCA0STAT, UCA0RXBUF, UCA0TXBUF; its flags and enables in IFG2 and IE2) and the FR2433's eUSCI_A0 and eUSCI_A1 (SLAU445
// chapter 22: UCAxCTLW0, UCAxBRW, UCAxMCTLW, UCAxSTATW, UCAxRXBUF, UCAxTXBUF, UCAxIE, UCAxIFG, UCAxIV), in UART mode.
// UCSWRST held in reset (the transmit flag set, nothing sent or received); its clock (UCSSEL: ACLK or SMCLK) and baud
// rate (UCBRx, with UCOS16 the oversampling's UCBRFx; UCBRSx's fraction taken on average), its frame (7 or 8 data
// bits, parity, one or two stop bits); TXBUF to the shift register and out after the frame's time, the transmit flag set
// again when TXBUF is free; a character received into RXBUF, the receive flag, UCOE when the last was not read.
//
// A character's frame on its pins: TXD driven bit by bit at the baud rate (start, data, parity, stop), RXD's frames
// sampled at their bits' middles into RXBUF (a stop bit at 0: UCFE). And as characters: a transmitted byte goes to
// onTransmit's listeners (with the baud rate, for a terminal to check) when the pin's function is the UART's (PxSEL),
// else the program is told; receive(byte) puts one into RXBUF at once.
//
//   const u = cpu.uarts[0]        u.onTransmit(fn(byte, { baud, bits }))    u.receive(byte)    u.baud
//
// With UCSYNC set the module is an SPI master instead (#7360, spi.js): TXBUF's bytes shifted out on its SIMO (TXD's pin),
// SOMI (RXD's) read, UCLK on its CLK pin (the G2553's UCA0CLK P1.4, the FR2433's UCA0CLK P1.6 and UCA1CLK P2.4).
//
// Not modelled: the idle-line and address-bit multiprocessor modes, automatic baud rate detection, IrDA, UCDORM, the
// receiver's majority vote of three samples (one sample a bit), the parity of a character received (not checked).

import { spiEngine } from './spi.js';

const USCI = [{ name: 'USCI_A0', ctl0: 0x60, ctl1: 0x61, br: 0x62, mctl: 0x64, stat: 0x65, rxbuf: 0x66, txbuf: 0x67, txd: 'UCA0TXD', rxd: 'UCA0RXD', pins: ['P1.2', 'P1.1'], clk: ['P1.4', 'UCA0CLK/UCB0STE'], spi: 'UCA0' }];
const EUSCI = [
  { name: 'eUSCI_A0', base: 0x0500, txd: 'UCA0TXD', rxd: 'UCA0RXD', pins: ['P1.4', 'P1.5'], clk: ['P1.6', 'UCA0CLK'], spi: 'UCA0' },
  { name: 'eUSCI_A1', base: 0x0520, txd: 'UCA1TXD', rxd: 'UCA1RXD', pins: ['P2.6', 'P2.5'], clk: ['P2.4', 'UCA1CLK'], spi: 'UCA1' },
];
const SWRST = 0x0001, SYNC = 0x0100, UCOE = 0x20, UCFE = 0x40, BUSY = 0x01;
const hex2 = (b) => `0x${b.toString(16).toUpperCase().padStart(2, '0')}`;

// what both share: the frame, the baud rate, the shift register
function uart(cpu, u, regs) {
  const s = { ctl: SWRST, br: 0, mctl: 0, stat: 0, rx: 0, tx: null, shifting: false, event: null, listeners: [] };
  const clockOf = () => ['UCLK', 'ACLK', 'SMCLK', 'SMCLK'][(s.ctl >> 6) & 3];
  const os16 = () => !!(s.mctl & 1);
  const divider = () => (os16() ? 16 * s.br + ((s.mctl >> 4) & 0xf) : s.br + regs.fraction(s.mctl));
  const baud = () => { const f = cpu.clocks.freq(clockOf()); const n = divider(); return f && n ? f / n : 0; };
  // (the frame's bits: start, data, parity, stop)
  const bits = () => 1 + (s.ctl & regs.SEVEN ? 7 : 8) + (s.ctl & regs.PEN ? 1 : 0) + (s.ctl & regs.SPB ? 2 : 1);
  // (UCSYNC: an SPI master on the same registers, #7360)
  const spi = spiEngine(cpu, {
    name: u.name, s, flags: regs.flags, rxFlag: regs.rxFlag,
    pins: { clk: u.clk[0], simo: u.pins[0], somi: u.pins[1] }, fns: { clk: u.clk[1], simo: u.txd, somi: u.rxd },
    labels: { clk: `${u.spi}CLK`, simo: `${u.spi}SIMO`, somi: `${u.spi}SOMI` },
  });
  const sync = () => !!(s.ctl & SYNC);
  const reset = () => { spi.reset(); s.ctl = SWRST; s.br = 0; s.mctl = 0; s.stat = 0; s.tx = null; s.shifting = false; if (s.event) cpu.clearClockEvent(s.event); s.event = null; regs.flags(false, true); };
  const enabled = () => !(s.ctl & SWRST);
  cpu.ports.drive(u.txd, 1);   // (the transmit line idles high)
  // a character's frame on the line: start (0), its data bits (LSB first, or MSB with UCMSB), its parity (UCPAR: even, else
  // odd), its stop bits (1)
  const frame = (byte) => {
    const n = s.ctl & regs.SEVEN ? 7 : 8, data = [...Array(n).keys()].map((i) => (byte >> i) & 1);
    if (s.ctl & regs.MSB) data.reverse();
    const ones = data.reduce((a, b) => a + b, 0);
    const parity = s.ctl & regs.PEN ? [s.ctl & regs.PAR ? ones & 1 : (ones & 1) ^ 1] : [];
    return [0, ...data, ...parity, ...(s.ctl & regs.SPB ? [1, 1] : [1])];
  };
  // the MCLK cycles from a frame's start to its bit i (a fraction of a cycle kept: the bits' times do not drift)
  const at = (i, rate) => Math.round((i / rate) * cpu.clocks.freq('MCLK'));
  const startShift = () => {
    const byte = s.tx;
    s.tx = null;
    s.shifting = true;
    regs.flags(null, true);
    const rate = baud();
    if (!rate) { cpu.bus.say(`${u.name} clock`, `${u.name} transmits with no baud rate (UCBRx 0, or its clock ${clockOf()} stopped): the character waits`); s.shifting = false; s.tx = byte; return; }
    const pin = u.pins[0], line = cpu.ports.selected(pin) === u.txd, levels = frame(byte);
    // its bits driven on TXD one after another, then the character told
    const bit = (i) => {
      if (i < levels.length) {
        cpu.ports.drive(u.txd, levels[i]);
        s.event = cpu.addClockEvent(() => bit(i + 1), Math.max(1, at(i + 1, rate) - at(i, rate)));
        return;
      }
      s.event = null;
      s.shifting = false;
      if (line) for (const fn of s.listeners) fn(byte, { baud: rate, bits: levels.length });
      else cpu.bus.say(`${u.name} txd`, `${u.name} transmitted ${hex2(byte)}, but ${pin} is not its ${u.txd} (its PxSEL bits): the character is lost`);
      regs.complete?.();
      if (s.tx !== null) startShift();
    };
    bit(0);
  };
  // a character's frame on RXD: its start bit's falling edge, then each bit sampled at its middle; a stop bit at 0 UCFE
  const rx = { busy: false };
  const store = (byte, fe = false) => {
    if (regs.rxFlag()) s.stat |= UCOE;
    if (fe) s.stat |= UCFE;
    s.rx = byte & (s.ctl & regs.SEVEN ? 0x7f : 0xff);
    regs.flags(true, null);
  };
  cpu.ports.onLevel((pin, level) => {
    if (pin !== u.pins[1] || level !== 0 || rx.busy || !enabled() || sync() || cpu.ports.selected(pin) !== u.rxd) return;
    const rate = baud();
    if (!rate) return;
    rx.busy = true;
    const n = frame(0).length, sampled = [];
    const sample = (i) => {
      sampled.push(cpu.ports.level(pin) ?? 1);
      if (i + 1 < n) { cpu.addClockEvent(() => sample(i + 1), Math.max(1, at(i + 1.5, rate) - at(i + 0.5, rate))); return; }
      rx.busy = false;
      const dataBits = s.ctl & regs.SEVEN ? 7 : 8, data = sampled.slice(1, 1 + dataBits);
      if (s.ctl & regs.MSB) data.reverse();
      store(data.reduce((v, b, k) => v | (b << k), 0), sampled[n - 1] === 0);
    };
    cpu.addClockEvent(() => sample(0), Math.max(1, at(0.5, rate)));
  });
  const api = {
    name: u.name,
    get baud() { return baud(); },
    spi,
    onTransmit(fn) { s.listeners.push(fn); },
    /** A character from outside into RXBUF (its pin the UART's): the receive flag, UCOE when the last was not read. */
    receive(byte) {
      const pin = u.pins[1];
      if (!enabled()) { cpu.bus.say(`${u.name} rx swrst`, `${u.name} received ${hex2(byte & 0xff)} while held in reset (UCSWRST): lost`); return false; }
      if (cpu.ports.selected(pin) !== u.rxd) { cpu.bus.say(`${u.name} rxd`, `${u.name} received ${hex2(byte & 0xff)}, but ${pin} is not its ${u.rxd} (its PxSEL bits): lost`); return false; }
      store(byte);
      return true;
    },
    reset,
  };
  // the registers both share by meaning
  const shared = {
    readStat: () => s.stat | (s.shifting || s.tx !== null || spi.busy() ? BUSY : 0),
    writeStat: (v) => { s.stat = v & 0xfe; },
    readRx: () => { if (enabled()) { regs.flags(false, null); s.stat &= ~UCOE; } return s.rx; },
    writeTx: (v) => {
      if (sync()) { spi.write(v); return; }
      if (!enabled()) return;
      regs.flags(null, false);
      s.tx = v & 0xff;
      if (!s.shifting) startShift();
    },
    ctl: (v) => {
      const was = s.ctl;
      s.ctl = v;
      if (s.ctl & SWRST && !(was & SWRST)) { spi.reset(); s.stat = 0; s.tx = null; s.shifting = false; if (s.event) cpu.clearClockEvent(s.event); s.event = null; regs.flags(false, true); }
      else if (!(s.ctl & SWRST) && sync()) spi.idle();
    },
    s,
  };
  return { api, shared };
}

/** The G2553's USCI_A0: its registers bytes, its flags IFG2's. */
function usciA0(cpu, u) {
  const sfr = cpu.sfr;
  const regs = {
    SEVEN: 0x1000, PEN: 0x8000, SPB: 0x0800, MSB: 0x2000, PAR: 0x4000,   // (CTL0's bits as CTL0 << 8 | CTL1)
    fraction: (mctl) => ((mctl >> 1) & 7) / 8,
    flags: (rx, tx) => { if (rx !== null) sfr.set('UCA0RXIFG', rx); if (tx !== null) sfr.set('UCA0TXIFG', tx); },
    rxFlag: () => sfr.get('UCA0RXIFG'),
  };
  const { api, shared } = uart(cpu, u, regs), s = shared.s;
  const bus = cpu.bus;
  bus.attach(u.ctl0, { size: 1, read: () => s.ctl >> 8, write: (v) => shared.ctl((v << 8) | (s.ctl & 0xff)), reset: () => api.reset() });
  bus.attach(u.ctl1, { size: 1, read: () => s.ctl & 0xff, write: (v) => shared.ctl((s.ctl & 0xff00) | v) });
  bus.attach(u.br, { size: 1, read: () => s.br & 0xff, write: (v) => { s.br = (s.br & 0xff00) | v; } });
  bus.attach(u.br + 1, { size: 1, read: () => s.br >> 8, write: (v) => { s.br = (s.br & 0xff) | (v << 8); } });
  bus.attach(u.mctl, { size: 1, read: () => s.mctl, write: (v) => { s.mctl = v; } });
  bus.attach(u.stat, { size: 1, read: shared.readStat, write: shared.writeStat });
  bus.attach(u.rxbuf, { size: 1, read: shared.readRx });
  bus.attach(u.txbuf, { size: 1, read: () => 0, write: shared.writeTx });
  const vec = (what) => Object.keys(cpu.device.interrupts).map(Number).find((v) => cpu.device.interrupts[v] === `USCI_A0/USCI_B0 ${what}`);
  cpu.addInterrupt({ vector: vec('receive'), pending: () => sfr.get('UCA0RXIFG') && sfr.get('UCA0RXIE') });
  cpu.addInterrupt({ vector: vec('transmit'), pending: () => sfr.get('UCA0TXIFG') && sfr.get('UCA0TXIE') });
  return api;
}

/** An FR2433's eUSCI_Ax: its registers words, its flags UCAxIFG's (UCRXIFG, UCTXIFG, UCSTTIFG, UCTXCPTIFG). */
function eusciA(cpu, u) {
  const f = { ie: 0, ifg: 0x02 };
  const regs = {
    SEVEN: 0x1000, PEN: 0x8000, SPB: 0x0800, MSB: 0x2000, PAR: 0x4000,
    fraction: (mctl) => [...Array(8).keys()].filter((b) => (mctl >> (8 + b)) & 1).length / 8,
    flags: (rx, tx) => {
      if (rx !== null) f.ifg = rx ? f.ifg | 1 : f.ifg & ~1;
      if (tx !== null) f.ifg = tx ? f.ifg | 2 : f.ifg & ~2;
    },
    rxFlag: () => !!(f.ifg & 1),
    complete: () => { f.ifg |= 0x08; },
  };
  const { api, shared } = uart(cpu, u, regs), s = shared.s, b = u.base;
  const word = (off, read, write, reset) => cpu.bus.attach(b + off, { read, write: write ?? (() => {}), reset });
  const merge = (old, v, mask) => (old & ~mask) | (v & mask);
  word(0x00, () => s.ctl, (v, mask) => shared.ctl(merge(s.ctl, v, mask)), () => { api.reset(); f.ie = 0; f.ifg = 0x02; });
  word(0x06, () => s.br, (v, mask) => { s.br = merge(s.br, v, mask); });
  word(0x08, () => s.mctl, (v, mask) => { s.mctl = merge(s.mctl, v, mask) & 0xfff1; });
  word(0x0a, shared.readStat, (v, mask) => shared.writeStat(merge(s.stat, v, mask)));
  word(0x0c, shared.readRx);
  word(0x0e, () => 0, (v) => shared.writeTx(v));
  word(0x1a, () => f.ie, (v, mask) => { f.ie = merge(f.ie, v, mask) & 0x0f; });
  word(0x1c, () => f.ifg, (v, mask) => { f.ifg = merge(f.ifg, v, mask) & 0x0f; });
  // UCAxIV: 2 receive, 4 transmit, 6 start bit, 8 transmit complete; the flag cleared by the read
  word(0x1e, () => {
    const p = f.ifg & f.ie;
    if (!p) return 0;
    const bit = 31 - Math.clz32(p & -p);
    f.ifg &= ~(1 << bit);
    return 2 * (bit + 1);
  });
  const vector = Object.keys(cpu.device.interrupts).map(Number).find((v) => cpu.device.interrupts[v] === u.name);
  cpu.addInterrupt({ vector, pending: () => !!(f.ifg & f.ie) });
  return api;
}

export function attachUarts(cpu) {
  cpu.uarts = cpu.device.x ? EUSCI.map((u) => eusciA(cpu, u)) : USCI.map((u) => usciA0(cpu, u));
  return cpu.uarts;
}
