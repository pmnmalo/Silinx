// silinx-pic24 - a mid-range PIC's watchdog (#5506, DS39582C section 14.13; the PIC16F62XA's DS40044G section 14.8, #10068): on when the configuration word's WDTEN is,
// its own RC oscillator's time-out (18 ms, parameter 31's typical value: 7 to 33 ms on a real device), or the chip's own (device.js); times the
// postscaler when PSA gives it that; CLRWDT and SLEEP clear both. It goes on in Sleep and wakes the device.
//
// The PIC16F88's (DS30487D section 15.12): its 31.25 kHz clock's 32 to 65536 periods, by WDTCON's WDTPS (16.38 ms after a
// reset), and turned on by SWDTEN too. Where its data sheet is silent: a WDTPS past 1011 is 65536; its 16394 is 16384. The PIC16F684's
// (DS41202F section 12.6): the same on its 31 kHz clock, 16.5 ms after a reset.

const TIME_OUT = 18e9, PSA = 0x08;   // (ps)
const CLOCK = 31250, SWDTEN = 0x01;

export class Watchdog {
  constructor(mcu) {
    this.mcu = mcu;
    this.since = 0;
    this.event = null;
    this.period = 1e12 / (mcu.device.wdtClock ?? CLOCK);   // (ps)
    this.by = mcu.device.wdt;   // (the register of its period)
    if (this.by) mcu.register(this.by, { written: (v, old) => { if (v & ~old & SWDTEN && !mcu.cpu.config.watchdog) this.clear(); else this.setUp(); } });
  }

  get enabled() { return this.mcu.cpu.config.watchdog || (this.by !== null && (this.mcu.get(this.by) & SWDTEN) !== 0); }
  get timeOut() { return this.by ? (32 << Math.min(11, (this.mcu.get(this.by) >> 1) & 15)) * this.period : this.mcu.device.timeOut ?? TIME_OUT; }

  clear() { this.since = this.mcu.eventTime; this.setUp(); }

  /** Its time-out scheduled, as the postscaler is now: what it has counted since it was cleared kept. */
  setUp() {
    this.mcu.cancel(this.event);
    this.event = null;
    if (!this.enabled) return;
    const o = this.mcu.get('OPTION_REG'), rate = o & PSA ? 1 << (o & 7) : 1;
    const { timeOut } = this, outs = Math.floor((this.mcu.eventTime - this.since) / timeOut + 1e-9);
    this.event = this.mcu.scheduleTime(this.since + (Math.floor(outs / rate) + 1) * rate * timeOut, () => {
      this.event = null;
      const { cpu } = this.mcu;
      if (!cpu.sleeping) cpu.say('warning', 'the watchdog timed out: the device resets (CLRWDT in the program\'s loop, or WDTEN off in its configuration word)', 'watchdog');
      const asleep = cpu.sleeping;
      cpu.watchdog();
      if (asleep) this.clear();   // (a reset clears it itself)
    });
  }

  reset() { this.clear(); }
}
