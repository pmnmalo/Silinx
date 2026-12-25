// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A Zynq's device configuration (DEVCFG, 0xF8007000) and its PL, simulated for tests (#4692): the registers as UG585 v1.15 gives them
// (their reset values, INT_STS's flags cleared by a 1), a DMA command started by its last register, the words it takes from the
// memory handed to the PL. The PL is cleared while PROG_B is low, INIT high once it is released; DONE when the words
// received have the start-up command after the sync word (UG470). It throws where the manual forbids: the DMA with the PCAP
// not chosen, a source not 64-byte aligned or past its 4 KB, a destination other than the PCAP, INIT low, a loopback.
const T1 = (h) => (h >>> 29 === 1 && ((h >>> 27) & 3) === 2 ? { reg: (h >>> 13) & 0x3fff, n: h & 0x7ff } : null);

/** `read(addr)`: a word of the memory the DMA reads; `fail`: 'init' (INIT never high), 'done' (DONE never), 'dma' (a DMA never
 *  done), or a number, INT_STS's error bits set by the first DMA; `onDone()` when DONE rises, `onDma()` at each command. */
export class SimDevcfg {
  constructor({ read, fail = null, onDone = () => {}, onDma = () => {} }) {
    Object.assign(this, { read, fail, onDone, onDma, words: [], commands: 0, writes: [], done: false, init: true });
    this.regs = new Map([[0x000, 0x0C006000], [0x080, 0x00800010], [0x00C, 0]]);   // (the loopback left on, for the stage to clear)
  }
  get(off) {
    if (off === 0x014) return (0x40000820 & ~0x10) | (this.init && this.fail !== 'init' ? 0x10 : 0);
    return (this.regs.get(off) ?? 0) >>> 0;
  }
  flag(bits) { this.regs.set(0x00C, (this.get(0x00C) | bits) >>> 0); }
  set(off, v) {
    this.writes.push([off, v >>> 0, this.get(off)]);
    if (off === 0x00C) { this.regs.set(off, (this.get(off) & ~v) >>> 0); return; }
    this.regs.set(off, v >>> 0);
    if (off === 0x000) {
      const up = !!(v & 0x40000000);
      if (!up) { this.words = []; this.done = false; }
      this.init = up;
    }
    if (off === 0x024) this.dma();
  }
  dma() {
    const [src, dst, n, m] = [0x018, 0x01C, 0x020, 0x024].map((r) => this.get(r)), no = (why) => { throw new Error(`simulated DEVCFG: ${why}`); };
    if ((this.get(0) & 0x0C000000) !== 0x0C000000) no('the PCAP not chosen');
    if (this.get(0x080) & 0x10) no('the PCAP looped back');
    if (!this.get(0x014) || !this.init) no('the PL not initialised');
    if (src & 63 || (src & 4095) + 4 * n > 4096) no(`a DMA of ${n} words from 0x${src.toString(16)}`);
    if (dst !== 0xFFFFFFFF || n !== m || !n) no('a DMA not to the PCAP, or of two lengths');
    this.commands++;
    this.onDma();
    if (typeof this.fail === 'number') this.flag(this.fail);
    for (let i = 0; i < n; i++) this.words.push(this.read(src + 4 * i));
    if (this.fail !== 'dma') this.flag(0x2000);
    if (!this.done && this.fail !== 'done' && this.started()) { this.done = true; this.flag(0x4); this.onDone(); }
  }
  // (the packets received: CMD's START, 5)
  started() {
    let k = this.words.indexOf(0xAA995566) + 1;
    if (!k) return false;
    for (; k < this.words.length;) {
      const h = this.words[k++], t = T1(h);
      if (t?.reg === 4 && this.words[k] === 5) return true;
      k += t ? t.n : h >>> 29 === 2 ? h & 0x7ffffff : 0;
    }
    return false;
  }
}
