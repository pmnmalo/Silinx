// silinx-riscv - the ESP32-C3's pins (#9232, phase 2; the Technical Reference Manual, chapter 5): the GPIO registers, the
// GPIO matrix (each pin's output signal, each peripheral's input pin) and the IO MUX (a pin's function, its input enable,
// its pulls). A pin's level:
//   - what the chip drives: with function 1 (GPIO; some pins' 0 too), its bit of GPIO_OUT when its output signal is 128 and its bit of
//     GPIO_ENABLE is set, or a peripheral's signal; with function 0, UART0's TX on GPIO21; an open-drain 1 is released;
//   - released: what drives it from outside (setInput), else its pull-up or pull-down, else floating (it reads 0).
// A pin is read with its input enabled only (FUN_IE). Each pin's interrupt is on an edge or a level (GPIO_PINn's
// INT_TYPE), kept in GPIO_STATUS until it is cleared (a level that lasts sets it again).
//
// Not modelled, said once when a program asks for it: the other functions of the pins (JTAG, the flash's SPI) and the
// output signals of the peripherals that are not modelled. Not said: the input filter, the synchronisation's cycles, the
// drive strength, the light sleep's settings, the pins' hold.
import { Peripheral } from './esp32c3-periph.js';

export const PIN_COUNT = 22;
export const pinName = (n) => `GPIO${n}`;
const OUT = 0x04, ENABLE = 0x20, IN = 0x3c, STATUS = 0x44, PCPU_INT = 0x5c, PIN0 = 0x74, STATUS_NEXT = 0x14c, IN_SEL0 = 0x154, OUT_SEL0 = 0x554;
const SET = 4, CLEAR = 8;                      // a register's W1TS and W1TC, after it
const ALL = (1 << PIN_COUNT) - 1;
const SIMPLE = 128;                            // the output signal of GPIO_OUT
const FUN_PD = 1 << 7, FUN_PU = 1 << 8, FUN_IE = 1 << 9;
// each pin's IO MUX at a reset (table 5.12-1's "Reset" column: 0 no input, 1 input, 3 input and pull-up, 4 pull-up)
const RESET = '0011111113103333330034';
const MUX = { 0: 0x800, 1: 0x800 | FUN_IE, 3: 0x800 | FUN_IE | FUN_PU, 4: 0x800 | FUN_PU };

// the pins whose function 0 is their GPIO too (table 5.12-1)
const PLAIN = new Set([0, 1, 2, 3, 8, 9, 10, 11, 18, 19]);

export class Gpio extends Peripheral {
  constructor(chip, base, muxBase, source) {
    super(chip, 'GPIO', base, 0x1000);
    this.interrupt = source;
    this.mux = new IoMux(chip, muxBase, this);
    this.outside = new Array(PIN_COUNT).fill(null);   // what drives each pin from outside: 0, 1, null
    this.level = new Array(PIN_COUNT).fill(null);
    this.drive = new Array(PIN_COUNT).fill(null);
    this.listeners = [];
    this.reset();
  }

  reset() {
    super.reset();
    this.mux.reset();
    for (let n = 0; n < PIN_COUNT; n++) this.r.set(OUT_SEL0 + 4 * n, SIMPLE);
    this.status = 0;
  }

  /** fn(pin, value, t) at each change of what the chip drives (0, 1, or null: released). */
  onChange(fn) { this.listeners.push(fn); }

  /** What the chip drives on pin n: 0, 1 or null. */
  driven(n) {
    const f = this.mux.function(n);
    let v, enabled;
    if (f === 1 || (f === 0 && PLAIN.has(n))) {
      const sel = this.kept(OUT_SEL0 + 4 * n), signal = sel & 0xff;
      const own = signal === SIMPLE || sel & (1 << 9);
      enabled = own ? (this.kept(ENABLE) >>> n) & 1 : 1;
      if (sel & (1 << 10)) enabled ^= 1;
      if (!enabled) return null;
      v = signal === SIMPLE ? (this.kept(OUT) >>> n) & 1 : this.chip.outputSignal(signal);
      if (v == null) {
        this.chip.say(`${pinName(n)}: the output signal ${signal} is of a peripheral that is not modelled: it drives nothing`, `signal-${signal}`);
        return null;
      }
      if (sel & (1 << 8)) v ^= 1;
    } else {
      v = this.chip.directOutput(n, f);
      if (v == null) return null;
    }
    return v && this.kept(PIN0 + 4 * n) & 4 ? null : v;
  }

  /** What pin n reads: its level with its input enabled, else 0. */
  input(n) { return this.mux.kept(4 + 4 * n) & FUN_IE && this.level[n] === 1 ? 1 : 0; }

  /** A peripheral's input signal through the matrix, or `direct`, its pin by the IO MUX (null: it has none, idle). */
  inputSignal(signal, direct = null) {
    const sel = this.kept(IN_SEL0 + 4 * signal);
    if (!(sel & (1 << 6))) return direct !== null && this.mux.function(direct) === 0 ? this.input(direct) : 1;
    const from = sel & 31;
    const v = from === 0x1f ? 0 : from === 0x1e ? 1 : from < PIN_COUNT ? this.input(from) : 0;
    return sel & (1 << 5) ? v ^ 1 : v;
  }

  setInput(n, value) { this.outside[n] = value == null ? null : Number(value) ? 1 : 0; this.refresh(); }

  /** Every pin's drive and level again, their changes told; then the interrupts and the peripherals' inputs. */
  refresh() {
    const t = this.chip.now, before = this.seen ?? 0;
    for (let n = 0; n < PIN_COUNT; n++) {
      const d = this.driven(n), pull = this.mux.pull(n), was = this.drive[n];
      this.drive[n] = d;
      this.level[n] = d ?? this.outside[n] ?? pull;
      if (d !== was) for (const fn of this.listeners) fn(pinName(n), d, t);
    }
    let seen = 0;
    for (let n = 0; n < PIN_COUNT; n++) seen |= this.input(n) << n;
    this.seen = seen;
    this.edges(before, seen);
    this.chip.inputsChanged();
  }

  /** The pins' interrupts, from what they read before and now. */
  edges(before, seen) {
    this.raised = 0;
    for (let n = 0; n < PIN_COUNT; n++) {
      const type = (this.kept(PIN0 + 4 * n) >>> 7) & 7, b = (before >>> n) & 1, v = (seen >>> n) & 1;
      const on = type === 1 ? !b && v : type === 2 ? b && !v : type === 3 ? b !== v : type === 4 ? !v : type === 5 ? v : 0;
      if (on) this.raised |= 1 << n;
    }
    this.status |= this.raised;
    this.interrupts();
  }

  /** The pins' interrupts that reach the CPU: their status, with bit 13 of their register set. */
  toCpu() {
    let v = 0;
    for (let n = 0; n < PIN_COUNT; n++) if (this.kept(PIN0 + 4 * n) & (1 << 13)) v |= this.status & (1 << n);
    return v;
  }

  interrupts() { this.chip.intmtx.set(this.interrupt, this.toCpu() !== 0); }

  read(off) {
    switch (off) {
      case IN: return this.seen ?? 0;
      case STATUS: return this.status;
      case PCPU_INT: return this.toCpu();
      case STATUS_NEXT: return this.raised ?? 0;
      case OUT + SET: case OUT + CLEAR: case ENABLE + SET: case ENABLE + CLEAR: case STATUS + SET: case STATUS + CLEAR: return 0;
      default: return super.read(off);
    }
  }

  steady(off) { return off === IN || off === OUT || off === ENABLE; }

  /** A pin set or cleared again; not with a pin's interrupt by its level, which every write raises again. */
  noEffect(off, value) {
    const reg = off < ENABLE ? OUT : ENABLE, was = this.kept(reg);
    const same = off === reg ? (value & ALL) >>> 0 === was : off === reg + SET ? !(value & ALL & ~was) : off === reg + CLEAR ? !(value & was) : false;
    if (!same) return false;
    for (let n = 0; n < PIN_COUNT; n++) if (((this.kept(PIN0 + 4 * n) >>> 7) & 7) > 3) return false;
    return true;
  }

  write(off, value) {
    switch (off) {
      case IN: case PCPU_INT: case STATUS_NEXT: return;
      case OUT: case ENABLE: super.write(off, value & ALL); break;
      case OUT + SET: case ENABLE + SET: super.write(off - SET, this.kept(off - SET) | (value & ALL)); break;
      case OUT + CLEAR: case ENABLE + CLEAR: super.write(off - CLEAR, this.kept(off - CLEAR) & ~value); break;
      case STATUS: this.status = value & ALL; break;
      case STATUS + SET: this.status |= value & ALL; break;
      case STATUS + CLEAR: this.status &= ~value; break;
      default: super.write(off, value);
    }
    this.refresh();
  }
}

/** The IO MUX: a register for each pin, after PIN_CTRL. */
class IoMux extends Peripheral {
  constructor(chip, base, gpio) {
    super(chip, 'the IO MUX', base, 0x1000);
    this.gpio = gpio;
  }

  reset() {
    super.reset();
    for (let n = 0; n < PIN_COUNT; n++) this.r.set(4 + 4 * n, MUX[RESET[n]]);
  }

  function(n) { return (this.kept(4 + 4 * n) >>> 12) & 7; }

  /** Pin n's pull: 1 up, 0 down, null none (or both). */
  pull(n) {
    const v = this.kept(4 + 4 * n) & (FUN_PU | FUN_PD);
    return v === FUN_PU ? 1 : v === FUN_PD ? 0 : null;
  }

  write(off, value) {
    super.write(off, value);
    const n = (off - 4) >>> 2;
    if (n >= 0 && n < PIN_COUNT && this.function(n) > 1) {
      this.chip.say(`${pinName(n)}: the IO MUX's function ${this.function(n)} is not modelled: it drives nothing`, `mux-${n}`);
    }
    this.gpio.refresh();
  }
}
