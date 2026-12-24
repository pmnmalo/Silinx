// silinx-pic24 - the mid-range PIC's core (#5506), any chip's of device.js: its register file (the banks, indirect
// addressing), its program counter and 8-level stack, the instruction cycle, the interrupts, Sleep and the resets.
// The instructions are in exec.js. The reference is the PIC16F87XA's data sheet (DS39582C).
//
// Its shape is the PIC24's (../cpu.js): step() runs one instruction (or an interrupt's entry), cycles counts the
// instruction cycles (Fosc / 4), readHooks[addr] / writeHooks[addr] are a peripheral's registers, by their first
// address (device.js), addClockEvent(fn, cycles) its timing, setFlag(addr, bits) its interrupt request.
//
//   readHooks[addr]() -> value            a register read; undefined: the stored value
//   writeHooks[addr](value, old) -> true when the hook took the write (else its writable bits are stored)

import {
  ERASED, VECTOR, NOWHERE, PIC16F877A, REG, Z, DC, C, PD, TO, RP, IRP, GIE, PEIE, INTCON_FLAGS, BOR,
} from './device.js';
import { readConfig } from './config.js';
import { execute } from './exec.js';

const { INTCON, PIR1, PIR2, PIE1, PIE2, STATUS, PCL, PCLATH, FSR, PCON } = REG;
const INTERRUPT_REGS = new Set([INTCON, PIR1, PIR2, PIE1, PIE2]);
/** An interrupt's latency (section 14.11: 3 or 4 cycles): from its flag to the instruction at the vector. */
const LATENCY = 3;
/** The start-up after Sleep of a crystal's oscillator: 1024 Tosc (table 14-3), in instruction cycles. (The PIC16F62XA's
 *  internal oscillator: mcu.js.) */
const CALIBRATION = 0x3480;   // (RETLW 0x80)
const START_UP = 256, CRYSTAL = new Set(['LP', 'XT', 'HS']);
const hex = (v, n = 4) => v.toString(16).toUpperCase().padStart(n, '0');

export class Pic16Cpu {
  /** program: the program memory's words (14 bits each) from 0, erased past it; config: the configuration word,
   *  config2 the PIC16F88's second one. */
  constructor(program = [], { config = ERASED, config2 = ERASED, device = PIC16F877A, log = null } = {}) {
    this.device = device;
    this.pcMask = device.flashWords - 1;   // (an address past the program memory wraps around it)
    this.prog = new Uint16Array(device.flashWords).fill(ERASED);
    for (let i = 0; i < Math.min(program.length, device.flashWords); i++) this.prog[i] = program[i] & 0x3fff;
    // (the factory's calibration word, where the program has none: OSCCAL's centre, DS41190G section 9.2.5)
    if (device.calibrated && this.prog[device.flashWords - 1] === ERASED) this.prog[device.flashWords - 1] = CALIBRATION;
    this.config = readConfig(config, device, config2);
    this.mem = new Uint8Array(0x200);   // (by each register's first address)
    this.w = 0;
    this.result = 0;                    // (an addition's or a rotation's flags, exec.js)
    this.stack = new Uint16Array(8);
    this.sp = 0;
    this.depth = 0;                     // the return addresses held, 8 at most (the device has no such flag)
    this.readHooks = Object.create(null);
    this.writeHooks = Object.create(null);
    this.onReset = null;    // (cause) after a reset
    this.onClrwdt = null;   // the watchdog cleared (CLRWDT, SLEEP)
    this.onSleep = null;
    this.onWake = null;
    /** The cycles from the wake-up from Sleep to the next instruction: its oscillator's start-up. */
    this.startUp = () => (CRYSTAL.has(this.config.oscillator) ? START_UP : 0);
    this.cycles = 0;
    this.clockEvents = [];
    this.eventAt = null;
    this.executing = false;
    this.log = log ?? [];
    this.said = new Set();
    this.sleeping = false;
    this.reset('power-on');
  }

  say(kind, text, once = null) {
    if (once != null) { if (this.said.has(once)) return; this.said.add(once); }
    this.log.push({ kind, cycle: this.cycles, pc: this.pc, text });
  }

  /** A reset: 'power-on', 'brown-out', 'MCLR' or 'watchdog' (tables 14-4 to 14-6). */
  reset(cause = 'power-on') {
    const m = this.mem, { sfrs, por, kept } = this.device, cold = cause === 'power-on' || cause === 'brown-out';
    const status = m[STATUS], pcon = m[PCON];
    if (cause === 'power-on') { m.fill(0); this.w = 0; this.stack.fill(0); this.sp = 0; this.depth = 0; }
    for (const a of sfrs) { const keep = cold ? 0 : kept[a]; m[a] = (m[a] & keep) | (por[a] & ~keep); }
    // STATUS: the bank bits 0, the result's kept but a power-on's, TO and PD the cause's; PCON: BOR 0 by a brown-out
    if (cause !== 'power-on') {
      const why = { 'brown-out': TO | PD, watchdog: PD, MCLR: this.sleeping ? TO : status & (TO | PD) }[cause];
      m[STATUS] = (status & (Z | DC | C)) | why;
      const left = (pcon & kept[PCON]) | (por[PCON] & ~kept[PCON]);
      m[PCON] = cause === 'brown-out' ? left & ~BOR : left;
    }
    this.pc = 0;
    this.sleeping = false;
    this.irqSince = null;
    this.irqDirty = true;
    this.onReset?.(cause);
  }

  // ---- the register file
  /** What a file register operand (7 bits) names, by the bank bits, or through FSR when it is INDF: its first address,
   *  or NOWHERE (section 2.5, figure 2-6). */
  ea(f) {
    const status = this.mem[STATUS];
    if (f !== 0) return this.device.map[((status & RP) << 2) | f];
    return this.device.map[((status & IRP) << 1) | this.mem[FSR]];
  }

  rd(a) {
    if (a === NOWHERE) return 0;
    if (a === PCL) return this.npc & 0xff;
    const v = this.readHooks[a]?.();
    return v === undefined ? this.mem[a] : v & 0xff;
  }

  /** A register written. setsFlags: by an instruction that affects Z, DC or C, whose own result those bits of STATUS
   *  take instead of the value written (register 2-1). */
  wr(a, v, setsFlags = false) {
    if (a === NOWHERE) return;
    const old = this.mem[a];
    if (a === PCL) { this.jump(((this.mem[PCLATH] & 0x1f) << 8) | v); return; }
    if (this.writeHooks[a]?.(v, old)) return;
    let bits = this.device.writable[a];
    if (a === STATUS && setsFlags) bits &= ~(Z | DC | C);
    this.mem[a] = (v & bits) | (old & ~bits);
    if (INTERRUPT_REGS.has(a)) this.irqDirty = true;
  }

  get carry() { return this.mem[STATUS] & C; }
  flags(mask, value) { this.mem[STATUS] = (this.mem[STATUS] & ~mask) | value; }

  // ---- the program counter and the stack (sections 2.3, 2.4)
  /** The next instruction elsewhere: a second cycle. */
  jump(pc) { this.npc = pc & this.pcMask; this.cyc = 2; }
  /** CALL's and GOTO's 11 bits with PCLATH<4:3>. */
  page(k) { return ((this.mem[PCLATH] & 0x18) << 8) | k; }
  skip() { if (this.cyc === 1) this.jump(this.npc + 1); }

  push(pc) {
    if (this.depth === 8) this.say('warning', `PC 0x${hex(this.pc)}: a ninth return address on the 8-level stack: the oldest one is overwritten`, 'stack-over');
    else this.depth++;
    this.stack[this.sp] = pc;
    this.sp = (this.sp + 1) & 7;
  }
  pop() {
    if (this.depth === 0) this.say('warning', `PC 0x${hex(this.pc)}: a return with no return address on the stack`, 'stack-under');
    else this.depth--;
    this.sp = (this.sp - 1) & 7;
    return this.stack[this.sp];
  }

  // ---- the interrupts (section 14.11, figure 14-10)
  /** An interrupt with its flag and its enable bits set, whatever GIE is: it wakes the device from Sleep. */
  get requested() {
    const m = this.mem, i = m[INTCON];
    if ((i >> 3) & i & INTCON_FLAGS) return true;
    return (i & PEIE) !== 0 && ((m[PIR1] & m[PIE1]) | (m[PIR2] & m[PIE2])) !== 0;
  }

  /** A peripheral's flag bits set in INTCON, PIR1 or PIR2 (or cleared), at its clock event's time. */
  setFlag(a, bits, on = true) {
    this.mem[a] = on ? this.mem[a] | bits : this.mem[a] & ~bits;
    this.updateInterrupt(this.now);
  }

  // since when the CPU has had an interrupt to serve (its latency counts from there), null: none
  updateInterrupt(at) {
    this.irqDirty = false;
    if (this.mem[INTCON] & GIE && this.requested) this.irqSince ??= at;
    else this.irqSince = null;
  }

  enterInterrupt() {
    this.push(this.pc);
    this.mem[INTCON] &= ~GIE;
    this.pc = VECTOR;
    // (after a two-cycle instruction its second cycle was one of the latency's)
    this.cycles += Math.max(1, this.irqSince + LATENCY - this.cycles);
    this.irqSince = null;
  }

  // ---- the watchdog and Sleep (sections 14.13, 14.14)
  clearWatchdog() {
    this.onClrwdt?.();
    this.flags(TO | PD, TO | PD);
  }

  sleep() {
    if (this.requested) return;   // (completed as a NOP)
    this.onClrwdt?.();
    this.flags(TO | PD, TO);
    this.sleeping = true;
    this.onSleep?.();
  }

  wake() {
    this.sleeping = false;
    this.cycles += this.startUp();
    if (this.eventAt !== null) this.eventAt = this.cycles;   // (woken by the watchdog's: what follows is after it)
    if (this.irqSince !== null) this.irqSince = this.cycles;
    this.onWake?.();
  }

  /** The watchdog's time-out: a reset, or the wake-up from Sleep (table 14-4). */
  watchdog() {
    if (!this.sleeping) { this.reset('watchdog'); return; }
    this.flags(TO, 0);
    this.wake();
  }

  // ---- time
  /** When what happens now does, in cycles: a clock event at its own time, a register's write at its instruction's
   *  (first) cycle's end. */
  get now() { return this.eventAt ?? this.cycles + (this.executing ? 1 : 0); }

  addClockEvent(fn, cycles) {
    const at = (this.eventAt ?? this.cycles) + Math.max(0, Math.round(cycles));
    let i = this.clockEvents.length;
    while (i && this.clockEvents[i - 1].at > at) i--;
    this.clockEvents.splice(i, 0, { at, fn });
    return fn;
  }
  clearClockEvent(fn) {
    const i = this.clockEvents.findIndex((e) => e.fn === fn);
    if (i < 0) return false;
    this.clockEvents.splice(i, 1);
    return true;
  }
  tick() {
    const q = this.clockEvents;
    while (q.length && q[0].at <= this.cycles) {
      const { at, fn } = q.shift();
      this.eventAt = at;
      try { fn(); } finally { this.eventAt = null; }
    }
  }

  /** One instruction (or an interrupt's entry, or the time asleep to the next clock event): its cycles. */
  step() {
    const c0 = this.cycles;
    if (this.irqDirty) this.updateInterrupt(c0);
    if (this.sleeping) {
      if (this.requested) this.wake();
      else this.cycles = Math.max(c0 + 1, this.clockEvents[0]?.at ?? 0);
    } else if (this.irqSince !== null && c0 > this.irqSince) this.enterInterrupt();
    else {
      const op = this.prog[this.pc];
      if (op === ERASED) this.say('warning', `PC 0x${hex(this.pc)}: the program runs into erased program memory`, 'erased');
      this.npc = (this.pc + 1) & this.pcMask;
      this.cyc = 1;
      this.executing = true;
      try { execute(this, op); } finally { this.executing = false; }
      this.pc = this.npc;
      this.cycles += this.cyc;
      if (this.irqDirty) this.updateInterrupt(this.cycles);
    }
    this.tick();
    return this.cycles - c0;
  }

  /** Runs `cycles` instruction cycles (the last instruction may end past them): the cycles run. */
  run(cycles) {
    const c0 = this.cycles, end = c0 + cycles;
    while (this.cycles < end) this.step();
    return this.cycles - c0;
  }

  /** The state, to restore later: the memories and the registers, not the hooks nor the clock events. */
  save() {
    const { w, sp, depth, pc, cycles, sleeping, irqSince, irqDirty } = this;
    return { mem: this.mem.slice(), prog: this.prog.slice(), stack: this.stack.slice(), w, sp, depth, pc, cycles, sleeping, irqSince, irqDirty };
  }
  restore({ mem, prog, stack, ...rest }) {
    this.mem.set(mem);
    this.prog.set(prog);
    this.stack.set(stack);
    Object.assign(this, rest);
  }
}
