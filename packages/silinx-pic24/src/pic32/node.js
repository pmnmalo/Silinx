// silinx-pic24 - the PIC32MX as a node of a bench (#5506), as ../pic16/node.js is the PIC16's: its pins and its time in ps,
// from the system clock as the program changes it, the scheduler's run(t1, inputEvents) (docs/SPECIFICATION.md, "The device
// contract").
//
//   const node = new Pic32Node({ hex, crystals: { posc: 8e6, sosc: 32768 } });
//   const { outputs, t } = node.run(1e9, [{ pin: 'RD6', t: 5e8, value: 0 }]);

import { Pic32Mcu } from './mcu.js';

const ANALOG_PINS = Array.from({ length: 16 }, (_, n) => `RB${n}`);

export class Pic32Node {
  /** hex: the program's Intel HEX (text); device: its chip (device.js); crystals: the board's, in Hz (0: none). */
  constructor({ hex, device, crystals } = {}) {
    this.mcu = new Pic32Mcu(hex, { device, crystals });
    const { cpu, clock, ports } = this.mcu;
    /** Its pins' names, each an input and an output, and its A/D converter's. */
    this.pins = [...ports.pins.keys()];
    this.analogPins = ANALOG_PINS;
    // (the clock's stretches: each from a cycle, at a time, its period; the last one now's)
    this.spans = [{ cycle: 0, t: 0, ps: 1e12 / clock.hz }];
    this.end = 0;       // the run's last cycle, by the clock now
    this.goal = 0;      // its time
    clock.onChange({ after: () => this.clocked() });
    // (its input events to come: each a clock event, an edge at its own cycle whatever instruction is under way)
    this.due = [];
    this.arrive = () => this.arrived();
    this.out = [];
    /** A debugger's hooks (null: none): `before()` before each instruction (false: the run stops there), a jump and its delay
     *  slot one; `after(pc0, sp0)` once it ran, or an interrupt or an exception was taken: its address, and its stack pointer then. */
    this.before = null;
    this.after = null;
    this.from = null;   // ({ pc, sp }: the jump whose delay slot is to run)
    ports.onOffer((pin, value) => this.out.push({ pin, t: this.timeAt(cpu.now), value }));
  }

  /** The time (ps) of a cycle, and the first cycle at a time or after it. */
  timeAt(cycle) {
    let i = this.spans.length - 1;
    while (i && this.spans[i].cycle > cycle) i--;
    const s = this.spans[i];
    return Math.round(s.t + (cycle - s.cycle) * s.ps);
  }
  cycleAt(t) {
    const s = this.spans.at(-1);
    return s.cycle + Math.max(0, Math.ceil((t - s.t) / s.ps - 1e-6));
  }

  get time() { return this.timeAt(this.mcu.cpu.cycles); }

  /** The system clock changed: what was planned in its cycles, again. */
  clocked() {
    const cycle = this.mcu.cpu.now, last = this.spans.at(-1), ps = 1e12 / this.mcu.clock.hz;
    if (ps === last.ps) return;
    this.spans.push({ cycle, t: last.t + (cycle - last.cycle) * last.ps, ps });
    this.end = this.cycleAt(this.goal);
    this.plan();
  }

  plan() {
    const { cpu } = this.mcu;
    cpu.clearClockEvent(this.arrive);
    if (this.due.length) cpu.addClockEvent(this.arrive, this.cycleAt(this.due[0].t) - cpu.now);
  }
  arrived() {
    const { cpu, ports } = this.mcu;
    while (this.due.length && this.cycleAt(this.due[0].t) <= cpu.now) { const e = this.due.shift(); ports.setInput(e.pin, e.value); }
    this.plan();
  }

  /** A pin's value now: 0, 1, or null floating. */
  value(pin) { return this.mcu.ports.level(pin); }

  /** An analog pin's voltage from outside (V; null: none, its level's), from now on. */
  setAnalog(pin, volts) { this.mcu.adc.setAnalog(pin, volts); }

  /** The program run to t1 (ps; its last instruction may end past it), each input event { pin, t, value } applied at its
   *  time, the cycle at it or after: { outputs: what the chip gives its pins, each change (a pull-up's 1 too: ports.pulled
   *  says which; null: nothing), in time order, t: the time reached }. A program that goes no further, its handler's
   *  exceptions without end, leaves the peripherals running: the watchdog's reset starts it again. */
  run(t1, inputEvents = []) {
    const { cpu, ports } = this.mcu;
    for (const e of inputEvents) ports.pin(e.pin);
    this.due = [...this.due, ...inputEvents].sort((a, b) => a.t - b.t);
    this.goal = t1;
    this.end = this.cycleAt(t1);
    this.plan();
    cpu.tick();   // (those of now: before the next instruction, however the time is cut in runs)
    while (cpu.cycles < this.end) {
      const left = this.end - cpu.cycles;
      if (cpu.stuck || cpu.halted) { cpu.idle(left); continue; }
      if (!cpu.slot) {
        // (stopped: the time it got to, the pins' events to come kept)
        if (this.before?.() === false) return { outputs: this.out.splice(0).sort((a, b) => a.t - b.t), t: this.time };
        this.from = { pc: cpu.pc >>> 0, sp: cpu.r[29] >>> 0 };
      }
      cpu.step(left);
      if (this.after && !cpu.slot) this.after(this.from.pc, this.from.sp);
    }
    return { outputs: this.out.splice(0).sort((a, b) => a.t - b.t), t: Math.max(t1, this.time) };
  }

  /** The log since the last call: [{ kind, time (ps), text }]. */
  messages() {
    const said = this.mcu.cpu.log.splice(0).map(({ kind, cycle, text }) => ({ kind, time: this.timeAt(cycle), text }));
    this.spans.splice(0, this.spans.length - 1);
    return said;
  }
}
