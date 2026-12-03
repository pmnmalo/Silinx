// silinx-cortexm - SysTick (#6647), the ARMv7-M's 24-bit system timer (B3.3 of the ARMv7-M ARM): CSR (ENABLE,
// TICKINT, CLKSOURCE, COUNTFLAG cleared by its read), RVR (the reload), CVR (the current value, any write clears it
// and COUNTFLAG), CALIB. It counts down on the core's clock (CLKSOURCE 1) or on the reference clock (CLKSOURCE 0: the
// core's divided by `refDivider`, 8 on the STM32); from 1 to 0 it sets COUNTFLAG and, with TICKINT, makes SysTick
// pending; from 0 it reloads RVR's value on the next tick, so it fires every RVR + 1 ticks. A ticker of the core
// (cpu.tickers): tick(cycles), next().
import { SYSTICK } from './faults.js';

export class SysTick {
  constructor(cpu, { refDivider = 8, calib = 0 } = {}) {
    this.cpu = cpu;
    this.refDivider = refDivider;
    this.calib = calib;
    this.reset();
  }

  reset() {
    this.csr = 0;
    this.rvr = 0;
    this.cvr = 0;
    this.prescale = 0;
  }

  get divider() { return (this.csr & 4) ? 1 : this.refDivider; }

  read(off) {
    switch (off) {
      case 0: { const v = this.csr; this.csr &= ~(1 << 16); return v; }
      case 4: return this.rvr;
      case 8: return this.cvr;
      default: return this.calib;
    }
  }

  write(off, value) {
    switch (off) {
      case 0: this.csr = (this.csr & (1 << 16)) | (value & 7); break;
      case 4: this.rvr = value & 0xffffff; break;
      case 8: this.cvr = 0; this.csr &= ~(1 << 16); break;
      default: break;
    }
  }

  /** `cycles` of the core's clock: the counter's ticks counted down. */
  tick(cycles) {
    if (!(this.csr & 1)) return;
    let ticks = cycles;
    const div = this.divider;
    if (div > 1) { this.prescale += cycles; ticks = Math.floor(this.prescale / div); this.prescale %= div; }
    while (ticks > 0) {
      if (this.cvr === 0) {
        if (this.rvr === 0) return;
        this.cvr = this.rvr;
        ticks--;
        continue;
      }
      if (ticks < this.cvr) { this.cvr -= ticks; return; }
      ticks -= this.cvr;
      this.cvr = 0;
      this.csr |= 1 << 16;
      if (this.csr & 2) this.cpu.exceptions.setPending(SYSTICK);
    }
  }

  /** The core's cycles to the next 1-to-0 count (Infinity when it is stopped). */
  next() {
    if (!(this.csr & 1) || (this.rvr === 0 && this.cvr === 0)) return Infinity;
    const ticks = this.cvr === 0 ? this.rvr + 1 : this.cvr;
    return Math.max(1, ticks * this.divider - this.prescale);
  }
}
