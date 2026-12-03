// silinx-cortexm - the core's halting debug (#6647, phase 4), as a debug probe sees it over SWD (C1.6 of the ARMv7-M
// ARM): DHCSR (0xE000EDF0: C_DEBUGEN, C_HALT, C_STEP, C_MASKINTS written with DBGKEY 0xA05F; S_REGRDY, S_HALT,
// S_SLEEP, S_LOCKUP, S_RETIRE_ST and S_RESET_ST read), DCRSR and DCRDR (0xE000EDF4, 0xE000EDF8: a core register
// transferred while halted) and DEMCR's VC_CORERESET (scs.js: the core halted as it leaves a reset). The debug
// registers are reset by a power-on reset alone: a system reset (AIRCR's SYSRESETREQ) keeps them, as a probe relies on.
// Halted, the core runs nothing (cpu.halted, as a breakpoint's); C_HALT cleared, it resumes at its PC.

const DBGKEY = 0xa05f;
const C_DEBUGEN = 1, C_HALT = 2, C_STEP = 4, C_MASKINTS = 8;
const S_REGRDY = 1 << 16, S_HALT = 1 << 17, S_SLEEP = 1 << 18, S_LOCKUP = 1 << 19, S_RETIRE_ST = 1 << 24, S_RESET_ST = 1 << 25;

export class HaltDebug {
  constructor(cpu) {
    this.cpu = cpu;
    this.control = 0;        // DHCSR's C_ bits
    this.dcrdr = 0;
    this.resetSeen = true;   // S_RESET_ST: a reset since DHCSR was last read (the power-on's)
    this.cyclesRead = 0;     // the core's cycles when DHCSR was last read (S_RETIRE_ST: it ran since)
  }

  /** fn's bus accesses made as a probe's (the DAP's AHB-AP: privileged, whatever the core's mode). */
  probe(fn) {
    const cpu = this.cpu, was = cpu.probing;
    cpu.probing = true;
    try { return fn(cpu.bus); } finally { cpu.probing = was; }
  }

  get enabled() { return (this.control & C_DEBUGEN) !== 0; }

  /** The core reset (cpu.reset): halted as it leaves the reset when DEMCR's VC_CORERESET asks it and debug is on. */
  afterReset() {
    this.resetSeen = true;
    if (this.enabled && (this.cpu.scs.demcr & 1)) this.halt('reset');
  }

  halt(reason) {
    const cpu = this.cpu;
    if (!cpu.halted) cpu.halted = { reason, pc: cpu.pc };
    cpu.next = cpu.pc;
  }

  /** DHCSR read: the control bits and the core's status (S_RESET_ST and S_RETIRE_ST cleared by the read). */
  readDhcsr() {
    const cpu = this.cpu;
    let v = this.control | S_REGRDY;
    if (cpu.halted) v |= S_HALT;
    if (cpu.sleeping) v |= S_SLEEP;
    if (cpu.lockup) v |= S_LOCKUP;
    if (cpu.cycles !== this.cyclesRead) v |= S_RETIRE_ST;
    if (this.resetSeen) v |= S_RESET_ST;
    this.resetSeen = false;
    this.cyclesRead = cpu.cycles;
    return v >>> 0;
  }

  /** DHCSR written: ignored without DBGKEY in its top half. */
  writeDhcsr(value) {
    if ((value >>> 16) !== DBGKEY) return;
    const cpu = this.cpu;
    this.control = value & (C_DEBUGEN | C_HALT | C_STEP | C_MASKINTS);
    if (!this.enabled) { this.control = 0; if (cpu.halted?.reason !== 'breakpoint') cpu.halted = null; return; }
    if (this.control & C_HALT) { this.halt('debug'); return; }
    if (!cpu.halted) return;
    cpu.halted = null;
    if (this.control & C_STEP) { cpu.step(); this.halt('step'); }
  }

  /** DCRSR written: register REGSEL read into DCRDR, or DCRDR written into it (REGWnR), the core halted. */
  writeDcrsr(value) {
    const cpu = this.cpu, sel = value & 0x7f, write = (value & 0x10000) !== 0;
    if (!cpu.halted) { cpu.say('DCRSR written while the core runs: no register transferred (halt it first, DHCSR\'s C_HALT)', 'dcrsr-run'); return; }
    if (write) this.setRegister(sel, this.dcrdr >>> 0);
    else this.dcrdr = this.register(sel);
  }

  /** Core register `sel` (DCRSR's REGSEL): R0-R12, SP, LR, the return address (the PC), xPSR, MSP, PSP, and CONTROL,
   *  FAULTMASK, BASEPRI, PRIMASK together (20); the FPSCR (33) and S0-S31 (64-95) of a Cortex-M4F. */
  register(sel) {
    const cpu = this.cpu;
    if (sel <= 14) return cpu.r[sel] >>> 0;
    if (sel === 15) return cpu.pc >>> 0;
    if (sel === 16) return cpu.xpsr;
    if (sel === 17) return cpu.msp >>> 0;
    if (sel === 18) return (cpu.onPsp ? cpu.r[13] : cpu.otherSp) >>> 0;
    if (sel === 20) return ((cpu.control << 24) | (cpu.faultmask << 16) | (cpu.basepri << 8) | cpu.primask) >>> 0;
    if (cpu.fpu && sel === 33) return cpu.fpu.fpscr >>> 0;
    if (cpu.fpu && sel >= 64 && sel < 96) return cpu.fpu.s[sel - 64] >>> 0;
    cpu.say(`DCRSR's REGSEL ${sel} names no register: it reads 0`, `regsel${sel}`);
    return 0;
  }

  setRegister(sel, v) {
    const cpu = this.cpu;
    if (sel <= 12 || sel === 14) cpu.r[sel] = v;
    else if (sel === 13) cpu.r[13] = v & ~3;
    else if (sel === 15) { cpu.pc = v & ~1; cpu.next = cpu.pc; if (cpu.halted) cpu.halted.pc = cpu.pc; }
    else if (sel === 16) cpu.xpsr = v;
    else if (sel === 17) { if (cpu.onPsp) cpu.otherSp = v & ~3; else cpu.r[13] = v & ~3; }
    else if (sel === 18) { if (cpu.onPsp) cpu.r[13] = v & ~3; else cpu.otherSp = v & ~3; }
    else if (sel === 20) {
      cpu.primask = v & 1; cpu.basepri = (v >>> 8) & 0xff; cpu.faultmask = (v >>> 16) & 1; cpu.control = (v >>> 24) & 7;
      cpu.selectSp();
      cpu.exceptions.changed();
    } else if (cpu.fpu && sel === 33) cpu.fpu.fpscr = v;
    else if (cpu.fpu && sel >= 64 && sel < 96) cpu.fpu.s[sel - 64] = v;
    else cpu.say(`DCRSR's REGSEL ${sel} names no register: the write is ignored`, `regsel${sel}`);
  }
}
