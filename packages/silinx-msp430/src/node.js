// silinx-msp430 - an MSP430 as a node of a System (#6648, phase 4a): its time in ps (the MCLK cycles at the clocks'
// frequencies, clocks.js), the scheduler's run(t1, inputEvents) (Silinx's docs/SYSTEMS.md, "The node contract"), as
// silinx-pic24's Pic24Node and silinx-cortexm's Stm32Node do: each input event { pin, t, value } (0, 1, null: nothing
// drives it) applied at its time, the pins' changes the device drives coming back in time order (a UART's frames, a
// timer's PWM, a port's outputs). The CPU off with nothing to wake it (LPM4, its interrupts off): its time goes on to t1,
// its pins as they were. Its messages (a reset, a peripheral's) with their times.
//
//   const node = new Msp430Node({ device: 'MSP430G2553', image: parseHex(text) });
//   const { outputs } = node.run(1e9, [{ t: 5e8, pin: 'P1.3', value: 0 }]);

import { Msp430 } from './cpu.js';

// a reset that says the program went wrong (an error); the others (the watchdog's, a password's) warnings
const ERROR = /^reset: (an illegal instruction|the PC out of range)/;

export class Msp430Node {
  /** device: 'MSP430G2553' or 'MSP430FR2433'; image: a program's bytes ([[address, byte], …], parseHex's or parseTiTxt's). */
  constructor({ device = 'MSP430G2553', image = [] } = {}) {
    this.cpu = new Msp430(device);
    this.cpu.load(image);
    this.pins = [...this.cpu.ports.names];
    this.out = [];
    this.logN = 0;
    this.logged = [];
    this.cpu.ports.onChange((pin, value) => this.out.push({ pin, t: this.time, value }));
  }

  /** Its time (ps) since its power-on. */
  get time() { return Math.round(this.cpu.clocks.seconds() * 1e12); }

  /** A pin's level now (what the device drives, else from outside, else its pull), null floating. */
  value(pin) { return this.cpu.ports.level(pin); }

  /** Whether a pin is pulled, not driven (its pull-up or pull-down sets its level). */
  pulled(pin) { return this.cpu.ports.pulled(pin); }

  setInput(pin, value) { this.cpu.ports.setInput(pin, value); }

  /** The program run to t1 (ps; its last instruction may end past it), each input event at its time: the outputs'
   *  changes since the last call, in time order, and the time reached. */
  run(t1, inputEvents = []) {
    const events = [...inputEvents].sort((a, b) => a.t - b.t);
    for (const e of events) {
      this.runTo(e.t);
      this.cpu.ports.setInput(e.pin, e.value == null ? null : Number(e.value) ? 1 : 0);
    }
    this.runTo(t1);
    return { outputs: this.out.splice(0).sort((a, b) => a.t - b.t), t: this.time };
  }

  runTo(t) {
    const cpu = this.cpu;
    while (this.time < t) {
      // (asleep, not past t: an input event at t may change what its next clock event does)
      const c = cpu.step(cpu.cycles + Math.max(1, Math.ceil(((t - this.time) / 1e12) * cpu.clocks.freq('MCLK'))));
      this.stamp();
      // (off with nothing to wake it: the time to t passes, its MCLK's cycles counted)
      if (c === 0 && cpu.sleeping) cpu.cycles += Math.max(1, Math.ceil(((t - this.time) / 1e12) * cpu.clocks.freq('MCLK')));
    }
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
