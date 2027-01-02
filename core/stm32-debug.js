// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What a debugger knows of an STM32's program (#7068, after #6618's Arduino sketch and #6565's breakpoints): its firmware
// is its build's ELF (clang's or arm-none-eabi-gcc's, with -g: core/stm32-compile.js), so its DWARF line table
// (core/elf-dwarf.js, DWARF 5 included) gives its C lines their instructions' addresses (the CPU's PC: a byte's, its
// Thumb bit clear), its symbols its routines (its functions) and its data (its globals in the SRAM: a wave's variables,
// the memory's labels). Its build folder's files (src/…, silinx/…) are named as the project's by `names`; Silinx's own
// (startup.c, system.c) have none, so their lines take no breakpoint. Its call stack (ArmCalls): a call is an
// instruction that left its next one's address in LR (BL, BLX) and went elsewhere, or an exception taken between two
// instructions (its return to where it came); a return, the PC back at a frame's return address. Isomorphic module.
import { elfSymbols, dwarfLines } from './elf-dwarf.js';
import { ProgramDebug } from './bench-debug.js';
import { debugElfPath, elfFromText } from './c-debug.js';

// the SRAM's base, every STM32's (silinx-cortexm's SRAM_BASE, not imported: this module is a System run's, loaded where
// no STM32 runs)
const SRAM_BASE = 0x20000000;
// what an STM32's and a Pico's ELF is: its machine (EM_ARM), its globals' addresses ([first, past the last])
const ARM = { machine: 40, ram: [SRAM_BASE, SRAM_BASE + 0x10000000] };

/** Whether the bytes are an ELF of `machine` (32-bit, little-endian). */
const isElf32 = (b, machine) => b instanceof Uint8Array && b.length >= 52 && b[0] === 0x7f && b[1] === 0x45 && b[2] === 0x4c && b[3] === 0x46 && b[4] === 1 && b[5] === 1 && (b[18] | (b[19] << 8)) === machine;

/** Whether the bytes are an ARM ELF (32-bit, little-endian, its machine EM_ARM). */
export const isArmElf = (b) => isElf32(b, ARM.machine);

/** The program's debug information from its ELF `elf` (`names`: its build folder's paths -> the project's): { lines
 *  ([{ file, line, addr }]), routines ([{ name, addr }]), data ([{ name, addr, size }]: its globals in the SRAM, each its
 *  size), file (its first source's) }, or null (no line of the project's). */
export const stm32Debug = (elf, names) => (isArmElf(elf) ? elfDebug(elf, names, ARM) : null);

/** A 32-bit ELF's debug information, any processor's whose code addresses are its PC's (an STM32's; an MSP430's, #7071):
 *  stm32Debug's, its globals those in `ram` ([first, past the last]); a function's address its Thumb bit clear; `zero`: a
 *  program of its own may start at 0 (a Zynq's, #4690). */
export function elfDebug(elf, names, { ram, zero = false }) {
  const lines = [], seen = new Set();
  // (a sequence the linker left out, its function never called: its addresses from 0, skipped)
  let skip = false, first = true;
  for (const r of dwarfLines(elf)) {
    if (first) { skip = r.addr === 0 && !zero; first = false; }
    if (r.end) { first = true; continue; }
    const file = names[r.file];
    if (skip || !r.stmt || !file || !r.line) continue;
    const key = `${file}:${r.line}:${r.addr}`;
    if (!seen.has(key)) { seen.add(key); lines.push({ file, line: r.line, addr: r.addr }); }
  }
  if (!lines.length) return null;
  const syms = elfSymbols(elf);
  const routines = syms.filter(s => s.type === 2 && s.size > 0).map(s => ({ name: s.name, addr: (s.value & ~1) >>> 0 }));
  const data = syms.filter(s => s.type === 1 && s.size > 0 && s.value >= ram[0] && s.value < ram[1] && !s.name.startsWith('_'))
    .map(s => ({ name: s.name, addr: s.value, size: s.size })).sort((a, b) => a.addr - b.addr);
  return { file: lines[0].file, lines, routines, data };
}

/** A Cortex-M's debugger (core/bench-debug.js ProgramDebug's stops and steps), its call stack kept from LR and the
 *  exceptions: after(pc0, sp0, pc, lr) once an instruction ran (or an exception was taken: `taken`). */
export class ArmCalls extends ProgramDebug {
  constructor(firmware) { super(firmware, { down: true, retBytes: 0, sizes: [] }); }

  /** After a step from `pc0` (its stack pointer `sp0`), now at `pc` with `lr`: `taken`, an exception entered there. */
  after(pc0, sp0, pc, lr, taken = false) {
    if (this.mode) this.mode.ran = true;
    // (a loop of one instruction, `for (;;) { }`, back at it, #10474: a step, no call)
    if (!taken && pc === pc0) return;
    const f = this.frames;
    // (an exception: its handler a call from where it was taken, its return there)
    if (taken) { f.push({ from: pc0, to: pc, ret: pc0, sp: sp0 }); return; }
    const k = f.findLastIndex(x => x.ret === pc);
    if (k >= 0) { f.length = k; return; }
    const ret = (lr & ~1) >>> 0;
    if ((ret === pc0 + 2 || ret === pc0 + 4) && pc !== ret) f.push({ from: pc0, to: pc, ret, sp: sp0 });
  }
}

/** What a debugger knows of a System's STM32 node `node` running the ELF `bytes` (programDebug's shape,
 *  core/program-vars.js): { file, vars (its globals of up to 4 bytes), data, routines, code, lines }, or null; `files` the
 *  project's paths (its folder's sources are its build folder's src/…, core/stm32-compile.js stm32Src); `cpu`: another
 *  processor's ELF, { machine, ram }, as ARM's (a RISC-V's, #9232). */
export function stm32NodeDebug(node, files, bytes, cpu = ARM) {
  const b = bytes instanceof Uint8Array ? bytes : bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : null;
  if (!b || !isElf32(b, cpu.machine)) return null;
  const pre = `${node.id}/`;
  const names = Object.fromEntries(files.filter(f => f.startsWith(pre)).map(f => [`src/${f.slice(pre.length)}`, f]));
  const d = elfDebug(b, names, cpu);
  return d && { file: d.file, vars: d.data.filter(v => v.size <= 4), data: d.data, routines: d.routines, code: {}, lines: d.lines };
}

// an image's bytes by their addresses ({ address, bytes } runs, an ELF's segments or an Intel HEX's)
function imageBytes(segments) {
  const m = new Map();
  for (const s of segments) s.bytes.forEach((x, i) => m.set(s.address + i, x));
  return m;
}

/** What a debugger knows of a System's STM32 node running its Build's firmware, the Intel HEX `hex` (#7068): its Build's
 *  ELF (build/nodes/<id>/firmware.elf.b64, core/c-debug.js debugElfPath; `read(path)` a file's text) read if its loaded
 *  bytes are the .hex's; stm32NodeDebug's, or null (no ELF, or another firmware's: a source edited and not built since);
 *  `cpu`: stm32NodeDebug's. */
export async function stm32HexDebug(node, files, read, hex, cpu = ARM) {
  let elf;
  try { elf = elfFromText(await read(debugElfPath(node.id))); } catch { return null; }
  if (!elf || !isElf32(elf, cpu.machine)) return null;
  const { readElf, readHex } = await import('../packages/silinx-cortexm/src/image.js');
  try {
    const [a, b] = [imageBytes(readElf(elf, { machine: cpu.machine }).segments), imageBytes(readHex(String(hex)).segments)];
    if (a.size !== b.size || [...a].some(([k, x]) => b.get(k) !== x)) return null;
  } catch { return null; }
  return stm32NodeDebug(node, files, elf, cpu);
}
