// silinx-pic24 - a mid-range PIC's timers (#5506; the PIC16F62XA's the same, DS40044G sections 6 to 8, #10068): Timer0 with the prescaler it shares with the watchdog (DS39582C
// section 5), Timer1 (section 6), Timer2 with its period and postscaler (section 7). Each counts lazily: its value
// is computed from the time, its overflow (or its match) a clock event.
//
// Timer1's own oscillator (T1OSCEN) runs at its crystal's frequency when the board has one (crystal()), at once; with
// none its clock is its pin's level (RC1, or RB7), given from outside.
//
// Not modelled: the CCP modules' special event trigger; an external clock's synchronisation delay; a crystal's start-up
// time.

/** A counter behind a prescaler: `raw` is its value times the prescaler's rate plus the prescaler's own count. */
export class Counter {
  /** top(value): what it counts to before 0 again; wrapped(top): it did. */
  constructor(mcu, { top, wrapped }) {
    Object.assign(this, { mcu, top, wrapped });
    this.raw = 0;
    this.rate = 1;
    this.from = null;     // the cycle it counts from (null: no internal clock)
    this.event = null;
    this.due = 0;         // (the cycle of its next wrap)
  }

  rawAt(at) { return this.from === null ? this.raw : this.raw + Math.max(0, at - this.from); }
  get value() { return Math.floor(this.rawAt(this.mcu.cpu.cycles) / this.rate); }

  /** Its value, its prescaler's rate, its prescaler cleared, whether the internal clock counts it: from the cycle `at`. */
  set({ value, rate = this.rate, clear = false, internal = this.from !== null, at = this.mcu.cpu.now }) {
    // (a wrap due at this very cycle, its clock event not run yet: first)
    if (this.event && this.due <= this.mcu.cpu.now) { this.mcu.cancel(this.event); this.wrap(); }
    const raw = this.rawAt(this.mcu.cpu.now), phase = clear ? 0 : (raw % this.rate) % rate;
    this.raw = (value ?? Math.floor(raw / this.rate)) * rate + phase;
    this.rate = rate;
    this.from = internal ? at : null;
    this.schedule();
  }

  schedule() {
    this.mcu.cancel(this.event);
    this.event = null;
    if (this.from === null) return;
    this.due = this.from + this.top(Math.floor(this.raw / this.rate)) * this.rate - this.raw;
    this.event = this.mcu.schedule(this.due, () => this.wrap());
  }

  // back to 0, from the cycle it was due at
  wrap() {
    const top = this.top(Math.floor(this.raw / this.rate));
    this.event = null;
    this.raw = 0;
    this.from = this.due;
    this.schedule();
    this.wrapped(top);
  }

  /** The cycles from now until it counts `value` (its fraction the prescaler's, and the Q clock's); null: not before it wraps,
   *  or it is past it, or no internal clock counts it. */
  left(value) {
    if (this.from === null || value >= this.top(Math.floor(this.raw / this.rate))) return null;
    const left = value * this.rate - this.rawAt(this.mcu.cpu.now) + Math.max(0, this.from - this.mcu.cpu.now);
    return left >= 0 ? left : null;
  }

  /** An external clock's edge (prescalerOnly: the counter itself stopped). */
  count(prescalerOnly = false) {
    const last = (this.raw + 1) % this.rate === 0;
    if (last && prescalerOnly) { this.raw -= this.rate - 1; return; }
    this.raw++;
    const top = this.top(Math.floor((this.raw - 1) / this.rate));
    if (this.raw >= top * this.rate) { this.raw = 0; this.wrapped(top); }
  }
}

const T0CS = 0x20, T0SE = 0x10, PSA = 0x08, TMR0IF = 0x04;

export class Timer0 {
  constructor(mcu) {
    this.mcu = mcu;
    this.counter = new Counter(mcu, { top: () => 0x100, wrapped: () => mcu.cpu.setFlag(mcu.regs.INTCON, TMR0IF) });
    mcu.register('TMR0', {
      read: () => this.counter.value,
      // (its increment inhibited for the two cycles after a write, section 5.0; the prescaler cleared, 5.3)
      written: (v) => this.counter.set({ value: v, clear: true, at: mcu.cpu.now + 2 }),
    });
    mcu.register('OPTION_REG', { written: () => { this.setUp(); mcu.watchdog.setUp(); mcu.ports.update(); } });
    mcu.ports.onInput(mcu.device.timer0, (level) => {
      if (this.option & T0CS && !mcu.cpu.sleeping && level === (this.option & T0SE ? 0 : 1)) this.counter.count();
    });
  }
  get option() { return this.mcu.get('OPTION_REG'); }

  setUp() {
    const o = this.option, internal = !(o & T0CS) && !this.mcu.cpu.sleeping;
    // (a write to OPTION_REG that leaves the clock as it was leaves the two inhibited cycles too)
    const at = internal && this.counter.from !== null ? Math.max(this.counter.from, this.mcu.cpu.now) : this.mcu.cpu.now;
    this.counter.set({ rate: o & PSA ? 1 : 2 << (o & 7), internal, at });
  }
  sleep() { this.counter.set({ internal: false }); }
  wake() { this.setUp(); }
  reset(cause) { this.counter.set({ value: cause === 'power-on' || cause === 'brown-out' ? 0 : undefined }); this.setUp(); }
}

const T1GSS = 0x02, T1GINV = 0x80, TMR1GE = 0x40, TMR1ON = 0x01, TMR1CS = 0x02, T1SYNC = 0x04, T1OSCEN = 0x08, TMR1IF = 0x01;

export class Timer1 {
  constructor(mcu) {
    this.mcu = mcu;
    this.hz = null;       // its crystal's frequency
    this.beat = null;     // (its next edge)
    this.armed = false;   // (the external clock's first falling edge seen, section 6.2; not said of the PIC16F62XA's: the same)
    this.counter = new Counter(mcu, { top: () => 0x10000, wrapped: () => mcu.cpu.setFlag(mcu.regs.PIR1, TMR1IF) });
    mcu.register('TMR1L', { read: () => this.counter.value & 0xff, written: (v) => this.write((this.counter.value & 0xff00) | v) });
    mcu.register('TMR1H', { read: () => this.counter.value >> 8, written: (v) => this.write((this.counter.value & 0xff) | (v << 8)) });
    mcu.register('T1CON', { written: (v, old) => {
      if ((v ^ old) & (TMR1ON | TMR1CS | T1OSCEN)) this.armed = false;
      this.setUp();
      if ((v ^ old) & T1OSCEN) mcu.ports.update();
    } });
    const { clock, crystal, gate } = mcu.device.timer1;
    if (gate) mcu.ports.onInput(gate, () => this.setUp());
    if ('CMCON1' in mcu.regs) mcu.register('CMCON1', { written: () => this.setUp() });
    mcu.ports.onInput(clock, (level) => { if (!(this.control & T1OSCEN)) this.edge(level); });
    mcu.ports.onInput(crystal, (level) => { if (this.control & T1OSCEN) this.edge(level); });
  }
  /** T1CON, T1OSCEN 0 where it is ignored, and TMR1ON 0 while the gate stops it: T1G at 1 with TMR1GE (DS41190G register 5-1); on the
   *  PIC16F684, at 0 with T1GINV, and C2's output with T1GSS 0 (DS41202F registers 6-1 and 8-2). */
  get control() {
    const { mcu } = this, c = mcu.get('T1CON'), { gate } = mcu.device.timer1;
    return c & ~(mcu.ports.timer1Crystal ? 0 : T1OSCEN) & ~(gate && c & TMR1GE && this.gate !== (c & T1GINV ? 1 : 0) ? TMR1ON : 0);
  }
  // the gate's level: T1G's, or the comparator C2's
  get gate() {
    const { mcu } = this;
    if ('CMCON1' in mcu.regs && !(mcu.get('CMCON1') & T1GSS)) return mcu.get('CMCON0') >> 7;
    return mcu.ports.seen.get(mcu.device.timer1.gate);
  }
  /** C2's output changed. */
  gated() { if ('CMCON1' in this.mcu.regs) this.setUp(); }

  /** A crystal of `hz` on its two pins (null: none). */
  crystal(hz) { this.hz = hz; this.setUp(); }
  // its oscillator started or stopped as T1OSCEN is: an edge each half period, counted from its start
  oscillate() {
    const on = !!this.hz && (this.control & T1OSCEN) !== 0;
    if (on === !!this.beat) return;
    if (!on) { this.mcu.cancel(this.beat); this.beat = null; return; }
    const from = this.mcu.eventTime, half = 1e12 / (2 * this.hz);   // (ps: its own time, whatever the device's clock is)
    let n = 0;
    const next = () => { n++; this.beat = this.mcu.scheduleTime(from + n * half, () => { const level = n & 1; next(); this.edge(level); }); };
    next();
  }

  // (the prescaler cleared by a write to either half, section 6.8)
  write(value) { this.counter.set({ value, clear: true }); }

  edge(level) {
    if ((this.control & (TMR1ON | TMR1CS)) !== (TMR1ON | TMR1CS)) return;
    if (level === 0) { this.armed = true; return; }
    // synchronised, it stops in Sleep, but its prescaler goes on (section 6.3)
    if (this.armed) this.counter.count(this.mcu.cpu.sleeping && !(this.control & T1SYNC));
  }

  setUp() {
    const c = this.control;
    this.counter.set({ rate: 1 << ((c >> 4) & 3), internal: (c & (TMR1ON | TMR1CS)) === TMR1ON && !this.mcu.cpu.sleeping });
    this.oscillate();
  }
  sleep() { this.counter.set({ internal: false }); }
  wake() { this.setUp(); }
  // TMR1H and TMR1L are kept through every reset (section 6.7); unknown after a power-on, 0 here
  reset(cause) { if (cause === 'power-on') this.counter.set({ value: 0, clear: true }); this.armed = false; this.setUp(); }
}

const TMR2ON = 0x04, TMR2IF = 0x02;

export class Timer2 {
  constructor(mcu) {
    this.mcu = mcu;
    this.post = 0;
    this.listeners = [];   // fn(): each match, before the postscaler (the PWM's period, the SSP's clock)
    this.followers = [];   // fn(): its count changed other than by counting to PR2 (written, stopped, its clock changed)
    this.counter = new Counter(mcu, {
      // to PR2, then 0; one written past it, or PR2 below it, on to 0xFF first, with no match
      top: (value) => (value <= this.period ? this.period + 1 : 0x100),
      wrapped: (top) => { if (top === this.period + 1) this.match(); else this.changed(); },
    });
    mcu.register('TMR2', { read: () => this.counter.value, written: (v) => { this.post = 0; this.counter.set({ value: v, clear: true }); this.changed(); } });
    mcu.register('PR2', { written: () => { this.counter.set({}); this.changed(); } });
    mcu.register('T2CON', { written: () => { this.post = 0; this.setUp(true); } });
  }
  get period() { return this.mcu.get('PR2'); }
  onMatch(fn) { this.listeners.push(fn); }
  onChange(fn) { this.followers.push(fn); }
  changed() { for (const fn of this.followers) fn(); }

  match() {
    for (const fn of this.listeners) fn();
    if (++this.post > ((this.mcu.get('T2CON') >> 3) & 15)) { this.post = 0; this.mcu.cpu.setFlag(this.mcu.regs.PIR1, TMR2IF); }
  }

  setUp(clear = false) {
    const c = this.mcu.get('T2CON');
    this.counter.set({ rate: [1, 4, 16, 16][c & 3], clear, internal: (c & TMR2ON) !== 0 && !this.mcu.cpu.sleeping });
    this.changed();
  }
  sleep() { this.counter.set({ internal: false }); this.changed(); }
  wake() { this.setUp(); }
  reset() { this.post = 0; this.counter.set({ value: 0, clear: true }); this.setUp(true); }
}
