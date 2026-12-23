// Silinx - a System's adapter of an AVR (#4698; the scheduler: core/bench-sim.js): an Arduino Uno or Nano's
// ATmega328P at 16 MHz run by avr8js (MIT, Wokwi's), its firmware a given .hex or .elf (core/avr-firmware.js). Its pins
// are the board's (D0..D13, A0..A5: ports D, B and C), each an input and an output of the node; its timers 0, 1 and 2
// (the Arduino core's millis, delay, PWM) run. Its USART is pins: a byte the program writes becomes D1's waveform (its
// start, data, parity and stop bits at its baud, from UBRR), and D0's waveform is sampled at the USART's own settings
// back into a byte (a wrong baud gives garbage, as on a real board). A pin's value: 0 or 1 when it drives, 1 when an
// input with its pull-up, null when an input floating.
//
//   const node = new AvrNode({ board: 'arduino-uno', firmware: { name: 'fw/echo.hex', data: text } });
//
// avr8js: node_modules in Node, the page's import map, a Web Worker's own (#4701). Isomorphic ES module, no DOM.
// avr8js's names, bound on first use (bind): node_modules in Node, the page's import map, the browser edition's bundle
// (loadAvr8js); a Web Worker, which has no import map, gives it as SILINX_AVR8JS (web/js/bench-worker.js, #4701)
let CPU, avrInstruction, AVRIOPort, AVRUSART, AVRTimer, AVRSPI, AVRTWI, AVRADC, AVREEPROM, EEPROMMemoryBackend, portBConfig, portCConfig, portDConfig, usart0Config, timer0Config, timer1Config, timer2Config, spiConfig, twiConfig, adcConfig, PinState;
let lib = null;
function bind(l) {
  lib = l;
  ({ CPU, avrInstruction, AVRIOPort, AVRUSART, AVRTimer, AVRSPI, AVRTWI, AVRADC, AVREEPROM, EEPROMMemoryBackend, portBConfig, portCConfig, portDConfig, usart0Config, timer0Config, timer1Config, timer2Config, spiConfig, twiConfig, adcConfig, PinState } = l);
}
/** avr8js loaded (once), before an AvrNode is made: the worker's, else imported by its name. */
export async function loadAvr8js() {
  if (!lib) bind(globalThis.SILINX_AVR8JS ?? await import('avr8js'));
  return lib;
}
import { readFirmware } from './avr-firmware.js';
import { AvrSpi } from './bench-sim-avr-spi.js';
import { AvrTwi } from './bench-sim-avr-twi.js';
import { avrTimer } from './bench-sim-avr-timer.js';
import { AvrSleep } from './bench-sim-avr-sleep.js';
import { AvrWatchdog, BOOT_CYCLES, RESET_CYCLES, watchdogCycles } from './bench-sim-avr-watchdog.js';
import { watchOmitted } from './bench-sim-avr-omits.js';
import { mcuBoard } from './bench-doc.js';
import { adcPins, analogPin, isAnalogPin, pinOfAnalog } from './bench-analog.js';
import { ContractNode } from './bench-contract.js';
import { ProgramDebug, memoryRows } from './bench-debug.js';
import { uartFrameBits, lineLevelAt } from './bench-decode.js';

/** The ATmega328P's clock on the Uno and the Nano (Hz), and a cycle's time (ps). */
export const AVR_HZ = 16e6;
export const CYCLE_PS = 1e12 / AVR_HZ;
const SRAM = 2048;
const UPE0 = 0x04;     // (UCSR0A's USART Parity Error)
const MCUSR = 0x54, WDTCSR = 0x60;   // (their data addresses)

// a board's pin: its port and bit (D0..D7: port D; D8..D13: port B 0..5; A0..A5: port C 0..5)
export function avrPin(name) {
  const m = /^([DA])(\d+)$/.exec(String(name).toUpperCase());
  if (!m) return null;
  const n = Number(m[2]);
  if (m[1] === 'D' && n < 8) return { port: 'D', bit: n };
  if (m[1] === 'D' && n < 14) return { port: 'B', bit: n - 8 };
  if (m[1] === 'A' && n < 6) return { port: 'C', bit: n };
  return null;
}

const level = (s) => (s === PinState.Low ? 0 : s === PinState.High || s === PinState.InputPullUp ? 1 : null);

export class AvrNode {
  /** board: a microcontroller's board (core/bench-doc.js MCU_BOARDS); firmware: { name, data } (a .hex's text, an
   *  .elf's bytes) or { program } (the flash's words); bootloader: false for a chip on its own, which has none (#9393:
   *  core/bench-sim-avr-watchdog.js). A firmware in error: the node finished at once, its message logged. */
  constructor({ board = 'arduino-uno', firmware, bootloader = true }) {
    if (!lib && globalThis.SILINX_AVR8JS) bind(globalThis.SILINX_AVR8JS);
    if (!lib) throw new Error('avr8js is not loaded: await loadAvr8js() first');
    const b = mcuBoard(board);
    if (!b) throw new Error(`no microcontroller board '${board}'`);
    this.board = b;
    this.bootloader = bootloader;
    this.vars = firmware?.vars ?? [];   // (its assembly program's variables, #6558: core/program-vars.js)
    this.onVar = null;
    this.onReg = null;   // (its registers' changes, a Simulate run's waves, #6651: watchRegs)
    // (its debugger, #6565, #6609: its breakpoints, its steps, its call stack: core/bench-debug.js; a stop, `hit`, the
    // scheduler's to take)
    this.dbg = new ProgramDebug(firmware, { down: true, retBytes: 2, sizes: [1, 2] });
    this.data = firmware?.debug?.data ?? [];
    this.hit = null;
    this.log = [];
    this.logN = 0;
    this.finished = null;
    this.now = 0;
    this.queue = [];
    this.out = [];
    let program = firmware?.program && Uint16Array.from({ length: 16384 }, (_, i) => firmware.program[i] ?? 0);   // (the flash's words, erased past the program)
    if (!program) {
      const r = readFirmware(String(firmware?.name ?? ''), firmware?.data ?? '');
      if (r.error) { this.finished = 'error'; this.log.push({ kind: 'error', time: 0, text: r.error }); program = new Uint16Array(16384); }
      else program = r.program;
    }
    this.cpu = new CPU(program, SRAM);
    this.volts = new Map();
    this.eepromMemory = new EEPROMMemoryBackend(1024);
    this.edge = null;
    this.pins = b.pins.filter((p) => avrPin(p));
    this.inputs = [...this.pins, ...adcPins({ kind: 'mcu', board: b.id }).map(analogPin)];
    this.outputs = [...this.pins];
    this.inVals = new Map(this.pins.map((p) => [p, null]));
    this.build();
    this.last = new Map(this.pins.map((p) => [p, this.driven(p)]));
    this.lastAt = new Map();   // (each pin's last change's time)
  }

  // the chip's peripherals, as after a reset, on its CPU; `flags`: MCUSR's at a watchdog reset, none at power-on
  build(flags = null) {
    this.ports = { B: new AVRIOPort(this.cpu, portBConfig), C: new AVRIOPort(this.cpu, portCConfig), D: new AVRIOPort(this.cpu, portDConfig) };
    // (its timers as the datasheet has them, #9299; `edge`: the cycle of the pin change a timer makes now)
    const Timer = avrTimer(AVRTimer);
    this.timers = [timer0Config, timer1Config, timer2Config].map((c) => new Timer(this.cpu, c, this));
    this.usart = new AVRUSART(this.cpu, usart0Config, AVR_HZ);
    // (its SPI master: SCK D13, MOSI D11, MISO D12, #5214)
    this.spi = new AvrSpi(this, { AVRSPI, spiConfig }, AVR_HZ, CYCLE_PS);
    // (its I²C master: SCL A5, SDA A4, each pulled low or released)
    this.twi = new AvrTwi(this, { AVRTWI, twiConfig }, AVR_HZ, CYCLE_PS, this.board.i2cs?.Wire);
    // (its ADC, #6258: A0..A5 read at their pins' levels, 0 V or the board's VCC; a pin's voltage when a circuit's cable
    // carries it, its voltage pin's (~A0, #9268: core/bench-analog.js), a Nano's A6 and A7 its only; its EEPROM's 1 KB,
    // written in its 3.4 ms; both were missing, analogRead() and a second EEPROM write waited for ever)
    this.adc = new AVRADC(this.cpu, adcConfig);
    this.adc.avcc = this.board.vio ?? 5;
    const read = this.adc.onADCRead;
    this.adc.onADCRead = (input) => {
      for (let i = 0; i < 8; i++) {
        const v = this.volts.get(`A${i}`);
        this.adc.channelValues[i] = v != null ? Math.min(Math.max(v, 0), this.adc.avcc) : i < 6 && this.value(`A${i}`) === 1 ? this.adc.avcc : 0;
      }
      read(input);
    };
    this.eeprom = new AVREEPROM(this.cpu, this.eepromMemory);
    // (its sleep modes, #9299: each instruction through it)
    this.sleep = new AvrSleep(this, avrInstruction);
    // (its watchdog, #9393)
    this.watchdog = new AvrWatchdog(this, flags);
    watchOmitted(this);   // (what it leaves out, said when used, #5499)
    // the USART: its TX a waveform on D1 (idle high while it is enabled), its RX D0 sampled
    this.tx = { level: 1, end: 0, bits: [] };   // the waveform to come: [{ t, value }]
    this.rx = { busy: false };
    this.spi.gotMiso(this.now, this.inVals.get('D12'));
    this.twi.gotSda(this.now, this.inVals.get(this.twi.sda));
    for (const [k, port] of Object.entries(this.ports)) port.addListener(() => this.portChanged(k));
    this.usart.onByteTransmit = (byte) => this.transmit(byte);
    this.usart.onConfigurationChange = () => this.pinChanged('D1');
  }

  /** The watchdog's reset (#9393), at its time-out's cycle: the I/O registers and the peripherals as at the start, so the
   *  pins inputs; r0..r31, the SRAM and the EEPROM kept; the program from 0 once the reset's delay, then the board's
   *  bootloader, are over. Said once a run: a program may reset for ever. */
  reset() {
    const { cpu } = this, d = cpu.data, at = this.watchdog.expired, flags = d[MCUSR], ms = watchdogCycles(d[WDTCSR]) / (AVR_HZ / 1000);
    this.waves(at * CYCLE_PS);   // (what its USART, SPI and TWI sent before it)
    d.fill(0, 0x20, 0x100);
    cpu.reset();
    cpu.readHooks.length = 0; cpu.writeHooks.length = 0;
    cpu.gpioPorts.clear(); cpu.gpioByPort.length = 0;
    this.build(flags);
    for (const [p, v] of this.inVals) {
      const { port, bit } = avrPin(p);
      this.ports[port].setPin(bit, !!v);
    }
    this.sleep.reset(at + RESET_CYCLES + (this.bootloader ? BOOT_CYCLES : 0));
    this.edge = at;
    for (const p of this.pins) this.pinChanged(p);
    this.edge = null;
    if (this.resetSaid) return;
    this.resetSaid = true;
    const then = this.bootloader ? 'the watchdog off and MCUSR 0, as the board\'s bootloader leaves them' : 'the watchdog on at 16 ms until it clears WDRF and turns it off';
    this.log.push({ kind: 'warning', time: at * CYCLE_PS, text: `the watchdog reset the program (no wdr within ${ms} ms): it starts again, ${then} (said once)` });
  }

  get time() { return this.cpu.cycles * CYCLE_PS; }

  // a pin's value from the program's ports (D1 the USART's TX while it is enabled)
  driven(name) {
    if (name === 'D1' && this.usart.txEnable) return this.txLevel(this.time);
    if (this.spi?.drives(name)) return this.spi.level(name);
    if (this.twi?.drives(name)) return this.twi.level(name);
    const { port, bit } = avrPin(name);
    return level(this.ports[port].pinState(bit));
  }

  /** A pin's value now: as the AVR drives it (or its pull-up), else as it was set (an input). */
  value(name) {
    const p = avrPin(name);
    if (!p) throw new Error(`no pin '${name}'`);
    const d = this.driven(String(name).toUpperCase());
    return d ?? this.inVals?.get(String(name).toUpperCase()) ?? null;
  }

  /** Whether a pin is an input with its pull-up now (a weak 1: a circuit's button to GND pulls it low, #5215). */
  pulled(name) {
    const p = avrPin(name);
    return !!p && this.driven(String(name).toUpperCase()) === 1 && this.ports[p.port].pinState(p.bit) === PinState.InputPullUp;
  }

  // a port's DDR or PORT written: a floating input read as its pull-up; its pins' changes (D1 while the USART sends: its
  // frames')
  portChanged(k) {
    for (const p of this.pins) {
      if (avrPin(p).port !== k) continue;
      if (this.inVals.get(p) == null) this.floating(p);
      if (!(p === 'D1' && this.usart.txEnable)) this.pinChanged(p);
    }
  }

  // a floating input pin: the program reads its pull-up (1), else 0
  floating(p) {
    const { port, bit } = avrPin(p);
    this.ports[port].setPin(bit, this.ports[port].pinState(bit) === PinState.InputPullUp);
  }

  pinChanged(p) {
    const v = this.driven(p);
    if (v === this.last.get(p)) return;
    this.last.set(p, v);
    // (a timer's change at its own cycle, before the instruction's end: never before the pin's last one)
    const t = Math.max(this.edge === null ? this.time : this.edge * CYCLE_PS, this.now, this.lastAt.get(p) ?? 0);
    this.lastAt.set(p, t);
    this.out.push({ pin: p, t, value: v });
  }

  // D1's level at t from the waveform sent (its bits up to t), idle high
  txLevel(t) { return lineLevelAt(this.tx.bits, t, this.tx.level); }

  // the USART's frame now (its UCSR0C: data bits, parity, stop bits), as parseFrame reads one
  frame() { const u = this.usart; return { bits: u.bitsPerChar, parity: u.parityEnabled ? (u.parityOdd ? 'O' : 'E') : 'N', stop: u.stopBits }; }

  // a byte written to UDR0: its frame on D1 from now (after the one being sent), at the USART's settings
  transmit(byte) {
    const u = this.usart, bit = (u.UBRR + 1) * u.multiplier * CYCLE_PS;
    let t = Math.max(this.time, this.tx.end);
    for (const v of uartFrameBits(byte, this.frame())) { this.tx.bits.push({ t, value: v }); t += bit; }
    this.tx.end = t;
  }

  /** An input pin's value from now on (null: floating; as 0, or 1 with its pull-up, for the program). */
  setPin(name, value) {
    if (isAnalogPin(name)) { this.volts.set(pinOfAnalog(name), value); return; }   // (its voltage, #9268)
    const P = String(name).toUpperCase(), p = avrPin(P);
    if (!p || !this.inVals.has(P)) throw new Error(`'${name}' is not a pin of the ${this.board.name}`);
    const v = value == null ? null : Number(value) ? 1 : 0;
    const was = this.inVals.get(P);
    this.inVals.set(P, v);
    const port = this.ports[p.port];
    if (v == null) this.floating(P);
    else port.setPin(p.bit, !!v);
    if (P === 'D0' && was === 1 && v === 0 && !this.rx.busy && this.usart.rxEnable && !this.sleep.deep) this.receive();
    if (P === 'D12') this.spi.gotMiso(this.now, v);
    if (P === this.twi.sda) this.twi.gotSda(this.now, v);
  }

  // a start bit on D0 now: the frame sampled at the middle of each bit, the byte to the USART at its stop bit's middle;
  // its parity checked (#6263: UPE0 set with a byte of the wrong parity, cleared with one of the right, said)
  receive() {
    const u = this.usart, bitCycles = (u.UBRR + 1) * u.multiplier, n = u.bitsPerChar + (u.parityEnabled ? 1 : 0);
    const start = this.now / CYCLE_PS;
    const rxBit = () => (this.inVals.get('D0') ?? 1);
    this.rx.busy = true;
    let byte = 0, ones = 0, par = 0;
    const at = (k, fn) => this.cpu.addClockEvent(fn, Math.max(1, Math.round(start + (k + 0.5) * bitCycles - this.cpu.cycles)));
    at(0, () => { if (rxBit()) this.rx.busy = false; });   // (a glitch, not a start bit)
    for (let i = 0; i < n; i++) at(i + 1, () => { if (!this.rx.busy) return; const b = rxBit(); if (i < u.bitsPerChar) { byte |= b << i; ones += b; } else par = b; });
    at(n + 1, () => {
      if (!this.rx.busy) return;
      this.rx.busy = false;
      if (!rxBit()) this.log.push({ kind: 'warning', time: this.time, text: `D0 (RX): a framing error (no stop bit) at ${u.baudRate} baud` });
      else if (this.usart.rxEnable) {
        if (this.cpu.data[usart0Config.UCSRA] & 0x80) this.log.push({ kind: 'warning', time: this.time, text: 'D0 (RX): a byte lost (the one before it not read)' });
        this.usart.writeByte(byte, true);
        const bad = u.parityEnabled && ((ones + par) & 1) !== (u.parityOdd ? 1 : 0), A = usart0Config.UCSRA;
        this.cpu.data[A] = bad ? this.cpu.data[A] | UPE0 : this.cpu.data[A] & ~UPE0;
        if (bad) this.log.push({ kind: 'warning', time: this.time, text: `D0 (RX): a parity error (${u.parityOdd ? 'odd' : 'even'} parity) at ${u.baudRate} baud: 0x${byte.toString(16).toUpperCase().padStart(2, '0')} received` });
      }
    });
  }

  at(t, fn) {
    let i = this.queue.length;
    while (i && this.queue[i - 1].t > t) i--;
    this.queue.splice(i, 0, { t: Math.max(t, this.now), fn });
  }

  nextEventTime() { return this.queue.length ? this.queue[0].t : Infinity; }

  // the program up to the cycle of t (its last instruction started before it)
  run(t) {
    const end = t / CYCLE_PS, cpu = this.cpu;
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
    const retAt = () => { const s = sp(); return (d[s + 1] << 8) | d[s + 2]; };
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
    return { stack: this.dbg.stack(this.cpu.pc), memory: memoryRows(a => d[a], { labels: this.data, sp, down: true, start: 0x100, end: SRAM + 0xff }) };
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

  // D1's frames' bits up to t, with the ports' changes, in time order
  waves(t) {
    while (this.tx.bits.length && this.tx.bits[0].t <= t) {
      const b = this.tx.bits.shift();
      this.tx.level = b.value;
      if (this.usart.txEnable && b.value !== this.last.get('D1')) { this.last.set('D1', b.value); this.out.push({ pin: 'D1', t: b.t, value: b.value }); }
    }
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

/** An AVR node behind the node contract (core/bench-contract.js): `opts` AvrNode's ({ board, firmware }), its pins at
 *  its board's I/O level (5 V). */
export const avrContract = (opts) => new ContractNode({ make: () => new AvrNode(opts), volts: mcuBoard(opts.board ?? 'arduino-uno')?.vio ?? null, fidelity: AVR_FIDELITY });
