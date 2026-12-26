// silinx-pic24 - the PIC32MX's A/D converter (#5506, DS61104E, the data sheet's section 22): 10 bits of AN0 to AN15 (port B's
// pins) between the references that VCFG chooses; a sample begun by the program (SAMP) or by itself (ASAM) and ended by the
// program, INT0's edge, Timer3's period or SAMC periods of its clock (SSRC); 12 periods to convert; its two input selections
// (AD1CHS, ALTS), the scan (CSCNA, AD1CSSL), the results in ADC1BUF0 to ADC1BUFF, in one buffer or two (BUFM), in FORM's eight
// formats; its request each SMPI + 1 conversions, which with CLRASAM ends the automatic samples.
//
// An input's voltage is what setAnalog() gives, else its pin's level, 0 or 3.3 V; a digital pin's (AD1PCFG) is AVSS's.
//
// Not modelled: the sample capacitor's charge (the voltage is the one at the sample's end), the errors, OFFCAL's own (it reads 0).

const BASE = 0x09000, VDD = 3.3, RC_TAD = 250e-9, TAD_MIN = 65e-9, CONVERT = 12;
const ON = 0x8000, SIDL = 0x2000, CLRASAM = 0x10, ASAM = 4, SAMP = 2, DONE = 1;
const OFFCAL = 0x1000, CSCNA = 0x400, BUFS = 0x80, BUFM = 2, ALTS = 1, ADRC = 0x8000;
const VREF_PLUS = 'RA10', VREF_MINUS = 'RA9';

export class Adc {
  constructor(mcu) {
    const { sfrs, interrupts, timers } = mcu;
    this.mcu = mcu;
    this.volts = new Map();     // pin -> its voltage from outside
    this.con1 = sfrs.define('AD1CON1', BASE, { bits: 0xa7f7, written: (v, old) => this.written(v, old) });
    this.con2 = sfrs.define('AD1CON2', BASE + 0x10, { bits: 0xf43f, read: (v) => v | (v & BUFM && this.second ? BUFS : 0) });
    this.con3 = sfrs.define('AD1CON3', BASE + 0x20, { bits: 0x9fff });
    this.chs = sfrs.define('AD1CHS', BASE + 0x40, { bits: 0x8f8f0000 });
    this.scan = sfrs.define('AD1CSSL', BASE + 0x50, { bits: 0xffff });
    this.buffer = Array.from({ length: 16 }, (_, i) => sfrs.define(`ADC1BUF${i.toString(16).toUpperCase()}`, BASE + 0x70 + 16 * i, { plain: true, bits: 0 }));
    this.sampled = () => this.convert();
    this.converted = () => this.finish();
    timers.onPeriod((n) => { if (n === 3) this.trigger(2); });
    interrupts.onExternal((n) => { if (n === 0) this.trigger(1); });
    this.reset();
  }

  reset() {
    this.stop();
    Object.assign(this, { count: 0, second: false, muxB: false, scanned: -1, stopped: false });
  }
  stop() {
    this.mcu.cpu.clearClockEvent(this.sampled);
    this.mcu.cpu.clearClockEvent(this.converted);
    this.state = 'off';         // 'sampling', 'converting'
  }

  /** An input's voltage from outside, by its pin; null: the pin's level again. */
  setAnalog(pin, volts) { this.mcu.ports.pin(pin); if (volts == null) this.volts.delete(pin); else this.volts.set(pin, volts); }
  voltage(pin) { return this.volts.get(pin) ?? (this.mcu.ports.level(pin) === 1 ? VDD : 0); }
  /** AN`n`'s: none on a digital pin. */
  input(n) { return (this.mcu.ports.pcfg.value >> n) & 1 ? 0 : this.voltage(`RB${n}`); }

  /** The converter's clock's period, in cycles of SYSCLK. */
  get tad() { return this.con3.value & ADRC ? RC_TAD * this.mcu.clock.hz : 2 * this.mcu.clock.pb * ((this.con3.value & 0xff) + 1); }
  get source() { return (this.con1.value >> 5) & 7; }

  written(v, old) {
    if (!(old & DONE)) v = this.con1.value &= ~DONE;   // (a program only clears it)
    if (!(v & ON)) { this.stop(); this.con1.value &= ~SAMP; this.count = 0; this.second = false; this.muxB = false; this.scanned = -1; return; }
    if (this.stopped) return;
    if (!(old & ON)) {
      const ns = this.tad / this.mcu.clock.hz;
      if (ns < TAD_MIN * 0.999) this.mcu.cpu.say('warning', `the A/D converter's clock period (ADCS) is ${+(ns * 1e9).toFixed(1)} ns: the data sheet asks for 65 ns at least`, 'tad');
    }
    if (this.state === 'sampling' && old & SAMP && !(v & SAMP)) {
      if (this.source === 0) this.convert(); else this.stop();
      return;
    }
    if (this.state === 'converting') { this.con1.value &= ~SAMP; return; }
    if (this.state !== 'sampling' && v & (ASAM | SAMP)) this.sample();
  }

  /** The input is connected: until the program, an event, or SAMC periods. */
  sample() {
    this.state = 'sampling';
    this.con1.value |= SAMP;
    if (this.con1.value & ASAM) this.con1.value &= ~DONE;
    if (this.source === 7) this.mcu.cpu.addClockEvent(this.sampled, Math.max(1, (this.con3.value >> 8) & 31) * this.tad);
  }
  trigger(source) { if (this.state === 'sampling' && this.source === source && !this.stopped) this.convert(); }

  /** The sample is taken, and converted. */
  convert() {
    this.mcu.cpu.clearClockEvent(this.sampled);
    this.state = 'converting';
    this.con1.value &= ~SAMP;
    this.code = this.measure();
    this.mcu.cpu.addClockEvent(this.converted, CONVERT * this.tad);
  }

  /** The next sample's inputs, by ALTS and the scan, and what they give: 0 to 1023. */
  measure() {
    const c2 = this.con2.value, chs = this.chs.value >>> (this.muxB ? 24 : 16), vcfg = (c2 >> 13) & 7;
    let plus = chs & 15;
    if (!this.muxB && c2 & CSCNA && this.scan.value) {
      do this.scanned = (this.scanned + 1) & 15; while (!((this.scan.value >> this.scanned) & 1));
      plus = this.scanned;
    }
    if (c2 & ALTS) this.muxB = !this.muxB; else this.muxB = false;
    const high = vcfg === 1 || vcfg === 3 ? this.voltage(VREF_PLUS) : VDD, low = vcfg === 2 || vcfg === 3 ? this.voltage(VREF_MINUS) : 0;
    if (c2 & OFFCAL || high <= low) return 0;
    const v = this.input(plus) - (chs & 0x80 ? this.input(1) : low);
    return Math.max(0, Math.min(1023, Math.floor(v / (high - low) * 1024 + 0.5)));
  }

  finish() {
    const c2 = this.con2.value, half = c2 & BUFM ? 8 : 16, base = c2 & BUFM && this.second ? 8 : 0;
    this.buffer[base + (this.count % half)].value = this.format(this.code);
    this.con1.value |= DONE;
    this.state = 'off';
    if (++this.count > ((c2 >> 2) & 15)) {
      this.count = 0;
      this.scanned = -1;
      this.second = (c2 & BUFM) !== 0 && !this.second;
      if (this.con1.value & CLRASAM) this.con1.value &= ~ASAM;
      this.mcu.interrupts.raise('AD1');
    }
    if (this.con1.value & ASAM) this.sample();
  }

  /** A result in FORM's format. */
  format(code) {
    const f = (this.con1.value >> 8) & 7, wide = (f & 4) !== 0, signed = code - 512;
    const v = [code, signed, code << (wide ? 22 : 6), signed << (wide ? 22 : 6)][f & 3];
    return wide ? v | 0 : v & 0xffff;
  }

  /** Asleep but on its own clock, or in Idle with SIDL, it stops: a conversion is given up. */
  power(mode) {
    const stopped = (mode === 'sleep' && !(this.con3.value & ADRC)) || (mode === 'idle' && (this.con1.value & SIDL) !== 0);
    if (stopped === this.stopped) return;
    this.stopped = stopped;
    if (stopped) { this.stop(); this.con1.value &= ~SAMP; } else if (this.con1.value & ON && this.con1.value & ASAM) this.sample();
  }
}
