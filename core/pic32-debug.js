// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What a debugger knows of a PIC32's C program (#12187, after #7068's STM32 and #7071's MSP430): its build's ELF
// (mipsel-elf-gcc's, @silinx/mips-gcc, with -g) gives its C lines their instructions' addresses, its symbols its routines
// (its functions) and its data (its globals in the RAM), as an STM32's (core/stm32-debug.js elfDebug). Its addresses are the
// linker's, the CPU's PC's: the program in kseg0 or kseg1, the same memory at both. A jump and its delay slot are one
// instruction to it (silinx-pic24's Pic32Node's hooks): a stop is never between the two. Its call stack (Pic32Calls): a call
// is a jump that left the address after its delay slot in $ra and went elsewhere, or an interrupt or an exception taken
// between two instructions; a return, back at that address with the stack as it was, or an ERET. The adapter
// (core/bench-sim-pic32.js) runs it. Isomorphic module.
import { elfDebug } from './stm32-debug.js';
import { ProgramDebug, memoryRows } from './bench-debug.js';
import { debugElfPath, elfFromText } from './c-debug.js';
import { asmLabels } from './msp430-debug.js';
import { elfSymbols } from './elf-dwarf.js';
import { relInNode } from './bench-layout.js';

const EM_MIPS = 8;
// where a reset starts the program (DS61143H's memory map)
const RESET = 0xbfc00000;
// an address's own, whatever segment it is seen in (kseg0, kseg1)
const physical = (a) => a & 0x1fffffff;
// the RAM, as the linker places a program's data (kseg0 or kseg1)
const RAM = [[0x80000000, 0x80080000], [0xa0000000, 0xa0080000]];

/** Whether the bytes are a PIC32's ELF (32-bit, little-endian, its machine EM_MIPS). */
export const isPic32Elf = (b) => b instanceof Uint8Array && b.length >= 52 && b[0] === 0x7f && b[1] === 0x45 && b[2] === 0x4c && b[3] === 0x46 && b[4] === 1 && b[5] === 1 && (b[18] | (b[19] << 8)) === EM_MIPS;

/** The program's debug information from its ELF `elf` (`names`: the build's names of its sources -> the project's paths):
 *  { file, lines ([{ file, line, addr }]), routines ([{ name, addr }]), data ([{ name, addr, size }]: its globals in the
 *  RAM) }, or null (not a PIC32's ELF, no line of the project's). */
export function pic32Debug(elf, names) {
  if (!isPic32Elf(elf)) return null;
  const [d, k1] = RAM.map((ram) => elfDebug(elf, names, { ram }));
  if (!d) return null;
  // (an assembly file's labels too, its routines' and its data's, as an MSP430's)
  const { routines, data } = asmLabels(elf, k1.data.length ? RAM[1] : RAM[0], { routines: d.routines, data: [...d.data, ...k1.data] }, 4, { alike: true });
  // (a line whose first instruction is in a jump's delay slot, where nothing stops: its jump's address, before the jump's own
  // line, which is the one a step says)
  const inSlot = slots(elf), moved = [], own = [];
  for (const l of d.lines) if (inSlot(l.addr)) moved.push({ ...l, addr: l.addr - 4 }); else own.push(l);
  return { ...d, lines: [...moved, ...own], routines, data: named(elf, data, Object.keys(names)) };
}

// the data with each name once: two files' own variables of one name (each a `static int n`) said with their file, `lib/u.c:n`, by the
// file's symbol before a local one's (an assembly file's is its object's, lib_w.s.o: `sources` the build's names); one of no file known, or two of one file, by its address too
function named(elf, data, sources) {
  const objects = new Map(sources.map((f) => [`${f.replace(/[^\w.-]/g, '_')}.o`, f]));
  const fileOf = new Map(), count = (names) => names.reduce((m, n) => m.set(n, (m.get(n) ?? 0) + 1), new Map());
  let file = '';
  for (const s of elfSymbols(elf)) if (s.type === 4) file = objects.get(s.name) ?? s.name; else if (s.local) fileOf.set(`${s.name}@${s.value}`, file);
  const alike = count(data.map((v) => v.name));
  const said = data.map((v) => { const f = alike.get(v.name) > 1 && fileOf.get(`${v.name}@${v.addr}`); return f ? { ...v, name: `${f}:${v.name}` } : v; });
  const again = count(said.map((v) => v.name));
  return said.map((v) => (again.get(v.name) > 1 ? { ...v, name: `${v.name}@0x${v.addr.toString(16)}` } : v));
}

// whether a MIPS32 instruction is a jump or a branch with a delay slot (DS61113E's instruction set: JR, JALR; BLTZ to
// BGEZALL; J, JAL, BEQ to BGTZ and their likely forms; BC2F to BC2TL)
function jumps(w) {
  const op = w >>> 26, rs = (w >>> 21) & 31, rt = (w >>> 16) & 31, fn = w & 63;
  return op === 0 ? fn === 8 || fn === 9 : op === 1 ? (rt & 15) < 4 : op === 18 ? rs === 8 : (op >= 2 && op <= 7) || (op >= 20 && op <= 23);
}

// the ELF's loaded segments: each its bytes' offset in the file, their addresses as the program runs (start) and loaded (load)
function segments(elf) {
  const v = new DataView(elf.buffer, elf.byteOffset, elf.byteLength), at = v.getUint32(28, true), runs = [];
  for (let i = 0; i < v.getUint16(44, true); i++) {
    const p = at + i * v.getUint16(42, true), u32 = (o) => v.getUint32(p + o, true);
    if (u32(0) === 1) runs.push({ offset: u32(4), start: u32(8), load: u32(12), size: u32(16) });
  }
  return { v, runs };
}

// whether the instruction at an address of the ELF's program is in a delay slot: the one before it a jump
function slots(elf) {
  const { v, runs } = segments(elf);
  return (addr) => {
    const a = addr - 4, r = runs.find((x) => a >= x.start && a + 4 <= x.start + x.size);
    return !!r && !(a & 3) && jumps(v.getUint32(r.offset + a - r.start, true));
  };
}

/** What a debugger knows of a bench's PIC32 node `node` running the ELF `bytes` (core/program-vars.js programDebug's shape):
 *  its sources' names in the build its folder's paths (`files` the project's); or null. */
export function pic32NodeDebug(node, files, bytes) {
  const names = Object.fromEntries(files.filter((f) => relInNode(f, node.id) != null).map((f) => [relInNode(f, node.id), f]));
  const d = pic32Debug(bytes, names);
  return d && { file: d.file, vars: d.data.filter((v) => v.size <= 4), data: d.data, routines: d.routines, code: {}, lines: d.lines };
}

// an ELF's sections' bytes by the physical addresses they are loaded at (a segment's gaps between two of them, which the
// .hex has not, left out)
function elfBytes(elf) {
  const { v, runs } = segments(elf), at = v.getUint32(32, true), out = new Map();
  for (let i = 0; i < v.getUint16(48, true); i++) {
    const s = at + i * v.getUint16(46, true), u32 = (o) => v.getUint32(s + o, true), offset = u32(16), size = u32(20);
    if (!(u32(8) & 2) || u32(4) === 8 || !size) continue;   // (SHF_ALLOC; SHT_NOBITS, .bss)
    const r = runs.find((x) => offset >= x.offset && offset + size <= x.offset + x.size);
    if (r) for (let k = 0; k < size; k++) out.set(physical(r.load + offset - r.offset + k), elf[offset + k]);
  }
  return out;
}

/** What a debugger knows of a bench's PIC32 node running its Build's firmware, the Intel HEX `hex`: its Build's ELF
 *  (build/nodes/<id>/firmware.elf.b64; `read(path)` a file's text) read if its loaded bytes are the .hex's; pic32NodeDebug's,
 *  or null (no ELF: a .hex made elsewhere; another firmware's: a source edited and not built since). */
export async function pic32HexDebug(node, files, read, hex) {
  let elf;
  try { elf = elfFromText(await read(debugElfPath(node.id))); } catch { return null; }
  if (!isPic32Elf(elf)) return null;
  const { readHex } = await import('../packages/silinx-cortexm/src/image.js');
  try {
    const a = elfBytes(elf), b = new Map(readHex(String(hex)).segments.flatMap((s) => [...s.bytes].map((x, i) => [physical(s.address + i), x])));
    if (a.size !== b.size || [...a].some(([k, x]) => b.get(k) !== x)) return null;
  } catch { return null; }
  return pic32NodeDebug(node, files, elf);
}

/** A PIC32's debugger (core/bench-debug.js ProgramDebug's stops and steps), its call stack kept from $ra, the interrupts and
 *  the exceptions: after(pc0, sp0, now) once an instruction ran, a jump with its delay slot, or one was taken. */
export class Pic32Calls extends ProgramDebug {
  constructor(firmware) { super(firmware, { down: true, retBytes: 0, sizes: [] }); }

  /** After the instruction at `pc0` (its stack pointer `sp0`), now at `pc` with `sp` and `ra`; `taken`: an interrupt or an
   *  exception taken there, its return `pc0`; `eret`: a return from one. */
  after(pc0, sp0, { pc, sp, ra, taken = false, eret = false }) {
    if (this.mode) this.mode.ran = true;
    const f = this.frames;
    // (a reset: the program from its start)
    if (pc === RESET) { f.length = 0; return; }
    if (taken) { f.push({ from: pc0, to: pc, ret: pc0, sp: sp0, taken }); return; }
    // (a loop of one jump, `for (;;) { }`, back at it, #10474: a step, no call)
    if (pc === pc0) return;
    if (eret) { const k = f.findLastIndex((x) => x.taken); if (k >= 0) f.length = k; return; }
    // (the stack as it was too: a recursive function's own way to the line after its call is no return)
    const k = f.findLastIndex((x) => !x.taken && x.ret === pc && sp >= x.sp);
    if (k >= 0) { f.length = k; return; }
    // (a MIPS32 jump and its slot, 8 bytes; a MIPS16e one, 4 to 6, its bit 0 the instructions' set)
    const ret = (ra & ~1) >>> 0;
    if ([4, 6, 8].includes(ret - pc0) && pc !== ret) f.push({ from: pc0, to: pc, ret, sp: sp0 });
  }
}

/** The RAM's rows a debugger shows for a PIC32 stopped with its stack pointer `sp` (`byte(addr)` a byte by its physical
 *  address; `labels` its globals; `size` the RAM's bytes): its globals' rows and its stack's top, at the addresses of the
 *  segment its data is in (kseg0, kseg1: the same memory). */
export function pic32Memory(byte, { labels = [], sp, size }) {
  const start = (labels[0]?.addr ?? sp) >= RAM[1][0] ? RAM[1][0] : RAM[0][0], here = (a) => physical(a) + start;
  return memoryRows((a) => byte(physical(a)), { labels: labels.map((l) => ({ ...l, addr: here(l.addr) })), sp: here(sp) - 1, down: true, start, end: start + size - 1 });
}
