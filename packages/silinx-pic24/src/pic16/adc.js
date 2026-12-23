// silinx-pic24 - the PIC16F877A's 10-bit A/D converter (#5506, DS39582C section 11): its eight channels, its references
// (VDD and VSS, or RA3 and RA2: ADCON1's PCFG), its clock (Fosc / 2 to / 64, or its own RC, 4 us typical), GO/DONE, ADIF, the
// result's two justifications, Sleep. A conversion is 12 TAD (section 11.2; one cycle more on the RC clock, section 11.5).
//
// A pin converts the level the device drives on it, else the voltage given to it (setAnalog), else its level's from
// outside; floating, 0 V. The channel is sampled when the conversion starts.
//
// Where the data sheet is silent: a voltage is its code's from the code's own LSb up (floor), the converter ideal; ADON
// cleared in a conversion, or a SLEEP that aborts it, clears GO/DONE; GO/DONE set with ADON 0 stays set.
//
// Not modelled: the holding capacitor's charge (a conversion too soon after its channel was selected is said, its result
// the pin's voltage), the converter's errors, the reference's range (under 2 V said).

import { ANALOG_PINS } from './ports.js';

const ADON = 0x01, GO = 0x04, CHS = 0x38, ADFM = 0x80, ADCS2 = 0x40, ADIF = 0x40;
// ADCS1:ADCS0's divisors of Fosc, without and with ADCS2 (register 11-1; 11: the RC clock)
const DIVISORS = [[2, 8, 32, null], [4, 16, 64, null]];
const RC_TAD = 4e6, MIN_TAD = 1.6e6, MIN_ACQUISITION = 10e6;   // (ps; tables 17-15: 130, 132)
// PCFG3:PCFG0 with RA3 as VREF+ and RA2 as VREF- (register 11-2)
const VREF_PLUS = new Set([1, 3, 5, 8, 10, 11, 12, 13, 15]), VREF_MINUS = new Set([8, 11, 12, 13, 15]);

export class Adc {
  constructor(mcu) {
    this.mcu = mcu;
    this.volts = new Map();   // pin -> its voltage from outside
    this.running = null;      // the conversion: { event, code, rc }
    this.since = 0;           // (the cycle its channel was selected at, or it was turned on)
    mcu.register('ADCON0', { written: (v, old) => this.control(v, old) });
  }

  /** A pin's voltage from outside (V; null: none, its level's). */
  setAnalog(pin, volts) {
    if (!ANALOG_PINS.includes(pin)) throw new Error(`${pin} is not an analog pin of the PIC16F877A (${ANALOG_PINS.join(', ')})`);
    if (volts == null) this.volts.delete(pin); else this.volts.set(pin, Number(volts));
  }

  /** A pin's voltage as the converter sees it. */
  voltage(pin) {
    const { ports, vdd } = this.mcu, driven = ports.driven.get(pin);
    if (driven != null) return driven ? vdd : 0;
    return Math.max(0, Math.min(vdd, this.volts.get(pin) ?? (ports.value(pin) ? vdd : 0)));
  }

  get references() {
    const pcfg = this.mcu.get('ADCON1') & 15;
    return { low: VREF_MINUS.has(pcfg) ? this.voltage('RA2') : 0, high: VREF_PLUS.has(pcfg) ? this.voltage('RA3') : this.mcu.vdd };
  }

  // ADCON0 written
  control(v, old) {
    const { now } = this.mcu.cpu;
    if (v & ADON && (!(old & ADON) || (v ^ old) & CHS)) this.since = now;
    if (this.running) {
      if ((v & (GO | ADON)) !== (GO | ADON)) this.abort();
    } else if (v & GO && !(v & ADON)) {
      this.mcu.cpu.say('warning', 'ADCON0\'s GO set with the A/D converter off (ADON 0): no conversion', 'adc-off');
    } else if (v & GO) this.start();
  }

  start() {
    const { mcu } = this, c = mcu.get('ADCON0'), pin = ANALOG_PINS[(c & CHS) >> 3];
    const divisor = DIVISORS[mcu.get('ADCON1') & ADCS2 ? 1 : 0][c >> 6], tad = divisor ? divisor * mcu.cyclePs / 4 : RC_TAD;
    const us = (ps) => +(ps / 1e6).toFixed(2), waited = (mcu.cpu.now - this.since) * mcu.cyclePs, { low, high } = this.references;
    if (tad < MIN_TAD) mcu.cpu.say('warning', `the A/D converter's clock is too fast: TAD ${us(tad)} us (Fosc / ${divisor}), 1.6 us at least`, 'adc-tad');
    if (waited < MIN_ACQUISITION) mcu.cpu.say('warning', `an A/D conversion of ${pin} ${us(waited)} us after its channel was selected: it needs 10 us at least to acquire it`, 'adc-acquisition');
    if (high - low < 2) mcu.cpu.say('warning', `the A/D converter's reference is ${+(high - low).toFixed(2)} V: 2 V at least`, 'adc-reference');
    const code = high > low ? Math.max(0, Math.min(1023, Math.floor((this.voltage(pin) - low) / (high - low) * 1024 + 1e-9))) : 0;
    const cycles = Math.ceil(12 * tad / mcu.cyclePs - 1e-6) + (divisor ? 0 : 1);
    this.running = { code, rc: !divisor, event: mcu.schedule(mcu.cpu.now + cycles, () => this.done()) };
  }

  done() {
    const { mcu } = this, { mem } = mcu.cpu, { code } = this.running, right = mcu.get('ADCON1') & ADFM;
    this.running = null;
    mem[mcu.regs.ADRESH] = right ? code >> 8 : code >> 2;
    mem[mcu.regs.ADRESL] = right ? code & 0xff : (code & 3) << 6;
    mem[mcu.regs.ADCON0] &= ~GO;
    mcu.cpu.setFlag(mcu.regs.PIR1, ADIF);
  }

  // the conversion stopped, ADRESH and ADRESL as they were
  abort() {
    this.mcu.cancel(this.running.event);
    this.running = null;
    this.mcu.cpu.mem[this.mcu.regs.ADCON0] &= ~GO;
  }

  // (only the RC clock goes on asleep, section 11.5)
  sleep() { if (this.running && !this.running.rc) this.abort(); }
  reset() { if (this.running) this.abort(); this.since = this.mcu.cpu.now; }
}
