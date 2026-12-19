// silinx-cortexm - the STM32's GPIO ports (#6647, phase 3): the F1's (RM0008, 9.2: CRL and CRH's MODE and CNF, IDR,
// ODR, BSRR, BRR, LCKR) and the F4's (RM0368, 8.4: MODER, OTYPER, OSPEEDR, PUPDR, IDR, ODR, BSRR, LCKR, AFRL, AFRH).
// A pin's level:
//   - an output's: its ODR bit (open drain: a 1 released);
//   - an alternate function's: its peripheral's output when it drives the pin (a USART's TX, a timer's channel: the F1's
//     pin of the function, the F4's by AFRL/AFRH), else released;
//   - released or an input: what drives it from outside (setInput), else its pull-up or pull-down (the F1's input with
//     CNF 10, ODR choosing up or down; the F4's PUPDR), else floating (it reads 0).
// The pins the part drives come out as changes (onChange: pin, 0 / 1 / null released, time); every level's change
// reaches EXTI and the peripherals' inputs (onLevel). The F1's JTAG pins (PA15, PB3, PB4 and the SWD pair PA13, PA14)
// stay the debug port's until AFIO->MAPR's SWJ_CFG frees them: an output there drives nothing, said once. A pin driven
// both by the part and from outside at different levels is said once.
import { Peripheral } from './stm32-periph.js';

const F1_REGS = { CRL: 0, CRH: 4, IDR: 8, ODR: 0xc, BSRR: 0x10, BRR: 0x14, LCKR: 0x18 };
const F4_REGS = { MODER: 0, OTYPER: 4, OSPEEDR: 8, PUPDR: 0xc, IDR: 0x10, ODR: 0x14, BSRR: 0x18, LCKR: 0x1c, AFRL: 0x20, AFRH: 0x24 };
const F4_RESET = {
  A: { MODER: 0xa8000000, PUPDR: 0x64000000, OSPEEDR: 0x0c000000 },
  B: { MODER: 0x00000280, PUPDR: 0x00000100, OSPEEDR: 0x000000c0 },
};
// the debug port's pins on the F1 by SWJ_CFG (AFIO->MAPR bits 26:24)
const F1_JTAG = { 0: ['PA13', 'PA14', 'PA15', 'PB3', 'PB4'], 1: ['PA13', 'PA14', 'PA15', 'PB3'], 2: ['PA13', 'PA14'] };

export class GpioPort extends Peripheral {
  constructor(soc, spec) {
    super(soc, spec);
    this.letter = spec.name.slice(4);
    this.regs = soc.family === 'f1' ? F1_REGS : F4_REGS;
    this.byOff = Object.fromEntries(Object.entries(this.regs).map(([n, o]) => [o, n]));
    this.reset();
  }

  reset() {
    const r = Object.fromEntries(Object.keys(this.regs).map((n) => [n, 0]));
    if (this.soc.family === 'f1') { r.CRL = 0x44444444; r.CRH = 0x44444444; } else Object.assign(r, F4_RESET[this.letter] ?? {});
    this.r = r;
    this.refresh();
  }

  pin(n) { return `P${this.letter}${n}`; }

  /** Pin n's configuration: { mode: 'input' | 'output' | 'af' | 'analog', openDrain, pull: 1 | 0 | null }. */
  config(n) {
    if (this.soc.family === 'f1') {
      const c = ((n < 8 ? this.r.CRL : this.r.CRH) >>> (4 * (n & 7))) & 15, mode = c & 3, cnf = c >>> 2;
      if (mode === 0) return cnf === 0 ? { mode: 'analog' } : { mode: 'input', pull: cnf === 2 ? (this.r.ODR >>> n) & 1 : null };
      return { mode: cnf & 2 ? 'af' : 'output', openDrain: (cnf & 1) === 1, pull: null };
    }
    const mode = ['input', 'output', 'af', 'analog'][(this.r.MODER >>> (2 * n)) & 3];
    const pupd = (this.r.PUPDR >>> (2 * n)) & 3;
    return { mode, openDrain: ((this.r.OTYPER >>> n) & 1) === 1, pull: pupd === 1 ? 1 : pupd === 2 ? 0 : null, af: ((n < 8 ? this.r.AFRL : this.r.AFRH) >>> (4 * (n & 7))) & 15 };
  }

  /** What the part drives on pin n: 0, 1, or null (released). */
  driven(n) {
    const c = this.config(n), name = this.pin(n);
    if (c.mode !== 'output' && c.mode !== 'af') return null;
    if (this.soc.family === 'f1' && this.soc.debugPins().includes(name)) {
      this.soc.say(`${name} is an output, but the debug port keeps it (AFIO->MAPR's SWJ_CFG): it drives nothing`, `jtag-${name}`);
      return null;
    }
    const v = c.mode === 'output' ? (this.r.ODR >>> n) & 1 : this.soc.functionOutput(name, c.af);
    if (v == null) return null;
    return c.openDrain && v === 1 ? null : v;
  }

  /** Every pin's drive and level recomputed, their changes told. */
  refresh() {
    for (let n = 0; n < 16; n++) { const c = this.config(n); this.soc.pinChanged(this.pin(n), this.driven(n), c.pull ?? null, !!c.openDrain && (c.mode === 'output' || c.mode === 'af')); }
  }

  read(off) {
    const name = this.byOff[off];
    if (name === 'IDR') {
      let v = 0;
      for (let n = 0; n < 16; n++) if (this.soc.pinLevel(this.pin(n)) === 1 && this.config(n).mode !== 'analog') v |= 1 << n;
      return v;
    }
    return name ? this.r[name] : 0;
  }

  write(off, value) {
    const name = this.byOff[off];
    if (!name || name === 'IDR') return;
    if (name === 'BSRR') {
      const set = value & 0xffff, clear = (value >>> 16) & ~set;
      this.r.ODR = (this.r.ODR | set) & ~clear & 0xffff;
    } else if (name === 'BRR') this.r.ODR &= ~value & 0xffff;
    else if (name === 'ODR') this.r.ODR = value & 0xffff;
    else if (name === 'LCKR') this.r.LCKR = value & 0x1ffff;
    else this.r[name] = value >>> 0;
    this.refresh();
  }
}

/** The F1's debug pins under AFIO->MAPR's SWJ_CFG. */
export const f1DebugPins = (swj) => F1_JTAG[swj] ?? [];
