// silinx-cortexm - the RP2350's SPIs, Arm's PL022 in master mode (#9095, phase 2a; the RP2350 datasheet's 12.3, the
// PL022 TRM, the Pico SDK's hardware/regs/spi.h): SSPCR0 (DSS: 4 to 16 bits, FRF, SPO, SPH, SCR), SSPCR1 (SSE, MS, LBM,
// SOD), SSPDR, SSPSR (TFE, TNF, RNE, RFF, BSY), SSPCPSR, SSPIMSC, SSPRIS, SSPMIS, SSPICR, SSPDMACR. A frame written to
// SSPDR waits in the transmit FIFO (8 deep) and leaves, once the SPI is enabled, as SCK's cycles at clk_peri / (CPSDVSR
// × (1 + SCR)) and TX's bits (MSB first), SPH 0 putting each bit out half a cycle before its sampling (leading) edge, SPH
// 1 on the leading edge for the trailing one; RX is read at each sampling edge, the frame put in the receive FIFO (8
// deep; a full one: the overrun, RORRIS, the frame lost) at its end; frames follow each other with no gap. A master
// drives SCK (at rest at SPO), TX (its last bit) and CSn (low from a frame's start to half a cycle after the last
// frame's end; not pulsed high between frames as the PL022 does with SPH 0) on its pins whether it is enabled
// or not, as the PL022's output enables follow MS alone (the Pico SDK disables it while it sets its format). The
// interrupts: TXRIS while the transmit FIFO is half empty or less, RXRIS while the receive FIFO is half full or more,
// RORRIS; RTRIS (the receive timeout) is not raised.
//
// Its DMA requests (SSPDMACR): TX while the transmit FIFO is not full, RX while the receive FIFO is not empty (the DMA's
// DREQs, rp2350-dma.js, asked again at each change).
//
// Not modelled, said once: the slave mode (MS), the TI and National Microwire formats (FRF), the loopback (LBM).
import { Peripheral } from './rp2350-periph.js';

const TFE = 1, TNF = 2, RNE = 4, RFF = 8, BSY = 0x10;
const RORIM = 1, RTIM = 2, RXIM = 4, TXIM = 8;
const SPO = 0x40, SPH = 0x80, LBM = 1, SSE = 2, MS = 4;
const DEPTH = 8;
const IDS = { 0xfe0: 0x22, 0xfe4: 0x10, 0xfe8: 0x34, 0xfec: 0x00, 0xff0: 0x0d, 0xff4: 0xf0, 0xff8: 0x05, 0xffc: 0xb1 };

/** The SPI (0 or 1) and signal (RX, CSn, SCK, TX) of GPIO n's SPI function (FUNCSEL 1: GP0-7 SPI0, 8-15 SPI1…). */
export const spiSignal = (n) => ({ spi: (n >>> 3) & 1, signal: ['RX', 'CSn', 'SCK', 'TX'][n & 3] });

export class Spi extends Peripheral {
  /** index: 0 or 1 (SPI0 at 0x40080000, IRQ 31; SPI1 at 0x40088000, IRQ 32). */
  constructor(soc, index) {
    super(soc, `SPI${index}`, 0x40080000 + 0x8000 * index, { irq: 31 + index, block: `SPI${index}` });
    this.index = index;
    this.reset();
  }

  reset() {
    this.cr0 = 0; this.cr1 = 0; this.cpsr = 0; this.imsc = 0; this.ror = 0; this.dmacr = 0;
    this.txq = [];          // the transmit FIFO
    this.rxq = [];          // the receive FIFO
    this.frame = null;      // the frame being shifted: { edges: [{ at, … }], k, done (clk_sys cycles since its start), in }
    this.tail = null;       // CSn's half cycle after the last frame: { left (clk_sys cycles) }
    this.sck = null;        // SCK's level while a frame is shifted
    this.tx = 0;            // TX's level: the last bit out
    this.update();
  }

  get master() { return (this.cr1 & MS) === 0; }
  get on() { return (this.cr1 & SSE) !== 0; }
  get bits() { return (this.cr0 & 0xf) + 1; }

  /** SCK's half cycle in clk_sys cycles, 0 with no clock (CPSDVSR 0, clk_peri off). */
  halfCycles() {
    const c = this.soc.clocks;
    return this.cpsr && c.peri ? (this.cpsr * (1 + (this.cr0 >>> 8)) / 2) * (c.sys / c.peri) : 0;
  }

  /** What it drives on its pins: a master's SCK, TX and CSn, else nothing. */
  output(signal) {
    if (!this.master) return null;
    if (signal === 'SCK') return this.sck ?? ((this.cr0 & SPO) ? 1 : 0);
    if (signal === 'TX') return this.tx;
    if (signal === 'CSn') return this.frame || this.tail ? 0 : 1;
    return null;
  }

  // a frame's SCK and TX changes and its sampling edges, in clk_sys cycles from its start
  start() {
    if (this.frame || !this.txq.length || !this.on || !this.master) return;
    const h = this.halfCycles();
    if (!h) { this.soc.say(`${this.name}: a frame written with no clock (SSPCPSR's CPSDVSR, clk_peri): it is not sent`, `noclock-${this.name}`); this.txq.length = 0; this.update(); return; }
    const n = this.bits, word = this.txq.shift(), cpol = (this.cr0 & SPO) ? 1 : 0, cpha = (this.cr0 & SPH) !== 0;
    const bit = (i) => (word >>> (n - 1 - i)) & 1, edges = [];
    if (!cpha) this.tx = bit(0);
    for (let i = 0; i < n; i++) {
      edges.push({ at: (2 * i + 1) * h, sck: 1 - cpol, ...(cpha ? { tx: bit(i) } : { sample: i }) });
      edges.push({ at: (2 * i + 2) * h, sck: cpol, ...(cpha ? { sample: i } : i + 1 < n ? { tx: bit(i + 1) } : {}) });
    }
    this.frame = { edges, k: 0, done: 0, n, in: 0 };
    this.tail = null;
    this.soc.outputsChanged();
    this.update();
  }

  /** The shifter advanced `cycles` of clk_sys from t0 (ps). */
  tick(cycles, t0) {
    let done = 0;
    const ps = this.soc.psPerCycle;
    if (this.tail) {
      const step = Math.min(this.tail.left, cycles);
      done = step;
      this.tail.left -= step;
      if (this.tail.left <= 1e-9) { this.tail = null; this.soc.outputsChanged(t0 + done * ps); }
    }
    while (this.frame && done < cycles) {
      const f = this.frame, e = f.edges[f.k], step = Math.min(e.at - f.done, cycles - done);
      done += step;
      f.done += step;
      if (e.at - f.done > 1e-9) break;
      f.k++;
      const t = t0 + done * ps;
      if (e.sample != null && this.soc.functionLevel('SPI', this.index, 'RX') === 1) f.in |= 1 << (f.n - 1 - e.sample);
      if (e.tx != null) this.tx = e.tx;
      this.sck = e.sck;
      this.soc.outputsChanged(t);
      if (f.k === f.edges.length) this.finish(t);
    }
  }

  // the frame's end: its word to the receive FIFO, the next frame from the transmit FIFO
  finish(t) {
    const f = this.frame;
    this.frame = null;
    this.sck = null;
    if (this.rxq.length >= DEPTH) this.ror = 1; else this.rxq.push(f.in);
    this.soc.eventTime = t;
    if (this.txq.length) this.start(); else { this.tail = { left: f.edges[0].at }; this.soc.outputsChanged(t); }
    this.update();
  }

  next() {
    const f = this.frame;
    return f ? Math.max(1, Math.ceil(f.edges[f.k].at - f.done)) : this.tail ? Math.max(1, Math.ceil(this.tail.left)) : Infinity;
  }

  get ris() {
    return (this.ror ? RORIM : 0) | (this.rxq.length >= DEPTH / 2 ? RXIM : 0) | (this.txq.length <= DEPTH / 2 ? TXIM : 0);
  }

  update() { this.interrupt((this.ris & this.imsc) !== 0); this.soc.dma?.service(); }

  read(off, peek) {
    switch (off) {
      case 0x00: return this.cr0;
      case 0x04: return this.cr1;
      case 0x08: {
        if (!this.rxq.length) return 0;
        if (peek) return this.rxq[0];
        const v = this.rxq.shift();
        this.update();
        return v;
      }
      case 0x0c: return (this.txq.length ? 0 : TFE) | (this.txq.length < DEPTH ? TNF : 0) | (this.rxq.length ? RNE : 0)
        | (this.rxq.length >= DEPTH ? RFF : 0) | (this.frame || (this.txq.length && this.on) ? BSY : 0);
      case 0x10: return this.cpsr;
      case 0x14: return this.imsc;
      case 0x18: return this.ris;
      case 0x1c: return this.ris & this.imsc;
      case 0x24: return this.dmacr;
      default: return IDS[off] ?? 0;
    }
  }

  write(off, value) {
    switch (off) {
      case 0x00: {
        const was = this.cr0;
        this.cr0 = value & 0xffff;
        if ((this.cr0 >>> 4) & 3) this.soc.say(`${this.name}: the TI and National Microwire frame formats (SSPCR0's FRF) are not modelled: Motorola's is shifted`, `frf-${this.name}`);
        if ((was ^ this.cr0) & SPO) this.soc.outputsChanged();
        break;
      }
      case 0x04: {
        const was = this.cr1;
        this.cr1 = value & 0xf;
        if (this.cr1 & MS) this.soc.say(`${this.name}: the slave mode (SSPCR1's MS) is not modelled: it drives and shifts nothing`, `slave-${this.name}`);
        if (this.cr1 & LBM) this.soc.say(`${this.name}: the loopback (SSPCR1's LBM) is not modelled`, `lbm-${this.name}`);
        if ((was ^ this.cr1) & MS) this.soc.outputsChanged();
        // (disabled: the frame being shifted ends, the FIFOs kept, as the PL022's)
        if (!this.on && (this.frame || this.tail)) { this.frame = null; this.tail = null; this.sck = null; this.soc.outputsChanged(); }
        this.start();
        break;
      }
      case 0x08:
        if (this.txq.length >= DEPTH) { this.soc.say(`${this.name}: SSPDR written with the transmit FIFO full: the frame is lost`, `txfull-${this.name}`); break; }
        this.txq.push(value & ((1 << this.bits) - 1));
        this.start();
        break;
      case 0x10: this.cpsr = value & 0xfe; break;
      case 0x14: this.imsc = value & 0xf; break;
      case 0x20: if (value & RORIM) this.ror = 0; break;
      case 0x24: this.dmacr = value & 3; break;   // (its DREQs, rp2350-dma.js)
      default: break;
    }
    this.update();
  }
}
