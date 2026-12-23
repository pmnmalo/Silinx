// silinx-cortexm - the System Control Space (#6647), the core's registers on the Private Peripheral Bus (B3.2-B3.4 of
// the ARMv7-M ARM), privileged only (an unprivileged access is a BusFault, but STIR's with CCR.USERSETMPEND):
//   - 0xE000E004 ICTR, 0xE000E008 ACTLR; SysTick at 0xE000E010 (systick.js);
//   - the NVIC: ISER, ICER, ISPR, ICPR (0xE000E100, 180, 200, 280: 32 interrupts a word), IABR (0xE000E300), the IPRs
//     (0xE000E400, a byte each), STIR (0xE000EF00);
//   - the SCB: CPUID, ICSR (the pending NMI, PendSV, SysTick, set and cleared; VECTPENDING, VECTACTIVE, RETTOBASE),
//     VTOR, AIRCR (VECTKEY 0x05FA: PRIGROUP, SYSRESETREQ), SCR (SLEEPONEXIT, SEVONPEND), CCR (UNALIGN_TRP, DIV_0_TRP,
//     STKALIGN), SHPR1-3 (the system handlers' priorities, a byte each), SHCSR (the faults' enables, the handlers'
//     active and pending bits), CFSR, HFSR (written 1 to clear), MMFAR, BFAR, CPACR, DEMCR;
//   - the halting debug's DHCSR, DCRSR, DCRDR (debug.js);
//   - the FPU's (a Cortex-M4F's): FPCCR (ASPEN, LSPEN), FPCAR, FPDSCR (the FPSCR a handler starts with), MVFR0, MVFR1;
//   - the DWT's CTRL and CYCCNT (0xE0001000, 0xE0001004), the cycle counter programs time themselves by;
//   - ARMv8-M's (the Cortex-M33's, #7038): CCR's STKALIGN and bit 0 read as one, its STKOFHFNMIGN; SHCSR's SecureFault
//     bits; the SAU, SFSR, SFAR, NVIC_ITNS and MVFR2 (v8m.js).
// A register it does not model reads as zero and ignores its writes, said once in the core's log.
import { BusError } from './bus.js';
import { readScs, writeScs } from './v8m.js';
import { SysTick } from './systick.js';
import { NMI, MEMMANAGE, BUSFAULT, USAGEFAULT, SECUREFAULT, SVCALL, PENDSV, SYSTICK, IRQ0 } from './faults.js';

const hex = (v) => `0x${(v >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;
const SCS = 0xe000e000, DWT = 0xe0001000;
// SHCSR's active and pending bits, by exception
// (the SecureFault's ARMv8-M's: exception 7 is reserved, never active nor pending, on ARMv7-M)
const SHCSR_ACTIVE = { [MEMMANAGE]: 0, [BUSFAULT]: 1, [USAGEFAULT]: 3, [SECUREFAULT]: 4, [SVCALL]: 7, 12: 8, [PENDSV]: 10, [SYSTICK]: 11 };
const SHCSR_PENDING = { [USAGEFAULT]: 12, [MEMMANAGE]: 13, [BUSFAULT]: 14, [SVCALL]: 15, [SECUREFAULT]: 20 };

export class Scs {
  constructor(cpu) {
    this.cpu = cpu;
    this.systick = new SysTick(cpu);
    this.demcr = 0;   // (a debug register: a power-on reset's, kept by a system reset)
    cpu.tickers.push(this.systick);
  }

  reset() {
    this.vtor = 0;
    this.scr = 0;
    this.ccr = this.cpu.v8 ? 0x201 : 0x200;   // STKALIGN (ARMv8-M: RES1, as bit 0)
    this.actlr = 0;
    this.cpacr = 0;
    this.fpccr = 0xc0000000;   // ASPEN, LSPEN
    this.fpcar = 0;
    this.dwtCtrl = 0x40000000;   // NUMCOMP 4
    this.cyccnt = 0;
    this.cycStart = 0;
    this.systick.reset();
  }

  get stackAlign() { return (this.ccr & 0x200) !== 0; }
  get unalignTrap() { return (this.ccr & 8) !== 0; }
  get divideTrap() { return (this.ccr & 16) !== 0; }
  get sleepOnExit() { return (this.scr & 2) !== 0; }
  get sevOnPend() { return (this.scr & 16) !== 0; }

  /** The registers on the bus. */
  attach(bus) {
    bus.device('scs', SCS, 0x1000, {
      read: (off, size) => this.access(off, size, null),
      write: (off, size, value) => this.access(off, size, value),
    });
    bus.device('dwt', DWT, 0x1000, {
      read: (off) => this.dwt(off, null),
      write: (off, size, value) => this.dwt(off, value),
    });
  }

  get cycleCount() {
    return (this.dwtCtrl & 1) ? (this.cyccnt + this.cpu.cycles - this.cycStart) >>> 0 : this.cyccnt;
  }

  dwt(off, value) {
    if (off === 0) {
      if (value === null) return this.dwtCtrl;
      this.cyccnt = this.cycleCount;
      this.cycStart = this.cpu.cycles;
      this.dwtCtrl = (this.dwtCtrl & ~1) | (value & 1);
      return 0;
    }
    if (off === 4) {
      if (value === null) return this.cycleCount;
      this.cyccnt = value >>> 0;
      this.cycStart = this.cpu.cycles;
      return 0;
    }
    return this.unmodelled(DWT + off, value);
  }

  unmodelled(address, value) {
    this.cpu.say(`the core's register at ${hex(address)} is not modelled: it reads as 0${value === null ? '' : ', the write ignored'}`, `scs${address}`);
    return 0;
  }

  /** A read (value null) or a write of the SCS at offset `off`. Byte and halfword accesses to the byte registers (the
   *  IPRs, SHPRs) are theirs; elsewhere a narrow access reads or writes the word's part. */
  access(off, size, value) {
    const cpu = this.cpu, ex = cpu.exceptions;
    if (!cpu.probing && !cpu.privileged() && !(off === 0xf00 && (this.ccr & 2))) throw new BusError(SCS + off, value !== null, 'the System Control Space is privileged');
    // the byte registers
    if ((off >= 0x400 && off < 0x400 + ex.irqs) || (off >= 0xd18 && off < 0xd24)) {
      const first = off >= 0xd18 ? MEMMANAGE + (off - 0xd18) : IRQ0 + (off - 0x400);
      if (value === null) {
        let v = 0;
        for (let i = size - 1; i >= 0; i--) v = (v << 8) | (first + i < ex.count ? ex.priority[first + i] : 0);
        return v >>> 0;
      }
      for (let i = 0; i < size; i++) if (first + i < ex.count) ex.setPriority(first + i, (value >>> (8 * i)) & 0xff);
      return 0;
    }
    const word = off & ~3, shift = (off & 3) * 8;
    if (value === null) {
      const v = this.readWord(word);
      return size === 4 ? v : (v >>> shift) & (size === 2 ? 0xffff : 0xff);
    }
    if (size !== 4) value = (value << shift) >>> 0;
    this.writeWord(word, value);
    return 0;
  }

  /** The NVIC's 32 interrupts of word `k` from an array of flags. */
  bits(array, k) {
    let v = 0;
    for (let i = 0; i < 32; i++) {
      const n = IRQ0 + 32 * k + i;
      if (n < array.length && array[n]) v |= 1 << i;
    }
    return v >>> 0;
  }

  readWord(off) {
    const cpu = this.cpu, ex = cpu.exceptions;
    if (off >= 0x010 && off < 0x020) return this.systick.read(off - 0x010);
    if (off >= 0x100 && off < 0x140) return this.bits(ex.enabled, (off - 0x100) >> 2);
    if (off >= 0x180 && off < 0x1c0) return this.bits(ex.enabled, (off - 0x180) >> 2);
    if (off >= 0x200 && off < 0x240) return this.bits(ex.pending, (off - 0x200) >> 2);
    if (off >= 0x280 && off < 0x2c0) return this.bits(ex.pending, (off - 0x280) >> 2);
    if (off >= 0x300 && off < 0x340) return this.bits(ex.active, (off - 0x300) >> 2);
    if (off >= 0x400 && off < 0x5f0) return 0;
    if (cpu.v8) { const v = readScs(cpu, off); if (v !== null) return v; }
    switch (off) {
      case 0x004: return Math.ceil(ex.irqs / 32) - 1;
      case 0x008: return this.actlr;
      case 0xd00: return cpu.timing.cpuid;
      case 0xd04: return this.icsr();
      case 0xd08: return this.vtor;
      case 0xd0c: return (0xfa050000 | (ex.prigroup << 8)) >>> 0;
      case 0xd10: return this.scr;
      case 0xd14: return this.ccr;
      case 0xd24: return this.shcsr();
      case 0xd28: return ex.cfsr;
      case 0xd2c: return ex.hfsr;
      case 0xd30: return 0;
      case 0xd34: return ex.mmfar;
      case 0xd38: return ex.bfar;
      case 0xd3c: return 0;
      case 0xd88: return this.cpacr;
      case 0xdf0: return cpu.dbg.readDhcsr();
      case 0xdf8: return cpu.dbg.dcrdr;
      case 0xdfc: return this.demcr;
      case 0xf34: return cpu.fpu ? this.fpccr : this.unmodelled(SCS + off, null);
      case 0xf38: return cpu.fpu ? this.fpcar : 0;
      case 0xf3c: return cpu.fpu ? cpu.fpu.fpdscr : 0;
      case 0xf40: return cpu.fpu ? 0x10110021 : 0;   // MVFR0: single precision, square root, divide
      case 0xf44: return cpu.fpu ? 0x11000011 : 0;   // MVFR1: FTZ, D_NaN, fused multiply-add, half precision
      default: return this.unmodelled(SCS + off, null);
    }
  }

  writeWord(off, value) {
    const cpu = this.cpu, ex = cpu.exceptions;
    const each = (k, f) => { for (let i = 0; i < 32; i++) if (value & (1 << i)) { const n = IRQ0 + 32 * k + i; if (n < ex.count) f(n); } };
    if (off >= 0x010 && off < 0x020) { this.systick.write(off - 0x010, value); return; }
    if (off >= 0x100 && off < 0x140) { each((off - 0x100) >> 2, (n) => { ex.enabled[n] = 1; }); ex.changed(); return; }
    if (off >= 0x180 && off < 0x1c0) { each((off - 0x180) >> 2, (n) => { ex.enabled[n] = 0; }); ex.changed(); return; }
    if (off >= 0x200 && off < 0x240) { each((off - 0x200) >> 2, (n) => ex.setPending(n)); return; }
    if (off >= 0x280 && off < 0x2c0) { each((off - 0x280) >> 2, (n) => ex.clearPending(n)); return; }
    if (off >= 0x300 && off < 0x340) return;
    if (cpu.v8 && writeScs(cpu, off, value)) return;
    switch (off) {
      case 0x008: this.actlr = value & 7; return;
      case 0xd04: this.writeIcsr(value); return;
      case 0xd08: this.vtor = value & 0xffffff80; return;
      case 0xd0c:
        if ((value >>> 16) !== 0x05fa) return;
        ex.prigroup = (value >>> 8) & 7;
        ex.changed();
        if (value & 5) cpu.resetRequest = value & 4 ? 'system' : 'core';   // SYSRESETREQ, VECTRESET
        return;
      case 0xd10: this.scr = value & 0x16; return;
      case 0xd14: this.ccr = cpu.v8 ? (value & 0x51a) | 0x201 : value & 0x31b; return;
      case 0xd24:
        ex.shcsr = value & (cpu.v8 ? 0xf0000 : 0x70000);
        for (const n of cpu.v8 ? [MEMMANAGE, BUSFAULT, USAGEFAULT, SECUREFAULT] : [MEMMANAGE, BUSFAULT, USAGEFAULT]) ex.enabled[n] = (value >>> (16 + n - MEMMANAGE)) & 1;
        ex.changed();
        return;
      case 0xd28: ex.cfsr &= ~value; return;
      case 0xd2c: ex.hfsr &= ~value; return;
      case 0xd34: ex.mmfar = value; return;
      case 0xd38: ex.bfar = value; return;
      case 0xd88: this.cpacr = value & (cpu.coprocessors ? 0x00f0ffff : 0x00f00000); return;   // (a part's CP0-CP7)
      case 0xdf0: cpu.dbg.writeDhcsr(value); return;
      case 0xdf4: cpu.dbg.writeDcrsr(value); return;
      case 0xdf8: cpu.dbg.dcrdr = value >>> 0; return;
      case 0xdfc: this.demcr = value & 0x010f07f1; return;
      case 0xf00: ex.setPending(IRQ0 + (value & 0x1ff)); return;
      case 0xf34: if (cpu.fpu) this.fpccr = value & 0xc00001fb; return;
      case 0xf38: if (cpu.fpu) this.fpcar = value & ~7; return;
      case 0xf3c: if (cpu.fpu) cpu.fpu.fpdscr = value & 0x07c00000; return;
      default: this.unmodelled(SCS + off, value);
    }
  }

  icsr() {
    const ex = this.cpu.exceptions;
    let v = this.cpu.ipsr;
    let actives = 0;
    for (let n = 1; n < ex.count; n++) if (ex.active[n]) actives++;
    if (actives <= 1) v |= 1 << 11;   // RETTOBASE
    v |= (ex.highestPending() & 0x1ff) << 12;
    for (let n = IRQ0; n < ex.count; n++) if (ex.pending[n]) { v |= 1 << 22; break; }
    if (ex.pending[SYSTICK]) v |= 1 << 26;
    if (ex.pending[PENDSV]) v |= 1 << 28;
    if (ex.pending[NMI]) v |= 1 << 31;
    return v >>> 0;
  }

  writeIcsr(value) {
    const ex = this.cpu.exceptions;
    if (value & (1 << 31)) ex.setPending(NMI);
    if (value & (1 << 28)) ex.setPending(PENDSV);
    else if (value & (1 << 27)) ex.clearPending(PENDSV);
    if (value & (1 << 26)) ex.setPending(SYSTICK);
    else if (value & (1 << 25)) ex.clearPending(SYSTICK);
  }

  shcsr() {
    const ex = this.cpu.exceptions;
    let v = ex.shcsr;
    for (const [n, bit] of Object.entries(SHCSR_ACTIVE)) if (ex.active[n]) v |= 1 << bit;
    for (const [n, bit] of Object.entries(SHCSR_PENDING)) if (ex.pending[n]) v |= 1 << bit;
    return v >>> 0;
  }
}
