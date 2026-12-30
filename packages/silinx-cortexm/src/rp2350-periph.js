// silinx-cortexm - what the RP2350's peripherals share (#7038, phase 2; the RP2350 datasheet's 2.1.3, "Atomic
// register access"): a peripheral's registers on the bus, word by word, at its base and again at its three aliases, a
// write at +0x1000 XORing the bits written into the register, at +0x2000 setting them, at +0x3000 clearing them (a
// read of an alias reads the register); a narrow write is the word's bytes replicated (the APB's), so a byte written
// to an alias acts on that byte's bits of each lane, as on the part. Its interrupt lines; its reset (RESETS): a block
// held in reset reads 0 and ignores writes, said once (the SDK's reset_unreset_block forgotten).

export class Peripheral {
  /** soc: the part (rp2350.js); name; base: its registers' (its aliases follow); irq: its interrupt (or null);
   *  atomic: whether it has the aliases (SIO has none); block: its bit's name in RESETS (rp2350-sys.js), or null. */
  constructor(soc, name, base, { irq = null, atomic = true, size = 0x1000, block = null } = {}) {
    this.soc = soc;
    this.name = name;
    this.base = base;
    this.irq = irq;
    this.block = block;
    soc.bus.device(name, base, atomic ? 0x4000 : size, {
      read: (off, n) => this.access(off, n, null),
      write: (off, n, value) => this.access(off, n, value),
      countRead: this.countRead ? (off, n) => this.countRead(off, n) : null,
    });
    this.atomic = atomic;
  }

  access(off, n, value) {
    if (this.block && this.soc.resets.isHeld(this.block)) {
      this.soc.say(`${this.name} ${value === null ? 'read' : 'written'} while it is held in reset (RESETS->RESET's ${this.block}): ${value === null ? 'it reads 0' : 'the write is lost'}`, `held-${this.name}`);
      return 0;
    }
    const alias = this.atomic ? off >>> 12 : 0, word = off & 0xffc, shift = (off & 3) * 8;
    if (value === null) {
      const v = this.read(word) >>> 0;
      return n === 4 ? v : (v >>> shift) & (n === 2 ? 0xffff : 0xff);
    }
    // (a narrow write: its bytes on every lane of the word, the APB bridge's)
    if (n === 1) value = (value & 0xff) * 0x01010101;
    else if (n === 2) value = ((value & 0xffff) * 0x10001) >>> 0;
    value >>>= 0;
    switch (alias) {
      case 0: this.write(word, value); break;
      case 1: this.write(word, (this.read(word, true) ^ value) >>> 0, value); break;
      case 2: this.write(word, (this.read(word, true) | value) >>> 0, value); break;
      default: this.write(word, (this.read(word, true) & ~value) >>> 0, value); break;
    }
    return 0;
  }

  /** Register `off`'s value; peek: no side effect (an alias's read-modify-write). */
  read() { return 0; }
  /** Register `off` written: `value` the register's new value (changed: the bits an alias acted on). */
  write() {}

  /** Its interrupt line: high while `level`. */
  interrupt(level, irq = this.irq) {
    if (irq != null) this.soc.cpu.exceptions.setLevel(irq, !!level);
  }

  /** Its reset (RESETS, or the part's). */
  reset() {}
  /** A ticker's: the core's cycles passed (t0: the time in ps at their start). */
  tick() {}
  /** The core's cycles to its next event. */
  next() { return Infinity; }
}

/** A peripheral the part has and the emulator does not model: its registers read 0 and ignore writes, said once. */
export class Unmodelled extends Peripheral {
  read(off, peek) {
    if (!peek) this.soc.say(`${this.name} is not modelled yet: its registers read 0 and ignore writes (at 0x${(this.base + off).toString(16).toUpperCase()})`, `unmodelled-${this.name}`);
    return 0;
  }

  write(off) { this.read(off, false); }
}

/** A peripheral of plain registers: each reads what was written, with its fixed bits (`ones`: offset -> bits that
 *  read 1) and its reset values (`resets`: offset -> value). */
export class Registers extends Peripheral {
  constructor(soc, name, base, { ones = {}, resets = {}, ...options } = {}) {
    super(soc, name, base, options);
    this.ones = ones;
    this.resets = resets;
    this.reset();
  }

  reset() { this.r = new Map(Object.entries(this.resets).map(([k, v]) => [Number(k), v >>> 0])); }
  read(off) { return ((this.r.get(off) ?? 0) | (this.ones[off] ?? 0)) >>> 0; }
  write(off, value) { this.r.set(off, value >>> 0); }
}
