// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What a debugger knows of a Zynq PS's compiled program (#4690, after #7068's STM32: core/stm32-debug.js): the ELF Compile
// PS Program made, with -g, read for its lines (its C's and its assembly's, by the project's file: its build folder's
// src/…; Silinx's own startup code has none, so it takes no breakpoint), its routines and its globals, its writable data in
// its memory (the on-chip one, or the DDR, #4692). Its call stack (PsCalls): the Cortex-M's debugger's, but an exception of a Cortex-A returns where its handler
// says: to its instruction (tried again) or past it (an SVC's, one skipped). Isomorphic module.
import { elfSections, elfSymbols } from './elf-dwarf.js';
import { ArmCalls, elfDebug, isArmElf } from './stm32-debug.js';
import { psProgram } from './zynq-ps-compile.js';

const SHF_WRITE = 1;

/** What a debugger knows of the FPGA device `node`'s PS program, `bytes` its ELF, `files` the project's paths: { file, vars
 *  (its globals of up to 4 bytes), data, routines, code, lines }, programDebug's shape (core/program-vars.js), or null (no
 *  line of the project's). */
export function psNodeDebug(node, files, bytes) {
  const prog = psProgram(node, files);
  if (prog.error || !isArmElf(bytes)) return null;
  const names = Object.fromEntries(prog.sources.map((f) => [`src/${f.slice(prog.dir.length + 1)}`, f]));
  // (the program's memory; the on-chip one starts at 0: code of the user's own startup or linker script there is the program's, not one the linker left out)
  const d = elfDebug(bytes, names, { ram: [prog.memory.start, prog.memory.end], zero: !!(prog.startup || prog.script) });
  if (!d) return null;
  const secs = elfSections(bytes), writable = new Set(elfSymbols(bytes).filter((s) => secs[s.section]?.flags & SHF_WRITE).map((s) => `${s.name}@${s.value}`));
  const data = d.data.filter((v) => writable.has(`${v.name}@${v.addr}`));
  return { file: d.file, vars: data.filter((v) => v.size <= 4), data, routines: d.routines, code: {}, lines: d.lines };
}

/** A Cortex-A9's debugger: ArmCalls', its exceptions' returns their handlers'; and by instruction: a step of one
 *  (`mode: 'instruction'`), and breakpoints by address (`addresses`), its run's alone: another compilation's instructions are
 *  at other addresses. Such a stop says it is one (`instruction`), its line the one the instruction is of. */
export class PsCalls extends ArmCalls {
  constructor(firmware) { super(firmware); this.addresses = new Set(); }

  get active() { return super.active || this.addresses.size > 0; }

  check(pc) {
    if (this.skip || this.breaks.has(pc) || !(this.mode?.kind === 'instruction' || this.addresses.has(pc))) return super.check(pc);
    return this.stop(pc, { ...this.lineAt(pc), instruction: true });
  }

  resume(o = {}, pc = null) {
    if (o.step || o.mode !== 'instruction') return super.resume(o, pc);
    this.halted = false; this.skip = true; this.mode = { kind: 'instruction' };
    return null;
  }

  after(pc0, sp0, pc, lr, taken = false) {
    // (the next instruction, or itself again: neither a call nor a return, most of a program's)
    if (!taken && (pc === pc0 + 4 || pc === pc0 + 2 || pc === pc0)) { if (this.mode) this.mode.ran = true; return; }
    if (!taken) {
      // (an exception's frame: back at its instruction, or at the next one, 2 or 4 bytes on)
      const k = this.frames.findLastIndex((x) => x.taken && pc >= x.from && pc <= x.from + 4);
      if (k >= 0) { if (this.mode) this.mode.ran = true; this.frames.length = k; return; }
    }
    super.after(pc0, sp0, pc, lr, taken);
    if (taken) this.frames.at(-1).taken = true;
  }
}
