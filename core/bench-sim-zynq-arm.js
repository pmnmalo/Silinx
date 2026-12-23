// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A System's Zynq PS run instruction by instruction (#4690; docs/SPECIFICATION.md, Zynq): the node `<id>_ps` of
// core/bench-sim-zynq.js, with the same pins and the same registers (PsNode), its program the ELF Compile PS Program made,
// run by the Cortex-A9 emulator (core/zynq-ps-arm.js) in place of its C by the interpreter: the device's `psEngine: 'arm'`.
// The emulator stops after any instruction, so it needs no Worker and no SharedArrayBuffer, and its state is saved as the
// other engines' (its inputs replayed on a new one). An exception the program meets (not its own SVC) is a warning; an instruction the
// emulator has not, or an access the PS's model has not, ends the program, said with its address.
//
//   const node = new ZynqPsArmNode({ id: 'zybo_ps', ps: nodePs(n), program: { name: '….elf', data: bytes }, pl, emio });
//
// Isomorphic ES module, no DOM.
import { PsNode } from './bench-sim-zynq.js';
import { PsArm } from './zynq-ps-arm.js';

/** What the emulated PS models and what it does not (the node contract's fidelity notes, #5499). */
export const PS_ARM_FIDELITY = [
  { kind: 'models', text: 'a Zynq\'s processing system: the program\'s compiled ARM and Thumb instructions run one by one on a Cortex-A9, in the on-chip memory, with its modes and exceptions; its memory-mapped registers the PS\'s model\'s (its UART, GPIO banks 0, 2 and 3, M_AXI_GP0\'s window), the PS as Silinx\'s ps7_init sets it up' },
  { kind: 'approximates', text: 'the program\'s timing: each instruction one clock of the Cortex-A9, not its real cycles; the UART\'s frames at the baud its registers make; a function in the PL cycle by cycle at FCLK0, the AXI transfers of its registers taking no time' },
  { kind: 'omits', text: 'the floating-point and NEON instructions (one stops the run, said), the caches, the MMU and the DDR, interrupts, the second core, the UART\'s receiver, the PS\'s other peripherals (an access to one stops the run, said)' },
];

export class ZynqPsArmNode extends PsNode {
  /** PsNode's; program: { name, data } (its ELF's bytes). */
  constructor({ program, ...o }) {
    super({ ...o, fidelity: PS_ARM_FIDELITY });
    const pl = this.pl && { read: (off, t) => BigInt(this.plRead(off, t)), write: (off, value, t) => this.plWrite(off, value, t) };
    // (what the program drove before it reads its lines: one both ways reads its own)
    const emio = this.emio.size ? { read: (bank, t) => { this.take(t); return this.emioRead(bank, t); } } : null;
    this.sent = 0;
    try { this.run = new PsArm({ ps: this.ps, elf: program?.data, pl, emio }); } catch (e) {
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

  engineTo(t) {
    this.run.runTo(t);
    this.engineAt = this.run.time;
    for (const x of this.run.messages()) this.log.push({ kind: 'warning', time: x.time, text: `its program: ${x.text}` });
    this.take(t, this.run.error ? { error: this.run.error } : null);
    return null;
  }
}
