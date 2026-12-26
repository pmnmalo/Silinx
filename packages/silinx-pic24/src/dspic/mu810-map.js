// silinx-pic24 - the dsPIC33EP512MU810's memory map as the core reads it (cpu.chip, #5506; DS70616G figures 4-2 and
// 4-3, table 4-4): its flash, its registers to 0x0FFF, its 52 Kbytes of RAM, the Y data space from 0x9000, its
// interrupt controller's registers. Its device ID is not in the data sheet: none.

import { TRAPS, TRAP } from '../device.js';

// the traps' levels (DS70000600D section 2), where they are not the PIC24F's
const LEVELS = { [TRAP.OSCFAIL]: 15, [TRAP.ADDRERR]: 14, [TRAP.SOFT]: 13 };

/** The linker's places for the data and the stack (gb610-names.js's LINK has the PIC24's), as XC16 v2.10's linker takes them: a .bss below
 *  0x8000, the stack from its end to the RAM's, its limit a guard of 16 bytes below. */
export const MU810_LINK = { DATA_BASE: 0x1000, DATA_END: 0x7fff, STACK_END: 0xdfff, STACK_GUARD: 16 };

/** new DspCPU(program, { chip: MU810 }) */
export const MU810 = {
  flashEnd: 0x0557fe, sfrEnd: 0x0fff, ramStart: 0x1000, dataBytes: 0xe000, devid: null, corcon: 0x0020, ySpace: [0x9000, 0xdfff],
  traps: TRAPS.map((t, n) => t && { ...t, priority: LEVELS[n] ?? t.priority }),
  ints: {
    INTCON1: 0x08c0, INTCON2: 0x08c2, INTCON3: 0x08c4, INTCON4: 0x08c6, INTTREG: 0x08c8, IFS0: 0x0800, IEC0: 0x0820, IPC0: 0x0840,
    words: 9, irqs: 143, intcon3: 0x0070, intcon4: 0x0001,
    // (IPC19 and IPC25-28 not there)
    ipc: Object.assign(new Array(36).fill(0x4444), { 15: 0x0444, 16: 0x4440, 18: 0x4040, 19: 0, 20: 0x4440, 21: 0x4400, 25: 0, 26: 0, 27: 0, 28: 0, 29: 0x4400, 33: 0x4404, 35: 0x0444 }),
  },
};
