// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A Zynq board's PS program compiled (#4687, part 1; the PS: core/zynq-ps.js, #4686): what the local server's Compile PS
// Program needs besides the compiler (server/zynq-ps-compile.js): the program's sources (the node's ps/: its C, its
// headers, its assembly; a single device project's ps/ at its root), Silinx's startup code and linker script (the program bare
// metal on CPU 0 in the on-chip memory, or in the DDR when its device asks for it, #4692: core/zynq-ps-memory.js), the command
// that makes its ELF (arm-none-eabi-gcc compiles and links), the ELF checked (in that memory, where it is loaded over JTAG), and the compiler's messages as the console
// says them, by the project's file and line.
//
// The memory as UG585 has it after a reset: the OCM's first three 64 KB blocks at 0x00000000–0x0002FFFF, its last one at
// 0xFFFF0000 (where the boot ROM keeps CPU 1 waiting: not the program's). The program starts at _start, 0x00000000 (its
// vectors), in the Supervisor mode, its stack at the top of the 192 KB; its .data is loaded where it runs (no copy), its
// .bss zeroed by the startup. In the DDR it is the same from 0x00100000 on, where every master sees the DDR, and the startup
// gives the core its vectors' address (VBAR): the reset's, 0, is the on-chip memory's. A ps/ startup.S (or crt0.S) of the user's replaces Silinx's, a ps/ .ld its linker script.
// Isomorphic ES module, no DOM.
import { psOfBoard, psMemError, isPsPath, psNodeRoot, zynqBoardsSaid } from './zynq-ps.js';
import { nodePs } from './zynq-ps-clocks.js';
import { OCM, OCM_MEMORY, memorySize, psMemory } from './zynq-ps-memory.js';
import { relInNode } from './bench-layout.js';
import { checkRegmap, readRegmap } from './regmap.js';
import { projectBenchModel } from './project-bench-model.js';
import { isTrusted, untrustedMessage } from './trust.js';
import { readElf32 } from './elf32.js';
import { xc16Messages } from './xc16-compile.js';
import { hashText } from './hdl-cache.js';
import { withoutMark } from './file-bytes.js';

/** The Docker image of arm-none-eabi-gcc on the ISE machine, built from Debian bookworm's gcc-arm-none-eabi and
 *  libnewlib-arm-none-eabi (never shipped): its tag gcc's version. */
export const ARM_GCC_IMAGE = 'silinx/arm-none-eabi:12.2';
// (reported by the monthly Pins workflow, scripts/check-pins.mjs, #5649: an image built on the ISE machine, not a workflow's)
export const PINNED = [{ kind: 'reported', name: 'arm-none-eabi-gcc (a Zynq\'s PS programs\' compiler, its Docker image)', current: ARM_GCC_IMAGE,
  note: 'Debian bookworm\'s gcc-arm-none-eabi and libnewlib-arm-none-eabi; the image built again from a newer Debian' }];

/** The OCM's low part, where the program is linked and loaded with no DDR: [start, end). */
export { OCM };
/** The stack's size in bytes (after the program and its data). */
export const STACK = 0x4000;
/** The IRQ mode's stack's, of a program with its register map's interrupt (#4692): in its .bss, whatever its linker script. */
const IRQ_STACK = 0x1000;
/** The compiler's options: the Cortex-A9 in the ARM state, no floating-point unit used (the startup does not turn the
 *  VFP on), no unaligned access made for a packed structure's fields (the startup leaves the MMU off: the memory is then
 *  Strongly-ordered, where the architecture has none, #9686), freestanding C (no operating system: newlib's nosys stubs), -O2. */
export const PS_CFLAGS = ['-mcpu=cortex-a9', '-marm', '-mfloat-abi=soft', '-mno-unaligned-access', '-O2', '-g', '-Wall', '-ffreestanding'];
const PS_LDFLAGS = ['-nostartfiles', '--specs=nosys.specs'];
// a program's sources: C, headers, assembly (.s, and .S preprocessed), a linker script
const SOURCE = /\.(c|h|s|S|ld)$/;
const UNIT = /\.(c|s|S)$/;
const STARTUP = /^(startup|crt0)\.S$/i;

/** Silinx's startup code (GNU assembler, ARM state) of a program in memory `m`: the vectors at its start, the Supervisor mode
 *  with interrupts off, in the DDR the vectors' address in VBAR, the stack, the .bss zeroed, main called; its return a wait
 *  for ever. `irq`: the program's function of its register map's interrupt (psProgramIrq's, #4692; null: none, the IRQ vector a
 *  wait for ever): the IRQ mode's stack, and its handler, which reads the interrupt controller's ICCIAR (acknowledged), calls
 *  the function for the interrupt 61 (IRQ_F2P[0]) and writes ICCEOIR (ended), but for the spurious 1023 (UG585, mpcore). */
export const psStartup = (m = OCM_MEMORY, irq = null) => [
  `/* Silinx's startup code of a Zynq's PS program (#4687): CPU 0, bare metal, in ${m.name}. */`,
  '  .syntax unified',
  '  .arm',
  '  .section .vectors, "ax"',
  '  .global _start',
  '_start:',
  '  b _reset            /* reset */',
  '  b .                 /* undefined instruction */',
  '  b .                 /* supervisor call */',
  '  b .                 /* prefetch abort */',
  '  b .                 /* data abort */',
  '  b .                 /* (reserved) */',
  irq ? '  b _irq              /* IRQ */' : '  b .                 /* IRQ */',
  '  b .                 /* FIQ */',
  '',
  '  .text',
  '_reset:',
  '  cpsid if, #0x13     /* the Supervisor mode, IRQ and FIQ off */',
  ...(m.start || irq ? ['  ldr r0, =_start', `  mcr p15, 0, r0, c12, c0, 0   /* VBAR: its vectors${m.start ? ', not address 0' : ''} */`] : []),
  ...(irq ? ['  cpsid if, #0x12     /* the IRQ mode, for its stack */', '  ldr sp, =_irq_stack_top', '  cpsid if, #0x13'] : []),
  '  ldr sp, =__stack_top',
  '  ldr r0, =__bss_start',
  '  ldr r1, =__bss_end',
  '  mov r2, #0',
  '1:',
  '  cmp r0, r1',
  '  strlo r2, [r0], #4',
  '  blo 1b',
  '  bl main',
  '2:',
  '  wfe',
  '  b 2b',
  '',
  ...(irq ? ['_irq:', '  sub lr, lr, #4', '  push {r0-r3, r12, lr}', '  ldr r0, =0xF8F0010C /* ICCIAR: the interrupt acknowledged */', '  ldr r0, [r0]',
    '  push {r0, r1}       /* (two registers: the stack on 8 bytes) */', '  ubfx r1, r0, #0, #10', '  cmp r1, #61         /* IRQ_F2P[0] */', `  bleq ${irq}`, '  pop {r0, r1}',
    '  ubfx r1, r0, #0, #10', '  ldr r2, =1023       /* (spurious: none to end) */', '  cmp r1, r2', '  ldrne r2, =0xF8F00110 /* ICCEOIR: ended */', '  strne r0, [r2]',
    '  pop {r0-r3, r12, lr}', '  movs pc, lr', '', '  .bss', '  .balign 8', `  .space ${IRQ_STACK}`, '_irq_stack_top:', ''] : []),
].join('\n');
/** The on-chip memory's. */
export const PS_STARTUP = psStartup();

const hex = (n) => `0x${n.toString(16).toUpperCase().padStart(8, '0')}`;

/** Silinx's linker script of a program in memory `m`: its vectors first, its stack after its data. */
export const psLinkerScript = (m = OCM_MEMORY) => [
  m.id ? `/* Silinx's linker script of a Zynq's PS program (#4692): the DDR, from ${hex(m.start)}. */`
    : '/* Silinx\'s linker script of a Zynq\'s PS program (#4687): the on-chip memory\'s low 192 KB, no DDR. */',
  'ENTRY(_start)',
  'MEMORY',
  '{',
  `  ${m.region} (rwx) : ORIGIN = ${hex(m.start)}, LENGTH = ${hex(m.end - m.start)}`,
  '}',
  'SECTIONS',
  '{',
  `  .text : { KEEP(*(.vectors)) *(.text .text.*) } > ${m.region}`,
  '  /DISCARD/ : { *(.ARM.exidx*) *(.ARM.extab*) }',   // (no unwinding in C on bare metal: gcc makes none, clang one per function, #5904)
  `  .rodata : { *(.rodata .rodata.*) } > ${m.region}`,
  `  .data : { *(.data .data.*) } > ${m.region}`,
  `  .bss (NOLOAD) : { . = ALIGN(4); __bss_start = .; *(.bss .bss.*) *(COMMON) . = ALIGN(4); __bss_end = .; } > ${m.region}`,
  `  .stack (NOLOAD) : { . = ALIGN(8); . = . + ${hex(STACK)}; __stack_top = .; } > ${m.region}`,
  '}',
  '',
].join('\n');
/** The on-chip memory's. */
export const PS_LINKER_SCRIPT = psLinkerScript();

/**
 * The PS program of the node `node` (a System's FPGA node, a single device project's too: its device's folder, #7200's step 3), `files`
 * the project's: { dir (its ps/ folder's path in the project), sources (its C, headers, assembly and linker script), units
 * (those compiled), startup (the user's startup, or null: Silinx's), script (the user's linker script, or null: Silinx's),
 * elf (its ELF's path in the build folder), memory (where it is linked, core/zynq-ps-memory.js) } or { error }.
 */
export function psProgram(node, files = []) {
  const id = node?.id;
  if (!psOfBoard(node?.board, node?.variant)) return { error: `${id}: its board ${node?.board || '(none)'} has no processing system (a Zynq board's: ${zynqBoardsSaid()})` };
  const noMem = node.psMem && psMemError(node.psMem, psOfBoard(node.board, node.variant));
  if (noMem) return { error: `${id}: ${noMem}` };
  const memory = psMemory(nodePs(node));
  if (memory.error) return { error: `${id}: ${memory.error}` };
  // (its node's folder's ps/, a single device's its device's folder, #7013, #7309; a project of before, its files at its
  // root, not moved yet: its ps/ there)
  const own = psNodeRoot(node, files);
  const rel = (f) => (own ? relInNode(f, own) : f);
  const dir = `${own ? `${own}/` : ''}ps`;
  const sources = files.filter((f) => SOURCE.test(f) && isPsPath(rel(f))).sort();
  const units = sources.filter((f) => UNIT.test(f));
  if (!units.some((f) => /\.c$/.test(f))) return { error: `${id}: no C in its ${dir}/ (its PS program: a .c, Add Source's PS Program)` };
  const scripts = sources.filter((f) => /\.ld$/.test(f));
  if (scripts.length > 1) return { error: `${id}: two linker scripts in its ${dir}/ (${scripts.join(', ')}): one, or none for Silinx's` };
  const startup = units.find((f) => STARTUP.test(f.split('/').pop())) || null;
  return { dir, sources, units, startup, script: scripts[0] || null, elf: `out/${id}.elf`, memory };
}

/**
 * psProgram's of the node `node`, with `irq`: its program's function of the interrupt of its register map (`<map>_irq`,
 * core/regmap-c.js), which Silinx's startup code calls (#4692); null with no map, no interrupt in it, or the user's own
 * startup code. `read(path)`: a file's text. A map with an interrupt and an error is one: { error }.
 */
export async function psProgramIrq(node, files, read) {
  const prog = psProgram(node, files);
  if (prog.error || prog.startup || !node.psMap || !files.includes(node.psMap)) return prog.error ? prog : { ...prog, irq: null };
  const m = readRegmap(withoutMark(await read(node.psMap))).regmap;
  if (!m?.irq) return { ...prog, irq: null };
  const wrong = checkRegmap(m).filter((d) => d.severity === 'error').map((d) => d.message);
  return wrong.length ? { error: `${node.id}: ${node.psMap}: ${wrong.join('; ')}` } : { ...prog, irq: `${m.name}_irq` };
}

/**
 * The project's node whose PS program is compiled or run (the local server's and the browser edition's): a System's FPGA
 * node on a Zynq board (`node`, its id), a single device project's one node (no `node`), of the project `name` (`pj` its
 * silinx.json, `files` its paths, `texts` its System document's text): { node } or { status (403, 400), error }. `tool`:
 * the program the refusal of an untrusted project names.
 */
export function psNodeOfProject(name, pj, files, texts, node, tool) {
  // (a compiler run on the project's own text, its includes read from this computer: a trusted project's only, as ISE's, #2830)
  if (!isTrusted(pj)) return { status: 403, error: untrustedMessage(name, tool, pj) };
  const no = (error) => ({ status: 400, error });
  const r = projectBenchModel(pj, { files, texts });
  if (r.error) return no(`${r.system}: ${r.error}`);
  if (!r.model) return no(`the project '${name}' has no Zynq board on its bench: a PS program is a Zynq board's`);
  const zynq = r.model.nodes.filter((n) => n.kind === 'fpga' && psOfBoard(n.board, n.variant));
  if (r.implicit) {
    if (node != null && node !== '') return no(`node: the project '${name}' has one Zynq device: its PS program is compiled with no node`);
    if (!zynq.length) return no(`the project '${name}' is not on a Zynq board (${zynqBoardsSaid()}): its board ${pj.board || '(none)'} has no processing system`);
    return { node: zynq[0] };
  }
  if (node == null || node === '') return no(`node: the device whose PS program is compiled (its Zynq devices: ${zynq.map((n) => n.id).join(', ') || 'none'})`);
  const n = r.model.nodes.find((x) => x.id === node);
  if (!n) return no(`no device '${node}' on the bench of '${name}' (its Zynq devices: ${zynq.map((x) => x.id).join(', ') || 'none'})`);
  if (!zynq.includes(n)) return no(`${n.id}: not an FPGA node on a Zynq board (${zynqBoardsSaid()}): no processing system`);
  return { node: n };
}

/** The build folder of a node's PS program (the project's path): build/nodes/<id>/ps/, a single device project's node's too (#7200's step 3). */
export const psBuildDir = (node) => `build/nodes/${node.id}/ps`;

/** Where the record of what a node's PS program was compiled from is (#4690), beside its ELF's out/. */
export const psRecordPath = (node) => `${psBuildDir(node)}/built-from.json`;

/** The record of the program `prog` (psProgram's) compiled from its sources (`read(path)`: a source's text as
 *  the stores read it, its byte order mark left out here if it has one): { sources: { path: hash }, memory: 'ddr' (when
 *  it is linked there), irq (its interrupt's function, when its startup code calls one) }. */
export async function psRecord(prog, read) {
  const sources = {};
  for (const f of prog.sources) sources[f] = await hashText(withoutMark(await read(f)));
  return { sources, ...(prog.memory?.id ? { memory: prog.memory.id } : {}), ...(prog.irq ? { irq: prog.irq } : {}) };
}

/** Why the program compiled with the record `record` (psRecord's; null: none) is not one for the memory of `prog`, or null. */
export const psOtherMemory = (record, prog) => ((record?.memory ?? '') === (prog.memory?.id ?? '') ? null
  : `was compiled for ${record?.memory ? 'the DDR' : 'the on-chip memory'}, not for ${prog.memory.name}`);

/** Why the program compiled with the record `record` is not one for the interrupt of the map of `prog` (psProgramIrq's), or null. */
export const psOtherIrq = (record, prog, node) => ((record?.irq ?? null) === prog.irq ? null : `is out of date (the interrupt of ${node.psMap ?? 'its register map'} changed)`);

/**
 * The node `node`'s compiled PS program for a run (#4690): { name (its ELF's path), data (its bytes) }, or { error }: not
 * compiled, or compiled from other sources than the project's now (never run: it would not be the program shown).
 * `files`: the project's paths; `read(path)`: a file's text, an .elf's bytes (an error when it is not there).
 */
export async function psBuilt(node, files, read) {
  const prog = await psProgramIrq(node, files, read);
  if (prog.error) return prog;
  const at = `${psBuildDir(node)}/${prog.elf}`, again = 'Compile PS Program, then run it again';
  const no = (why) => ({ error: `${node.id}: its PS's compiled program ${why}: ${again}` });
  let data = null, record = null;
  try { data = await read(at); } catch { /* none */ }
  if (!data?.length) return no('is not there yet');
  try { record = JSON.parse(await read(psRecordPath(node))); } catch { /* none */ }
  if (!record?.sources) return no('has no record of its sources');
  const other = psOtherMemory(record, prog) ?? psOtherIrq(record, prog, node);
  if (other) return no(other);
  const now = (await psRecord(prog, read)).sources, was = record.sources;
  for (const f of prog.sources) if (now[f] !== was[f]) return no(`is out of date (${f} ${f in was ? 'changed' : 'is new'})`);
  const gone = Object.keys(was).find((f) => !(f in now));
  return gone ? no(`is out of date (${gone} was removed)`) : { name: at, data };
}

/**
 * The command that makes the program's ELF in its build folder, from its sources copied into src/ (`units`, their paths
 * there, src/…; Silinx's startup.S and ps.ld written beside them when the user has none): [cmd, args] run in that folder.
 * `gcc`: arm-none-eabi-gcc's path.
 */
export function psCommand({ gcc, prog, units }) {
  const script = prog.script ? `src/${prog.script.slice(prog.dir.length + 1)}` : 'silinx/ps.ld';
  return [gcc, [...PS_CFLAGS, ...PS_LDFLAGS, '-T', script, ...(prog.startup ? [] : ['silinx/startup.S']), ...units,
    '-o', prog.elf, `-Wl,-Map=${prog.elf.replace(/\.elf$/, '.map')}`]];
}

const whoOf = (node) => `${node.id}`;   // (a single device's node's too, #7200's step 3)

/** The job's first line: the program, its compiler (`by`), its startup code and linker script, its build folder. */
export const psStartLine = (node, prog, by) => `${whoOf(node)}: its PS program (${prog.units.length} C and assembly file(s) of ${prog.dir}/) for the Cortex-A9, by ${by}, `
  + `with ${prog.startup ? `its ${prog.startup}` : `Silinx's startup code${prog.irq ? ` (its IRQ handler calls ${prog.irq})` : ''}`} and ${prog.script ? `its ${prog.script}` : `Silinx's linker script (${prog.memory.name})`}, in ${psBuildDir(node)}/.`;

/** The job's last line: its ELF (`at`, its path in the project; `elf` psElf's) in memory `m`, its size and entry. */
export const psDoneLine = (node, at, elf, m = OCM_MEMORY) => `${whoOf(node)}: its PS program ${at}, ${elf.size} bytes loaded in ${m.name} (${elf.memsz} of its `
  + `${memorySize(m)} used, its .bss and stack included), its entry 0x${elf.entry.toString(16).padStart(8, '0')}.`;

const sh = (s) => (/^[\w./=,:+-]+$/.test(s) ? s : `'${String(s).replace(/'/g, `'\\''`)}'`);

/** The shell script that makes the program's ELF in arm-none-eabi-gcc's Docker image (its build folder at /work):
 *  the compiler found on the image's PATH, then psCommand's. */
export function psScript({ prog, units }) {
  const [, args] = psCommand({ gcc: 'arm-none-eabi-gcc', prog, units });
  return ['#!/bin/bash', '# Silinx: a Zynq\'s PS program made by arm-none-eabi-gcc (#4687)',
    'command -v arm-none-eabi-gcc >/dev/null || { echo "ERROR: no arm-none-eabi-gcc in this image" >&2; exit 127; }',
    'mkdir -p out',
    ['arm-none-eabi-gcc', ...args.map(sh)].join(' '), ''].join('\n');
}

/** The compiler's path of a source (`p`: src/…, relative to its build folder, or under `dir`, the build folder) as the
 *  project's: `<its ps/ folder>/<its path there>`; Silinx's own as silinx/…; else null. */
export function psFileOf(p, dir, prog) {
  let f = String(p).replace(/\\/g, '/');
  const d = String(dir || '').replace(/\\/g, '/').replace(/\/$/, '');
  if (d && f.startsWith(`${d}/`)) f = f.slice(d.length + 1);
  f = f.replace(/^\/work\//, '').replace(/^\.\//, '');
  return f.startsWith('src/') ? `${prog.dir}/${f.slice(4)}` : f.startsWith('silinx/') ? `Silinx's ${f.slice(7)}` : null;
}

// the linker's `region 'OCM' overflowed by N bytes` and `will not fit in region` lines (the DDR's, 'DDR')
const OVERFLOW = /region [`'](?:OCM|DDR)' overflowed by (\d+) bytes/;

/** The compiler's output (`text`) as the console's lines: gcc's, the assembler's and the linker's errors and warnings,
 *  by the project's file (`fileOf`); its memory `mem` overflowed said as such. { errors, warnings }. */
export function psMessages(text, fileOf = () => null, mem = OCM_MEMORY) {
  const m = xc16Messages(text, fileOf);
  const o = OVERFLOW.exec(String(text));
  if (o) m.errors.push(`ERROR: the program does not fit in ${mem.name}'s ${memorySize(mem)} (its stack's ${STACK / 1024} KB included): ${o[1]} bytes too many`);
  return m;
}

/**
 * The program's ELF (`bytes`) checked: { entry, segments, size, memsz } (core/elf32.js's) or { error }: an ARM
 * executable, its segments in memory `m` (the OCM's low part, or the DDR), its entry there.
 */
export function psElf(bytes, m = OCM_MEMORY) {
  const e = readElf32(bytes);
  if (e.error) return { error: `its ELF: ${e.error}` };
  if (!e.segments.length) return { error: 'its ELF: nothing to load' };
  const out = e.segments.find((s) => s.addr < m.start || s.addr + s.memsz > m.end);
  if (out) return { error: `its ELF: a segment at ${hex(out.addr)}–${hex(out.addr + out.memsz - 1)}, outside ${m.name}'s ${hex(m.start)}–${hex(m.end - 1)} (its linker script)` };
  if (e.entry < m.start || e.entry >= m.end) return { error: `its ELF: its entry point ${hex(e.entry)} is outside ${m.name}` };
  return e;
}
