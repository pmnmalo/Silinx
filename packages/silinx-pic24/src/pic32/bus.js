// silinx-pic24 - the PIC32's memory by physical address (#5506): its memories (bytes, little-endian) and its devices (a
// peripheral's registers: read(offset, size), write(offset, size, value), size in bytes). An address with neither, or a
// store to a read-only memory, is a bus error (BusError), which the core makes an exception; at an address
// with neither, only while its kind of access has them on (raises).

const hex = (v) => `0x${(v >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;

export class BusError extends Error {
  constructor(address, write, why, empty = false) {
    super(`${write ? 'write to' : 'read of'} the physical address ${hex(address)}: ${why}`);
    this.address = address >>> 0;
    this.empty = empty;   // nothing is there
  }
}

export class Bus {
  constructor() {
    this.regions = []; this.last = null;
    this.raises = () => true;   // (fetch) the bus errors of an address with nothing there are on, for the data or the instructions
  }

  /** A memory of `size` bytes at `base`, each `fill` at first; readOnly: a program's store to it is refused. */
  memory(name, base, size, { readOnly = false, fill = 0 } = {}) {
    const bytes = new Uint8Array(size).fill(fill);
    return this.add({ name, base, size, bytes, view: new DataView(bytes.buffer), readOnly });
  }

  /** A device's registers at `base`. */
  device(name, base, size, { read, write }) { return this.add({ name, base, size, read, write }); }

  add(region) {
    const clash = this.regions.find((r) => region.base < r.base + r.size && r.base < region.base + region.size);
    if (clash) throw new Error(`${region.name} at ${hex(region.base)} overlaps ${clash.name}`);
    this.regions.push(region);
    return region;
  }

  /** The region that holds the physical address, or null. */
  find(address) {
    const l = this.last;
    if (l && address >= l.base && address - l.base < l.size) return l;
    for (const r of this.regions) if (address >= r.base && address - r.base < r.size) return (this.last = r);
    return null;
  }

  /** `size` bytes (1, 2 or 4, at a multiple of it) read, unsigned. */
  read(address, size) {
    const r = this.find(address);
    if (!r) throw new BusError(address, false, 'no memory or device there', true);
    const off = address - r.base;
    if (r.read) return r.read(off, size) >>> 0;
    return size === 4 ? r.view.getUint32(off, true) : size === 2 ? r.view.getUint16(off, true) : r.bytes[off];
  }

  write(address, size, value) {
    const r = this.find(address);
    if (!r) throw new BusError(address, true, 'no memory or device there', true);
    const off = address - r.base;
    if (r.write) { r.write(off, size, value >>> 0); return; }
    if (r.readOnly) throw new BusError(address, true, `${r.name} is read-only`);
    if (size === 4) r.view.setUint32(off, value, true);
    else if (size === 2) r.view.setUint16(off, value, true);
    else r.bytes[off] = value;
  }

  /** Bytes put in a memory, a read-only one too, as a programmer does. */
  load(address, data) {
    const r = this.find(address);
    if (!r?.bytes || address - r.base + data.length > r.size) throw new BusError(address, true, 'no memory there to load');
    r.bytes.set(data, address - r.base);
  }
}
