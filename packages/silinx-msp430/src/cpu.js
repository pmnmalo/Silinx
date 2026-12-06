// silinx-msp430 - the CPU (#6648): the MSP430's (the G2553's, SLAU144 chapter 3) and the MSP430X's CPUXv2 (the
// FR2433's, SLAU445 chapter 4), one class, the device's description saying which: R0-R15 (PC, SP, SR, the constant
// generator R3), the instruction cycle (exec.js, exec-x.js), the interrupts' acceptance and RETI, the low-power modes,
// the resets.
//
// Its shape is the PIC24's (silinx-pic24): new Msp430(device), cpu.load(bytes), cpu.step() runs one instruction (or
// accepts an interrupt, or sleeps to the next clock event) and returns its MCLK cycles, cpu.cycles counts them;
// cpu.bus is the memory and the peripherals' registers (bus.js), cpu.addInterrupt(source) a peripheral's interrupt,
// cpu.addClockEvent(fn, cycles) its timing; the peripherals (peripherals.js): cpu.clocks, cpu.sfr, cpu.wdt, cpu.ports,
// cpu.timers, cpu.uarts.
//
//   source: { vector, pending() -> bool, accept?() }   (accept: a single-source flag cleared on its acceptance)

import { C, GIE, CPUOFF, OSCOFF, SCG0, SCG1, SR_MASK, RESET_VECTOR, deviceByName } from './devices.js';
import { Bus } from './bus.js';
import { PC, SP, SR } from './operands.js';
import { execFormat1, execFormat2, execJump } from './exec.js';
import { execAddress, execCalla, execPushPopM } from './exec-x.js';
import { attachSystem } from './system.js';
import { attachPeripherals, resetPeripherals } from './peripherals.js';
import { INTERRUPT_CYCLES, RESET_CYCLES } from './cycles.js';

const hex = (v, n = 4) => v.toString(16).toUpperCase().padStart(n, '0');

export class Msp430 {
  /** device: a description of devices.js or its name; crystal: whether a 32768 Hz crystal is on the G2553's XIN and XOUT
   *  (its LFXT1; false: ACLK from LFXT1 stopped, LFXT1OF set, clocks.js). */
  constructor(device = 'MSP430G2553', { log, crystal = true } = {}) {
    this.device = typeof device === 'string' ? deviceByName(device) : device;
    this.x = this.device.x;
    this.kind = this.x ? 'MSP430X' : 'MSP430';
    this.amask = this.x ? 0xfffff : 0xffff;
    this.log = log ?? [];
    this.crystal = crystal;
    this.tookInterrupt = false;   // (whether the last step took an interrupt: a debugger's call stack)
    this.bus = new Bus(this.device, { log: this.log });
    this.r = new Uint32Array(16);
    this.cycles = 0;
    this.instructions = 0;
    this.interrupts = [];
    this.clockEvents = [];
    this.eventAt = null;          // (the cycle the clock event running was due at)
    this.holdInterrupts = null;   // () → true while no interrupt may be taken (flash.js)
    this.onReset = null;          // (cause) after a reset
    this.resetCause = null;
    this.pendingReset = null;     // a PUC asked during an instruction (a wrong password), done after it
    this.lastPc = 0;
    attachSystem(this);
    attachPeripherals(this);
    this.reset('power-on');
  }

  /** A program's bytes written to the memory ([[address, byte], …] or a Map: parseHex's, parseTiTxt's), then a
   *  power-on reset. */
  load(bytes) {
    this.bus.erase();
    this.bus.load(bytes);
    this.reset('power-on');
  }

  /**
   * A reset: power-on (a BOR: the RAM cleared too) or a PUC (a wrong password, the PC out of range…): the registers
   * attached to the bus to their reset values, SR 0, PC from the reset vector. The G2553 goes into LPM4 when its
   * reset vector is erased (0xFFFF).
   */
  reset(cause = 'power-on') {
    if (cause === 'power-on') {
      for (const r of this.device.regions) if (r.kind === 'ram') this.bus.mem.fill(0, r.start, r.end + 1);
      this.r.fill(0);
    }
    resetPeripherals(this, cause === 'power-on');
    this.resetCause = cause;
    this.pendingReset = null;
    this.canInterrupt = true;
    this.r[SR] = 0;
    const v = this.bus.read16(RESET_VECTOR);
    if (v === 0xffff && this.device.erasedResetVectorLpm4) {
      this.r[PC] = 0xfffe;
      this.r[SR] = CPUOFF | OSCOFF | SCG0 | SCG1;
    } else this.r[PC] = v & 0xfffe;
    this.clocks.checkStops();   // (the SR's low-power bits after the reset: the G2553's LPM4 stops its clocks)
    if (cause !== 'power-on') this.log.push(`reset: ${cause}`);
    this.onReset?.(cause);
  }

  /** A PUC at the end of the current instruction (a peripheral's: a wrong password). */
  requestReset(cause) {
    this.pendingReset ??= cause;
  }

  fetch() {
    const w = this.bus.read16(this.r[PC]);
    this.r[PC] = (this.r[PC] + 2) & this.amask;
    return w;
  }

  push16(v) {
    this.r[SP] = (this.r[SP] - 2) & this.amask;
    this.bus.write16(this.r[SP], v);
  }

  pop16() {
    const v = this.bus.read16(this.r[SP]);
    this.r[SP] = (this.r[SP] + 2) & this.amask;
    return v;
  }

  /** A 20-bit word pushed (SP - 4: its low word at SP, bits 19:16 above it) and popped. */
  push20(v) {
    this.r[SP] = (this.r[SP] - 4) & this.amask;
    this.bus.write20(this.r[SP], v);
  }

  pop20() {
    const v = this.bus.read20(this.r[SP]);
    this.r[SP] = (this.r[SP] + 4) & this.amask;
    return v;
  }

  /** An illegal instruction: a PUC (the G2553's "PC out of range" and the FR2433's are both resets). */
  illegal(op) {
    this.requestReset(`an illegal instruction 0x${hex(op)} at 0x${hex(this.lastPc, this.x ? 5 : 4)}`);
    return 1;
  }

  addInterrupt(source) {
    this.interrupts.push(source);
    return source;
  }

  /** fn() after cycles MCLK cycles; returns the event, for clearClockEvent. */
  addClockEvent(fn, cycles) {
    const ev = { at: this.cycles + Math.max(0, cycles), fn };
    let i = this.clockEvents.length;
    while (i > 0 && this.clockEvents[i - 1].at > ev.at) i--;
    this.clockEvents.splice(i, 0, ev);
    return ev;
  }

  clearClockEvent(ev) {
    const i = this.clockEvents.indexOf(ev);
    if (i >= 0) this.clockEvents.splice(i, 1);
  }

  // (eventAt: the cycle the event running was due at, its pins' changes stamped with it: node.js, #7360)
  runClockEvents() {
    while (this.clockEvents.length && this.clockEvents[0].at <= this.cycles) {
      const ev = this.clockEvents.shift();
      this.eventAt = ev.at;
      ev.fn();
      this.eventAt = null;
    }
  }

  /** Whether the CPU is off (CPUOFF: LPM0 to LPM4) waiting for an interrupt. */
  get sleeping() {
    return !!(this.r[SR] & CPUOFF);
  }

  /** The interrupt accepted now, if one is pending (the highest vector first; a maskable one when GIE is set):
   *  its cycles, else 0. */
  acceptInterrupt() {
    // (none while the G2553's flash is written or erased: SLAU144 §7.3.4)
    if (this.holdInterrupts?.()) return 0;
    const gie = this.r[SR] & GIE;
    let best = null;
    for (const s of this.interrupts) {
      if ((gie || this.device.nmiVectors.includes(s.vector)) && s.pending() && (!best || s.vector > best.vector)) best = s;
    }
    if (!best) return 0;
    const pc = this.r[PC], sr = this.r[SR];
    this.push16(pc & 0xffff);
    this.push16(this.x ? ((pc >> 4) & 0xf000) | (sr & 0x0fff) : sr);
    this.r[SR] &= this.device.srKeptOnInterrupt;
    best.accept?.();
    this.r[PC] = this.bus.read16(best.vector) & 0xfffe;
    return INTERRUPT_CYCLES;
  }

  /**
   * One step: an interrupt accepted, or one instruction executed (its extension word with it), or, while the CPU is
   * off, the time to the next clock event slept (to `limit`, the cycle count, at most). Its cycles (0: off with nothing
   * to wake it). An instruction that
   * sets GIE (EINT) lets the next one run before an interrupt is accepted (SLAU445 §1.3.4's note).
   */
  step(limit = Infinity) {
    // (the CPU off: no next instruction to wait for, the interrupt at once)
    let c = this.canInterrupt || this.r[SR] & CPUOFF ? this.acceptInterrupt() : 0;
    this.tookInterrupt = c > 0;
    this.canInterrupt = true;
    if (!c && this.r[SR] & CPUOFF) {
      if (!this.clockEvents.length) return 0;
      // (asleep to its next clock event, or to the limit: an input from outside may come before that event)
      c = Math.max(0, Math.min(this.clockEvents[0].at, limit) - this.cycles);
      this.cycles += c;
      this.runClockEvents();
      this.afterStep();
      return c;
    }
    if (!c) {
      const gie = this.r[SR] & GIE;
      c = this.execute();
      this.instructions++;
      if (!gie && this.r[SR] & GIE) this.canInterrupt = false;
    }
    this.cycles += c;
    this.runClockEvents();
    this.afterStep();
    return c;
  }

  // a step's end: the SR's clock bits checked (the low-power modes stop clocks), a PUC asked during it done
  afterStep() {
    this.clocks.checkStops();
    if (this.pendingReset) {
      this.cycles += RESET_CYCLES;
      this.reset(this.pendingReset);
    }
  }

  /** Steps until cycles more MCLK cycles have passed, or until the CPU is off with nothing to wake it. */
  run(cycles) {
    const end = this.cycles + cycles;
    while (this.cycles < end) if (this.step(end) === 0 && this.sleeping) break;
    return this.cycles;
  }

  /** One instruction: its cycles. A fetch outside the memory that holds code (the registers, vacant memory) is a PUC. */
  execute() {
    const pc = this.lastPc = this.r[PC];
    const region = this.bus.regionAt(pc);
    if (!region || region.kind.startsWith('periph') || region.kind === 'sfr') {
      this.requestReset(`the PC out of range, 0x${hex(pc, this.x ? 5 : 4)}`);
      return 1;
    }
    let op = this.fetch(), ext = null;
    if ((op & 0xf800) === 0x1800) {
      if (!this.x) return this.illegal(op);
      ext = op;
      op = this.fetch();
      if (op < 0x1000 || (op >= 0x1300 && op < 0x4000)) return this.illegal(op);
    }
    if (op >= 0x4000) return execFormat1(this, op, ext);
    if (op >= 0x2000) return execJump(this, op);
    if (op >= 0x1000) {
      if (op < 0x1300 || op === 0x1300) return execFormat2(this, op, ext);
      if (!this.x) return this.illegal(op);
      if (op < 0x1400) return execCalla(this, op);
      return execPushPopM(this, op);
    }
    if (!this.x) return this.illegal(op);
    return execAddress(this, op);
  }

  // the registers by name, for a debugger's view and the tests
  get pc() { return this.r[PC]; }
  get sp() { return this.r[SP]; }
  get sr() { return this.r[SR] & SR_MASK; }
  get carry() { return this.r[SR] & C; }
}
