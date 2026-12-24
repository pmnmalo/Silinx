// silinx-cortexm - what the STM32's peripherals share (#6647, phase 3): a peripheral's registers on the bus, word by
// word (a byte or halfword access reads its part of the word, and writes it as a read-modify-write of the word with no
// read side effect: peek), its clock gated by its RCC enable bit (with the clock off its registers read 0 and ignore
// writes, as on the part: a program that forgot RCC->APB2ENR's IOPCEN is told so, once), and its interrupt line.

export class Peripheral {
  /** soc: the part (stm32.js); spec: stm32Map's { name, base, enable, irq }. */
  constructor(soc, spec, size = 0x400) {
    this.soc = soc;
    this.name = spec.name;
    this.base = spec.base;
    this.enable = spec.enable;
    this.irq = spec.irq;
    soc.bus.device(this.name, this.base, size, {
      read: (off, n) => this.access(off, n, null),
      write: (off, n, value) => this.access(off, n, value),
    });
  }

  /** Whether its clock is on (RCC's enable bit). */
  get clocked() { return !this.enable || this.soc.rcc.enabled(this.enable); }

  access(off, n, value) {
    if (!this.clocked) {
      const reg = this.enable.reg, bit = this.soc.rcc.bitName(this.enable);
      this.soc.say(`${this.name} ${value === null ? 'read' : 'written'} while its clock is off (RCC->${reg}'s ${bit}): ${value === null ? 'it reads 0' : 'the write is lost'}`, `clock-${this.name}`);
      return 0;
    }
    const word = off & ~3, shift = (off & 3) * 8;
    if (value === null) {
      const v = this.read(word, false) >>> 0;
      return n === 4 ? v : (v >>> shift) & (n === 2 ? 0xffff : 0xff);
    }
    if (n === 4) this.write(word, value >>> 0);
    else {
      const mask = (n === 2 ? 0xffff : 0xff) << shift;
      this.write(word, ((this.read(word, true) & ~mask) | ((value << shift) & mask)) >>> 0, mask >>> 0);
    }
    return 0;
  }

  /** Register `off`'s value; peek: no side effect (a narrow write's read). */
  read() { return 0; }
  /** Register `off` written (mask: the bits the access wrote, for a narrow one). */
  write() {}

  /** Its interrupt line: high while `level`. */
  interrupt(level, irq = this.irq) {
    if (irq != null) this.soc.cpu.exceptions.setLevel(irq, !!level);
  }

  /** Its reset (RCC's reset register). */
  reset() {}
  /** A system reset (stm32.js): what of it is the Backup domain's kept. */
  systemReset() { this.reset(); }

  /** A ticker's: the core's cycles passed (t0: the time in ps at their start). */
  tick() {}
  /** The core's cycles to its next event. */
  next() { return Infinity; }
}

/** A peripheral the part has and the emulator does not model: its registers read 0 and ignore writes, said once. */
export class Unmodelled extends Peripheral {
  read(off) {
    this.soc.say(`${this.name} is not modelled yet: its registers read 0 and ignore writes (at 0x${(this.base + off).toString(16).toUpperCase()})`, `unmodelled-${this.name}`);
    return 0;
  }

  write(off) { this.read(off); }
}

/** A peripheral of plain registers (the PWR's): each reads what was written, with its fixed bits (`ones`: offset ->
 *  bits that read 1, the F4's VOSRDY; `follows`: offset -> the bits that read as the others say, the F446's ODRDY), its reset values (`resets`) and the Backup domain's bits (`backup`: the F4's BRE). */
export class Registers extends Peripheral {
  constructor(soc, spec, { ones = {}, follows = {}, resets = {}, backup = {} } = {}) {
    super(soc, spec);
    this.ones = ones;
    this.follows = follows;
    this.resets = resets;
    this.backup = backup;
    this.reset();
  }

  reset() { this.r = new Map(Object.entries(this.resets).map(([off, v]) => [Number(off), v])); }
  systemReset() {
    const was = this.r;
    this.reset();
    for (const [off, bits] of Object.entries(this.backup)) this.r.set(Number(off), ((this.r.get(Number(off)) ?? 0) & ~bits) | ((was.get(Number(off)) ?? 0) & bits));
  }
  read(off) { return ((this.r.get(off) ?? 0) | (this.ones[off] ?? 0) | (this.follows[off]?.(this.r) ?? 0)) >>> 0; }
  write(off, value) { this.r.set(off, value >>> 0); }
}
