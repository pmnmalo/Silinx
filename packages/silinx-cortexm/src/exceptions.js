// silinx-cortexm - the exception model (#6647), as the ARMv7-M Architecture Reference Manual (DDI 0403E) describes it
// in B1.5: each exception's pending and active states and its priority (Reset, NMI and HardFault fixed at -3, -2,
// -1; the others' from the SHPRs and the NVIC's IPRs, of `priorityBits` implemented bits, split into the group and
// the subpriority by AIRCR.PRIGROUP); the execution priority (the active exceptions' and BASEPRI, PRIMASK,
// FAULTMASK's boost); a pending exception taken when its group priority is higher than the execution priority, the
// highest first (then the lower number); the entry (the eight words stacked on the stack in use, aligned to 8 with
// CCR.STKALIGN, EXC_RETURN in LR, the handler's address from the vector table at VTOR; with the FPU's context active,
// CONTROL.FPCA, the extended frame of 26 words, S0-S15 and FPSCR too, EXC_RETURN's bit 4 clear: stacked at once, its
// lazy stacking's values the same) and the return (EXC_RETURN's
// checks, the frame unstacked, the stack and the mode it says), tail-chained when another pending exception preempts
// the context returned to; the faults escalated to a HardFault when their own is disabled or cannot preempt, a lockup
// when the HardFault cannot either; the external interrupts' lines, level (pending again on return while the line is
// high) or pulsed. ARMv8-M's (the Cortex-M33's, #7038, in its Secure state: EXC_RETURN's values are ARMv7-M's, its S,
// DCRS and ES bits set): a frame under the stack's limit (MSPLIM, PSPLIM) not stacked, the SP left at the limit, a
// UsageFault (STKOF, or a HardFault when it is disabled) derived, taken as a late arrival when it has the higher
// priority (the exception entered pending still), else pending behind it; CONTROL.SFPA cleared on entry and set on a return to a floating-point context, as FPCA.
import {
  Fault, exceptionName, RESET, NMI, HARDFAULT, MEMMANAGE, BUSFAULT, USAGEFAULT, SVCALL, DEBUGMONITOR, PENDSV, SYSTICK,
  IRQ0, INVPC, STKERR, UNSTKERR, BFARVALID, MMARVALID, STKOF,
} from './faults.js';
import { BusError } from './bus.js';

const hex = (v) => `0x${(v >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;

// SHCSR's enable bits of the configurable faults
const ENABLE = { [MEMMANAGE]: 1 << 16, [BUSFAULT]: 1 << 17, [USAGEFAULT]: 1 << 18 };
// HFSR's
const HFSR_VECTTBL = 1 << 1, HFSR_FORCED = 1 << 30, HFSR_DEBUGEVT = 1 << 31;
// the cycles of an exception's entry and return, and of a tail-chain (the TRMs')
const ENTRY = 12, EXIT = 10, TAIL = 6;

export class Exceptions {
  constructor(cpu, { irqs, priorityBits }) {
    this.cpu = cpu;
    this.irqs = irqs;
    this.count = IRQ0 + irqs;
    this.priorityMask = (0xff << (8 - priorityBits)) & 0xff;
    this.pending = new Uint8Array(this.count);
    this.active = new Uint8Array(this.count);
    this.enabled = new Uint8Array(this.count);
    this.level = new Uint8Array(this.count);
    this.priority = new Uint8Array(this.count);
    this.reset();
  }

  reset() {
    this.pending.fill(0);
    this.active.fill(0);
    this.enabled.fill(0);
    this.priority.fill(0);
    for (const n of [NMI, HARDFAULT, SVCALL, DEBUGMONITOR, PENDSV, SYSTICK]) this.enabled[n] = 1;
    this.prigroup = 0;
    this.shcsr = 0;
    this.cfsr = 0;
    this.hfsr = 0;
    this.mmfar = 0;
    this.bfar = 0;
    this.dirty = false;
  }

  /** Something that decides what is taken changed (a pending state, a priority, a mask). */
  changed() { this.dirty = true; }

  /** A priority's group value under PRIGROUP (the subpriority's bits cleared). */
  group(p) { return p & ~((2 << this.prigroup) - 1) & 0xff; }

  /** Exception n's priority as compared: -3, -2, -1 fixed, else its group priority. */
  groupPriority(n) {
    if (n === RESET) return -3;
    if (n === NMI) return -2;
    if (n === HARDFAULT) return -1;
    return this.group(this.priority[n]);
  }

  /** Sets exception n's raw priority (its implemented bits kept). */
  setPriority(n, p) {
    if (n >= MEMMANAGE && n < this.count) this.priority[n] = p & this.priorityMask;
    this.changed();
  }

  /** The execution priority (B1.5.4): the active exceptions' and the masks' boost; 256 with none. */
  executionPriority() {
    let p = 256;
    for (let n = 1; n < this.count; n++) if (this.active[n]) p = Math.min(p, this.groupPriority(n));
    const cpu = this.cpu;
    if (cpu.basepri) p = Math.min(p, this.group(cpu.basepri));
    if (cpu.primask) p = Math.min(p, 0);
    if (cpu.faultmask) p = Math.min(p, -1);
    return p;
  }

  /** The pending, enabled exception of the highest priority (the lowest group, then subpriority, then number); 0
   *  with none. */
  highestPending() {
    let best = 0, bestGroup = 0, bestRaw = 0;
    for (let n = 1; n < this.count; n++) {
      if (!this.pending[n] || !this.enabled[n]) continue;
      const g = this.groupPriority(n), raw = n <= HARDFAULT ? g : this.priority[n];
      if (!best || g < bestGroup || (g === bestGroup && raw < bestRaw)) { best = n; bestGroup = g; bestRaw = raw; }
    }
    return best;
  }

  /** The exception to take now (it preempts the execution priority), or 0; with none, nothing is looked at again until
   *  something changes. */
  toTake() {
    const n = this.highestPending();
    if (n && this.groupPriority(n) < this.executionPriority()) return n;
    this.dirty = false;
    return 0;
  }

  /** Whether a sleep ends: WFI and WFE on a pending exception that would preempt with PRIMASK clear, WFE also on the
   *  event register (and, with SCR.SEVONPEND, on any newly pending one). */
  wakes(kind) {
    const cpu = this.cpu;
    if (kind === 'wfe' && cpu.event) { cpu.event = 0; return true; }
    const n = this.highestPending();
    if (!n) return false;
    const primask = cpu.primask;
    cpu.primask = 0;
    const p = this.executionPriority();
    cpu.primask = primask;
    return this.groupPriority(n) < p || (kind === 'wfe' && cpu.scs.sevOnPend);
  }

  // the requests

  /** Exception n made pending (an interrupt's, PendSV's, SysTick's, a software one's). */
  setPending(n) {
    if (n <= 0 || n >= this.count) return;
    if (!this.pending[n] && this.cpu.scs.sevOnPend) this.cpu.event = 1;
    this.pending[n] = 1;
    this.changed();
  }

  clearPending(n) {
    if (n <= 0 || n >= this.count) return;
    this.pending[n] = 0;
    this.changed();
  }

  /** External interrupt `irq`'s line: high, it is pending (and pending again on its return while it stays high). */
  setLevel(irq, high) {
    const n = IRQ0 + irq;
    this.level[n] = high ? 1 : 0;
    if (high && !this.active[n]) this.setPending(n);
  }

  /** External interrupt `irq` pulsed: pending once. */
  pulse(irq) { this.setPending(IRQ0 + irq); }

  /** An exception the program asks for synchronously (SVC): taken next, or a HardFault when it cannot preempt. */
  request(n) {
    if (this.groupPriority(n) >= this.executionPriority()) {
      this.forceHard(`${exceptionName(n)} at ${hex(this.cpu.pc)} with a priority that cannot preempt`);
      return;
    }
    this.setPending(n);
  }

  /** A debug event with no debugger (a BKPT): a HardFault, HFSR.DEBUGEVT. */
  debugEvent(why) {
    this.hfsr |= HFSR_DEBUGEVT;
    this.escalate(why);
  }

  /** A fault of the instruction at `pc` (its CFSR bit and address set): its exception pending, escalated to a
   *  HardFault (HFSR.FORCED) when disabled or unable to preempt, a lockup when the HardFault cannot preempt either. */
  fault(f, pc) {
    const cpu = this.cpu;
    this.cfsr |= 1 << f.bit;
    if (f.address !== null && f.kind === 'bus') { this.bfar = f.address; this.cfsr |= 1 << BFARVALID; }
    if (f.address !== null && f.kind === 'mem') { this.mmfar = f.address; this.cfsr |= 1 << MMARVALID; }
    cpu.say(`${exceptionName(f.exception)} at ${hex(pc)}: ${f.message}`);
    const n = f.exception;
    if (!(this.shcsr & ENABLE[n]) || this.groupPriority(n) >= this.executionPriority()) this.forceHard(f.message);
    else this.setPending(n);
  }

  forceHard(why) {
    this.hfsr |= HFSR_FORCED;
    this.escalate(why);
  }

  escalate(why) {
    if (this.executionPriority() <= -1) { this.cpu.stop(`a fault where a HardFault cannot be taken (${why})`); return; }
    this.setPending(HARDFAULT);
  }

  // the entry and the return

  /** Exception n taken, its return address `ret`: the frame stacked, the handler started. Its cycles. */
  enter(n, ret, tail = false) {
    const cpu = this.cpu;
    if (!tail) {
      try {
        const taken = this.pushStack(ret, n);
        if (!taken) return 1;
        n = taken;
      } catch (e) {
        if (!(e instanceof BusError)) throw e;
        this.cfsr |= 1 << STKERR;
        cpu.stop(`stacking for ${exceptionName(n)} failed: ${e.message} (a stack overflow?)`);
        return 1;
      }
    }
    let vector;
    try { vector = cpu.bus.read((cpu.scs.vtor + 4 * n) >>> 0, 4); } catch (e) {
      if (!(e instanceof BusError)) throw e;
      this.hfsr |= HFSR_VECTTBL;
      cpu.stop(`${exceptionName(n)}'s vector at ${hex(cpu.scs.vtor + 4 * n)} unreadable`);
      return 1;
    }
    cpu.ipsr = n;
    cpu.it = 0;
    cpu.control &= ~14;   // (SPSEL, FPCA, SFPA: the handler starts with no floating-point context)
    cpu.selectSp();
    cpu.t = vector & 1;
    cpu.pc = cpu.next = (vector & ~1) >>> 0;
    this.pending[n] = 0;
    this.active[n] = 1;
    cpu.monitor = null;
    cpu.event = 1;
    this.changed();
    return tail ? TAIL : ENTRY;
  }

  /** PushStack (B1.5.6): R0-R3, R12, LR, the return address and xPSR on the stack in use (and S0-S15, FPSCR with the
   *  FPU's context active); LR the EXC_RETURN. The exception then entered: n, or the one an ARMv8-M stack limit's
   *  violation derived (stackOverflow); 0 when that stopped the run. */
  pushStack(ret, n) {
    const cpu = this.cpu;
    const fp = cpu.fpu && (cpu.control & 4) && (cpu.scs.fpccr & 0x80000000);
    const size = fp ? 0x68 : 0x20;
    const align = cpu.scs.stackAlign && (cpu.r[13] & 4) ? 1 : 0;
    const frame = ((cpu.r[13] - size) & ~(cpu.scs.stackAlign ? 4 : 0)) >>> 0;
    const exc = (cpu.ipsr ? 0xfffffff1 : cpu.onPsp ? 0xfffffffd : 0xfffffff9) & (fp ? ~0x10 : ~0);
    const limit = cpu.v8 ? (cpu.onPsp ? cpu.v8.psplim : cpu.v8.msplim) >>> 0 : 0;
    if (frame < limit && !((cpu.scs.ccr & 0x400) && this.groupPriority(n) < 0)) return this.stackOverflow(frame, limit, exc, n);
    const words = [cpu.r[0], cpu.r[1], cpu.r[2], cpu.r[3], cpu.r[12], cpu.r[14], ret, (cpu.xpsr & ~(1 << 9)) | (align << 9)];
    if (fp) words.push(...cpu.fpu.s.subarray(0, 16), cpu.fpu.fpscr, 0);
    for (let i = 0; i < words.length; i++) cpu.bus.write(frame + 4 * i, 4, words[i]);
    cpu.r[13] = frame;
    cpu.r[14] = exc;
    if (fp) cpu.fpu.fpscr = cpu.fpu.fpdscr;
    return n;
  }

  /** A frame under its stack's limit (ARMv8-M's ExceptionEntry and DerivedLateArrival): the SP at the limit, nothing
   *  stacked, a UsageFault derived (STKOF; a HardFault, HFSR.FORCED, when the UsageFault is disabled). Of a higher
   *  priority than exception n, it is entered instead (n pending still), else it is pending; entering a HardFault or an
   *  NMI, a lockup. The exception entered, or 0. */
  stackOverflow(frame, limit, exc, n) {
    const cpu = this.cpu;
    this.cfsr |= 1 << STKOF;
    const why = `stacking for ${exceptionName(n)} at ${hex(frame)}, under the stack's limit ${hex(limit)} (a stack overflow)`;
    if (this.groupPriority(n) < 0) { cpu.stop(why); return 0; }
    const derived = this.shcsr & ENABLE[USAGEFAULT] ? USAGEFAULT : HARDFAULT;
    if (derived === HARDFAULT) this.hfsr |= HFSR_FORCED;
    cpu.say(`${exceptionName(derived)}: ${why}`);
    cpu.r[13] = limit;
    cpu.r[14] = exc;
    if (this.groupPriority(derived) < this.groupPriority(n)) return derived;
    this.setPending(derived);
    return n;
  }

  /** An exception's return (B1.5.8) on EXC_RETURN `value`: tail-chained to a pending exception that preempts the
   *  context returned to, else the frame unstacked. Its cycles. */
  exit(value) {
    const cpu = this.cpu;
    const returning = cpu.ipsr;
    const kind = value & 15;
    if ((value & 0x0fffffe0) !== 0x0fffffe0 || (!(value & 0x10) && !cpu.fpu) || ![1, 9, 13].includes(kind)) {
      this.fault(new Fault('usage', INVPC, `exception return with EXC_RETURN ${hex(value)}`), cpu.pc);
      return 0;
    }
    this.active[returning] = 0;
    if (returning !== NMI) cpu.faultmask = 0;
    if (this.level[returning]) this.pending[returning] = 1;
    this.changed();
    const next = this.highestPending();
    // the context returned to: its execution priority, now that `returning` is not active
    if (next && this.groupPriority(next) < this.executionPriority()) {
      cpu.r[14] = value;
      return this.enter(next, 0, true);
    }
    cpu.ipsr = 0;
    cpu.control = kind === 13 ? cpu.control | 2 : cpu.control & ~2;
    if (kind !== 1) cpu.selectSp();
    else cpu.ipsr = 1;   // (handler mode until the frame's IPSR is read)
    const fp = !(value & 0x10);
    let words;
    try {
      words = [];
      for (let i = 0; i < (fp ? 26 : 8); i++) words.push(cpu.bus.read((cpu.r[13] + 4 * i) >>> 0, 4));
    } catch (e) {
      if (!(e instanceof BusError)) throw e;
      this.cfsr |= 1 << UNSTKERR;
      cpu.stop(`unstacking failed: ${e.message}`);
      return 0;
    }
    const psr = words[7];
    cpu.r[13] = (cpu.r[13] + (fp ? 0x68 : 0x20) + (cpu.scs.stackAlign && (psr & (1 << 9)) ? 4 : 0)) >>> 0;
    if (fp) { cpu.fpu.s.set(words.slice(8, 24)); cpu.fpu.fpscr = words[24]; }
    const fpBits = cpu.v8 ? 12 : 4;   // FPCA (and ARMv8-M's SFPA)
    if (cpu.fpu) cpu.control = fp ? cpu.control | fpBits : cpu.control & ~fpBits;
    for (let i = 0; i < 4; i++) cpu.r[i] = words[i];
    cpu.r[12] = words[4];
    cpu.r[14] = words[5];
    cpu.xpsr = psr & ~(1 << 9);
    cpu.pc = cpu.next = (words[6] & ~1) >>> 0;
    cpu.monitor = null;
    cpu.event = 1;
    if (cpu.ipsr === 0 && cpu.scs.sleepOnExit) cpu.sleeping = 'wfi';
    return EXIT;
  }
}
