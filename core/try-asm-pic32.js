// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Try it a PIC32's assembly routine (#12186, as an MSP430's: core/try-asm-msp430.js; core/try-routine.js calls this module's):
// the node's program built as its Build builds it, by GNU as and ld in WebAssembly (@silinx/mips-gcc: in the page's worker, or
// in Node for the MCP), run on the emulated PIC32MX (silinx-pic24/pic32) from its reset to its main (the start-up code's .data
// and .bss done), then the routine at one of its labels called as a JAL calls it ($ra main's address, its stack main's), its
// input registers set, until it returns to $ra or a limit of cycles. What it did: its registers, HI and LO after (a MIPS has no
// flags), the RAM's bytes it changed (its stack's left out; by their label where one names them), the device's pins it changed,
// its cycles. Its routines, before any build: the labels of its text's code sections. Isomorphic module.
import { elfSymbols } from './elf-dwarf.js';
import { compilerMessages } from './avr-compile.js';
import { gnuLog } from './pic32-device-build.js';
import { PIC32_REGS } from './try-routine.js';

/** An assembly program's routines, from its text: the labels of its code (its .text, or no section yet), its data's left out; in
 *  their order. GNU as's comments (#, to the line's end) and a .S's (C's) left out, its preprocessor's lines, the names it
 *  #defines and its macros' bodies too; `;` separates two statements of a line. */
export function pic32AsmLabels(source) {
  const text = String(source ?? '').replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' '));
  const out = [], defined = new Set([...text.matchAll(/^\s*#\s*define\s+([A-Za-z_]\w*)/gm)].map(m => m[1]));
  let code = true, macro = false;
  for (const t of text.split('\n').flatMap(line => line.replace(/"(?:[^"\\]|\\.)*"/g, '""').replace(/(#|\/\/).*$/, '').split(';')).map(s => s.trim())) {
    if (/^\.macro\b/.test(t)) macro = true;
    if (macro) { if (/^\.endm\b/.test(t)) macro = false; continue; }
    const sec = /^\.(text|data|rdata|sdata|bss|sbss)\b|^\.section\s+([.\w]+)/.exec(t);
    if (sec) code = sec[1] ? sec[1] === 'text' : /^\.(text|init|fini|isr)\b/.test(sec[2]);
    const m = /^([A-Za-z_]\w*)\s*:/.exec(t);
    if (m && code && !defined.has(m[1]) && !out.includes(m[1])) out.push(m[1]);
  }
  return out;
}

/** The program `files` (its sources: name → text) built by `gcc` (createMipsGcc's) for `device` as its Build builds it, the
 *  routine `label` of `file` kept in it though nothing calls it (the linker drops a section nothing names: a word of a section
 *  it keeps names the routine, after the file's last line). Its result: { ok, elf, hex, log }. */
export const buildPic32Asm = (gcc, { files, device, file, label }) => gcc.build({
  files: { ...files, [file]: `${files[file]}\n\t.section .rodata.silinx_try, "aR", @progbits\n\t.align 2\n\t.word ${label}\n` }, device, debug: true });

const inSection = s => s.section > 0 && s.section < 0xff00;
// (the RAM's addresses in the program, cached or not, are the same memory's)
const physical = a => (a & 0x1fffffff) >>> 0;

// the program's data labels in the RAM of `bytes`: its C objects (their sizes) and its assembly's (each up to the next label,
// the last a word)
function dataLabels(elf, bytes) {
  const syms = elfSymbols(elf).filter(s => (s.type === 0 || s.type === 1) && /^[A-Za-z]\w*$/.test(s.name) && inSection(s) && s.value >= 0x80000000 && physical(s.value) < bytes);
  const at = [...new Set(syms.map(s => s.value))].sort((a, b) => a - b);
  return syms.map(s => ({ name: s.name, addr: s.value, size: s.size || ((at.find(x => x > s.value) ?? s.value + 4) - s.value) }));
}

/** The program of the routine's file built (`build()`: buildPic32Asm's): core/try-routine.js's program ({ labels (its code's
 *  addresses), isCode, data, elf, hex, main, warnings }) or { error }; with no build, its labels from its text alone (the
 *  routines the panel lists). */
export async function pic32AsmProgram(source, file, { build } = {}) {
  const names = pic32AsmLabels(source);
  if (!build) return { labels: Object.fromEntries(names.map((n, i) => [n, i])), isCode: () => true, data: [] };
  const r = await build();
  const said = compilerMessages(gnuLog(r.log), p => (file.includes('/') ? `${file.slice(0, file.indexOf('/') + 1)}${p}` : p));
  if (!r.ok) return { error: `${file || 'the program'} does not build: ${said.errors.slice(0, 2).join(' ') || r.log.trim().split('\n').slice(-2).join(' ')}` };
  const syms = elfSymbols(r.elf).filter(inSection), labels = {};
  for (const n of names) { const s = syms.find(x => x.name === n && x.type !== 1); if (s) labels[n] = s.value >>> 0; }
  return { labels, isCode: n => n in labels, data: [], elf: r.elf, hex: r.hex, main: syms.find(s => s.name === 'main')?.value, warnings: said.warnings };
}

/** The routine `label` of the program `r` (pic32AsmProgram's, built) called with `regs` ({ a0: 5 }), as core/try-routine.js
 *  calls one: { cycles, returned, regs: { name: [before, after] }, flags ({}: none), memory, pins, warnings } or { error };
 *  `r.data` its data labels, set here (the RAM's size the chip's). */
export async function callPic32(r, b, label, regs, maxCycles) {
  const { Pic32Mcu } = await import('../packages/silinx-pic24/src/pic32/index.js');
  const { cpu, ports, bus, device } = new Pic32Mcu(r.hex), main = r.main >>> 0;
  const stopped = c0 => cpu.cycles - c0 > maxCycles || cpu.stuck || cpu.log.some(m => m.kind === 'error');
  // (a WAIT that nothing ends: no further than the limit)
  const left = c0 => c0 + maxCycles + 1 - cpu.cycles;
  // (the start-up code run to main: the RAM's variables as the program has them)
  for (const c0 = cpu.cycles; cpu.pc >>> 0 !== main; cpu.step(left(c0))) if (stopped(c0)) return { error: `its program did not reach its main within ${maxCycles} cycles` };
  r.data = dataLabels(r.elf, device.ramBytes);
  // (a JAL's: $ra the return address, main's; then the routine's registers)
  cpu.r[31] = main;
  for (const [k, v] of Object.entries(regs)) cpu.r[PIC32_REGS[k]] = v;
  cpu.pc = r.labels[label];
  const sp = physical(cpu.r[29]), base = (cpu.r[29] & 0xe0000000) >>> 0;
  const pins = [...ports.pins.keys()], level = () => pins.map(p => ports.level(p));
  const ram = () => Uint8Array.from({ length: device.ramBytes }, (_, a) => bus.read(a, 1));
  const held = () => [...Object.entries(PIC32_REGS).map(([n, i]) => [n, cpu.r[i] >>> 0]), ['hi', cpu.hi >>> 0], ['lo', cpu.lo >>> 0]];
  const before = held(), ram0 = ram(), pins0 = level(), c0 = cpu.cycles;
  let low = sp;
  do { cpu.step(left(c0)); low = Math.min(low, physical(cpu.r[29])); } while (cpu.pc >>> 0 !== main && !stopped(c0));
  const returned = cpu.pc >>> 0 === main, cycles = cpu.cycles - c0, ram1 = ram(), pins1 = level(), after = held(), memory = [];
  // (its stack: from its lowest $sp to the 16 bytes the o32 convention keeps for its arguments above main's)
  for (let a = 0; a < ram1.length; a++) if (!(a >= low && a < sp + 16) && ram0[a] !== ram1[a]) memory.push({ addr: (base + a) >>> 0, before: ram0[a], after: ram1[a] });
  return {
    cycles, returned, flags: {}, memory, regs: Object.fromEntries(before.map(([n, v], i) => [n, [v, after[i][1]]])),
    pins: pins.map((pin, i) => ({ pin, before: pins0[i], after: pins1[i] })).filter(p => p.before !== p.after),
    warnings: [...r.warnings, ...cpu.log.filter(m => m.kind !== 'info').map(m => `WARNING: the emulated ${b.mcu}: ${m.text}`)],
  };
}
