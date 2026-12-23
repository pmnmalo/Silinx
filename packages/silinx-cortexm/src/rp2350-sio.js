// silinx-cortexm - the RP2350's single-cycle IO (#7038, phase 2; the RP2350 datasheet's 3.1, the Pico SDK's
// hardware/regs/sio.h and hardware/gpio_coproc.h), core 0's:
//   - SIO (0xd0000000, no atomic aliases: its own SET, CLR and XOR registers): CPUID (0), GPIO_IN, GPIO_OUT and GPIO_OE
//     with their SET, CLR and XOR, the high bank's (GPIO32-47, QSPI, USB: kept); the spinlocks (a read claims, a write
//     releases; SPINLOCK_ST); FIFO_ST and FIFO_RD (core 1 not emulated: the FIFO to it never full, a word written
//     to it said lost; from it only the 0 its boot ROM sends as it starts, which the SDK's multicore_reset_core1 waits
//     for, as MicroPython does at a soft reset, #9829); the doorbells kept; the interpolators, TMDS encoder and RISC-V platform timer not modelled, said;
//   - the GPIO coprocessor (CP0, the M33's MCR, MCRR, MRC and MRRC: the SDK's gpio_put, gpio_set_dir… by default): the
//     same GPIO_OUT and GPIO_OE written as a word or 64 bits (put, XOR, set, clear), a bit (put, XOR, set, clear, and
//     those only when a value is 1), a word by its index; and read, GPIO_IN too (its high word's QSPI chip select high:
//     BOOTSEL not pressed, which CircuitPython reads at its start).
// Its writes change the pins (rp2350.js outputsChanged).
import { Peripheral } from './rp2350-periph.js';

const HI_MASK = 0xff00ffff;
// GPIO_HI_IN's QSPI_CSn: high, the board's pull-up with BOOTSEL not pressed (CircuitPython reads it at its start)
const QSPI_CSN = 1 << 27;

/** SIO (0xd0000000). */
export class Sio extends Peripheral {
  constructor(soc) {
    super(soc, 'SIO', 0xd0000000, { atomic: false, size: 0x200 });
    this.reset();
  }

  reset() { this.out = 0; this.outHi = 0; this.oe = 0; this.oeHi = 0; this.locks = 0; this.bells = 0; this.peri = 0; this.fifo = []; }

  /** Core 1 out of its reset (PSM): its boot ROM empties its FIFO, then sends core 0 a 0. */
  core1Started() { this.fifo = [0]; }

  /** GPIO_IN: GPIO0-31's inputs. */
  inputs() {
    let v = 0;
    for (let n = 0; n < 32; n++) if (this.soc.input(n)) v |= 1 << n;
    return v >>> 0;
  }

  read(off, peek) {
    switch (off) {
      case 0x000: return 0;   // CPUID: core 0
      case 0x004: return this.inputs();
      case 0x008: return QSPI_CSN;   // GPIO_HI_IN: the QSPI's and USB's pins not modelled; the flash's chip select high
      case 0x010: return this.out;
      case 0x014: return this.outHi;
      case 0x030: return this.oe;
      case 0x034: return this.oeHi;
      case 0x050: return this.fifo.length ? 0x3 : 0x2;   // FIFO_ST: RDY (the FIFO to core 1 not full), VLD (a word from it)
      case 0x058: return (peek ? this.fifo[0] : this.fifo.shift()) ?? 0;   // FIFO_RD
      case 0x05c: return this.locks;
      case 0x188: case 0x18c: return this.bells;
      case 0x190: return this.peri;
      default: break;
    }
    if (off >= 0x100 && off < 0x180) {
      const bit = 1 << ((off - 0x100) >> 2);
      if (this.locks & bit) return 0;
      if (!peek) this.locks = (this.locks | bit) >>> 0;
      return bit >>> 0;
    }
    return this.unmodelled(off);
  }

  write(off, value) {
    if (off >= 0x010 && off < 0x050) {
      const hi = (off & 4) !== 0, oe = off >= 0x030, op = ((off - (oe ? 0x30 : 0x10)) >> 3) & 3;   // 0 =, 1 SET, 2 CLR, 3 XOR
      const key = (oe ? 'oe' : 'out') + (hi ? 'Hi' : '');
      const mask = hi ? HI_MASK : 0xffffffff, was = this[key];
      this[key] = ([value, was | value, was & ~value, was ^ value][op] & mask) >>> 0;
      this.soc.outputsChanged();
      return;
    }
    if (off >= 0x100 && off < 0x180) { this.locks = (this.locks & ~(1 << ((off - 0x100) >> 2))) >>> 0; return; }
    switch (off) {
      case 0x054: this.soc.say('SIO\'s FIFO to core 1 written: core 1 is not emulated, the word is lost', 'sio-fifo'); return;
      case 0x050: return;
      case 0x188: this.bells = (this.bells | value) & 0xff; return;
      case 0x18c: this.bells &= ~value & 0xff; return;
      case 0x180: case 0x184: this.soc.say('SIO\'s doorbell to core 1 rung: core 1 is not emulated', 'sio-bell'); return;
      case 0x190: this.peri = value & 0x23; return;
      default: this.unmodelled(off);
    }
  }

  unmodelled(off) {
    const what = off >= 0x080 && off < 0x100 ? 'interpolators' : off >= 0x1c0 ? 'TMDS encoder' : off >= 0x1a0 ? 'RISC-V platform timer (MTIME) and soft IRQs' : `register at 0x${(this.base + off).toString(16).toUpperCase()}`;
    this.soc.say(`SIO's ${what} not modelled yet: it reads 0 and ignores writes`, `sio-${what}`);
    return 0;
  }

  // the GPIO coprocessor (CP0)

  /** MCR p0 (`opc1`, CRm; Rt's value): a word of OUT (c0, c1 its high word) or OE (c4, c5) put, XORed, set, cleared
   *  (opc1 0-3), or a bit (Rt the pin) XORed, set, cleared (opc1 5-7). */
  mcr(opc1, crm, v) {
    const oe = (crm & 4) !== 0;
    if (opc1 <= 3) { this.word(oe, crm & 1, opc1, v); return true; }
    if (opc1 >= 5 && opc1 <= 7) { this.bit(oe, v, opc1 - 4); return true; }
    return false;
  }

  /** MCRR p0 (opc1, CRm; Rt, Rt2): 64 bits put … (opc1 0-3, Rt the low word); a bit put (4: Rt the pin, Rt2 its
   *  value), XORed, set, cleared when Rt2 (5-7); a word put … by its index (8-11: Rt the value, Rt2 0 low, 1 high). */
  mcrr(opc1, crm, lo, hi) {
    const oe = (crm & 4) !== 0;
    if (opc1 <= 3) { this.word(oe, 0, opc1, lo); this.word(oe, 1, opc1, hi); return true; }
    if (opc1 === 4) { this.bit(oe, lo, hi ? 2 : 3); return true; }
    if (opc1 <= 7) { if (hi) this.bit(oe, lo, opc1 - 4); return true; }
    if (opc1 <= 11) { this.word(oe, hi & 1, opc1 - 8, lo); return true; }
    return false;
  }

  /** MRC p0 #0 (CRm): OUT (c0, c1), OE (c4, c5), IN (c8, c9); null for another. */
  mrc(opc1, crm) {
    if (opc1 !== 0) return null;
    switch (crm) {
      case 0: return this.out;
      case 1: return this.outHi;
      case 4: return this.oe;
      case 5: return this.oeHi;
      case 8: return this.inputs();
      case 9: return QSPI_CSN;
      default: return null;
    }
  }

  /** A word of OUT or OE (high: its high bank) put (op 0), XORed (1), set (2), cleared (3). */
  word(oe, high, op, v) {
    const key = (oe ? 'oe' : 'out') + (high ? 'Hi' : ''), was = this[key];
    this[key] = ([v, was ^ v, was | v, was & ~v][op] & (high ? HI_MASK : 0xffffffff)) >>> 0;
    this.soc.outputsChanged();
  }

  /** GPIO `pin`'s bit (0-47: the high bank from 32) of OUT or OE XORed (op 1), set (2), cleared (3). */
  bit(oe, pin, op) {
    pin &= 63;
    if (pin >= 48) return;
    const high = pin >= 32 ? 1 : 0;
    this.word(oe, high, op, (1 << (pin & 31)) >>> 0);
  }
}

/** The GPIO coprocessor's instruction (exec32's coprocessor space, CP0): hw1, hw2 of MCR, MRC, MCRR, MRRC; its cycles,
 *  or null when it is none of them. */
export function gpioCoprocessor(cpu, sio, hw1, hw2) {
  if ((hw1 & 0xff00) === 0xee00 && (hw2 & 0x10)) {   // MCR, MRC: 1110 1110 opc1 L CRn | Rt cp opc2 1 CRm
    const opc1 = (hw1 >>> 5) & 7, load = (hw1 >>> 4) & 1, rt = hw2 >>> 12, crm = hw2 & 15;
    if (load) {
      const v = sio.mrc(opc1, crm);
      if (v === null) return null;
      if (rt === 15) cpu.apsr = (cpu.apsr & 0x0fffffff) | (v & 0xf0000000);
      else cpu.r[rt] = v;
      return 1;
    }
    return sio.mcr(opc1, crm, cpu.r[rt]) ? 1 : null;
  }
  if ((hw1 & 0xffe0) === 0xec40) {   // MCRR, MRRC: 1110 1100 010L Rt2 | Rt cp opc1 CRm
    const load = (hw1 >>> 4) & 1, rt2 = hw1 & 15, rt = hw2 >>> 12, opc1 = (hw2 >>> 4) & 15, crm = hw2 & 15;
    if (load) {
      if (opc1 !== 0) return null;
      const lo = sio.mrc(0, crm & ~1), hi = sio.mrc(0, crm | 1);
      if (lo === null) return null;
      cpu.r[rt] = lo;
      cpu.r[rt2] = hi;
      return 1;
    }
    return sio.mcrr(opc1, crm, cpu.r[rt], cpu.r[rt2]) ? 1 : null;
  }
  return null;
}
