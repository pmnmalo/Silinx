// silinx-riscv - the ESP32-C3 (#9232, phase 2), as Espressif's Technical Reference Manual (version 1.4) describes it: its
// core (profiles.js), its memories, and the peripherals a first program uses: the interrupt matrix, the system timer, the
// pins, the two UARTs, the clocks, the watchdogs. The others read 0 and ignore writes, said once. Its time in ps, from the
// CPU's clock as the program sets it.
//
// The chip's ROM is not here: neither its boot (load() does what it does with an image: its segments put in the memories,
// the program begun at its entry, the watchdogs on) nor its functions (a call to one is an instruction access fault). The
// flash is not mapped: a program is in the SRAM.
//
//   const chip = new Esp32c3();
//   chip.load({ entry: 0x40380000, segments: [{ address: 0x40380000, data: bytes }] });
//   chip.gpio.onChange((pin, value, t) => …);
//   chip.runTo(1e9);   // 1 ms
import { Bus } from './bus.js';
import { Cpu } from './cpu.js';
import { Unmodelled } from './esp32c3-periph.js';
import { InterruptMatrix } from './esp32c3-intmtx.js';
import { SysTimer } from './esp32c3-systimer.js';
import { Gpio } from './esp32c3-gpio.js';
import { Uart } from './esp32c3-uart.js';
import { SystemRegisters } from './esp32c3-system.js';
import { TimerGroup, RtcControl } from './esp32c3-watchdogs.js';
import { Esp32c3Wait } from './esp32c3-wait.js';

/** The memories a program is loaded in (table 3.3-1): the SRAM's data and instruction addresses, 0x700000 apart. */
export const DRAM = 0x3fc80000, IRAM = 0x40380000, SRAM_SIZE = 0x60000;

// the peripherals that are not modelled: name, base, size (table 3.3-3)
const OTHERS = [['SPI1', 0x60002000], ['SPI0', 0x60003000], ['the radio', 0x60005000, 0x2000], ['the eFuse controller', 0x60008800, 0x800], ['the RTC\'s I2C', 0x6000e000], ['I2C', 0x60013000], ['UHCI0', 0x60014000], ['RMT', 0x60016000],
  ['the LED PWM', 0x60019000], ['the radio', 0x6001cc00, 0x1400], ['SPI2', 0x60024000], ['SYSCON', 0x60026000], ['TWAI', 0x6002b000], ['I2S', 0x6002d000], ['AES', 0x6003a000], ['SHA', 0x6003b000], ['RSA', 0x6003c000],
  ['the digital signature', 0x6003d000], ['HMAC', 0x6003e000], ['the DMA', 0x6003f000], ['the ADC', 0x60040000], ['the USB serial port', 0x60043000],
  ['the permission control', 0x600c1000], ['the cache', 0x600c4000, 0x2000], ['the flash encryption', 0x600cc000], ['the debug assistant', 0x600ce000], ['the dedicated GPIO', 0x600cf000],
  ['the world controller', 0x600d0000]];

const U0TXD = 6, U1TXD = 9;

export class Esp32c3 {
  constructor({ log = null } = {}) {
    const bus = this.bus = new Bus();
    bus.memory('the SRAM', DRAM, SRAM_SIZE);
    // (through the instruction bus, words at multiples of 4 only: 3.2)
    bus.alias(IRAM, 'the SRAM', { words: true });
    bus.memory('the SRAM 0', 0x4037c000, 0x4000, { words: true });
    bus.memory('the RTC memory', 0x50000000, 0x2000);
    bus.device('the chip\'s ROM', 0x40000000, 0x60000, { read: () => { this.say('the chip\'s ROM is not in the emulator: it reads 0', 'rom'); return 0; } });
    this.eventTime = null;
    this.since = { ps: 0, cycles: 0 };   // the time told to the peripherals: since.ps and since.cycles at the clock's rate
    this.psPerCycle = 50000;
    this.image = null;
    this.intmtx = new InterruptMatrix(this, 0x600c2000);
    this.cpu = new Cpu({ bus, core: 'esp32-c3', interrupts: this.intmtx, log });
    this.system = new SystemRegisters(this, 0x600c0000, [50, 51, 52, 53]);
    this.systimer = new SysTimer(this, 0x60023000, [37, 38, 39]);
    this.uarts = [new Uart(this, 'UART0', 0x60000000, 21, { signal: 6, pin: 20 }), new Uart(this, 'UART1', 0x60010000, 22, { signal: 9, pin: null })];
    this.groups = [new TimerGroup(this, 'TIMG0', 0x6001f000, { source: 33, cause: { cpu: 0x0b, core: 0x07 }, boot: true }),
      new TimerGroup(this, 'TIMG1', 0x60020000, { source: 35, cause: { cpu: 0x11, core: 0x08 }, boot: false })];
    this.rtc = new RtcControl(this, 0x60008000, 27);
    this.gpio = new Gpio(this, 0x60004000, 0x60009000, 16);
    for (const [name, base, size = 0x1000] of OTHERS) new Unmodelled(this, name, base, size);
    this.system.gated = { 2: [this.uarts[0]], 5: [this.uarts[1]], 13: [this.groups[0]], 15: [this.groups[1]], 29: [this.systimer] };
    this.timed = [this.systimer, ...this.uarts, ...this.groups, this.rtc];
    this.cpu.tickers.push(this);
    this.cpu.clock = () => this.now;
    this.wait = new Esp32c3Wait(this);
    this.settled = true;   // (the peripherals are all there: outputsChanged reaches the pins)
    this.resetChip();
  }

  /** A program: { entry, segments: [{ address, data }] }, loaded as the ROM's boot does, and the chip reset. */
  load(image) {
    this.settle();
    this.image = image;
    this.rtc.cause = 1;
    this.resetChip();
  }

  /** The peripherals and the core reset, the image's segments in the memories again; the time goes on. */
  resetChip() {
    for (const p of [this.intmtx, this.system, this.systimer, ...this.uarts, ...this.groups, this.rtc, this.gpio]) p.reset();
    for (const s of this.image?.segments ?? []) this.bus.load(s.address, s.data);
    this.cpu.resetPc = (this.image?.entry ?? IRAM) >>> 0;
    this.cpu.reset();
    this.clocksChanged();
    this.gpio.refresh();
    this.wait.reset();
  }

  /** A reset from inside, `cause` its code (table 6.1-1), said with `why` when the program did not ask for it. */
  restart(cause, why) {
    if (why) this.say(`the chip was reset: ${why}`);
    this.rtc.cause = cause;
    this.resetChip();
  }

  say(message, key = null) { this.cpu.say(message, key); }

  // the time

  /** The time (ps) now: a peripheral's event's, else that reached by the core. */
  get now() { return this.eventTime ?? this.ps; }

  get ps() { return this.since.ps + (this.since.cycles + (this.cpu?.lag ?? 0)) * this.psPerCycle; }

  /** The CPU's clock changed (by a store, its tickers told before it). */
  clocksChanged() {
    this.since = { ps: this.ps - (this.cpu?.lag ?? 0) * this.psPerCycle, cycles: 0 };
    this.psPerCycle = 1e12 / this.system.clocks.cpu;
    for (const p of this.timed) p.clocksChanged();
  }

  /** A ticker's: the peripherals' events up to the time reached, each at its own, in order. */
  tick(cycles) {
    const end = this.since.ps + (this.since.cycles + cycles) * this.psPerCycle;
    for (;;) {
      let first = null, at = Infinity;
      for (const p of this.timed) { const t = p.next(); if (t < at) { at = t; first = p; } }
      if (at > end) break;
      this.eventTime = Math.max(at, this.eventTime ?? 0);
      first.fire();
    }
    this.eventTime = null;
    this.since = { ps: end, cycles: 0 };
  }

  next() {
    let at = Infinity;
    for (const p of this.timed) at = Math.min(at, p.next());
    return at === Infinity ? Infinity : Math.max(1, Math.ceil((at - this.since.ps) / this.psPerCycle));
  }

  /** The program run until the time `t` (ps); its last instruction may end past it. `park`: in a busy wait then
   *  (esp32c3-wait.js), its registers and its PC are left behind until settle(), its time and its pins are not. */
  runTo(t, park = false) {
    const { cpu, wait } = this;
    if (wait.parked && wait.to(t)) { if (!park) wait.settle(); return; }
    wait.settle();
    while (this.ps < t && !cpu.halted) {
      if (cpu.instructions >= wait.next && !cpu.stuck && wait.enter()) {
        const waits = wait.to(t);
        if (!waits || !park) wait.settle();
        continue;
      }
      const left = Math.max(1, Math.ceil((t - this.ps) / this.psPerCycle));
      // (a core that stopped: its peripherals' time goes on, to a watchdog's reset)
      if (cpu.stuck) cpu.advance(Math.min(left, cpu.sync())); else cpu.step(left);
    }
  }

  /** The core's state its own, when it was left behind in a busy wait. */
  settle() { this.wait.settle(); }

  // the pins

  /** A peripheral's output signal of the GPIO matrix: 0, 1, or null when it is not modelled. */
  outputSignal(signal) { return signal === U0TXD ? this.uarts[0].output() : signal === U1TXD ? this.uarts[1].output() : null; }

  /** What function `f` of pin n drives without the matrix: UART0's TX on GPIO21. */
  directOutput(n, f) { return n === 21 && f === 0 ? this.uarts[0].output() : null; }

  outputsChanged() { if (this.settled) this.gpio.refresh(); }

  inputsChanged() { for (const u of this.uarts) u.inputChanged(); }

  /** What drives a pin from outside from now on: 0, 1 or null. */
  setInput(n, value) { this.settle(); this.cpu.catchUp(); this.gpio.setInput(n, value); }

  /** A byte typed at a terminal on UART `u`. */
  type(u, byte) { this.settle(); this.cpu.catchUp(); this.uarts[u].receive(byte); }
}
