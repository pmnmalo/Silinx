// Test helper (not a test file): an STM32 program built by @silinx/clang-arm in Node, as the browser's worker builds it
// (core/stm32-clang.js stm32ClangBuild with clang-arm's commands as its runner), and run on the Cortex-M emulator
// (packages/silinx-cortexm) with the peripherals' space as plain memory until the emulator has them (#6647's phase 3):
// a program's writes to its registers are read back from there.
import { commands } from '@silinx/clang-arm';
import { stm32Program, stm32Elf } from '../core/stm32-compile.js';
import { stm32ClangBuild } from '../core/stm32-clang.js';
import { createMcu } from '../packages/silinx-cortexm/src/index.js';

const decoder = new TextDecoder();

/** clang-arm's commands as stm32ClangBuild's runner: { tree, output, ok }. */
export async function clangRun(tool, args, tree) {
  let output = '';
  const o = { stdout: (b) => { if (b) output += decoder.decode(b); }, stderr: (b) => { if (b) output += decoder.decode(b); } };
  try {
    return { tree: await commands[tool](args, tree, o), output, ok: true };
  } catch (e) {
    return { tree, output: `${output}${e.code === undefined ? e.message : ''}`, ok: false };
  }
}

const cache = new Map();

/** The program of `texts` (project path -> text, under `dir`) built for `part` by clang: stm32ClangBuild's result,
 *  with `prog`. Cached. */
export async function buildClang(part, texts, { dir = 'node', name = 'program' } = {}) {
  const key = JSON.stringify([part, texts, dir, name]);
  if (!cache.has(key)) {
    const prog = stm32Program(part, Object.keys(texts), { dir, name });
    if (prog.error) return { prog, errors: [prog.error], warnings: [], elf: null };
    cache.set(key, { prog, ...(await stm32ClangBuild(prog, texts, clangRun)) });
  }
  return cache.get(key);
}

/** The ELF run from its reset on `part`'s emulator, the peripherals' space (0x40000000-0x4002FFFF) plain memory:
 *  the MCU, its image (stm32Elf's) and per(address) the peripherals' word there. */
export function boot(elf, part) {
  const image = stm32Elf(elf, part);
  if (image.error) throw new Error(image.error);
  const mcu = createMcu(part);
  const periph = mcu.bus.memory('peripherals', 0x40000000, 0x30000);
  mcu.load({ segments: image.segments });
  mcu.image = image;
  mcu.sym = (name) => {
    const s = image.symbols.get(name);
    if (!s) throw new Error(`no symbol ${name}`);
    return s.value;
  };
  mcu.per = (address) => periph.view.getUint32(address - 0x40000000, true);
  return mcu;
}

/** Function `name` of a booted program called with r0-r3 `args`, run until it returns to `halt` (a BKPT of the
 *  program's: void halt(void) { __BKPT(); }); the CPU. */
export function callIn(mcu, name, args = [], cycles = 1e6) {
  const cpu = mcu.cpu;
  cpu.halted = null;
  args.forEach((a, i) => { cpu.r[i] = a; });
  cpu.r[13] = 0x20000000 + mcu.part.sram;
  cpu.r[14] = mcu.sym('halt') | 1;
  cpu.pc = cpu.next = mcu.sym(name) & ~1;
  cpu.t = 1;
  cpu.run(cycles);
  if (!cpu.halted) throw new Error(`${name} did not return (pc 0x${cpu.pc.toString(16)}${cpu.lockup ? `, ${cpu.lockup.reason}` : ''})`);
  return cpu;
}
