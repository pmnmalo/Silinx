// silinx-pic24 - the PIC18FXX2's watchdog (#5506, DS39564C section 19.2): on by the configuration's WDTEN or by WDTCON's SWDTEN,
// its own RC oscillator's time-out (18 ms, parameter 31's typical value: 7 to 33 ms on a real device) times the configuration's
// postscaler. CLRWDT and SLEEP clear both; turned on by SWDTEN, it counts from then. It goes on in Sleep and wakes the device.

const TIME_OUT = 18e9, SWDTEN = 0x01;   // (ps)

export class Watchdog {
  constructor(mcu) {
    this.mcu = mcu;
    this.event = null;
    mcu.register('WDTCON', { written: (v, old) => { if ((v ^ old) & SWDTEN && !mcu.cpu.config.watchdog) this.clear(); } });
  }
  get enabled() { return this.mcu.cpu.config.watchdog || (this.mcu.get('WDTCON') & SWDTEN) !== 0; }

  clear() {
    const { mcu } = this, { cpu } = mcu;
    mcu.cancel(this.event);
    this.event = !this.enabled ? null : mcu.scheduleTime(mcu.eventTime + TIME_OUT * cpu.config.watchdogPostscaler, () => {
      this.event = null;
      const asleep = cpu.sleeping;
      if (!asleep) cpu.say('warning', 'the watchdog timed out: the device resets (CLRWDT in the program\'s loop, or the watchdog off: WDTEN in its configuration, SWDTEN)', 'watchdog');
      cpu.watchdog();
      if (asleep) this.clear();   // (a reset clears it itself)
    });
  }

  reset() { this.clear(); }
}
