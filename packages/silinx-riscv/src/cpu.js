// silinx-riscv - a RISC-V hart (#9232): its registers x0-x31 and PC, its machine and user modes, the exceptions and
// interrupts (the Privileged Architecture's machine-level ISA), the loads and stores on the bus, and the run loop with
// WFI's sleep. The instructions are in exec.js, atomic.js and compressed.js, the control and status registers in csr.js,
// what a chip's core has of its own in profiles.js. Written from the RISC-V Instruction Set Manual, its volumes I
// (Unprivileged) and II (Privileged).
//
// Its shape is silinx-cortexm's: new Cpu({ bus, core }), cpu.step() runs one instruction (or takes an interrupt, or
// sleeps), cpu.run(cycles), cpu.cycles counts the core's clocks, and a peripheral is a device of the bus plus, when it
// keeps time, a ticker { tick(cycles), next() -> cycles to its next event (Infinity: none) } in cpu.tickers. The tickers
// are told lazily: at once when their next event is due, before a device's register is read or written, and when a run
// ends. A ticker's tick(a) then tick(b) is its tick(a + b) when no event falls before a + b.
import { BusError } from './bus.js';
import { expand } from './compressed.js';
import { exec, illegal } from './exec.js';
import { Csrs } from './csr.js';
import { StandardInterrupts } from './interrupts.js';
import { CORES } from './profiles.js';
import { Trap, FETCH_ACCESS, BREAKPOINT, LOAD_ACCESS, LOAD_MISALIGNED, STORE_ACCESS, STORE_MISALIGNED } from './traps.js';

const hex = (v) => `0x${(v >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;

// the 16-bit instructions' expansions, each made when it is first met (-1: not yet)
const EXPANDED = new Float64Array(65536).fill(-1);
const expansion = (h) => (EXPANDED[h] >= 0 ? EXPANDED[h] : (EXPANDED[h] = expand(h)));

export class Cpu {
  /**
   * bus: the memory map (bus.js); core: a profile's name (CORES); pc: where it starts; interrupts: the controller of its
   * interrupts (interrupts.js: the standard's when none is given); debug: an EBREAK halts the run (a debugger attached)
   * rather than being an exception; log: where its messages go.
   */
  constructor({ bus, core = 'rv32imac', pc = 0, interrupts = null, debug = false, log = null } = {}) {
    const profile = CORES[core];
    if (!profile) throw new Error(`unknown core ${core}`);
    this.bus = bus;
    this.core = core;
    this.profile = profile;
    this.isa = profile.isa;
    this.timing = profile.timing;
    this.debug = debug;
    this.resetPc = pc >>> 0;
    this.x = new Int32Array(32);
    this.cycles = 0;
    this.instructions = 0;
    this.tickers = [];
    this.lag = 0;          // the cycles run that the tickers were not told yet
    this.due = 0;          // the lag at which their next event is due (0: to be asked again)
    bus.onDevice = () => this.catchUp();
    this.log = log ?? [];
    this.said = new Set();
    this.clock = null;     // () -> the time (ps) a message is said at, when a part keeps one
    this.perf = null;      // the core's performance counter (esp32c3-csrs.js), when it has one
    this.interrupts = interrupts ?? new StandardInterrupts();
    this.csrs = new Csrs(this, profile);
    this.reset();
  }

  /** A reset: the PC to the start, machine mode, interrupts disabled; x1-x31 to 0 (the standard leaves them unknown). */
  reset() {
    this.catchUp();
    this.x.fill(0);
    this.pc = this.next = this.resetPc;
    this.mode = 3;
    this.mie = false; this.mpie = false; this.mpp = 0; this.mprv = false; this.tw = false;
    this.mtvec = this.profile.mtvec.reset;
    this.mepc = 0; this.mcause = 0; this.mtval = 0;
    this.cycleOffset = -this.cycles;
    this.instretOffset = -this.instructions;
    this.reservation = null;
    this.sleeping = false;
    this.halted = null;    // { reason, pc }: an EBREAK with a debugger attached
    this.stuck = null;     // { reason, pc }: an exception's handler that raises the same one for ever
    this.fetched = 0;      // the instruction's bits as the memory has them
    this.event = 0;        // what the instruction was (exec.js EV_…)
    this.code = null;      // the region the program runs from
    this.csrs.reset();
    this.perf?.reset();
    this.interrupts.reset?.();
  }

  // the memory

  /** A load of `size` bytes, unsigned. */
  load(address, size) {
    const a = address >>> 0;
    if (a & (size - 1) && !this.profile.misaligned) throw new Trap(LOAD_MISALIGNED, a, `misaligned load of ${size} bytes at ${hex(a)}`);
    try {
      return this.bus.read(a, size);
    } catch (e) { throw access(e, LOAD_ACCESS, a, 'load access fault'); }
  }

  store(address, size, value) {
    const a = address >>> 0;
    if (a & (size - 1) && !this.profile.misaligned) throw new Trap(STORE_MISALIGNED, a, `misaligned store of ${size} bytes at ${hex(a)}`);
    try {
      this.bus.write(a, size, value);
    } catch (e) { throw access(e, STORE_ACCESS, a, 'store access fault'); }
  }

  /** An AMO's load: what it raises is a store's exception. */
  amoLoad(a) {
    try {
      return this.bus.read(a, 4) | 0;
    } catch (e) { throw access(e, STORE_ACCESS, a, 'store access fault'); }
  }

  /** The instruction at the PC as a 32-bit word, cpu.next after it. */
  fetch() {
    const pc = this.pc;
    let r = this.code;
    if (!r || pc < r.base || pc - r.base >= r.size) {
      r = this.bus.find(pc);
      if (!r?.bytes) throw new Trap(FETCH_ACCESS, pc, `instruction access fault: ${r ? `${r.name} holds no program` : 'no memory there'}`);
      this.code = r;
    }
    const off = pc - r.base;
    if (off + 4 <= r.size) {
      const w = r.view.getUint32(off, true);
      if ((w & 3) === 3) { this.next = (pc + 4) >>> 0; this.fetched = w; return w; }
      return this.short(w & 0xffff);
    }
    // (the region's last halfword: a 32-bit instruction goes on in the next region)
    const low = r.view.getUint16(off, true);
    if ((low & 3) !== 3) return this.short(low);
    const after = this.bus.find((pc + 2) >>> 0);
    if (!after?.bytes) throw new Trap(FETCH_ACCESS, pc + 2, `instruction access fault: the instruction's second half, at ${hex(pc + 2)}, is in no memory`);
    this.next = (pc + 4) >>> 0;
    return (this.fetched = ((after.view.getUint16(pc + 2 - after.base, true) << 16) | low) >>> 0);
  }

  short(h) {
    this.next = (this.pc + 2) >>> 0;
    this.fetched = h;
    const w = expansion(h);
    if (!w) throw illegal(this);
    return w;
  }

  // the traps

  /** The trap of `cause` (`interrupt`: an interrupt's code), mepc the instruction to come back to: at mtvec's address,
   *  an interrupt's 4 × its code further when it is vectored. */
  enter(cause, tval, interrupt) {
    this.mepc = this.pc;
    this.mcause = (interrupt ? cause | 0x80000000 : cause) >>> 0;
    this.mtval = tval >>> 0;
    this.mpie = this.mie;
    this.mie = false;
    this.mpp = this.mode;
    this.mode = 3;
    const base = (this.mtvec & ~3) >>> 0;
    this.pc = this.next = interrupt && this.mtvec & 1 ? (base + 4 * cause) >>> 0 : base;
  }

  /** MRET. */
  trapReturn() {
    this.mode = this.mpp;
    this.mie = this.mpie;
    this.mpie = this.profile.mretMpie;
    this.mpp = 0;
    if (this.mode !== 3) this.mprv = false;
    this.reservation = null;
    this.next = this.mepc;
  }

  /** The exception `t` of the instruction at the PC. One at the handler's own first instruction comes back for ever: the
   *  hart is stuck there until a reset (a handler that was never set, its address 0 or an empty memory). */
  exception(t) {
    if (t.cause === BREAKPOINT && this.debug) {
      this.halted = { reason: 'breakpoint', pc: this.pc };
      this.next = this.pc;
      return 0;
    }
    const pc = this.pc;
    if (t.wrong) this.say(`${t.message}, at ${hex(pc)}`, `${t.cause}@${pc}`);
    this.enter(t.cause, t.tval, false);
    if (this.pc === pc) {
      this.stuck = { reason: `the exception handler at ${hex(pc)} raises an exception at its first instruction (${t.message})`, pc };
      this.say(`stopped: ${this.stuck.reason}`);
    }
    return this.timing.trap;
  }

  // the run

  /** A message of the run, with its time and place; one with a `key` said once. */
  say(message, key = null) {
    if (key) { if (this.said.has(key)) return; this.said.add(key); }
    this.log.push({ cycles: this.cycles, pc: this.pc, message, ...(this.clock ? { time: this.clock() } : {}) });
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

  /** The tickers told the cycles of the lag, before their state is read or changed (which may change their next event:
   *  asked again at the instruction's end). */
  catchUp() {
    const c = this.lag;
    this.due = 0;
    if (!c) return;
    this.lag = 0;
    for (const t of this.tickers) t.tick(c);
  }

  /** One instruction run, or an interrupt taken, or a stretch of sleep (at most `limit` cycles); its cycles. */
  step(limit = Infinity) {
    if (this.stuck || this.halted) return 0;
    const code = this.interrupts.next;
    if (code) {
      this.sleeping = false;
      if (this.mie || this.mode !== 3) {   // (user mode: machine interrupts always enabled)
        this.enter(code, 0, true);
        this.interrupts.claim?.(code);
        this.advance(this.timing.interrupt);
        return this.timing.interrupt;
      }
    } else if (this.sleeping) {
      const n = this.sync();
      if (this.interrupts.next) return this.step(limit);   // (raised by the cycles the tickers had not been told)
      const c = Math.max(1, Math.min(limit, n, 1 << 20));
      this.advance(c);
      return c;
    }
    let cycles;
    this.event = 0;
    try {
      cycles = exec(this, this.fetch());
    } catch (e) {
      if (!(e instanceof Trap)) throw e;
      cycles = this.exception(e);
      if (this.perf?.on) this.perf.count(cycles, 0, false);
      this.advance(cycles);
      return cycles;
    }
    this.instructions++;
    if (this.perf?.on) this.perf.count(cycles, this.event, (this.fetched & 3) !== 3);
    this.pc = this.next;
    this.advance(cycles);
    return cycles;
  }

  /** Runs for `cycles` clocks at most (its last instruction may end past them), or until the hart halts or is stuck;
   *  the cycles it ran. */
  run(cycles) {
    const start = this.cycles, end = start + cycles;
    while (this.cycles < end && !this.stuck && !this.halted) this.step(end - this.cycles);
    this.catchUp();
    return this.cycles - start;
  }
}

/** A bus error as the exception of its access; another error as it is. */
function access(e, cause, address, what) {
  return e instanceof BusError ? new Trap(cause, address, `${what}: ${e.message}`) : e;
}
