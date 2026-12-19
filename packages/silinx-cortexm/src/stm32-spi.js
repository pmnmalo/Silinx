// silinx-cortexm - the STM32's SPI in master mode (#9039, phase 1; RM0008 25.3, RM0368 20.3): CR1 (CPHA, CPOL, MSTR,
// BR, SPE, LSBFIRST, SSI, SSM, DFF), CR2 (SSOE, ERRIE, RXNEIE, TXEIE), SR (RXNE, TXE, OVR, MODF, BSY), DR. A frame
// written to DR waits in the TX buffer (TXE clear) until the shift register is free, then leaves as SCK's 8 or 16 cycles
// at PCLK / 2^(BR+1) and MOSI's bits (MSB first, or LSB first), CPHA 0 putting each bit out half a cycle before its
// sampling (leading) edge, CPHA 1 on the leading edge for the trailing one; MISO is read at each sampling edge, the frame
// given to DR at its end (RXNE; OVR when the last was not read, the new one lost). Frames written while one is shifted
// follow it with no gap. NSS: with SSM its level is SSI's, else the NSS pin's (low: another master, MODF, which clears
// SPE and MSTR); SSOE drives the NSS pin low while the SPI is an enabled master. SCK and MOSI are driven while SPE and
// MSTR are set (SCK at rest at CPOL, MOSI its last bit), released otherwise. The interrupt: TXE·TXEIE, RXNE·RXNEIE,
// (OVR or MODF)·ERRIE.
//
// Not modelled, said once: the slave mode (SPE with MSTR clear), the CRC, the bidirectional and receive-only modes,
// I²S, DMA.
import { Peripheral } from './stm32-periph.js';

const RXNE = 1, TXE = 2, MODF = 0x20, OVR = 0x40, BSY = 0x80;
const CPHA = 1, CPOL = 2, MSTR = 4, SPE = 0x40, LSBFIRST = 0x80, SSI = 0x100, SSM = 0x200, RXONLY = 0x400, DFF = 0x800,
  CRCEN = 0x2000, BIDIMODE = 0x8000;
const SSOE = 4, ERRIE = 0x20, RXNEIE = 0x40, TXEIE = 0x80;

export class Spi extends Peripheral {
  constructor(soc, spec) {
    super(soc, spec);
    this.apb = spec.name === 'SPI1' || spec.name === 'SPI4' ? 'pclk2' : 'pclk1';
    soc.onLevel((pin, level) => this.nssEdge(pin, level));
    this.reset();
  }

  reset() {
    this.cr1 = 0; this.cr2 = 0; this.sr = TXE; this.crcpr = 7;
    this.rx = 0;            // the last frame received (DR's read)
    this.tdr = null;        // the frame waiting in the TX buffer
    this.frame = null;      // the frame being shifted: { edges: [{ at, … }], k, done (HCLK cycles since its start), in }
    this.sck = null;        // SCK's and MOSI's levels while driven
    this.mosi = 0;
    this.ovrRead = false;   // OVR's clearing: DR read, then SR
    this.modfRead = false;  // MODF's: SR read, then CR1 written
    this.update();
  }

  get master() { return (this.cr1 & (SPE | MSTR)) === (SPE | MSTR); }

  /** SCK's half cycle in HCLK cycles. */
  halfCycles() {
    const c = this.soc.rcc.clocks;
    return (1 << ((this.cr1 >>> 3) & 7)) * (c.hclk / c[this.apb]);
  }

  /** What it drives on its pins: SCK, MOSI and (SSOE) NSS while an enabled master, else nothing. */
  output(signal) {
    if (!this.master) return null;
    if (signal === 'SCK') return this.sck ?? ((this.cr1 & CPOL) ? 1 : 0);
    if (signal === 'MOSI') return this.mosi;
    if (signal === 'NSS') return (this.cr2 & SSOE) ? 0 : null;
    return null;
  }

  // NSS's level as the master sees it: SSI's with SSM, else its pin's (a floating one high: not another master's)
  nss() {
    if (this.cr1 & SSM) return (this.cr1 & SSI) ? 1 : 0;
    if (this.cr2 & SSOE) return 1;
    return this.soc.functionLevel(this.name, 'NSS') === 0 ? 0 : 1;
  }

  checkModf() {
    if (!this.master || this.nss() !== 0) return;
    this.soc.say(`${this.name}: a master whose NSS is low (CR1's SSM and SSI, or its NSS pin): a mode fault (MODF), SPE and MSTR cleared`, `modf-${this.name}`);
    this.sr |= MODF;
    this.modfRead = false;
    this.cr1 &= ~(SPE | MSTR);
    this.stop();
  }

  nssEdge(pin, level) {
    if (level !== 0 || !this.master || (this.cr1 & SSM) || (this.cr2 & SSOE)) return;
    if (this.soc.functionPins(this.name, 'NSS').includes(pin)) this.checkModf();
  }

  // a frame's SCK and MOSI changes and its sampling edges, in HCLK cycles from its start
  start() {
    if (this.frame || this.tdr === null || !this.master) return;
    const n = (this.cr1 & DFF) ? 16 : 8, h = this.halfCycles(), lsb = (this.cr1 & LSBFIRST) !== 0;
    const cpol = (this.cr1 & CPOL) ? 1 : 0, cpha = (this.cr1 & CPHA) !== 0, word = this.tdr;
    const bit = (i) => (word >>> (lsb ? i : n - 1 - i)) & 1, edges = [];
    if (!cpha) this.mosi = bit(0);
    for (let i = 0; i < n; i++) {
      edges.push({ at: (2 * i + 1) * h, sck: 1 - cpol, ...(cpha ? { mosi: bit(i) } : { sample: i }) });
      edges.push({ at: (2 * i + 2) * h, sck: cpol, ...(cpha ? { sample: i } : i + 1 < n ? { mosi: bit(i + 1) } : {}) });
    }
    this.frame = { edges, k: 0, done: 0, n, lsb, in: 0 };
    this.tdr = null;
    this.sr = (this.sr | TXE | BSY);
    this.soc.outputsChanged();
    this.update();
  }

  stop() {
    this.frame = null; this.tdr = null; this.sck = null;
    this.sr = (this.sr | TXE) & ~BSY;
    this.soc.outputsChanged();
    this.update();
  }

  /** The shifter advanced `cycles` of HCLK. */
  tick(cycles, t0) {
    let done = 0;
    const ps = this.soc.psPerCycle;
    while (this.frame && done < cycles) {
      const f = this.frame, e = f.edges[f.k], step = Math.min(e.at - f.done, cycles - done);
      done += step;
      f.done += step;
      if (e.at - f.done > 1e-9) break;
      f.k++;
      const t = t0 + done * ps;
      if (e.sample != null && this.soc.functionLevel(this.name, 'MISO') === 1) f.in |= 1 << (f.lsb ? e.sample : f.n - 1 - e.sample);
      if (e.mosi != null) this.mosi = e.mosi;
      this.sck = e.sck;
      this.soc.outputsChanged(t);
      if (f.k === f.edges.length) this.finish(t);
    }
  }

  // the frame's end: its word to DR, the next frame from the TX buffer
  finish(t) {
    const f = this.frame;
    this.frame = null;
    if (this.sr & RXNE) this.sr |= OVR;
    else { this.rx = f.in; this.sr |= RXNE; }
    this.sr &= ~BSY;
    if (this.tdr !== null) { this.soc.eventTime = t; this.start(); }
    this.update();
  }

  next() {
    const f = this.frame;
    return f ? Math.max(1, Math.ceil(f.edges[f.k].at - f.done)) : Infinity;
  }

  update() {
    const s = this.sr, c = this.cr2;
    this.interrupt(((s & TXE) && (c & TXEIE)) || ((s & RXNE) && (c & RXNEIE)) || ((s & (OVR | MODF)) && (c & ERRIE)));
  }

  read(off, peek) {
    switch (off) {
      case 0x00: return this.cr1;
      case 0x04: return this.cr2;
      case 0x08:
        if (!peek) {
          if (this.ovrRead) { this.sr &= ~OVR; this.ovrRead = false; this.update(); }
          if (this.sr & MODF) this.modfRead = true;
        }
        return this.sr;
      case 0x0c:
        if (!peek) { this.sr &= ~RXNE; if (this.sr & OVR) this.ovrRead = true; this.update(); }
        return this.rx;
      case 0x10: return this.crcpr;
      case 0x20: return 2;   // (I2SPR's reset value)
      default: return 0;
    }
  }

  write(off, value) {
    switch (off) {
      case 0x00: {
        if (this.modfRead && (this.sr & MODF)) { this.sr &= ~MODF; this.modfRead = false; }
        const was = this.cr1;
        this.cr1 = value & 0xffff;
        this.unmodelled();
        if (!this.master) { if (this.frame || this.tdr !== null || ((was ^ this.cr1) & (SPE | MSTR))) this.stop(); } else {
          if ((was ^ this.cr1) & (SPE | MSTR | CPOL)) this.soc.outputsChanged();
          this.checkModf();
          this.start();
        }
        break;
      }
      case 0x04: {
        const was = this.cr2;
        this.cr2 = value & 0xf7;
        if ((was ^ this.cr2) & SSOE) this.soc.outputsChanged();
        if (value & 3) this.soc.say(`${this.name}: its DMA requests (CR2's TXDMAEN, RXDMAEN) are not modelled`, `dma-${this.name}`);
        break;
      }
      case 0x08: this.sr &= value | ~0x10; break;   // (CRCERR cleared by writing 0)
      case 0x0c:
        if (!(this.cr1 & SPE)) this.soc.say(`${this.name}: DR written with the SPI off (CR1's SPE): the frame is lost`, `off-${this.name}`);
        else if (!(this.cr1 & MSTR)) this.unmodelled();
        else { this.tdr = value & ((this.cr1 & DFF) ? 0xffff : 0xff); this.sr &= ~TXE; this.start(); }
        break;
      case 0x10: this.crcpr = value & 0xffff; break;
      case 0x1c:
        if (value & 0x800) this.soc.say(`${this.name}: the I²S mode (I2SCFGR's I2SMOD) is not modelled`, `i2s-${this.name}`);
        break;
      default: break;
    }
    this.update();
  }

  // what it does not model, said once
  unmodelled() {
    const c = this.cr1;
    if ((c & SPE) && !(c & MSTR)) this.soc.say(`${this.name}: the slave mode (SPE with MSTR clear) is not modelled: it shifts nothing`, `slave-${this.name}`);
    if (c & CRCEN) this.soc.say(`${this.name}: the CRC (CR1's CRCEN) is not modelled`, `crc-${this.name}`);
    if (c & (BIDIMODE | RXONLY)) this.soc.say(`${this.name}: the bidirectional and receive-only modes (CR1's BIDIMODE, RXONLY) are not modelled`, `bidi-${this.name}`);
  }
}
