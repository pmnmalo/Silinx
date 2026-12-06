// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Try it an MSP430's assembly routine (#7082, #6577's for the LaunchPads; an AVR's and a PIC24's: core/try-routine.js,
// which calls this module's for an MSP430 board): the node's program built as its Build builds it, by TI's msp430-elf-gcc
// (@silinx/msp430-gcc: its `as`, in the page's worker or the local server's for the MCP), run on the emulated MSP430
// (silinx-msp430) from its reset to its main (the start-up code's .data and .bss done), then the routine at one of its
// labels called as a CALL calls it (its return address main's, pushed on the stack where main has it), its input registers
// R4..R15 set, until its RET (its stack back above that return address) or a limit of cycles. What it did: its
// registers and SR's flags (V, N, Z, C) after, the RAM's bytes it changed (its stack's left out; by their label where one
// names them), the device's pins it changed, its cycles. Its routines, before any build: the labels of its text's code
// sections. Isomorphic module.
import { elfSymbols } from './elf-dwarf.js';
import { compilerMessages } from './avr-compile.js';
import { deviceByName } from '../packages/silinx-msp430/src/devices.js';

// the ports' pins (P1.0..P4.7: the device's own, the others left out), as the board names them (P1_0)
const PINS = [1, 2, 3, 4].flatMap(p => Array.from({ length: 8 }, (_, b) => `P${p}.${b}`));

/** An assembly program's routines, from its text: the labels of its code (its .text, or no section yet), its data's
 *  (.data, .bss, a .section of neither code nor text) left out; in their order. A .S's (#7432: msp430-elf-gcc's
 *  preprocessed assembly) without its preprocessor's lines (#include, #define…), the names it #defines (not labels once
 *  preprocessed), its C comments and its macros' bodies. */
export function msp430AsmLabels(source) {
  const out = [], defined = new Set([...String(source ?? '').matchAll(/^\s*#\s*define\s+([A-Za-z_]\w*)/gm)].map(m => m[1]));
  let code = true, macro = false;
  for (const line of String(source ?? '').replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' ')).split('\n')) {
    const t = line.replace(/(;|\/\/).*$/, '').trim();
    if (/^\.macro\b/.test(t)) macro = true;
    if (macro || t.startsWith('#')) { if (/^\.endm\b/.test(t)) macro = false; continue; }
    const sec = /^\.(text|data|bss)\b|^\.section\s+([.\w]+)/.exec(t);
    if (sec) code = sec[1] ? sec[1] === 'text' : /^\.(text|init|fini|crt|lowtext|upper\.text|lower\.text)/.test(sec[2]);
    const m = /^([A-Za-z_]\w*):/.exec(t);
    if (m && code && !defined.has(m[1]) && !out.includes(m[1])) out.push(m[1]);
  }
  return out;
}

// the device's RAM ([first, last]), from silinx-msp430's description
function ramOf(device) {
  const r = deviceByName(device).regions.find(x => x.kind === 'ram');
  return [r.start, r.end];
}

// the program's data labels in the RAM: its C objects (their sizes) and its assembly's (each up to the next label, the
// last a word)
function dataLabels(elf, [lo, hi]) {
  const syms = elfSymbols(elf).filter(s => (s.type === 0 || s.type === 1) && /^[A-Za-z]\w*$/.test(s.name) && s.section > 0 && s.section < 0xff00 && s.value >= lo && s.value <= hi);
  const at = [...new Set(syms.map(s => s.value))].sort((a, b) => a - b);
  return syms.map(s => ({ name: s.name, addr: s.value, size: s.size || ((at.find(x => x > s.value) ?? s.value + 2) - s.value) }));
}

/**
 * The program of the routine's file built (`build()`: { ok, elf, hex, log } or { ok: false, log }, the node's program as
 * its Build builds it), on `device`: core/try-routine.js's program ({ labels (its code's addresses), isCode, data, elf,
 * hex, warnings }) or { error }; with no build, its labels from its text alone (the routines the panel lists).
 */
export async function msp430Program(source, file, { build, device } = {}) {
  const names = msp430AsmLabels(source);
  if (!build) return { labels: Object.fromEntries(names.map((n, i) => [n, i])), isCode: () => true, data: [] };
  const r = await build();
  if (!r.ok) return { error: `${file || 'the program'} does not build: ${r.log.trim().split('\n').filter(l => /error/i.test(l)).slice(0, 2).join(' ') || r.log.trim().split('\n').slice(-2).join(' ')}` };
  const syms = elfSymbols(r.elf);
  const labels = {};
  for (const n of names) { const s = syms.find(x => x.name === n && x.section > 0 && x.section < 0xff00); if (s) labels[n] = s.value; }
  return {
    labels, isCode: n => n in labels, data: dataLabels(r.elf, ramOf(device)), hex: r.hex, elf: r.elf, device,
    main: syms.find(s => s.name === 'main' && s.section > 0 && s.section < 0xff00)?.value,
    // (the compiler's warnings as a Build says them: its files the project's, in the node's folder, `file`'s first)
    warnings: compilerMessages(r.log ?? '', p => (file.includes('/') ? `${file.slice(0, file.indexOf('/') + 1)}${p}` : null)).warnings,
  };
}

/** The routine `label` of the program `r` (msp430Program's, built) called with `regs` ({ R12: 5 }), as core/try-routine.js
 *  calls one: { cycles, returned, regs: { name: [before, after] }, flags, memory, pins, warnings } or { error }. */
export async function callMsp430(r, b, label, regs, maxCycles) {
  const { Msp430, parseHex } = await import('../packages/silinx-msp430/src/index.js');
  const cpu = new Msp430(r.device.toUpperCase());
  try { cpu.load(parseHex(r.hex)); } catch (e) { return { error: `its program cannot be run: ${e.message}` }; }
  const asleep = () => cpu.sleeping && !cpu.clockEvents.length;
  // (the start-up code run to main: the RAM's variables as the program has them)
  if (r.main === undefined) return { error: 'its program has no main, where the start-up code goes' };
  for (const c0 = cpu.cycles; cpu.pc !== r.main; cpu.step()) if (cpu.cycles - c0 > maxCycles || asleep()) return { error: `its program did not reach its main within ${maxCycles} cycles` };
  const bus = cpu.bus, [lo, hi] = ramOf(r.device);
  // (a CALL's: its return address, main's, pushed; then the routine's registers)
  const sp = cpu.r[1] - 2;
  bus.write16(sp, r.main);
  cpu.r[1] = sp;
  for (const [k, v] of Object.entries(regs)) cpu.r[Number(k.slice(1))] = v;
  cpu.r[0] = r.labels[label];
  const level = p => { try { return cpu.ports.level(p); } catch { return undefined; } };
  const pins0 = Object.fromEntries(PINS.map(p => [p, level(p)]).filter(([, v]) => v !== undefined));
  const ram = Array.from({ length: hi - lo + 1 }, (_, i) => bus.read8(lo + i));
  const before = Array.from({ length: 12 }, (_, i) => cpu.r[i + 4]);
  const c0 = cpu.cycles;
  let low = sp;
  while (cpu.sp <= sp && cpu.cycles - c0 < maxCycles && !asleep()) { cpu.step(); low = Math.min(low, cpu.sp); }
  const memory = [];
  for (let a = lo; a <= hi; a++) if (!(a >= low && a < sp + 2) && bus.read8(a) !== ram[a - lo]) memory.push({ addr: a, before: ram[a - lo], after: bus.read8(a) });
  const sr = cpu.sr;
  return {
    cycles: cpu.cycles - c0, returned: cpu.sp > sp,
    regs: Object.fromEntries(before.map((v, i) => [`R${i + 4}`, [v, cpu.r[i + 4]]])),
    flags: { V: (sr >> 8) & 1, N: (sr >> 2) & 1, Z: (sr >> 1) & 1, C: sr & 1 },
    memory, pins: Object.keys(pins0).filter(p => pins0[p] !== level(p)).map(p => ({ pin: p, before: pins0[p], after: level(p) })),
    warnings: [...r.warnings, ...cpu.log.map(l => `WARNING: the emulated ${r.device.toUpperCase()}: ${l}`)],
  };
}
