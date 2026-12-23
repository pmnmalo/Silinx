// silinx-cortexm - the RA4M1's serial communications interfaces as UARTs (#10124): SMR (CKS, STOP, PM, PE, CHR), BRR,
// SEMR's BGDM, ABCS and ABCSE for the bit's time, SCR's TE, RE and interrupt enables, TDR and RDR, SSR's flags. A frame
// goes out on the pin PSEL gives its TXD and is told (onTransmit) at its end; one comes in from its RXD's pin, each bit
// sampled at its middle, or from a terminal (receive). The events: TXI as TDR empties, TEI as the last frame ends, RXI at
// a character, ERI at an overrun, a framing or a parity error.
// Not modelled: the FIFOs, the clock synchronous, SPI, I²C and smart card modes, 9 bits, MDDR's correction.
import { Block } from './ra4m1-periph.js';
import { EVENTS } from './ra4m1-maps.js';

const TDRE = 0x80, RDRF = 0x40, ORER = 0x20, FER = 0x10, PER = 0x08, TEND = 0x04;
const TIE = 0x80, RIE = 0x40, TE = 0x20, RE = 0x10, TEIE = 0x04;
const REGS = Object.fromEntries(Array.from({ length: 14 }, (_, k) => [k, 1]).concat([[14, 2], [16, 2], [18, 1], [19, 1], [20, 2], [22, 2], [24, 2], [26, 2], [28, 1]]));

export class Sci extends Block {
  constructor(soc, spec) {
    super(soc, spec, REGS, 0x20);
    this.listeners = [];
    soc.onLevel((pin, level, t) => { if (level === 0) this.rxEdge(pin, t); });
    this.reset();
  }

  reset() {
    this.r = { 1: 0xff, 6: 0xf2, 14: 0xffff, 18: 0xff, 20: 0xf800, 28: 3 };
    this.scr = 0; this.ssr = TDRE | TEND; this.tdr = 0xff; this.rdr = 0;
    this.tx = null; this.rx = null; this.line = 1; this.terminal = [];
  }

  /** A character sent: fn(byte, t). */
  onTransmit(fn) { this.listeners.push(fn); }
  event(name) { this.soc.icu.event(EVENTS[`${this.name}_${name}`]); }

  /** A bit's time in the core's cycles. */
  bitCycles() {
    const semr = this.r[7] ?? 0, c = this.soc.system.clocks;
    const base = semr & 8 ? 6 : 32 >> ((semr >>> 6) & 1) >> ((semr >>> 4) & 1);
    return base * 4 ** ((this.r[0] ?? 0) & 3) * (this.r[1] + 1) * (c.ICLK / c.PCLKA);
  }

  get smr() { return this.r[0] ?? 0; }
  get bits() { return this.smr & 0x40 ? 7 : 8; }
  parity(data) { return data.reduce((a, b) => a ^ b, (this.smr >>> 4) & 1); }

  output(signal) { return signal === 'TXD' && (this.scr & TE) && this.clocked ? this.line : null; }

  startTx() {
    if (this.tx || (this.ssr & TDRE) || !(this.scr & TE)) return;
    const data = Array.from({ length: this.bits }, (_, i) => (this.tdr >>> i) & 1);
    const levels = [0, ...data, ...(this.smr & 0x20 ? [this.parity(data)] : []), 1, ...(this.smr & 8 ? [1] : [])];
    this.tx = { byte: this.tdr & ((1 << this.bits) - 1), levels, i: 0, left: this.bitCycles() };
    this.ssr |= TDRE;
    this.drive(0);
    if (this.scr & TIE) this.event('TXI');
  }

  drive(v, t = null) {
    if (this.line === v) return;
    this.line = v;
    if (t !== null) this.soc.eventTime = t;
    this.soc.io.refreshAll();
  }

  tick(cycles, t0) {
    const ps = this.soc.psPerCycle;
    for (let done = 0; this.tx;) {
      const f = this.tx, step = Math.min(f.left, cycles - done);
      done += step;
      f.left -= step;
      if (f.left > 1e-9) break;
      const t = t0 + done * ps;
      if (++f.i < f.levels.length) { f.left = this.bitCycles(); this.drive(f.levels[f.i], t); continue; }
      this.tx = null;
      this.soc.eventTime = t;
      for (const fn of this.listeners) fn(f.byte, t);
      if (this.ssr & TDRE) { this.ssr |= TEND; if (this.scr & TEIE) this.event('TEI'); } else this.startTx();
    }
    const end = t0 + cycles * ps;
    while (this.rx && this.rx.next <= end) this.sample();
    while (this.terminal.length && this.terminal[0].at <= end) this.received(this.terminal.shift().byte, 0);
  }

  next() {
    const ps = this.soc.psPerCycle, at = Math.min(this.rx?.next ?? Infinity, this.terminal[0]?.at ?? Infinity);
    return Math.ceil(Math.min(this.tx ? Math.max(this.tx.left, 1e-9) : Infinity, at === Infinity ? Infinity : Math.max(1, (at - this.soc.ps) / ps)));
  }

  // the receiver

  rxEdge(pin, t) {
    if (this.rx || !(this.scr & RE) || !this.clocked || this.soc.io.pinFor(this.name, 'RXD') !== pin) return;
    const bit = this.bitCycles() * this.soc.psPerCycle;
    this.rx = { bit, start: t, k: 0, got: [], n: this.bits + (this.smr & 0x20 ? 1 : 0), next: t + bit / 2 };
  }

  sample() {
    const r = this.rx, level = this.soc.pinLevel(this.soc.io.pinFor(this.name, 'RXD')) ?? 1;
    if (r.k === 0 && level) { this.rx = null; return; }   // (a glitch, not a start bit)
    if (r.k > r.n) {
      this.rx = null;
      const data = r.got.slice(0, this.bits);
      const wrong = (this.smr & 0x20) && this.parity(data) !== r.got[this.bits];
      this.received(data.reduce((v, b, i) => v | (b << i), 0), (level ? 0 : FER) | (wrong ? PER : 0));
      return;
    }
    if (r.k) r.got.push(level);
    r.k++;
    r.next = r.start + (r.k + 0.5) * r.bit;
  }

  received(byte, error) {
    if (!(this.scr & RE)) return;
    if (this.ssr & RDRF) error = ORER;
    else { this.rdr = byte; if (!error) this.ssr |= RDRF; }
    this.ssr |= error;
    if (this.scr & RIE) this.event(error ? 'ERI' : 'RXI');
  }

  /** A character from a terminal: received a frame's time from now. */
  receive(byte) {
    const last = Math.max(this.terminal.at(-1)?.at ?? 0, this.soc.ps);
    this.terminal.push({ byte: byte & 0xff, at: last + (2 + this.bits + (this.smr & 0x20 ? 1 : 0)) * this.bitCycles() * this.soc.psPerCycle });
    this.soc.cpu.due = 0;   // (its next event asked again)
  }

  read(off, peek) {
    if (off === 2) return this.scr;
    if (off === 3) return this.tdr;
    if (off === 4) return this.ssr;
    if (off === 5) { if (!peek) this.ssr &= ~RDRF; return this.rdr; }
    return this.r[off] ?? 0;
  }

  write(off, v) {
    if (off === 2) {
      const was = this.scr;
      this.scr = v;
      if (v & 3) this.soc.say(`${this.name}'s external clock (SCR's CKE) is not modelled`, `cke-${this.name}`);
      if ((was ^ v) & TE) { if (!(v & TE)) { this.tx = null; this.line = 1; this.ssr |= TDRE | TEND; } this.soc.io.refreshAll(); }
      if (!(v & RE)) this.rx = null;
      if ((v & TE) && (v & TIE) && !(was & TIE) && (this.ssr & TDRE)) this.event('TXI');
      if ((v & TEIE) && !(was & TEIE) && (this.ssr & TEND) && (v & TE)) this.event('TEI');
    } else if (off === 3) {
      if (!(this.scr & TE)) { this.soc.say(`${this.name}: TDR written with the transmitter off (SCR's TE): the character is lost`, `txoff-${this.name}`); return; }
      this.tdr = v;
      this.ssr &= ~(TDRE | TEND);
      this.startTx();
    } else if (off === 4) this.ssr &= v | ~(RDRF | ORER | FER | PER);   // (cleared by 0)
    else if (off !== 5) {
      if (off === 0 && (v & 0x80)) this.soc.say(`${this.name}'s clock synchronous mode (SMR's CM) is not modelled`, `cm-${this.name}`);
      if (off === 20 && (v & 1)) this.soc.say(`${this.name}'s FIFOs (FCR's FM) are not modelled`, `fifo-${this.name}`);
      this.r[off] = v;
    }
  }
}
