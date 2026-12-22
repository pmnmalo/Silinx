// silinx-riscv - the cores (#9232): what differs from one RISC-V chip to another, so that cpu.js has none of it.
//
//   isa: { a }        the extensions besides I, M, C, Zicsr and Zifencei, which every core here has
//   misaligned        a load or a store at an address that is no multiple of its size: done, or an exception
//   mtvec             { reset, write(v) -> what it keeps }
//   causeMask         the bits of mcause a program can write
//   mretMpie          mstatus.MPIE after an MRET (the standard's: true)
//   timing            cycles: load, store, mul, div, jump (and a taken branch), interrupt (its entry), trap (an exception's)
//   without, csrs     the standard registers it has not; its own
import { Esp32c3Csrs } from './esp32c3-csrs.js';

export const CORES = {
  /** The standard's machine and user modes, with the A extension, as a small RV32IMAC core has them. */
  rv32imac: {
    isa: { a: true },
    misaligned: false,
    mtvec: { reset: 0, write: (v) => v & ~2 },   // (direct or vectored; the reserved modes read as these)
    mretMpie: true,
    mprv: true,
    timing: { load: 1, store: 1, mul: 1, div: 33, jump: 2, interrupt: 2, trap: 2 },
  },

  /** Espressif's core in the ESP32-C3, RV32IMC: its Technical Reference Manual (version 1.4), chapter 1. mtvec is
   *  vectored only, at a multiple of 256; interrupts have the codes 1 to 31 of its own controller, with no mie and no
   *  mip; an MRET leaves MPIE at 0; its performance counter is mpccr. The manual lists no misaligned exception (1.4.2,
   *  mcause), so a misaligned access is done. Its interrupts' latency is the manual's 4 cycles (chapter 1.5); it gives no
   *  table of the instructions' cycles: the jumps' and the divisions' here are assumed (a 4-stage pipeline refilled, a
   *  bit of the quotient a cycle). */
  'esp32-c3': {
    isa: { a: false },
    misaligned: true,
    mtvec: { reset: 1, write: (v) => (v & ~0xff) | 1 },
    causeMask: 0x8000001f,
    mretMpie: false,
    timing: { load: 1, store: 1, mul: 1, div: 33, jump: 3, interrupt: 4, trap: 3 },
    id: { vendor: 0x612, arch: 0x80000001, imp: 1, hart: 0 },
    without: [0x304, 0x344, 0x306, 0xb00, 0xb80, 0xb02, 0xb82, 0xc00, 0xc80, 0xc02, 0xc82],
    csrs: Esp32c3Csrs,
  },
};
