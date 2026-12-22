// silinx-riscv - the ESP32-C3's interrupt matrix and its CPU's interrupt controller (#9232, phase 2; the Technical
// Reference Manual, chapters 8 and 1.5). The matrix routes each of the 62 peripheral sources to one of the CPU's 31
// interrupts (its map register: the interrupt's number, 0 none; several sources on one: any of them). Each CPU
// interrupt is enabled or not, level or edge (its rising edge kept until it is cleared), of priority 1 to 15 (0: never
// taken), taken when its priority is not under the threshold; the highest first, of equal ones the lowest number.
//
// It is the core's interrupt controller (interrupts.js): `next`, and claim(n) when the core takes one. An edge
// interrupt's clear bit clears it once it was claimed, or while it is disabled (1.5.2).
import { Peripheral } from './esp32c3-periph.js';

const SOURCES = 62;
const STATUS_0 = 0xf8, STATUS_1 = 0xfc, ENABLE = 0x104, TYPE = 0x108, CLEAR = 0x10c, EIP = 0x110, PRI_0 = 0x114, THRESH = 0x194;

export class InterruptMatrix extends Peripheral {
  constructor(chip, base) {
    super(chip, 'the interrupt matrix', base, 0x800);
    this.source = new Uint8Array(SOURCES);   // each source's level
    this.reset();
  }

  /** A reset of the chip: nothing routed, every CPU interrupt disabled; the sources are what drives them. */
  reset() {
    super.reset();
    this.map = new Uint8Array(SOURCES);
    this.priority = new Uint8Array(32);
    this.enable = 0; this.type = 0; this.clear = 0; this.threshold = 0;
    this.lines = 0;     // the CPU interrupts' signals, a bit each
    this.latched = 0;   // the edge ones captured
    this.claimed = 0;
    this.next = 0;
    this.pending = 0;
    this.route();
  }

  /** Source `n` at `level`. */
  set(n, level) {
    const v = level ? 1 : 0;
    if (this.source[n] === v) return;
    this.source[n] = v;
    if (this.map[n]) this.route();
  }

  /** The CPU interrupts' signals from the sources, their rising edges captured. */
  route() {
    let lines = 0;
    for (let n = 0; n < SOURCES; n++) if (this.source[n] && this.map[n]) lines |= 1 << this.map[n];
    this.latched |= lines & ~this.lines & this.type & this.enable & ~this.clear;
    this.lines = lines;
    this.choose();
  }

  /** The pending interrupts (EIP_STATUS) and the one to take. */
  choose() {
    const signals = ((this.lines & ~this.type) | (this.latched & this.type)) & this.enable;
    this.pending = 0;
    this.next = 0;
    let best = 0;
    for (let n = 1; n < 32 && signals; n++) {
      const p = this.priority[n];
      if (!(signals & (1 << n)) || !p || p < this.threshold) continue;
      this.pending |= 1 << n;
      if (p > best) { best = p; this.next = n; }
    }
  }

  claim(n) { this.claimed |= 1 << n; }

  read(off) {
    if (off < 4 * SOURCES) return this.map[off >>> 2];
    switch (off) {
      case STATUS_0: return this.source.slice(0, 32).reduce((v, l, i) => v | (l << i), 0);
      case STATUS_1: return this.source.slice(32).reduce((v, l, i) => v | (l << i), 0);
      case ENABLE: return this.enable;
      case TYPE: return this.type;
      case CLEAR: return this.clear;
      case EIP: return this.pending;
      case THRESH: return this.threshold;
      default: return off > PRI_0 && off < THRESH ? this.priority[(off - PRI_0) >>> 2] : super.read(off);
    }
  }

  write(off, value) {
    if (off < 4 * SOURCES) { this.map[off >>> 2] = value & 31; this.route(); return; }
    switch (off) {
      case STATUS_0: case STATUS_1: case EIP: return;
      case ENABLE: this.enable = value & ~1; break;
      case TYPE: this.type = value & ~1; this.latched &= this.type; break;
      case CLEAR: {
        this.clear = value & ~1;
        const cleared = this.clear & (this.claimed | ~this.enable);
        this.latched &= ~cleared;
        this.claimed &= ~cleared;
        break;
      }
      case THRESH: this.threshold = value & 15; break;
      default:
        if (off > PRI_0 && off < THRESH) this.priority[(off - PRI_0) >>> 2] = value & 15;
        else super.write(off, value);
    }
    this.choose();
  }
}
