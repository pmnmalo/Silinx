// silinx-cortexm - the STM32's timers (#6647, phase 3): the general-purpose ones (TIM2-TIM5, TIM9-TIM14) and TIM1 and
// TIM8, the advanced ones, as RM0008 (14, 15), RM0368 (12-14) and RM0390 (16-18) give them:
//   - the counter: CR1's CEN, DIR, CMS (centre-aligned), OPM, ARPE, URS; PSC and ARR (both preloaded, ARR only with
//     ARPE), CNT (16 bits, the F4's TIM2 and TIM5 32), counting the timer's clock (its APB's PCLK, × 2 when the APB's
//     prescaler divides); the update event (an overflow, an underflow, EGR's UG; TIM1's after RCR + 1 of them): UIF, the
//     preloaded registers loaded; the count overflows when it reaches ARR: past it (ARR lowered below CNT) it goes on to
//     its maximum and wraps to 0 with no update event; a null ARR blocks it;
//   - the channels: in output compare (CCMR's CCxS 00) a match of CNT and CCRx sets CCxIF and OCxREF follows OCxM
//     (frozen, active, inactive, toggle on match, forced inactive or active, PWM mode 1 and 2; CCRx preloaded with OCxPE);
//     its pin (CCER's CCxE, polarity CCxP; TIM1's only with BDTR's MOE) the reference; in input capture (CCxS 01, TIx) an
//     edge of its pin (rising, falling with CCxP; both with the F4's CCxNP too) copies CNT to CCRx and sets CCxIF (CCxOF
//     when it was set);
//   - the interrupts: DIER's UIE and CCxIE (TIM1's update and capture/compare ones apart).
// Not modelled: the slave and master modes (SMCR, CR2's TRGO), the encoder mode, the input filters and prescalers,
// the complementary outputs and dead time, DMA.
import { Peripheral } from './stm32-periph.js';

const CEN = 1, UDIS = 2, URS = 4, OPM = 8, DIR = 16, ARPE = 0x80;
const UG = 1;

export class Timer extends Peripheral {
  constructor(soc, spec) {
    super(soc, spec);
    const t = soc.map.timers[spec.name];
    this.channels = t.channels;
    this.mask = t.bits === 32 ? 0xffffffff : 0xffff;
    this.advanced = !!t.advanced;
    this.ccIrq = t.ccIrq ?? spec.irq;
    this.clock = ['TIM1', 'TIM8', 'TIM9', 'TIM10', 'TIM11'].includes(spec.name) ? 'tim2' : 'tim1';
    soc.onLevel((pin, level) => this.captureEdge(pin, level));
    this.reset();
  }

  reset() {
    this.cr1 = 0; this.cr2 = 0; this.smcr = 0; this.dier = 0; this.sr = 0; this.ccmr = [0, 0]; this.ccer = 0;
    this.cnt = 0; this.psc = 0; this.arr = this.mask; this.rcr = 0; this.ccr = [0, 0, 0, 0]; this.bdtr = 0; this.or = 0;
    this.active = { psc: 0, arr: this.mask, ccr: [0, 0, 0, 0], rcr: 0 };
    this.pscCount = 0;
    this.rep = 0;
    this.frac = 0;
    this.up = true;           // (the centre-aligned count's direction)
    this.ref = [0, 0, 0, 0];  // OCxREF
    this.levels = new Map();
    this.update();
  }

  get counting() { return (this.cr1 & CEN) !== 0 && this.active.arr !== 0; }
  mode(ch) { return (this.ccmr[ch >> 1] >>> (8 * (ch & 1) + 4)) & 7; }
  isOutput(ch) { return ((this.ccmr[ch >> 1] >>> (8 * (ch & 1))) & 3) === 0; }
  preloaded(ch) { return ((this.ccmr[ch >> 1] >>> (8 * (ch & 1) + 3)) & 1) === 1; }
  centred() { return ((this.cr1 >>> 5) & 3) !== 0; }
  down() { return this.centred() ? !this.up : (this.cr1 & DIR) !== 0; }

  /** A channel's pin level: its reference (CCxP inverts it) while CCxE (and TIM1's MOE), else released. */
  output(signal) {
    const ch = Number(signal.slice(2)) - 1;
    if (!(ch >= 0 && ch < this.channels) || !this.isOutput(ch) || !((this.ccer >>> (4 * ch)) & 1)) return null;
    if (this.advanced && !(this.bdtr & 0x8000)) return null;
    return this.ref[ch] ^ ((this.ccer >>> (4 * ch + 1)) & 1);
  }

  /** The PWM modes' references, from CNT and the active CCRs. */
  pwm() {
    let changed = false;
    for (let ch = 0; ch < this.channels; ch++) {
      const m = this.mode(ch);
      if (!this.isOutput(ch)) continue;
      let r = this.ref[ch];
      if (m === 4) r = 0;
      else if (m === 5) r = 1;
      else if (m === 6 || m === 7) {
        const below = this.down() ? this.cnt <= this.active.ccr[ch] : this.cnt < this.active.ccr[ch];
        r = (m === 6) === below ? 1 : 0;
      }
      if (r !== this.ref[ch]) { this.ref[ch] = r; changed = true; }
    }
    return changed;
  }

  /** The update event: the preloaded registers loaded, UIF (unless `quiet`), the one-pulse mode's stop. */
  updateEvent(quiet) {
    this.active.psc = this.psc;
    this.active.arr = this.arr;
    this.active.rcr = this.rcr;
    for (let ch = 0; ch < 4; ch++) this.active.ccr[ch] = this.ccr[ch];
    if (!quiet) this.sr |= 1;
    if (this.cr1 & OPM) this.cr1 &= ~CEN;
  }

  /** The count after CNT, from the maximum to 0. */
  following() { return this.cnt === this.mask ? 0 : this.cnt + 1; }

  /** One count of the counter (the prescaler's output): its matches and update events handled. */
  count() {
    const arr = this.active.arr;
    let wrapped = false;
    if (this.centred()) {
      if (this.up && this.cnt === arr) { this.up = false; this.cnt--; }   // (ARR lowered to the count, or CNT written ARR: no event)
      else if (this.up) { this.cnt = this.following(); if (this.cnt === arr) { this.up = false; wrapped = true; } } else { this.cnt--; if (this.cnt <= 0) { this.cnt = 0; this.up = true; wrapped = true; } }
    } else if (this.down()) {
      if (this.cnt === 0) { this.cnt = arr; wrapped = true; } else this.cnt--;
    } else if (this.cnt === arr) { this.cnt = 0; wrapped = true; } else this.cnt = this.following();
    if (wrapped && !(this.cr1 & UDIS)) {
      if (this.advanced && this.rep > 0) this.rep--;
      else { this.rep = this.active.rcr; this.updateEvent(false); }
    }
    let changed = false;
    for (let ch = 0; ch < this.channels; ch++) {
      if (!this.isOutput(ch) || this.cnt !== this.active.ccr[ch]) continue;
      this.sr |= 2 << ch;
      const m = this.mode(ch);
      const r = m === 1 ? 1 : m === 2 ? 0 : m === 3 ? this.ref[ch] ^ 1 : this.ref[ch];
      if (r !== this.ref[ch]) { this.ref[ch] = r; changed = true; }
    }
    return this.pwm() || changed;
  }

  /** The counter counts that would reach its next event (a match, a wrap): at least 1. */
  countsToEvent() {
    if (this.centred()) return 1;
    const arr = this.active.arr;
    let n = this.down() ? this.cnt + 1 : (this.cnt > arr ? this.mask : arr) - this.cnt + 1;   // (past ARR: to the maximum)
    for (let ch = 0; ch < this.channels; ch++) {
      if (!this.isOutput(ch)) continue;
      const c = this.active.ccr[ch];
      const d = this.down() ? this.cnt - c : c - this.cnt;
      if (d > 0 && d < n) n = d;
    }
    return Math.max(1, n);
  }

  /** The timer's clock per HCLK cycle. */
  get ratio() { const c = this.soc.rcc.clocks; return c[this.clock] / c.hclk; }

  tick(cycles, t0) {
    if (!this.counting || !this.clocked) return;
    this.frac += cycles * this.ratio;
    let clocks = Math.floor(this.frac + 1e-9);
    this.frac -= clocks;
    const per = this.soc.psPerCycle / this.ratio;   // ps per timer clock
    let used = 0;
    while (clocks > 0 && this.counting) {
      const step = this.active.psc + 1, toCount = step - this.pscCount;
      if (clocks < toCount) { this.pscCount += clocks; break; }
      // the counts this tick reaches, up to the next event (those before it change nothing: taken at once)
      const k = Math.min(1 + Math.floor((clocks - toCount) / step), this.countsToEvent());
      if (k > 1) this.cnt = this.down() ? this.cnt - (k - 1) : this.cnt + (k - 1);
      const c = toCount + (k - 1) * step;
      clocks -= c;
      used += c;
      this.pscCount = 0;
      if (this.count()) this.soc.outputsChanged(t0 + used * per);
    }
    this.update();
  }

  next() {
    if (!this.counting) return Infinity;
    const counts = this.countsToEvent();
    const clocks = (counts - 1) * (this.active.psc + 1) + (this.active.psc + 1 - this.pscCount);   // (to the event's count)
    return Math.max(1, Math.ceil((clocks - this.frac) / this.ratio));
  }

  // the input capture

  captureEdge(pin, level) {
    const was = this.levels.get(pin);
    this.levels.set(pin, level);
    if (level == null || was == null || was === level || !this.clocked) return;
    for (let ch = 0; ch < this.channels; ch++) {
      if (((this.ccmr[ch >> 1] >>> (8 * (ch & 1))) & 3) !== 1 || !((this.ccer >>> (4 * ch)) & 1)) continue;
      if (!this.soc.functionPins(this.name, `CH${ch + 1}`).includes(pin)) continue;
      const falling = (this.ccer >>> (4 * ch + 1)) & 1, both = this.soc.family === 'f4' && ((this.ccer >>> (4 * ch + 3)) & 1) && falling;
      if (!both && (level === 1) === !!falling) continue;
      if (this.sr & (2 << ch)) this.sr |= 0x200 << ch;
      this.ccr[ch] = this.cnt;
      this.sr |= 2 << ch;
    }
    this.update();
  }

  update() {
    const live = this.sr & this.dier;
    if (this.ccIrq !== this.irq) {
      this.interrupt(live & 1, this.irq);
      this.interrupt(live & 0x1e, this.ccIrq);
    } else this.interrupt(live & 0x1f);
  }

  read(off, peek) {
    if (off >= 0x34 && off <= 0x40 && !peek) {
      const ch = (off - 0x34) >> 2;
      // (a captured value read: its flag cleared)
      if (!this.isOutput(ch)) { this.sr &= ~(2 << ch); this.update(); }
    }
    switch (off) {
      case 0x00: return this.cr1;
      case 0x04: return this.cr2;
      case 0x08: return this.smcr;
      case 0x0c: return this.dier;
      case 0x10: return this.sr;
      case 0x18: return this.ccmr[0];
      case 0x1c: return this.ccmr[1];
      case 0x20: return this.ccer;
      case 0x24: return this.cnt;
      case 0x28: return this.psc;
      case 0x2c: return this.arr;
      case 0x30: return this.rcr;
      case 0x34: case 0x38: case 0x3c: case 0x40: return this.ccr[(off - 0x34) >> 2];
      case 0x44: return this.bdtr;
      case 0x50: return this.or;
      default: return 0;
    }
  }

  write(off, value) {
    const outputsBefore = Array.from({ length: this.channels }, (_, ch) => this.output(`CH${ch + 1}`));
    switch (off) {
      case 0x00: this.cr1 = value & 0x3ff; break;
      case 0x04: this.cr2 = value & 0xff; break;
      case 0x08: this.smcr = value & 0xffff; break;
      case 0x0c: this.dier = value & 0x7fff; break;
      case 0x10: this.sr &= value | ~0x1fff; break;   // (written 0 to clear)
      case 0x14:
        if (value & UG) {
          this.pscCount = 0;
          this.cnt = this.down() ? this.arr : 0;
          this.rep = this.rcr;
          this.updateEvent(!!(this.cr1 & URS));
        }
        for (let ch = 0; ch < this.channels; ch++) if (value & (2 << ch)) this.sr |= 2 << ch;
        break;
      case 0x18: this.ccmr[0] = value & 0xffff; break;
      case 0x1c: this.ccmr[1] = value & 0xffff; break;
      case 0x20: this.ccer = value & 0xffff; break;
      case 0x24: this.cnt = (value & this.mask) >>> 0; break;
      case 0x28: this.psc = value & 0xffff; break;
      case 0x2c:
        this.arr = (value & this.mask) >>> 0;
        if (!(this.cr1 & ARPE)) this.active.arr = this.arr;
        break;
      case 0x30: this.rcr = value & 0xff; break;
      case 0x34: case 0x38: case 0x3c: case 0x40: {
        const ch = (off - 0x34) >> 2;
        this.ccr[ch] = (value & this.mask) >>> 0;
        if (!this.preloaded(ch) || !this.isOutput(ch)) this.active.ccr[ch] = this.ccr[ch];
        break;
      }
      case 0x44: this.bdtr = value & 0xffff; break;
      case 0x50: this.or = value & 0xffff; break;
      default: break;
    }
    this.pwm();
    const changed = outputsBefore.some((v, ch) => v !== this.output(`CH${ch + 1}`));
    if (changed) this.soc.outputsChanged();
    this.update();
  }
}
