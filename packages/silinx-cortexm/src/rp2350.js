// silinx-cortexm - the RP2350, the Raspberry Pi Pico 2's part (#7038, phase 2; the RP2350 datasheet, the Pico SDK's
// headers): core 0, a Cortex-M33 (ARMv8-M Mainline in the Secure state, the FPv5-SP, 52 IRQs, 4 priority bits), on its
// memory map (no bit-band): the boot ROM at 0 (emulated: rp2350-bootrom.js), the flash at 0x10000000 (XIP, 4 MB, the
// Pico 2's W25Q32: read-only to the program, written by the ROM's flash functions; again at its no-cache aliases
// 0x14000000 and 0x1c000000), the SRAM (520 KB at 0x20000000), BOOTRAM; the peripherals: RESETS, CLOCKS and the
// oscillators, PLLs and TICKS (rp2350-clocks.js), the watchdog, POWMAN, SYSINFO, TBMAN (rp2350-sys.js), IO_BANK0 and
// PADS_BANK0 (rp2350-io.js), SIO and the GPIO coprocessor (rp2350-sio.js), the double-precision coprocessor (rp2350-dcp.js), UART0 and UART1 (rp2350-uart.js), SPI0 and
// SPI1, I2C0 and I2C1, the DMA, the PWM and the ADC (rp2350-spi.js, -i2c.js, -dma.js, -pwm.js, -adc.js), the QMI's direct mode (rp2350-qmi.js), TIMER0 and
// TIMER1 (rp2350-timer.js), the USB controller with a computer's CDC serial port on its bus (rp2350-usb.js,
// rp2350-usb-host.js: usbHost.onData, usbHost.write); the blocks the SDK only configures (SYSCFG, PSM, ACCESSCTRL, BUSCTRL, IO_QSPI, PADS_QSPI,
// XIP_CTRL, the EPPB) keep what is written; the others read 0 and ignore writes, said once. Its time in ps, from
// clk_sys; its pins GP0-GP29: what it drives (onChange), what drives them from outside (setInput), their levels
// (onLevel), an ADC pin's voltage (setAnalog). Core 1 is not emulated.
//
//   const soc = createRp2350();
//   soc.loadUf2(bytes);   // or soc.load(readElf(bytes))
//   soc.onChange((pin, value, t) => …);
//   soc.runTo(1e9);       // 1 ms
import { Bus } from './bus.js';
import { Cpu } from './cpu.js';
import { readUf2, UF2_FAMILY } from './uf2.js';
import { Registers, Unmodelled } from './rp2350-periph.js';
import { Clocks, Xosc, Rosc, Pll, Ticks } from './rp2350-clocks.js';
import { Resets, Watchdog, Powman, Sysinfo, Tbman, BootramRegisters, Psm } from './rp2350-sys.js';
import { IoBank0, PadsBank0, GPIOS, uartSignal, functionSignal } from './rp2350-io.js';
import { Sio, gpioCoprocessor } from './rp2350-sio.js';
import { Uart } from './rp2350-uart.js';
import { Spi } from './rp2350-spi.js';
import { I2c } from './rp2350-i2c.js';
import { Dma } from './rp2350-dma.js';
import { Qmi } from './rp2350-qmi.js';
import { Pwm, pwmSignal } from './rp2350-pwm.js';
import { Adc } from './rp2350-adc.js';
import { Timer } from './rp2350-timer.js';
import { Usb } from './rp2350-usb.js';
import { UsbCdcHost } from './rp2350-usb-host.js';
import { dcp, DcpState } from './rp2350-dcp.js';
import { BootRom, romImage, ROM_SIZE } from './rp2350-bootrom.js';

export const RP2350_PINS = Array.from({ length: GPIOS }, (_, n) => `GP${n}`);
const FLASH = 0x10000000, SRAM = 0x20000000, SRAM_SIZE = 0x82000;

// the blocks the SDK configures and the emulator only keeps: name, base, { ones: bits that read 1 }
const KEPT = [
  // (the flash's chip select, GPIO_QSPI_SS: driven, high (STATUS's OUTTOPAD, OETOPAD, INFROMPAD), no read of it under way, #11271)
  ['SYSCFG', 0x40008000], ['IO_QSPI', 0x40030000, { 0x18: 0x22200 }], ['PADS_QSPI', 0x40040000],
  ['ACCESSCTRL', 0x40060000], ['BUSCTRL', 0x40068000], ['XIP_CTRL', 0x400c8000],
];
// the blocks not modelled yet: name, base
const UNMODELLED = [
  ['HSTX_CTRL', 0x400c0000], ['TRNG', 0x400f0000], ['SHA256', 0x400f8000], ['OTP', 0x40120000],
  ['OTP_DATA', 0x40130000], ['OTP_DATA_GUARDED', 0x40138000], ['GLITCH_DETECTOR', 0x40158000],
  ['PIO0', 0x50200000], ['PIO1', 0x50300000],
  ['PIO2', 0x50400000], ['XIP_AUX', 0x50500000], ['HSTX_FIFO', 0x50600000],
];

export class Rp2350 {
  /** flash: its size in bytes (the Pico 2's 4 MB); shorts: whether a pin driven one way by the part and the other from
   *  outside is said (a short circuit; not in a System, whose nets the scheduler resolves and checks). */
  constructor({ flash = 4 * 1024 * 1024, log = null, shorts = true } = {}) {
    this.shorts = shorts;
    const bus = this.bus = new Bus({ bitBand: false });
    this.rom = bus.memory('rom', 0, ROM_SIZE, { readOnly: true, bytes: romImage() });
    this.rom.store = () => {};   // (a write to the ROM has no effect, no fault: TinyUSB's EP0 writes its NULL control register's)
    this.flash = bus.memory('flash', FLASH, flash, { readOnly: true });
    this.flash.bytes.fill(0xff);
    bus.alias(0x14000000, 'flash');
    bus.alias(0x1c000000, 'flash');
    // (the XIP cache's maintenance writes, 0x18000000-0x1bffffff, by set and way: no cache, nothing to do)
    bus.device('XIP_MAINTENANCE', 0x18000000, 0x4000000, { read: () => 0, write: () => {} });
    this.sram = bus.memory('sram', SRAM, SRAM_SIZE);
    this.bootram = bus.memory('bootram', 0x400e0000, 0x400);
    this.cpu = new Cpu({ bus, core: 'cortex-m33', irqs: 52, priorityBits: 4, log });
    this.told = 0;                 // the time (ps) the peripherals were told of (cpu.lag's cycles on: ps)
    this.since = { ps: 0, cycles: 0 };   // told: since.ps and since.cycles at the clock's rate since it was set (#7099)
    this.eventTime = null;
    this.rebootAt = null;
    this.pins = new Map();
    this.changeListeners = [];
    this.levelListeners = [];
    this.pinListeners = [];
    this.clocks = { ref: 0, sys: 1, peri: 0, usb: 0, adc: 0, hstx: 0 };
    this.psPerCycle = 1;
    this.resets = new Resets(this);
    this.xosc = new Xosc(this);
    this.rosc = new Rosc(this);
    this.pllSys = new Pll(this, 'PLL_SYS', 0x40050000);
    this.pllUsb = new Pll(this, 'PLL_USB', 0x40058000);
    this.clockGen = new Clocks(this);
    this.ticks = new Ticks(this);
    this.watchdog = new Watchdog(this);
    this.powman = new Powman(this);
    this.sio = new Sio(this);
    this.io = new IoBank0(this);
    this.pads = new PadsBank0(this);
    this.uarts = [new Uart(this, 0), new Uart(this, 1)];
    this.spis = [new Spi(this, 0), new Spi(this, 1)];
    this.i2cs = [new I2c(this, 0), new I2c(this, 1)];
    this.dma = new Dma(this);
    this.pwm = new Pwm(this);
    this.adc = new Adc(this);
    this.timers = [new Timer(this, 0), new Timer(this, 1)];
    this.usb = new Usb(this);
    this.usbHost = new UsbCdcHost(this.usb);
    this.blocks = [this.usb, this.resets, this.xosc, this.rosc, this.pllSys, this.pllUsb, this.clockGen, this.ticks, this.watchdog,
      this.powman, this.sio, this.io, this.pads, ...this.uarts, ...this.spis, ...this.i2cs, this.dma, this.pwm, this.adc, ...this.timers, new Sysinfo(this), new Tbman(this), new BootramRegisters(this), new Psm(this), new Qmi(this)];
    for (const [name, base, ones] of KEPT) this.blocks.push(new Registers(this, name, base, { ones }));
    this.blocks.push(new Registers(this, 'EPPB', 0xe0080000, { atomic: false, size: 0x1000 }));
    for (const [name, base] of UNMODELLED) new Unmodelled(this, name, base);
    this.byName = new Map(this.blocks.map((b) => [b.name, b]));
    this.dcps = [new DcpState(), new DcpState()];   // the Secure state's (CP4), the Non-secure state's (CP5 from Secure code)
    this.cpu.coprocessors = { 0: (cpu, hw1, hw2) => gpioCoprocessor(cpu, this.sio, hw1, hw2), 4: (cpu, hw1, hw2) => dcp(this.dcps[0], cpu, hw1, hw2), 5: (cpu, hw1, hw2) => dcp(this.dcps[1], cpu, hw1, hw2) };
    this.bootRom = new BootRom(this);
    this.cpu.tickers.push(this);
    this.cpu.clock = () => this.time;
    this.clocksChanged();
  }

  /** A program's image (image.js) written into the flash (an address outside it said, left out), the part reset. */
  load(image) {
    this.flash.bytes.fill(0xff);
    for (const s of image.segments) {
      if (s.address >= FLASH && s.address + s.bytes.length <= FLASH + this.flash.size) this.flash.bytes.set(s.bytes, s.address - FLASH);
      else this.say(`a part of the image at ${hex(s.address)} (${s.bytes.length} bytes) is not in the flash: it is left out`, `load-${s.address}`);
    }
    this.reset();
  }

  /** A UF2 file (its RP2350 Arm Secure, absolute and data blocks) written into the flash, as the boot ROM's drive
   *  writes it; the part reset. */
  loadUf2(bytes) {
    const uf2 = readUf2(bytes, { families: [UF2_FAMILY.rp2350ArmS, UF2_FAMILY.absolute, UF2_FAMILY.data] });
    if (!uf2.segments.length) throw new Error(`a UF2 file with no block for the RP2350's Arm cores (its families: ${[...uf2.families].map(hex).join(', ') || 'none'})`);
    this.load(uf2);
  }

  /** The part's reset (power-on): its blocks, its core (which boots from the ROM), its time kept. */
  reset() {
    for (const b of this.blocks) b.reset();
    this.usbHost.detach();
    this.watchdog.scratch.fill(0);
    this.watchdog.reason = 0;
    this.rebootAt = null;
    for (const d of this.dcps) d.init();
    this.cpu.reset();
    this.clocksChanged();
    this.outputsChanged();
  }

  /** A reboot (the watchdog's, the ROM's): the blocks and the core reset, the watchdog's scratch kept and its REASON
   *  set (1 its timer, 2 forced). */
  reboot(source, reason = 0) {
    const scratch = this.watchdog.scratch.slice();
    for (const b of this.blocks) if (b !== this.powman) b.reset();
    this.usbHost.detach();
    this.watchdog.scratch.set(scratch);
    this.watchdog.reason = source === 'watchdog' ? reason : 0;
    this.rebootAt = null;
    for (const d of this.dcps) d.init();
    this.cpu.resetRequest = true;
    this.clocksChanged();
    this.outputsChanged();
  }

  rebootAfter(ps) { this.rebootAt = this.time + ps; }

  /** Block `name` (RESETS') entering its reset. */
  blockReset(name) {
    const b = name === 'UART0' ? this.uarts[0] : name === 'UART1' ? this.uarts[1] : name === 'SPI0' ? this.spis[0]
      : name === 'SPI1' ? this.spis[1] : name === 'I2C0' ? this.i2cs[0] : name === 'I2C1' ? this.i2cs[1] : name === 'DMA' ? this.dma : name === 'PWM' ? this.pwm : name === 'ADC' ? this.adc : name === 'TIMER0' ? this.timers[0]
      : name === 'TIMER1' ? this.timers[1] : name === 'PLL_SYS' ? this.pllSys : name === 'PLL_USB' ? this.pllUsb
        : name === 'IO_BANK0' ? this.io : name === 'PADS_BANK0' ? this.pads : name === 'USBCTRL' ? this.usb : null;
    if (b === this.usb) this.usbHost.detach();
    if (b) { b.reset(); if (b === this.pllSys || b === this.pllUsb) this.clocksChanged(); }
  }

  /** A message of the run (the core's log), once per key when one is given. */
  say(message, key = null) { this.cpu.say(message, key); }

  // the time

  get time() { return this.eventTime ?? this.ps; }

  /** The time (ps) the core reached: its peripherals' and the cycles they were not told yet (#7099). */
  get ps() { return this.since.ps + (this.since.cycles + this.cpu.lag) * this.psPerCycle; }
  set ps(t) { this.cpu.catchUp(); this.told = t; this.since = { ps: t, cycles: 0 }; }

  clocksChanged() {
    this.since = { ps: this.told, cycles: 0 };
    this.clocks = this.clockGen.frequencies();
    this.psPerCycle = 1e12 / (this.clocks.sys || 1);
    const ref = this.ticks.rate('proc0');
    this.cpu.scs.systick.refDivider = ref ? this.clocks.sys / ref : Infinity;
  }

  /** A ticker's: the blocks advanced `cycles` of clk_sys, then the time. */
  tick(cycles) {
    const t0 = this.told;
    for (const b of this.blocks) b.tick(cycles, t0);
    this.eventTime = null;
    this.since.cycles += cycles;
    this.told = this.since.ps + this.since.cycles * this.psPerCycle;   // (the same however the cycles were told)
    if (this.rebootAt !== null && this.ps >= this.rebootAt) this.reboot('rom');
  }

  next() {
    let n = Infinity;
    for (const b of this.blocks) n = Math.min(n, b.next());
    if (this.rebootAt !== null) n = Math.min(n, Math.max(1, Math.ceil((this.rebootAt - this.ps) / this.psPerCycle)));
    return n;
  }

  /** The program run until the time `t` (ps); its last instruction may end past it. */
  runTo(t) {
    // (its next event not asked again at each slice, nor its blocks told the cycles left at its end, #7183: a change from
    // outside (setInput, the USB host's bytes, a register's read or write) tells them first or asks it again; no event of
    // theirs falls in the cycles left, each one told when it is due: done at each slice, the fine quantum's cost doubled)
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
  setInput(name, value) {
    this.cpu.catchUp();   // (the peripherals that see it, at the time now)
    const p = this.pin(name);
    p.input = value == null ? null : Number(value) ? 1 : 0;
    this.settle(name, p);
  }

  /** An analog pin's voltage (the ADC's input, GP26-GP29), or null: its level's. */
  setAnalog(name, volts) { this.cpu.catchUp(); this.pin(name).analog = volts == null ? null : Number(volts); }

  onChange(fn) { this.changeListeners.push(fn); }
  onLevel(fn) { this.levelListeners.push(fn); }
  /** What the part does to a pin, its drive or its pull, changed: fn(pin, { driven, pull }, t). */
  onPin(fn) { this.pinListeners.push(fn); }

  /** GPIO n's output and its enable after IO_BANK0's overrides: { out, oe }. */
  padOut(n) {
    let { out, oe } = this.io.functionOut(n);
    const c = this.io.ctrl[n], o = (c >>> 12) & 3, e = (c >>> 14) & 3;
    out = o === 0 ? out : o === 1 ? out ^ 1 : o === 2 ? 0 : 1;
    oe = e === 0 ? oe : e === 1 ? oe ^ 1 : e === 2 ? 0 : 1;
    return { out, oe };
  }

  /** GPIO n's input to the chip: its level through the pad (IE, not isolated; 0 when floating) and INOVER. */
  input(n) {
    if (!this.pads) return 0;   // (while the part is made)
    const pad = this.pads.pads[n];
    let v = (pad & 0x100) || !(pad & 0x40) ? 0 : this.pinLevel(`GP${n}`) ?? 0;
    const over = (this.io.ctrl[n] >>> 16) & 3;
    v = over === 0 ? v : over === 1 ? v ^ 1 : over === 2 ? 0 : 1;
    return v;
  }

  /** UART `index`'s input signal (RX): the input of the first pin whose function it is, or null. */
  functionInput(index, signal) {
    for (let n = 0; n < GPIOS; n++) {
      const u = uartSignal(n, this.io.ctrl[n] & 0x1f);
      if (u && u.uart === index && u.signal === signal) return this.input(n);
    }
    return null;
  }

  /** The input of the first pin whose function is `kind` ('SPI', 'I2C') `index`'s `signal`, or null. */
  functionLevel(kind, index, signal) {
    for (let n = 0; n < GPIOS; n++) {
      const s = functionSignal(n, this.io.ctrl[n] & 0x1f);
      if (s && s.kind === kind && s.index === index && s.signal === signal) return this.input(n);
    }
    return null;
  }

  /** PWM slice n's B input: the input of the first pin whose function (FUNCSEL 4) it is, or null. */
  pwmInput(n) {
    for (let k = 0; k < GPIOS; k++) {
      if ((this.io.ctrl[k] & 0x1f) !== 4) continue;
      const s = pwmSignal(k);
      if (s.slice === n && s.channel === 'B') return this.input(k);
    }
    return null;
  }

  /** The functions' outputs changed: every pin recomputed (at `t`, ps). */
  outputsChanged(t = null) {
    if (t != null) this.eventTime = t;
    if (!this.pads || !this.io) return;
    for (let n = 0; n < GPIOS; n++) {
      const name = `GP${n}`, p = this.pin(name), pad = this.pads.pads[n];
      const { out, oe } = this.padOut(n);
      const driven = !(pad & 0x180) && oe ? out : null;   // (ISO, OD: not driven)
      const pull = this.pads.pull(n);
      const was = p.driven, wasPull = p.pull;
      p.driven = driven;
      p.pull = pull;
      if (was !== driven) for (const fn of this.changeListeners) fn(name, driven, this.time);
      if (was !== driven || wasPull !== pull) for (const fn of this.pinListeners) fn(name, { driven, pull }, this.time);
      this.settle(name, p);
    }
    this.inputsChanged();
  }

  settle(name, p) {
    const level = p.driven ?? p.input ?? p.pull ?? null;
    if (this.shorts && p.driven != null && p.input != null && p.driven !== p.input) {
      this.say(`${name} driven to ${p.driven} by the part and to ${p.input} from outside: a short circuit on the board`, `contention-${name}`);
    }
    if (level === p.level) return;
    p.level = level;
    for (const fn of this.levelListeners) fn(name, level, this.time);
    this.inputsChanged();
  }

  /** The inputs to the chip seen again: the GPIO interrupts' edges, the UARTs' receivers. */
  inputsChanged() {
    if (!this.io) return;
    this.io.sense();
    this.pwm?.sense(this.time);
    for (const u of this.uarts) {
      const v = this.functionInput(u.index, 'RX');
      if (v !== null && v !== u.lastRx) { u.lastRx = v; u.rxEdge(v, this.time); }
    }
  }
}

const hex = (v) => `0x${(v >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;

/** An RP2350 with its peripherals. */
export const createRp2350 = (options) => new Rp2350(options);
