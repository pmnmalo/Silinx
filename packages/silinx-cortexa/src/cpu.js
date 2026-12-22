// silinx-cortexa - a Cortex-A9 core in the ARM state (#4690): its registers, its modes and exceptions (DDI 0406C B1.8,
// B1.9), the loads and stores on the bus and the run loop with WFI's and WFE's sleep. The instructions are in exec.js,
// mem.js and media.js, the status registers in psr.js, CP15 in cp15.js. Written from the ARM Architecture Reference
// Manual, ARMv7-A and ARMv7-R edition (DDI 0406C).
//
// Its shape is silinx-riscv's: new Cpu({ bus }), cpu.step() runs one instruction (or takes an interrupt, or sleeps),
// cpu.run(cycles), and a peripheral is a device of the bus plus, when it keeps time, a ticker { tick(cycles), next() ->
// cycles to its next event (Infinity: none) } in cpu.tickers, told lazily: at once when its next event is due, before a
// device's register is read or written, and when a run ends. The interrupt lines are levels: cpu.irq and cpu.fiq.
//
// The time: one clock per instruction, assumed. The Cortex-A9 issues two instructions at once and out of order, and its
// manual gives no count that would make another figure true.
import { BusError } from './bus.js';
import { Cp15 } from './cp15.js';
import { exec } from './exec.js';
import { Psr, FIQ, IRQ, SVC, ABT, UND } from './psr.js';
import { Fault, FS_ALIGNMENT, FS_EXTERNAL, Stop, hex, unpredictable, unsupported } from './stops.js';

// each exception's vector, its mode, its LR (after the instruction's address) and whether it masks A and F
const VECTORS = {
  undefined: { offset: 0x04, mode: UND, lr: 4, a: false, f: false },
  svc: { offset: 0x08, mode: SVC, lr: 4, a: false, f: false },
  prefetch: { offset: 0x0c, mode: ABT, lr: 4, a: true, f: false },
  data: { offset: 0x10, mode: ABT, lr: 8, a: true, f: false },
  irq: { offset: 0x18, mode: IRQ, lr: 4, a: true, f: false },
  fiq: { offset: 0x1c, mode: FIQ, lr: 4, a: true, f: true },
};

export class Cpu {
  /**
   * bus: the memory map (bus.js); pc: where it starts; midr, mpidr, cbar: its identification (a Zynq-7000's first core's
   * when none is given); debug: a BKPT halts the run (a debugger attached) rather than being an exception; log: where its
   * messages go.
   */
  constructor({ bus, pc = 0, midr = 0x413fc090, mpidr = 0x80000000, cbar = 0xf8f00000, debug = false, log = null } = {}) {
    this.bus = bus;
    this.debug = debug;
    this.resetPc = pc >>> 0;
    this.r = new Uint32Array(16);     // R0-R14 of the mode it is in; R15 the instruction's address and 8 while it runs
    this.block = new Uint32Array(16); // (an LDM's words, before the registers are written)
    this.psr = new Psr(this.r);
    this.cp15 = new Cp15(this, { midr, mpidr, cbar });
    this.cycles = 0;
    this.instructions = 0;
    this.tickers = [];
    this.lag = 0;                     // the cycles run that the tickers were not told yet
    this.due = 0;                     // the lag at which their next event is due (0: to be asked again)
    bus.onDevice = () => this.catchUp();
    this.log = log ?? [];
    this.said = new Set();
    this.irq = false; this.fiq = false;
    this.reset();
  }

  /** A reset: the PC to the start, the Supervisor mode, interrupts masked; R0-R14 to 0 (the architecture leaves them
   *  unknown). */
  reset() {
    this.catchUp();
    this.r.fill(0);
    this.psr.reset();
    this.cp15.reset();
    this.pc = this.next = this.resetPc;
    this.word = 0;                    // the instruction run last
    this.monitor = null;              // the local monitor: { address, size } of the last load exclusive
    this.eventRegister = false;
    this.sleeping = null;             // 'wfi' or 'wfe'
    this.halted = null;               // { reason, pc }: a BKPT with a debugger attached
    this.stopped = null;              // { kind, reason, pc, word }: what the engine does not run, or no way on
    this.code = null;                 // the region the program runs from
  }

  get cpsr() { return this.psr.cpsr; }
  get swp() { return this.cp15.swp; }

  // the memory

  /** An access of `size` bytes at `a` on its boundary, or an alignment fault. The MMU is off, so the memory is
   *  Strongly-ordered, where an unaligned access is UNPREDICTABLE (A3.2.1): the Cortex-A9's abort is taken. */
  aligned(a, size, write) {
    if (a & (size - 1)) {
      throw new Fault('data', `${write ? 'store' : 'load'} of ${size} bytes at ${hex(a)}, not aligned (the MMU is off)`, { status: FS_ALIGNMENT | (write ? 1 << 11 : 0), address: a });
    }
  }

  /** A load of `size` bytes, unsigned. */
  load(address, size) {
    const a = address >>> 0;
    if (a & (size - 1)) this.aligned(a, size, false);
    try {
      return this.bus.read(a, size);
    } catch (e) { throw access(e, a, false); }
  }

  store(address, size, value) {
    const a = address >>> 0;
    if (a & (size - 1)) this.aligned(a, size, true);
    try {
      this.bus.write(a, size, value);
    } catch (e) { throw access(e, a, true); }
  }

  /** The instruction at the PC. */
  fetch() {
    const pc = this.pc;
    let r = this.code;
    if (!r || pc < r.base || pc - r.base >= r.size) {
      r = this.bus.find(pc);
      if (!r?.bytes) throw new Fault('prefetch', `the program counter at ${hex(pc)}: ${r ? `${r.name} holds no program` : 'no memory there'}`, { status: FS_EXTERNAL, address: pc });
      this.code = r;
    }
    if (pc - r.base + 4 > r.size) throw new Fault('prefetch', `the program counter at ${hex(pc)}: past the end of ${r.name}`, { status: FS_EXTERNAL, address: pc });
    return r.view.getUint32(pc - r.base, true);
  }

  // the branches

  /** Whether `v` can be branched to with a change of state (BXWritePC), before anything is changed: bit 0 is the Thumb
   *  state, 0b10 no address. */
  checkTarget(v) {
    if (v & 1) throw unsupported(`the branch to ${hex(v)}, in the Thumb state`);
    if (v & 2) throw unpredictable(`the branch to ${hex(v)}, not a multiple of 4 in the ARM state`);
  }
  branchTo(v) { this.next = v >>> 0; }

  /** Whether an exception can return to `pc` with the CPSR `spsr`. */
  checkReturn(pc, spsr) {
    this.psr.checkReturn(spsr);
    if (pc & 3) throw unpredictable(`the exception's return to ${hex(pc)}, not a multiple of 4 in the ARM state`);
  }
  exceptionReturn(pc, spsr) {
    this.psr.restore(spsr);
    this.monitor = null;
    this.next = pc >>> 0;
  }

  // the exceptions

  /** The exception `name` taken (B1.8.3), `at` the address its LR is made from. */
  enter(name, at) {
    const x = VECTORS[name], psr = this.psr, was = psr.cpsr;
    psr.setMode(x.mode);
    psr.spsr = was;
    this.r[14] = at + x.lr;
    psr.i = 1;
    if (x.a) psr.a = 1;
    if (x.f) psr.f = 1;
    this.monitor = null;              // (the local monitor's state after an exception is the implementation's)
    this.pc = this.next = (this.cp15.vectors + x.offset) >>> 0;
  }

  /** The exception of the instruction at the PC. One at its own vector comes back for ever: the core stops there. */
  exception(e) {
    const pc = this.pc;
    if (e.wrong) this.say(`${e.message}, at ${hex(pc)}`, `${e.vector}@${pc}`);
    if (e.vector === 'data' || e.vector === 'prefetch') this.cp15.fault(e.vector === 'data', e.status, e.address);
    this.enter(e.vector, pc);
    if (this.pc === pc) this.stop('stuck', `the exception's vector at ${hex(pc)} raises the same exception (${e.message})`, pc);
  }

  stop(kind, reason, pc = this.pc) {
    this.stopped = { kind, reason, pc, word: this.word };
    this.say(`stopped: ${reason}`);
  }

  halt(reason) { this.halted = { reason, pc: this.pc }; this.next = this.pc; }

  // the sleep

  waitForInterrupt() { this.sleeping = 'wfi'; }
  waitForEvent() { if (this.eventRegister) this.eventRegister = false; else this.sleeping = 'wfe'; }

  /** Whether the sleeping core wakes: WFI on an interrupt, masked or not; WFE on one not masked. */
  get wakes() {
    return this.sleeping === 'wfi' ? this.irq || this.fiq : (this.irq && !this.psr.i) || (this.fiq && !this.psr.f);
  }

  // the run

  /** A message of the run, with its time and place; one with a `key` said once. */
  say(message, key = null) {
    if (key) { if (this.said.has(key)) return; this.said.add(key); }
    this.log.push({ cycles: this.cycles, pc: this.pc, message });
  }

  /** Time passes: the tickers told when their next event is due. */
  advance(cycles) {
    this.cycles += cycles;
    if ((this.lag += cycles) >= this.due) this.sync();
  }

  /** The tickers told the cycles of the lag, their next event asked: its cycles. */
  sync() {
    this.catchUp();
    let n = Infinity;
    for (const t of this.tickers) n = Math.min(n, t.next());
    this.due = n;
    return n;
  }

  /** The tickers told the cycles of the lag, before their state is read or changed. */
  catchUp() {
    const c = this.lag;
    this.due = 0;
    if (!c) return;
    this.lag = 0;
    for (const t of this.tickers) t.tick(c);
  }

  /** One instruction run, or an interrupt taken, or a stretch of sleep (at most `limit` cycles); its cycles. */
  step(limit = Infinity) {
    if (this.stopped || this.halted) return 0;
    if (this.sleeping) {
      if (!this.wakes) {
        const n = this.sync();
        if (!this.wakes) {
          const c = Math.max(1, Math.min(limit, n, 1 << 20));
          this.advance(c);
          return c;
        }
      }
      this.sleeping = null;
    }
    if (this.fiq && !this.psr.f) { this.enter('fiq', this.pc); this.advance(1); return 1; }
    if (this.irq && !this.psr.i) { this.enter('irq', this.pc); this.advance(1); return 1; }
    const pc = this.pc;
    this.next = (pc + 4) >>> 0;
    this.r[15] = pc + 8;
    try {
      this.word = 0;
      exec(this, (this.word = this.fetch()));
    } catch (e) {
      if (e instanceof Stop) {
        this.stop(e.kind, `${e.kind === 'unsupported' ? 'the engine does not have' : 'the architecture calls it UNPREDICTABLE:'} ${e.message}: the instruction ${hex(this.word)} at ${hex(pc)}`);
        return 0;
      }
      if (!(e instanceof Fault)) throw e;
      this.exception(e);
      this.advance(1);
      return 1;
    }
    if (this.halted) return 0;
    this.instructions++;
    this.pc = this.next;
    this.advance(1);
    return 1;
  }

  /** Runs for `cycles` clocks at most, or until the core halts or is stopped; the cycles it ran. */
  run(cycles) {
    const start = this.cycles, end = start + cycles;
    while (this.cycles < end && !this.stopped && !this.halted) this.step(end - this.cycles);
    this.catchUp();
    return this.cycles - start;
  }
}

/** A bus error as the data abort of its access; another error as it is. */
function access(e, address, write) {
  return e instanceof BusError ? new Fault('data', `data abort: ${e.message}`, { status: FS_EXTERNAL | (write ? 1 << 11 : 0), address }) : e;
}
