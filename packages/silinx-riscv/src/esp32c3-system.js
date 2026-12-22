// silinx-riscv - the ESP32-C3's system registers (#9232, phase 2; the Technical Reference Manual, chapters 6 and 16): the
// CPU's clock (SYSTEM_SYSCLK_CONF and SYSTEM_CPU_PER_CONF: the 40 MHz crystal divided, the PLL's 80 or 160 MHz, the fast
// RC oscillator divided), the APB's (80 MHz with the PLL, else the CPU's), the peripherals' clock enables and resets, and
// the four interrupts a program raises itself (CPU_INTR_FROM_CPU_n). After a reset the CPU runs at 20 MHz.
//
// Approximated: a clock changes at once, and the PLL is taken as on and locked when it is chosen.
import { Peripheral } from './esp32c3-periph.js';

const CPU_PER_CONF = 0x08, CLK_EN0 = 0x10, RST_EN0 = 0x18, FROM_CPU_0 = 0x28, SYSCLK_CONF = 0x58;
const RESET = { [CPU_PER_CONF]: 0x0c, [CLK_EN0]: 0xf9c1e06f, [SYSCLK_CONF]: 1 };
const XTAL = 40e6, RC_FAST = 17.5e6;

export class SystemRegisters extends Peripheral {
  /** sources: the four interrupts' numbers; gated: { bit: [peripherals] } of the first clock enable and reset registers. */
  constructor(chip, base, sources) {
    super(chip, 'SYSTEM', base, 0x1000);
    this.sources = sources;
    this.gated = {};
    this.reset();
  }

  reset() {
    super.reset();
    for (const [off, v] of Object.entries(RESET)) this.r.set(Number(off), v);
    for (const s of this.sources) this.chip.intmtx.set(s, 0);
    this.setClocks();
  }

  setClocks() {
    const c = this.kept(SYSCLK_CONF), from = (c >>> 10) & 3, div = (c & 0x3ff) + 1;
    const cpu = from === 1 ? ((this.kept(CPU_PER_CONF) & 3) === 1 ? 160e6 : 80e6) : (from === 2 ? RC_FAST : XTAL) / div;
    this.clocks = { cpu, apb: from === 1 ? 80e6 : cpu, xtal: XTAL, rcFast: RC_FAST };
  }

  write(off, value) {
    const was = this.kept(off);
    super.write(off, value);
    if (off === SYSCLK_CONF || off === CPU_PER_CONF) {
      this.setClocks();
      this.chip.clocksChanged();
    } else if (off >= FROM_CPU_0 && off < FROM_CPU_0 + 16) this.chip.intmtx.set(this.sources[(off - FROM_CPU_0) >>> 2], value & 1);
    else if (off === RST_EN0) {
      // (a peripheral's reset bit set: its registers back to their defaults)
      for (const [bit, list] of Object.entries(this.gated)) if (value & ~was & (1 << bit)) for (const p of list) p.reset();
      this.chip.outputsChanged();
    } else if (off === CLK_EN0) {
      for (const [bit, list] of Object.entries(this.gated)) {
        if (was & ~value & (1 << bit)) this.chip.say(`the clock of ${list[0].name} stopped (SYSTEM_PERIP_CLK_EN0): it is modelled as running`, `gate-${bit}`);
      }
    }
  }
}
