// silinx-msp430 - an MSP430 as a node of a System (#6648, phase 4a): its time in ps (the MCLK cycles at the clocks'
// frequencies, clocks.js), the scheduler's run(t1, inputEvents) (Silinx's docs/SPECIFICATION.md, "The device contract"), as
// silinx-pic24's Pic24Node and silinx-cortexm's Stm32Node do: each input event { pin, t, value } (0, 1, null: nothing
// drives it) applied at its time, the pins' changes the device drives coming back in time order (a UART's frames, a
// timer's PWM, a port's outputs). The CPU off with nothing to wake it (LPM4, its interrupts off): its time goes on to t1,
// its pins as they were. Its messages (a reset, a peripheral's) with their times. Its pins are named as Energia names
// them, P1_0 (a System's references are node.pin, a pin's name no dot), the device's P1.0.
//
//   const node = new Msp430Node({ device: 'MSP430G2553', image: parseHex(text) });
//   const { outputs } = node.run(1e9, [{ t: 5e8, pin: 'P1_3', value: 0 }]);

import { Msp430 } from './cpu.js';

// a pin's name in a System (P1_0) and the device's (P1.0)
const sysPin = (p) => p.replace('.', '_'), devPins = new Map();
const devPin = (p) => { let d = devPins.get(p); if (d === undefined) devPins.set(p, d = String(p).replace('_', '.')); return d; };
// a reset that says the program went wrong (an error); the others (the watchdog's, a password's) warnings
const ERROR = /^reset: (an illegal instruction|the PC out of range)/;

export class Msp430Node {
  /** device: 'MSP430G2553' or 'MSP430FR2433'; image: a program's bytes ([[address, byte], …], parseHex's, parseTiTxt's or
   *  parseElf's); crystal: whether the G2553's LFXT1 has its crystal (cpu.js). */
  constructor({ device = 'MSP430G2553', image = [], crystal = true } = {}) {
    this.cpu = new Msp430(device, { crystal });
    this.before = null;   // () → false to stop before an instruction (a debugger's breakpoint)
    this.after = null;    // (pc0, sp0) after a step (a debugger's call stack, its waves' variables)
    this.cpu.load(image);
    this.pins = this.cpu.ports.names.map(sysPin);
    this.out = [];
    this.logN = 0;
    this.logged = [];
    // (a change a peripheral's clock event makes at its own time, not at the end of the instruction it waited for: an
    // SPI clock's edges at their rate, #7360)
    this.cpu.ports.onChange((pin, value) => this.out.push({ pin: sysPin(pin), t: this.changeTime(), value }));
  }

  /** Its time (ps) since its power-on. */
  get time() { return Math.round(this.cpu.clocks.seconds() * 1e12); }

  // a pin's change's time (ps): a clock event's own, else now
  changeTime() {
    const at = this.cpu.eventAt;
    return at == null ? this.time : Math.round(this.cpu.clocks.secondsAt(at) * 1e12);
  }

  /** A pin's level now (what the device drives, else from outside, else its pull), null floating. */
  value(pin) { return this.cpu.ports.level(devPin(pin)); }

  /** Whether a pin is pulled, not driven (its pull-up or pull-down sets its level). */
  pulled(pin) { return this.cpu.ports.pulled(devPin(pin)); }

  setInput(pin, value) { this.cpu.ports.setInput(devPin(pin), value); }

  /** The program run to t1 (ps; its last instruction may end past it), each input event at its time: the outputs'
   *  changes since the last call, in time order, and the time reached. */
  run(t1, inputEvents = []) {
    const events = [...inputEvents].sort((a, b) => a.t - b.t);
    for (const e of events) {
      this.runTo(e.t);
      this.cpu.ports.setInput(devPin(e.pin), e.value == null ? null : Number(e.value) ? 1 : 0);
    }
    this.runTo(t1);
    return { outputs: this.out.splice(0).sort((a, b) => a.t - b.t), t: this.time };
  }

  /** The program run to t (ps): false when `before` stopped it before an instruction. */
  runTo(t) {
    const cpu = this.cpu;
    while (this.time < t) {
      if (this.before?.() === false) return false;
      const pc0 = cpu.pc, sp0 = cpu.sp;
      // (asleep, not past t: an input event at t may change what its next clock event does)
      const c = cpu.step(cpu.cycles + Math.max(1, Math.ceil(((t - this.time) / 1e12) * cpu.clocks.freq('MCLK'))));
      this.stamp();
      this.after?.(pc0, sp0);
      // (off with nothing to wake it: the time to t passes, its MCLK's cycles counted)
      if (c === 0 && cpu.sleeping) cpu.cycles += Math.max(1, Math.ceil(((t - this.time) / 1e12) * cpu.clocks.freq('MCLK')));
    }
    return true;
  }

  // the log's new lines with their times
  stamp() {
    const log = this.cpu.log;
    while (this.logged.length < log.length) this.logged.push(this.time);
  }

  /** Its log since the last call: [{ kind ('error' an illegal instruction's or the PC's reset, else 'warning'), time (ps),
   *  text }]. */
  messages() {
    this.stamp();
    const log = this.cpu.log, from = this.logN;
    this.logN = log.length;
    return log.slice(from).map((text, i) => ({ kind: ERROR.test(text) ? 'error' : 'warning', time: this.logged[from + i], text }));
  }
}
