// silinx-cortexm - the faults an instruction raises (#6647): a Fault thrown from the instruction's code, caught by the
// core's step (cpu.js), which makes it the exception: a UsageFault, a BusFault, a MemManage fault, escalated to a
// HardFault when its own is disabled or cannot preempt (B1.5.14 of the ARMv7-M ARM). Its bit is its status bit in
// the CFSR (the UFSR, BFSR, MMFSR fields: B3.2.15).

// the UFSR's bits (CFSR 31:16; STKOF ARMv8-M's, a stack limit's violation)
export const UNDEFINSTR = 16, INVSTATE = 17, INVPC = 18, NOCP = 19, STKOF = 20, UNALIGNED = 24, DIVBYZERO = 25;
// the BFSR's (CFSR 15:8)
export const IBUSERR = 8, PRECISERR = 9, IMPRECISERR = 10, UNSTKERR = 11, STKERR = 12, BFARVALID = 15;
// the MMFSR's (CFSR 7:0)
export const IACCVIOL = 0, DACCVIOL = 1, MUNSTKERR = 3, MSTKERR = 4, MMARVALID = 7;

// the exceptions' numbers (SECUREFAULT ARMv8-M's, with the Security Extension)
export const RESET = 1, NMI = 2, HARDFAULT = 3, MEMMANAGE = 4, BUSFAULT = 5, USAGEFAULT = 6, SECUREFAULT = 7, SVCALL = 11,
  DEBUGMONITOR = 12, PENDSV = 14, SYSTICK = 15, IRQ0 = 16;

const EXCEPTION_NAMES = {
  [RESET]: 'Reset', [NMI]: 'NMI', [HARDFAULT]: 'HardFault', [MEMMANAGE]: 'MemManage', [BUSFAULT]: 'BusFault',
  [USAGEFAULT]: 'UsageFault', [SECUREFAULT]: 'SecureFault', [SVCALL]: 'SVCall', [DEBUGMONITOR]: 'DebugMonitor', [PENDSV]: 'PendSV', [SYSTICK]: 'SysTick',
};

/** An exception's name: its own, or IRQn. */
export const exceptionName = (n) => EXCEPTION_NAMES[n] ?? (n >= IRQ0 ? `IRQ${n - IRQ0}` : `exception ${n}`);

const KIND = { usage: USAGEFAULT, bus: BUSFAULT, mem: MEMMANAGE };

export class Fault extends Error {
  /** kind 'usage', 'bus' or 'mem'; bit its CFSR bit; address the BFAR's or MMFAR's, when it has one. */
  constructor(kind, bit, message, address = null) {
    super(message);
    this.kind = kind;
    this.exception = KIND[kind];
    this.bit = bit;
    this.address = address;
  }
}

export const h4 = (v) => v.toString(16).toUpperCase().padStart(4, '0');

/** An undefined (or not emulated) 32-bit instruction's fault. */
export function undefined32(hw1, hw2, why = 'undefined instruction') {
  return new Fault('usage', UNDEFINSTR, `${why} 0x${h4(hw1)} 0x${h4(hw2)}`);
}
