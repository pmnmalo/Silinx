// silinx-pic24 - the PIC18FXX2's I/O ports (#5506, DS39564C section 9): PORTA to PORTE, each with its TRIS and its latch, LAT;
// the analog pins (ADCON1's PCFG), PORTB's pull-ups, INT0 to INT2's edges and the PORTB change interrupt. A port read is its
// pins' levels, a write of PORT or of LAT its latch, LAT read the latch: a read-modify-write of LAT leaves the other pins'
// values, of PORT puts their levels in it. A pin's level: a peripheral's output, else its latch (or the one a CCP module puts
// in its place) when TRIS makes it an output (RA4's 1 released: an open drain), else what drives it from outside, else a
// pull-up, else floating (0). RA6 is the oscillator's but in the modes that give it to the port (it reads as 0 then).
//
// Its methods for a board and for the peripherals are the mid-range's (../pic16/ports.js), whose A/D converter, MSSP, USART
// and Timer2 work on it as they are.
//
// Where the data sheet is silent: an analog pin's digital buffer is off for the peripherals and the interrupts too; RB5 with
// low-voltage programming on still reads its level. MOVFF from PORTB ends the change interrupt's mismatch as any read.
//
// Not modelled: the pins' voltages and currents, the Schmitt triggers, the clock out on RA6, the Parallel Slave Port (said when
// it is turned on).

const RBPU = 0x80, PSPMODE = 0x10, T1OSCEN = 0x08, RBIF = 0x01;
// INT0 to INT2: the pin, its edge's bit in INTCON2 (1: rising), its flag
const EXTERNAL = [['RB0', 0x40, 'INTCON', 0x02], ['RB1', 0x20, 'INTCON3', 0x01], ['RB2', 0x10, 'INTCON3', 0x02]];
// register 17-2: how PCFG3:PCFG0 leave AN0 to AN7, a bit each that is analog (a reference's pin too)
const ANALOG = [0xff, 0xff, 0x1f, 0x1f, 0x0b, 0x0b, 0, 0, 0xff, 0x3f, 0x3f, 0x3f, 0x1f, 0x0f, 0x01, 0x0d];

export class Ports {
  constructor(mcu) {
    this.mcu = mcu;
    const { ports, analogPins, lvpPin } = mcu.device, { lowVoltageProgramming, debugger: icd, ra6 } = mcu.cpu.config;
    this.analogPins = analogPins;
    this.pins = Object.entries(ports).flatMap(([p, n]) => Array.from({ length: n }, (_, bit) => ({ name: `R${p}${bit}`, port: p, bit })));
    this.byName = new Map(this.pins.map((p) => [p.name, p]));
    this.inputs = new Map();      // pin -> its level from outside (0, 1; null: nothing drives it)
    this.overrides = new Map();   // pin -> a peripheral's output (0, 1, null: released)
    this.latches = new Map();     // pin -> a peripheral's latch in the place of the port's (0, 1), TRIS's still
    this.levels = new Map(this.pins.map((p) => [p.name, 0]));
    this.seen = new Map(this.levels);      // (the levels as the digital buffers give them)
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
    // the pins the configuration takes from the port
    this.oscillator = ra6 ? null : 'RA6';
    this.programming = lowVoltageProgramming ? lvpPin : null;
    this.taken = { ...(lowVoltageProgramming ? { [lvpPin]: 'low-voltage programming (LVP)' } : {}), ...(icd ? { RB6: 'the in-circuit debugger', RB7: 'the in-circuit debugger' } : {}) };
    for (const p of Object.keys(ports)) this.registers(p);
    mcu.register('ADCON1', { written: () => this.update() });
    mcu.register('INTCON2', { written: () => this.update() });
    // (a mismatch goes on setting RBIF until PORTB is read, section 9.2)
    mcu.register('INTCON', { written: () => this.compareB() });
  }

  registers(p) {
    const { mcu } = this, { cpu, regs } = mcu, port = regs[`PORT${p}`];
    mcu.register(`PORT${p}`, { read: () => this.read(p) });
    // (PORTB's mismatch: ended by a read, an instruction's before its write too; MOVFF has none, section 9.2)
    cpu.writeHooks[port] = (v) => {
      cpu.mem[regs[`LAT${p}`]] = v & mcu.device.writable[port];
      this.update();
      return true;
    };
    mcu.register(`LAT${p}`, { written: () => this.update() });
    mcu.register(`TRIS${p}`, { written: (v, old) => {
      if (p === 'E' && v & ~old & PSPMODE) cpu.say('warning', 'the Parallel Slave Port (TRISE\'s PSPMODE) is not emulated: PORTD and PORTE stay ports', 'psp');
      this.update();
    } });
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
    this.inputs.set(pin, value == null ? null : value ? 1 : 0);
    this.update();
  }
  /** An analog pin's voltage from outside (V; null: none, its level's), from now on. */
  setAnalog(pin, volts) {
    if (!this.analogPins.includes(pin)) throw new Error(`${pin} is not an analog pin of the ${this.mcu.device.name} (${this.analogPins.join(', ')})`);
    if (volts == null) this.volts.delete(pin); else this.volts.set(pin, Number(volts));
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
  /** Whether PORTB's weak pull-up is on a pin: an input with RBPU 0, not RB5 with low-voltage programming on (section 9.2). */
  pullsUp({ name, port, bit }) {
    return port === 'B' && name !== this.programming && ((this.mcu.get('TRISB') >> bit) & 1) === 1 && !(this.mcu.get('INTCON2') & RBPU);
  }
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
    const i = this.analogPins.indexOf(pin);
    return i >= 0 && ((ANALOG[this.mcu.get('ADCON1') & 15] >> i) & 1) === 1;
  }
  // (Timer1's oscillator makes its two pins inputs that read as 0, section 11.1)
  isTimer1Oscillator(pin) { const { clock, crystal } = this.mcu.device.timer1; return (pin === clock || pin === crystal) && (this.mcu.get('T1CON') & T1OSCEN) !== 0; }

  read(port) {
    let v = 0;
    for (const { name, port: p, bit } of this.pins) if (p === port && this.seen.get(name) && name !== this.oscillator && !this.isTimer1Oscillator(name)) v |= 1 << bit;
    if (port === 'B') this.lastB = v;
    return v;
  }

  output({ name, port, bit }) {
    if (this.overrides.has(name)) return this.overrides.get(name);
    if ((this.mcu.get(`TRIS${port}`) >> bit) & 1 || name === this.oscillator || this.isTimer1Oscillator(name)) return null;
    if (this.taken[name]) {
      this.mcu.cpu.say('warning', `${name} is ${this.taken[name]}'s in the configuration: the program does not drive it`, `taken-${name}`);
      return null;
    }
    const v = this.latches.get(name) ?? ((this.mcu.get(`LAT${port}`) >> bit) & 1);
    return name === this.mcu.device.openDrain && v ? null : v;
  }

  /** Every pin again: its output told when it changed, then its level to those who watch it. */
  update(t = this.mcu.eventTime) {
    const changed = [], read = [], { mcu } = this;
    for (const p of this.pins) {
      const { name } = p, out = this.output(p);
      if (out !== this.driven.get(name)) { this.driven.set(name, out); for (const fn of this.listeners) fn(name, out, t); }
      const offer = out ?? (this.boardLows.has(name) ? 0 : this.pulled(name) ? 1 : null);
      if (offer !== this.offered.get(name)) { this.offered.set(name, offer); for (const fn of this.offers) fn(name, offer, t); }
      const level = this.value(name) ?? 0, seen = this.isAnalog(name) ? 0 : level;
      if (level !== this.levels.get(name)) { this.levels.set(name, level); changed.push([name, level]); }
      if (seen !== this.seen.get(name)) { this.seen.set(name, seen); read.push([name, seen]); }
    }
    for (const [name, level] of changed) for (const fn of this.watchers.get(name) ?? []) fn(level);
    for (const [name, level] of read) {
      for (const [pin, edge, reg, flag] of EXTERNAL) if (name === pin && level === (mcu.get('INTCON2') & edge ? 1 : 0)) mcu.cpu.setFlag(mcu.regs[reg], flag);
      for (const fn of this.readers.get(name) ?? []) fn(level);
    }
    this.compareB();
  }

  // RB7 to RB4, those that are inputs, against PORTB as last read (section 9.2)
  compareB() {
    let v = 0;
    for (let bit = 4; bit < 8; bit++) v |= this.seen.get(`RB${bit}`) << bit;
    if ((v ^ this.lastB) & this.mcu.get('TRISB') & 0xf0) this.mcu.cpu.setFlag(this.mcu.regs.INTCON, RBIF);
  }

  reset() { this.overrides.clear(); this.latches.clear(); this.update(); }
}
