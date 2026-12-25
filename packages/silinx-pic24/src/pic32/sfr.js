// silinx-pic24 - the PIC32MX's peripheral registers (#5506, DS61143H section 4): each a word at its offset from
// 0xBF800000, by its name, with its value after a reset and the bits a program writes, and most with three more words
// after it, CLR, SET and INV, a write to which clears, sets or inverts the register's bits that are 1 in the value.
//
// A peripheral defines its own: define(name, offset, { reset, bits, read, written, plain, live, locked }).

import { SFR_BASE } from './device.js';

const hex = (v) => `0x${(v >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;
const SUFFIX = ['', 'CLR', 'SET', 'INV'];

export class Sfrs {
  /** say(kind, text, once): where a register that is not emulated is said. */
  constructor(say) { this.say = say; this.at = new Map(); this.names = new Map(); this.accesses = 0; }

  /** A register: reset: its value after one; bits: those a program writes; read(value, program): what is read instead of the
   *  stored value (program: by the program, not by get()); written(value, old): after a program's write; plain: with no CLR,
   *  SET and INV; live: a write of some of its bits keeps the others as they are read, not as stored (a counter's);
   *  locked(): true while writes are ignored. */
  define(name, offset, { reset = 0, bits = 0xffffffff, read = null, written = null, plain = false, live = false, locked = null } = {}) {
    const r = { name, offset, reset: reset | 0, bits: bits | 0, value: reset | 0, read, written, plain, live, locked };
    for (let i = 0; i < (plain ? 1 : 4); i++) {
      if (this.at.has(offset + 4 * i)) throw new Error(`${name} at ${hex(offset)} overlaps ${this.at.get(offset + 4 * i).name}`);
      this.at.set(offset + 4 * i, r);
    }
    this.names.set(name, r);
    return r;
  }

  reg(name) {
    const r = this.names.get(name);
    if (!r) throw new Error(`no register ${name}`);
    return r;
  }
  /** A register's value as a program reads it, unsigned. */
  get(name) { return this.valueOf(this.reg(name)) >>> 0; }
  valueOf(r, program = false) { return r.read ? r.read(r.value, program) : r.value; }

  /** After a reset: each register its value; what follows from it is its peripheral's reset. */
  reset() { for (const r of this.names.values()) r.value = r.reset; }

  /** A program's read of `size` bytes: of CLR, SET or INV, which the manual says to ignore, 0. */
  read(offset, size) {
    this.accesses++;
    const word = offset & ~3, r = this.at.get(word);
    if (!r) { this.missing(word); return 0; }
    if (word !== r.offset) return 0;
    const v = this.valueOf(r, true) >>> (8 * (offset & 3));
    return size === 4 ? v >>> 0 : size === 2 ? v & 0xffff : v & 0xff;
  }

  /** A program's write of `size` bytes: the word's others keep their value (in CLR, SET and INV, are 0). */
  write(offset, size, value) {
    this.accesses++;
    const word = offset & ~3, r = this.at.get(word);
    if (!r) { this.missing(word); return; }
    if (r.locked?.()) return;
    const shift = 8 * (offset & 3), kind = (word - r.offset) >> 2;
    const lane = size === 4 ? -1 : ((size === 2 ? 0xffff : 0xff) << shift), v = (value << shift) & lane, old = r.live ? this.valueOf(r) | 0 : r.value;
    const next = kind === 0 ? (old & ~lane) | v : kind === 1 ? old & ~v : kind === 2 ? old | v : old ^ v;
    r.value = (next & r.bits) | (old & ~r.bits);
    r.written?.(r.value, old);
  }

  missing(word) {
    const at = hex((SFR_BASE + word + 0xa0000000) >>> 0);
    this.say('warning', `the peripheral register at ${at} is not emulated: it reads 0 and ignores writes`, `sfr-${word & ~15}`);
  }

  /** A name's register and its suffix, as a program writes them (IFS0CLR): its offset, or null. */
  offsetOf(name) {
    for (let i = 3; i >= 0; i--) {
      if (!name.endsWith(SUFFIX[i])) continue;
      const r = this.names.get(name.slice(0, name.length - SUFFIX[i].length));
      if (r && !(i && r.plain)) return r.offset + 4 * i;
    }
    return null;
  }

  save() { return [...this.names.values()].map((r) => r.value); }
  restore(values) { [...this.names.values()].forEach((r, i) => { r.value = values[i]; }); }
}
