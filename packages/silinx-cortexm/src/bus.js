// silinx-cortexm - the system bus (#6647): the memory map a Cortex-M's loads, stores and fetches go through. Its
// regions are memories (flash, SRAM: bytes, little-endian, unaligned accesses as the M3 and M4 allow them) and
// devices (a peripheral's registers: read(offset, size) and write(offset, size, value), size in bytes), each at its
// base; an alias maps one region again at another base (the STM32's flash at 0 as it boots from flash). The bit-band
// regions of the ARMv7-M's memory map (B3.1, the M3's and M4's TRM: 0x22000000 on the SRAM's first megabyte,
// 0x42000000 on the peripherals') are the bus's: a word of the alias is a bit of the region, read and written by a
// read-modify-write of the word that holds it; ARMv8-M has none (the RP2350's bus: new Bus({ bitBand: false })). An address no region holds is a bus error (BusError: the core makes
// it a BusFault).
//
//   const bus = new Bus();
//   bus.memory('flash', 0x08000000, 512 * 1024, { readOnly: true });
//   bus.alias(0x00000000, 'flash');
//   bus.device('gpioa', 0x40020000, 0x400, { read: (off, size) => …, write: (off, size, value) => … });

/** An access no region answers (or a write to a read-only one): `address`, `write`. */
export class BusError extends Error {
  constructor(address, write, why = '') {
    super(`${write ? 'write to' : 'read of'} 0x${(address >>> 0).toString(16).toUpperCase().padStart(8, '0')}${why ? `: ${why}` : ''}`);
    this.address = address >>> 0;
    this.write = write;
  }
}

const BITBAND = [
  { alias: 0x22000000, base: 0x20000000 },
  { alias: 0x42000000, base: 0x40000000 },
];

export class Bus {
  constructor({ bitBand = true } = {}) {
    this.bitBanding = bitBand;
    this.regions = [];
    this.byName = new Map();
    // the regions by the address's top byte, for a quick look-up
    this.pages = Array.from({ length: 256 }, () => []);
    this.last = null;
    this.onDevice = null;   // () before a device's register is read or written: the core's tickers caught up (cpu.js)
  }

  /** A memory of `size` bytes at `base` (its bytes: region.bytes); a read-only one (flash) refuses a store. */
  memory(name, base, size, { readOnly = false, bytes = null } = {}) {
    const data = bytes ?? new Uint8Array(size);
    return this.add({ name, base: base >>> 0, size, bytes: data, view: new DataView(data.buffer, data.byteOffset, size), readOnly });
  }

  /** A device's registers at `base`: read(offset, size) -> value, write(offset, size, value); countRead(offset, size), when it
   *  has one, asked first: the value of a register read with no effect and known with the tickers not caught up (a
   *  timer's count, #11873), or undefined, for `read`. */
  device(name, base, size, { read = () => 0, write = () => {}, countRead = null } = {}) {
    return this.add({ name, base: base >>> 0, size, read, write, countRead });
  }

  /** Region `name` again at `base`. */
  alias(base, name) {
    const r = this.byName.get(name);
    if (!r) throw new Error(`no region ${name}`);
    return this.add({ ...r, name: `${name}@${base.toString(16)}`, base: base >>> 0, of: r });
  }

  add(region) {
    this.regions.push(region);
    if (!region.of) this.byName.set(region.name, region);
    const first = region.base >>> 24, last = (region.base + region.size - 1) >>> 24;
    for (let p = first; p <= last; p++) this.pages[p].push(region);
    this.last = null;
    return region;
  }

  /** The region that holds `address`, or null. */
  find(address) {
    const l = this.last;
    if (l && address >= l.base && address - l.base < l.size) return l;
    for (const r of this.pages[address >>> 24]) {
      if (address >= r.base && address - r.base < r.size) { this.last = r; return r; }
    }
    return null;
  }

  /** The bit-band alias `address` falls in: [word's address, bit], or null. */
  static bitBand(address) {
    for (const b of BITBAND) {
      const off = address - b.alias;
      if (off >= 0 && off < 0x02000000) {
        const byte = off >>> 5, bit = (off >>> 2) & 7;
        return [b.base + (byte & ~3), (byte & 3) * 8 + bit];
      }
    }
    return null;
  }

  /** A read of `size` bytes (1, 2, 4) at `address`, unsigned. */
  read(address, size) {
    address >>>= 0;
    const r = this.find(address);
    if (!r) {
      const bb = this.bitBanding && Bus.bitBand(address);
      if (bb) return (this.read(bb[0], 4) >>> bb[1]) & 1;
      throw new BusError(address, false, 'no memory or device there');
    }
    const off = address - r.base;
    if (r.read) {
      const v = r.countRead?.(off, size);
      if (v !== undefined) return v;
      this.onDevice?.();
      return r.read(off, size) >>> 0;
    }
    if (off + size > r.size) throw new BusError(address, false, `past the end of ${r.name}`);
    if (size === 4) return r.view.getUint32(off, true);
    if (size === 2) return r.view.getUint16(off, true);
    return r.bytes[off];
  }

  /** A write of `size` bytes (1, 2, 4) at `address`. */
  write(address, size, value) {
    address >>>= 0;
    const r = this.find(address);
    if (!r) {
      const bb = this.bitBanding && Bus.bitBand(address);
      if (bb) {
        const word = this.read(bb[0], 4);
        this.write(bb[0], 4, (value & 1) ? (word | (1 << bb[1])) >>> 0 : (word & ~(1 << bb[1])) >>> 0);
        return;
      }
      throw new BusError(address, true, 'no memory or device there');
    }
    const off = address - r.base;
    if (r.write) { this.onDevice?.(); r.write(off, size, value >>> 0); return; }
    if (r.readOnly) {
      const m = r.of ?? r;
      if (m.store) { m.store(off, size, value >>> 0); return; }   // (a flash's programming: stm32-flash.js)
      throw new BusError(address, true, `${m.name} is read-only`);
    }
    if (off + size > r.size) throw new BusError(address, true, `past the end of ${r.name}`);
    if (size === 4) r.view.setUint32(off, value >>> 0, true);
    else if (size === 2) r.view.setUint16(off, value & 0xffff, true);
    else r.bytes[off] = value & 0xff;
  }

  /** Bytes written into the memory at `address` as a programmer does (a read-only region too). */
  load(address, bytes) {
    for (let i = 0; i < bytes.length;) {
      const r = this.find((address + i) >>> 0);
      if (!r || !r.bytes) throw new BusError(address + i, true, 'no memory there to load');
      const off = address + i - r.base, n = Math.min(bytes.length - i, r.size - off);
      r.bytes.set(bytes.subarray(i, i + n), off);
      i += n;
    }
  }
}
