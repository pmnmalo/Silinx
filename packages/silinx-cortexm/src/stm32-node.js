// silinx-cortexm - an STM32 part as a node of a System (#6647, phase 3): its time in ps from HCLK, the scheduler's
// run(t1, inputEvents) (Silinx's docs/SYSTEMS.md, "The node contract"), as silinx-pic24's Pic24Node does: each input
// event { pin, t, value } (0, 1, null: nothing drives it) applied at its time, the pins' changes the part drives coming
// back in time order. With no debugger attached, a BKPT is a HardFault, as on the board. A lockup stops the core: the
// node's time goes on, its pins as they were, said once.
//
//   const node = new Stm32Node({ part: 'stm32f401re', hse: { hz: 8e6, bypassOnly: true }, image: readElf(bytes) });
//   const { outputs } = node.run(1e9, [{ t: 5e8, pin: 'PC13', value: 0 }]);
import { Stm32 } from './stm32.js';
import { PART_PINS } from './stm32-maps.js';

const FAULT = /^(UsageFault|BusFault|MemManage|HardFault|lockup)\b/;

export class Stm32Node {
  /** part: 'stm32f103c8' or 'stm32f401re'; hse: the board's external clock; image: a program's (image.js). */
  constructor({ part, hse = null, image }) {
    this.soc = new Stm32(part, { hse });
    this.soc.cpu.debug = false;
    this.soc.load(image);
    this.pins = PART_PINS[part];
    this.out = [];
    this.logN = 0;
    this.soc.onChange((pin, value, t) => this.out.push({ pin, t, value }));
  }

  get time() { return this.soc.time; }
  get cpu() { return this.soc.cpu; }

  /** A pin's level now (what the part drives, else from outside, else its pull), null floating. */
  value(pin) { return this.soc.pinLevel(pin); }

  /** Whether a pin is pulled, not driven: the part leaves it, its pull-up or pull-down sets its level. */
  pulled(pin) {
    const p = this.soc.pins.get(pin);
    return !!p && p.driven == null && p.pull != null;
  }

  setInput(pin, value) { this.soc.setInput(pin, value); }

  /** The program run to t1 (ps; its last instruction may end past it), each input event at its time: the outputs'
   *  changes since the last call, in time order, and the time reached. */
  run(t1, inputEvents = []) {
    const events = [...inputEvents].sort((a, b) => a.t - b.t);
    for (const e of events) {
      this.runTo(e.t);
      this.soc.setInput(e.pin, e.value);
    }
    this.runTo(t1);
    return { outputs: this.out.splice(0).sort((a, b) => a.t - b.t), t: this.time };
  }

  runTo(t) {
    const soc = this.soc;
    soc.runTo(t);
    // (a locked-up core: its peripherals' clock stopped with it, its time on)
    if (soc.cpu.lockup && soc.ps < t) soc.ps = t;
  }

  /** The part's log since the last call: [{ kind ('error' a fault or a lockup, else 'warning'), time (ps), text }]. */
  messages() {
    const log = this.soc.cpu.log;
    return log.slice(this.logN, (this.logN = log.length)).map((m) => ({ kind: FAULT.test(m.message) ? 'error' : 'warning', time: m.time ?? 0, text: m.message }));
  }
}
