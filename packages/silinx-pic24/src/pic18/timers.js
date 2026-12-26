// silinx-pic24 - the PIC18FXX2's timers (#5506): Timer0, of 8 or 16 bits with a prescaler of its own (DS39564C section 10),
// Timer1 and Timer3 with their 16-bit reads and writes (sections 11, 13) and the CCP modules' special event trigger. Timer2 is
// the mid-range's (section 12, ../pic16/timers.js), and so is the counter behind each: it counts lazily, its value computed
// from the time, its overflow a clock event.
//
// Timer1's own oscillator (T1OSCEN), Timer3's clock and the device's too (OSCCON), runs at its crystal's frequency when the
// board has one (crystal()), at once; with none its clock is RC1's level, given from outside.
//
// Not modelled: an external clock's synchronisation delay; a crystal's start-up time.

import { Counter } from '../pic16/timers.js';

const TMR0ON = 0x80, T08BIT = 0x40, T0CS = 0x20, T0SE = 0x10, PSA = 0x08, TMR0IF = 0x04;

export class Timer0 {
  constructor(mcu) {
    this.mcu = mcu;
    this.high = 0;   // (the high byte kept while it is of 8 bits)
    this.counter = new Counter(mcu, { top: () => (this.wide ? 0x10000 : 0x100), wrapped: () => mcu.cpu.setFlag(mcu.regs.INTCON, TMR0IF) });
    mcu.register('TMR0L', {
      buffered: true,
      // (16 bits: TMR0H is a buffer, taken from the high byte by TMR0L's read and given to it by TMR0L's write, section 10.4)
      read: () => {
        const { value } = this.counter;
        if (this.wide) mcu.cpu.mem[mcu.regs.TMR0H] = value >> 8;
        return value & 0xff;
      },
      // (its increment inhibited for the two cycles after a write; the prescaler cleared)
      written: (v) => this.counter.set({ value: this.wide ? (mcu.get('TMR0H') << 8) | v : v, clear: true, at: mcu.cpu.now + 2 }),
    });
    mcu.register('T0CON', { written: (v, old) => this.setUp(old) });
    mcu.ports.onInput(mcu.device.timer0, (level) => {
      const c = this.control;
      if ((c & (TMR0ON | T0CS)) === (TMR0ON | T0CS) && !mcu.cpu.sleeping && level === (c & T0SE ? 0 : 1)) this.counter.count();
    });
  }
  get control() { return this.mcu.get('T0CON'); }

  setUp(old = this.control) {
    const c = this.control, { counter } = this, { now, sleeping } = this.mcu.cpu;
    const internal = (c & (TMR0ON | T0CS)) === TMR0ON && !sleeping;
    // (a write to T0CON that leaves the clock as it was leaves the two inhibited cycles too)
    const at = internal && counter.from !== null ? Math.max(counter.from, now) : now;
    let value;
    if ((c ^ old) & T08BIT) {
      counter.set({});   // (an overflow due at this very cycle: first, as it was)
      const v = Math.floor(counter.rawAt(now) / counter.rate);
      if (c & T08BIT) this.high = v >> 8;
      value = c & T08BIT ? v & 0xff : (this.high << 8) | (v & 0xff);
    }
    this.wide = !(c & T08BIT);
    counter.set({ value, rate: c & PSA ? 1 : 2 << (c & 7), internal, at });
  }
  sleep() { this.counter.set({ internal: false }); }
  wake() { this.setUp(); }
  // (kept through a reset, T0CON's 8 bits then)
  reset(cause) {
    if (cause === 'power-on' || cause === 'brown-out') { this.high = 0; this.counter.set({ value: 0, clear: true }); }
    this.setUp(this.wide ? 0 : T08BIT);
  }
}

const ON = 0x01, CS = 0x02, NOT_SYNC = 0x04, T1OSCEN = 0x08, RD16 = 0x80;

/** Timer1 or Timer3: 16 bits, T1CON's and T3CON's shared bits. */
class Timer16 {
  constructor(mcu, n, [flagReg, flag]) {
    Object.assign(this, { mcu, n });
    this.armed = false;      // (the external clock's first falling edge seen, figure 11-1's)
    this.trigger = null;     // a special event trigger's: the count at which it goes back to 0
    this.followers = [];     // fn(): its count changed other than by the internal clock's increments
    this.counter = new Counter(mcu, {
      top: () => this.trigger ?? 0x10000,
      wrapped: () => {
        const cleared = this.trigger !== null;
        this.trigger = null;
        if (cleared) this.counter.set({}); else mcu.cpu.setFlag(mcu.regs[flagReg], flag);   // (a trigger sets no flag, section 14.4.4)
        this.changed(true);
      },
    });
    const high = `TMR${n}H`, low = `TMR${n}L`;
    // (RD16: TMRxH is a buffer, taken from the high byte by TMRxL's read and given to it by TMRxL's write, section 11.5)
    mcu.register(low, {
      buffered: true,
      read: () => {
        const { value } = this.counter;
        if (this.control & RD16) mcu.cpu.mem[mcu.regs[high]] = value >> 8;
        return value & 0xff;
      },
      // (the prescaler cleared by a write to TMRxL alone, section 11.5)
      written: (v) => this.write(this.control & RD16 ? (mcu.get(high) << 8) | v : (this.value & 0xff00) | v, true),
    });
    mcu.register(high, {
      read: () => (this.control & RD16 ? undefined : this.counter.value >> 8),
      written: (v) => { if (!(this.control & RD16)) this.write((this.value & 0xff) | (v << 8), false); },
    });
    mcu.register(`T${n}CON`, { written: (v, old) => this.controlled(v, old) });
  }
  get control() { return this.mcu.get(`T${this.n}CON`); }
  get on() { return (this.control & ON) !== 0; }
  /** Its count now (a clock event's time, or a written register's). */
  get value() { const { counter } = this; return Math.floor(counter.rawAt(this.mcu.cpu.now) / counter.rate) & 0xffff; }

  onChange(fn) { this.followers.push(fn); }
  /** again: it counts from the start (back to 0, or written). */
  changed(again = false) { for (const fn of this.followers) fn(again); }

  write(value, clear) {
    this.counter.set({});   // (what is due at this very cycle: first)
    this.trigger = null;
    this.counter.set({ value, clear });
    this.changed(true);
  }

  /** The CCP modules' special event: back to 0 at its next count. */
  clearNext() { this.trigger = this.value + 1; this.counter.set({}); }

  controlled(v, old) {
    if ((v ^ old) & (ON | CS)) this.armed = false;
    this.setUp();
  }

  /** Its external clock's level: counted on the rising edge. */
  edge(level) {
    if ((this.control & (ON | CS)) !== (ON | CS)) return;
    if (level === 0) { this.armed = true; return; }
    if (!this.armed) return;
    // (synchronised, it stops in Sleep, but its prescaler goes on)
    this.counter.count(this.mcu.cpu.sleeping && !(this.control & NOT_SYNC));
    this.changed();
  }

  setUp() {
    const c = this.control;
    this.counter.set({ rate: 1 << ((c >> 4) & 3), internal: (c & (ON | CS)) === ON && !this.mcu.cpu.sleeping });
    this.changed();
  }
  sleep() { this.counter.set({ internal: false }); this.changed(); }
  wake() { this.setUp(); }
  // its count and its control register are kept through every reset; unknown after a power-on, 0 here
  reset(cause) {
    this.trigger = null;
    if (cause === 'power-on' || cause === 'brown-out') this.counter.set({ value: 0, clear: true });
    this.armed = false;
    this.setUp();
  }
}

export class Timer1 extends Timer16 {
  constructor(mcu) {
    super(mcu, 1, ['PIR1', 0x01]);
    this.hz = null;       // its crystal's frequency
    this.beat = null;     // (its next edge)
    this.clocked = [this];   // the timers its clock counts: Timer3 too
    const { clock, crystal } = mcu.device.timer1;
    // (with T1OSCEN the clock is the oscillator's, RC1 its input, whose digital buffer is off for the port alone)
    mcu.ports.onInput(clock, (level) => { if (!this.oscillating) this.tick(level); });
    mcu.ports.onInput(crystal, (level) => { if (this.oscillating) this.tick(level); });
  }
  get oscillating() { return (this.control & T1OSCEN) !== 0; }

  /** A crystal of `hz` on its two pins (null: none). */
  crystal(hz) { this.hz = hz; this.setUp(); }
  tick(level) { for (const t of this.clocked) t.edge(level); }

  controlled(v, old) {
    if ((v ^ old) & T1OSCEN) for (const t of this.clocked) t.armed = false;
    super.controlled(v, old);
    if ((v ^ old) & T1OSCEN) { this.mcu.ports.update(); this.mcu.switchClock(); }
  }
  setUp() { super.setUp(); this.oscillate(); }

  // its oscillator started or stopped as T1OSCEN is: an edge each half period, counted from its start
  oscillate() {
    const on = !!this.hz && this.oscillating;
    if (on === !!this.beat) return;
    if (!on) { this.mcu.cancel(this.beat); this.beat = null; return; }
    const from = this.mcu.eventTime, half = 1e12 / (2 * this.hz);
    let n = 0;
    const next = () => { n++; this.beat = this.mcu.scheduleTime(from + n * half, () => { const level = n & 1; next(); this.tick(level); }); };
    next();
  }
}

export class Timer3 extends Timer16 {
  constructor(mcu) { super(mcu, 3, ['PIR2', 0x02]); mcu.timer1.clocked.push(this); }
}
