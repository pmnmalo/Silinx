// Silinx - a System's adapter of an AVR (#4698; the scheduler: core/bench-sim.js): an Arduino board's chip at its board's clock (an
// Uno's or a Nano's ATmega328P; the chips and the boards: core/avr-chips.js, #10121) run by avr8js (MIT, Wokwi's), its
// firmware a given .hex or .elf (core/avr-firmware.js). Its pins are the board's (D0..D13, A0..A5), each an input and an
// output of the node; its timers (the Arduino core's millis, delay, PWM) run; its USARTs, SPI and TWI are pins
// (core/bench-sim-avr-usart.js, -spi.js, -twi.js). A pin's value: 0 or 1 when it drives, 1 when an input with its
// pull-up, null when an input floating.
//
//   const node = new AvrNode({ board: 'arduino-uno', firmware: { name: 'fw/echo.hex', data: text } });
//
// avr8js: node_modules in Node, the page's import map, a Web Worker's own (#4701). Isomorphic ES module, no DOM.
// avr8js's names, bound on first use (bind): node_modules in Node, the page's import map, the browser edition's bundle
// (loadAvr8js); a Web Worker, which has no import map, gives it as SILINX_AVR8JS (web/js/bench-worker.js, #4701)
let CPU, avrInstruction, AVRIOPort, AVRTimer, AVRADC, AVREEPROM, EEPROMMemoryBackend, PinState;
let lib = null;
function bind(l) {
  lib = l;
  ({ CPU, avrInstruction, AVRIOPort, AVRTimer, AVRADC, AVREEPROM, EEPROMMemoryBackend, PinState } = l);
}
/** avr8js loaded (once), before an AvrNode is made: the worker's, else imported by its name. */
export async function loadAvr8js() {
  if (!lib) bind(globalThis.SILINX_AVR8JS ?? await import('avr8js'));
  return lib;
}
import { avrBoard, avrConfig, portPin } from './avr-chips.js';
import { readFirmware } from './avr-firmware.js';
import { AvrUsart } from './bench-sim-avr-usart.js';
import { AvrSpi } from './bench-sim-avr-spi.js';
import { AvrTwi } from './bench-sim-avr-twi.js';
import { avrTimer } from './bench-sim-avr-timer.js';
import { AvrPll, AvrTimer4 } from './bench-sim-avr-timer4.js';
import { AvrUsb } from './bench-sim-avr-usb.js';
import { AvrSleep } from './bench-sim-avr-sleep.js';
import { AvrWatchdog, resetCycles, watchdogCycles } from './bench-sim-avr-watchdog.js';
import { watchOmitted } from './bench-sim-avr-omits.js';
import { mcuBoard } from './bench-doc.js';
import { adcPins, analogPin, isAnalogPin, pinOfAnalog } from './bench-analog.js';
import { ContractNode } from './bench-contract.js';
import { ProgramDebug, memoryRows } from './bench-debug.js';

/** The clock (Hz) of the boards at 16 MHz, and a cycle's time (ps); a node's own are its board's row's (`hz`, `cyclePs`). */
export const AVR_HZ = 16e6;
export const CYCLE_PS = 1e12 / AVR_HZ;
const MCUSR = 0x54, WDTCSR = 0x60;   // (their data addresses)

/** A board's pin's port and bit ({ port: 'B', bit: 5 }), or null: no pin of it, or one with no port. */
export function avrPin(name, board = 'arduino-uno') { return avrBoard(board)?.at.get(String(name).toUpperCase()) ?? null; }

const level = (s) => (s === PinState.Low ? 0 : s === PinState.High || s === PinState.InputPullUp ? 1 : null);

export class AvrNode {
  /** board: a microcontroller's board (core/bench-doc.js MCU_BOARDS); firmware: { name, data } (a .hex's text, an
   *  .elf's bytes) or { program } (the flash's words); bootloader: false for a chip on its own, which has none (#9393:
   *  core/bench-sim-avr-watchdog.js). A firmware in error: the node finished at once, its message logged. */
  constructor({ board = 'arduino-uno', firmware, bootloader = true }) {
    if (!lib && globalThis.SILINX_AVR8JS) bind(globalThis.SILINX_AVR8JS);
    if (!lib) throw new Error('avr8js is not loaded: await loadAvr8js() first');
    const b = mcuBoard(board);
    const avr = avrBoard(b?.id);
    if (!avr) throw new Error(`no microcontroller board '${board}'`);
    this.board = b;
    this.hz = b.clockHz;
    this.cyclePs = 1e12 / this.hz;
    // (its chip and its pins, #10121: core/avr-chips.js)
    this.avr = avr;
    const chip = this.chip = avr.chip, words = chip.flash / 2;
    this.bootloader = bootloader;
    this.vars = firmware?.vars ?? [];   // (its assembly program's variables, #6558: core/program-vars.js)
    this.onVar = null;
    this.onReg = null;   // (its registers' changes, a Simulate run's waves, #6651: watchRegs)
    // (its debugger, #6565, #6609: its breakpoints, its steps, its call stack: core/bench-debug.js; a stop, `hit`, the
    // scheduler's to take)
    this.dbg = new ProgramDebug(firmware, { down: true, retBytes: chip.retBytes, sizes: [1, 2] });
    this.data = firmware?.debug?.data ?? [];
    this.hit = null;
    this.log = [];
    this.logN = 0;
    this.finished = null;
    this.now = 0;
    this.queue = [];
    this.out = [];
    let program = firmware?.program && Uint16Array.from({ length: words }, (_, i) => firmware.program[i] ?? 0);   // (the flash's words, erased past the program)
    if (!program) {
      const r = readFirmware(String(firmware?.name ?? ''), firmware?.data ?? '', chip.flash);
      if (r.error) { this.finished = 'error'; this.log.push({ kind: 'error', time: 0, text: r.error }); program = new Uint16Array(words); }
      else program = r.program;
    }
    // (avr8js's data memory: 0x100 bytes of registers, then the RAM's given)
    this.cpu = new CPU(program, chip.ramStart + chip.ram - 0x100);
    this.volts = new Map();
    this.eepromMemory = new EEPROMMemoryBackend(chip.eeprom);
    this.edge = null;
    this.pins = b.pins.filter((p) => avr.at.has(p));
    this.inputs = [...this.pins, ...adcPins({ kind: 'mcu', board: b.id }).map(analogPin)];
    this.outputs = [...this.pins];
    this.inVals = new Map(this.pins.map((p) => [p, null]));
    this.received = [];   // (its USB serial port's, a board's whose chip has one, #10121: [{ t, byte }])
    this.build();
    for (const p of avr.pullUps) this.floating(p);   // (read as 1 from the start)
    this.last = new Map(this.pins.map((p) => [p, this.driven(p)]));
    this.lastAt = new Map();   // (each pin's last change's time)
    this.portWrites = 0;       // (its ports' changes so far: pinsStamp)
    this.busesOn = 0;          // (its USARTs, SPI and TWI on, when pinsStamp was last asked)
  }

  // the chip's peripherals, as after a reset, on its CPU; `flags`: MCUSR's at a watchdog reset, none at power-on
  build(flags = null) {
    const { chip, avr } = this, { nameOf } = avr;
    this.ports = Object.fromEntries(chip.ports.map((k) => [k, new AVRIOPort(this.cpu, avrConfig(lib, { config: `port${k}Config`, at: chip.portAt?.[k] }))]));
    // (its timers as the datasheet has them, #9299; `edge`: the cycle of the pin change a timer makes now)
    const Timer = avrTimer(AVRTimer);
    this.timers = chip.timers.map((t) => new Timer(this.cpu, avrConfig(lib, t), this, portPin(t.icp)));
    if (chip.timer4) {   // (an ATmega32U4's, #10121)
      const { at, pins, fault } = chip.timer4;
      this.pll = new AvrPll(this.cpu, chip.pll, this.hz);
      this.timers.push(new AvrTimer4(this.cpu, at, this, { pll: this.pll, hz: this.hz, fault: portPin(fault), pins: Object.fromEntries(Object.entries(pins).map(([k, p]) => [k, p.map(portPin)])) }));
    }
    if (chip.usb) {   // (its USB, #10121, and the computer at its other end, there across a reset)
      this.usb = new AvrUsb(this, { pll: this.pll, config: chip.usb, host: this.usb?.host, cyclePs: this.cyclePs });
      if (flags === null) this.usb.host.onData((bytes, t) => { for (const byte of bytes) this.received.push({ t, byte }); });
    }
    this.usarts = chip.usarts.map((u) => new AvrUsart(this, lib, avrConfig(lib, u), this.hz, this.cyclePs, { txd: nameOf(u.txd), rxd: nameOf(u.rxd) }));
    // (its SPI master: an Uno's SCK D13, MOSI D11, MISO D12, #5214)
    const { spi, twi, adc } = chip;
    this.spi = new AvrSpi(this, lib, avrConfig(lib, spi), this.hz, this.cyclePs, { sck: nameOf(spi.sck), mosi: nameOf(spi.mosi), miso: nameOf(spi.miso) });
    // (its I²C master: an Uno's SCL A5, SDA A4, each pulled low or released)
    this.twi = new AvrTwi(this, lib, avrConfig(lib, twi), this.hz, this.cyclePs, { scl: nameOf(twi.scl), sda: nameOf(twi.sda) });
    // (its ADC, #6258: an Uno's A0..A5 read at their pins' levels, 0 V or the board's VCC; a pin's voltage when a circuit's cable
    // carries it, its voltage pin's (~A0, #9268: core/bench-analog.js), a Nano's A6 and A7 its only; its EEPROM's 1 KB,
    // written in its 3.4 ms; both were missing, analogRead() and a second EEPROM write waited for ever)
    this.adc = new AVRADC(this.cpu, avrConfig(lib, adc));
    this.adc.avcc = this.board.vio ?? 5;
    const read = this.adc.onADCRead;
    // (each channel's pin; no pin of the board: 0 V)
    const channels = adc.pins.map(nameOf);
    this.adc.onADCRead = (given) => {
      const input = adc.mux5 ? this.muxInput(adc) : given;
      channels.forEach((pin, i) => {
        const v = this.volts.get(pin);
        this.adc.channelValues[i] = v != null ? Math.min(Math.max(v, 0), this.adc.avcc) : avr.at.has(pin) && this.value(pin) === 1 ? this.adc.avcc : 0;
      });
      if (input.type === lib.ADCMuxInputType.Differential) this.differential(input); else read(input);
    };
    // (its EEPROM's times are its chip's own calibrated oscillator's, whatever the crystal (DS40002061B, 8.6.3 and table 8-2);
    // avr8js counts them in the CPU's cycles at 16 MHz: `eraseCycles: 28800, // 1.8ms at 16MHz`, dist/esm/peripherals/eeprom.js:24,
    // and writeCycles, line 25; the two together 3.6 ms, where table 8-1 gives 3.4 ms: left as avr8js has it)
    const { eraseCycles, writeCycles } = lib.eepromConfig, own = (n) => Math.round((n * this.hz) / AVR_HZ);
    this.eeprom = new AVREEPROM(this.cpu, this.eepromMemory, avrConfig(lib, { config: 'eepromConfig', at: { ...chip.eepromAt, eraseCycles: own(eraseCycles), writeCycles: own(writeCycles) } }));
    // (its sleep modes, #9299: each instruction through it)
    this.sleep = new AvrSleep(this, avrInstruction);
    // (its watchdog, #9393)
    this.watchdog = new AvrWatchdog(this, flags);
    watchOmitted(this);   // (what it leaves out, said when used, #5499)
    this.spi.gotMiso(this.now, this.inVals.get(this.spi.miso));
    this.twi.gotSda(this.now, this.inVals.get(this.twi.sda));
    for (const [k, port] of Object.entries(this.ports)) port.addListener(() => this.portChanged(k));
  }

  // the ADC's input by ADMUX and the chip's own MUX5 (avr8js's is the ATmega2560's); one the datasheet leaves out: 0 V
  muxInput({ mux5, at }) { const { data } = this.cpu; return at.muxChannels[(data[0x7c] & 31) | (data[0x7b] & mux5 ? 32 : 0)] ?? { type: lib.ADCMuxInputType.Constant, voltage: 0 }; }

  // a conversion of two channels' difference with its gain (a chip that has them, #10121): two's complement, -512 to 511
  differential({ positiveChannel, negativeChannel, gain }) {
    const { adc } = this, v = adc.channelValues[positiveChannel] - adc.channelValues[negativeChannel];
    const code = Math.min(Math.max(Math.round((512 * gain * v) / adc.referenceVoltage), -512), 511) & 0x3ff;
    this.cpu.addClockEvent(() => adc.completeADCRead(code), adc.sampleCycles);
  }

  /** The watchdog's reset (#9393), at its time-out's cycle: the I/O registers and the peripherals as at the start, so the
   *  pins inputs; r0..r31, the SRAM and the EEPROM kept; the program from 0 once the reset's delay, then the board's
   *  bootloader, are over. Said once a run: a program may reset for ever. */
  reset() {
    const { cpu, chip, avr } = this, d = cpu.data, at = this.watchdog.expired, flags = d[MCUSR], ms = watchdogCycles(d[WDTCSR], this.hz) / (this.hz / 1000);
    this.waves(at * this.cyclePs);   // (what its USART, SPI and TWI sent before it)
    d.fill(0, 0x20, chip.ramStart);
    cpu.reset();
    cpu.readHooks.length = 0; cpu.writeHooks.length = 0;
    cpu.gpioPorts.clear(); cpu.gpioByPort.length = 0;
    this.build(flags);
    for (const [p, v] of this.inVals) {
      const { port, bit } = avr.at.get(p);
      if (v == null) this.floating(p); else this.ports[port].setPin(bit, !!v);
    }
    // (a bootloader that leaves the watchdog on, a Pro Mini's: reset again before its end, for ever, its pins inputs)
    const stuck = this.bootloader && avr.keepsWatchdog;
    this.sleep.reset(stuck ? Infinity : at + resetCycles(this.hz) + (this.bootloader ? avr.boot : 0));
    this.edge = at;
    for (const p of this.pins) this.pinChanged(p);
    this.edge = null;
    if (this.resetSaid) return;
    this.resetSaid = true;
    const then = this.bootloader ? 'the watchdog off and MCUSR 0, as the board\'s bootloader leaves them' : 'the watchdog on at 16 ms until it clears WDRF and turns it off';
    const next = stuck ? 'the board\'s bootloader leaves the watchdog on at 16 ms, which resets it again before the program starts, until its power is cut; wdt_disable() does not help, the program never reaches it: on the real board, cut its power, then load a program that keeps to its watchdog' : `it starts again, ${then} (said once)`;
    this.log.push({ kind: 'warning', time: at * this.cyclePs, text: `the watchdog reset the program (no wdr within ${ms} ms): ${next}` });
  }

  get time() { return this.cpu.cycles * this.cyclePs; }

  // a pin's value from the program's ports (a USART's TX while it is enabled, the SPI's and the TWI's pins)
  driven(name) {
    for (const u of this.usarts) if (u.drives(name)) return u.level(this.time);
    if (this.spi.drives(name)) return this.spi.level(name);
    if (this.twi.drives(name)) return this.twi.level(name);
    const { port, bit } = this.avr.at.get(name);
    return level(this.ports[port].pinState(bit)) ?? (this.avr.pullUps.has(name) ? 1 : null);
  }

  /** A pin's value now: as the AVR drives it (or its pull-up), else as it was set (an input). */
  value(name) {
    const P = String(name).toUpperCase();
    if (!this.avr.at.has(P)) throw new Error(`no pin '${name}'`);
    return this.driven(P) ?? this.inVals?.get(P) ?? null;
  }

  /** Whether a pin is an input with its pull-up, or its board's, now (a weak 1: a circuit's button to GND pulls it low, #5215). */
  pulled(name) {
    const P = String(name).toUpperCase(), p = this.avr.at.get(P);
    return !!p && this.pullsUp(P, p) && this.driven(P) === 1;   // (an output, most pins, answered first: asked at every window)
  }

  /** The same as long as no pin of its began or ceased to be only pulled (core/bench-sim.js, #10395): its ports'
   *  writes, and its USARTs', SPI and TWI on or off, whose pins they then drive. */
  pinsStamp() {
    let on = (this.spi.on ? 1 : 0) + (this.twi.on ? 2 : 0), k = 4;
    for (const u of this.usarts) { if (u.usart.txEnable) on += k; k *= 2; }
    // (a count, that only goes up: the scheduler adds the engines')
    if (on !== this.busesOn) { this.busesOn = on; this.portWrites++; }
    return this.portWrites;
  }

  /** What the AVR itself drives on a pin now (its USART's, its SPI's, an output's level): null for an input, its pull-up
   *  or an I²C line (a short over a cable, #10305: core/bench-sim.js). */
  strong(name) {
    const P = String(name).toUpperCase(), p = this.avr.at.get(P);
    if (!p) return null;
    if (this.usarts.some((u) => u.drives(P)) || this.spi.drives(P)) return this.driven(P);
    if (this.twi.drives(P)) return null;
    const s = this.ports[p.port].pinState(p.bit);
    return s === PinState.High ? 1 : s === PinState.Low ? 0 : null;
  }

  // a port's DDR or PORT written: a floating input read as its pull-up; its pins' changes (a TX pin while its
  // USART sends: its frames')
  portChanged(k) {
    this.portWrites++;
    for (const p of this.pins) {
      if (this.avr.at.get(p).port !== k) continue;
      if (this.inVals.get(p) == null) this.floating(p);
      if (!this.usarts.some((u) => u.drives(p))) this.pinChanged(p);
    }
  }

  // whether an input pin has a pull-up: its own, or its board's (a Mega's SDA and SCL, #10121)
  pullsUp(p, { port, bit }) {
    const s = this.ports[port].pinState(bit);
    return s === PinState.InputPullUp || (s === PinState.Input && this.avr.pullUps.has(p));
  }

  // a floating input pin: the program reads its pull-up (1), else 0
  floating(p) {
    const at = this.avr.at.get(p);
    this.ports[at.port].setPin(at.bit, this.pullsUp(p, at));
  }

  pinChanged(p) {
    const v = this.driven(p);
    if (v === this.last.get(p)) return;
    this.last.set(p, v);
    // (a timer's change at its own cycle, before the instruction's end: never before the pin's last one)
    const t = Math.max(this.edge === null ? this.time : Math.round(this.edge * this.cyclePs), this.now, this.lastAt.get(p) ?? 0);
    this.lastAt.set(p, t);
    this.out.push({ pin: p, t, value: v });
  }

  /** An input pin's value from now on (null: floating; as 0, or 1 with its pull-up, for the program). */
  setPin(name, value) {
    if (isAnalogPin(name)) { this.volts.set(pinOfAnalog(name), value); return; }   // (its voltage, #9268)
    const P = String(name).toUpperCase(), p = this.avr.at.get(P);
    if (!p || !this.inVals.has(P)) throw new Error(`'${name}' is not a pin of the ${this.board.name}`);
    const v = value == null ? null : Number(value) ? 1 : 0;
    const was = this.inVals.get(P);
    this.inVals.set(P, v);
    const port = this.ports[p.port];
    if (v == null) this.floating(P);
    else port.setPin(p.bit, !!v);
    if (was === 1 && v === 0 && !this.sleep.deep) for (const u of this.usarts) if (P === u.rxd) u.receive();
    if (P === this.spi.miso) this.spi.gotMiso(this.now, v);
    if (P === this.twi.sda) this.twi.gotSda(this.now, v);
  }

  /** Bytes typed to its USB serial port (an Arduino Leonardo's Serial). */
  send(bytes) { this.usb.host.write(bytes); }

  at(t, fn) {
    let i = this.queue.length;
    while (i && this.queue[i - 1].t > t) i--;
    this.queue.splice(i, 0, { t: Math.max(t, this.now), fn });
  }

  nextEventTime() { return this.queue.length ? this.queue[0].t : Infinity; }

  // the program up to the cycle of t (its last instruction started before it)
  run(t) {
    const end = t / this.cyclePs, cpu = this.cpu;
    if (this.finished) { cpu.cycles = Math.max(cpu.cycles, Math.floor(end)); return; }
    if (this.dbg.halted) return;   // (stopped at a breakpoint, #6565: it catches up once resumed)
    if (this.onVar || this.onReg || this.dbg.active) { this.runChecked(end); return; }
    while (cpu.cycles < end) this.sleep.step(end);
  }

  /** The next instruction with its clock events and its interrupt; asleep (#9299), the time up to the next event, or to
   *  the cycle `end`. */
  step(end) { this.sleep.step(end); }

  // the program run instruction by instruction to the cycle `end`: its variables checked after each (#6558), its
  // debugger's stop before one and its calls after it (#6565, #6609)
  runChecked(end) {
    const cpu = this.cpu, d = cpu.data, dbg = this.dbg, sp = () => d[0x5d] | (d[0x5e] << 8);
    // (the return address on top of the stack: pushed high byte last, so first above SP)
    const retAt = () => this.returnAt(sp());
    while (cpu.cycles < end) {
      // (asleep, #9299, before no instruction: only Pause stops it; its wake-up's interrupt called from its SLEEP)
      const asleep = this.sleep.asleep;
      if (asleep) dbg.skip = false;
      const where = dbg.active && (!asleep || dbg.mode?.kind === 'pause') ? dbg.check(cpu.pc) : null;
      if (where) { this.halt(where); return; }
      const pc0 = cpu.pc - (asleep ? 1 : 0), sp0 = sp();
      this.step(end);
      if (dbg.active) dbg.after(pc0, sp0, cpu.pc, sp(), retAt);
      if (this.onVar) this.checkVars();
      if (this.onReg) this.checkRegs();
    }
  }

  /** The return address on top of the stack, SP at `sp` (a word's address: pushed low byte first, so its high one first
   *  above SP). */
  returnAt(sp) { let a = 0; for (let i = 1; i <= this.chip.retBytes; i++) a = a * 256 + this.cpu.data[sp + i]; return a; }

  // stopped before the instruction at PC (`where`: its file and line, when known)
  halt(where) { this.dbg.halted = true; this.hit = { pc: this.cpu.pc, t: this.time, ...where }; }

  /** The stop since the last call ({ pc, t (ps), file, line }), or null: the scheduler's (core/bench-sim.js). */
  takeBreak() { const h = this.hit; this.hit = null; return h; }

  /** Run again after a stop (core/bench-debug.js resume's: on, a step, to a line), or { error }. */
  resume(o = {}) { return this.dbg.resume(o, this.cpu.pc); }

  /** Stop before the next instruction (Pause, #6609). */
  pause() { this.dbg.pause(); }

  /** Whether its program can be debugged (a source of its, #6609), and whether it is now (a breakpoint, a step: the
   *  scheduler's windows narrowed). */
  debuggable() { return this.dbg.lineOf.size > 0; }
  debugging() { return this.dbg.breaks.size > 0 || !!this.dbg.mode; }

  /** Where it stopped, for the debugger's panels (#6609): its call stack and its data memory's rows (its labels', its
   *  stack's top). */
  debugState() {
    const d = this.cpu.data, sp = d[0x5d] | (d[0x5e] << 8);
    return { stack: this.dbg.stack(this.cpu.pc), memory: memoryRows(a => d[a], { labels: this.data, sp, down: true, start: this.chip.ramStart, end: this.chip.ramStart + this.chip.ram - 1 }) };
  }

  // a variable's value now: its bytes in the data memory, little-endian
  varValue(v) { let x = 0; for (let k = v.size - 1; k >= 0; k--) x = x * 256 + this.cpu.data[v.addr + k]; return x; }

  /** Its variables' changes from now on (a Simulate run's waves, #6558): `on(name, t, value)` each, from its value now. */
  watchVars(on) {
    this.varLast = this.vars.map(v => this.varValue(v));
    this.vars.forEach((v, i) => on(v.name, this.now, this.varLast[i]));
    this.onVar = on;
  }

  // its variables after an instruction: each that changed said at its time
  checkVars() {
    for (let i = 0; i < this.vars.length; i++) {
      const x = this.varValue(this.vars[i]);
      if (x !== this.varLast[i]) { this.varLast[i] = x; this.onVar(this.vars[i].name, this.time, x); }
    }
  }

  /** Its registers in a Simulate run's waves (#6651): [name, width] each, r0..r31, SREG, SP (its PC left out: it changes at
   *  every instruction). */
  regNames() { return [...Array.from({ length: 32 }, (_, i) => [`r${i}`, 8]), ['SREG', 8], ['SP', 16]]; }

  // its registers now, regNames's order
  regValues() { const d = this.cpu.data, v = Array.from(d.subarray(0, 32)); v.push(d[0x5f], d[0x5d] | (d[0x5e] << 8)); return v; }

  /** Its registers' changes from now on (#6651): `on(name, t, value)` each, from its value now; none (null): no more. */
  watchRegs(on) {
    this.onReg = on;
    if (!on) return;
    this.regLast = this.regValues();
    this.regNames().forEach(([n], i) => on(n, this.now, this.regLast[i]));
  }

  // its registers after an instruction: each that changed said at its time
  checkRegs() {
    const d = this.cpu.data, last = this.regLast;
    for (let i = 0; i < 32; i++) if (d[i] !== last[i]) { last[i] = d[i]; this.onReg?.(`r${i}`, this.time, d[i]); }
    if (d[0x5f] !== last[32]) { last[32] = d[0x5f]; this.onReg?.('SREG', this.time, d[0x5f]); }
    const sp = d[0x5d] | (d[0x5e] << 8);
    if (sp !== last[33]) { last[33] = sp; this.onReg?.('SP', this.time, sp); }
  }

  /** Its registers now (#6558: Simulate's when the run stops): r0..r31, SREG, SP, PC (a word's address). */
  registers() {
    const d = this.cpu.data, out = {};
    for (let i = 0; i < 32; i++) out[`r${i}`] = d[i];
    return { ...out, SREG: d[0x5f], SP: d[0x5d] | (d[0x5e] << 8), PC: this.cpu.pc };
  }

  advanceTo(t) {
    if (t < this.now) throw new Error(`the node is at ${this.now} ps, not back at ${t}`);
    while (this.queue.length && this.queue[0].t <= t) {
      const e = this.queue.shift();
      this.run(e.t);
      this.now = e.t;
      e.fn(this);
    }
    this.run(t);
    // (stopped at a breakpoint, #6565: its time the program's, behind t; its changes once it goes on at their own times)
    this.now = this.dbg.halted ? Math.max(this.now, this.time) : t;
    this.waves(t);
    return this.out.splice(0).sort((a, b) => a.t - b.t);
  }

  // the USARTs' frames' bits up to t, with the ports' changes, in time order
  waves(t) {
    for (const u of this.usarts) for (const e of u.take(t)) if (u.usart.txEnable && e.value !== this.last.get(e.pin)) { this.last.set(e.pin, e.value); this.out.push(e); }
    // SCK's and MOSI's (the SPI's) up to t
    for (const e of this.spi.take(t)) if (this.spi.on && e.value !== this.last.get(e.pin)) { this.last.set(e.pin, e.value); this.out.push(e); }
    // SCL's and SDA's (the TWI's)
    for (const e of this.twi.take(t)) if (this.twi.on && e.value !== this.last.get(e.pin)) { this.last.set(e.pin, e.value); this.out.push(e); }
  }

  messages() { return this.log.slice(this.logN, (this.logN = this.log.length)); }
}

/** What the AVR's engine (avr8js) models and what it does not (the node contract's fidelity notes, #5499). */
export const AVR_FIDELITY = [
  { kind: 'models', text: 'the ATmega328P at 16 MHz, instruction by instruction: its GPIO ports, timers 0, 1 and 2 (timer 1\'s input capture), sleep modes, watchdog (its interrupt, its reset), USART, SPI, TWI, ADC and EEPROM; on a board, MCUSR and the watchdog as its bootloader (Optiboot) leaves them, both 0' },
  { kind: 'approximates', text: 'the USART\'s, SPI\'s and TWI\'s pins as their waveforms at the program\'s settings; the ADC\'s inputs at their circuit\'s voltages, else A0..A5 at 0 V or VCC, their pins\' levels, a Nano\'s A6 and A7 at 0 V; a USART, SPI or TWI byte begun before a deep sleep, whole on its pins' },
  { kind: 'omits', text: 'SPI and TWI as a peripheral (master only); the rest of the board\'s bootloader (its registers, its stack, its uploads); the analog comparator; timer 2\'s own crystal' },
];

/** The Pro Mini's (#10121): the ATmega328P's, its bootloader another. */
export const AVR_PRO_MINI_FIDELITY = [
  { kind: 'models', text: 'the ATmega328P at 16 MHz, instruction by instruction: its GPIO ports, timers 0, 1 and 2 (timer 1\'s input capture), sleep modes, watchdog (its interrupt, its reset), USART, SPI, TWI, ADC and EEPROM; MCUSR and the watchdog as its bootloader (ATmegaBOOT) leaves them, as the reset made them: a watchdog reset is followed by others, its program not started again until its power is cut' },
  { kind: 'approximates', text: 'the USART\'s, SPI\'s and TWI\'s pins as their waveforms at the program\'s settings; the ADC\'s inputs at their circuit\'s voltages, else A0..A5 at 0 V or VCC, their pins\' levels, A6 and A7 at 0 V; a USART, SPI or TWI byte begun before a deep sleep, whole on its pins' },
  { kind: 'omits', text: 'SPI and TWI as a peripheral (master only); the rest of the board\'s bootloader (its registers, its stack, its uploads); the analog comparator; timer 2\'s own crystal' },
];

/** The Pro Mini's at 3.3 V (#10430): the same, at 8 MHz. */
export const AVR_PRO_MINI_3V3_FIDELITY = [
  { kind: 'models', text: 'the ATmega328P at 8 MHz, instruction by instruction: its GPIO ports, timers 0, 1 and 2 (timer 1\'s input capture), sleep modes, watchdog (its interrupt, its reset), USART, SPI, TWI, ADC and EEPROM; MCUSR and the watchdog as its bootloader (ATmegaBOOT) leaves them, as the reset made them: a watchdog reset is followed by others, its program not started again until its power is cut' },
  { kind: 'approximates', text: 'the USART\'s, SPI\'s and TWI\'s pins as their waveforms at the program\'s settings; the ADC\'s inputs at their circuit\'s voltages, else A0..A5 at 0 V or VCC, their pins\' levels, A6 and A7 at 0 V; a USART, SPI or TWI byte begun before a deep sleep, whole on its pins' },
  { kind: 'omits', text: 'SPI and TWI as a peripheral (master only); the rest of the board\'s bootloader (its registers, its stack, its uploads); the analog comparator; timer 2\'s own crystal' },
];

/** The Mega 2560's (#10121): its ATmega2560's. */
export const AVR2560_FIDELITY = [
  { kind: 'models', text: 'the ATmega2560 at 16 MHz, instruction by instruction, its 256 KB of flash and its 22-bit program counter: its GPIO ports, timers 0 to 5 (the input capture of timer 4 on D49 and of timer 5 on D48), sleep modes, watchdog (its interrupt, its reset), its four USARTs, SPI, TWI, ADC (its 16 channels and their differences, with their gain) and EEPROM; MCUSR and the watchdog as its bootloader leaves them, both 0; the board\'s pull-ups on SDA and SCL' },
  { kind: 'approximates', text: 'the USARTs\', SPI\'s and TWI\'s pins as their waveforms at the program\'s settings; the ADC\'s inputs at their circuit\'s voltages, else A0..A15 at 0 V or VCC, their pins\' levels; a USART, SPI or TWI byte begun before a deep sleep, whole on its pins' },
  { kind: 'omits', text: 'SPI and TWI as a peripheral (master only); the rest of the board\'s bootloader (its registers, its stack, its uploads); the analog comparator; timer 2\'s own crystal; the external memory interface; JTAG' },
];
/** The Leonardo's (#10121): its ATmega32U4's. */
export const AVR32U4_FIDELITY = [
  { kind: 'models', text: 'the ATmega32U4 at 16 MHz, instruction by instruction: its GPIO ports, timers 0, 1 and 3 (the input capture of timer 1 on D4 and of timer 3 on D13), its fast timer 4 with its PLL, dead times and fault input, sleep modes, watchdog (its interrupt, its reset), USART, SPI, TWI, ADC (its 12 channels and their differences, with their gain), EEPROM and USB (its endpoints, their banks, its interrupts): the computer reads its descriptors and opens its serial port; MCUSR and the watchdog as its bootloader (Caterina) leaves them, both 0' },
  { kind: 'approximates', text: 'the USART\'s, SPI\'s and TWI\'s pins as their waveforms at the program\'s settings; the ADC\'s inputs at their circuit\'s voltages, else 0 V or VCC, their pins\' levels; a USART, SPI or TWI byte begun before a deep sleep, whole on its pins; the USB\'s packets at their length\'s time, its computer there from the start with the serial port open' },
  { kind: 'omits', text: 'SPI and TWI as a peripheral (master only); the rest of the board\'s bootloader (its registers, its stack, its uploads); the analog comparator, timer 4\'s fault from it too; the USB\'s suspend and resume, its isochronous endpoints, a keyboard\'s or a mouse\'s reports (nothing reads them); its TX and RX LEDs; JTAG' },
];
/** The Pro Micro's (#10121): the Leonardo's chip, on its own pins; its RX LED its program's. */
export const AVR_PRO_MICRO_FIDELITY = [
  { kind: 'models', text: 'the ATmega32U4 at 16 MHz, instruction by instruction: its GPIO ports, timers 0, 1 and 3 (the input capture of timer 1 on D4), its fast timer 4 with its PLL, dead times and fault input, sleep modes, watchdog (its interrupt, its reset), USART, SPI, TWI, ADC (its 9 channels on the board\'s pins and their differences, with their gain), EEPROM and USB (its endpoints, their banks, its interrupts): the computer reads its descriptors and opens its serial port; MCUSR and the watchdog as its bootloader (Caterina) leaves them, both 0' },
  AVR32U4_FIDELITY[1],
  { kind: 'omits', text: 'SPI and TWI as a peripheral (master only); the rest of the board\'s bootloader (its registers, its stack, its uploads); the analog comparator, timer 4\'s fault from it too; the USB\'s suspend and resume, its isochronous endpoints, a keyboard\'s or a mouse\'s reports (nothing reads them); its TX LED; JTAG' },
];
/** The Pro Micro's at 3.3 V (#10430): the same, at 8 MHz. */
export const AVR_PRO_MICRO_3V3_FIDELITY = [
  { kind: 'models', text: 'the ATmega32U4 at 8 MHz, instruction by instruction: its GPIO ports, timers 0, 1 and 3 (the input capture of timer 1 on D4), its fast timer 4 with its PLL, dead times and fault input, sleep modes, watchdog (its interrupt, its reset), USART, SPI, TWI, ADC (its 9 channels on the board\'s pins and their differences, with their gain), EEPROM and USB (its endpoints, their banks, its interrupts): the computer reads its descriptors and opens its serial port; MCUSR and the watchdog as its bootloader (Caterina) leaves them, both 0' },
  ...AVR_PRO_MICRO_FIDELITY.slice(1),
];
/** The fidelity notes of the AVR board `id`: its chip's. */
export const avrFidelity = (id) => ({ 'arduino-mega': AVR2560_FIDELITY, 'arduino-leonardo': AVR32U4_FIDELITY, 'arduino-pro-mini': AVR_PRO_MINI_FIDELITY, 'arduino-pro-mini-3v3': AVR_PRO_MINI_3V3_FIDELITY, 'pro-micro': AVR_PRO_MICRO_FIDELITY, 'pro-micro-3v3': AVR_PRO_MICRO_3V3_FIDELITY }[id] ?? AVR_FIDELITY);

/** An AVR node behind the node contract (core/bench-contract.js): `opts` AvrNode's ({ board, firmware }), its pins at
 *  its board's I/O level (5 V). */
export const avrContract = (opts) => new ContractNode({ make: () => new AvrNode(opts), volts: mcuBoard(opts.board ?? 'arduino-uno')?.vio ?? null, fidelity: avrFidelity(opts.board) });
