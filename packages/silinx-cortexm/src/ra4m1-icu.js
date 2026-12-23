// silinx-cortexm - the RA4M1's interrupt controller unit (#10124): IELSRn links an event (its number in IELS) to the
// NVIC's interrupt n; the event sets its IR, the interrupt's line until the program clears it.
// Not modelled: the pins' interrupts (IRQCRi), the NMI, the DTC's and DMAC's activation.
import { Block } from './ra4m1-periph.js';
import { LINKS } from './ra4m1-maps.js';

const IR = 1 << 16;

export class Icu extends Block {
  constructor(soc) {
    super(soc, { name: 'ICU', base: 0x40006000 }, Object.fromEntries(Array.from({ length: LINKS }, (_, n) => [0x300 + 4 * n, 4])), 0x400);
    this.links = new Uint32Array(LINKS);
  }

  reset() { this.links.fill(0); for (let n = 0; n < LINKS; n++) this.soc.cpu.exceptions.setLevel(n, false); }

  /** Event `number` happened: each interrupt linked to it asked. */
  event(number) {
    for (let n = 0; n < LINKS; n++) {
      if ((this.links[n] & 0xff) !== number) continue;
      this.links[n] |= IR;
      this.soc.cpu.exceptions.setLevel(n, true);
    }
  }

  read(off) { return this.links[(off - 0x300) >> 2]; }

  write(off, v) {
    const n = (off - 0x300) >> 2;
    if (v & (1 << 24)) this.soc.say(`IELSR${n}'s DTCE is set: the DTC is not modelled`, 'dtce');
    this.links[n] = ((v & 0xff) | (this.links[n] & v & IR)) >>> 0;   // (IR: cleared by 0, never set by the program)
    if (!(this.links[n] & IR)) this.soc.cpu.exceptions.setLevel(n, false);
  }
}
