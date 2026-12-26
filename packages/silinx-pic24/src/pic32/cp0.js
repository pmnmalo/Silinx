// silinx-pic24 - the PIC32's coprocessor 0 (#5506): the registers of the M4K core that a program reads and writes with
// MFC0 and MTC0, each by its number and select, their writable bits and their values after a reset. What they do is
// cpu.js's (the exceptions, the shadow sets) and exec.js's.

/** Status: interrupts on, exception level, error level, user mode, the interrupt priority level (0 to 7), a non-maskable
 *  interrupt, a reset, the boot vectors, user mode's bytes reversed, reduced power, CU0. */
export const IE = 1, EXL = 2, ERL = 4, UM = 0x10, IPL = 0x1c00, NMI = 0x80000, SR = 0x100000, BEV = 0x400000, CU0 = 0x10000000;
const RE = 0x2000000, RP = 0x8000000;
/** Cause: the exception's code, the requested level, the interrupts' own vector, Count stopped, the timer's interrupt, the
 *  coprocessor's number, in a branch's delay slot. */
const SW = 0x300, DC = 0x8000000, TI = 0x40000000;
export const EXC = 0x7c, RIPL = 0x1c00, IV = 0x800000, CE = 0x30000000, BD = 0x80000000;
/** IntCtl: the vectors' spacing, in bytes as it stands. */
export const VS = 0x3e0;
/** Debug: in debug mode, in a delay slot, the imprecise errors held, a breakpoint's; its value out of debug mode (Count runs in
 *  debug mode too, the debug port's version 2). */
export const DM = 0x40000000, DBD = 0x80000000, IEXI = 0x100000, DBP = 2, DEBUG = 0x2010000;

const STATUS_BITS = CU0 | RP | RE | BEV | IPL | UM | ERL | EXL | IE;
const CAUSE_BITS = DC | IV | SW;
const SRSCTL_BITS = 0xf3c0;   // (ESS, PSS)

export class Cp0 {
  constructor(cpu, { shadowSets = 1 } = {}) {
    this.cpu = cpu;
    this.hss = shadowSets;
    this.countAt = 0;   // the cycle Count was `countWas` at: it goes up every other cycle
    this.countWas = 0;
    this.held = false;  // the system clock stopped (Sleep)
    this.match = () => this.matched();
    this.reset();
  }

  /** The values after a reset. (Those the core leaves undefined are 0.) */
  reset() {
    this.hwrena = 0; this.badvaddr = 0; this.compare = 0;
    this.status = BEV | SR | ERL;
    this.intctl = 0;
    this.srsmap = 0;
    this.css = 0; this.pss = 0; this.ess = 0; this.eicss = 0;
    this.cause = 0;
    this.epc = 0; this.errorepc = 0; this.depc = 0; this.desave = 0; this.debug = DEBUG;
    this.ebase = 0x80000000 | 0;
    this.k0 = 2; this.ku = 2;
    this.held = false;
    this.setCount(0);
  }

  // ---- Count and Compare: the core's timer
  get count() {
    if (this.cause & DC || this.held) return this.countWas;
    return (this.countWas + Math.floor((this.cpu.now - this.countAt) / 2)) >>> 0;
  }
  setCount(v) { this.countWas = v >>> 0; this.countAt = this.cpu.now; this.schedule(); }
  /** Count stopped with the clock, or going on. */
  hold(on) { const v = this.count; this.held = on; this.setCount(v); }
  /** The cycle at which Count reaches Compare. */
  schedule() {
    this.cpu.clearClockEvent(this.match);
    if (this.cause & DC || this.held) return;
    const left = ((this.compare - this.count) >>> 0) || 2 ** 32;
    const into = (this.cpu.now - this.countAt) % 2;
    this.cpu.addClockEvent(this.match, left * 2 - into);
  }
  matched() {
    this.cause |= TI;
    this.cpu.onTimer?.(true);
    this.schedule();
  }

  get srsctl() { return (this.hss << 26) | (this.eicss << 18) | (this.ess << 12) | (this.pss << 6) | this.css; }

  /** The register `n`, `sel`: its value (32 bits, signed); one that is not here reads 0, said. */
  read(n, sel) {
    switch (n * 8 + sel) {
      case 7 * 8: return this.hwrena;
      case 8 * 8: return this.badvaddr;
      case 9 * 8: return this.count | 0;
      case 11 * 8: return this.compare | 0;
      case 12 * 8: return this.status;
      case 12 * 8 + 1: return this.intctl;
      case 12 * 8 + 2: return this.srsctl;
      case 12 * 8 + 3: return this.srsmap;
      case 13 * 8: return this.cause;
      case 14 * 8: return this.epc;
      case 15 * 8: return 0x00018700;                  // PRId: MIPS's, an M4K (its revision left 0)
      case 15 * 8 + 1: return this.ebase;
      case 16 * 8: return (0xa0010580 | (this.ku << 25) | this.k0) | 0;  // Config: the fixed mapping, release 2, little-endian
      case 16 * 8 + 1: return 0x80000006 | 0;          // Config1: MIPS16e, a debug port; no caches, no FPU
      case 16 * 8 + 2: return 0x80000000 | 0;
      case 16 * 8 + 3: return 0x60;                    // Config3: vectored interrupts, an external controller
      case 23 * 8: return this.debug;
      case 24 * 8: return this.depc;
      case 30 * 8: return this.errorepc;
      case 31 * 8: return this.desave;
      default:
        this.unknown(n, sel);
        return 0;
    }
  }

  unknown(n, sel) { this.cpu.say('warning', `coprocessor 0's register ${n}, select ${sel}, is not there or not emulated: it reads 0 and ignores writes`, `cp0-${n}.${sel}`); }

  write(n, sel, v) {
    switch (n * 8 + sel) {
      case 7 * 8: this.hwrena = v & 0xf; break;
      case 9 * 8: this.setCount(v); break;
      case 11 * 8:
        this.compare = v >>> 0;
        this.cause &= ~TI;
        this.cpu.onTimer?.(false);
        this.schedule();
        break;
      case 12 * 8:                                     // (SR and NMI: a program only clears them)
        this.status = (v & STATUS_BITS) | (this.status & v & (SR | NMI));
        if (v & RE) this.cpu.say('warning', 'Status\'s RE bit, the bytes reversed in user mode, is not emulated', 'cp0-re');
        break;
      case 12 * 8 + 1: this.intctl = v & VS; break;
      case 12 * 8 + 2: { const s = v & SRSCTL_BITS; this.ess = Math.min((s >> 12) & 15, this.hss); this.pss = Math.min((s >> 6) & 15, this.hss); break; }
      case 12 * 8 + 3: this.srsmap = v; break;
      case 13 * 8: {
        const old = this.cause, count = this.count;
        this.cause = (v & CAUSE_BITS) | (old & ~CAUSE_BITS);
        if ((old ^ this.cause) & DC) this.setCount(count);
        if ((old ^ this.cause) & SW) this.cpu.onSoftware?.((this.cause & SW) >> 8);
        break;
      }
      case 14 * 8: this.epc = v; break;
      case 15 * 8 + 1: this.ebase = (v & 0x3ffff000) | 0x80000000; break;
      case 16 * 8: this.k0 = v & 7; this.ku = (v >>> 25) & 7; break;   // (K23 is read-only)
      case 23 * 8: break;                              // (the debugger's)
      case 24 * 8: this.depc = v; break;
      case 30 * 8: this.errorepc = v; break;
      case 31 * 8: this.desave = v; break;
      case 8 * 8: case 15 * 8: case 16 * 8 + 1: case 16 * 8 + 2: case 16 * 8 + 3: break;   // read-only
      default: this.unknown(n, sel);
    }
  }

  save() {
    const { cpu, match, ...state } = this;
    return state;
  }
}
