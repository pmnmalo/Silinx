// silinx-pic24 - the PIC16F877A's 10-bit A/D converter (#5506, DS39582C section 11), and the PIC16F88's (#10068, DS30487D section
// 12: seven channels, its references by ADCON1's VCFG, its analog pins by ANSEL): its channels, its references
// (VDD and VSS, or RA3 and RA2: ADCON1's PCFG), its clock (Fosc / 2 to / 64, or its own RC, 4 us typical), GO/DONE, ADIF, the
// result's two justifications, Sleep. The PIC12F675's (DS41190G section 7): four channels, ANSEL's analog pins and clock, ADCON0
// with the justification and the reference (VDD or GP1), 11 TAD; the PIC16F676's (DS40039F section 7), eight channels, its clock in ADCON1.
// The PIC16F818's and PIC16F819's (DS39598F section 11) is the PIC16F877A's with its first five channels. The PIC16F684's (DS41202F section 9) is the PIC16F676's.
// A conversion is 12 TAD (section 11.2; one cycle more on the RC clock, section 11.5).
//
// A pin converts the level the device drives on it, else the voltage given to it (setAnalog), else its level's from
// outside; floating, 0 V. The channel is sampled when the conversion starts.
//
// Where the data sheet is silent: a voltage is its code's from the code's own LSb up (floor), the converter ideal; ADON
// cleared in a conversion, or a SLEEP that aborts it, clears GO/DONE; GO/DONE set with ADON 0 stays set.
//
// Not modelled: the holding capacitor's charge (a conversion too soon after its channel was selected is said, its result
// the pin's voltage), the converter's errors, the reference's range (under 2 V said).

const ADON = 0x01, ADFM = 0x80, ADIF = 0x40;
// ADCS1:ADCS0's divisors of Fosc, without and with ADCS2 (register 11-1; 11: the RC clock)
const DIVISORS = [[2, 8, 32, null], [4, 16, 64, null]];
const RC_TAD = 4e6, MIN_TAD = 1.6e6;   // (ps; table 17-15: 130)
// PCFG3:PCFG0 with RA3 as VREF+ and RA2 as VREF- (register 11-2)
const VREF_PLUS = new Set([1, 3, 5, 8, 10, 11, 12, 13, 15]), VREF_MINUS = new Set([8, 11, 12, 13, 15]);

const VCFG_PLUS = 0x20, VCFG_MINUS = 0x10;   // (DS30487D register 12-3)

// where each kind has GO/DONE, the channel (its bits, the lowest), the justification's register, the clock's (register, its three
// bits); how many TAD a conversion takes, and the least time to acquire a channel (ps; tables 17-15 and 12-9: 131, 132)
const MID = { go: 0x04, chs: 0x38, channel: 3, right: 'ADCON1', clock: (mcu) => [mcu.get('ADCON1') & 0x40, mcu.get('ADCON0') >> 6], tads: 12, acquisition: 10e6 };
const SMALL = { go: 0x02, chs: 0x1c, channel: 2, right: 'ADCON0', clock: (mcu) => { const c = mcu.get('ADCON1' in mcu.regs ? 'ADCON1' : 'ANSEL') >> 4; return [c & 4, c & 3]; }, tads: 11, acquisition: 5e6 };

export class Adc {
  constructor(mcu) {
    this.mcu = mcu;
    this.kind = mcu.device.adc === 'ANSEL' ? SMALL : MID;
    this.running = null;      // the conversion: { event, code, rc }
    this.since = 0;           // (the cycle its channel was selected at, or it was turned on)
    mcu.register('ADCON0', { written: (v, old) => this.control(v, old) });
  }

  setAnalog(pin, volts) { this.mcu.ports.setAnalog(pin, volts); }
  /** A pin's voltage as the converter sees it. */
  voltage(pin) { return this.mcu.ports.voltage(pin); }

  get references() {
    if (this.kind === SMALL) return { low: 0, high: this.mcu.get('ADCON0') & 0x40 ? this.voltage(this.mcu.ports.analogPins[1]) : this.mcu.vdd };
    const c = this.mcu.get('ADCON1'), own = this.mcu.device.adc === 'VCFG';
    const minus = own ? c & VCFG_MINUS : VREF_MINUS.has(c & 15), plus = own ? c & VCFG_PLUS : VREF_PLUS.has(c & 15);
    return { low: minus ? this.voltage('RA2') : 0, high: plus ? this.voltage('RA3') : this.mcu.vdd };
  }

  // ADCON0 written
  control(v, old) {
    const { now } = this.mcu.cpu, { go: GO, chs: CHS } = this.kind;
    if (v & ADON && (!(old & ADON) || (v ^ old) & CHS)) this.since = now;
    if (this.running) {
      if ((v & (GO | ADON)) !== (GO | ADON)) this.abort();
    } else if (v & GO && !(v & ADON)) {
      this.mcu.cpu.say('warning', 'ADCON0\'s GO set with the A/D converter off (ADON 0): no conversion', 'adc-off');
    } else if (v & GO) this.start();
  }

  start() {
    const { mcu } = this, c = mcu.get('ADCON0'), { kind } = this, channel = (c & kind.chs) >> kind.channel, pin = mcu.ports.analogPins[channel];
    const [slow, by] = kind.clock(mcu), divisor = DIVISORS[slow ? 1 : 0][by], tad = divisor ? divisor * mcu.cyclePs / 4 : RC_TAD;
    const us = (ps) => +(ps / 1e6).toFixed(2), waited = (mcu.cpu.now - this.since) * mcu.cyclePs, { low, high } = this.references;
    if (tad < MIN_TAD) mcu.cpu.say('warning', `the A/D converter's clock is too fast: TAD ${us(tad)} us (Fosc / ${divisor}), 1.6 us at least`, 'adc-tad');
    if (!pin) mcu.cpu.say('warning', `the ${mcu.device.name}'s A/D converter has no channel ${channel}: it converts 0 V here`, 'adc-channel');
    else if (waited < kind.acquisition) mcu.cpu.say('warning', `an A/D conversion of ${pin} ${us(waited)} us after its channel was selected: it needs ${us(kind.acquisition)} us at least to acquire it`, 'adc-acquisition');
    if (high - low < 2) mcu.cpu.say('warning', `the A/D converter's reference is ${+(high - low).toFixed(2)} V: 2 V at least`, 'adc-reference');
    const code = high > low ? Math.max(0, Math.min(1023, Math.floor(((pin ? this.voltage(pin) : 0) - low) / (high - low) * 1024 + 1e-9))) : 0;
    const cycles = Math.ceil(kind.tads * tad / mcu.cyclePs - 1e-6) + (divisor ? 0 : 1);
    this.running = { code, rc: !divisor, event: mcu.schedule(mcu.cpu.now + cycles, () => this.done()) };
  }

  done() {
    const { mcu } = this, { mem } = mcu.cpu, { code } = this.running, right = mcu.get(this.kind.right) & ADFM;
    this.running = null;
    mem[mcu.regs.ADRESH] = right ? code >> 8 : code >> 2;
    mem[mcu.regs.ADRESL] = right ? code & 0xff : (code & 3) << 6;
    mem[mcu.regs.ADCON0] &= ~this.kind.go;
    mcu.cpu.setFlag(mcu.regs.PIR1, ADIF);
  }

  // the conversion stopped, ADRESH and ADRESL as they were
  abort() {
    this.mcu.cancel(this.running.event);
    this.running = null;
    this.mcu.cpu.mem[this.mcu.regs.ADCON0] &= ~this.kind.go;
  }

  // (only the RC clock goes on asleep, section 11.5)
  sleep() { if (this.running && !this.running.rc) this.abort(); }
  reset() { if (this.running) this.abort(); this.since = this.mcu.cpu.now; }
}
