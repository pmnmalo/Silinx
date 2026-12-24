// silinx-pic24 - a mid-range PIC's watchdog (#5506, DS39582C section 14.13; the PIC16F62XA's DS40044G section 14.8, #10068): on when the configuration word's WDTEN is,
// its own RC oscillator's time-out (18 ms, parameter 31's typical value: 7 to 33 ms on a real device), times the
// postscaler when PSA gives it that; CLRWDT and SLEEP clear both. It goes on in Sleep and wakes the device.

const TIME_OUT = 18e9, PSA = 0x08;   // (ps)

export class Watchdog {
  constructor(mcu) {
    this.mcu = mcu;
    this.enabled = mcu.cpu.config.watchdog;
    this.since = 0;
    this.event = null;
  }

  clear() { this.since = this.mcu.eventTime; this.setUp(); }

  /** Its time-out scheduled, as the postscaler is now: what it has counted since it was cleared kept. */
  setUp() {
    this.mcu.cancel(this.event);
    this.event = null;
    if (!this.enabled) return;
    const o = this.mcu.get('OPTION_REG'), rate = o & PSA ? 1 << (o & 7) : 1;
    const outs = Math.floor((this.mcu.eventTime - this.since) / TIME_OUT + 1e-9);
    this.event = this.mcu.scheduleTime(this.since + (Math.floor(outs / rate) + 1) * rate * TIME_OUT, () => {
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
