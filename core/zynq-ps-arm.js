// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A Zynq PS's compiled program run instruction by instruction (#4690): its ELF, loaded in the on-chip memory as over JTAG,
// run by the Cortex-A9 emulator (packages/silinx-cortexa) on the registers of the PS's model (core/zynq-ps-sim.js): the
// very ones the C interpreter's run has (core/zynq-ps-engine.js), so that the two can be compared. Its memory map
// (UG585, a reset's): the OCM's three low blocks at 0, its last one at 0xFFFF0000; every other address the model's, which
// ends the run, said, where it has no register. A program linked in the DDR (#4692: its PS's `mem`) has its bytes there, from
// 0x00100000, and the rest of the DDR the model's. One clock of the Cortex-A9 an instruction, assumed.
//
// Where a program sees more than the interpreter's: an access of a byte or a halfword of a register. A read takes its
// bytes of the word's; a write is the UART's FIFO's only (a byte, its low one), another ends the run: the model's
// registers are written whole. What it does not model: the memory's contents after a reset (here 0: on the chip they are
// not defined), the DDR's controller and its times, the caches, the interrupts but the PL's IRQ_F2P[0] (`irq`, #4692:
// core/zynq-ps-gic.js), and the PS's other peripherals.
//
//   const run = new PsArm({ ps: nodePs(n), elf, pl, emio });
//   run.runTo(1e9);              // to 1 ms, in ps: run.model's uart.bytes, gpio, emio, pl
//   run.error; run.messages();   // what ended it, or null; its exceptions, each { time, text }
//
// In a bench's run: core/bench-sim-zynq-arm.js. Isomorphic ES module, no DOM.
import { Bus, Cpu, Idle } from '../packages/silinx-cortexa/src/index.js';
import { Stop } from './c-interp.js';
import { UART_BASE } from './zynq-ps.js';
import { psElf } from './zynq-ps-compile.js';
import { OCM, psMemory } from './zynq-ps-memory.js';
import { PsGic } from './zynq-ps-gic.js';
import { modelWatch, psModel } from './zynq-ps-sim.js';

/** The OCM's last block, high after a reset (the boot ROM keeps CPU 1 waiting there: not in it here). */
const OCM_HIGH = 0xFFFF0000;
const FIFO = 0x30, MB = 2 ** 20;
const hex = (a) => `0x${(a >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;

export class PsArm {
  /** ps: the board's PS (nodePs); elf: its program's bytes (an error thrown when it is not one of its memory's: the OCM, the DDR); pl, emio:
   *  the PL's registers and lines, psModel's; pass: its waits passed without running each turn (#10589), or not (a test's reference);
   *  irq: { trip }, its register map's interrupt (PsGic's; its line interrupt()), or null: none. */
  constructor({ ps, elf, pl = null, emio = null, pass = true, irq = null }) {
    const mem = psMemory(ps), e = mem.error ? mem : psElf(elf, mem);
    if (e.error) throw new Error(e.error);
    const gic = this.gic = irq && new PsGic(irq);
    const m = this.model = psModel(ps, { pl: gic && pl ? this.told(pl) : pl, emio, gic }), fifo = UART_BASE[ps.uart.id] + FIFO;
    this.error = null;
    this.said = 0;
    const bus = new Bus(), watch = modelWatch(m);
    bus.memory('the on-chip memory', OCM.start, OCM.end - OCM.start);
    bus.memory('the on-chip memory\'s last block', OCM_HIGH, 0x10000);
    // (in the DDR, the megabytes the program takes, its .bss and stack in them; the others are the model's, kept as written)
    const top = Math.max(...e.segments.map((s) => s.addr + s.memsz)), ddrEnd = mem.id ? Math.min(mem.end, Math.ceil(top / MB) * MB) : null;
    if (mem.id) bus.memory(mem.name, mem.start, ddrEnd - mem.start);
    for (const s of e.segments) bus.load(s.addr, s.bytes);
    // (every other address: the PS's registers, and the DDR past the program's)
    const registers = (name, base, end) => bus.device(name, base, end - base, {
      // (the word read whole, the core taking its bytes)
      read: (off, size) => {
        const a = base + off, word = a - (a % 4), v = Number(m.read(word, 4, this.cpu.cycles));
        watch.read(word, this.cpu.cycles);
        if (gic) this.ask();
        return size === 4 ? v : (v >>> (8 * (a % 4))) & (size === 2 ? 0xffff : 0xff);
      },
      write: (off, size, value) => {
        const a = base + off;
        if (size !== 4 && a !== fifo && !m.inDdr(a)) throw new Stop(`the program writes ${size === 1 ? 'a byte' : 'a halfword'} at ${hex(a)}: the PS's model has its registers written as words only (but its UART's FIFO)`);
        m.write(a, size, BigInt(value), this.cpu.cycles);
        if (gic) this.ask();
      },
    });
    registers('the PS\'s registers', OCM.end, mem.id ? mem.start : OCM_HIGH);
    if (mem.id) registers('the PS\'s registers past the program', ddrEnd, OCM_HIGH);
    this.cpu = new Cpu({ bus, pc: e.entry });
    this.idle = pass ? new Idle(this.cpu, watch) : null;
  }

  // the PL's registers, a write of the program's told to the interrupt controller
  told(pl) {
    return { read: (off, t) => pl.read(off, t), write: (off, value, t) => { pl.write(off, value, t); this.gic.wrote(t, this.cpu.psr.i); } };
  }

  // the CPU's IRQ line as the interrupt controller has it now
  ask() { this.cpu.irq = this.gic.asks(this.time); }

  /** The PL's interrupt's level from now on (IRQ_F2P[0]). */
  interrupt(high) { this.gic.set(high); this.ask(); }

  /** Its time, in ps. */
  get time() { return Math.round(this.cpu.cycles * this.model.cyclePs); }

  /** Runs to `t` (ps) or until its error; the program's end is a wait for ever, as on the chip. `each` (a debugger's): called
   *  before each instruction, or each stretch of sleep, true to stop there; `then`: after it. */
  runTo(t, each = null, then = null) {
    // (the PL's line looked at again from a time on the way: run to it first. A write of the program's may give that time as it
    // runs, its `trip` later: no stretch longer, so that it is never inside one, whatever the caller's windows)
    for (const gic = this.gic; gic;) {
      this.ask();
      const now = this.time, at = Math.min(gic.until > now ? gic.until : Infinity, gic.trip > 0 ? now + gic.trip : Infinity);
      if (!(at < t)) break;
      if (!this.runOn(at, each, then)) return;   // (stopped before it)
    }
    this.runOn(t, each, then);
  }

  // whether it got there
  runOn(t, each, then) {
    const cpu = this.cpu, last = Math.ceil(t / this.model.cyclePs), n = last - cpu.cycles;
    if (this.error || n <= 0) return !this.error;
    try {
      if (!each) (this.idle ?? cpu).run(n);
      else {
        const end = cpu.cycles + n;
        while (cpu.cycles < end && !cpu.stopped && !cpu.halted) {
          if (each(cpu)) break;
          cpu.step(end - cpu.cycles);
          then(cpu);
        }
        cpu.catchUp();
      }
      if (cpu.stopped) this.error = cpu.stopped.reason;
    } catch (e) {
      if (!(e instanceof Stop)) throw e;
      this.error = `${e.message}, by the instruction at ${hex(cpu.pc)}`;
    }
    return !this.error && cpu.cycles >= last;
  }

  /** The exceptions taken since the last call: { time, text }. */
  messages() {
    const l = this.cpu.log.slice(this.said).filter((x) => !this.cpu.stopped || !x.message.startsWith('stopped: '));
    this.said = this.cpu.log.length;
    return l.map((x) => ({ time: Math.round(x.cycles * this.model.cyclePs), text: x.message }));
  }
}

/** The program `elf` run on PS `ps` up to `untilNs` of its time, or until an error: runPs's result, but for the
 *  interpreter's own (its diagnostics, its output), and with the exceptions it took. */
export function runPsElf(elf, { ps, untilNs = 1e6, pl = null, emio = null } = {}) {
  const run = new PsArm({ ps, elf, pl, emio }), m = run.model;
  run.runTo(untilNs * 1000);
  return { ok: !run.error, error: run.error ? { message: run.error } : null, messages: run.messages(), uart: { baud: m.baud(), bytes: m.uart.bytes },
    gpio: m.gpio, emio: m.emio, pl: m.pl, steps: run.cpu.cycles, time: run.time };
}
