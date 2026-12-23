// Test helper (not a test file): an ESP32-C3's C program (#9232, phase 3) compiled for the RISC-V itself, with Silinx's
// startup and linker script, and run on the emulated chip from its reset. RISCV: @silinx/clang-riscv as the local
// server has it (server/clang-riscv.js: installed, else its pinned download), or the unpacked package in the folder
// SILINX_CLANG_RISCV, a build of pmnmalo/clang-riscv not published yet.
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { STM32_CFLAGS } from '../core/stm32-compile.js';
import { esp32c3SilinxFiles, esp32c3Elf } from '../core/esp32c3-compile.js';
import { clangRiscv } from '../server/clang-riscv.js';
import { Esp32c3 } from '../packages/silinx-riscv/src/index.js';

const folder = process.env.SILINX_CLANG_RISCV;
export const RISCV = folder ? await import(pathToFileURL(path.resolve(folder, 'gen/bundle.js')).href) : await clangRiscv();

const MACHINE = ['--target=riscv32-unknown-none-elf', '-march=rv32imc_zicsr_zifencei', '-mabi=ilp32'];
const CFLAGS = [...STM32_CFLAGS, '-Wextra', '-Werror=implicit-function-declaration'];
// (a section the linker script does not place is said; those the chip never loads are not)
const UNLOADED = /^ld\.lld: warning: .* is being placed in '\.(debug_\w+|comment|riscv\.attributes|symtab|shstrtab|strtab)'\n/gm;

/** The program `source` (its main) with Silinx's files, compiled (`flags` last) and linked: { elf, output (the tools' messages) }. */
export async function buildRiscv(source, flags = []) {
  let tree = { silinx: esp32c3SilinxFiles(), 'main.c': source }, output = '';
  const decoder = new TextDecoder(), take = (b) => { if (b) output += decoder.decode(b); };
  const said = () => output.replace(UNLOADED, '');
  const step = async (run, args) => {
    try { tree = await run(args, tree, { stdout: take, stderr: take }); } catch (e) { throw new Error(`${args.at(-1)}: ${e.message}\n${said()}`); }
  };
  await step(RISCV.runClang, ['clang', ...MACHINE, '-c', 'silinx/startup.s', '-o', 'startup.o']);
  for (const [file, o] of [['main.c', 'main.o'], ['silinx/silinx.c', 'silinx.o'], ['silinx/system.c', 'system.o']]) await step(RISCV.runClang, ['clang', ...MACHINE, ...CFLAGS, ...flags, '-c', file, '-o', o]);
  await step(RISCV.commands['ld.lld'], ['-T', 'silinx/esp32c3.ld', '--gc-sections', '--orphan-handling=warn', 'startup.o', 'main.o', 'silinx.o', 'system.o',
    '-L/usr/riscv32-unknown-none-elf/lib', '--start-group', '-lc', '-lm', '-lclang_rt.builtins', '--end-group', '-o', 'main.elf']);
  return { elf: tree['main.elf'], output: said() };
}

/** The program run from the chip's reset to its EBREAK (a `bkpt 0` is one), in `limit` ps at most: the chip (its pins'
 *  changes, its UARTs' bytes in `sent`); `during(chip, t)` called about every microsecond. */
export async function runRiscv(source, { limit = 50e9, during = () => {}, flags = [] } = {}) {
  const { elf, output } = await buildRiscv(source.replaceAll('bkpt 0', 'ebreak'), flags), program = esp32c3Elf(elf);
  if (program.error) throw new Error(program.error);
  const c = new Esp32c3();
  c.cpu.debug = true;
  c.changes = [];
  c.sent = [[], []];
  c.gpio.onChange((pin, value, t) => c.changes.push([pin, value, t]));
  c.uarts.forEach((u, i) => u.onTransmit((b) => c.sent[i].push(b)));
  c.load({ entry: program.entry, segments: program.segments.map((s) => ({ address: s.address, data: s.bytes })) });
  c.messages = () => c.cpu.log.map((m) => m.message);
  c.word = (a) => c.bus.read(a, 4);
  for (let t = 0; !c.cpu.halted; t += 1e6) {
    if (t > limit) throw new Error(`no EBREAK in ${limit} ps: pc 0x${c.cpu.pc.toString(16)}; ${c.messages().join('; ')}`);
    c.runTo(t);
    during(c, t);
  }
  c.output = output;
  c.global = (n, i = 0) => c.bus.read(program.symbols.get(n).value + 4 * i, 4) >>> 0;
  return c;
}
