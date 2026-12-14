// silinx-cortexm - an STM32 part as a node of a System (#6647, phase 3): its time in ps from HCLK, the scheduler's
// run(t1, inputEvents) (Silinx's docs/SPECIFICATION.md, "The device contract"), as silinx-pic24's Pic24Node does: each input
// event { pin, t, value } (0, 1, null: nothing drives it) applied at its time, the pins' changes the part drives coming
// back in time order. With no debugger attached, a BKPT is a HardFault, as on the board. A lockup stops the core: the
// node's time goes on, its pins as they were, said once. An input event that is the echo of the part's own drive (its
// pin's net's level as a circuit around it sends it back, a few microseconds later: a value the part drove in the last
// ECHO_PS) is no short circuit when the part has changed the pin since (an LCD's E pulsed in a few microseconds); a real
// one the circuit says too (its short on the net).
//
//   const node = new Stm32Node({ part: 'stm32f401re', hse: { hz: 8e6, bypassOnly: true }, image: readElf(bytes) });
//   const { outputs } = node.run(1e9, [{ t: 5e8, pin: 'PC13', value: 0 }]);
import { Stm32 } from './stm32.js';
import { PART_PINS } from './stm32-maps.js';

const FAULT = /^(UsageFault|BusFault|MemManage|HardFault|lockup)\b/;
/** How late a circuit's echo of a pin the part drives may come back (ps): 50 µs. */
const ECHO_PS = 50e6;

export class Stm32Node {
  /** part: 'stm32f103c8' or 'stm32f401re'; hse: the board's external clock; image: a program's (image.js). */
  constructor({ part, hse = null, image }) {
    this.soc = new Stm32(part, { hse });
    this.soc.cpu.debug = false;
    this.soc.load(image);
    this.pins = PART_PINS[part];
    this.out = [];
    this.logN = 0;
    this.drove = new Map();   // pin -> [[t, value]…]: the part's last drives of it, for its echoes
    this.soc.onChange((pin, value, t) => {
      this.out.push({ pin, t, value });
      const h = this.drove.get(pin) ?? [];
      h.push([t, value]);
      if (h.length > 16) h.shift();
      this.drove.set(pin, h);
    });
  }

  /** Whether the part drove `v` on `pin` at some time in the ECHO_PS before `t` (ps): a level it may hear back. */
  droveLately(pin, t, v) {
    const h = this.drove.get(pin) ?? [];
    for (let i = h.length - 1; i >= 0; i--) {
      if (h[i][1] === v) return true;
      if (h[i][0] <= t - ECHO_PS) return false;
    }
    return false;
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
    // (no copy, no sort with no input and no output: the scheduler's fine quantum runs it often, #7183)
    const events = inputEvents.length > 1 ? [...inputEvents].sort((a, b) => a.t - b.t) : inputEvents;
    for (const e of events) {
      this.runTo(e.t);
      // (a level the part drove of late: its echo)
      const v = e.value == null ? null : Number(e.value) ? 1 : 0;
      this.soc.setInput(e.pin, e.value, { echo: v != null && this.droveLately(e.pin, e.t, v) });
    }
    this.runTo(t1);
    const out = this.out.length ? this.out.splice(0) : [];
    return { outputs: out.length > 1 ? out.sort((a, b) => a.t - b.t) : out, t: this.time };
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
