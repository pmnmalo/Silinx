// silinx-cortexm - the STM32's external interrupts (#6647, phase 3): EXTI (RM0008 10.3, RM0368 10.3: IMR, EMR, RTSR,
// FTSR, SWIER, PR, lines 0-15 the pins'), and the line selection, the F1's AFIO (EXTICR1-4, and MAPR: USART1's remap,
// SWJ_CFG, the debug port's pins) or the F4's SYSCFG (EXTICR1-4). A line n follows pin n of the port its EXTICR selects:
// a rising or falling edge of its level, as RTSR and FTSR choose, sets its pending bit (PR, cleared by writing 1); its
// interrupt (EXTI0-4, EXTI9_5, EXTI15_10) is high while a pending line is unmasked (IMR).
import { Peripheral } from './stm32-periph.js';
import { EXTI_IRQ } from './stm32-maps.js';

const PORT_INDEX = { A: 0, B: 1, C: 2, D: 3, E: 4, H: 7 };

export class Exti extends Peripheral {
  constructor(soc, spec) {
    super(soc, spec);
    soc.onLevel((pin, level, t) => this.edge(pin, level, t));
    this.levels = new Map();
    this.reset();
  }

  reset() {
    this.imr = 0; this.emr = 0; this.rtsr = 0; this.ftsr = 0; this.pr = 0;
    this.update();
  }

  edge(pin, level) {
    const was = this.levels.get(pin) ?? null;
    this.levels.set(pin, level);
    if (level == null || was == null || level === was) return;
    const n = Number(pin.slice(2));
    const select = this.soc.byName.get(this.soc.family === 'f1' ? 'AFIO' : 'SYSCFG');
    if (!select || select.port(n) !== pin[1]) return;
    const bit = 1 << n;
    if ((level === 1 && (this.rtsr & bit)) || (level === 0 && (this.ftsr & bit))) {
      this.pr |= bit;
      this.update();
    }
  }

  update() {
    const live = this.pr & this.imr;
    for (const irq of [6, 7, 8, 9, 10, 23, 40]) {
      let high = false;
      for (let n = 0; n < 16; n++) if ((live >>> n) & 1 && EXTI_IRQ(n) === irq) high = true;
      this.interrupt(high, irq);
    }
  }

  read(off) {
    return [this.imr, this.emr, this.rtsr, this.ftsr, 0, this.pr][off >> 2] ?? 0;
  }

  write(off, value) {
    const v = value & 0x7fffff;
    switch (off) {
      case 0x00: this.imr = v; break;
      case 0x04: this.emr = v; break;
      case 0x08: this.rtsr = v; break;
      case 0x0c: this.ftsr = v; break;
      case 0x10: this.pr |= v & this.imr; break;
      case 0x14: this.pr &= ~v; break;
      default: break;
    }
    this.update();
  }
}

/** The F1's AFIO or the F4's SYSCFG: EXTICR1-4 (a line's port), and the F1's MAPR. */
export class LineSelect extends Peripheral {
  constructor(soc, spec) {
    super(soc, spec);
    this.reset();
  }

  reset() {
    this.exticr = [0, 0, 0, 0];
    this.mapr = 0;
    this.other = new Map();
  }

  /** The port letter line n follows. */
  port(n) {
    const i = (this.exticr[n >> 2] >>> (4 * (n & 3))) & 15;
    return Object.keys(PORT_INDEX).find((k) => PORT_INDEX[k] === i) ?? null;
  }

  read(off) {
    if (off >= 8 && off < 0x18) return this.exticr[(off - 8) >> 2];
    if (off === 4 && this.soc.family === 'f1') return this.mapr & ~(7 << 24);   // (SWJ_CFG reads 0)
    return this.other.get(off) ?? 0;
  }

  write(off, value) {
    if (off >= 8 && off < 0x18) { this.exticr[(off - 8) >> 2] = value & 0xffff; return; }
    if (off === 4 && this.soc.family === 'f1') {
      this.mapr = value >>> 0;
      this.soc.outputsChanged();
      return;
    }
    this.other.set(off, value >>> 0);
  }
}
