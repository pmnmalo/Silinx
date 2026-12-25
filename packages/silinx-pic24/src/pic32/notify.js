// silinx-pic24 - the PIC32MX's change notification (#5506, DS61120D 12.3.9): CN0 to CN21, each a pin whose level is compared
// with the one that the program's last read of its PORT saw; while one that CNEN enables, an input, differs, with CNCON's ON,
// the request CN is held. Reading the PORT ends it: a flag cleared before is set again.
//
// The manual asks for the read before the flag's clear, and does not say what else happens: held is what that order implies.
// The pull-ups (CNPUE) are the ports'.

import { CN_PINS } from './ports.js';

const CNCON = 0x861c0, CNEN = 0x861d0, ON = 0x8000;

export class ChangeNotification {
  constructor(mcu) {
    const { sfrs, ports, interrupts } = mcu, again = () => interrupts.update();
    this.ports = ports;
    this.seen = 0;   // the levels last read, by CN's numbers
    this.con = sfrs.define('CNCON', CNCON, { bits: 0xa000, written: again });
    this.enabled = sfrs.define('CNEN', CNEN, { bits: 0x3fffff, written: again });
    interrupts.hold('CN', () => this.mismatch() !== 0);
    ports.onLevel((name) => { if (CN_PINS.includes(name)) again(); });
    ports.onRead((port, value) => {
      CN_PINS.forEach((pin, i) => { if (pin[1] === port) this.seen = (this.seen & ~(1 << i)) | (((value >> +pin.slice(2)) & 1) << i); });
      again();
    });
  }

  reset() { this.seen = 0; }

  /** The inputs that differ from what was read, by CN's numbers. */
  mismatch() {
    if (!(this.con.value & ON)) return 0;
    let m = 0;
    for (let e = this.enabled.value; e; e &= e - 1) {
      const i = 31 - Math.clz32(e & -e), pin = CN_PINS[i];
      if (this.ports.isInput(pin) && this.ports.digital(pin) !== ((this.seen >> i) & 1)) m |= 1 << i;
    }
    return m;
  }
}
