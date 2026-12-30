// silinx-cortexm - the RP2350's timers, TIMER0 and TIMER1 (#7038, phase 2; the RP2350 datasheet's 12.8, the Pico
// SDK's hardware/regs/timer.h): a 64-bit count of the ticks of its TICKS generator (1 µs once the SDK starts it; none
// at reset, so it stands still) or of clk_sys (SOURCE); TIMEHW and TIMELW (written low word first), TIMEHR and TIMELR
// (reading TIMELR latches the high word TIMEHR then gives), TIMERAWH and TIMERAWL (no latch); ALARM0-3 (written: armed;
// it fires when the count's low word reaches it, disarms, sets its INTR bit), ARMED (written 1: disarmed); PAUSE,
// LOCKED (writes ignored until a reset), DBGPAUSE; INTR, INTE, INTF, INTS, each alarm its own interrupt (TIMER0_IRQ_0-3:
// IRQs 0-3, TIMER1's 4-7).
import { Peripheral } from './rp2350-periph.js';

const TWO32 = 2 ** 32;

export class Timer extends Peripheral {
  /** index: 0 (0x400b0000) or 1 (0x400b8000). */
  constructor(soc, index) {
    super(soc, `TIMER${index}`, 0x400b0000 + 0x8000 * index, { block: `TIMER${index}` });
    this.index = index;
    this.tickName = `timer${index}`;
    this.reset();
  }

  reset() {
    this.count = 0;         // the 64-bit count (a Number: exact to 2^53)
    this.frac = 0;          // ps toward the next tick
    this.alarms = new Uint32Array(4);
    this.armed = 0;
    this.intr = 0; this.inte = 0; this.intf = 0;
    this.pause = 0; this.locked = 0; this.dbgpause = 7; this.source = 0;
    this.lowWritten = 0; this.latchedHigh = 0;
    this.update();
  }

  /** A tick's time (ps), 0 when it stands still. */
  get period() {
    if (this.pause) return 0;
    if (this.source) return this.soc.psPerCycle;
    const r = this.soc.ticks.rate(this.tickName);
    return r ? 1e12 / r : 0;
  }

  get low() { return this.count % TWO32; }

  ints() { return (this.intr | this.intf) & this.inte & 15; }

  update() {
    const s = this.ints();
    for (let a = 0; a < 4; a++) this.interrupt((s >>> a) & 1, 4 * this.index + a);
  }

  /** `cycles` of clk_sys passed: the count, the alarms that fire. */
  tick(cycles) {
    const period = this.period;
    if (!period) return;
    this.frac += cycles * this.soc.psPerCycle;
    const n = Math.floor(this.frac / period + 1e-9);
    if (!n) return;
    this.frac -= n * period;
    if (this.frac < 0) this.frac = 0;
    const from = this.low;
    this.count += n;
    if (!this.armed) return;
    for (let a = 0; a < 4; a++) {
      if (!(this.armed & (1 << a))) continue;
      const d = (this.alarms[a] - from) >>> 0;   // ticks from the old count to the alarm
      if (d > 0 && d <= n) { this.armed &= ~(1 << a); this.intr |= 1 << a; }
    }
    this.update();
  }

  next() {
    const period = this.period;
    if (!period || !this.armed) return Infinity;
    let d = Infinity;
    for (let a = 0; a < 4; a++) if (this.armed & (1 << a)) d = Math.min(d, ((this.alarms[a] - this.low) >>> 0) || TWO32);
    return Math.max(1, Math.ceil((d * period - this.frac) / this.soc.psPerCycle));
  }

  /** TIMERAWH and TIMERAWL read with no block told the cycles of the core's lag (bus.js): the count those cycles bring it
   *  to, as tick() counts them (the SDK's busy waits and time_us_64 read them over and over, #11873). */
  countRead(off, size) {
    if ((off !== 0x24 && off !== 0x28) || size !== 4 || this.soc.resets.isHeld(this.block)) return undefined;
    const { lag } = this.soc.cpu, period = lag ? this.period : 0;
    const count = this.count + (period ? Math.floor((this.frac + lag * this.soc.psPerCycle) / period + 1e-9) : 0);
    return off === 0x24 ? Math.floor(count / TWO32) >>> 0 : count % TWO32;
  }

  read(off, peek) {
    switch (off) {
      case 0x08: return this.latchedHigh;
      case 0x0c: if (!peek) this.latchedHigh = Math.floor(this.count / TWO32) >>> 0; return this.low;
      case 0x10: case 0x14: case 0x18: case 0x1c: return this.alarms[(off - 0x10) >> 2];
      case 0x20: return this.armed;
      case 0x24: return Math.floor(this.count / TWO32) >>> 0;
      case 0x28: return this.low;
      case 0x2c: return this.dbgpause;
      case 0x30: return this.pause;
      case 0x34: return this.locked;
      case 0x38: return this.source;
      case 0x3c: return this.intr;
      case 0x40: return this.inte;
      case 0x44: return this.intf;
      case 0x48: return this.ints();
      default: return 0;
    }
  }

  write(off, value) {
    if (this.locked) { this.soc.say(`${this.name} written while LOCKED: the write is ignored`, `locked-${this.name}`); return; }
    switch (off) {
      case 0x00: this.count = (value >>> 0) * TWO32 + this.lowWritten; this.frac = 0; break;
      case 0x04: this.lowWritten = value >>> 0; break;
      case 0x10: case 0x14: case 0x18: case 0x1c: {
        const a = (off - 0x10) >> 2;
        this.alarms[a] = value;
        this.armed |= 1 << a;
        break;
      }
      case 0x20: this.armed &= ~value & 15; break;
      case 0x2c: this.dbgpause = value & 6; break;
      case 0x30: this.pause = value & 1; break;
      case 0x34: this.locked = value & 1; break;
      case 0x38: this.source = value & 1; break;
      case 0x3c: this.intr &= ~value; break;
      case 0x40: this.inte = value & 15; break;
      case 0x44: this.intf = value & 15; break;
      default: break;
    }
    this.update();
  }
}
