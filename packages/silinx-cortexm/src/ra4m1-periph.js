// silinx-cortexm - what the RA4M1's blocks share (#10124): their registers of 8, 16 and 32 bits on the bus, a module's
// clock stopped by its module stop bit (its registers then read 0 and ignore writes, said once).

export class Block {
  /** soc: the part (ra4m1.js); spec: { name, base, stop: { reg, bit } | none }; regs: { offset: its size in bytes };
   *  mirrored: a narrow access to a register reads its other end (19.2: PODR, PCNTR1's upper half, at its offset 0, and
   *  PmnPFS_HA and _BY, PmnPFS's low bits, at 2 and 3). */
  constructor(soc, spec, regs, size, { mirrored = false } = {}) {
    this.soc = soc;
    this.name = spec.name;
    this.stop = spec.stop ?? null;
    this.regs = regs;
    this.mirrored = mirrored;
    soc.bus.device(spec.name, spec.base, size, {
      read: (off, n) => (this.running(false) ? this.load(off, n, false) : 0),
      write: (off, n, v) => { if (this.running(true)) this.store(off, n, v); },
    });
  }

  /** Whether its module runs (its stop bit 0). */
  get clocked() { return !this.stop || !this.soc.system.stopped(this.stop); }

  running(write) {
    if (this.clocked) return true;
    this.soc.say(`${this.name} ${write ? 'written' : 'read'} while its module is stopped (${this.stop.reg}'s bit ${this.stop.bit} is 1): ${write ? 'the write is lost' : 'it reads 0'}`, `stop-${this.name}`);
    return false;
  }

  /** The register that holds byte `off`: [its offset, its size], or null. */
  at(off) {
    for (let o = off; o >= 0 && o > off - 4; o--) { const n = this.regs[o]; if (n) return off < o + n ? [o, n] : null; }
    return null;
  }

  /** `n` bytes read at `off`: a register, a part of one, or several. */
  load(off, n, peek) {
    let v = 0;
    for (let k = 0; k < n;) {
      const r = this.at(off + k);
      if (!r) { k++; continue; }
      const at = off + k - r[0], m = Math.min(r[1] - at, n - k), from = this.mirrored ? r[1] - at - m : at, x = this.read(r[0], peek) >>> (8 * from);
      v |= (m === 4 ? x : x & ((1 << (8 * m)) - 1)) << (8 * k);
      k += m;
    }
    return v >>> 0;
  }

  store(off, n, value) {
    for (let k = 0; k < n;) {
      const r = this.at(off + k);
      if (!r) { k++; continue; }
      const at = off + k - r[0], m = Math.min(r[1] - at, n - k), from = this.mirrored ? r[1] - at - m : at, part = value >>> (8 * k);
      if (m === r[1]) this.write(r[0], m === 4 ? part >>> 0 : part & ((1 << (8 * m)) - 1));
      else {
        const mask = ((1 << (8 * m)) - 1) << (8 * from);
        this.write(r[0], ((this.read(r[0], true) & ~mask) | ((part << (8 * from)) & mask)) >>> 0);
      }
      k += m;
    }
  }

  /** Register `off`'s value; peek: no side effect. */
  read() { return 0; }
  write() {}
  reset() {}
  tick() {}
  next() { return Infinity; }
}

/** A block the part has and the emulator does not model: its registers read 0 and ignore writes, said once. */
export class NotModelled {
  constructor(soc, [name, base, size]) {
    const told = (off) => { soc.say(`${name} is not modelled yet: its registers read 0 and ignore writes (at 0x${(base + off).toString(16).toUpperCase()})`, `unmodelled-${name}`); return 0; };
    soc.bus.device(name, base, size, { read: told, write: told });
  }
}
