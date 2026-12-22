// silinx-riscv - the system bus (#9232): the memory map a hart's loads, stores and fetches go through. Its regions are
// memories (bytes, little-endian) and devices (a peripheral's registers: read(offset, size) and write(offset, size,
// value), size in bytes), each at its base; an alias maps one region again at another base (the ESP32-C3's SRAM, seen by
// its instruction bus and its data bus). An address no region holds is a bus error (BusError: the core makes it an
// access fault).
//
//   const bus = new Bus();
//   bus.memory('ram', 0x80000000, 64 * 1024);
//   bus.alias(0x00000000, 'ram');
//   bus.device('gpio', 0x60004000, 0x1000, { read: (off, size) => …, write: (off, size, value) => … });

const hex = (v) => `0x${(v >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;

/** An access no region answers (or a write to a read-only one): `address`, `write`. */
export class BusError extends Error {
  constructor(address, write, why) {
    super(`${write ? 'write to' : 'read of'} ${hex(address)}: ${why}`);
    this.address = address >>> 0;
    this.write = write;
  }
}

export class Bus {
  constructor() {
    this.regions = [];
    this.byName = new Map();
    // the regions by the address's top byte, for a quick look-up
    this.pages = Array.from({ length: 256 }, () => []);
    this.last = null;
    this.onDevice = null;   // () before a device's register is read or written: the core's tickers caught up (cpu.js)
  }

  /** A memory of `size` bytes at `base` (its bytes: region.bytes); a read-only one (flash, a ROM) refuses a store, one of
   *  `words` a load or a store that is no aligned word (its fetches are any). */
  memory(name, base, size, { readOnly = false, words = false } = {}) {
    const bytes = new Uint8Array(size);
    return this.add({ name, base: base >>> 0, size, bytes, view: new DataView(bytes.buffer), readOnly, words });
  }

  /** A device's registers at `base`: read(offset, size) -> value, write(offset, size, value). */
  device(name, base, size, { read = () => 0, write = () => {} } = {}) {
    return this.add({ name, base: base >>> 0, size, read, write });
  }

  /** Region `name` again at `base` (`words`: for aligned words only there). */
  alias(base, name, { words = false } = {}) {
    const r = this.byName.get(name);
    if (!r) throw new Error(`no region ${name}`);
    return this.add({ ...r, name: `${name}@${hex(base)}`, base: base >>> 0, words }, true);
  }

  add(region, alias = false) {
    const clash = this.regions.find((r) => region.base < r.base + r.size && r.base < region.base + region.size);
    if (clash) throw new Error(`${region.name} at ${hex(region.base)} overlaps ${clash.name}`);
    this.regions.push(region);
    if (!alias) this.byName.set(region.name, region);
    const first = region.base >>> 24, last = (region.base + region.size - 1) >>> 24;
    for (let p = first; p <= last; p++) this.pages[p].push(region);
    return region;
  }

  /** The region that holds `address` (unsigned), or null. */
  find(address) {
    const l = this.last;
    if (l && address >= l.base && address - l.base < l.size) return l;
    for (const r of this.pages[address >>> 24]) {
      if (address >= r.base && address - r.base < r.size) { this.last = r; return r; }
    }
    return null;
  }

  /** A read of `size` bytes (1, 2, 4) at `address`, unsigned. */
  read(address, size) {
    address >>>= 0;
    const r = this.find(address);
    if (!r) throw new BusError(address, false, 'no memory or device there');
    const off = address - r.base;
    if (off + size > r.size) throw new BusError(address, false, `past the end of ${r.name}`);
    if (r.words && (size !== 4 || address & 3)) throw new BusError(address, false, `${r.name} gives aligned words only`);
    if (r.read) { this.onDevice?.(); return r.read(off, size) >>> 0; }
    if (size === 4) return r.view.getUint32(off, true);
    if (size === 2) return r.view.getUint16(off, true);
    return r.bytes[off];
  }

  /** A write of `size` bytes (1, 2, 4) at `address`. */
  write(address, size, value) {
    address >>>= 0;
    const r = this.find(address);
    if (!r) throw new BusError(address, true, 'no memory or device there');
    const off = address - r.base;
    if (off + size > r.size) throw new BusError(address, true, `past the end of ${r.name}`);
    if (r.words && (size !== 4 || address & 3)) throw new BusError(address, true, `${r.name} gives aligned words only`);
    if (r.write) { this.onDevice?.(); r.write(off, size, value >>> 0); return; }
    if (r.readOnly) throw new BusError(address, true, `${r.name} is read-only`);
    if (size === 4) r.view.setUint32(off, value >>> 0, true);
    else if (size === 2) r.view.setUint16(off, value & 0xffff, true);
    else r.bytes[off] = value & 0xff;
  }

  /** Bytes (an array of them, or a Uint8Array) written into the memory at `address` as a programmer does (a read-only
   *  region too). */
  load(address, data) {
    const bytes = data instanceof Uint8Array ? data : Uint8Array.from(data);
    for (let i = 0; i < bytes.length;) {
      const a = (address + i) >>> 0, r = this.find(a);
      if (!r?.bytes) throw new BusError(a, true, 'no memory there to load');
      const off = a - r.base, n = Math.min(bytes.length - i, r.size - off);
      r.bytes.set(bytes.subarray(i, i + n), off);
      i += n;
    }
  }
}
