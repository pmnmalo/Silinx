// silinx-cortexm - the RP2350's system blocks (#7038, phase 2; the Pico SDK's hardware/regs/resets.h, watchdog.h,
// powman.h, sysinfo.h, tbman.h, bootram.h):
//   - RESETS: RESET (each block held in reset, all at power-on), RESET_DONE (a block out of reset at once), WDSEL; a
//     block held in reset reads 0 and ignores writes, said once (rp2350-periph.js), and is reset as it enters it;
//   - WATCHDOG: CTRL (ENABLE, TRIGGER, TIME), LOAD (1 count per watchdog tick: TICKS' µs), REASON (TIMER, FORCE),
//     SCRATCH0-7 (kept across its reboot); its reboot is the part's (rp2350.js reboot);
//   - POWMAN: its writes need the password 0x5afe in their top half (a write without it is ignored, BADPASSWD set);
//     SCRATCH0-7 and BOOT0-3 kept across a reboot, the rest kept as written;
//   - SYSINFO: CHIP_ID (an RP2350 A2), PACKAGE_SEL (QFN60: the RP2350A of the Pico 2), PLATFORM (ASIC); TBMAN's
//     PLATFORM (ASIC, which the SDK's running_on_fpga reads);
//   - BOOTRAM's registers: WRITE_ONCE0-1 (set-only), BOOTLOCK0-7 (as SIO's spinlocks: a read claims, a write
//     releases; BOOTLOCK_STAT 1 when unclaimed);
//   - PSM: its registers kept as written, every block's DONE; core 1 forced off, then on again (the SDK's
//     multicore_reset_core1): its boot ROM's word to core 0 (rp2350-sio.js core1Started).
import { Peripheral, Registers } from './rp2350-periph.js';

const RESET_BITS = ['ADC', 'BUSCTRL', 'DMA', 'HSTX', 'I2C0', 'I2C1', 'IO_BANK0', 'IO_QSPI', 'JTAG', 'PADS_BANK0',
  'PADS_QSPI', 'PIO0', 'PIO1', 'PIO2', 'PLL_SYS', 'PLL_USB', 'PWM', 'SHA256', 'SPI0', 'SPI1', 'SYSCFG', 'SYSINFO', 'TBMAN',
  'TIMER0', 'TIMER1', 'TRNG', 'UART0', 'UART1', 'USBCTRL'];
const ALL = 0x1fffffff;

/** RESETS (0x40020000). */
export class Resets extends Peripheral {
  constructor(soc) { super(soc, 'RESETS', 0x40020000); this.reset(); }
  reset() { this.held = ALL; this.wdsel = 0; }
  /** Whether block `name` (RESET_BITS') is held in reset. */
  isHeld(name) { const b = RESET_BITS.indexOf(name); return b >= 0 && (this.held & (1 << b)) !== 0; }
  read(off) {
    if (off === 0x00) return this.held;
    if (off === 0x04) return this.wdsel;
    if (off === 0x08) return ~this.held & ALL;
    return 0;
  }
  write(off, value) {
    if (off === 0x04) { this.wdsel = value & ALL; return; }
    if (off !== 0x00) return;
    const entering = value & ~this.held & ALL;
    this.held = value & ALL;
    for (let b = 0; b < RESET_BITS.length; b++) if (entering & (1 << b)) this.soc.blockReset(RESET_BITS[b]);
    if (entering || value !== this.held) this.soc.outputsChanged();
  }
}

/** WATCHDOG (0x400d8000). */
export class Watchdog extends Peripheral {
  constructor(soc) {
    super(soc, 'WATCHDOG', 0x400d8000);
    this.scratch = new Uint32Array(8);
    this.reason = 0;
    this.reset();
  }

  reset() { this.ctrl = 0x07000000; this.time = 0; this.load = 0; this.ticks = 0; }

  read(off) {
    if (off === 0x00) return (this.ctrl | (this.time & 0xffffff)) >>> 0;
    if (off === 0x04) return 0;
    if (off === 0x08) return this.reason;
    if (off >= 0x0c && off < 0x2c) return this.scratch[(off - 0x0c) >> 2];
    return 0;
  }

  write(off, value) {
    if (off === 0x00) {
      this.ctrl = value & 0x47000000;
      if (value & (1 << 31)) this.soc.reboot('watchdog', 2);   // TRIGGER: REASON's FORCE
    } else if (off === 0x04) { this.load = value & 0xffffff; this.time = this.load; this.ticks = 0; }
    else if (off >= 0x0c && off < 0x2c) this.scratch[(off - 0x0c) >> 2] = value;
  }

  get period() { const r = this.soc.ticks.rate('watchdog'); return r ? 1e12 / r : 0; }

  tick(cycles) {
    if (!(this.ctrl & (1 << 30)) || !this.period) return;
    this.ticks += cycles * this.soc.psPerCycle / this.period;
    const n = Math.floor(this.ticks);
    if (!n) return;
    this.ticks -= n;
    this.time = Math.max(0, this.time - n);
    if (this.time === 0) this.soc.reboot('watchdog', 1);   // REASON's TIMER
  }

  next() {
    if (!(this.ctrl & (1 << 30)) || !this.period) return Infinity;
    return Math.max(1, Math.ceil((this.time - this.ticks) * this.period / this.soc.psPerCycle));
  }
}

/** POWMAN (0x40100000): its registers behind the password. */
export class Powman extends Peripheral {
  constructor(soc) {
    super(soc, 'POWMAN', 0x40100000);
    this.kept = new Map();   // SCRATCH0-7, BOOT0-3: across a reboot
    this.reset();
  }
  reset() { this.r = new Map([[0x2c, 1 << 16]]); this.badPassword = 0; }   // CHIP_RESET: HAD_POR
  keeps(off) { return off >= 0xb0 && off < 0xe0; }
  read(off) {
    if (off === 0x00) return this.badPassword;
    return (this.keeps(off) ? this.kept.get(off) : this.r.get(off)) ?? 0;
  }
  write(off, value, raw) {
    // (the password the bus's data's, an alias's too: its bits then set, cleared or flipped in the register's low half)
    if (((raw ?? value) >>> 16) !== 0x5afe) {
      this.badPassword = 1;
      this.soc.say(`POWMAN written without its password (0x5AFE in the top half) at 0x${(this.base + off).toString(16).toUpperCase()}: the write is ignored`, `powman-password-${off}`);
      return;
    }
    if (off === 0x00) { this.badPassword = 0; return; }
    (this.keeps(off) ? this.kept : this.r).set(off, value & 0xffff);
  }
}

/** SYSINFO (0x40000000): an RP2350 A2 in its QFN60 package, on silicon. */
export class Sysinfo extends Peripheral {
  constructor(soc) { super(soc, 'SYSINFO', 0x40000000); }
  read(off) {
    switch (off) {
      case 0x00: return 0x20004927;   // CHIP_ID: REVISION 2 (A2), PART 4, MANUFACTURER Raspberry Pi
      case 0x04: return 1;            // PACKAGE_SEL: QFN60
      case 0x08: return 2;            // PLATFORM: ASIC
      default: return 0;
    }
  }
}

/** TBMAN (0x40160000): PLATFORM, ASIC. */
export class Tbman extends Peripheral {
  constructor(soc) { super(soc, 'TBMAN', 0x40160000); }
  read(off) { return off === 0 ? 1 : 0; }
}

/** BOOTRAM's registers (0x400e0800; its 1 KB of SRAM is a memory at 0x400e0000, rp2350.js). */
export class BootramRegisters extends Peripheral {
  constructor(soc) { super(soc, 'BOOTRAM_REGS', 0x400e0800, { atomic: false, size: 0x800 }); this.reset(); }
  reset() { this.once = [0, 0]; this.locks = 0; }
  read(off, peek) {
    if (off === 0x00 || off === 0x04) return this.once[off >> 2];
    if (off === 0x08) return ~this.locks & 0xff;
    if (off >= 0x0c && off < 0x2c) {
      const bit = 1 << ((off - 0x0c) >> 2);
      if (this.locks & bit) return 0;
      if (!peek) this.locks |= bit;
      return bit;
    }
    return 0;
  }
  write(off, value) {
    if (off === 0x00 || off === 0x04) this.once[off >> 2] = (this.once[off >> 2] | value) >>> 0;
    else if (off >= 0x0c && off < 0x2c) this.locks &= ~(1 << ((off - 0x0c) >> 2));
  }
}

const FRCE_OFF = 0x04, PROC1 = 1 << 24;
/** PSM, the power-on state machine. */
export class Psm extends Registers {
  constructor(soc) { super(soc, 'PSM', 0x40018000, { ones: { 0x0c: 0x1ffffff } }); }

  write(off, value) {
    const started = off === FRCE_OFF && this.read(off) & PROC1 && !(value & PROC1);
    super.write(off, value);
    if (started) this.soc.sio.core1Started();
  }
}
