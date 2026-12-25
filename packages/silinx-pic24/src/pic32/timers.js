// silinx-pic24 - the PIC32MX's Timer1 to Timer5 (#5506, DS61105F): TMRx counting the peripheral clock, or with TCS the pin
// TxCK's rises (Timer1's the secondary oscillator's while it runs), through the prescaler (Timer1's 1, 8, 64, 256; the
// others' 1 to 64 by twos, 256), up to PRx, then 0; Timer2 with 3 and Timer4 with 5 as one of 32 bits (T32), its count and
// period read and written as words at the first's, its interrupt the second's; the gated time (TGATE): it counts while TxCK is
// high, its interrupt at the fall and none at the period. A timer counts lazily: from the time since its origin, its next match
// a clock event.
//
// The flag is set 1 cycle of PBCLK and 2 of SYSCLK after the count reaches PRx (Timer1's, half a count later still); none with
// PRx 0. In Idle a timer with SIDL stops; in Sleep all but Timer1 on its external clock, not synchronised (TSYNC 0).
//
// Not modelled: the external clocks' synchronisation (2 to 3 of their periods at the start, and at a write of TMR1 with TWDIS
// and TWIP), the prescaler's fraction when the clock or TxCON changes, which starts again.

const PRESCALE_A = [1, 8, 64, 256], PRESCALE_B = [1, 2, 4, 8, 16, 32, 64, 256];
const ON = 0x8000, SIDL = 0x2000, TGATE = 0x80, T32 = 8, TSYNC = 4, TCS = 2;
const BASE = 0x600, STEP = 0x200;
const PINS = [null, 'RC14', 'RC1', 'RC2', 'RC3', 'RC4'];

class Timer {
  constructor(timers, n) {
    const { sfrs, cpu } = timers.mcu, at = BASE + STEP * (n - 1);
    Object.assign(this, { timers, n, pin: PINS[n], count: 0, period16: 0xffff, t0: 0, tick: 1, running: false, level: 0, edges: 0, matchedAt: -1 });
    const wide = n === 2 || n === 4 ? 0xffffffff : 0xffff;
    this.con = sfrs.define(`T${n}CON`, at, { bits: n === 1 ? 0xb0b6 : wide === 0xffff ? 0xa0f2 : 0xa0fa, written: () => timers.configure(n) });
    this.tmr = sfrs.define(`TMR${n}`, at + 0x10, { bits: wide, live: true, read: () => timers.readCount(n), written: (v) => timers.writeCount(n, v >>> 0) });
    this.per = sfrs.define(`PR${n}`, at + 0x20, { bits: wide, reset: 0xffff, live: true, read: () => timers.readPeriod(n), written: (v) => timers.writePeriod(n, v >>> 0) });
    this.match = () => { this.matchedAt = cpu.now; this.matched(); this.schedule(); };
    this.flag = () => timers.expired(this);
  }

  /** Its figures from TxCON: 32 bits (Timer2's and 4's), its clock, whether it runs. */
  configure() {
    const con = this.con.value, { clock, mode } = this.timers;
    this.settle();
    this.wide = (con & T32) !== 0 && (this.n === 2 || this.n === 4);
    this.max = this.wide ? 0xffffffff : 0xffff;
    this.scale = this.n === 1 ? PRESCALE_A[(con >> 4) & 3] : PRESCALE_B[(con >> 4) & 7];
    this.gated = !(con & TCS) && (con & TGATE) !== 0;
    const sosc = this.n === 1 && con & TCS && clock.soscOn;
    this.external = (con & TCS) !== 0 && !sosc;         // (the pin's rises, one by one)
    this.tick = (sosc ? clock.hz / clock.crystals.sosc : clock.pb) * this.scale;
    const stops = (mode === 'sleep' && !(this.n === 1 && con & TCS && !(con & TSYNC))) || (mode === 'idle' && con & SIDL);
    this.on = (con & ON) !== 0 && !stops && !this.slave;
    if (!(con & ON)) this.edges = 0;
    this.start();
  }
  /** Its count runs, or not: by its gate; from now. */
  start() {
    this.running = this.on && !this.external && (!this.gated || this.level === 1);
    this.t0 = this.timers.mcu.cpu.now;
    this.schedule();
  }

  get period() { return this.timers.readPeriod(this.n); }
  /** The count now: from its origin up to the period, then from 0; one past the period runs up to the width's end. */
  value() {
    if (!this.running) return this.count;
    const n = Math.floor((this.timers.mcu.cpu.now - this.t0) / this.tick + 1e-9), c = this.count, pr = this.period;
    if (c <= pr) return (c + n) % (pr + 1);
    const toWrap = this.max - c + 1;
    return n < toWrap ? c + n : (n - toWrap) % (pr + 1);
  }
  /** The origin moved to the count's last step, what it counts from now on changing nothing before. */
  settle() {
    if (!this.running) return;
    const v = this.value();
    this.t0 += Math.floor((this.timers.mcu.cpu.now - this.t0) / this.tick + 1e-9) * this.tick;
    this.count = v;
  }
  set(v) {
    this.count = v & this.max; if (this.wide) this.count >>>= 0;
    this.edges = 0;
    this.t0 = this.timers.mcu.cpu.now;
    this.matchedAt = -1;
    this.schedule();
  }

  /** The next time that the count reaches the period. */
  schedule() {
    const { cpu } = this.timers.mcu;
    cpu.clearClockEvent(this.match);
    const c = this.count, pr = this.period;
    if (!this.running || this.gated || pr === 0) return;
    const first = c <= pr ? pr - c : this.max - c + 1 + pr, passed = this.t0 + first * this.tick;
    const told = this.matchedAt >= Math.round(passed);
    let at = passed;
    if (told) at += (Math.floor((this.matchedAt - passed) / ((pr + 1) * this.tick) + 1e-6) + 1) * (pr + 1) * this.tick;
    cpu.addClockEvent(this.match, at - cpu.now);
  }

  /** The count is at the period: the timer's event, its flag after its latency. */
  matched() {
    const { mcu, clock } = this.timers;
    mcu.cpu.addClockEvent(this.flag, (this.n === 1 && !this.external ? this.tick / 2 : 0) + clock.pb + 2);
  }

  /** The pin TxCK at a level: a rise counted, a gate opened, or closed with its interrupt. */
  edge(level) {
    const old = this.level;
    if (level === old) return;
    if (this.gated) this.settle();
    this.level = level;
    if (!this.on) return;
    if (this.gated) {
      this.start();
      if (!level) this.timers.mcu.cpu.addClockEvent(this.flag, this.timers.clock.pb + 2);
    } else if (this.external && level) {
      if (++this.edges < this.scale) return;
      this.edges = 0;
      const pr = this.period;
      this.count = this.count === pr ? 0 : this.count === this.max ? 0 : this.count + 1;
      if (this.count === pr && pr) this.matched();
    }
  }
}

export class Timers {
  constructor(mcu, clock) {
    this.mcu = mcu;
    this.clock = clock;
    this.mode = null;            // 'idle', 'sleep' in WAIT
    this.periodListeners = [];   // fn(n): timer n's event (the ADC's start by Timer3's)
    this.timers = [];
    for (let n = 1; n <= 5; n++) this.timers[n] = new Timer(this, n);
    clock.onChange({ before: () => this.each((t) => t.settle()), after: () => this.each((t) => t.configure()) });
    mcu.ports.onLevel((name, level) => { const n = PINS.indexOf(name); if (n > 0) this.timers[n].edge(level === 1 ? 1 : 0); });
    this.reset();
  }

  each(fn) { for (const t of this.timers) if (t) fn(t); }

  reset() {
    this.mode = null;
    this.each((t) => {
      this.mcu.cpu.clearClockEvent(t.match);
      while (this.mcu.cpu.clearClockEvent(t.flag));
      Object.assign(t, { count: 0, period16: 0xffff, running: false, slave: false, matchedAt: -1, edges: 0 });
    });
    this.each((t) => t.configure());
  }

  onPeriod(fn) { this.periodListeners.push(fn); }

  /** TxCON written: of a pair, both, since the first's T32 takes the second. */
  configure(n) {
    const a = n > 1 ? this.timers[n & ~1] : null, b = a && this.timers[a.n + 1];
    if (!a) { this.timers[n].configure(); return; }
    const was = a.wide;
    a.settle(); b.settle();
    b.slave = (a.con.value & T32) !== 0;
    a.running = b.running = false;
    if (!was && b.slave) a.count = ((b.count << 16) | a.count) >>> 0;
    else if (was && !b.slave) { b.count = a.count >>> 16; a.count &= 0xffff; }
    a.configure(); b.configure();
  }

  // a pair of 32 bits: the first's registers the whole, the second's its high half
  slaveOf(n) { return n > 1 && n & 1 && this.timers[n].slave ? this.timers[n - 1] : null; }
  readCount(n) { const m = this.slaveOf(n); return m ? m.value() >>> 16 : this.timers[n].value(); }
  writeCount(n, v) { const m = this.slaveOf(n); if (m) m.set(((v << 16) | (m.value() & 0xffff)) >>> 0); else this.timers[n].set(v); }
  readPeriod(n) {
    const t = this.timers[n];
    return t.wide ? ((this.timers[n + 1].period16 << 16) | t.period16) >>> 0 : t.period16;
  }
  writePeriod(n, v) {
    const t = this.timers[n], m = this.slaveOf(n) ?? t;
    m.settle();   // (the count so far is by the period it had)
    if (t.wide) this.timers[n + 1].period16 = v >>> 16;
    t.period16 = v & 0xffff;
    m.schedule();
  }

  /** A timer's event: its flag, a pair's the second's. */
  expired(t) {
    const n = t.wide ? t.n + 1 : t.n;
    this.mcu.interrupts.raise(`T${n}`);
    for (const fn of this.periodListeners) fn(n);
  }

  /** WAIT: 'idle' or 'sleep'; null, awake. */
  power(mode) { this.each((t) => t.settle()); this.mode = mode; this.each((t) => t.configure()); }
}
