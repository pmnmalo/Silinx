// Test helper (not a test file): the Cortex-M emulator's tests' harness (#6647, test/cortexm-*.test.js). Programs are
// assembled and compiled by @silinx/clang-arm (LLVM's integrated assembler, clang and ld.lld in WebAssembly: an
// assembler and compiler independent of the emulator), linked for an STM32 part's memories, loaded into the emulator's
// microcontroller; a function is called with its arguments and run until it returns to `halt` (a BKPT).
import { commands } from '@silinx/clang-arm';
import { createMcu, readElf, PARTS } from '../packages/silinx-cortexm/src/index.js';

const TARGET = { 'cortex-m3': 'thumbv7m-none-eabi', 'cortex-m4': 'thumbv7em-none-eabi', 'cortex-m33': 'thumbv8m.main-none-eabi' };
const FPU = { 'cortex-m4': 'fpv4-sp-d16', 'cortex-m33': 'fpv5-sp-d16' };

/** The linker script: the vectors first in the flash, .data loaded from the flash, the stack at the SRAM's top. */
export function linkerScript(part) {
  const p = PARTS[part];
  return `ENTRY(reset)
MEMORY { FLASH (rx) : ORIGIN = 0x08000000, LENGTH = ${p.flash}
  RAM (rwx) : ORIGIN = 0x20000000, LENGTH = ${p.sram} }
SECTIONS {
  .text : { KEEP(*(.vectors)) *(.text*) *(.rodata*) } > FLASH
  .data : { *(.data*) } > RAM AT > FLASH
  .bss (NOLOAD) : { *(.bss*) *(COMMON) } > RAM
  __stack = ORIGIN(RAM) + LENGTH(RAM);
}
`;
}

/** The vector table and the halt a call returns to, for programs with none of their own. */
export const RUNTIME = `
  .syntax unified
  .thumb
  .section .vectors, "a"
  .word __stack
  .word reset
  .text
  .thumb_func
  .global reset
reset:
  bkpt #1
  .thumb_func
  .global halt
halt:
  bkpt #0
`;

const quiet = { stdout: () => {}, stderr: (b) => { if (b) errors.push(new TextDecoder().decode(b)); } };
let errors = [];
const cache = new Map();

/** The ELF of assembly `asm` and C `c` (either), for `part` (its core's target, or `core`'s: the part's memories with
 *  another core, the Cortex-M33's); `runtime`: RUNTIME added; `fpu`: the core's FPU (the M4F's, the M33's) and the
 *  hard-float ABI. Cached. */
export async function build({ asm = '', c = '', part = 'stm32f103c8', core = null, runtime = true, cflags = ['-O2'], fpu = false } = {}) {
  const key = JSON.stringify([asm, c, part, core, runtime, cflags, fpu]);
  if (cache.has(key)) return cache.get(key);
  core ??= PARTS[part].core;
  const files = { 'link.ld': linkerScript(part), 'rt.s': runtime ? RUNTIME : '', 'a.s': `.syntax unified\n.thumb\n${asm}\n`, 'b.c': c };
  const objects = [];
  errors = [];
  const cc = async (src, obj, extra = []) => {
    try {
      const out = await commands.clang([`--target=${TARGET[core]}`, `-mcpu=${core}`, ...(fpu ? ['-mfloat-abi=hard', `-mfpu=${FPU[core]}`] : ['-mfloat-abi=soft']), ...extra, '-c', src, '-o', obj], files, quiet);
      files[obj] = out[obj];
      objects.push(obj);
    } catch (e) { throw new Error(`clang ${src}: ${errors.join('')}`); }
  };
  if (runtime) await cc('rt.s', 'rt.o');
  if (asm) await cc('a.s', 'a.o');
  if (c) await cc('b.c', 'b.o', [...cflags, '-ffreestanding', '-fno-builtin', '-Wall']);
  let out;
  try {
    out = await commands['ld.lld'](['-T', 'link.ld', ...objects, '-o', 'a.elf'], files, quiet);
  } catch (e) { throw new Error(`ld.lld: ${errors.join('')}`); }
  const elf = out['a.elf'];
  cache.set(key, elf);
  return elf;
}

/** A microcontroller of `part` with the program loaded and reset; sym(name) a symbol's address. */
export async function load(options = {}) {
  const elf = await build(options);
  const image = readElf(elf);
  const part = options.part ?? 'stm32f103c8';
  const mcu = createMcu(options.core ? { ...PARTS[part], core: options.core } : part);
  mcu.load(image);
  mcu.sym = (name) => {
    const s = image.symbols.get(name);
    if (!s) throw new Error(`no symbol ${name}`);
    return s.value;
  };
  return mcu;
}

/** Calls function `name` (r0-r3 the arguments, the stack at the SRAM's top) and runs it to its return to `halt`;
 *  the CPU (its cycles and instructions counted from the call). */
export function call(mcu, name, args = [], { cycles = 1e6, setup = null } = {}) {
  const cpu = mcu.cpu;
  cpu.reset();
  cpu.cycles = 0;
  cpu.instructions = 0;
  args.forEach((a, i) => { cpu.r[i] = a; });
  cpu.r[14] = mcu.sym('halt') | 1;
  cpu.pc = cpu.next = mcu.sym(name) & ~1;
  cpu.t = 1;
  setup?.(cpu);
  cpu.run(cycles);
  if (!cpu.halted) throw new Error(`${name} did not return in ${cycles} cycles (pc 0x${cpu.pc.toString(16)}${cpu.lockup ? `, ${cpu.lockup.reason}` : ''})`);
  if (cpu.halted.pc !== (mcu.sym('halt') & ~1)) throw new Error(`${name} stopped at a BKPT at 0x${cpu.halted.pc.toString(16)}`);
  return cpu;
}
