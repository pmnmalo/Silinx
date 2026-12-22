// silinx-riscv - the synchronous exceptions (#9232): their codes in mcause (the Privileged Architecture's table of
// machine cause values) and the error an instruction that raises one throws, with its mtval. An access fault and an
// illegal instruction are what a program did wrong: `message` says it, for the run's log; an ECALL or an EBREAK has none.

export const FETCH_ACCESS = 1, ILLEGAL = 2, BREAKPOINT = 3, LOAD_MISALIGNED = 4, LOAD_ACCESS = 5,
  STORE_MISALIGNED = 6, STORE_ACCESS = 7, ECALL_U = 8, ECALL_M = 11;

/** The interrupts' codes of the standard's machine mode (mie's and mip's bits). */
export const MSI = 3, MTI = 7, MEI = 11;

const NAMES = {
  [FETCH_ACCESS]: 'instruction access fault', [ILLEGAL]: 'illegal instruction', [BREAKPOINT]: 'breakpoint',
  [LOAD_MISALIGNED]: 'misaligned load', [LOAD_ACCESS]: 'load access fault',
  [STORE_MISALIGNED]: 'misaligned store', [STORE_ACCESS]: 'store access fault',
  [ECALL_U]: 'environment call from user mode', [ECALL_M]: 'environment call from machine mode',
};

/** An exception's name by its code. */
export const exceptionName = (code) => NAMES[code] ?? `exception ${code}`;

export class Trap extends Error {
  constructor(cause, tval = 0, message = null) {
    super(message ?? exceptionName(cause));
    this.cause = cause;
    this.tval = tval >>> 0;
    this.wrong = message !== null;   // (said in the run's log)
  }
}
