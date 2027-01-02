// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What a debugger knows of an MSP430's C program (#7071, after #7068's STM32 and #7069's PIC24): its build's ELF
// (msp430-elf-gcc's, @silinx/msp430-gcc, with -g) gives its C lines their instructions' addresses (its DWARF line table:
// core/elf-dwarf.js; the CPU's PC, a byte's), its symbols its routines (its functions) and its data (its globals in the
// device's RAM: a wave's variables, the memory's labels), as an STM32's (core/stm32-debug.js elfDebug). Its call stack
// (Msp430Calls): a call is an instruction that pushed the next one's address (CALL: a word; the MSP430X's CALLA: its
// 20 bits in two words) and went elsewhere, or an interrupt taken between two instructions (its PC and SR pushed, its
// return where it came from); a return, its stack back above the frame. The System node's adapter
// (core/bench-sim-msp430.js) runs it. Isomorphic module.
import { elfDebug } from './stm32-debug.js';
import { ProgramDebug, memoryRows } from './bench-debug.js';
import { elfSymbols } from './elf-dwarf.js';
import { debugElfPath, elfFromText } from './c-debug.js';
import { relInNode } from './bench-layout.js';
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
  const d = isMsp430Elf(elf) && ram ? elfDebug(elf, names, { ram }) : null;
  return d && { ...d, ...asmLabels(elf, ram, d) };
}

// an assembly program's labels (#7071: as's, untyped, of no size) beside its C's functions and objects: in the RAM its
// data (each up to the next label, the last a word), elsewhere its routines; the linker's symbols ('_…', end, etext…),
// as's local ones and the absolute ones (a register's address: WDTCTL) left out; `word` the
// processor's word (a PIC32's too, 4 bytes, #12187: core/pic32-debug.js)
const LINKER = new Set(['end', 'etext', 'edata']);
export function asmLabels(elf, [lo, hi], { routines, data }, word = 2, { alike = false } = {}) {
  const syms = elfSymbols(elf).filter(s => s.type === 0 && /^[A-Za-z]\w*$/.test(s.name) && !LINKER.has(s.name) && s.section > 0 && s.section < 0xff00);
  const inRam = s => s.value >= lo && s.value < hi;
  // (`alike`: a label of the name of another place's is one too, its caller telling them apart)
  const key = (n, a) => (alike ? `${n}@${a}` : n), known = new Set([...routines, ...data].map(x => key(x.name, x.addr)));
  const ram = [...new Set([...syms.filter(inRam).map(s => s.value), ...data.map(v => v.addr)])].sort((a, b) => a - b);
  const sizeOf = a => { const next = ram.find(x => x > a); return next === undefined ? Math.min(word, hi - a) : next - a; };
  return {
    routines: [...routines, ...syms.filter(s => !inRam(s) && !known.has(key(s.name, s.value))).map(s => ({ name: s.name, addr: s.value }))],
    data: [...data, ...syms.filter(s => inRam(s) && !known.has(key(s.name, s.value))).map(s => ({ name: s.name, addr: s.value, size: sizeOf(s.value) }))]
      .sort((a, b) => a.addr - b.addr),
  };
}

/** What a debugger knows of a System's MSP430 node `node` running its Build's firmware, the Intel HEX `hex` (#7071,
 *  core/program-vars.js programDebug's shape): its Build's ELF (build/nodes/<id>/firmware.elf.b64; `read(path)` a file's
 *  text) read if its loaded bytes are the .hex's, its sources' names the build's (its folder's paths); { file, vars (its
 *  globals of up to 4 bytes), data, routines, code, lines }, or null (no ELF, another firmware's: a source edited and not
 *  built since). */
export async function msp430HexDebug(node, files, read, hex, device) {
  let elf;
  try { elf = elfFromText(await read(debugElfPath(node.id))); } catch { return null; }
  if (!isMsp430Elf(elf)) return null;
  const { parseElf, parseHex } = await import('../packages/silinx-msp430/src/index.js');
  try {
    const [a, b] = [new Map(parseElf(elf)), new Map(parseHex(String(hex)))];
    if (a.size !== b.size || [...a].some(([k, x]) => b.get(k) !== x)) return null;
  } catch { return null; }
  return msp430NodeDebug(node, files, elf, device);
}

/** What a debugger knows of a System's MSP430 node `node` running the ELF `bytes` on `device` (programDebug's shape; an
 *  .elf its firmware, or its Build's): its sources' names in the build its folder's paths (`files` the project's); or null. */
export function msp430NodeDebug(node, files, bytes, device) {
  const b = bytes instanceof Uint8Array ? bytes : bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : null;
  const names = Object.fromEntries(files.filter(f => relInNode(f, node.id) != null).map(f => [relInNode(f, node.id), f]));
  const d = b && msp430Debug(b, names, device);
  return d && { file: d.file, vars: d.data.filter(v => v.size <= 4), data: d.data, routines: d.routines, code: {}, lines: d.lines };
}

// a CALL's first word (format II, its opcode 0x1280..0x12bf) or a CALLA's (0x13xx but RETI, 0x1300)
const isCall = w => (w & 0xffc0) === 0x1280 || ((w & 0xff00) === 0x1300 && w !== 0x1300);

/** An MSP430's debugger (core/bench-debug.js ProgramDebug's stops and steps), its call stack kept from what CALL, CALLA
 *  and an interrupt push: after(pc0, sp0, pc, sp, word, taken) once an instruction ran (or an interrupt was taken). */
export class Msp430Calls extends ProgramDebug {
  constructor(firmware) { super(firmware, { down: true, retBytes: 2, sizes: [2, 4, 6] }); }

  /** After a step from `pc0` (its stack pointer `sp0`), now at `pc` with `sp`; `word(addr)` a word of the memory;
   *  `taken`: an interrupt entered there (its frame's return `pc0`). */
  after(pc0, sp0, pc, sp, word, taken = false) {
    if (this.mode) this.mode.ran = true;
    const f = this.frames;
    if (taken) { f.push({ from: pc0, to: pc, sp: sp0 }); return; }
    // (CALL: its next instruction's address pushed, one word; CALLA: its 20 bits, the low word on top; the instruction a
    // call by its opcode, a PUSH of the next address not one, a call of the next instruction one: the start-up code's
    // CALL #main, an assembly program's main right after it)
    const ret = sp0 - sp === 2 ? word(sp) : sp0 - sp === 4 ? word(sp) | ((word(sp + 2) & 0xf) << 16) : null;
    if (ret !== null && this.sizes.includes(ret - pc0) && isCall(word(pc0))) { f.push({ from: pc0, to: pc, sp: sp0 }); return; }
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
