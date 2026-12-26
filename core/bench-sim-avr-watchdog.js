// Silinx - an AVR's watchdog (#9393), as its datasheet has it (Watchdog Timer; MCUSR, WDTCSR), for
// core/bench-sim-avr.js's node: a counter of its own 128 kHz oscillator, running in every sleep mode, its time-out 2K
// cycles (16 ms) doubled by each step of WDP3..0, to 1024K (8.192 s).
//   - Its modes: WDIE an interrupt at each time-out; WDE a reset; both, the interrupt first, whose routine's call clears
//     WDIE (the reset at the next time-out, as when the interrupt was not taken by then).
//   - Clearing WDE or changing WDP takes the timed sequence: WDCE and WDE written 1 together, then the new values, WDCE 0,
//     within four cycles. Setting WDE, and WDIE, take none.
//   - `wdr` alone restarts the count, not a write to WDTCSR: a shorter time-out expires at its next multiple.
//   - WDE stays set while MCUSR's WDRF is, which a watchdog reset sets: the program starts again with the watchdog on,
//     at 16 ms.
//   - On a board its bootloader runs first (Optiboot 4.4, the one Arduino ships for the Uno and the Nano): it clears MCUSR
//     and turns the watchdog off, then jumps to the program, so that is how the program finds them. Not its code: what it
//     leaves in both, and its cycles. A chip on its own (`node.bootloader` false) has none. A Pro Mini's (#10121, its board's
//     `keepsWatchdog`) leaves both as the reset made them: a watchdog reset is then followed by others, its program never run.
// Not avr8js's AVRWatchdog, which differs in most of these (setting WDE refused without the sequence, WDRF not holding
// WDE, the count restarted by any write, the I/O registers kept by a reset). Isomorphic module, no DOM.

const MCUSR = 0x54, WDTCSR = 0x60;
const PORF = 0x01, WDRF = 0x08;
const WDIF = 0x80, WDIE = 0x40, WDCE = 0x10, WDE = 0x08, WDP = 0x27;
const WINDOW = 4;       // (the cycles WDCE stays set)
const osc = (hz) => hz / 128e3;   // (the CPU's cycles in one of the watchdog oscillator's: 125 at 16 MHz)
/** A watchdog reset's length (cycles): its pulse, then the Uno's and the Nano's fuses' delay (SUT = 11, CKSEL0 = 1): 14
 *  cycles and 8K of the watchdog oscillator's, and the crystal's start-up, 16K. */
export const resetCycles = (hz) => 1 + 14 + 8192 * osc(hz) + 16384;
export const RESET_CYCLES = resetCycles(16e6);
export { BOOT_CYCLES } from './avr-chips.js';

/** A time-out (the CPU's cycles, its clock `hz`) of WDTCSR's value; WDP3..0's reserved codes, 10 to 15, as the longest. */
export const watchdogCycles = (wdtcsr, hz = 16e6) => (2048 << Math.min(((wdtcsr & 0x20) >> 2) | (wdtcsr & 7), 9)) * osc(hz);

export class AvrWatchdog {
  /** `node`: the AvrNode (its cpu, its registers just reset; `bootloader`, a board's); `flags`: MCUSR's before a watchdog reset, none at power-on. */
  constructor(node, flags = null) {
    const cpu = node.cpu, d = cpu.data;
    Object.assign(this, { cpu, hz: node.hz, from: cpu.cycles, due: 0, opened: -Infinity, expired: null });
    if (node.bootloader && !node.avr.keepsWatchdog) d[MCUSR] = d[WDTCSR] = 0;
    else {
      d[MCUSR] = flags === null ? PORF : flags | WDRF;
      if (flags !== null) d[WDTCSR] = WDE;
    }
    this.interrupt = {
      address: node.chip.wdt, flagRegister: WDTCSR, enableRegister: WDTCSR, enableMask: WDIE,
      // (what its routine's call clears: WDIE too with WDE set)
      get flagMask() { return d[WDTCSR] & WDE ? WDIF | WDIE : WDIF; },
    };
    this.timeout = () => this.expire();
    cpu.onWatchdogReset = () => this.restart();
    cpu.writeHooks[WDTCSR] = (v) => { this.write(v); return true; };
    cpu.readHooks[WDTCSR] = () => {
      if (cpu.cycles > this.opened + WINDOW) d[WDTCSR] &= ~WDCE;
      return d[WDTCSR];
    };
    // (its flags cleared by a 0, never set by a 1)
    cpu.writeHooks[MCUSR] = (v, old) => { d[MCUSR] = v & old; return true; };
  }

  get running() { return !!(this.cpu.data[WDTCSR] & (WDE | WDIE)); }

  write(v) {
    const { cpu, interrupt } = this, d = cpu.data, old = d[WDTCSR], was = this.running;
    const timed = !(v & WDCE) && cpu.cycles <= this.opened + WINDOW;
    const wde = v & WDE || (!timed && old & WDE) || d[MCUSR] & WDRF ? WDE : 0;
    d[WDTCSR] = (old & WDIF & ~v) | (v & (WDIE | WDCE)) | wde | ((timed ? v : old) & WDP);
    this.opened = v & WDCE && v & WDE ? cpu.cycles : -Infinity;
    if ((d[WDTCSR] & (WDIF | WDIE)) === (WDIF | WDIE)) cpu.queueInterrupt(interrupt); else cpu.clearInterrupt(interrupt, false);
    if (!was) this.from = cpu.cycles;
    this.schedule();
  }

  /** The count from 0 (`wdr`; a reset's end). */
  restart() { this.from = this.cpu.cycles; this.schedule(); }

  // its next time-out: the count's next multiple of the period
  schedule() {
    const { cpu, from } = this;
    cpu.clearClockEvent(this.timeout);
    if (!this.running) return;
    const n = watchdogCycles(cpu.data[WDTCSR], this.hz);
    this.due = from + n * (Math.floor((cpu.cycles - from) / n) + 1);
    cpu.addClockEvent(this.timeout, this.due - cpu.cycles);
  }

  // a time-out: the interrupt, or the reset (`expired`, its cycle: made by the node once the CPU's tick is over, which
  // would put back the clock events a reset clears; no interrupt taken before it)
  expire() {
    const { cpu } = this, r = cpu.data[WDTCSR];
    if (r & WDE && (!(r & WDIE) || r & WDIF)) { this.expired = this.due; cpu.nextInterrupt = -1; return; }
    cpu.setInterruptFlag(this.interrupt);
    this.due += watchdogCycles(r, this.hz);
    cpu.addClockEvent(this.timeout, this.due - cpu.cycles);
  }
}
