// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A System's Zynq PS run instruction by instruction (#4690; docs/SPECIFICATION.md, Zynq): the node `<id>_ps` of
// core/bench-sim-zynq.js, with the same pins and the same registers (PsNode), its program the ELF Compile PS Program made,
// run by the Cortex-A9 emulator (core/zynq-ps-arm.js) in place of its C by the interpreter: the device's `psEngine: 'arm'`.
// Its debugger is the other processors' (breakpoints, steps, its call stack, its memory: core/bench-debug.js), its program's
// lines its ELF's (core/zynq-ps-debug.js). The emulator stops after any instruction, so it needs no Worker and no SharedArrayBuffer, and its state is saved as the
// other engines' (its inputs replayed on a new one). An exception the program meets (not its own SVC) is a warning; an instruction the
// emulator has not, or an access the PS's model has not, ends the program, said with its address.
//
//   const node = new ZynqPsArmNode({ id: 'zybo_ps', ps: nodePs(n), program: { name: '….elf', data: bytes }, pl, emio });
//
// Isomorphic ES module, no DOM.
import { IRQ_PIN, irqTrip } from './bench-ps-pl.js';
import { PsNode } from './bench-sim-zynq.js';
import { PsArm } from './zynq-ps-arm.js';
import { PsCalls } from './zynq-ps-debug.js';
import { PsCode } from './zynq-ps-code.js';
import { memoryRows } from './bench-debug.js';
import { psMemory } from './zynq-ps-memory.js';

/** What the emulated PS models and what it does not (the node contract's fidelity notes, #5499). */
export const PS_ARM_FIDELITY = [
  { kind: 'models', text: 'a Zynq\'s processing system: the program\'s compiled ARM and Thumb instructions run one by one on a Cortex-A9, in the on-chip memory (or its board\'s DDR, its bytes only), with its modes and exceptions; its memory-mapped registers the PS\'s model\'s (its UART, GPIO banks 0, 2 and 3, M_AXI_GP0\'s window, the interrupt controller\'s of the PL\'s IRQ_F2P[0]), the PS as Silinx\'s ps7_init sets it up' },
  { kind: 'approximates', text: 'the program\'s timing: each instruction one clock of the Cortex-A9, not its real cycles; the UART\'s frames at the baud its registers make; a function in the PL cycle by cycle at FCLK0, the AXI transfers of its registers taking no time; the PL\'s interrupt reaching the program 1 µs late' },
  { kind: 'omits', text: 'the floating-point and NEON instructions (one stops the run, said), the caches, the MMU and the DDR\'s controller, the other interrupts, the second core, the UART\'s receiver, the PS\'s other peripherals (an access to one stops the run, said)' },
];

// its registers in the waves, R0..R14 (R13 its SP, R14 its LR), those of the mode it is in
const REG_NAMES = [...Array.from({ length: 13 }, (_, i) => `R${i}`), 'SP', 'LR'];

export class ZynqPsArmNode extends PsNode {
  /** PsNode's; program: { name, data } (its ELF's bytes), and in a debugged run its vars, debug and breaks
   *  (core/zynq-ps-debug.js psNodeDebug's, core/bench-breaks.js nodeBreaks'); pass: PsArm's. */
  constructor({ program, pass = true, ...o }) {
    super({ ...o, fidelity: PS_ARM_FIDELITY });
    const pl = this.pl && { read: (off, t) => BigInt(this.plRead(off, t)), write: (off, value, t) => this.plWrite(off, value, t) };
    // (what the program drove before it reads its lines: one both ways reads its own)
    const emio = this.emio.size ? { until: () => Infinity, read: (bank, t) => { this.take(t); return this.emioRead(bank, t); } } : null;
    this.sent = 0;
    // (its program's variables and registers in the waves; its debugger: its program then run instruction by instruction)
    this.vars = program?.vars ?? [];
    this.data = program?.debug?.data ?? [];
    this.onVar = null;
    this.onReg = null;
    this.dbg = new PsCalls(program);
    this.elf = program?.data ?? null;
    this.code = null;   // (its instructions, read when it first stops: psCode())
    this.hit = null;
    try { this.run = new PsArm({ ps: this.ps, elf: program?.data, pl, emio, pass, irq: this.pl?.irq ? { trip: irqTrip(this.pl.fclkHz) } : null }); } catch (e) {
      this.finished = 'error';
      this.log.push({ kind: 'error', time: 0, text: `its program ${program?.name ?? '(none)'}: ${e.message}` });
    }
  }

  // what the program did since the last call, given to the pins (the model's lists emptied, but its UART's bytes: it
  // reads the last ones; its writes of the PL are made as they come)
  take(t, end = null) {
    const m = this.run.model, bytes = m.uart.bytes.slice(this.sent);
    this.sent = m.uart.bytes.length;
    m.pl.length = 0;
    this.took([{ bytes, gpio: m.gpio.splice(0), emio: m.emio.splice(0), writes: [], end, vt: this.run.time }], t);
  }

  /** PsNode's; its PL's interrupt too (#4692), at the time it is given. */
  setPin(name, value) {
    super.setPin(name, value);
    if (name === IRQ_PIN) this.run?.interrupt(!!value);
  }

  engineTo(t) {
    const dbg = this.dbg;
    if (dbg.halted) return null;   // (stopped: it catches up once resumed)
    if (dbg.active || this.onVar || this.onReg) this.debugTo(t); else this.run.runTo(t);
    this.engineAt = this.run.time;
    for (const x of this.run.messages()) this.log.push({ kind: 'warning', time: x.time, text: `its program: ${x.text}` });
    this.take(t, this.run.error ? { error: this.run.error } : null);
    return null;
  }

  // the program run instruction by instruction to t: a breakpoint before one, a step after one, never in a sleep; its
  // variables and registers checked after each
  debugTo(t) {
    const dbg = this.dbg;
    let pc0 = 0, sp0 = 0, n0 = 0;
    this.run.runTo(t, (cpu) => {
      const where = dbg.active && !cpu.sleeping ? dbg.check(cpu.pc) : null;
      if (where) { dbg.halted = true; this.hit = { pc: cpu.pc, t: this.run.time, ...where }; return true; }
      pc0 = cpu.pc; sp0 = cpu.r[13]; n0 = cpu.instructions;
      return false;
    }, (cpu) => {
      // (asleep, nothing ran; a loop of one instruction, `for (;;);`, ran it and is back at it)
      if (dbg.active && (cpu.pc !== pc0 || cpu.instructions !== n0)) dbg.after(pc0, sp0, cpu.pc, cpu.r[14], cpu.instructions === n0);
      if (this.onVar) for (let i = 0; i < this.vars.length; i++) { const x = this.varValue(this.vars[i]); if (x !== this.varLast[i]) { this.varLast[i] = x; this.onVar(this.vars[i].name, this.run.time, x); } }
      if (!this.onReg) return;
      const last = this.regLast, r = cpu.r, flags = cpu.cpsr >>> 0;
      for (let i = 0; i < 15; i++) if (r[i] !== last[i]) { last[i] = r[i]; this.onReg?.(REG_NAMES[i], this.run.time, r[i]); }
      if (flags !== last[15]) { last[15] = flags; this.onReg?.('CPSR', this.run.time, flags); }
    });
  }

  // a byte of its memory; a variable's value now, little-endian
  byte(a) { return this.run.cpu.bus.read(a, 1); }
  varValue(v) { let x = 0; for (let k = v.size - 1; k >= 0; k--) x = x * 256 + this.byte(v.addr + k); return x; }

  /** Its variables' changes from now on (a Simulate run's waves): `on(name, t, value)` each, from its value now. */
  watchVars(on) {
    if (!this.run || !this.vars.length) return;
    this.varLast = this.vars.map((v) => this.varValue(v));
    this.vars.forEach((v, i) => on(v.name, this.now, this.varLast[i]));
    this.onVar = on;
  }

  /** Its registers in the waves: [name, width] each (its PC left out: it changes at every instruction). */
  regNames() { return this.run ? [...REG_NAMES, 'CPSR'].map((n) => [n, 32]) : []; }

  /** Its registers' changes from now on: `on(name, t, value)` each, from its value now; none (null): no more. */
  watchRegs(on) {
    this.onReg = this.run ? on : null;
    if (!this.onReg) return;
    const c = this.run.cpu;
    this.regLast = [...c.r.slice(0, 15), c.cpsr >>> 0];
    this.regNames().forEach(([n], i) => on(n, this.now, this.regLast[i]));
  }

  /** Its registers now: R0..R12, SP, LR (its mode's), PC, CPSR. */
  registers() {
    if (!this.run) return null;
    const c = this.run.cpu;
    return { ...Object.fromEntries(REG_NAMES.map((n, i) => [n, c.r[i]])), PC: c.pc, CPSR: c.cpsr >>> 0 };
  }

  /** The stop since the last call ({ pc, t (ps), file, line }), or null: the scheduler's (core/bench-sim.js). */
  takeBreak() { const h = this.hit; this.hit = null; return h; }

  /** Run again after a stop (core/bench-debug.js resume's: on, a step, to a line), or { error }. */
  resume(o = {}) { return this.dbg.resume(o, this.run.cpu.pc); }

  /** Stop before the next instruction (Pause). */
  pause() { this.dbg.pause(); }

  /** Whether its program can be debugged (its ELF's lines), and whether it is now (the scheduler's windows narrowed). */
  debuggable() { return !!this.run && !this.ended && this.dbg.lineOf.size > 0; }
  debugging() { return this.dbg.breaks.size > 0 || this.dbg.addresses.size > 0 || !!this.dbg.mode; }

  // its program's instructions (core/zynq-ps-code.js), as the memory has them
  psCode() { return this.code ??= new PsCode(this.elf, { byte: (a) => this.byte(a), ...this.memory() }); }
  // its program's memory: { start, end }
  memory() { const { start, end } = psMemory(this.ps); return { start, end }; }

  /** A breakpoint at the instruction of an address, set (`on`) or cleared, for this run: null, or { error }. */
  breakAt(addr, on = true) {
    if (on && !(this.run && this.psCode().starts(addr))) return { error: `no instruction of its program starts at 0x${Number(addr).toString(16)}` };
    if (on) this.dbg.addresses.add(addr); else this.dbg.addresses.delete(addr);
    return null;
  }

  /** Where it stopped, for the debugger's panels: its call stack, the instructions around its PC, and its memory's
   *  rows of its globals and its stack's top (its SP the last word pushed). */
  debugState() {
    const c = this.run.cpu, d = this.dbg, { start, end } = this.memory();
    const code = this.psCode().rows(c.pc, { thumb: !!c.psr.t, it: c.psr.it, lines: d.lineOf, breaks: d.breaks, addresses: d.addresses });
    return { stack: d.stack(c.pc), code, memory: memoryRows((a) => this.byte(a), { labels: this.data, sp: c.r[13] - 1, down: true, start, end: end - 1 }) };
  }
}
