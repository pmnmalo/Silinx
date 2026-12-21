// silinx-cortexm - the STM32's USARTs in asynchronous mode (#6647, phase 3; RM0008 27.6, RM0368 19.6): SR (TXE, TC,
// RXNE, ORE, FE, PE), DR, BRR (16 times oversampled: a bit BRR's PCLK cycles; the F4's OVER8: 8 times), CR1 (UE, M, PCE,
// PS, TXEIE, TCIE, RXNEIE, TE, RE), CR2's STOP. A character written to DR goes to the shift register when it is free (TXE
// set again) and leaves as its frame's bits on the TX pin (start, 8 or 9 data bits LSB first, parity in the last when PCE,
// the stop bits), TC when the last frame ends with nothing waiting; each character sent is told (onTransmit: byte, time)
// at its frame's end, a terminal's. One arrives as its bits on the RX pin (its falling start edge, each bit sampled at its
// middle: FE when the stop bit is 0, PE when the parity is wrong; with PCE, DR's MSB is the received parity bit) or from
// a terminal (receive: its frame's time later); RXNE, and ORE when the last was not read. The interrupt: TXE·TXEIE,
// TC·TCIE, (RXNE or ORE)·RXNEIE.
//
// Not modelled: the synchronous mode, LIN, IrDA, smartcard, the hardware flow control, DMA, the noise flag.
import { Peripheral } from './stm32-periph.js';

const TXE = 0x80, TC = 0x40, RXNE = 0x20, ORE = 0x08, FE = 0x02, PE = 0x01;
const UE = 1 << 13, M = 1 << 12, PCE = 1 << 10, PS = 1 << 9, TXEIE = 1 << 7, TCIE = 1 << 6, RXNEIE = 1 << 5, TEN = 1 << 3, REN = 1 << 2, OVER8 = 1 << 15;

export class Usart extends Peripheral {
  constructor(soc, spec) {
    super(soc, spec);
    this.apb = ['USART1', 'USART6'].includes(spec.name) ? 'pclk2' : 'pclk1';
    this.listeners = [];
    soc.onLevel((pin, level, t) => this.rxEdge(pin, level, t));
    this.reset();
  }

  reset() {
    this.sr = TXE | TC; this.dr = 0; this.brr = 0; this.cr1 = 0; this.cr2 = 0; this.cr3 = 0; this.gtpr = 0;
    this.tdr = null;        // the character waiting for the shift register
    this.tx = null;         // the frame being sent: { bits, i, left (HCLK cycles to its next bit) , byte }
    this.rx = null;         // the frame being received from the pin: { start (ps), bits, i }
    this.terminal = [];     // characters from a terminal: { byte, at (ps) }
    this.line = 1;
    this.update();
  }

  /** A character sent: fn(byte, t). */
  onTransmit(fn) { this.listeners.push(fn); }

  get on() { return (this.cr1 & UE) !== 0; }

  /** A bit's time in HCLK cycles (0: no baud rate set). */
  bitCycles() {
    const per = (this.cr1 & OVER8) && this.soc.family === 'f4' ? ((this.brr >>> 4) * 8 + (this.brr & 7)) : this.brr;
    const c = this.soc.rcc.clocks;
    return per * (c.hclk / c[this.apb]);
  }

  /** The frame's bits for a character: start, data LSB first (parity in the last), stops (in half bits as 0.5 and 1.5). */
  frame(byte) {
    const nine = (this.cr1 & M) !== 0, n = nine ? 9 : 8;
    const data = [];
    for (let i = 0; i < n; i++) data.push((byte >>> i) & 1);
    if (this.cr1 & PCE) {
      const ones = data.slice(0, n - 1).reduce((a, b) => a + b, 0);
      data[n - 1] = (ones + ((this.cr1 & PS) ? 1 : 0)) & 1;
    }
    const stop = [1, 0.5, 2, 1.5][(this.cr2 >>> 12) & 3];
    return { levels: [0, ...data], stop };
  }

  /** The TX pin's level: the shifter's while TE, else released. */
  output(signal) {
    if (signal !== 'TX' || !this.on || !(this.cr1 & TEN)) return null;
    return this.line;
  }

  startTx() {
    if (this.tx || this.tdr === null || !this.on || !(this.cr1 & TEN)) return;
    const bit = this.bitCycles();
    if (!bit) { this.soc.say(`${this.name}: a character written with no baud rate (BRR is 0): it is not sent`, `nobaud-${this.name}`); this.tdr = null; this.sr |= TXE; return; }
    const { levels, stop } = this.frame(this.tdr);
    this.tx = { byte: this.tdr & ((this.cr1 & M) ? 0x1ff : 0xff), levels, stop, i: 0, left: bit };
    this.tdr = null;
    this.sr |= TXE;
    this.line = levels[0];
    this.soc.outputsChanged();
    this.update();
  }

  /** The transmitter and the receiver advanced `cycles` of HCLK. */
  tick(cycles, t0) {
    let done = 0;
    const ps = this.soc.psPerCycle;
    while (this.tx && done < cycles) {
      const step = Math.min(this.tx.left, cycles - done);
      done += step;
      this.tx.left -= step;
      if (this.tx.left > 1e-9) break;
      const f = this.tx, bit = this.bitCycles();
      f.i++;
      const t = t0 + done * ps;
      if (f.i < f.levels.length) {
        f.left = bit;
        if (this.line !== f.levels[f.i]) { this.line = f.levels[f.i]; this.soc.outputsChanged(t); }
      } else if (f.i === f.levels.length) {
        f.left = bit * f.stop;
        if (this.line !== 1) { this.line = 1; this.soc.outputsChanged(t); }
      } else {
        this.tx = null;
        for (const fn of this.listeners) fn(f.byte, t);
        if (this.tdr !== null) { this.soc.eventTime = t; this.startTx(); } else { this.sr |= TC; this.update(); }
      }
    }
    const end = t0 + cycles * ps;
    while (this.rx && this.rx.next <= end) this.sample();
    while (this.terminal.length && this.terminal[0].at <= end) this.received(this.terminal.shift().byte, 0);
  }

  next() {
    let n = this.tx ? this.tx.left : Infinity;
    const ps = this.soc.psPerCycle;
    if (this.rx) n = Math.min(n, Math.max(1, (this.rx.next - this.soc.ps) / ps));
    if (this.terminal.length) n = Math.min(n, Math.max(1, (this.terminal[0].at - this.soc.ps) / ps));
    return Math.ceil(n);
  }

  // the receiver

  rxEdge(pin, level, t) {
    if (this.rx || level !== 0 || !this.on || !(this.cr1 & REN)) return;
    if (!this.soc.functionPins(this.name, 'RX').includes(pin)) return;
    const bitPs = this.bitCycles() * this.soc.psPerCycle;
    if (!bitPs) return;
    const n = (this.cr1 & M) ? 9 : 8;
    this.rx = { bitPs, start: t, k: 0, n, bits: [], next: t + 0.5 * bitPs };
  }

  sample() {
    const r = this.rx, level = this.soc.functionLevel(this.name, 'RX') ?? 1;
    if (r.k === 0 && level !== 0) { this.rx = null; return; }   // (a glitch, not a start bit)
    if (r.k >= 1 && r.k <= r.n) r.bits.push(level);
    if (r.k === r.n + 1) {
      this.rx = null;
      let byte = 0;
      r.bits.forEach((b, i) => { byte |= b << i; });
      let err = level === 1 ? 0 : FE;
      if (this.cr1 & PCE) {
        const ones = r.bits.reduce((a, b) => a + b, 0);
        if (((ones + ((this.cr1 & PS) ? 1 : 0)) & 1) !== 0) err |= PE;
      }
      this.received(byte, err);
      return;
    }
    r.k++;
    r.next = r.start + (r.k + 0.5) * r.bitPs;
  }

  received(byte, err) {
    if (!this.on || !(this.cr1 & REN)) return;
    if (this.sr & RXNE) { this.sr |= ORE; this.update(); return; }
    this.dr = byte;
    this.sr |= RXNE | err;
    this.update();
  }

  /** A character from a terminal: received a frame's time from now (with PCE, its parity bit right in DR's MSB). */
  receive(byte) {
    const bit = this.bitCycles() || 1;
    const frame = (1 + ((this.cr1 & M) ? 9 : 8) + 1) * bit * this.soc.psPerCycle;
    const last = this.terminal.at(-1)?.at ?? this.soc.ps;
    const data = this.frame(byte & 0xff).levels.slice(1).reduce((v, b, i) => v | (b << i), 0);
    this.terminal.push({ byte: data, at: Math.max(last, this.soc.ps) + frame });
    this.soc.cpu.due = 0;   // (its next event asked again)
  }

  update() {
    const s = this.sr, c = this.cr1;
    this.interrupt(this.on && (((s & TXE) && (c & TXEIE)) || ((s & TC) && (c & TCIE)) || ((s & (RXNE | ORE)) && (c & RXNEIE))));
  }

  read(off, peek) {
    switch (off) {
      case 0x00: return this.sr;
      case 0x04:
        if (!peek) { this.sr &= ~(RXNE | ORE | FE | PE); this.update(); }
        return this.dr;
      case 0x08: return this.brr;
      case 0x0c: return this.cr1;
      case 0x10: return this.cr2;
      case 0x14: return this.cr3;
      case 0x18: return this.gtpr;
      default: return 0;
    }
  }

  write(off, value) {
    switch (off) {
      case 0x00: this.sr &= value | ~(RXNE | TC); break;   // (RXNE and TC cleared by writing 0)
      case 0x04:
        if (!(this.cr1 & TEN) || !this.on) this.soc.say(`${this.name}: DR written with the transmitter off (CR1's UE and TE): the character is lost`, `txoff-${this.name}`);
        else { this.tdr = value & 0x1ff; this.sr &= ~(TXE | TC); this.startTx(); }
        break;
      case 0x08: this.brr = value & 0xffff; break;
      case 0x0c: {
        const was = this.cr1;
        this.cr1 = value & (this.soc.family === 'f4' ? 0xbfff : 0x3fff);
        if ((was ^ this.cr1) & (UE | TEN)) this.soc.outputsChanged();
        if (!this.on) { this.tx = null; this.tdr = null; this.rx = null; }
        break;
      }
      case 0x10: this.cr2 = value & 0x7f7f; break;
      case 0x14: this.cr3 = value & 0xfff; break;
      case 0x18: this.gtpr = value & 0xffff; break;
      default: break;
    }
    this.update();
  }
}
