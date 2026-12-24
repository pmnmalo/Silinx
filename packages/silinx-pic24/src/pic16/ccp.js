// silinx-pic24 - a mid-range PIC's CCP modules as PWMs (#5506, DS39582C section 8.3; #10068, DS40044G section 9.3): the
// PIC16F877A's CCP1 on RC2 and CCP2 on RC1, the PIC16F62XA's CCP1 on RB3, the PIC16F88's on RB0 or, by its
// configuration word's CCPMX, RB3, the PIC16F818's and PIC16F819's on RB2 or RB3, the PIC16F684's on RC5 (device.js), on
// Timer2's period. At each of its matches with PR2 the duty cycle is latched (CCPRxL and CCPxX:CCPxY, 10 bits: CCPRxH and a
// 2-bit latch) and the output set; it is cleared when Timer2, with its two bits more (the Q clock, or the prescaler's), gets to
// the duty: in quarters of an instruction cycle, each edge told at its own time. A duty of 0 never sets it, one longer than
// the period never clears it. The output takes the place of the port's latch: the pin shows it when TRIS makes it an output.
//
// The edges are at whole cycles for the program (what it reads on the pin), to the quarter for who listens to the pin.
//
// The PIC16F684's is an enhanced one (DS41202F section 11.4): its single output, active-high or active-low (CCP1M 1110 and 1111), is.
//
// Not modelled: its bridges, their dead band (P1M other than 00, said) and its automatic shutdown (omits.js); the capture and the compare modes (each said when a program turns it on).

class Ccp {
  constructor(mcu, { n, pin, enhanced = false }) {
    Object.assign(this, { mcu, n, pin, enhanced, port: `TRIS${pin[1]}`, tris: 1 << pin[2] });
    this.clear();
    mcu.register(`CCP${n}CON`, { written: () => this.control() });
    // (read-only in PWM mode, section 8.3.2)
    mcu.register(`CCPR${n}H`, { written: (v, old) => { if (this.on) mcu.cpu.mem[mcu.regs[`CCPR${n}H`]] = old; } });
    mcu.timer2.onMatch(() => this.match());
    mcu.timer2.onChange(() => this.follow());
  }

  clear() {
    this.on = false;
    this.low = 0;       // (1: active-low)
    this.output = 0;
    this.duty = 0;      // the duty cycle latched, 10 bits
    this.fall = null;   // the output's end: { event, at (the cycle, with its quarters) }
    this.checked = false;
  }

  control() {
    const { mcu, n } = this, c = mcu.get(`CCP${n}CON`), mode = c & 15, bridge = this.enhanced ? c >> 6 : 0, on = mode >= 12 && !bridge, low = this.enhanced && mode >= 14 ? 1 : 0;
    if (mode >= 12 && bridge) {
      mcu.cpu.say('warning', `CCP${n}'s PWM on more than one output (P1M ${bridge.toString(2).padStart(2, '0')}) is not emulated: its pins stay ports`, `ccp${n}-bridge`);
    } else if (mode && !on) {
      const what = this.enhanced && mode === 2 ? 'the compare' : mode < 4 ? 'a reserved' : mode < 8 ? 'the capture' : 'the compare';
      mcu.cpu.say('warning', `CCP${n} in ${what} mode (CCP${n}M ${mode.toString(2).padStart(4, '0')}) is not emulated: ${this.pin} stays a port`, `ccp${n}-${what}`);
    }
    if (on === this.on) {
      if (on && low !== this.low) { this.low = low; this.set(this.output); }
      return;
    }
    this.cancel();
    this.clear();
    this.on = on;
    if (on) this.low = low;
    // (the output latch at 0 until Timer2's next match, not the port's)
    mcu.ports.latch(this.pin, on ? this.low : undefined);
  }

  /** Timer2's match: a new period. */
  match() {
    if (!this.on) return;
    const { mcu, n } = this, high = mcu.get(`CCPR${n}L`);
    if (this.fall) this.end();   // (due within the cycle before)
    this.duty = high << 2 | (mcu.get(`CCP${n}CON`) >> 4 & 3);
    mcu.cpu.mem[mcu.regs[`CCPR${n}H`]] = high;
    if (!this.checked && mcu.get(this.port) & this.tris) mcu.cpu.say('warning', `CCP${n}'s PWM runs with ${this.pin} an input in ${this.port}: the pin does not show it`, `ccp${n}-tris`);
    this.checked = true;
    this.set(this.duty ? 1 : 0);
    this.follow();
  }

  /** Timer2's count from now on: when it gets to the duty. */
  follow() {
    if (this.fall && this.fall.at <= this.mcu.cpu.now) this.end();
    this.cancel();
    if (!this.on || !this.output) return;
    const { counter } = this.mcu.timer2, { now } = this.mcu.cpu;
    const left = counter.left(this.duty / 4);
    if (left === null) return;
    const at = now + left;
    this.fall = { at, event: this.mcu.schedule(Math.ceil(at), () => this.end()) };
  }

  end() { const { at } = this.fall; this.cancel(); this.set(0, at); }
  set(value, at = this.mcu.cpu.now) { this.output = value; this.mcu.ports.latch(this.pin, value ^ this.low, this.mcu.timeAt(at)); }
  cancel() { if (this.fall) this.mcu.cancel(this.fall.event); this.fall = null; }
  reset() { this.cancel(); this.clear(); this.mcu.ports.latch(this.pin, undefined); }
}

/** The device's, by their number. */
export const createCcps = (mcu) => mcu.device.ccps.map(({ n, pin, other, enhanced }) => new Ccp(mcu, { n, enhanced, pin: mcu.cpu.config.ccpOther ? other : pin }));
