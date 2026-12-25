// silinx-pic24/dspic - the dsPIC33EP512MU810's SPI modules, SPI1 to SPI4 (#5506, DS70616G section 18), in master mode: the PIC24's words and
// waveforms (spi.js) behind this family's registers: SPIxSTAT (SPIEN, SPIROV, SPITBF, SPIRBF), SPIxCON1 (MODE16, SMP, CKE, CKP, MSTEN and the
// two prescalers: Fsck = Fp over PPRE's 64, 16, 4 or 1 and SPRE's 8 to 1), one SPIxBUF. A word written while one shifts waits in the transmit
// buffer (SPITBF), one more is lost and said; the transfer's interrupt at each word's end, the error's when a received word finds the buffer full (SPIROV), none received from then on until the program clears it.
//
// Not modelled: the slave mode, the framed modes and the enhanced buffer (SPIBEN: one word deep), all said; DISSCK and DISSDO.

import { Spi } from '../spi.js';

const STAT = 0x0, CON1 = 0x2, CON2 = 0x4, BUF = 0x8;
const SPIEN = 0x8000, MSTEN = 0x0020, FRMEN = 0x8000, SPIBEN = 0x0001, SPIROV = 0x0040, SPITBF = 0x0002, SPIRBF = 0x0001;
// (tx: the transfer's interrupt; gen: the error's)
const SPIS = [{ n: 1, base: 0x0240, tx: 10, gen: 9 }, { n: 2, base: 0x0260, tx: 33, gen: 32 }, { n: 3, base: 0x02a0, tx: 91, gen: 90 }, { n: 4, base: 0x02c0, tx: 123, gen: 122 }];

class DspSpi extends Spi {
  constructor(mcu, unit, { set, sdi }) {
    super(mcu, unit, { sdi, out: (sig, level, t) => {
      if (level !== undefined && t > mcu.time) return mcu.schedule(t, () => set(sig, level));
      set(sig, level);
      return undefined;
    } });
  }

  setUp(mcu, base) {
    this.waiting = null;   // the word in the transmit buffer
    mcu.register(base + STAT, { reset: 0, mask: 0xa05c, read: () => this.status(), write: (v, old) => {
      // (SPIROV: cleared by the program, never set)
      if (v & SPIROV && !(old & SPIROV)) mcu.set(base + STAT, v & ~SPIROV);
      if (!(v & SPIEN) && old & SPIEN) this.stop();
      this.enabled();
    } });
    mcu.register(base + CON1, { reset: 0, mask: 0x1fff, write: () => this.enabled() });
    mcu.register(base + CON2, { reset: 0, mask: 0xe003, write: (v) => {
      if (v & FRMEN) mcu.cpu.say('warning', `${this.name}: the framed modes (SPIxCON2's FRMEN) are not emulated: no frame pulse`, `${this.name}-frame`);
      if (v & SPIBEN) mcu.cpu.say('warning', `${this.name}: the enhanced buffer (SPIxCON2's SPIBEN) is not emulated: one word deep`, `${this.name}-spiben`);
    } });
    mcu.register(base + BUF, { reset: 0, read: () => this.read(0), write: (v) => this.write(v) });
  }

  // SPIEN or SPIxCON1 written: the pins, the slave mode said
  enabled() {
    if (this.con & SPIEN && !(this.con & MSTEN)) this.mcu.cpu.say('warning', `${this.name}: the slave mode (SPIxCON1's MSTEN 0) is not emulated: it shifts nothing`, `${this.name}-slave`);
    this.rest();
  }

  /** The control bits as the PIC24's SPIxCON1L has them: the same but SPIEN, SPIxSTAT's here. */
  get con() { return (this.mcu.get(this.base + STAT) & SPIEN) | (this.mcu.get(this.base + CON1) & 0x0760); }
  /** The clock's frequency: Fp over both prescalers. */
  get sck() { const c = this.mcu.get(this.base + CON1); return this.mcu.fpb / (64 >> (2 * (c & 3)) || 1) / (8 - ((c >> 2) & 7)); }

  status() {
    return (this.mcu.get(this.base + STAT) & ~(SPITBF | SPIRBF)) | (this.waiting != null ? SPITBF : 0) | (this.full ? SPIRBF : 0);
  }

  // (no word is received until the program clears SPIROV: DS70569 18.3.6)
  get deaf() { return (this.mcu.get(this.base + STAT) & SPIROV) !== 0; }

  write(v) {
    if (!this.busy) { super.write(v, 0); return; }
    if (this.waiting != null) { this.mcu.cpu.say('warning', `${this.name}: SPIxBUF written while its transmit buffer is full (SPITBF): the word is lost`, `${this.name}-tbf`); return; }
    this.waiting = v;
  }

  received(lost) {
    const cpu = this.mcu.cpu, next = this.waiting;
    if (lost && !this.deaf) { this.mcu.set(this.base + STAT, this.mcu.get(this.base + STAT) | SPIROV); cpu.raise(this.irq.gen); }
    cpu.raise(this.irq.tx);
    this.waiting = null;
    if (next != null) super.write(next, 0);
  }

  stop() { super.stop(); this.waiting = null; }
}

/** SPI1 to SPI4; pins(n): SPIn's pins, { set(signal, level) ('SCK', 'SDO'; undefined: not driven), sdi() -> SDI's level }. */
export function createDspSpis(mcu, pins) { return SPIS.map((s) => new DspSpi(mcu, s, pins(s.n))); }
