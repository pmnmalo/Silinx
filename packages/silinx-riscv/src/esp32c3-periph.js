// silinx-riscv - what the ESP32-C3's peripherals share (#9232, phase 2). A peripheral is a device of the bus with 32-bit
// registers and, when it keeps time, its next event: next() -> its time (ps, Infinity: none) and fire(), called at that
// time. The register offsets and the fields' bits are those of Espressif's Technical Reference Manual (version 1.4);
// where its text gives no bit number, of ESP-IDF v5.5's register headers (components/soc/esp32c3/register/soc,
// Apache-2.0), read for the numbers and not copied.

export class Peripheral {
  /** chip: the ESP32-C3 (esp32c3.js); its registers `size` bytes at `base`. */
  constructor(chip, name, base, size) {
    this.chip = chip;
    this.name = name;
    this.r = new Map();   // the registers that keep what is written: offset -> value
    const region = chip.bus.device(name, base, size, {
      // (a byte or a halfword is a part of its 32-bit register)
      read: (off, n) => this.read(off & ~3) >>> (8 * (off & 3)) & (n === 4 ? -1 : (1 << (8 * n)) - 1),
      write: (off, n, v) => {
        if (n === 4) { this.write(off, v); return; }
        const shift = 8 * (off & 3), mask = ((1 << (8 * n)) - 1) << shift;
        this.write(off & ~3, ((this.kept(off & ~3) & ~mask) | ((v << shift) & mask)) >>> 0);
      },
    });
    region.peripheral = this;
  }

  /** The value register `off` keeps (0: never written). */
  kept(off) { return this.r.get(off) ?? 0; }

  read(off) { return this.kept(off); }

  write(off, value) { this.r.set(off, value >>> 0); }

  reset() { this.r.clear(); }

  // (a busy wait's, esp32c3-wait.js)
  /** Whether a read of register `off` changes nothing and gives the same until the next event or a write. */
  steady() { return false; }

  /** Whether a write of `value` to register `off` now changes nothing. */
  noEffect() { return false; }

  next() { return Infinity; }

  fire() {}

  /** The chip's clocks changed. */
  clocksChanged() {}
}

/** A peripheral of the chip that is not modelled: its registers read 0 and ignore writes, said once. */
export class Unmodelled extends Peripheral {
  read() { this.said(); return 0; }

  write() { this.said(); }

  said() { this.chip.say(`${this.name} is not modelled: its registers read 0 and ignore writes`, `unmodelled-${this.name}`); }
}
