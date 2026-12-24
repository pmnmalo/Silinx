// silinx-pic24 - a mid-range PIC's I/O ports, its device's (device.js; #5506, DS39582C section 4; #10068, DS40044G section
// 5): PORTA to PORTE, or PORTA and PORTB, and their TRIS, the analog pins (ADCON1's PCFG, or the comparators' mode), PORTB's
// pull-ups, RB0/INT's edge (section 14.11.1) and the PORTB change interrupt. A port read is its
// pins' levels, a write its latch (so a read-modify-write puts the pins' levels in it, section 15.1). A pin's level: a
// peripheral's output, else its latch (or the one a CCP module puts in its place) when TRIS makes it an output (RA4's 1
// released: an open drain), else what drives it from outside, else PORTB's pull-up or the board's, else floating (0).
//
// On the PIC16F62XA: RA5 is an input only, or MCLR (0 from outside resets the device), RA6 and RA7 the oscillator's when
// the configuration word gives them to it (TRISA is then ignored and they read as 0; a clock out on RA6 is not shown).
// Where its data sheet is silent: RA5 as MCLR reads as 0; MCLR held at 0 is one reset, when it falls.
//
// The PIC16F88's (DS30487D section 5): the same, RA4 no open drain; its analog pins ANSEL's, or the comparators' mode's. An
// analog pin's digital buffer is off for what counts or watches it too (figures 5-4 and 5-14).
//
// Not modelled: the pins' voltages and currents, the Schmitt triggers, the Parallel Slave Port (said when it is
// turned on), the PIC16F877A's comparators' analog modes (CMCON).

const RBPU = 0x80, INTEDG = 0x40, INTF = 0x02, RBIF = 0x01, PSPMODE = 0x10, T1OSCEN = 0x08;
// register 11-2: how PCFG3:PCFG0 leave AN0 to AN7, a bit each that is analog (a reference's pin too)
const ANALOG = [0xff, 0xff, 0x1f, 0x1f, 0x0b, 0x0b, 0, 0, 0xff, 0x3f, 0x3f, 0x3f, 0x1f, 0x0f, 0x01, 0x0d];
// (DS40044G figure 10-1: how CM2:CM0 leave RA0 to RA3, a bit each that is analog)
const COMPARED = [0xf, 0xf, 0xf, 0x7, 0xf, 0x6, 0x7, 0];
// the oscillators that take RA7, and RA6 too (register 14-1)
const ON_RA7 = new Set(['LP', 'XT', 'HS', 'EC', 'RC']), ON_RA6 = new Set(['LP', 'XT', 'HS']);

export class Ports {
  constructor(mcu) {
    this.mcu = mcu;
    const { ports, analogPins, lvpPin, inputOnly } = mcu.device;
    this.analogPins = analogPins;
    this.pins = Object.entries(ports).flatMap(([p, n]) => Array.from({ length: n }, (_, bit) => ({ name: `R${p}${bit}`, port: p, bit })));
    this.byName = new Map(this.pins.map((p) => [p.name, p]));
    this.inputs = new Map();      // pin -> its level from outside (0, 1; null: nothing drives it)
    this.overrides = new Map();   // pin -> a peripheral's output (0, 1, null: released)
    this.latches = new Map();     // pin -> a peripheral's latch in the place of the port's (0, 1), TRIS's still
    this.levels = new Map(this.pins.map((p) => [p.name, 0]));
    this.seen = new Map(this.levels);   // (the levels as the digital buffers give them)
    this.driven = new Map(this.pins.map((p) => [p.name, null]));
    this.offered = new Map(this.driven);   // (the same with a pull-up's 1 where nothing drives)
    this.volts = new Map();       // an analog pin's voltage from outside
    this.boardPulls = new Set();  // the pins the board pulls up
    this.boardLows = new Set();   // the pins a part of the board holds low (an open drain's)
    this.listeners = [];          // fn(pin, value, t): what the device drives (null: nothing)
    this.offers = [];             // the same of `offered`
    this.watchers = new Map();    // pin -> [fn(level)]
    this.readers = new Map();     // (the same of `seen`: the device's own peripherals)
    this.lastB = 0;               // PORTB as last read (the change interrupt's comparison)
    // the pins the configuration word takes from the port (register 14-1)
    const { lowVoltageProgramming, debugger: icd, oscillator, clockOut, masterClear } = mcu.cpu.config;
    this.mclr = masterClear ? inputOnly : null;
    this.oscillators = new Set(!mcu.device.internalOscillator ? [] : [...(ON_RA7.has(oscillator) ? ['RA7'] : []), ...(clockOut || ON_RA6.has(oscillator) ? ['RA6'] : [])]);
    this.programming = lowVoltageProgramming ? lvpPin : null;
    this.taken = { ...(lowVoltageProgramming ? { [lvpPin]: 'low-voltage programming (LVP)' } : {}), ...(icd ? { RB6: 'the in-circuit debugger', RB7: 'the in-circuit debugger' } : {}) };
    for (const p of Object.keys(ports)) {
      mcu.register(`PORT${p}`, { read: () => this.read(p), written: () => this.update() });
      mcu.register(`TRIS${p}`, { written: (v, old) => {
        if (p === 'E' && v & ~old & PSPMODE) mcu.cpu.say('warning', 'the Parallel Slave Port (TRISE\'s PSPMODE) is not emulated: PORTD and PORTE stay ports', 'psp');
        this.update();
      } });
    }
    if (mcu.device.analogBy !== 'CMCON') mcu.register(mcu.device.analogBy, { written: () => this.update() });
    // (a mismatch goes on setting RBIF until PORTB is read, register 2-3)
    mcu.register('INTCON', { written: () => { mcu.cpu.irqDirty = true; this.compareB(); } });
  }

  /** What the device drives, each change: fn(pin, value, t), t in ps. */
  onChange(fn) { this.listeners.push(fn); }
  /** As onChange, a pin nothing drives but a pull-up (PORTB's, the board's) at 1: pulled(pin) says so. */
  onOffer(fn) { this.offers.push(fn); }
  /** A pin's level, each change: fn(level). */
  onLevel(pin, fn) { this.watch(this.watchers, pin, fn); }
  /** As onLevel, as the pin's digital buffer gives it to the device's peripherals: 0 while the pin is analog. */
  onInput(pin, fn) { this.watch(this.readers, pin, fn); }
  watch(list, pin, fn) { if (!list.has(pin)) list.set(pin, []); list.get(pin).push(fn); }

  /** A pin's level from outside from now on (null: nothing drives it). */
  setInput(pin, value) {
    if (!this.byName.has(pin)) throw new Error(`the ${this.mcu.device.name} has no pin '${pin}'`);
    const was = this.inputs.get(pin) ?? null, v = value == null ? null : value ? 1 : 0;
    this.inputs.set(pin, v);
    this.update();
    if (pin === this.mclr && v === 0 && was !== 0) this.mcu.masterClear();
  }
  /** An analog pin's voltage from outside (V; null: none, its level's), from now on. */
  setAnalog(pin, volts) {
    if (!this.analogPins.includes(pin)) throw new Error(`${pin} is not an analog pin of the ${this.mcu.device.name} (${this.analogPins.join(', ')})`);
    if (volts == null) this.volts.delete(pin); else this.volts.set(pin, Number(volts));
    this.mcu.comparators?.compare();
  }
  /** An analog pin's voltage: the level the device drives on it, else the one given to it, else its level's from outside;
   *  floating, 0 V. */
  voltage(pin) {
    const { vdd } = this.mcu, driven = this.driven.get(pin);
    if (driven != null) return driven ? vdd : 0;
    return Math.max(0, Math.min(vdd, this.volts.get(pin) ?? (this.value(pin) ? vdd : 0)));
  }
  /** A pin given to a peripheral that drives it (undefined: back to the port). */
  override(pin, value) { if (value === undefined) this.overrides.delete(pin); else this.overrides.set(pin, value); this.update(); }
  /** A pin's latch a peripheral's (undefined: the port's again), since t (ps, within the cycle that ends now). */
  latch(pin, value, t) { if (value === undefined) this.latches.delete(pin); else this.latches.set(pin, value); this.update(t); }

  level(pin) { return this.levels.get(pin); }
  /** Whether PORTB's weak pull-up is on a pin: an input with RBPU 0 (not the PIC16F62XA's RB4 with low-voltage programming
   *  on, nor its change interrupt then: table 5-3). */
  pullsUp({ name, port, bit }) { return port === 'B' && !(name === 'RB4' && name === this.programming) && ((this.mcu.get('TRISB') >> bit) & 1) === 1 && !(this.mcu.get('OPTION_REG') & RBPU); }
  /** The board's own pull-ups on these pins. */
  pullUp(pins) { for (const pin of pins) this.boardPulls.add(pin); this.update(); }
  /** A pin held low by a part of the board, an open drain (on: false, released). */
  holdLow(pin, on) { if (on === this.boardLows.has(pin)) return; if (on) this.boardLows.add(pin); else this.boardLows.delete(pin); this.update(); }
  /** Whether a pin that the device does not drive is pulled up, by PORTB's pull-up or the board's. */
  pulled(pin) { return this.driven.get(pin) == null && !this.boardLows.has(pin) && (this.boardPulls.has(pin) || this.pullsUp(this.byName.get(pin))); }
  /** What is on a pin: what the device drives, else a part of the board's 0, else what does outside, else a pull-up's 1;
   *  null: floating. */
  value(pin) { return this.driven.get(pin) ?? (this.boardLows.has(pin) ? 0 : null) ?? this.inputs.get(pin) ?? (this.pulled(pin) ? 1 : null); }

  isAnalog(pin) {
    const i = this.analogPins.indexOf(pin), { mcu } = this, by = mcu.device.analogBy;
    if (i < 0) return false;
    const bits = by === 'ADCON1' ? ANALOG[mcu.get(by) & 15] : COMPARED[mcu.get('CMCON') & 7] | (by === 'ANSEL' ? mcu.get(by) : 0);
    return ((bits >> i) & 1) === 1;
  }
  // (the pins that read as 0 whatever is on them, but the analog ones)
  isBlind(pin) { return pin === this.mclr || this.oscillators.has(pin) || this.isTimer1Oscillator(pin); }
  // (Timer1's oscillator makes its two pins inputs that read as 0, section 6.0; DS40044G section 7.0)
  isTimer1Oscillator(pin) { const { clock, crystal } = this.mcu.device.timer1; return (pin === clock || pin === crystal) && (this.mcu.get('T1CON') & T1OSCEN) !== 0; }

  read(port) {
    let v = 0;
    for (const p of this.pins) if (p.port === port && this.levels.get(p.name) && !this.isAnalog(p.name) && !this.isBlind(p.name)) v |= 1 << p.bit;
    if (port === 'B') this.lastB = v;
    return v;
  }

  output({ name, port, bit }) {
    if (this.overrides.has(name)) return this.overrides.get(name);
    if ((this.mcu.get(`TRIS${port}`) >> bit) & 1 || this.isTimer1Oscillator(name) || this.oscillators.has(name)) return null;
    if (this.taken[name]) {
      this.mcu.cpu.say('warning', `${name} is ${this.taken[name]}'s in the configuration word: the program does not drive it`, `taken-${name}`);
      return null;
    }
    const v = this.latches.get(name) ?? ((this.mcu.get(`PORT${port}`) >> bit) & 1);
    return name === this.mcu.device.openDrain && v ? null : v;
  }

  /** Every pin again: its output told when it changed, then its level to those who watch it. */
  update(t = this.mcu.eventTime) {
    const changed = [], read = [];
    for (const p of this.pins) {
      const out = this.output(p), was = this.driven.get(p.name);
      if (out !== was) { this.driven.set(p.name, out); for (const fn of this.listeners) fn(p.name, out, t); }
      const offer = out ?? (this.boardLows.has(p.name) ? 0 : this.pulled(p.name) ? 1 : null);
      if (offer !== this.offered.get(p.name)) { this.offered.set(p.name, offer); for (const fn of this.offers) fn(p.name, offer, t); }
      const level = this.value(p.name) ?? 0;
      if (level !== this.levels.get(p.name)) { this.levels.set(p.name, level); changed.push([p.name, level]); }
      const seen = this.isAnalog(p.name) ? 0 : level;
      if (seen !== this.seen.get(p.name)) { this.seen.set(p.name, seen); read.push([p.name, seen]); }
    }
    for (const [name, level] of changed) for (const fn of this.watchers.get(name) ?? []) fn(level);
    for (const [name, level] of read) {
      if (name === 'RB0' && level === (this.mcu.get('OPTION_REG') & INTEDG ? 1 : 0)) this.mcu.cpu.setFlag(this.mcu.regs.INTCON, INTF);
      for (const fn of this.readers.get(name) ?? []) fn(level);
    }
    this.compareB();
    this.mcu.comparators?.compare();
  }

  // RB7 to RB4, those that are inputs, against PORTB as last read (section 4.2)
  compareB() {
    let v = 0;
    const pins = this.programming === 'RB4' ? 0xe0 : 0xf0;
    for (let bit = 4; bit < 8; bit++) v |= this.seen.get(`RB${bit}`) << bit;
    if ((v ^ this.lastB) & this.mcu.get('TRISB') & pins) this.mcu.cpu.setFlag(this.mcu.regs.INTCON, RBIF);
  }

  reset() { this.overrides.clear(); this.latches.clear(); this.update(); }
}
