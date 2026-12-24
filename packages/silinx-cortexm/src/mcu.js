// silinx-cortexm - a microcontroller around the core (#6647): its part's memories on the bus (the flash, read-only to
// the program and aliased at 0 as it boots from it, the SRAM) and its core, a program loaded into the flash, the core
// reset. The parts are the STM32 boards' (their reference manuals' memory maps: RM0008 for the F103, RM0368 for the
// F401, RM0383 for the F411, RM0390 for the F446: its SRAM1 and SRAM2, one after the other); their peripherals come with the next phase of #6647, an access to one a BusFault until then.
//
//   const mcu = createMcu('stm32f401re');
//   mcu.load(readElf(bytes));
//   mcu.cpu.run(84e6);
import { Bus } from './bus.js';
import { Cpu } from './cpu.js';

/** The parts: their core, clock at reset, flash, SRAM and the NVIC's external interrupts. */
export const PARTS = {
  stm32f103c8: { name: 'STM32F103C8', core: 'cortex-m3', hz: 8e6, maxHz: 72e6, flash: 64 * 1024, sram: 20 * 1024, irqs: 43 },
  stm32f401re: { name: 'STM32F401RE', core: 'cortex-m4', hz: 16e6, maxHz: 84e6, flash: 512 * 1024, sram: 96 * 1024, irqs: 85 },
  stm32f411ce: { name: 'STM32F411CE', core: 'cortex-m4', hz: 16e6, maxHz: 100e6, flash: 512 * 1024, sram: 128 * 1024, irqs: 86 },
  stm32f446re: { name: 'STM32F446RE', core: 'cortex-m4', hz: 16e6, maxHz: 180e6, flash: 512 * 1024, sram: 128 * 1024, irqs: 97 },
};

export const FLASH_BASE = 0x08000000, SRAM_BASE = 0x20000000;

export class Mcu {
  constructor(part, { log = null } = {}) {
    const p = typeof part === 'string' ? PARTS[part] : part;
    if (!p) throw new Error(`unknown part ${part}`);
    this.part = p;
    this.bus = new Bus();
    this.flash = this.bus.memory('flash', FLASH_BASE, p.flash, { readOnly: true });
    this.flash.bytes.fill(0xff);
    this.bus.alias(0, 'flash');
    this.sram = this.bus.memory('sram', SRAM_BASE, p.sram);
    this.cpu = new Cpu({ bus: this.bus, core: p.core, irqs: p.irqs, log });
  }

  /** A program's image (image.js) written into the flash (or the SRAM), the core reset. */
  load(image) {
    this.flash.bytes.fill(0xff);
    for (const s of image.segments) this.bus.load(s.address, s.bytes);
    this.cpu.reset();
  }
}

/** A part's microcontroller, by its id in PARTS. */
export const createMcu = (part, options) => new Mcu(part, options);
