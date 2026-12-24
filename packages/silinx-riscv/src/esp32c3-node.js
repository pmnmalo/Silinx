// silinx-riscv - the ESP32-C3 as a node of a System (#9232, phase 2): the scheduler's run(t1, inputEvents) (Silinx's
// docs/SPECIFICATION.md, "The device contract"), as silinx-cortexm's Stm32Node: each input event { pin, t, value } (0, 1,
// null: nothing drives it) applied at its time, the changes of the pins the chip drives coming back in time order. With
// no debugger attached, an EBREAK is an exception, as on the board.
//
//   const node = new Esp32c3Node({ image: { entry, segments } });
//   const { outputs } = node.run(1e9, [{ t: 5e8, pin: 'GPIO9', value: 0 }]);
import { Esp32c3 } from './esp32c3.js';
import { PIN_COUNT, pinName } from './esp32c3-gpio.js';

const NUMBER = new Map(Array.from({ length: PIN_COUNT }, (_, n) => [pinName(n), n]));
// what stops the program or resets the chip, an error; the rest, a warning
const FAULT = /^(illegal instruction|instruction access fault|load access fault|store access fault|stopped|the chip was reset)\b/;

export class Esp32c3Node {
  /** image: a program { entry, segments: [{ address, data }] }. */
  constructor({ image }) {
    this.chip = new Esp32c3();
    this.pins = [...NUMBER.keys()];
    this.out = [];
    this.told = 0;
    this.chip.load(image);
    this.chip.gpio.onChange((pin, value, t) => this.out.push({ pin, t, value }));
  }

  get time() { return this.chip.ps; }
  get cpu() { this.chip.settle(); return this.chip.cpu; }

  number(pin) {
    const n = NUMBER.get(pin);
    if (n === undefined) throw new Error(`the ESP32-C3 has no pin ${pin}`);
    return n;
  }

  /** A pin's level now (what the chip drives, else from outside, else its pull), null floating. */
  value(pin) { return this.chip.gpio.level[this.number(pin)]; }

  /** Whether a pin is pulled, not driven: neither the chip nor the outside, its pull-up or pull-down sets its level. */
  pulled(pin) {
    const n = this.number(pin), g = this.chip.gpio;
    return g.drive[n] === null && g.mux.pull(n) !== null;
  }

  setInput(pin, value) { this.chip.setInput(this.number(pin), value); }

  /** The program run to t1 (ps; its last instruction may end past it), each input event at its time: { outputs, t }. */
  run(t1, inputEvents = []) {
    const events = inputEvents.length > 1 ? [...inputEvents].sort((a, b) => a.t - b.t) : inputEvents;
    for (const e of events) {
      this.chip.runTo(e.t, true);
      this.setInput(e.pin, e.value);
    }
    this.chip.runTo(t1, true);
    return { outputs: this.out.length ? this.out.splice(0) : [], t: this.time };
  }

  /** The chip's log since the last call: [{ kind, time (ps), text }]. */
  messages() {
    const log = this.chip.cpu.log;
    return log.slice(this.told, (this.told = log.length)).map((m) => ({ kind: FAULT.test(m.message) ? 'error' : 'warning', time: m.time, text: m.message }));
  }
}
