// Silinx - an AVR's timers as its datasheet has them (#9299), over avr8js's AVRTimer (core/bench-sim-avr.js):
// its registers, its modes and its phase-correct counting are avr8js's; the count of the other modes is made here, a
// timer clock at a time:
//   - a compare match acts at the timer clock after the count equals OCRnx (its flag, its pin), so a fast PWM output is
//     high OCRnx + 1 clocks of its period: one with OCRnx 0, all of them with OCRnx at TOP;
//   - the count restarts only when it equals TOP: a TOP written below it is missed, and it counts on to MAX and wraps;
//   - a write to TCNTn blocks the compare match of the next timer clock;
//   - a 16-bit timer's input capture (timer 1's ICP1, an Uno's D8): its edge (ICES1), its noise canceler (ICNC1, four equal samples), ICR1, ICF1 and
//     its interrupt; with ICR1 as TOP the pin is disconnected and ICF1 is set at TOP;
//   - a flag cleared by writing it 1, the others kept (avr8js's TIFRn write lost them);
//   - its pins' changes at their own cycle (`node.edge`), not the instruction's end.
// Isomorphic module, no DOM.

const FAST_PWM = 3, PHASE = new Set([1, 4]);   // (avr8js's TimerMode)
const TOP_OCRA = 1, TOP_ICR = 2;               // (its topValue when TOP is a register)
const AT_BOTTOM = 2, TOV_AT_TOP = 1;           // (its OCRUpdateMode, its TOVUpdateMode)
const ICF = 0x20, ICES = 0x40, ICNC = 0x80;    // (TIFR1's and TIMSK1's bit 5; TCCR1B's)

/** avr8js's AVRTimer (`Base`: loaded late, loadAvr8js) corrected; `node.edge`: the cycle of the pin change being
 *  made; `icp`: its input capture's pin ({ port, bit }), when it has one. */
export const avrTimer = (Base) => class extends Base {
  constructor(cpu, config, node, icp = null) {
    super(cpu, config);
    this.node = node;
    this.frozen = false;    // (its clock stopped: a deep sleep, core/bench-sim-avr-sleep.js)
    this.blocked = false;   // (TCNTn written: no compare match at the next timer clock)
    const rest = this.count;   // (avr8js's: with the count done here, its prescaler's change and its next event only)
    this.count = (reschedule = true, external = false) => {
      if (this.frozen) return;
      this.clocks(external);
      rest(reschedule, false);
    };
    const flags = [this.OVF, this.OCFA, this.OCFB];
    // (a third output, OCRnC, #10121: avr8js leaves its interrupt's enable out)
    if (this.hasOCRC) flags.push(this.enabled(this.OCFC));
    if (config.captureInterrupt) flags.push(this.capture(icp));
    cpu.writeHooks[config.TIFR] = (value, old, addr, mask = 0xff) => {
      for (const f of flags) cpu.clearInterruptByFlag(f, value & mask);
      return true;
    };
  }

  // the timer clocks since the last count (one, an edge of its external clock's)
  clocks(external) {
    const { cpu, divider } = this, was = this.node.edge;   // (another timer's, whose output is this one's capture pin)
    let n = external ? 1 : divider ? Math.floor((cpu.cycles - this.lastCycle) / divider) : 0;
    if (this.tcntUpdated) {   // (a write to TCNTn: over the clocks before it)
      if (!external) { this.lastCycle += n * divider; n = 0; }
      this.tcnt = this.tcntNext;
      this.tcntUpdated = false;
      this.blocked = true;
      if (this.tcnt === 0 && this.ocrUpdateMode === AT_BOTTOM) this.loadOcr();
    }
    while (n-- > 0) {
      if (!external) this.lastCycle += divider;
      this.node.edge = external ? cpu.cycles : this.lastCycle;
      if (PHASE.has(this.timerMode)) this.phaseClock(); else this.clock();
    }
    this.node.edge = was;
  }

  loadOcr() { this.ocrA = this.nextOcrA; this.ocrB = this.nextOcrB; this.ocrC = this.nextOcrC; }

  // a timer clock, phase correct: avr8js's
  phaseClock() {
    const up = this.countingUp;
    this.blocked = false;
    this.tcnt = this.phasePwmCount(this.tcnt, 1);
    if (this.topValue === TOP_ICR && up && !this.countingUp) this.cpu.setInterruptFlag(this.ICF);
  }

  // a timer clock in the other modes: its matches, then the count on, or back to 0 from TOP or MAX
  clock() {
    const { cpu, tcnt: v, blocked, compA, compB, compC } = this;
    this.blocked = false;
    const a = !blocked && v === this.ocrA, b = !blocked && v === this.ocrB, c = !blocked && this.hasOCRC && v === this.ocrC;
    const top = this.topValue === TOP_OCRA ? a : v === this.TOP, wrap = top || v === this.MAX;
    const pwm = this.timerMode === FAST_PWM;
    this.tcnt = wrap ? 0 : v + 1;
    if (a) cpu.setInterruptFlag(this.OCFA);
    if (b) cpu.setInterruptFlag(this.OCFB);
    if (c) cpu.setInterruptFlag(this.OCFC);
    if (top && this.topValue === TOP_ICR) cpu.setInterruptFlag(this.ICF);
    // (a fast PWM's match at TOP: the output's change at BOTTOM, at the same clock, wins; a toggle is the match's)
    const acts = (on, comp) => on && comp && !(pwm && wrap && comp !== 1);
    if (acts(a, compA)) this.updateCompPin(compA, 'A');
    if (acts(b, compB)) this.updateCompPin(compB, 'B');
    if (acts(c, compC)) this.updateCompPin(compC, 'C');
    if (!wrap) return;
    if (pwm && compA) this.updateCompPin(compA, 'A', true);
    if (pwm && compB) this.updateCompPin(compB, 'B', true);
    if (pwm && compC) this.updateCompPin(compC, 'C', true);
    if (this.ocrUpdateMode === AT_BOTTOM) this.loadOcr();
    if (v === this.MAX || this.tovUpdateMode === TOV_AT_TOP) cpu.setInterruptFlag(this.OVF);
  }

  // an interrupt of its own enabled by TIMSKn's writes, after avr8js's
  enabled(interrupt) {
    const { cpu, config } = this, enable = cpu.writeHooks[config.TIMSK];
    cpu.writeHooks[config.TIMSK] = (value, ...a) => { cpu.updateInterruptEnable(interrupt, value); return enable(value, ...a); };
    return interrupt;
  }

  // a timer's input capture unit on its ICPn pin (an output's level too); its flag
  capture({ port, bit }) {
    const { cpu, config } = this;
    this.ICF = { address: config.captureInterrupt, flagRegister: config.TIFR, flagMask: ICF, enableRegister: config.TIMSK, enableMask: ICF };
    this.enabled(this.ICF);
    // (ICR1 read low byte first, its high byte kept for the next read)
    cpu.readHooks[config.ICR] = (addr) => { cpu.data[addr + 1] = this.icr >> 8; return (cpu.data[addr] = this.icr & 0xff); };
    let level = false, last = 0;
    const edge = (value) => {
      if (value === level) return;
      level = value;
      if (this.frozen || this.topValue === TOP_ICR || value !== !!(this.TCCRB & ICES)) return;
      this.count(false);
      this.icr = this.tcnt;
      cpu.setInterruptFlag(this.ICF);
    };
    this.node.ports[port].externalClockListeners[bit] = (value) => {
      const n = ++last;
      if (this.TCCRB & ICNC && !this.frozen) cpu.addClockEvent(() => { if (n === last) edge(value); }, 4);
      else edge(value);
    };
    return this.ICF;
  }
};
