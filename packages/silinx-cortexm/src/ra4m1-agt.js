// silinx-cortexm - the RA4M1's asynchronous general purpose timers in timer mode (#10124): a 16-bit count down from AGT's
// value on PCLKB, its half or its eighth, or LOCO or the sub-clock by CKS; at its underflow it is reloaded, TUNDF set, the
// AGTn_INT event; the compare matches A and B, their flags and events. AGT1 counts AGT0's underflows by TCK 5.
// The manual's (R01UH0887) section 23: a write of AGT while it counts goes to its reload value, and to its count at once, or
// at the underflow with a compare match on (23.3.1); 0 on a clock that is not PCLKB / 8 or / 2 asks for an interrupt as it
// starts (23.2.1). Not modelled: the count source's own delay to start, stop and load, the pulse output, event
// counter and measurement modes (said once), the pins.
import { Block } from './ra4m1-periph.js';
import { EVENTS } from './ra4m1-maps.js';

const TSTART = 1, TCSTF = 2, TSTOP = 4, TUNDF = 0x20, TCMAF = 0x40, TCMBF = 0x80;

export class Agt extends Block {
  constructor(soc, spec) {
    super(soc, spec, { 0: 2, 2: 2, 4: 2, 8: 1, 9: 1, 10: 1, 12: 1, 13: 1, 14: 1, 15: 1 }, 0x100);
    this.index = spec.index;
    this.reset();
  }

  reset() { this.count = this.reload = this.cma = this.cmb = 0xffff; this.cr = 0; this.mr1 = 0; this.mr2 = 0; this.cmsr = 0; this.other = {}; this.phase = 0; }

  /** The core's cycles in one count, or null: AGT0's underflow (AGT1's TCK 5). */
  period() {
    const c = this.soc.system.clocks, tck = (this.mr1 >>> 4) & 7;
    if (tck === 5 && this.index === 1) return null;
    if (tck === 5) this.soc.say('AGT0 counts its own underflows (AGTMR1\'s TCK is 5): only AGT1 can; it does not count', 'agt0-tck');
    const hz = tck === 0 ? c.PCLKB : tck === 1 ? c.PCLKB / 8 : tck === 3 ? c.PCLKB / 2
      : tck === 4 ? this.soc.system.hz('LOCO') / 2 ** (this.mr2 & 7) : tck === 6 ? this.soc.system.hz('SOSC') / 2 ** (this.mr2 & 7) : 0;
    return hz ? c.ICLK / hz : Infinity;
  }

  /** Whether it counts: on LOCO and the sub-clock with its module stopped too (MSTPCRD's notes 1 and 2). */
  get counting() { return (this.cr & TCSTF) !== 0 && (this.clocked || [4, 6].includes((this.mr1 >>> 4) & 7)); }

  /** `n` counts, none past the underflow's; the events at the time they fall on. */
  counts(n) {
    while (n > 0) {
      const step = this.toEvent();
      if (n < step) { this.count -= n; return; }
      n -= step;
      if (step > this.count) {
        this.count = this.reload;
        this.cr |= TUNDF;
        this.soc.icu.event(EVENTS[`AGT${this.index}_INT`]);
        if (this.index === 0) this.soc.agts[1]?.chained();
      } else this.count -= step;
      this.match();
    }
  }

  match() {
    if ((this.cmsr & 1) && this.count === this.cma) { this.cr |= TCMAF; this.soc.icu.event(EVENTS[`AGT${this.index}_COMPARE_A`]); }
    if ((this.cmsr & 0x10) && this.count === this.cmb) { this.cr |= TCMBF; this.soc.icu.event(EVENTS[`AGT${this.index}_COMPARE_B`]); }
  }

  /** The counts to its next event: a compare match under its count, or its underflow. */
  toEvent() {
    let n = this.count + 1;
    if ((this.cmsr & 1) && this.cma < this.count) n = Math.min(n, this.count - this.cma);
    if ((this.cmsr & 0x10) && this.cmb < this.count) n = Math.min(n, this.count - this.cmb);
    return n;
  }

  /** AGT0's underflow, counted by AGT1. */
  chained() { if (this.counting && this.period() === null) this.counts(1); }

  tick(cycles) {
    const p = this.counting ? this.period() : null;
    if (p === null || p === Infinity) return;
    this.phase += cycles / p;   // (of a count, not cycles: the core's clock may change in it)
    const n = Math.floor(this.phase + 1e-9);
    if (n) { this.phase = Math.max(0, this.phase - n); this.counts(n); }
  }

  next() {
    const p = this.counting ? this.period() : null;
    return p === null || p === Infinity ? Infinity : Math.max(1, Math.ceil((this.toEvent() - this.phase) * p - 1e-6));
  }

  read(off) {
    switch (off) {
      case 0: return this.count;
      case 2: return this.cma;
      case 4: return this.cmb;
      case 8: return this.cr;
      case 9: return this.mr1;
      case 10: return this.mr2;
      case 14: return this.cmsr;
      default: return this.other[off] ?? 0;
    }
  }

  write(off, v) {
    switch (off) {
      case 0:
        this.reload = v;
        if (!(this.cr & TSTART) || !(this.cmsr & 0x11)) { this.count = v; this.phase = 0; }
        break;
      case 2: this.cma = v; break;
      case 4: this.cmb = v; break;
      case 8: {
        const was = this.cr & TSTART;
        const flags = this.cr & v & (TUNDF | TCMAF | TCMBF);   // (cleared by 0)
        let run = this.cr & (TSTART | TCSTF);
        if (v & TSTOP) { run = 0; this.count = this.reload = 0xffff; this.phase = 0; } else if (v & TSTART) run = TSTART | TCSTF;
        else run = 0;
        this.cr = flags | run;
        if (run && !was && this.reload === 0 && ![1, 3].includes((this.mr1 >>> 4) & 7)) this.soc.icu.event(EVENTS[`AGT${this.index}_INT`]);
        break;
      }
      case 9:
        this.mr1 = v & 0x7f;
        if (v & 7) this.soc.say(`${this.name}'s mode ${v & 7} (AGTMR1's TMOD) is not modelled: it counts as a timer`, `mode-${this.name}`);
        break;
      case 10: this.mr2 = v & 0x87; break;
      case 14: this.cmsr = v & 0x77; break;
      default: this.other[off] = v;
    }
  }
}
