// silinx-cortexm - an STM32 part (#6647, phase 3): the Cortex-M core and its memories (mcu.js) with the peripherals
// the boards use, as RM0008 (the F1: the Blue Pill's STM32F103C8) and RM0368 (the F4: the Nucleo-F401RE's STM32F401RE;
// RM0383, the Black Pill's STM32F411CE; RM0390, the Nucleo-F446RE's STM32F446RE) describe them: the RCC (stm32-rcc.js), the flash's wait states and programming (stm32-flash.js), the GPIO ports (stm32-gpio.js), EXTI with AFIO's or
// SYSCFG's line selection (stm32-exti.js), the USARTs (stm32-usart.js), the timers (stm32-tim.js), the ADC
// (stm32-adc.js), SPI1 (stm32-spi.js), I2C1 (stm32-i2c.js); the others the part has read 0 and ignore writes, said once (stm32-periph.js). Its time in ps, from
// HCLK as the RCC sets it, and its pins are soc.js's.
//
//   const soc = createStm32('stm32f401re', { hse: { hz: 8e6, bypassOnly: true } });
//   soc.load(readElf(bytes));
//   soc.onChange((pin, value, t) => …);
//   soc.runTo(1e9);   // 1 ms
import { Mcu } from './mcu.js';
import { Soc } from './soc.js';
import { stm32Map } from './stm32-maps.js';
import { Registers, Unmodelled } from './stm32-periph.js';
import { PINRSTF, Rcc, SFTRSTF } from './stm32-rcc.js';
import { GpioPort, f1DebugPins } from './stm32-gpio.js';
import { Exti, LineSelect } from './stm32-exti.js';
import { Usart } from './stm32-usart.js';
import { Timer } from './stm32-tim.js';
import { Adc } from './stm32-adc.js';
import { Spi } from './stm32-spi.js';
import { I2c } from './stm32-i2c.js';

const FAMILY = { stm32f103c8: 'f1', stm32f401re: 'f4', stm32f411ce: 'f4', stm32f446re: 'f4' };
const KINDS = { gpio: GpioPort, usart: Usart, tim: Timer, adc: Adc, spi: Spi, i2c: I2c };

export class Stm32 extends Soc {
  /** part: 'stm32f103c8', 'stm32f401re', 'stm32f411ce' or 'stm32f446re'; hse: the board's external clock { hz, bypassOnly }, or null. */
  constructor(part, { hse = null, log = null } = {}) {
    const mcu = new Mcu(part, { log });
    super(mcu);
    this.mcu = mcu;
    this.family = FAMILY[part];
    this.partId = part;
    if (!this.family) throw new Error(`no peripherals for ${part}`);
    this.part = this.mcu.part;
    this.map = stm32Map(this.family, part);
    this.rcc = new Rcc(this, { hse });
    this.byName = new Map();
    for (const spec of this.map.peripherals) {
      const Kind = KINDS[spec.kind];
      const p = Kind ? new Kind(this, spec) : spec.kind === 'exti' ? new Exti(this, spec)
        : spec.kind === 'pwr' ? this.pwr(spec) : new LineSelect(this, spec);
      this.peripherals.push(p);
      this.byName.set(spec.name, p);
    }
    this.exti = this.byName.get('EXTI');
    for (const spec of this.map.other) new Unmodelled(this, { ...spec, enable: null, irq: null });
    this.cpu.tickers.push(this);
    this.cpu.clock = () => this.time;
    this.psPerCycle = 1e12 / this.rcc.clocks.hclk;
  }

  /** The PWR: plain registers; the F4's VOSRDY always 1, its BRE the Backup domain's. The STM32F446's over-drive (RM0390
   *  5.4): CSR's ODRDY and ODSWRDY follow CR's ODEN and ODSWEN (its start-up time not modelled). */
  pwr(spec) {
    if (this.family !== 'f4') return new Registers(this, spec);
    const { overDrive, vosReset } = this.rcc.f;
    return new Registers(this, spec, { ones: { 4: 1 << 14 }, resets: { 0: vosReset }, backup: { 4: 1 << 9 },
      follows: overDrive ? { 4: (r) => { const cr = r.get(0) ?? 0; return (cr & (1 << 16)) | (cr & (1 << 16) ? cr & (1 << 17) : 0); } } : {} });
  }

  /** A program's image (image.js) loaded into the flash, the part reset. */
  load(image) {
    this.mcu.load(image);
    this.resetPeripherals();
  }

  /** The power-on's reset: every register. */
  resetPeripherals() {
    this.rcc.reset();
    for (const p of this.peripherals) p.reset();
    this.clocksChanged();
  }

  /** A system reset (RM0008 7.1.1, RM0368 6.1.1): every register but RCC_CSR's reset flags and the Backup domain's; the
   *  software's, or with `pin` NRST's alone. */
  systemReset({ pin = false } = {}) {
    this.rcc.systemReset(pin ? PINRSTF : PINRSTF | SFTRSTF);
    for (const p of this.peripherals) p.systemReset();
    this.clocksChanged();
  }

  clocksChanged() {
    this.since = { ps: this.told, cycles: 0 };
    this.psPerCycle = 1e12 / this.rcc.clocks.hclk;
    for (const p of this.peripherals) p.clocksChanged?.();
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
