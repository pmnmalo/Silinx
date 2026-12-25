// silinx-pic24 - a PIC32MX with a program (#5506): its core on its memories, a .hex in its flash. Its peripherals are not
// there yet: their registers read 0 and ignore writes, said once.

import { RAM_BASE, FLASH_BASE, SFR_BASE, BOOT_BASE, PIC32MX360F512L } from './device.js';
import { Bus } from './bus.js';
import { Pic32Cpu } from './cpu.js';
import { parseHex } from './hex.js';

export class Pic32Mcu {
  /** hex: the program's Intel HEX; device: the chip (device.js); debug: a debugger attached. */
  constructor(hex, { device = PIC32MX360F512L, debug = false } = {}) {
    const program = parseHex(hex, device), bus = new Bus();
    this.device = device;
    this.config = program.config;
    this.bus = bus;
    bus.memory('the data memory', RAM_BASE, device.ramBytes);
    bus.memory('the program flash', FLASH_BASE, device.flashBytes, { readOnly: true });
    bus.memory('the boot flash', BOOT_BASE, device.bootBytes, { readOnly: true });
    bus.load(FLASH_BASE, program.flash);
    bus.load(BOOT_BASE, program.boot);
    const said = () => { this.cpu.say('warning', 'the peripherals are not emulated yet: their registers read 0 and ignore writes', 'sfr'); return 0; };
    bus.device('the peripherals', SFR_BASE, device.sfrBytes, { read: said, write: said });
    this.cpu = new Pic32Cpu(bus, { shadowSets: device.shadowSets, debug });
    for (const w of program.warnings) this.cpu.say('warning', w);
  }

  run(cycles) { return this.cpu.run(cycles); }
}
