// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Try it an STM32's assembly routine (#7288, #7081's for its .s; an MSP430's: core/try-asm-msp430.js; an AVR's and a
// PIC24's: core/try-routine.js, which calls this module's for an STM32 board): the node's program built as its Build
// builds it, by clang and ld.lld in WebAssembly (core/stm32-clang.js: in the page's worker, or in Node for the MCP), its
// sections all kept (no --gc-sections: a routine no C calls is in it too), run on the emulated STM32 (silinx-cortexm,
// core/system-sim-stm32.js) from its reset to its main (the start-up code's .data, .bss and clock done), then the routine at
// one of its labels called as a BL calls it (LR main's address, its stack main's), its input registers r0..r12 set, until
// it returns to LR or a limit of cycles. What it did: its registers and xPSR's flags (N, Z, C, V) after, the SRAM's bytes it
// changed (its stack's left out; by their label where one names them), the board's pins it changed, its cycles. Its
// routines, before any build: the labels of its text's code sections. Isomorphic module.
import { elfSymbols } from './elf-dwarf.js';
import { stm32Program } from './stm32-compile.js';
import { stm32ClangBuild } from './stm32-clang.js';

// the SRAM's base, every STM32's
const SRAM_BASE = 0x20000000;

/** An STM32 assembly program's routines, from its text: the labels of its code (its .text, or no section yet), its data's
 *  (.data, .bss, .rodata, a .section of neither code nor text) left out; in their order. A .S's (clang's preprocessed
 *  assembly) without its preprocessor's lines, the names it #defines, its C comments and its macros' bodies; GNU as's
 *  comments (@, //) left out. */
export function stm32AsmLabels(source) {
  const out = [], defined = new Set([...String(source ?? '').matchAll(/^\s*#\s*define\s+([A-Za-z_]\w*)/gm)].map(m => m[1]));
  let code = true, macro = false;
  for (const line of String(source ?? '').replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' ')).split('\n')) {
    const t = line.replace(/(@|\/\/).*$/, '').trim();
    if (/^\.macro\b/.test(t)) macro = true;
    if (macro || t.startsWith('#')) { if (/^\.endm\b/.test(t)) macro = false; continue; }
    const sec = /^\.(text|data|bss)\b|^\.section\s+([.\w]+)/.exec(t);
    if (sec) code = sec[1] ? sec[1] === 'text' : /^\.(text|init|fini)\b/.test(sec[2]);
    const m = /^([A-Za-z_]\w*):/.exec(t);
    if (m && code && !defined.has(m[1]) && !out.includes(m[1])) out.push(m[1]);
  }
  return out;
}

/**
 * The node `node`'s program (`sources`: its project paths, nodeStm32's; `read(path)` a source's text) built by clang as
 * its Build builds it, every section kept: `run(tool, args, tree)` clang's or ld.lld's step (stm32ClangBuild's runner).
 * { ok, elf, log (its ERROR and WARNING lines) } or { ok: false, log }.
 */
export async function buildStm32Asm(node, { part, sources }, read, run) {
  const prog = stm32Program(part, sources, { dir: node.id, name: node.id });
  if (prog.error) return { ok: false, log: `ERROR: ${prog.error}` };
  const texts = Object.fromEntries(await Promise.all(prog.sources.map(async f => [f, await read(f)])));
  const r = await stm32ClangBuild(prog, texts, (tool, args, tree) => run(tool, tool === 'ld.lld' ? args.filter(a => a !== '--gc-sections') : args, tree));
  const log = [...r.errors, ...r.warnings].join('\n');
  return r.elf && !r.errors.length ? { ok: true, elf: r.elf, log } : { ok: false, log };
}

// a symbol of the program's sections (not an absolute's nor an undefined one's)
const inSection = s => s.section > 0 && s.section < 0xff00;

// the program's data labels in the SRAM of `sram` bytes: its C objects (their sizes) and its assembly's (each up to the
// next label, the last a word)
function dataLabels(elf, sram) {
  const syms = elfSymbols(elf).filter(s => (s.type === 0 || s.type === 1) && /^[A-Za-z]\w*$/.test(s.name) && inSection(s) && s.value >= SRAM_BASE && s.value < SRAM_BASE + sram);
  const at = [...new Set(syms.map(s => s.value))].sort((a, b) => a - b);
  return syms.map(s => ({ name: s.name, addr: s.value, size: s.size || ((at.find(x => x > s.value) ?? s.value + 4) - s.value) }));
}

/**
 * The program of the routine's file built (`build()`: buildStm32Asm's, the node's program), on the part `device`:
 * core/try-routine.js's program ({ labels (its code's addresses, their Thumb bit clear), isCode, data, elf, main, warnings })
 * or { error }; with no build, its labels from its text alone (the routines the panel lists).
 */
export async function stm32AsmProgram(source, file, { build } = {}) {
  const names = stm32AsmLabels(source);
  if (!build) return { labels: Object.fromEntries(names.map((n, i) => [n, i])), isCode: () => true, data: [] };
  const r = await build();
  if (!r.ok) return { error: `${file || 'the program'} does not build: ${r.log.trim().split('\n').filter(l => /error/i.test(l)).slice(0, 2).join(' ') || r.log.trim().split('\n').slice(-2).join(' ')}` };
  const syms = elfSymbols(r.elf).filter(inSection);
  const labels = {};
  for (const n of names) { const s = syms.find(x => x.name === n && x.type !== 1); if (s) labels[n] = (s.value & ~1) >>> 0; }
  const main = syms.find(s => s.name === 'main' && s.type === 2)?.value;
  return {
    labels, isCode: n => n in labels, elf: r.elf, main: main === undefined ? undefined : (main & ~1) >>> 0,
    warnings: String(r.log ?? '').split('\n').filter(l => /^WARNING:/.test(l)),
  };
}

/** The routine `label` of the program `r` (stm32AsmProgram's, built) on the board `b` (mcuBoard's) called with `regs`
 *  ({ r0: 5 }), as core/try-routine.js calls one: { cycles, returned, regs: { name: [before, after] }, flags, memory, pins,
 *  warnings } or { error }; `r.data` its data labels, set here (the SRAM's size the board's). */
export async function callStm32(r, b, label, regs, maxCycles) {
  const { Stm32Board } = await import('./system-sim-stm32.js');
  const board = new Stm32Board({ part: b.chip, hse: b.hse, firmware: { name: 'try.elf', data: r.elf } });
  if (board.finished) return { error: board.log[0]?.text ?? 'its program cannot be run' };
  const cpu = board.node.cpu, bus = cpu.bus;
  const stuck = c0 => cpu.lockup || cpu.halted || cpu.cycles - c0 > maxCycles;
  // (the start-up code run to main: the SRAM's variables as the program has them)
  if (r.main === undefined) return { error: 'its program has no main, where the start-up code goes' };
  for (const c0 = cpu.cycles; cpu.pc !== r.main; cpu.step(64)) if (stuck(c0)) return { error: `its program did not reach its main within ${maxCycles} cycles` };
  r.data = dataLabels(r.elf, board.sram);
  // (a BL's: LR the return address, main's in the Thumb state; then the routine's registers)
  const sp = cpu.r[13] >>> 0;
  cpu.r[14] = (r.main | 1) >>> 0;
  for (const [k, v] of Object.entries(regs)) cpu.r[Number(k.slice(1))] = v;
  cpu.pc = r.labels[label];
  const level = p => { try { return board.value(p); } catch { return undefined; } };
  const pins0 = Object.fromEntries(b.pins.map(p => [p, level(p)]));
  const size = board.sram, sram = new Uint8Array(size);
  for (let i = 0; i < size; i++) sram[i] = bus.read(SRAM_BASE + i, 1);
  const before = Array.from({ length: 13 }, (_, i) => cpu.r[i] >>> 0);
  const c0 = cpu.cycles;
  let low = sp;
  while (cpu.pc !== r.main && !stuck(c0)) { cpu.step(64); low = Math.min(low, cpu.r[13] >>> 0); }
  const memory = [];
  for (let i = 0; i < size; i++) {
    const a = SRAM_BASE + i, v = bus.read(a, 1);
    if (!(a >= low && a < sp) && v !== sram[i]) memory.push({ addr: a, before: sram[i], after: v });
  }
  const pins1 = Object.fromEntries(b.pins.map(p => [p, level(p)]));
  const fault = cpu.lockup ? [`WARNING: the emulated ${b.mcu}: locked up (a fault in its fault handler)`] : [];
  return {
    cycles: cpu.cycles - c0, returned: cpu.pc === r.main,
    regs: Object.fromEntries(before.map((v, i) => [`r${i}`, [v, cpu.r[i] >>> 0]])),
    flags: { N: cpu.n & 1, Z: cpu.z & 1, C: cpu.c & 1, V: cpu.v & 1 },
    memory, pins: Object.keys(pins0).filter(p => pins0[p] !== undefined && pins0[p] !== pins1[p]).map(p => ({ pin: p, before: pins0[p], after: pins1[p] })),
    warnings: [...r.warnings, ...fault],
  };
}
