// silinx-cortexm - the RP2350's UARTs, Arm's PL011 (#7038, phase 2; the RP2350 datasheet's 12.1, the PL011 TRM, the
// Pico SDK's hardware/regs/uart.h): UARTDR, RSR, FR, IBRD and FBRD (a bit 16 × (IBRD + FBRD / 64) cycles of clk_peri,
// latched by the next LCR_H write, as the PL011 does), LCR_H (5-8 data bits, parity: odd, even, stick; 1 or 2 stop
// bits; the FIFOs, 32 deep, or a 1-deep holding register; a break), CR (UARTEN, TXE, RXE), IFLS (the FIFOs' interrupt
// levels), IMSC, RIS, MIS, ICR (the RX and receive timeout interrupts, TX as the transmit FIFO falls to its level, the
// errors' FE, PE, BE, OE). A character leaves as its frame's bits on the TX function's pin; one arrives as its bits on
// the RX function's pin (its start edge, each bit sampled at its middle) or from a terminal (receive: a frame's time
// later). The receive timeout: 32 bit times with the receive FIFO not empty and nothing arriving. Its DMA requests
// (UARTDMACR, #9133): TX while TXDMAE is set and the transmit FIFO has room, RX while RXDMAE is set and the receive FIFO
// holds a character, but for DMAONERR with an error interrupt raised (the DMA's DREQs, rp2350-dma.js).
//
// Not modelled: the modem lines (CTS, RTS, DSR…: their hardware flow control), the loopback (LBE), IrDA.
import { Peripheral } from './rp2350-periph.js';

const FE = 1 << 8, PE = 1 << 9, BE = 1 << 10, OE = 1 << 11;
const RXIM = 1 << 4, TXIM = 1 << 5, RTIM = 1 << 6, FEIM = 1 << 7, PEIM = 1 << 8, BEIM = 1 << 9, OEIM = 1 << 10;
const UARTEN = 1, TXE = 1 << 8, RXE = 1 << 9;
const LEVELS = [4, 8, 16, 24, 28];

export class Uart extends Peripheral {
  /** index: 0 or 1 (UART0 at 0x40070000, IRQ 33; UART1 at 0x40078000, IRQ 34). */
  constructor(soc, index) {
    super(soc, `UART${index}`, 0x40070000 + 0x8000 * index, { irq: 33 + index, block: `UART${index}` });
    this.index = index;
    this.listeners = [];
    this.reset();
  }

  reset() {
    this.ibrd = 0; this.fbrd = 0; this.lcr = 0; this.cr = 0x300; this.ifls = 0x12; this.imsc = 0; this.ris = 0; this.rsr = 0; this.dmacr = 0;
    this.divisor = 0;       // the latched IBRD + FBRD / 64
    this.txq = [];          // the transmit FIFO
    this.rxq = [];          // the receive FIFO: data | its error bits
    this.tx = null;         // the frame being sent: { levels, stop, i, left (ps to its next bit), byte }
    this.rx = null;         // the frame being received from the pin
    this.rtAt = null;       // the receive timeout's time (ps)
    this.terminal = [];
    this.line = 1;
    this.update();
  }

  /** A character sent: fn(byte, t). */
  onTransmit(fn) { this.listeners.push(fn); }

  get on() { return (this.cr & UARTEN) !== 0; }
  get depth() { return this.lcr & 0x10 ? 32 : 1; }
  get bits() { return 5 + ((this.lcr >>> 5) & 3); }

  /** A bit's time (ps), 0 with no baud rate. */
  bitPs() {
    const peri = this.soc.clocks.peri;
    return this.divisor && peri ? 16 * this.divisor / peri * 1e12 : 0;
  }

  /** The TX pin's level: the shifter's while the transmitter is on, else released. */
  output(signal) {
    if (signal !== 'TX' || !this.on || !(this.cr & TXE)) return null;
    return this.lcr & 1 ? 0 : this.line;   // (BRK: low)
  }

  parity(data) {
    if (!(this.lcr & 2)) return null;
    const even = (this.lcr & 4) !== 0;
    if (this.lcr & 0x80) return even ? 0 : 1;   // (stick parity)
    let ones = 0;
    for (let i = 0; i < this.bits; i++) ones += (data >>> i) & 1;
    return (ones + (even ? 0 : 1)) & 1;
  }

  startTx(t) {
    if (this.tx || !this.txq.length || !this.on || !(this.cr & TXE)) return;
    const bit = this.bitPs();
    if (!bit) { this.soc.say(`${this.name}: a character written with no baud rate (IBRD is 0): it is not sent`, `nobaud-${this.name}`); this.txq.length = 0; return; }
    const byte = this.txq.shift(), levels = [0];
    for (let i = 0; i < this.bits; i++) levels.push((byte >>> i) & 1);
    const p = this.parity(byte);
    if (p !== null) levels.push(p);
    this.tx = { byte, levels, stop: this.lcr & 8 ? 2 : 1, i: 0, left: bit };
    this.line = 0;
    this.soc.outputsChanged(t);
    this.txLevel();
  }

  /** The TX interrupt as the transmit FIFO falls to its level (or the holding register empties). */
  txLevel() {
    const level = this.depth === 1 ? 0 : LEVELS[this.ifls & 7] ?? 16;
    if (this.txq.length <= level && !this.txWasLow) this.ris |= TXIM;
    this.txWasLow = this.txq.length <= level;
    this.update();
  }

  /** The transmitter advanced `cycles` of clk_sys from t0 (ps); the receiver's samples and timeout. */
  tick(cycles, t0) {
    const ps = this.soc.psPerCycle, end = t0 + cycles * ps;
    let t = t0;
    while (this.tx && t + this.tx.left <= end + 1e-6) {
      t += this.tx.left;
      const f = this.tx, bit = this.bitPs();
      f.i++;
      if (f.i < f.levels.length) {
        f.left = bit;
        if (this.line !== f.levels[f.i]) { this.line = f.levels[f.i]; this.soc.outputsChanged(t); }
      } else if (f.i === f.levels.length) {
        f.left = bit * f.stop;
        if (this.line !== 1) { this.line = 1; this.soc.outputsChanged(t); }
      } else {
        this.tx = null;
        for (const fn of this.listeners) fn(f.byte, t);
        this.startTx(t);
      }
    }
    if (this.tx) this.tx.left -= end - t;
    while (this.rx && this.rx.next <= end) this.sample();
    while (this.terminal.length && this.terminal[0].at <= end) this.received(this.terminal.shift().byte, 0, end);
    if (this.rtAt !== null && this.rtAt <= end) { this.rtAt = null; if (this.rxq.length) { this.ris |= RTIM; this.update(); } }
  }

  next() {
    const ps = this.soc.psPerCycle;
    let n = this.tx ? this.tx.left / ps : Infinity;
    for (const at of [this.rx?.next, this.terminal[0]?.at, this.rtAt]) if (at != null) n = Math.min(n, (at - this.soc.ps) / ps);
    return Math.max(1, Math.ceil(n));
  }

  // the receiver

  /** The RX function's pin's input changed (rp2350.js). */
  rxEdge(level, t) {
    if (this.rx || level !== 0 || !this.on || !(this.cr & RXE)) return;
    const bitPs = this.bitPs();
    if (!bitPs) return;
    const n = this.bits + (this.lcr & 2 ? 1 : 0);
    this.rx = { bitPs, start: t, k: 0, n, bits: [], next: t + 0.5 * bitPs };
  }

  sample() {
    const r = this.rx, level = this.soc.functionInput(this.index, 'RX') ?? 1;
    if (r.k === 0 && level !== 0) { this.rx = null; return; }   // (a glitch, not a start bit)
    if (r.k >= 1 && r.k <= r.n) r.bits.push(level);
    if (r.k === r.n + 1) {
      this.rx = null;
      let data = 0;
      for (let i = 0; i < this.bits; i++) data |= r.bits[i] << i;
      let err = level === 1 ? 0 : FE;
      if (r.bits.every((b) => b === 0) && level === 0) err |= BE;
      if (this.lcr & 2 && r.bits[this.bits] !== this.parity(data)) err |= PE;
      this.received(data, err, r.next);
      return;
    }
    r.k++;
    r.next = r.start + (r.k + 0.5) * r.bitPs;
  }

  received(data, err, t) {
    if (!this.on || !(this.cr & RXE)) return;
    if (this.rxq.length >= this.depth) {
      this.rsr |= 8;
      this.ris |= OEIM;
      this.rxq[this.rxq.length - 1] |= OE;
    } else this.rxq.push(data | err);
    if (err & FE) this.ris |= FEIM;
    if (err & PE) this.ris |= PEIM;
    if (err & BE) this.ris |= BEIM;
    this.rtAt = t + 32 * this.bitPs();
    this.rxLevel();
  }

  rxLevel() {
    const level = this.depth === 1 ? 1 : LEVELS[(this.ifls >>> 3) & 7] ?? 16;
    if (this.rxq.length >= level) this.ris |= RXIM; else this.ris &= ~RXIM;
    if (!this.rxq.length) this.ris &= ~RTIM;
    this.update();
  }

  /** A character from a terminal: received a frame's time from now (or after the last one waiting). */
  receive(byte) {
    const frame = (2 + this.bits + (this.lcr & 2 ? 1 : 0)) * (this.bitPs() || 1e6);
    const last = this.terminal.at(-1)?.at ?? this.soc.ps;
    this.terminal.push({ byte: byte & 0xff, at: Math.max(last, this.soc.ps) + frame });
    this.soc.cpu.due = 0;   // (its next event asked again)
  }

  update() {
    this.interrupt((this.ris & this.imsc) !== 0);
    this.soc.dma?.service();
  }

  /** Its DMA requests (the DMA's DREQs): TX while the transmit FIFO has room, RX while the receive FIFO is not empty. */
  dreq(rx) {
    if (!rx) return (this.dmacr & 2) !== 0 && this.txq.length < this.depth;
    if (!(this.dmacr & 1) || !this.rxq.length) return false;
    return !(this.dmacr & 4) || !(this.ris & this.imsc & (FEIM | PEIM | BEIM | OEIM));   // (DMAONERR)
  }

  read(off, peek) {
    switch (off) {
      case 0x000: {
        if (!this.rxq.length) return 0;
        if (peek) return this.rxq[0];
        const v = this.rxq.shift();
        this.rsr = (this.rsr & 8) | ((v >>> 8) & 7);
        this.rxLevel();
        return v;
      }
      case 0x004: return this.rsr;
      case 0x018: {
        const busy = this.tx || this.txq.length;
        return ((this.txq.length ? 0 : 0x80) | (this.rxq.length >= this.depth ? 0x40 : 0) | (this.txq.length >= this.depth ? 0x20 : 0)
          | (this.rxq.length ? 0 : 0x10) | (busy ? 0x08 : 0)) >>> 0;
      }
      case 0x024: return this.ibrd;
      case 0x028: return this.fbrd;
      case 0x02c: return this.lcr;
      case 0x030: return this.cr;
      case 0x034: return this.ifls;
      case 0x038: return this.imsc;
      case 0x03c: return this.ris;
      case 0x040: return this.ris & this.imsc;
      case 0x048: return this.dmacr;
      case 0xfe0: return 0x11;
      case 0xfe4: return 0x10;
      case 0xfe8: return 0x34;
      case 0xff0: return 0x0d;
      case 0xff4: return 0xf0;
      case 0xff8: return 0x05;
      case 0xffc: return 0xb1;
      default: return 0;
    }
  }

  write(off, value) {
    switch (off) {
      case 0x000:
        if (!this.on || !(this.cr & TXE)) { this.soc.say(`${this.name}: UARTDR written with the transmitter off (UARTCR's UARTEN and TXE): the character is lost`, `txoff-${this.name}`); break; }
        if (this.txq.length >= this.depth) { this.soc.say(`${this.name}: UARTDR written with the transmit FIFO full: the character is lost`, `txfull-${this.name}`); break; }
        this.txq.push(value & 0xff);
        this.txWasLow = this.txq.length <= (this.depth === 1 ? 0 : LEVELS[this.ifls & 7] ?? 16);
        if (!this.txWasLow) this.ris &= ~TXIM;
        this.startTx(this.soc.time);
        break;
      case 0x004: this.rsr = 0; break;
      case 0x024: this.ibrd = value & 0xffff; break;
      case 0x028: this.fbrd = value & 0x3f; break;
      case 0x02c: {
        const brk = (this.lcr ^ value) & 1;
        this.lcr = value & 0xff;
        this.divisor = this.ibrd + this.fbrd / 64;
        if (!(this.lcr & 0x10) && this.rxq.length > 1) this.rxq.length = 1;
        if (brk) this.soc.outputsChanged();
        break;
      }
      case 0x030: {
        const was = this.cr;
        this.cr = value & 0xff87;
        if (this.cr & 0x80) this.soc.say(`${this.name}'s loopback (UARTCR's LBE) is not modelled`, `lbe-${this.name}`);
        if ((was ^ this.cr) & (UARTEN | TXE)) this.soc.outputsChanged();
        if (!this.on) { this.tx = null; this.rx = null; this.line = 1; } else this.startTx(this.soc.time);
        break;
      }
      case 0x034: this.ifls = value & 0x3f; break;
      case 0x038: this.imsc = value & 0x7ff; break;
      case 0x044: this.ris &= ~value; break;
      case 0x048: this.dmacr = value & 7; break;
      default: break;
    }
    this.update();
  }
}
