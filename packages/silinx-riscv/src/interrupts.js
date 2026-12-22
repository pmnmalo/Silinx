// silinx-riscv - where a hart's interrupts come from (#9232). The core asks its controller one thing, `next`: the code
// (mcause's, 1 or more) of the interrupt to take when interrupts are enabled, 0 for none; a WFI ends when it is not 0,
// enabled or not. The standard's is here: mie and mip, the software, timer and external lines (a CLINT's, a PLIC's: the
// Privileged Architecture's machine interrupts). A chip with its own (the ESP32-C3's interrupt matrix) gives an object
// with its own `next`, and claim(code), called when the core takes an interrupt.
import { MSI, MTI, MEI } from './traps.js';

const LINES = (1 << MSI) | (1 << MTI) | (1 << MEI);

export class StandardInterrupts {
  constructor() { this.mie = 0; this.mip = 0; this.next = 0; }

  /** The line `code` (MSI, MTI or MEI) at `level`: its bit of mip. */
  set(code, level) {
    if (!(LINES & (1 << code))) throw new Error(`no interrupt line ${code}`);
    this.mip = level ? this.mip | (1 << code) : this.mip & ~(1 << code);
    this.update();
  }

  /** The highest first: external, software, timer. */
  update() {
    const p = this.mie & this.mip;
    this.next = p & (1 << MEI) ? MEI : p & (1 << MSI) ? MSI : p & (1 << MTI) ? MTI : 0;
  }

  /** A reset of the hart: mie cleared; the lines are what drives them. */
  reset() { this.mie = 0; this.update(); }

  csrs(csrs) {
    csrs.define(0x304, 'mie', () => this.mie, (v) => { this.mie = v & LINES; this.update(); });
    csrs.define(0x344, 'mip', () => this.mip, () => {});   // (its machine bits are the lines': written with no effect)
  }
}
