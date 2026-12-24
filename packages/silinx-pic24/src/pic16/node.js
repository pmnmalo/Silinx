// silinx-pic24 - a mid-range PIC as a node of a bench (#5506; the PIC16F877A, or `device`'s chip, #10068), as node.js is the PIC24's: its pins and its time in ps,
// the scheduler's run(t1, inputEvents) (docs/SPECIFICATION.md, "The device contract").
//
//   const node = new Pic16Node({ hex, fosc: 4e6 });     // or { program, config }
//   const { outputs, t } = node.run(1e9, [{ pin: 'RB0', t: 5e8, value: 1 }]);

import { parseHex } from './hex.js';
import { PIC16F877A } from './device.js';
import { Pic16Mcu } from './mcu.js';

export class Pic16Node {
  /** device: its chip (device.js); hex: an Intel HEX's text, or program, config, config2 (its words) and eeprom (bytes); fosc: the oscillator's frequency (Hz), the board's;
   *  vdd: its supply (V); pulls: its outputs have a pull-up's 1 too, where nothing drives (ports.pulled says which are). */
  constructor({ device = PIC16F877A, hex, program, config, config2, eeprom, fosc, vdd, pulls = false } = {}) {
    this.log = [];
    const h = hex == null ? { program, config, config2, eeprom, warnings: [] } : parseHex(hex, device);
    for (const text of h.warnings) this.log.push({ kind: 'warning', cycle: 0, text });
    this.mcu = new Pic16Mcu({ device, program: h.program, config: h.config, config2: h.config2, eeprom: h.eeprom, fosc, vdd, log: this.log });
    /** Its pins' names, each an input and an output. */
    this.pins = this.mcu.ports.pins.map((p) => p.name);
    /** Its analog ones: its A/D converter's, or its comparators'. */
    this.analogPins = device.analogPins;
    this.out = [];
    this.mcu.ports[pulls ? 'onOffer' : 'onChange']((pin, value, t) => this.out.push({ pin, t, value }));
  }

  get time() { return this.mcu.time; }

  /** A pin's value now: 0, 1, or null floating. */
  value(pin) { return this.mcu.ports.value(pin); }

  /** An analog pin's voltage from outside (V; null: none, its level's), from now on. */
  setAnalog(pin, volts) { this.mcu.ports.setAnalog(pin, volts); }

  /** The program run to t1 (ps; its last instruction may end past it), each input event { pin, t, value } applied at its
   *  time, the cycle at it or after: { outputs: what the device drives, each change (null: nothing), in time order, t:
   *  the time reached }. */
  run(t1, inputEvents = []) {
    const { mcu } = this;
    for (const e of inputEvents) if (!mcu.ports.byName.has(e.pin)) throw new Error(`the ${mcu.device.name} has no pin '${e.pin}'`);
    // (clock events: an edge is at its own cycle, whatever instruction is under way, and wakes the device from Sleep then)
    for (const e of [...inputEvents].sort((a, b) => a.t - b.t)) mcu.scheduleTime(e.t, () => mcu.ports.setInput(e.pin, e.value));
    mcu.cpu.tick();   // (those of now: before the next instruction, however the time is cut in runs)
    mcu.runTo(t1);
    return { outputs: this.out.splice(0).sort((a, b) => a.t - b.t), t: Math.max(t1, mcu.time) };
  }

  /** The log since the last call: [{ kind, time (ps), text }]. */
  messages() { return this.log.splice(0).map(({ kind, cycle, time, text }) => ({ kind, time: time ?? this.mcu.timeAt(cycle), text })); }
}
