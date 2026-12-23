// silinx-cortexm - the Cortex-M core (#6647): its registers (R0-R12, the banked stack pointers MSP and PSP, LR, PC),
// the program status (APSR's flags, the IT state, the exception number), the special registers (PRIMASK, FAULTMASK,
// BASEPRI, CONTROL), the instruction cycle, the loads and stores on the bus, and the run loop with its sleep (WFI,
// WFE). The instructions are in thumb16.js and thumb32*.js, the exception model in exceptions.js, the System Control
// Space (NVIC, SCB, SysTick, DWT) in scs.js, ARMv8-M Mainline's additions (the Cortex-M33's, #7038) in v8m.js. The
// reference is ARM's ARMv7-M Architecture Reference Manual (DDI 0403E), its ARMv8-M one (DDI 0553) and the cores'
// Technical Reference Manuals for the cycles.
//
// Its shape is silinx-pic24's (and avr8js's): new Cpu({ bus }), cpu.reset() reads the vector table, cpu.step() runs
// one instruction (or enters an exception, or sleeps), cpu.run(cycles), cpu.cycles counts the core's clocks, and a
// peripheral is a region of the bus plus, when it keeps time, a ticker: { tick(cycles), next() -> cycles to its next
// event (Infinity: none) } in cpu.tickers. The tickers are told lazily (#7099): the cycles run since they were last
// told (cpu.lag) are given to them at once when their next event is due, or before a device's register is read or
// written (the bus's onDevice), or when the run asks for the time; a ticker's tick(a) then tick(b) is its tick(a + b)
// when no event falls before a + b, so the run is the same, cycle for cycle.
import { BusError } from './bus.js';
import { exec16 } from './thumb16.js';
import { exec32 } from './thumb32.js';
import { conditionHolds } from './alu.js';
import { Fault, INVSTATE, UNALIGNED, STKOF, IBUSERR, PRECISERR, IACCVIOL } from './faults.js';
import { Exceptions } from './exceptions.js';
import { Scs } from './scs.js';
import { HaltDebug } from './debug.js';
import { Fpu } from './fpu.js';
import { v8State } from './v8m.js';

const hex = (v) => `0x${(v >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;

/** The cores: their CPUID (r2p1 for the M3, r0p1 for the M4, r1p0 for the M33), their multiply's timing, the DSP
 *  extension and the FPU (the M4F's FPv4-SP: the STM32F4's; the M33's FPv5-SP: the RP2350's), ARMv8-M Mainline (v8m:
 *  the M33's, with the Security Extension, run in its Secure state). */
export const CORES = {
  'cortex-m3': { cpuid: 0x412fc231, longMultiply: 4, multiplyAccumulate: 2, dsp: false, fpu: false },
  'cortex-m4': { cpuid: 0x410fc241, longMultiply: 1, multiplyAccumulate: 1, dsp: true, fpu: true },
  'cortex-m33': { cpuid: 0x411fd210, longMultiply: 1, multiplyAccumulate: 1, dsp: true, fpu: true, fpv5: true, v8m: true },
};

/** The default memory map's execute-never regions (B3.1): the peripherals', the devices', the system's. */
const executeNever = (a) => (a >= 0x40000000 && a < 0x60000000) || a >= 0xa0000000;

export class Cpu {
  /**
   * bus: the system bus (bus.js); core: 'cortex-m3', 'cortex-m4' or 'cortex-m33'; irqs: the NVIC's external interrupts;
   * priorityBits: the priority's implemented bits (4 on the STM32); refill: a taken branch's pipeline refill, P;
   * debug: a BKPT halts the run (a debugger attached) rather than escalating to a HardFault.
   */
  constructor({ bus, core = 'cortex-m3', irqs = 64, priorityBits = 4, refill = 1, debug = true, log = null } = {}) {
    if (!CORES[core]) throw new Error(`unknown core ${core}`);
    this.bus = bus;
    this.core = core;
    this.timing = CORES[core];
    this.refill = refill;
    this.debug = debug;
    this.r = new Uint32Array(16);
    this.cycles = 0;
    this.instructions = 0;
    this.tickers = [];
    this.lag = 0;          // the cycles run that the tickers were not told yet
    this.due = 0;          // the lag at which their next event is due (0: to be asked again)
    bus.onDevice = () => this.catchUp();
    this.log = log ?? [];
    this.said = new Set();
    this.onBkpt = null;    // (imm, cpu) -> true when it took the breakpoint (semihosting, a debugger's)
    this.clock = null;     // () -> the time (ps) a message is said at, when a part keeps one (stm32.js)
    this.fpu = this.timing.fpu ? new Fpu() : null;
    this.irqs = irqs;
    this.v8 = null;        // ARMv8-M's state (v8m.js): the stack limits, the Non-secure bank, the SAU
    this.coprocessors = null;   // a part's coprocessors, CP0-CP7: { [n]: (cpu, hw1, hw2) -> cycles } (fpu-exec.js)
    this.exceptions = new Exceptions(this, { irqs, priorityBits });
    this.scs = new Scs(this);
    this.scs.attach(bus);
    this.probing = false;             // a probe's accesses (debug.js probe): privileged
    this.dbg = new HaltDebug(this);   // DHCSR, DCRSR, DCRDR: a probe's halting debug (debug.js)
    this.reset();
  }

  /** A reset: the registers to their reset values, SP and PC from the vector table at address 0. */
  reset() {
    this.catchUp();
    this.r.fill(0);
    this.n = 0; this.z = 0; this.c = 0; this.v = 0; this.q = 0; this.ge = 0;
    this.t = 1;
    this.it = 0;
    this.itStarted = false;
    this.ipsr = 0;
    this.primask = 0; this.faultmask = 0; this.basepri = 0; this.control = 0;
    this.onPsp = false;
    this.otherSp = 0;
    this.event = 0;
    this.sleeping = null;
    this.halted = null;
    this.lockup = null;
    this.monitor = null;
    this.resetRequest = false;
    if (this.timing.v8m) this.v8 = v8State(this.irqs);
    this.exceptions.reset();
    this.scs.reset();
    if (this.fpu) { this.fpu.s.fill(0); this.fpu.fpscr = 0; this.fpu.fpdscr = 0; }
    this.r[14] = 0xffffffff;
    try {
      this.r[13] = this.bus.read(0, 4) & ~3;
      const pc = this.bus.read(4, 4);
      this.t = pc & 1;
      this.pc = pc & ~1;
    } catch (e) {
      if (!(e instanceof BusError)) throw e;
      this.pc = 0;
      this.stop(`no vector table at address 0 (${e.message})`);
    }
    this.next = this.pc;
    this.dbg?.afterReset();
  }

  /** The reset asked for taken: the core's, then with AIRCR's SYSRESETREQ the rest of the part's (onSystemReset, its part's
   *  own: soc.js); VECTRESET the core's alone. */
  takeReset() {
    const system = this.resetRequest === 'system';
    this.reset();
    if (system) this.onSystemReset?.();
  }

  // the registers

  /** Register n as an instruction reads it: the PC is the instruction's address + 4. */
  reg(n) { return n === 15 ? (this.pc + 4) >>> 0 : this.r[n]; }

  /** A result written to register n (not the PC): the SP's two low bits are zero, its limit checked (ARMv8-M). */
  write(n, v) {
    if (n === 13) { v &= ~3; this.spCheck(v); }
    this.r[n] = v;
  }

  /** ARMv8-M's stack limit check of a new value of the SP in use (MSPLIM or PSPLIM): under it, a UsageFault (STKOF)
   *  before the instruction changes the SP or the memory; not with the execution priority negative and
   *  CCR.STKOFHFNMIGN. An MSR of the SP is not checked. */
  spCheck(value) {
    if (!this.v8) return;
    const limit = this.onPsp ? this.v8.psplim : this.v8.msplim;
    if ((value >>> 0) >= limit >>> 0) return;
    if ((this.scs.ccr & 0x400) && this.exceptions.executionPriority() < 0) return;
    throw new Fault('usage', STKOF, `stack overflow: the SP to ${hex(value)}, under its limit ${hex(limit)} (${this.onPsp ? 'PSPLIM' : 'MSPLIM'})`);
  }

  nz(v) { this.n = v >>> 31; this.z = v === 0 ? 1 : 0; }
  nzc(v, c) { this.n = v >>> 31; this.z = v === 0 ? 1 : 0; this.c = c; }
  nzcv(v, c, ov) { this.n = v >>> 31; this.z = v === 0 ? 1 : 0; this.c = c; this.v = ov; }

  get apsr() { return ((this.n << 31) | (this.z << 30) | (this.c << 29) | (this.v << 28) | (this.q << 27) | (this.ge << 16)) >>> 0; }
  set apsr(x) { this.n = x >>> 31; this.z = (x >>> 30) & 1; this.c = (x >>> 29) & 1; this.v = (x >>> 28) & 1; this.q = (x >>> 27) & 1; }

  /** xPSR: APSR, EPSR (T, the IT state) and IPSR together. */
  get xpsr() { return (this.apsr | (this.t << 24) | ((this.it & 3) << 25) | ((this.it >>> 2) << 10) | this.ipsr) >>> 0; }
  set xpsr(x) {
    this.apsr = x;
    this.ge = (x >>> 16) & 15;
    this.t = (x >>> 24) & 1;
    this.it = ((x >>> 25) & 3) | (((x >>> 10) & 0x3f) << 2);
    this.ipsr = x & 0x1ff;
  }

  handler() { return this.ipsr !== 0; }
  privileged() { return this.ipsr !== 0 || !(this.control & 1); }
  inIt() { return (this.it & 15) !== 0; }
  lastInIt() { return (this.it & 15) === 8; }

  /** The stack pointer in use: the PSP in thread mode with CONTROL.SPSEL set, else the MSP. */
  selectSp() {
    const psp = this.ipsr === 0 && (this.control & 2) !== 0;
    if (psp !== this.onPsp) { const sp = this.r[13]; this.r[13] = this.otherSp; this.otherSp = sp; this.onPsp = psp; }
  }
  get msp() { return this.onPsp ? this.otherSp : this.r[13]; }
  set msp(v) { if (this.onPsp) this.otherSp = v & ~3; else this.r[13] = v & ~3; }
  get psp() { return this.onPsp ? this.r[13] : this.otherSp; }
  set psp(v) { if (this.onPsp) this.r[13] = v & ~3; else this.otherSp = v & ~3; }

  executionPriority() { return this.exceptions.executionPriority(); }

  // the branches (BranchWritePC, BXWritePC: A2.3.1)

  branch(address) { this.next = (address & ~1) >>> 0; }

  /** BX, BLX, a load of the PC: bit 0 the Thumb state (0: an INVSTATE UsageFault at the target), an EXC_RETURN
   *  value in handler mode an exception's return. */
  bxWrite(address) {
    address >>>= 0;
    if (this.ipsr !== 0 && (address >>> 28) === 0xf) { this.excReturn = address; return; }
    this.t = address & 1;
    this.next = (address & ~1) >>> 0;
  }

  // the memory

  /** A load of `size` bytes, unsigned; an unaligned one allowed unless CCR.UNALIGN_TRP. */
  load(address, size) {
    if (size > 1 && (address & (size - 1)) && this.scs.unalignTrap) throw this.unaligned(address);
    return this.bus.read(address >>> 0, size);
  }

  store(address, size, value) {
    if (size > 1 && (address & (size - 1)) && this.scs.unalignTrap) throw this.unaligned(address);
    this.bus.write(address >>> 0, size, value);
  }

  /** A load or store that must be aligned (LDM, STM, LDRD, STRD, the exclusives). */
  loadAligned(address, size) {
    if (address & (size - 1)) throw this.unaligned(address);
    return this.bus.read(address >>> 0, size);
  }

  storeAligned(address, size, value) {
    if (address & (size - 1)) throw this.unaligned(address);
    this.bus.write(address >>> 0, size, value);
  }

  unaligned(address) { return new Fault('usage', UNALIGNED, `unaligned access at ${hex(address)}`); }

  /** LDM: the registers of `list` loaded from rn's address (decreasing before with db), rn written back; the PC
   *  loaded last, as BX. Its cycles. */
  loadMultiple(rn, list, writeback, db) {
    const count = popcount(list), base = this.r[rn];
    let address = db ? base - 4 * count : base;
    const values = [];
    for (let i = 0; i < 16; i++) if (list & (1 << i)) { values.push(this.loadAligned(address >>> 0, 4)); address += 4; }
    let k = 0;
    for (let i = 0; i < 15; i++) if (list & (1 << i)) this.r[i] = values[k++];
    if (writeback) this.write(rn, db ? base - 4 * count : base + 4 * count);
    if (list & 0x8000) { this.bxWrite(values[k]); return 1 + count + this.refill; }
    return 1 + count;
  }

  /** STM: the registers of `list` stored at rn's address (decreasing before with db), rn written back. */
  storeMultiple(rn, list, writeback, db) {
    const count = popcount(list), base = this.r[rn];
    if (writeback && rn === 13) this.spCheck(db ? base - 4 * count : base + 4 * count);
    let address = db ? base - 4 * count : base;
    for (let i = 0; i < 15; i++) if (list & (1 << i)) { this.storeAligned(address >>> 0, 4, this.r[i]); address += 4; }
    if (writeback) this.write(rn, db ? base - 4 * count : base + 4 * count);
    return 1 + count;
  }

  push(list) { return this.storeMultiple(13, list, true, true); }
  pop(list) { return this.loadMultiple(13, list, true, false); }

  // the special instructions

  svc() { this.exceptions.request(11); return 1; }

  bkpt(imm) {
    if (this.onBkpt?.(imm, this)) return 1;
    if (this.debug) { this.halted = { reason: 'breakpoint', imm, pc: this.pc }; this.next = this.pc; return 1; }
    this.exceptions.debugEvent(`BKPT #${imm} with no debugger`);
    this.next = this.pc;
    return 1;
  }

  /** NOP, YIELD, WFE, WFI, SEV (and the other hints, as NOP). */
  hint(op) {
    if (op === 2) { if (this.event) this.event = 0; else this.sleeping = 'wfe'; }
    else if (op === 3) this.sleeping = 'wfi';
    else if (op === 4) this.event = 1;
    return 1;
  }

  // the run

  /** A message of the run (a fault, a lockup), with its time and place. */
  say(message, key = null) {
    if (key) { if (this.said.has(key)) return; this.said.add(key); }
    this.log.push({ cycles: this.cycles, pc: this.pc, message, ...(this.clock ? { time: this.clock() } : {}) });
  }

  /** The run stopped for good (until a reset): a lockup, a missing vector table. */
  stop(reason) {
    this.lockup = { reason, pc: this.pc };
    this.say(`lockup: ${reason}`);
  }

  /** Time passes: the tickers (SysTick, the peripherals) told when their next event is due. */
  advance(cycles) {
    this.cycles += cycles;
    if ((this.lag += cycles) >= this.due) this.sync();
  }

  /** The tickers told the cycles of the lag, their next event asked: its cycles. They are told again a cycle before
   *  it: a ticker's next() is rounded up (ceil) from a time its tick() may reach a hair sooner. */
  sync() {
    this.catchUp();
    const n = this.nextEvent();
    this.due = n - 1;
    return n;
  }

  /** The tickers told the cycles of the lag (before their state is read or changed, which may change their next
   *  event: asked again at the next instruction's end). */
  catchUp() {
    const c = this.lag;
    this.due = 0;
    if (!c) return;
    this.lag = 0;
    for (const t of this.tickers) t.tick(c);
  }

  /** The cycles to the tickers' next event. */
  nextEvent() {
    let n = Infinity;
    for (const t of this.tickers) n = Math.min(n, t.next());
    return n;
  }

  /** One instruction run, or an exception entered, or a stretch of sleep (at most `limit` cycles); its cycles. */
  step(limit = Infinity) {
    if (this.lockup || this.halted) return 0;
    if (this.resetRequest) { this.takeReset(); return 1; }
    const ex = this.exceptions;
    if (ex.dirty) {
      const n = ex.toTake();
      if (n) {
        this.sleeping = null;
        const c = ex.enter(n, this.pc);
        this.advance(c);
        return c;
      }
    }
    if (this.sleeping) {
      if (ex.wakes(this.sleeping)) this.sleeping = null;
      else {
        const c = Math.max(1, Math.min(limit, this.sync(), 1 << 20));
        this.advance(c);
        return c;
      }
    }
    const pc = this.pc;
    let cycles, fetching = true;
    this.itStarted = false;
    this.excReturn = null;
    try {
      if (!this.t) throw new Fault('usage', INVSTATE, `instruction at ${hex(pc)} in the ARM state (an address with bit 0 clear)`);
      if (executeNever(pc)) throw new Fault('mem', IACCVIOL, `instruction fetch at ${hex(pc)}, an execute-never region`);
      const hw = this.bus.read(pc, 2);
      if (hw >= 0xe800) {
        const hw2 = this.bus.read(pc + 2, 2);
        fetching = false;
        this.next = pc + 4;
        cycles = this.skipIt() ? 1 : exec32(this, hw, hw2);
      } else {
        fetching = false;
        this.next = pc + 2;
        cycles = this.skipIt() ? 1 : exec16(this, hw);
      }
    } catch (e) {
      const f = e instanceof BusError
        ? new Fault('bus', fetching ? IBUSERR : PRECISERR, `bus error: ${e.message}`, fetching ? null : e.address)
        : e;
      if (!(f instanceof Fault)) throw e;
      ex.fault(f, pc);
      this.advance(1);
      return 1;
    }
    this.instructions++;
    if (!this.itStarted && this.it) this.it = (this.it & 7) ? (this.it & 0xe0) | ((this.it << 1) & 0x1f) : 0;
    this.pc = this.next;
    if (this.excReturn !== null) cycles += ex.exit(this.excReturn);
    this.advance(cycles);
    return cycles;
  }

  /** In an IT block, whether this instruction's condition fails (it is then skipped). */
  skipIt() {
    return (this.it & 15) !== 0 && !conditionHolds(this.it >>> 4, this.n, this.z, this.c, this.v);
  }

  /** Runs for `cycles` clocks at most, or until the core halts or locks up; the cycles it ran. */
  run(cycles) {
    const start = this.cycles, end = start + cycles;
    while (this.cycles < end && !this.lockup && !this.halted) this.step(end - this.cycles);
    this.catchUp();
    return this.cycles - start;
  }
}

/** The number of bits set. */
function popcount(x) {
  let n = 0;
  for (; x; x &= x - 1) n++;
  return n;
}
