// silinx-cortexm - the RA4M1's interrupt controller unit (#10124): IELSRn links an event (its number in IELS) to the
// NVIC's interrupt n; the event sets its IR, the interrupt's line until the program clears it: the manual's (R01UH0887) section 13. An event
// held (an SCI's TEI and ERI, while their flags are 1) sets IR again when it is cleared; an SCI's TXI or RXI that comes while
// IR is 1 is kept, one, and sets it once it is cleared (28.10.1).
// Not modelled: the pins' interrupts (IRQCRi), the NMI, the DTC's and DMAC's activation.
import { Block } from './ra4m1-periph.js';
import { LINKS } from './ra4m1-maps.js';

const IR = 1 << 16;

export class Icu extends Block {
  constructor(soc) {
    super(soc, { name: 'ICU', base: 0x40006000 }, Object.fromEntries(Array.from({ length: LINKS }, (_, n) => [0x300 + 4 * n, 4])), 0x400);
    this.links = new Uint32Array(LINKS);
    this.held = new Set();
    this.kept = new Set();
  }

  reset() { this.links.fill(0); this.held.clear(); this.kept.clear(); for (let n = 0; n < LINKS; n++) this.soc.cpu.exceptions.setLevel(n, false); }

  /** Event `number` happened: each interrupt linked to it asked; keep: kept when its IR is 1 still. */
  event(number, keep = false) {
    for (let n = 0; n < LINKS; n++) {
      if ((this.links[n] & 0xff) !== number) continue;
      if (keep && (this.links[n] & IR)) this.kept.add(number);
      this.links[n] |= IR;
      this.soc.cpu.exceptions.setLevel(n, true);
    }
  }

  /** Event `number` held from now on, or no more. */
  hold(number, on) {
    if (on === this.held.has(number)) return;
    if (on) { this.held.add(number); this.event(number); } else this.held.delete(number);
  }

  /** A kept request discarded (its enable bit cleared). */
  discard(number) { this.kept.delete(number); }

  read(off) { return this.links[(off - 0x300) >> 2]; }

  write(off, v) {
    const n = (off - 0x300) >> 2;
    if (v & (1 << 24)) this.soc.say(`IELSR${n}'s DTCE is set: the DTC is not modelled`, 'dtce');
    this.links[n] = ((v & 0xff) | (this.links[n] & v & IR)) >>> 0;   // (IR: cleared by 0, never set by the program)
    if (this.links[n] & IR) return;
    this.soc.cpu.exceptions.setLevel(n, false);
    const event = v & 0xff;
    if (this.held.has(event) || this.kept.delete(event)) this.event(event);
  }
}
