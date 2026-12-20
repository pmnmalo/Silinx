// silinx-cortexm - the RP2350's PWM (#9138; the RP2350 datasheet's 12.5, the Pico SDK's hardware/regs/pwm.h): its 12
// slices, each CSR (EN, PH_CORRECT, A_INV, B_INV, DIVMODE, PH_RET, PH_ADV), DIV (INT.FRAC, 8.4: INT 0 is 256), CTR, CC
// (A, B) and TOP at 0x14 apart; EN (every slice's CSR.EN at once), INTR and the two IRQs' INTE, INTF and INTS
// (PWM_IRQ_WRAP_0 and 1: IRQs 8 and 9). A slice's counter steps once every DIV cycles of clk_sys (DIVMODE 0), while B
// is high (1), or at each rising (2) or falling (3) edge of B every DIV edges; free-running, it counts 0 to TOP and
// wraps (TOP + 1 steps); phase-correct, it counts up to TOP and down to 0, each end held a step (2 (TOP + 1) steps),
// and wraps at the bottom. An output is high while the counter is below its CC (inverted by A_INV, B_INV); CC and TOP
// written while the slice runs take effect at its next wrap. Each wrap sets its INTR bit and is a DREQ of the DMA
// (PWM_WRAP0-11: 32-43). The outputs on the pins of FUNCSEL 4: GPIO n is slice (n >> 1) & 7's A (even) or B (odd);
// B an input (not driven) in DIVMODE 1-3. The time: in sixteenths of a cycle, so a tick(a) then a tick(b) is a
// tick(a + b).
import { Peripheral } from './rp2350-periph.js';

const SLICES = 12;
const EN = 1, PH_CORRECT = 2, A_INV = 4, B_INV = 8, PH_RET = 0x40, PH_ADV = 0x80;

/** GPIO n's PWM function (FUNCSEL 4): { slice, channel: 'A' or 'B' }. */
export function pwmSignal(n) { return { slice: (n >>> 1) & 7, channel: n & 1 ? 'B' : 'A' }; }

export class Pwm extends Peripheral {
  constructor(soc) {
    super(soc, 'PWM', 0x400a8000, { irq: 8, block: 'PWM' });
    this.reset();
  }

  reset() {
    this.s = Array.from({ length: SLICES }, () => ({ csr: 0, div: 0x10, ctr: 0, cc: 0, top: 0xffff, nextCc: 0, nextTop: 0xffff,
      down: false, acc: 0, b: 0 }));
    this.intr = 0;
    this.inte = [0, 0];
    this.intf = [0, 0];
    this.update();
  }

  // a step's sixteenths of a cycle (or of an edge of B)
  step16(s) { const int = (s.div >>> 4) & 0xff; return (int || 256) * 16 + (s.div & 0xf); }
  mode(s) { return (s.csr >>> 4) & 3; }

  /** Slice n's channel's output (0 or 1), or null when B is its input. */
  output(n, channel) {
    const s = this.s[n];
    if (channel === 'B') return this.mode(s) ? null : (s.ctr < s.cc >>> 16 ? 1 : 0) ^ ((s.csr & B_INV) ? 1 : 0);
    return (s.ctr < (s.cc & 0xffff) ? 1 : 0) ^ ((s.csr & A_INV) ? 1 : 0);
  }

  // the steps slice s can take with no change of its outputs and no wrap (its next step is one of them)
  quiet(s) {
    const a = s.cc & 0xffff, b = s.cc >>> 16, top = s.top;
    if (s.ctr > top) return 0xffff - s.ctr;   // (TOP lowered under the counter: it runs on to 0xffff)
    let q;
    if (!s.down) {
      q = top - s.ctr;
      for (const c of [a, b]) if (c > s.ctr && c <= top) q = Math.min(q, c - s.ctr - 1);
    } else {
      q = s.ctr;
      for (const c of [a, b]) if (c >= 1 && c <= s.ctr) q = Math.min(q, s.ctr - c);
    }
    return q;
  }

  // slice n's one step (at t, ps): its outputs' changes, its wrap
  one(n, t) {
    const s = this.s[n], before = this.output(n, 'A') | (this.output(n, 'B') ?? 0) << 1;
    let wrap = false;
    if (s.csr & PH_CORRECT) {
      if (!s.down) { if (s.ctr >= s.top) s.down = true; else s.ctr++; }
      else if (s.ctr === 0) { s.down = false; wrap = true; } else s.ctr--;
    } else if (s.ctr === s.top || s.ctr === 0xffff) { s.ctr = 0; wrap = true; } else s.ctr++;
    if (wrap) { s.cc = s.nextCc; s.top = s.nextTop; }
    const after = this.output(n, 'A') | (this.output(n, 'B') ?? 0) << 1;
    if (after !== before) this.soc.outputsChanged(t);
    if (wrap) {
      this.intr |= 1 << n;
      this.update();
      this.soc.dma?.pulse(32 + n);
    }
  }

  // slice n's `steps` steps, the last at t (ps): the quiet ones at once, each other one by one
  advance(n, steps, t) {
    const s = this.s[n];
    while (steps > 0) {
      const q = Math.min(this.quiet(s), steps - 1);
      if (q > 0) { s.ctr += s.down ? -q : q; steps -= q; }
      this.one(n, t);
      steps--;
    }
  }

  /** The counters advanced `cycles` of clk_sys from t0 (ps): each step at its time. */
  tick(cycles, t0) {
    const ps = this.soc.psPerCycle, end = t0 + cycles * ps;
    for (let n = 0; n < SLICES; n++) {
      const s = this.s[n], m = this.mode(s);
      if (!(s.csr & EN) || m > 1 || (m === 1 && !s.b)) continue;
      const step = this.step16(s);
      s.acc += cycles * 16;
      while (s.acc >= step) {
        const k = Math.min(this.quiet(s) + 1, Math.floor(s.acc / step));
        s.acc -= k * step;
        this.advance(n, k, end - s.acc * ps / 16);
      }
    }
  }

  next() {
    let c = Infinity;
    for (const s of this.s) {
      const m = this.mode(s);
      if (!(s.csr & EN) || m > 1 || (m === 1 && !s.b)) continue;
      c = Math.min(c, ((this.quiet(s) + 1) * this.step16(s) - s.acc) / 16);
    }
    return Math.max(1, Math.ceil(c));
  }

  /** The pins' inputs changed (rp2350.js): each slice's B, its gate or its counted edges (DIVMODE 1-3). */
  sense(t) {
    for (let n = 0; n < SLICES; n++) {
      const s = this.s[n], m = this.mode(s);
      if (!m) continue;
      const b = this.soc.pwmInput(n) ?? 0, was = s.b;
      s.b = b;
      if (!(s.csr & EN) || m === 1 || b === was || (m === 2) !== (b === 1)) continue;
      s.acc += 16;
      const step = this.step16(s);
      while (s.acc >= step) { s.acc -= step; this.one(n, t); }
    }
  }

  ints(k) { return (this.intr & this.inte[k]) | this.intf[k]; }

  update() { for (let k = 0; k < 2; k++) this.interrupt(this.ints(k) !== 0, 8 + k); }

  read(off) {
    if (off < 0x14 * SLICES) {
      const s = this.s[Math.floor(off / 0x14)];
      switch (off % 0x14) {
        case 0x00: return s.csr;
        case 0x04: return s.div;
        case 0x08: return s.ctr;
        case 0x0c: return s.nextCc >>> 0;
        default: return s.nextTop;
      }
    }
    switch (off) {
      case 0xf0: return this.s.reduce((v, s, n) => v | (s.csr & EN) << n, 0);
      case 0xf4: return this.intr;
      case 0xf8: return this.inte[0];
      case 0xfc: return this.intf[0];
      case 0x100: return this.ints(0);
      case 0x104: return this.inte[1];
      case 0x108: return this.intf[1];
      case 0x10c: return this.ints(1);
      default: return 0;
    }
  }

  write(off, value) {
    if (off < 0x14 * SLICES) {
      const n = Math.floor(off / 0x14), s = this.s[n];
      switch (off % 0x14) {
        case 0x00: {
          const was = s.csr;
          s.csr = value & 0x3f;
          if (this.mode(s) !== ((was >>> 4) & 3)) s.b = this.soc.pwmInput(n) ?? 0;
          if (value & PH_ADV && s.csr & EN) this.one(n, this.soc.time);
          if (value & PH_RET && s.csr & EN) s.acc -= this.step16(s);
          if ((was ^ s.csr) & (A_INV | B_INV) || (this.mode(s) === 0) !== (((was >>> 4) & 3) === 0)) this.soc.outputsChanged();
          break;
        }
        case 0x04: s.div = value & 0xfff; break;
        case 0x08: s.ctr = value & 0xffff; s.down = false; this.soc.outputsChanged(); break;
        case 0x0c: s.nextCc = value >>> 0; if (!(s.csr & EN)) { s.cc = s.nextCc; this.soc.outputsChanged(); } break;
        default: s.nextTop = value & 0xffff; if (!(s.csr & EN)) s.top = s.nextTop; break;
      }
      return;
    }
    switch (off) {
      case 0xf0: this.s.forEach((s, n) => { s.csr = (s.csr & ~EN) | ((value >>> n) & 1); }); break;
      case 0xf4: this.intr &= ~value; break;
      case 0xf8: this.inte[0] = value & 0xfff; break;
      case 0xfc: this.intf[0] = value & 0xfff; break;
      case 0x104: this.inte[1] = value & 0xfff; break;
      case 0x108: this.intf[1] = value & 0xfff; break;
      default: break;
    }
    this.update();
  }
}
