// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A Zynq PS's interrupt controller as a program of a register map with an interrupt sees it (#4692): the shared interrupt
// 61, IRQ_F2P[0], alone, to CPU 0, in the secure state (a program with no operating system). Its registers, their bits and
// their reset values are UG585's (mpcore); another register of the controller, or another interrupt turned on, is
// none of it: the PS's model stops the run there, said (core/zynq-ps-sim.js).
//
// The line comes from the PL's simulation, exchanged at the bench's windows: what the program writes to the PL reaches it, and
// its answer comes back, `trip` ps later (core/bench-ps-pl.js). On the chip that takes some clocks. So that a request the
// program has just answered does not call its function again, the line is not looked at from a write of the PL made while
// the interrupt could not be taken (in its handler, or with it off) until that write's answer is back. A request never
// answered still calls it over and over.
// Isomorphic ES module, no DOM.

const ID = 61, SPURIOUS = 1023, BIT = 2 ** 29;
export const GIC_BASE = 0xF8F00000;
const CICR = 0x100, PMR = 0x104, IAR = 0x10C, EOIR = 0x110, DCR = 0x1000, ISER1 = 0x1104, ICER1 = 0x1184, IPTR15 = 0x183C, ICFR3 = 0x1C0C;

export class PsGic {
  /** trip: the time a write of the PL and its answer take, there and back, in ps. */
  constructor({ trip = 0 } = {}) {
    Object.assign(this, { trip, cicr: 0, pmr: 0, dcr: 0, iptr: 0, icfr: 0x55555555, enabled: false, line: false, edge: false, active: false, until: 0 });
  }

  /** The line's level from now on. */
  set(high) { if (high && !this.line) this.edge = true; this.line = high; }

  // (its two bits: 01 a high level, 11 a rising edge)
  get pending() { return (this.icfr >>> 26) & 2 ? this.edge : this.line; }

  /** Whether the CPU is asked for the interrupt at time t (ps). */
  asks(t) {
    return this.pending && this.enabled && !this.active && t >= this.until && this.pmr > 0 && !!(this.iptr & 0x100) && !!(this.cicr & 1) && !!(this.dcr & 1);
  }

  /** The program wrote to the PL at t, `masked`: with the CPU's interrupts off. */
  wrote(t, masked) { if (masked || this.active || !this.enabled) this.until = t + this.trip; }

  /** The register at `addr` read at t, or null: none of its. */
  read(addr, t) {
    switch (addr - GIC_BASE) {
      case CICR: return this.cicr;
      case PMR: return this.pmr;
      case IAR: {
        if (!this.asks(t)) return SPURIOUS;
        this.active = true;
        this.edge = false;
        return ID;
      }
      case DCR: return this.dcr;
      case ISER1: case ICER1: return this.enabled ? BIT : 0;
      case IPTR15: return this.iptr;
      case ICFR3: return this.icfr;
      default: return null;
    }
  }

  /** `v` written at `addr`; false: no register of its there, another interrupt turned on, or the interrupt made a FIQ. */
  write(addr, v) {
    switch (addr - GIC_BASE) {
      case CICR: if (v & 8) return false; this.cicr = v & 0x1f; return true;   // (FIQEn: a FIQ, not simulated)
      case PMR: this.pmr = v & 0xff; return true;
      case EOIR: if ((v & 0x3ff) === ID) this.active = false; return true;
      case DCR: this.dcr = v & 3; return true;
      case ISER1: if (v & ~BIT) return false; if (v) this.enabled = true; return true;
      case ICER1: if (v >>> 29 & 1) this.enabled = false; return true;
      case IPTR15: this.iptr = v & 0x03030303; return true;
      case ICFR3: this.icfr = v >>> 0; return true;
      default: return false;
    }
  }
}
