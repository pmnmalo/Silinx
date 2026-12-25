// silinx-pic24/dspic - the dsPIC33EP512MU810's A/D converters (#5506, DS70616G section 23): ADC1, 10 or 12 bits (AD12B), on AN0 to AN31, and
// ADC2, 10 bits, on AN0 to AN15; channel 0 against AVDD or VREF+ (VCFG) and AVSS, or AN1 (CH0NA); ADxCON1's FORM, SSRC (SAMP by the program,
// INT0, Timer3, Timer5, auto-convert), ASAM, SAMP and DONE, which stays set until the next conversion starts; ADxCON2's scan, SMPI,
// BUFM's halves of 8 with BUFS, and ALTS; the sixteen buffers in the order of conversion; IRQ 13 and 21.
//
// Not modelled: channels 1 to 3 (CHPS: said, channel 0 alone converted), the PWM's triggers and the DMA (said), VREF- (taken as AVSS), the
// sample-and-hold's charging (the input is taken at the conversion's start), ADSIDL and Sleep, noise; the internal RC clock's TAD is 250 ns.

const CON1 = 0x20, CON2 = 0x22, CON3 = 0x24, CHS123 = 0x26, CHS0 = 0x28, CSSH = 0x2e, CSSL = 0x30, CON4 = 0x32, BUFS = 16;
// (ADC2's CSSL and CON4: printed at 0x0270 and 0x0272 in the register map, taken at ADC1's offsets)
const UNITS = [{ n: 1, base: 0x0300, irq: 13, inputs: 32 }, { n: 2, base: 0x0340, irq: 21, inputs: 16 }];
const ADON = 0x8000, AD12B = 0x0400, SSRCG = 0x0010, ASAM = 0x0004, SAMP = 0x0002, DONE = 0x0001, AUTO = 7;
const CSCNA = 0x0400, CHPS = 0x0300, BUFS_BIT = 0x0080, BUFM = 0x0002, ALTS = 0x0001, ADDMAEN = 0x0100;
const VDD = 3.3, RC_TAD = 250e-9;
// the analog inputs' pins, AN0 to AN31 (the 100-pin TQFP's)
const AN_PINS = [...Array.from({ length: 16 }, (_, i) => `RB${i}`), 'RC1', 'RC2', 'RC3', 'RC4', 'RE8', 'RE9', 'RA6', 'RA7', ...Array.from({ length: 8 }, (_, i) => `RE${i}`)];
const TRIGGERS = { 1: 'INT0', 2: 'T3', 4: 'T5' };

/** The analog inputs, both converters': the voltages set from outside, else the pins' levels. */
class AnalogInputs {
  constructor(ports) { this.ports = ports; this.volts = new Map(); this.vrefPlus = VDD; }
  /** An input's voltage from now on ('AN5', 1.65). */
  set(an, v) {
    const n = /^AN(\d|[12]\d|3[01])$/.exec(an);
    if (!n) throw new Error(`the dsPIC33EP512MU810 has no analog input '${an}' (AN0-AN31)`);
    this.volts.set(+n[1], Math.max(0, Math.min(VDD, Number(v))));
  }
  /** The voltage on a port pin from now on ('RB5', 1.65), null its level's again; a pin with no analog input: nothing. */
  setPin(pin, v) {
    const n = AN_PINS.indexOf(pin);
    if (n < 0) return;
    if (v == null) this.volts.delete(n); else this.set(`AN${n}`, v);
  }
  get(n) { return this.volts.get(n) ?? (this.ports.level(AN_PINS[n]) ? VDD : 0); }
}

class DspAdc {
  constructor(mcu, analog, { n, base, irq, inputs }) {
    Object.assign(this, { mcu, analog, n, base, irq, inputs, event: null });
    const reg = (off, mask, write) => mcu.register(base + off, { reset: 0, mask, write });
    reg(CON1, n === 1 ? 0xb7ff : 0xb3ff, (v, old) => this.writeCon1(v, old));
    reg(CON2, n === 1 ? 0xe77f : 0xe73f, (v) => { if (v & CHPS && this.bits === 10) this.say(`ADC${n}'s channels 1 to 3 (CHPS): not emulated, only channel 0 is converted`); });
    reg(CON3, 0x9fff);
    reg(CHS123, 0x0707);
    reg(CHS0, 0x9f9f);
    if (n === 1) reg(CSSH, 0xffff);
    reg(CSSL, 0xffff);
    reg(CON4, 0x0107, (v) => { if (v & ADDMAEN) this.say(`ADC${n}'s DMA (ADDMAEN): not emulated, its results go to the buffers`); });
    for (let i = 0; i < BUFS; i++) reg(2 * i, 0);
    this.restart();
    mcu.attach(this);
  }

  say(text) { this.mcu.cpu.say('warning', text, text); }
  get(off) { return this.mcu.get(this.base + off); }
  set(off, v) { this.mcu.set(this.base + off, v); }
  get bits() { return this.get(CON1) & AD12B ? 12 : 10; }
  /** TAD (s): TP · (ADCS + 1), or the internal RC's (ADRC). */
  get tad() { const c = this.get(CON3); return c & 0x8000 ? RC_TAD : ((c & 0xff) + 1) / this.mcu.fpb; }
  // what ends the sampling: 0 the program, AUTO the internal counter, else a trigger's name; null: not emulated
  get source() {
    const c = this.get(CON1), ssrc = (c >> 5) & 7;
    if (c & SSRCG) return null;
    return ssrc === 0 || ssrc === AUTO ? ssrc : TRIGGERS[ssrc] ?? null;
  }

  // its counts from the start: the conversions since the interrupt, the next buffer, scanned input and sample (A)
  restart() {
    this.mcu.cancel(this.event);
    Object.assign(this, { event: null, count: 0, slot: 0, scan: 0, sampleB: false });
  }

  writeCon1(v, old) {
    // (DONE: cleared by the program, never set)
    if (v & DONE && !(old & DONE)) this.set(CON1, v & ~DONE);
    if (!(v & ADON)) { this.mcu.cancel(this.event); this.event = null; return; }
    if (!(old & ADON)) { this.restart(); this.set(CON2, this.get(CON2) & ~BUFS_BIT); }
    if (this.source === null) this.say(`ADC${this.n}'s PWM trigger (SSRC): not emulated, no conversion starts`);
    const rises = (bit) => v & bit && !(old & bit && old & ADON);
    if (rises(SAMP) || (rises(ASAM) && !this.event)) this.sample();
    else if (this.source === 0 && old & SAMP && !(v & SAMP)) this.start();
  }

  // sampling: SAMP set; in auto-convert, SAMC TADs of it
  sample() {
    const mcu = this.mcu;
    this.set(CON1, this.get(CON1) | SAMP);
    if (this.source !== AUTO) return;
    mcu.cancel(this.event);
    this.event = mcu.schedule(mcu.time + ((this.get(CON3) >> 8) & 0x1f) * this.tad * 1e12, () => { this.event = null; this.start(); });
  }

  /** A trigger ('INT0', 'T3', 'T5'): it ends the sampling when it is SSRC's. */
  trigger(source) {
    const c = this.get(CON1);
    if (c & ADON && c & SAMP && this.source === source) this.start();
  }

  // channel 0's inputs: sample A's (the scan's next, or CH0SA) or, every other time with ALTS, sample B's
  channel() {
    const c2 = this.get(CON2), chs = this.get(CHS0), b = (c2 & ALTS) !== 0 && this.sampleB, sel = b ? chs >> 8 : chs;
    this.sampleB = (c2 & ALTS) !== 0 && !b;
    const inputs = ((this.n === 1 ? this.get(CSSH) << 16 : 0) | this.get(CSSL)) >>> 0;
    let plus = sel & 0x1f;
    if (!b && c2 & CSCNA && inputs) {
      while (!((inputs >>> this.scan) & 1)) this.scan = (this.scan + 1) % 32;
      plus = this.scan;
      this.scan = (this.scan + 1) % 32;
    }
    return { plus, minus: sel & 0x80 ? 1 : null };
  }

  // the code of channel 0's voltage in FORM's format
  convert({ plus, minus }) {
    const bits = this.bits, full = 1 << bits, vcfg = this.get(CON2) >> 13, vref = vcfg === 1 || vcfg === 3 ? this.analog.vrefPlus : VDD;
    const v = (plus < this.inputs ? this.analog.get(plus) : 0) - (minus == null ? 0 : this.analog.get(minus));
    const code = Math.max(0, Math.min(full - 1, Math.round(v / vref * full))), form = (this.get(CON1) >> 8) & 3;
    const value = form & 1 ? code - full / 2 : code;
    return (form & 2 ? value << (16 - bits) : value) & 0xffff;
  }

  // the conversion: SAMP and DONE cleared, the input held now, its result after 12 TADs (14 for 12 bits)
  start() {
    const mcu = this.mcu;
    this.set(CON1, this.get(CON1) & ~(SAMP | DONE));
    const result = this.convert(this.channel());
    mcu.cancel(this.event);
    this.event = mcu.schedule(mcu.time + (this.bits === 12 ? 14 : 12) * this.tad * 1e12, () => { this.event = null; this.done(result); });
  }

  // the result to the next buffer, DONE; after SMPI + 1 of them the interrupt, and the first buffer again, or the other half's (BUFM)
  done(result) {
    const c2 = this.get(CON2);
    this.set(2 * this.slot, result);
    this.slot = (this.slot + 1) % BUFS;
    this.set(CON1, this.get(CON1) | DONE);
    if (++this.count > ((c2 >> 2) & 0x1f)) {
      const second = (c2 & BUFM) !== 0 && !(c2 & BUFS_BIT);
      this.count = this.scan = 0;
      this.slot = second ? BUFS / 2 : 0;
      this.set(CON2, second ? c2 | BUFS_BIT : c2 & ~BUFS_BIT);
      this.mcu.cpu.raise(this.irq);
    }
    if (this.get(CON1) & ASAM) this.sample();
  }

  reset() { this.restart(); }
}

/** Both converters: { adcs, analog (their inputs' voltages: analog.set('AN5', 1.65)), trigger(source) }. */
export function createAdcs(mcu, ports) {
  const analog = new AnalogInputs(ports), adcs = UNITS.map((u) => new DspAdc(mcu, analog, u));
  const trigger = (source) => { for (const a of adcs) a.trigger(source); };
  // INT0's active edge (INTCON2's INT0EP: 0 the rising one)
  ports.onLevel((pin, level) => { if (pin === 'RD0' && level != null && level === (mcu.get(mcu.cpu.chip.ints.INTCON2) & 1 ? 0 : 1)) trigger('INT0'); });
  return { adcs, analog, trigger };
}
