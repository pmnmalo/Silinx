// silinx-pic24 - a PIC32MX with a program (#5506): its core on its memories, a .hex in its flash, and its
// peripherals on their registers (sfr.js): the clocks, the interrupt controller, the ports, the change notification, the
// timers, the UARTs, the SPI modules, the A/D converter, the parallel master port, the watchdog. A register of another reads 0
// and ignores writes, said once.

import { RAM_BASE, FLASH_BASE, SFR_BASE, BOOT_BASE, PIC32MX360F512L } from './device.js';
import { Bus } from './bus.js';
import { Pic32Cpu } from './cpu.js';
import { parseHex } from './hex.js';
import { Sfrs } from './sfr.js';
import { InterruptController } from './interrupts.js';
import { Ports } from './ports.js';
import { Clock, CRYSTALS } from './clock.js';
import { ChangeNotification } from './notify.js';
import { Timers } from './timers.js';
import { createUarts } from './uart.js';
import { createSpis } from './spi.js';
import { Adc } from './adc.js';
import { ParallelPort } from './pmp.js';
import { Resets, CAUSES } from './reset.js';
import { defineSystem } from './system.js';

/** The external interrupts' pins, INT0 to INT4. */
const INT_PINS = ['RF6', 'RE8', 'RE9', 'RA14', 'RA15'];

export class Pic32Mcu {
  /** hex: the program's Intel HEX; device: the chip (device.js); debug: a debugger attached; crystals: the board's, in Hz
   *  ({ posc, sosc }, 0: none). */
  constructor(hex, { device = PIC32MX360F512L, debug = false, crystals = CRYSTALS } = {}) {
    const program = parseHex(hex, device), bus = new Bus();
    this.device = device;
    this.config = program.config;
    this.bus = bus;
    bus.memory('the data memory', RAM_BASE, device.ramBytes);
    bus.memory('the program flash', FLASH_BASE, device.flashBytes, { readOnly: true });
    bus.memory('the boot flash', BOOT_BASE, device.bootBytes, { readOnly: true });
    bus.load(FLASH_BASE, program.flash);
    bus.load(BOOT_BASE, program.boot);
    this.sfrs = new Sfrs((...a) => this.cpu.say(...a));
    bus.device('the peripherals', SFR_BASE, device.sfrBytes, { read: (at, size) => this.sfrs.read(at, size), write: (at, size, v) => this.sfrs.write(at, size, v) });
    this.cpu = new Pic32Cpu(bus, { shadowSets: device.shadowSets, debug });
    this.interrupts = new InterruptController(this);
    this.ports = new Ports(this);
    this.clock = new Clock(this, { ...CRYSTALS, ...crystals });
    this.notify = new ChangeNotification(this);
    this.timers = new Timers(this, this.clock);
    this.uarts = createUarts(this);
    this.spis = createSpis(this);
    this.adc = new Adc(this);
    this.pmp = new ParallelPort(this);
    this.resets = new Resets(this);
    defineSystem(this);
    this.peripherals = [this.interrupts, this.clock, this.ports, this.notify, this.timers, ...this.uarts, ...this.spis, this.adc, this.pmp, this.resets];
    this.ports.onLevel((name, level) => { const n = INT_PINS.indexOf(name); if (n >= 0 && level !== null) this.interrupts.external(n, level); });
    this.asleep = null;          // in WAIT: 'idle' or 'sleep'
    this.cpu.onWait = (on) => this.power(on ? (this.clock.sleepOnWait ? 'sleep' : 'idle') : null);
    for (const w of program.warnings) this.cpu.say('warning', w);
  }

  /** A reset: the core's, the registers', the peripherals'; the data memory is kept. cause: MCLR's (EXTR), the program's own
   *  (SWR) or the watchdog's (WDTO), added to RCON; POR, the power's, alone in it. */
  reset(cause = 'EXTR') {
    const causes = cause === 'POR' ? 0 : this.resets.rcon.value;
    this.power(null);
    this.cpu.reset();
    this.sfrs.reset();
    for (const p of this.peripherals) p.reset();
    this.resets.rcon.value = causes | CAUSES[cause];
  }

  /** WAIT's mode, 'idle' or 'sleep', or null, awake: told to the peripherals that it stops. In Sleep Count stops too. */
  power(mode) {
    if (mode === this.asleep) return;
    if ((mode === 'sleep') !== (this.asleep === 'sleep')) this.cpu.cp0.hold(mode === 'sleep');
    this.asleep = mode;
    for (const p of this.peripherals) p.power?.(mode);
  }

  run(cycles) { return this.cpu.run(cycles); }
}
