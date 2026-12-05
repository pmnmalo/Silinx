// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What a debugger knows of an MSP430's C program (#7071, after #7068's STM32 and #7069's PIC24): its build's ELF
// (msp430-elf-gcc's, @silinx/msp430-gcc, with -g) gives its C lines their instructions' addresses (its DWARF line table:
// core/elf-dwarf.js; the CPU's PC, a byte's), its symbols its routines (its functions) and its data (its globals in the
// device's RAM: a wave's variables, the memory's labels), as an STM32's (core/stm32-debug.js elfDebug). Its call stack
// (Msp430Calls): a call is an instruction that pushed the next one's address (CALL: a word; the MSP430X's CALLA: its
// 20 bits in two words) and went elsewhere, or an interrupt taken between two instructions (its PC and SR pushed, its
// return where it came from); a return, its stack back above the frame. The System node's adapter
// (core/system-sim-msp430.js) runs it. Isomorphic module.
import { elfDebug } from './stm32-debug.js';
import { ProgramDebug, memoryRows } from './system-debug.js';
import { deviceByName } from '../packages/silinx-msp430/src/devices.js';

const EM_MSP430 = 105;

/** Whether the bytes are an MSP430 ELF (32-bit, little-endian, its machine EM_MSP430). */
export const isMsp430Elf = (b) => b instanceof Uint8Array && b.length >= 52 && b[0] === 0x7f && b[1] === 0x45 && b[2] === 0x4c && b[3] === 0x46 && b[4] === 1 && b[5] === 1 && (b[18] | (b[19] << 8)) === EM_MSP430;

/** The device's RAM ([first, past the last]), its description's (silinx-msp430's devices.js: 'msp430g2553' or
 *  'msp430fr2433', any case), or null. */
export function msp430Ram(device) {
  let d;
  try { d = deviceByName(device); } catch { return null; }
  const r = d.regions.find(x => x.kind === 'ram');
  return r ? [r.start, r.end + 1] : null;
}

/** The program's debug information from its ELF `elf` on `device` (`names`: the build's names of its sources -> the
 *  project's paths): { file, lines ([{ file, line, addr }]), routines ([{ name, addr }]), data ([{ name, addr, size }]: its
 *  globals in the RAM) }, or null (not an MSP430 ELF, no line of the project's). */
export function msp430Debug(elf, names, device) {
  const ram = msp430Ram(device);
  return isMsp430Elf(elf) && ram ? elfDebug(elf, names, { ram }) : null;
}

/** An MSP430's debugger (core/system-debug.js ProgramDebug's stops and steps), its call stack kept from what CALL, CALLA
 *  and an interrupt push: after(pc0, sp0, pc, sp, word, taken) once an instruction ran (or an interrupt was taken). */
export class Msp430Calls extends ProgramDebug {
  constructor(firmware) { super(firmware, { down: true, retBytes: 2, sizes: [2, 4, 6] }); }

  /** After a step from `pc0` (its stack pointer `sp0`), now at `pc` with `sp`; `word(addr)` a word of the memory;
   *  `taken`: an interrupt entered there (its frame's return `pc0`). */
  after(pc0, sp0, pc, sp, word, taken = false) {
    if (this.mode) this.mode.ran = true;
    const f = this.frames;
    if (taken) { f.push({ from: pc0, to: pc, sp: sp0 }); return; }
    // (CALL: its next instruction's address pushed, one word; CALLA: its 20 bits, the low word on top)
    const ret = sp0 - sp === 2 ? word(sp) : sp0 - sp === 4 ? word(sp) | ((word(sp + 2) & 0xf) << 16) : null;
    if (ret !== null && this.sizes.includes(ret - pc0) && pc !== ret) { f.push({ from: pc0, to: pc, sp: sp0 }); return; }
    while (f.length && sp >= f.at(-1).sp) f.pop();
  }
}

/** The RAM's rows a debugger shows for an MSP430 stopped with its stack pointer `sp` (`byte(addr)` a byte; `labels` its
 *  globals; `device` its RAM's): its globals' rows and its stack's top (SP the last word pushed, a full descending
 *  stack's). */
export const msp430Memory = (byte, { labels = [], sp, device }) => {
  const [start, end] = msp430Ram(device) ?? [0, 0];
  return memoryRows(byte, { labels, sp: sp - 1, down: true, start, end: end - 1 });
};
