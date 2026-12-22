// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The RP2040's SysTick (#9600), in place of rp2040js's (its peripherals/ppb.js), whose first tick came at once after it
// was enabled with its current value cleared. The Cortex-M0+'s 24-bit counter (B3.3 of the ARMv6-M ARM): at 0 it loads
// its reload at the next clock, then counts down, so a tick (from 1 to 0: COUNTFLAG, and SysTick pending with TICKINT)
// comes every reload + 1 clocks, the first one too. A write to its current value clears it and COUNTFLAG, no tick; a new
// reload is taken when it is next loaded, 0 stopping it there; disabled, it keeps its value and counts on from it.
// It counts clk_sys's cycles whatever CLKSOURCE says, as rp2040js's did (the board's reference is the watchdog's 1 µs tick).
//
//   systickOf(mcu);   // rp2040js's RP2040, just made
//
// Isomorphic ES module, no DOM.
const CSR = 0x010, RVR = 0x014, CVR = 0x018;
const ENABLE = 1, TICKINT = 2, COUNTFLAG = 1 << 16, MASK = 0xffffff;
const SLACK = 1e-3;   // (of a cycle: its clock's ns are not whole cycles' at every clk_sys)

class SysTick {
  constructor(mcu) {
    Object.assign(this, { mcu, clock: mcu.clock, hz: mcu.clkSys, csr: 0, rvr: 0, cvr: 0, at: mcu.clock.nanos });
    this.alarm = mcu.clock.createAlarm(() => { this.sync(); this.plan(); });
  }

  // its count brought to now (`at`: the time of its last clock counted)
  sync() {
    const now = this.clock.nanos;
    if (!(this.csr & ENABLE)) { this.at = now; return; }
    const n = Math.floor((now - this.at) * this.hz / 1e9 + SLACK);
    if (n <= 0) return;
    this.at += n * 1e9 / this.hz;
    let left = n;
    if (this.cvr) {
      if (left < this.cvr) { this.cvr -= left; return; }
      left -= this.cvr;
      this.tick();
    }
    if (!this.rvr) return;
    const period = this.rvr + 1;
    if (left >= period) this.tick();
    left %= period;
    this.cvr = left ? period - left : 0;
  }

  tick() {
    this.cvr = 0;
    this.csr |= COUNTFLAG;
    if (!(this.csr & TICKINT)) return;
    this.mcu.core.pendingSystick = true;
    this.mcu.core.interruptsUpdated = true;
  }

  // its next tick's alarm
  plan() {
    this.alarm.cancel();
    const cycles = this.cvr || (this.rvr ? this.rvr + 1 : 0);
    if ((this.csr & ENABLE) && cycles) this.alarm.schedule(Math.max(0, this.at + cycles * 1e9 / this.hz - this.clock.nanos));
  }

  read(offset) {
    this.sync();
    if (offset === RVR) return this.rvr;
    if (offset === CVR) return this.cvr;
    const v = this.csr;
    this.csr &= ~COUNTFLAG;
    return v;
  }

  write(offset, value) {
    this.sync();
    if (offset === CSR) this.csr = (this.csr & COUNTFLAG) | (value & 7);
    else if (offset === RVR) this.rvr = value & MASK;
    else { this.cvr = 0; this.csr &= ~COUNTFLAG; this.at = this.clock.nanos; }
    this.plan();
  }

  // clk_sys's new frequency (rp2040js's updateClkSys)
  set frequency(hz) { this.sync(); this.hz = hz; this.plan(); }
}

/** SysTick of rp2040js's RP2040 `mcu` made the Cortex-M0+'s, its registers read and written here. */
export function systickOf(mcu) {
  const { ppb } = mcu, own = o => o === CSR || o === RVR || o === CVR;
  const read = ppb.readUint32.bind(ppb), write = ppb.writeUint32.bind(ppb);
  ppb.systickAlarm.enable = false;
  const s = ppb.systickTimer = new SysTick(mcu);
  ppb.readUint32 = o => (own(o) ? s.read(o) : read(o));
  ppb.writeUint32 = (o, v) => (own(o) ? s.write(o, v) : write(o, v));
  return s;
}
