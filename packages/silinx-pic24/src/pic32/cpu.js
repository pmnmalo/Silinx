// silinx-pic24 - the PIC32MX's core (#5506), a MIPS32 release 2 core (the M4K): its registers and shadow set, its program
// counter with the branches' delay slots, the fixed mapping of the addresses, the exceptions and the interrupts, WAIT, and
// the run. The instructions are in exec.js, MIPS16e's in exec16.js, coprocessor 0's registers in cp0.js.
//
// Its shape is the PIC16's (../pic16/cpu.js): step() runs one instruction (or an interrupt's entry, or a stretch of WAIT),
// cycles counts the core's clocks, addClockEvent(fn, cycles) is a peripheral's timing. The interrupt controller asks by
// request(level, vector, set); the core's own timer and software interrupts go to it by onTimer and onSoftware.

import { Cp0, IE, EXL, ERL, UM, IPL, BEV, CU0, EXC, RIPL, IV, CE, BD, VS, DM, DBD, IEXI, DBP, DEBUG, NMI, SR } from './cp0.js';
import { BusError } from './bus.js';
import { RESET_VECTOR } from './device.js';
import { exec } from './exec.js';
import { exec16 } from './exec16.js';

/** The exceptions' codes (Cause's ExcCode). */
const INT = 0, ADEL = 4, ADES = 5, IBE = 6, DBE = 7;
export const SYS = 8, BP = 9, RI = 10, CPU = 11, OV = 12, TR = 13;
const hex = (v, n = 8) => (v >>> 0).toString(16).toUpperCase().padStart(n, '0');

/** An exception of the instruction that runs: its code; address: BadVAddr's; unit: the coprocessor's; text: what was wrong,
 *  said (null: the program asked for it). */
export class Trap extends Error {
  constructor(code, text = null, { address = null, unit = 0 } = {}) {
    super(text ?? `exception ${code}`);
    Object.assign(this, { code, text, address, unit });
  }
}

export class Pic32Cpu {
  /** bus: the memory by physical address (bus.js); debug: a debugger attached (SDBBP stops the run); pc: the reset's. */
  constructor(bus, { shadowSets = 1, debug = false, log = null, pc = RESET_VECTOR } = {}) {
    this.bus = bus;
    this.debugger = debug;
    this.resetPc = pc;
    this.sets = Array.from({ length: shadowSets + 1 }, () => new Int32Array(32));
    this.r = this.sets[0];
    this.cycles = 0;
    this.clockEvents = [];
    this.eventAt = null;
    this.onTimer = null;      // (on) the core's timer's interrupt request
    this.onWait = null;       // (on) WAIT begins, and ends
    this.onSoftware = null;   // (bits) the two software interrupts' requests
    this.log = log ?? [];
    this.said = new Set();
    this.cp0 = new Cp0(this, { shadowSets });
    this.reset();
  }

  say(kind, text, once = null) {
    if (once != null) { if (this.said.has(once)) return; this.said.add(once); }
    this.log.push({ kind, cycle: this.cycles, pc: this.pc, text });
  }

  /** A reset: the boot vectors, the error level, the first register set. (The registers, undefined, are left.) */
  reset() {
    this.cp0.reset();
    this.r = this.sets[0];
    this.r[0] = 0;
    this.hi = 0; this.lo = 0;
    this.mduReady = this.cycles;  // when the multiply / divide unit's result is
    this.linked = false;          // LL's bit
    this.pc = this.resetPc >>> 0;
    this.isa = 0;                 // 0 MIPS32, 1 MIPS16e
    this.slot = false;            // the instruction at pc is in a delay slot: slotPc, slotIsa the jump's target
    this.slotPc = 0; this.slotIsa = 0; this.branchPc = 0;
    this.sleeping = false;
    this.halted = null;           // { reason, pc }: SDBBP with a debugger
    this.stuck = null;            // { reason, pc }: a handler that raises an exception at its first instruction
    this.irqLevel = 0; this.irqVector = 0; this.irqSet = 0;
  }

  // ---- the memory
  get kernel() { return !(this.cp0.status & UM) || (this.cp0.status & (EXL | ERL)) !== 0 || (this.cp0.debug & DM) !== 0; }

  /** A virtual address's physical one, by the fixed mapping: kseg0 and kseg1 the low 512 MB, kuseg 1 GB up (its low
   *  512 MB themselves at the error level), the rest itself. */
  translate(a, store = false) {
    if (a < 0x80000000) return this.cp0.status & ERL && a < 0x20000000 ? a : a + 0x40000000;
    if (!this.kernel) throw new Trap(store ? ADES : ADEL, `address 0x${hex(a)} used in user mode`, { address: a });
    return a < 0xc0000000 ? a & 0x1fffffff : a;
  }

  /** `size` bytes loaded, unsigned. */
  load(address, size) {
    const a = address >>> 0;
    if (a & (size - 1)) throw new Trap(ADEL, `misaligned load of ${size} bytes at 0x${hex(a)}`, { address: a });
    const p = this.translate(a);
    try { return this.bus.read(p, size); } catch (e) { return this.busError(e, DBE); }
  }
  store(address, size, value) {
    const a = address >>> 0;
    if (a & (size - 1)) throw new Trap(ADES, `misaligned store of ${size} bytes at 0x${hex(a)}`, { address: a });
    const p = this.translate(a, true);
    try { this.bus.write(p, size, value); } catch (e) { this.busError(e, DBE); }
  }
  /** `size` bytes of the program. */
  fetch(address, size) {
    if (address & (size - 1)) throw new Trap(ADEL, `misaligned instruction address 0x${hex(address)}`, { address });
    const p = this.translate(address);
    try { return this.bus.read(p, size); } catch (e) { return this.busError(e, IBE); }
  }

  /** An access the bus refuses: its exception; with BMXCON's enable for it off, at an address with nothing there, none, and 0
   *  read (what the device reads the manual does not say): said once at each place for the data, once in all for the
   *  instructions, as the program goes on through the empty words. */
  busError(e, code) {
    if (!(e instanceof BusError)) throw e;
    if (!e.empty || this.bus.raises(code === IBE)) throw new Trap(code, e.message);
    this.say('warning', `no exception, as BMXCON's ${code === IBE ? 'BMXERRIS' : 'BMXERRDS'} is 0: ${e.message}`, code === IBE ? 'bus-fetch' : `bus-${this.pc}`);
    return 0;
  }

  // ---- the program counter: an instruction's own calls
  /** A jump whose delay slot, the next instruction, runs first. */
  branch(target, isa = this.isa) {
    if (this.slot) this.say('warning', 'a branch or jump in the delay slot of another: what the device does is not defined', `slot-${this.pc}`);
    this.pending = true;
    this.toPc = target >>> 0; this.toIsa = isa;
  }
  /** One with no delay slot. */
  jumpNow(target, isa = this.isa) { this.npc = target >>> 0; this.nextIsa = isa; }
  /** To a register's address: its bit 0 the instruction set. */
  jumpTo(v, now = false) { if (now) this.jumpNow(v & ~1, v & 1); else this.branch(v & ~1, v & 1); }

  // ---- the multiply / divide unit
  /** Its result ready `cycles` after this instruction: the next that uses the unit waits for it. */
  mdu(cycles) { this.mduWait(); this.mduReady = this.cycles + this.cyc + cycles - 1; }
  mduWait() { this.cyc += Math.max(0, this.mduReady - this.cycles - this.cyc + 1); }

  // ---- the exceptions
  useSet(n) { this.cp0.css = n; this.r = this.sets[n]; }

  /** The entry of the exception `code`, its vector `offset` from the base; set: the register set it takes. */
  enter(code, offset, set) {
    const c = this.cp0;
    if (!(c.status & EXL)) {
      c.epc = ((this.slot ? this.branchPc : this.pc) | this.isa) | 0;
      c.cause = this.slot ? c.cause | BD : c.cause & ~BD;
      if (c.hss && !(c.status & (BEV | ERL))) { c.pss = c.css; this.useSet(set); }
    } else offset = 0x180;
    c.cause = (c.cause & ~EXC) | (code << 2);
    c.status |= EXL;
    this.goto(((c.status & BEV ? 0xbfc00200 : c.ebase >>> 0) + offset) >>> 0, 0);
  }
  goto(pc, isa) { this.pc = pc; this.isa = isa; this.slot = false; }

  exception(t) {
    const c = this.cp0, { pc } = this;
    if (t.text) this.say('warning', `exception: ${t.text}`, `${t.code}@${pc}`);
    if (t.address !== null) c.badvaddr = t.address | 0;
    c.cause = (c.cause & ~CE) | (t.unit << 28);
    this.enter(t.code, 0x180, c.ess);
    if (this.pc === pc) {
      this.stuck = { reason: t.text ?? 'exception', pc };
      this.say('error', `the exception handler at 0x${hex(pc)} raises an exception at its first instruction: the program goes no further`, `stuck-${pc}`);
    }
  }

  /** A non-maskable interrupt: at the reset's address, the error level; nothing else changes. */
  nmi() {
    const c = this.cp0;
    c.errorepc = ((this.slot ? this.branchPc : this.pc) | this.isa) | 0;
    c.status = (c.status & ~SR) | NMI | ERL | BEV;
    this.goto(this.resetPc >>> 0, 0);
    if (this.sleeping) { this.sleeping = false; this.onWait?.(false); }
  }

  /** ERET. */
  exceptionReturn() {
    const c = this.cp0;
    let to;
    if (c.status & ERL) { to = c.errorepc; c.status &= ~ERL; } else {
      to = c.epc;
      c.status &= ~EXL;
      if (c.hss && !(c.status & BEV)) this.useSet(c.pss);
    }
    this.linked = false;
    this.jumpNow(to & ~1, to & 1);
  }

  /** SDBBP: a debugger stops there; with none, the debug exception. */
  breakpoint() {
    if (this.debugger) { this.halted = { reason: 'breakpoint', pc: this.pc }; this.jumpNow(this.pc); return; }
    const c = this.cp0;
    c.depc = ((this.slot ? this.branchPc : this.pc) | this.isa) | 0;
    c.debug = DEBUG | DM | IEXI | DBP | (this.slot ? DBD : 0);
    this.slot = false;
    this.jumpNow(0xbfc00480, 0);
  }
  debugReturn() {
    if (!(this.cp0.debug & DM)) throw new Trap(RI, 'DERET outside debug mode');
    this.cp0.debug = DEBUG;
    this.jumpNow(this.cp0.depc & ~1, this.cp0.depc & 1);
  }

  /** Coprocessor 0 used by a program: in user mode only with Status's CU0. */
  needCp0() { if (!this.kernel && !(this.cp0.status & CU0)) throw new Trap(CPU, 'coprocessor 0 used in user mode'); }

  // ---- the interrupts: an external controller's (EIC mode, the PIC32's)
  /** What the interrupt controller asks: its level (1 to 7, 0 none), its vector's number and the register set for it. */
  request(level, vector = 0, set = 0) { this.irqLevel = level; this.irqVector = vector; this.irqSet = Math.min(set, this.cp0.hss); }
  get requested() { return this.irqLevel > (this.cp0.status & IPL) >> 10; }
  get enabled() { return (this.cp0.status & (IE | EXL | ERL)) === IE && !(this.cp0.debug & DM); }

  /** With Cause's IV the interrupt's own vector and the controller's register set; without, the general one and the exceptions'. */
  enterInterrupt() {
    const c = this.cp0, own = c.cause & IV;
    c.cause = (c.cause & ~(RIPL | CE)) | (this.irqLevel << 10);
    c.eicss = this.irqSet;
    this.enter(INT, own ? 0x200 + this.irqVector * (c.intctl & VS) : 0x180, own ? this.irqSet : c.ess);
    this.cycles += 1;
  }

  // ---- time
  get now() { return this.eventAt ?? this.cycles; }
  addClockEvent(fn, cycles) {
    const at = this.now + Math.max(0, Math.round(cycles));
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

  /** One instruction, or an interrupt's entry, or WAIT up to the next clock event (`limit` cycles at most): its cycles. */
  step(limit = Infinity) {
    if (this.halted || this.stuck) return 0;
    const c0 = this.cycles;
    if (this.requested) {
      if (this.sleeping) { this.sleeping = false; this.onWait?.(false); }
      if (this.enabled) { this.enterInterrupt(); this.tick(); return this.cycles - c0; }
    }
    if (this.sleeping) return this.idle(limit);
    this.instruction();
    this.tick();
    return this.cycles - c0;
  }

  /** The time to the next clock event passed with no instruction (`limit` cycles at most, 1 with neither): its cycles. */
  idle(limit = Infinity) {
    const c0 = this.cycles, to = Math.min(c0 + limit, this.clockEvents[0]?.at ?? Infinity);
    this.cycles = Math.max(c0 + 1, Number.isFinite(to) ? to : 0);
    this.tick();
    return this.cycles - c0;
  }

  instruction() {
    const { pc, slot, isa } = this;
    this.cyc = 1;
    this.pending = false;
    this.nextIsa = isa;
    try {
      if (isa) exec16(this, this.fetch(pc, 2));
      else { this.npc = (pc + 4) >>> 0; exec(this, this.fetch(pc, 4)); }
    } catch (e) {
      if (!(e instanceof Trap)) throw e;
      this.r[0] = 0;
      this.exception(e);
      this.cycles += this.cyc;
      return;
    }
    this.r[0] = 0;
    if (slot && this.slot) { this.pc = this.slotPc; this.isa = this.slotIsa; } else { this.pc = this.npc; this.isa = this.nextIsa; }
    this.slot = this.pending;
    if (this.pending) { this.slotPc = this.toPc; this.slotIsa = this.toIsa; this.branchPc = pc; }
    this.cycles += this.cyc;
  }

  /** Runs `cycles` cycles (the last instruction may end past them), or until the program halts or is stuck: the cycles run. */
  run(cycles) {
    const c0 = this.cycles, end = c0 + cycles;
    while (this.cycles < end && !this.halted && !this.stuck) this.step(end - this.cycles);
    return this.cycles - c0;
  }

  /** The state, to restore later: the registers and the memories, not the clock events but the core's timer's. */
  save() {
    const { hi, lo, mduReady, linked, pc, isa, slot, slotPc, slotIsa, branchPc, sleeping, halted, stuck, irqLevel, irqVector, irqSet, cycles } = this;
    return {
      sets: this.sets.map((s) => s.slice()), cp0: this.cp0.save(), memories: this.bus.regions.map((r) => r.bytes?.slice() ?? null),
      state: { hi, lo, mduReady, linked, pc, isa, slot, slotPc, slotIsa, branchPc, sleeping, halted, stuck, irqLevel, irqVector, irqSet, cycles },
    };
  }
  restore({ sets, cp0, memories, state }) {
    sets.forEach((s, i) => this.sets[i].set(s));
    memories.forEach((m, i) => { if (m) this.bus.regions[i].bytes.set(m); });
    Object.assign(this, state);
    Object.assign(this.cp0, cp0);
    this.r = this.sets[this.cp0.css];
    this.cp0.schedule();
  }
}

