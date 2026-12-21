// silinx-cortexm - an STM32 part (#6647, phase 3): the Cortex-M core and its memories (mcu.js) with the peripherals
// the boards use, as RM0008 (the F1: the Blue Pill's STM32F103C8) and RM0368 (the F4: the Nucleo-F401RE's STM32F401RE)
// describe them: the RCC (stm32-rcc.js), the flash's wait states and programming (stm32-flash.js), the GPIO ports (stm32-gpio.js), EXTI with AFIO's or
// SYSCFG's line selection (stm32-exti.js), the USARTs (stm32-usart.js), the timers (stm32-tim.js), the ADC
// (stm32-adc.js), SPI1 (stm32-spi.js), I2C1 (stm32-i2c.js); the others the part has read 0 and ignore writes, said once (stm32-periph.js). Its time in ps, from
// HCLK as the RCC sets it; its pins: what it drives (onChange), what drives them from outside (setInput), an analog
// pin's voltage (setAnalog).
//
//   const soc = createStm32('stm32f401re', { hse: { hz: 8e6, bypassOnly: true } });
//   soc.load(readElf(bytes));
//   soc.onChange((pin, value, t) => …);
//   soc.runTo(1e9);   // 1 ms
import { Mcu } from './mcu.js';
import { stm32Map } from './stm32-maps.js';
import { Registers, Unmodelled } from './stm32-periph.js';
import { Rcc } from './stm32-rcc.js';
import { GpioPort, f1DebugPins } from './stm32-gpio.js';
import { Exti, LineSelect } from './stm32-exti.js';
import { Usart } from './stm32-usart.js';
import { Timer } from './stm32-tim.js';
import { Adc } from './stm32-adc.js';
import { Spi } from './stm32-spi.js';
import { I2c } from './stm32-i2c.js';

const FAMILY = { stm32f103c8: 'f1', stm32f401re: 'f4' };
const KINDS = { gpio: GpioPort, usart: Usart, tim: Timer, adc: Adc, spi: Spi, i2c: I2c };

export class Stm32 {
  /** part: 'stm32f103c8' or 'stm32f401re'; hse: the board's external clock { hz, bypassOnly }, or null. */
  constructor(part, { hse = null, log = null } = {}) {
    this.mcu = new Mcu(part, { log });
    this.family = FAMILY[part];
    this.partId = part;
    if (!this.family) throw new Error(`no peripherals for ${part}`);
    this.part = this.mcu.part;
    this.bus = this.mcu.bus;
    this.cpu = this.mcu.cpu;
    this.map = stm32Map(this.family);
    this.told = 0;                 // the time (ps) the peripherals were told of (cpu.lag's cycles on: ps)
    this.since = { ps: 0, cycles: 0 };   // told: since.ps and since.cycles at the clock's rate since it was set (#7099)
    this.eventTime = null;
    this.pins = new Map();         // pin -> { driven, input, pull, level, analog }
    this.changeListeners = [];     // fn(pin, driven, t)
    this.levelListeners = [];      // fn(pin, level, t)
    this.peripherals = [];
    this.rcc = new Rcc(this, { hse });
    this.byName = new Map();
    for (const spec of this.map.peripherals) {
      const Kind = KINDS[spec.kind];
      const p = Kind ? new Kind(this, spec) : spec.kind === 'exti' ? new Exti(this, spec)
        : spec.kind === 'pwr' ? new Registers(this, spec, this.family === 'f4' ? { 4: 1 << 14 } : {}) : new LineSelect(this, spec);
      this.peripherals.push(p);
      this.byName.set(spec.name, p);
    }
    this.exti = this.byName.get('EXTI');
    for (const spec of this.map.other) new Unmodelled(this, { ...spec, enable: null, irq: null });
    this.cpu.tickers.push(this);
    this.cpu.clock = () => this.time;
    this.psPerCycle = 1e12 / this.rcc.clocks.hclk;
  }

  /** A program's image (image.js) loaded into the flash, the part reset. */
  load(image) {
    this.mcu.load(image);
    this.resetPeripherals();
  }

  resetPeripherals() {
    this.rcc.reset();
    for (const p of this.peripherals) p.reset();
    this.clocksChanged();
  }

  /** A message of the run (the core's log), once per key when one is given. */
  say(message, key = null) { this.cpu.say(message, key); }

  // the time

  /** The time (ps) now, or the event's being handled. */
  get time() { return this.eventTime ?? this.ps; }

  /** The time (ps) the core reached: its peripherals' and the cycles they were not told yet (#7099). */
  get ps() { return this.since.ps + (this.since.cycles + this.cpu.lag) * this.psPerCycle; }
  set ps(t) { this.cpu.catchUp(); this.told = t; this.since = { ps: t, cycles: 0 }; }

  clocksChanged() {
    this.since = { ps: this.told, cycles: 0 };
    this.psPerCycle = 1e12 / this.rcc.clocks.hclk;
    for (const p of this.peripherals) p.clocksChanged?.();
  }

  /** A ticker's: the peripherals advanced `cycles` of HCLK, then the time. */
  tick(cycles) {
    const t0 = this.told;
    for (const p of this.peripherals) p.tick(cycles, t0);
    this.eventTime = null;
    this.since.cycles += cycles;
    this.told = this.since.ps + this.since.cycles * this.psPerCycle;   // (the same however the cycles were told)
  }

  next() {
    let n = Infinity;
    for (const p of this.peripherals) n = Math.min(n, p.next());
    return n;
  }

  /** The program run until the time `t` (ps); its last instruction may end past it. */
  runTo(t) {
    // (its next event not asked again at each slice, nor its peripherals told the cycles left at its end, #7183: a change
    // from outside (setInput, setAnalog, a register's read or write, a reset) tells them first and asks it again; no event
    // of theirs falls in the cycles left, each one told when it is due: done at each slice, the fine quantum's cost doubled)
    const cpu = this.cpu;
    while (this.ps < t && !cpu.lockup && !cpu.halted) cpu.step(Math.max(1, Math.ceil((t - this.ps) / this.psPerCycle)));
  }

  // the pins

  pin(name) {
    let p = this.pins.get(name);
    if (!p) { p = { driven: null, input: null, pull: null, level: null, analog: null }; this.pins.set(name, p); }
    return p;
  }

  /** A pin's level: what the part drives, else from outside, else its pull, else null (floating). */
  pinLevel(name) { return this.pins.get(name)?.level ?? null; }

  /** What drives a pin from outside from now on: 0, 1, or null (nothing). */
  setInput(name, value, { echo = false } = {}) {
    this.cpu.catchUp();   // (the peripherals that see it, at the time now)
    const p = this.pin(name);
    p.input = value == null ? null : Number(value) ? 1 : 0;
    p.echo = echo && p.input != null;   // (the part's own drive sent back: no short with what it drives now, stm32-node.js)
    this.settle(name, p);
  }

  /** An analog pin's voltage (the ADC's input), or null: its level's (#9268). */
  setAnalog(name, volts) { this.cpu.catchUp(); this.pin(name).analog = volts == null ? null : Number(volts); }

  onChange(fn) { this.changeListeners.push(fn); }
  onLevel(fn) { this.levelListeners.push(fn); }

  /** A port's pin recomputed: what the part drives on it, its pull, whether it is open drain (its 0 and another's 1 the
   *  line's 0, no short: a wired AND, an I²C bus's). */
  pinChanged(name, driven, pull, openDrain = false) {
    const p = this.pin(name);
    p.openDrain = openDrain;
    const was = p.driven;
    p.driven = driven;
    p.pull = pull;
    // (the outside's level what the part drove until now: its own drive heard back, no short with the new one)
    if (was != null && driven !== was && p.input === was) p.echo = true;
    if (was !== driven) for (const fn of this.changeListeners) fn(name, driven, this.time);
    this.settle(name, p);
  }

  settle(name, p) {
    const level = p.driven ?? p.input ?? p.pull ?? null;
    if (p.driven != null && p.input != null && p.driven !== p.input && !p.echo && !p.openDrain) {
      this.say(`${name} driven to ${p.driven} by the part and to ${p.input} from outside: a short circuit on the board`, `contention-${name}`);
    }
    if (level === p.level) return;
    p.level = level;
    for (const fn of this.levelListeners) fn(name, level, this.time);
  }

  /** The F1's debug pins (AFIO->MAPR's SWJ_CFG); none on the F4 (its MODER decides). */
  debugPins() {
    if (this.family !== 'f1') return [];
    return f1DebugPins((this.byName.get('AFIO').mapr >>> 24) & 7);
  }

  /** The pins of a peripheral's signal (USART2 TX, TIM3 CH1): the F1's (AFIO's remaps of USART1 and SPI1), the F4's
   *  whose AFR selects it. */
  functionPins(per, signal) {
    if (this.family === 'f1') {
      const remap = this.map.remaps[per];
      if (remap && (this.byName.get('AFIO').mapr >>> remap[0]) & 1) return remap[1][signal] ?? [];
      return this.map.pins[per]?.[signal] ?? [];
    }
    const out = [];
    for (const [pin, fns] of Object.entries(this.map.af)) {
      for (const [n, [p, s]] of Object.entries(fns)) {
        if (p !== per || s !== signal) continue;
        const port = this.byName.get(`GPIO${pin[1]}`), c = port?.config(Number(pin.slice(2)));
        if (c && c.mode === 'af' && c.af === Number(n)) out.push(pin);
      }
    }
    return out;
  }

  /** What an alternate function's peripheral drives on `pin` (its AF number on the F4): 0, 1 or null. */
  functionOutput(pin, afNumber) {
    let fns;
    if (this.family === 'f1') {
      fns = [];
      for (const [per, sigs] of Object.entries(this.map.pins)) {
        for (const sig of Object.keys(sigs)) if (this.functionPins(per, sig).includes(pin)) fns.push([per, sig]);
      }
    } else fns = this.map.af[pin]?.[afNumber] ? [this.map.af[pin][afNumber]] : [];
    for (const [per, sig] of fns) {
      const p = this.byName.get(per);
      const v = p && p.clocked ? p.output?.(sig) : null;
      if (v != null) return v;
    }
    return null;
  }

  /** A peripheral's outputs changed: the ports' pins recomputed (at `t`, ps). */
  outputsChanged(t = null) {
    if (t != null) this.eventTime = t;
    for (const p of this.peripherals) if (p instanceof GpioPort) p.refresh();
  }

  /** A peripheral's input signal's level: its pin's (the first that has it), or null. */
  functionLevel(per, signal) {
    const pins = this.functionPins(per, signal);
    if (this.family === 'f1') {
      // (the F1's input of a function is its pin's, configured as an input)
      const pin = pins[0];
      return pin ? this.pinLevel(pin) : null;
    }
    return pins.length ? this.pinLevel(pins[0]) : null;
  }
}

/** An STM32 part with its peripherals. */
export const createStm32 = (part, options) => new Stm32(part, options);
