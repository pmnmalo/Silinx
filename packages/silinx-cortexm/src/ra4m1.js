// silinx-cortexm - the RA4M1 (#10124), the Arduino Uno R4's Renesas R7FA4M1AB: a Cortex-M4F, 256 KB of flash at 0, 32 KB
// of SRAM, 8 KB of data flash (read only here), its clocks and module stops (ra4m1-system.js), ports (ra4m1-io.js), interrupt
// links (ra4m1-icu.js), AGT0 and AGT1 (ra4m1-agt.js), the general PWM timers (ra4m1-gpt.js), SCIs as UARTs (ra4m1-sci.js),
// 14-bit ADC (ra4m1-adc.js), SPIs (ra4m1-spi.js) and I²C bus interfaces (ra4m1-iic.js);
// the other blocks read 0 and ignore writes, said once. Its time and pins are soc.js's, its pins named as the part's: P111.
//
//   const soc = createRa4m1();
//   soc.load(readElf(bytes));
//   soc.onChange((pin, value, t) => …);
//   soc.runTo(1e9);   // 1 ms
import { Bus } from './bus.js';
import { Cpu } from './cpu.js';
import { Soc } from './soc.js';
import { SocNode } from './soc-node.js';
import { NotModelled } from './ra4m1-periph.js';
import { Fcache, System } from './ra4m1-system.js';
import { Io } from './ra4m1-io.js';
import { Icu } from './ra4m1-icu.js';
import { Agt } from './ra4m1-agt.js';
import { Gpt } from './ra4m1-gpt.js';
import { Sci } from './ra4m1-sci.js';
import { Adc } from './ra4m1-adc.js';
import { Spi } from './ra4m1-spi.js';
import { Iic } from './ra4m1-iic.js';
import { ADC, AGT, GPT, IIC, LINKS, OTHER, RA4M1_PINS, SCI, SPI } from './ra4m1-maps.js';

export const RA4M1 = { name: 'R7FA4M1AB', core: 'cortex-m4', maxHz: 48e6, flash: 256 * 1024, sram: 32 * 1024, dataFlash: 8 * 1024, irqs: LINKS };

export class Ra4m1 extends Soc {
  /** mosc: the board's crystal (Hz), or null; start: its program's vector table when a bootloader is before it in the flash
   *  (the Uno R4's: 0x4000), entered from there at each reset: the bootloader itself is not run;
   *  avcc: AVCC0 and VREFH0 (V). */
  constructor({ mosc = null, start = 0, avcc = 5, log = null } = {}) {
    const bus = new Bus({ bitBand: false });   // (its memory map has none: 4.1, those addresses reserved)
    const flash = bus.memory('flash', 0, RA4M1.flash, { readOnly: true });
    flash.bytes.fill(0xff);
    bus.memory('sram', 0x20000000, RA4M1.sram);
    bus.memory('data flash', 0x40100000, RA4M1.dataFlash, { readOnly: true }).bytes.fill(0xff);
    super({ bus, cpu: new Cpu({ bus, core: RA4M1.core, irqs: LINKS, priorityBits: 4, log }) });
    this.part = RA4M1;
    this.start = start;
    this.flash = flash;
    this.psPerCycle = 1;
    this.icu = new Icu(this);
    this.agts = [];
    this.gpts = [];
    this.spis = [];
    this.iics = [];
    this.scis = new Map();
    this.system = new System(this, { mosc });
    this.io = new Io(this);
    this.fcache = new Fcache(this);
    this.agts = AGT.map((s) => new Agt(this, s));
    this.gpts = GPT.map((s) => new Gpt(this, s));
    for (const s of SCI) this.scis.set(s.name, new Sci(this, s));
    this.adc = new Adc(this, ADC, avcc);
    this.spis = SPI.map((s) => new Spi(this, s));
    this.iics = IIC.map((s) => new Iic(this, s));
    this.blocks = new Map([...this.scis.values(), ...this.gpts, ...this.spis, ...this.iics].map((b) => [b.name, b]));
    this.steps = [...this.agts, ...this.gpts, ...this.scis.values(), this.adc, ...this.spis, ...this.iics];
    this.gated();
    for (const o of OTHER) new NotModelled(this, o);
    this.cpu.tickers.push(this);
    this.cpu.clock = () => this.time;
    // (at any reset of the core, the bootloader's part)
    const core = this.cpu.reset.bind(this.cpu);
    this.cpu.reset = () => { core(); if (this.start) this.enter(this.start); };
  }

  /** A word of the option-setting memory, in the flash. */
  option(address) { return this.bus.read(address, 4); }
  sci(name) { return this.scis?.get(name) ?? null; }
  /** The block a pin's function is of: an SCI, a GPT, an SPI, an IIC, or null. */
  block(name) { return this.blocks?.get(name) ?? null; }

  /** The module stop bits changed: the peripherals the clock steps, without the ADC and the buses that are stopped (they count
   *  nothing then), so that a program that uses none runs as fast as before them. */
  gated() { if (this.steps) this.peripherals = this.steps.filter((p) => p.clocked || !(p === this.adc || this.spis.includes(p) || this.iics.includes(p))); }

  /** A program's image (image.js) loaded into the flash, the part reset. */
  load(image) {
    this.flash.bytes.fill(0xff);
    for (const s of image.segments) this.bus.load(s.address, s.bytes);
    this.cpu.reset();
    this.resetPeripherals();
  }

  /** The power-on's reset: every register. */
  resetPeripherals() {
    for (const p of [this.icu, this.system, this.fcache, ...this.agts, ...this.gpts, ...this.scis.values(), this.adc, ...this.spis, ...this.iics, this.io]) p.reset();
  }

  /** A software reset (table 5.3): every register but the reset flags, the sub-clock's and LOCO's, and the AGTs'. */
  systemReset() {
    this.system.softwareReset();
    for (const p of [this.icu, this.fcache, ...this.gpts, ...this.scis.values(), this.adc, ...this.spis, ...this.iics, this.io]) p.reset();
  }

  /** The program at `at` entered as a bootloader does: VTOR its table, its stack, its reset handler. */
  enter(at) {
    const { cpu, bus } = this, pc = bus.read(at + 4, 4);
    cpu.scs.vtor = at;
    cpu.r[13] = bus.read(at, 4) & ~3;
    cpu.t = pc & 1;
    cpu.pc = cpu.next = (pc & ~1) >>> 0;
  }

  clocksChanged(clocks = this.system.clocks) {
    this.since = { ps: this.told, cycles: 0 };
    this.psPerCycle = 1e12 / clocks.ICLK;
  }
}

/** The RA4M1 with its peripherals. */
export const createRa4m1 = (options) => new Ra4m1(options);

/** The RA4M1 as a System's node (soc-node.js): { mosc, start, image, circuit, pullUp }. */
export class Ra4m1Node extends SocNode {
  constructor({ mosc = null, start = 0, image, circuit = [], pullUp = [] }) { super(new Ra4m1({ mosc, start }), { image, pins: RA4M1_PINS, circuit }); this.soc.onPullUp(pullUp); }
}
