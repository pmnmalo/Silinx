// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A Raspberry Pi Pico's (or Pico W's) C program run on the bench (#9231, phase 3): the RP2040 of core/bench-sim-rp2040.js
// (rp2040js, its pins, UARTs, SPI and I²C masters, ADC) with the program's own firmware in its flash, its Build's Intel
// HEX (core/rp2040-device-build.js), and no Python: only the bootrom is read (loadRp2040([])). It starts at boot2, as the
// bootrom enters it, and sets its own clocks (SystemInit, core/rp2040-compile.js): an instruction's cycles are clk_sys's
// as the program has it now. It has no USB serial port (its printf is on UART0, GP0 and GP1: a terminal's or another
// device's by a cable), so it has no console of its own. Its UARTs' TX FIFOs fill (32 bytes, 1 without FIFOs), so that a
// program that waits for room (uart_putc, printf) or for the end (uart_tx_wait_blocking) waits as on the board.
// Its debugger is an STM32's (core/stm32-debug.js: its Build's ELF gives its C lines their addresses, its functions and
// its globals; ArmCalls its stops, its steps and its call stack), here before rp2040js's instructions: run.
//
//   await loadRp2040([]);   // rp2040js and the bootrom
//   const node = rp2040CContract({ board: 'pico', program: { name: 'pico/build/pico.hex', data: text } });
//
// Isomorphic ES module, no DOM.
import { ContractNode } from './bench-contract.js';
import { mcuBoard } from './bench-doc.js';
import { Rp2040Node, loadUf2 } from './bench-sim-rp2040.js';
import { rp2040HexUf2 } from './rp2040-compile.js';
import { ArmCalls } from './stm32-debug.js';
import { memoryRows } from './bench-debug.js';
import { Rp2040Wait } from './bench-sim-rp2040-wait.js';

// the PL011's registers and bits used here
const UARTDR = 0x00, UARTFR = 0x18, UARTCR = 0x30, UARTIMSC = 0x38;
// its SRAM, and its registers in the waves, R0..R12, SP, LR (its xPSR after them)
const SRAM_BASE = 0x20000000;
const REG_NAMES = [...Array.from({ length: 13 }, (_, i) => `R${i}`), 'SP', 'LR'];
const TXFE = 1 << 7, TXFF = 1 << 5, BUSY = 1 << 3, TXIC = 1 << 5;

class Rp2040CNode extends Rp2040Node {
  constructor(opts = {}) {
    super({ ...opts, runtime: 'c', files: [], network: false, pullUps: opts.pullUps ?? [] });
    // (its cycles at clk_sys, the program's own: its PLL's, the crystal's while SystemInit sets it up; never 0:
    // rp2040js's updateClkSys tells no listener of a stopped clock and keeps the last, where the board stops)
    this.mcu.addClockListener(hz => { this.cycleNs = 1e9 / hz; });
    // (its busy waits, #10395: while it is in one its registers are behind; whoever asks for its core, or gives it an
    // input or a byte, has it as its program's turns leave it)
    const { mcu } = this, { core } = mcu, wait = this.wait = new Rp2040Wait(this);
    this.core = core;
    this.parks = false;
    Object.defineProperty(mcu, 'core', { get() { wait.settle(); return core; } });
    for (const { u } of this.uarts) { const feed = u.feedByte.bind(u); u.feedByte = byte => { wait.settle(); feed(byte); }; }
  }

  setPin(name, value) { this.wait.settle(); super.setPin(name, value); }

  // (left in a wait only between the scheduler's windows, not by one who runs it instruction by instruction: run)
  advanceTo(t) {
    this.parks = true;
    try { return super.advanceTo(t); } finally { this.parks = false; }
  }

  // its .hex in the flash, checked as Program checks it (boot2 and its CRC, the flash's end)
  flashProgram(mcu, { program }) {
    // (its globals of up to 4 bytes and its debugger, its Build's ELF's: core/program-vars.js programDebug)
    this.vars = program?.vars ?? [];
    this.data = program?.debug?.data ?? [];
    this.dbg = new ArmCalls(program);
    this.onVar = this.onReg = this.hit = null;
    this.entered = false;   // (an exception taken, its handler's first instruction not run yet)
    if (this.finished) return;
    const r = rp2040HexUf2(program.name, this.program);
    if (r.error) { this.finished = 'error'; this.log.push({ kind: 'error', time: 0, text: r.error }); return; }
    loadUf2(r.uf2, mcu.flash);
  }

  prepareSetup() { this.setup = ''; }
  openConsole() { this.stage = 'run'; }   // (none: no USB serial port)

  // the program run to t: its busy waits passed (core/bench-sim-rp2040-wait.js), or, debugged or watched, every
  // instruction looked at
  run(t) {
    const end = t / 1000, { core, wait, mcu: { clock } } = this;
    if (this.finished || this.dbg.halted) return;
    if (!this.parks) wait.settle();
    if (this.onVar || this.onReg || this.dbg.active) { wait.settle(); this.runWatched(end); return; }
    if (wait.parked) {
      if (wait.to(end)) return;
      wait.settle();
    }
    while (clock.nanos < end) {
      if (core.waiting) this.sleep(end);
      else if (this.parks && core.cycles >= wait.next && wait.enter()) {
        if (wait.to(end)) return;
        wait.settle();
      } else {
        this.interrupted();
        this.step();
      }
    }
  }

  // asleep, to its next alarm or to `end`: whether an interrupt woke it, its handler entered in the tick
  sleep(end) {
    const { core, mcu: { clock } } = this, pc = core.registers[15];
    clock.tick(Math.min(clock.nextAlarm ? clock.nanosToNextAlarm : Infinity, end - clock.nanos));
    // (SysTick's too, for which rp2040js does not wake it)
    if (core.waiting && core.interruptsUpdated && core.checkForInterrupts()) core.waiting = false;
    return !core.waiting && core.registers[15] !== pc && (this.entered = true);
  }

  // an exception taken as executeInstruction would, just before its next instruction, so that its handler's first line
  // can stop too, and once an instruction only: whether it was
  interrupted() {
    const { core } = this;
    return !this.entered && core.interruptsUpdated && core.checkForInterrupts() && (this.entered = true);
  }

  // an instruction run, its cycles; its time then
  step() {
    const cycles = this.execute();
    this.mcu.clock.tick(cycles * this.cycleNs);
    return cycles;
  }
  execute() {
    const { core } = this, pending = this.entered && core.interruptsUpdated;
    if (pending) core.interruptsUpdated = false;
    this.entered = false;
    const cycles = core.executeInstruction();
    if (pending) core.interruptsUpdated = true;
    return cycles;
  }

  // debugged or watched, to `end` (ns): a breakpoint or a step's end before an instruction, never in a sleep; its call
  // stack (while it is debugged), its variables and its registers after each
  runWatched(end) {
    const { core, dbg, mcu: { clock } } = this, r = core.registers;
    const after = (pc, sp, handler) => { if (dbg.active) dbg.after(pc, sp, this.pc, r[14], handler); };
    while (clock.nanos < end) {
      const pc0 = this.pc, sp0 = r[13];
      if (core.waiting) {
        if (this.sleep(end)) after(pc0, sp0, true);
      } else {
        if (this.interrupted()) after(pc0, sp0, true);
        const pc = this.pc, where = dbg.active ? dbg.check(pc) : null;
        if (where) { dbg.halted = true; this.hit = { pc, t: this.time, ...where }; return; }
        const sp = r[13], cycles = this.execute();
        if (this.pc !== pc) after(pc, sp, false);
        clock.tick(cycles * this.cycleNs);
      }
      if (this.onVar) this.vars.forEach((v, i) => { const x = this.varValue(v); if (x !== this.varLast[i]) { this.varLast[i] = x; this.onVar(v.name, this.time, x); } });
      if (this.onReg) this.regsNow().forEach((x, i) => { if (x !== this.regLast[i]) { this.regLast[i] = x; this.onReg?.(REG_NAMES[i] ?? 'xPSR', this.time, x); } });
    }
  }

  // the address of its next instruction (a handler's from its vector has its Thumb bit)
  get pc() { return (this.mcu.core.registers[15] & ~1) >>> 0; }

  // a variable's value now: its bytes in the SRAM, little-endian
  varValue(v) { let x = 0; for (let k = v.size - 1; k >= 0; k--) x = x * 256 + this.mcu.sram[v.addr - SRAM_BASE + k]; return x; }

  /** Its variables' changes from now on (a Simulate run's waves): `on(name, t, value)` each, from its value now. */
  watchVars(on) {
    this.varLast = this.vars.map(v => this.varValue(v));
    this.vars.forEach((v, i) => on(v.name, this.now, this.varLast[i]));
    if (this.vars.length) this.onVar = on;
  }

  regsNow() { const c = this.mcu.core; return [...c.registers.subarray(0, 15), c.xPSR >>> 0]; }

  /** Its registers in a Simulate run's waves: [name, width] each (its PC left out: it changes at every instruction). */
  regNames() { return [...REG_NAMES, 'xPSR'].map(n => [n, 32]); }

  /** Its registers' changes from now on: `on(name, t, value)` each, from its value now; none (null): no more. */
  watchRegs(on) {
    this.onReg = on;
    if (!on) return;
    this.regLast = this.regsNow();
    this.regNames().forEach(([n], i) => on(n, this.now, this.regLast[i]));
  }

  /** Its registers now: R0..R12, SP, LR, PC, xPSR. */
  registers() { const v = this.regsNow(); return { ...Object.fromEntries(REG_NAMES.map((n, i) => [n, v[i]])), PC: this.pc, xPSR: v[15] }; }

  // (the scheduler's, core/bench-sim.js, as an STM32's: the stop since the last call; on, a step; Pause; whether it can be
  // debugged, its ELF's lines read, and whether it is; its call stack and its SRAM's rows)
  takeBreak() { const h = this.hit; this.hit = null; return h; }
  resume(o = {}) { return this.dbg.resume(o, this.pc); }
  pause() { this.dbg.pause(); }
  debuggable() { return !this.finished && this.dbg.lineOf.size > 0; }
  debugging() { return this.dbg.breaks.size > 0 || !!this.dbg.mode; }
  debugState() {
    const { sram, core } = this.mcu;
    return { stack: this.dbg.stack(this.pc), memory: memoryRows(a => sram[a - SRAM_BASE], { labels: this.data, sp: core.registers[13] - 1, down: true, start: SRAM_BASE, end: SRAM_BASE + sram.length - 1 }) };
  }

  // the bytes in a UART's TX FIFO now (`ends`: when each byte leaves the pin; the one leaving is in the shift register)
  txCount(s) {
    while (s.ends?.length && s.ends[0] <= this.time) s.ends.shift();
    return Math.max(0, (s.ends?.length ?? 0) - 1);
  }

  transmit(s, byte) {
    // (a byte written with the FIFO full is lost, as on the board: said once)
    if (this.txCount(s) >= (s.u.fifosEnabled ? 32 : 1)) {
      if (!s.lost) this.log.push({ kind: 'warning', time: this.time, text: `UART${s.k} TX: a byte written with its FIFO full, lost (wait while UART_FR_TXFF is set)` });
      s.lost = true;
      return;
    }
    super.transmit(s, byte);
    (s.ends ??= []).push(s.tx.end);
  }

  // a UART's TX FIFO in its flags (UARTFR) and its interrupt: raised while the FIFO is at its trigger level or below
  // (half of it, UARTIFLS at its reset; empty without FIFOs), as the PL011's
  edgeTxInterrupt(u) {
    const of = () => this.uarts.find(x => x.u === u), level = () => (u.fifosEnabled ? 16 : 0);
    const alarm = this.mcu.clock.createAlarm(() => raise());
    const raise = () => {
      const s = of(), n = this.txCount(s) - level();
      if (n <= 0) u.interruptStatus |= TXIC;
      else {
        u.interruptStatus &= ~TXIC;
        alarm.schedule(Math.max(1, (s.ends[n - 1] - this.time) / 1000));
      }
      u.checkInterrupts();
    };
    u.checkInterrupts = function () { this.rp2040.setInterrupt(this.irq, !!(this.interruptStatus & this.interruptMask)); };
    const write = u.writeUint32.bind(u), read = u.readUint32.bind(u);
    u.writeUint32 = (offset, value) => {
      write(offset, value);
      if (offset === UARTDR || (offset === UARTIMSC && value & TXIC)) raise();
      if (offset === UARTCR) for (const p of this.pins) this.pinChanged(p);   // (on: its TX pin idle high)
    };
    u.readUint32 = (offset) => {
      if (offset !== UARTFR) return read(offset);
      const s = of(), n = this.txCount(s);
      return (read(offset) & ~TXFE) | (n ? 0 : TXFE) | (n >= (u.fifosEnabled ? 32 : 1) ? TXFF : 0) | (s.ends?.length ? BUSY : 0);
    };
  }
}

/** What rp2040js models of a C program and what it does not (the node contract's fidelity notes, #5499). */
export const RP2040_C_FIDELITY = [
  { kind: 'models', text: 'the RP2040\'s core 0, instruction by instruction from boot2 at the clocks the program sets (125 MHz by Silinx\'s SystemInit), with its bootrom: GPIO, PWM, PIO, DMA, timers, UARTs with their TX FIFOs, SPI and I²C masters, ADC' },
  { kind: 'approximates', text: 'a UART\'s pins as its frames\' bits at the program\'s baud; the flash with no wait states; SysTick on clk_sys whatever its CLKSOURCE (the board\'s reference is the watchdog\'s 1 µs tick); an ADC input at its circuit\'s voltage, else its pin\'s level, 0 V or 3.3 V' },
  { kind: 'omits', text: 'the USB port, the Pico W\'s wireless chip (its Wi-Fi and its LED), the second core, SPI\'s and I²C\'s peripheral modes (rp2040js: masters only), I²C\'s clock stretching, a bus fault\'s HardFault, a clk_sys the program stops (its last frequency is kept; the board stops)' },
];

/** A Pico's C program behind the node contract (core/bench-contract.js): `opts` { board, program: { name, data } (its
 *  .hex), pullUps }, its pins at 3.3 V; its state its inputs, replayed on a new engine. */
export const rp2040CContract = (opts) => new ContractNode({ make: () => new Rp2040CNode(opts), volts: mcuBoard(opts.board ?? 'pico')?.vio ?? null, fidelity: RP2040_C_FIDELITY });
