// Test helper (not a test file): Silinx's library of the ESP32-C3 (core/esp32c3-header.js, #9232, phase 3) run without a
// RISC-V compiler: compiled by clang-arm for a Cortex-M3 (silinx-cortexm's), whose accesses to the ESP32-C3's peripherals
// (0x60000000 to 0x600FFFFF) are the emulated chip's (silinx-riscv's), the time the same for both. What it proves is the C
// (its registers, their bits, its waits); the RISC-V code itself is test/esp32c3-riscv-lib.mjs's, which takes its place when a
// RISC-V compiler's folder is given.
import { Bus, Cpu, readElf } from '../packages/silinx-cortexm/src/index.js';
import { STM32_CFLAGS } from '../core/stm32-compile.js';
import { esp32c3SilinxFiles } from '../core/esp32c3-compile.js';
import { clangRun } from './stm32-lib.mjs';
import { chip, NO_WATCHDOGS } from './esp32c3-lib.mjs';
import { RISCV, runRiscv } from './esp32c3-riscv-lib.mjs';

const FLAGS = ['--target=thumbv7m-none-eabi', '-mcpu=cortex-m3', '-mthumb', ...STM32_CFLAGS, '-Wextra', '-Werror=implicit-function-declaration', '-Isilinx'];
const LD = `ENTRY(main) SECTIONS { . = 0x0; .text : { KEEP(*(.vectors)) *(.text .text.* .rodata .rodata.*) }
 . = 0x20000000; .data : { *(.data .data.*) } .bss : { *(.bss .bss.* COMMON) } /DISCARD/ : { *(.ARM.exidx*) } }`;

/** The program `source` (its main) with Silinx's files, compiled and linked: { elf, output (the tools' messages) }. */
async function buildHost(source) {
  let tree = { silinx: esp32c3SilinxFiles(), 'main.c': `${source}\n__attribute__((section(".vectors"), used)) void *const vectors[2] = { (void *) 0x20010000, (void *) main };\n`, 'host.ld': LD };
  let output = '';
  const step = async (tool, args) => { const r = await clangRun(tool, args, tree); output += r.output; if (!r.ok) throw new Error(`${tool}: ${r.output}`); tree = r.tree; };
  for (const [file, o] of [['main.c', 'main.o'], ['silinx/silinx.c', 'silinx.o'], ['silinx/system.c', 'system.o']]) await step('clang', [...FLAGS, '-c', file, '-o', o]);
  await step('ld.lld', ['-T', 'host.ld', '--gc-sections', 'main.o', 'silinx.o', 'system.o', '-L/usr/arm-none-eabi/lib/thumb/v7-m/nofp', '--start-group', '-lc', '-lclang_rt.builtins', '--end-group', '-o', 'host.elf']);
  return { elf: tree['host.elf'], output };
}

/** The program run to its BKPT, in `limit` ps at most: the chip (its pins' changes, its UARTs' bytes in `sent`), with
 *  global(name, i) a 32-bit global's value (an array's i-th); `during(chip, t)` called about every microsecond. */
export async function runHost(source, { limit = 50e9, during = () => {} } = {}) {
  if (RISCV) return runRiscv(source, { limit, during });
  const { elf, output } = await buildHost(source);
  const c = chip(`${NO_WATCHDOGS} here: j here`);
  c.sent = [[], []];
  c.uarts.forEach((u, i) => u.onTransmit((b) => c.sent[i].push(b)));
  c.runTo(5e6);
  const image = readElf(elf), bus = new Bus({ bitBand: false }), start = c.ps;
  bus.memory('flash', 0, 0x10000);
  bus.memory('ram', 0x20000000, 0x10000);
  const cpu = new Cpu({ bus, core: 'cortex-m3', debug: true });
  const at = (off) => { c.runTo(start + cpu.cycles * 25000); return 0x60000000 + off; };   // (the Cortex-M3 at 40 MHz)
  bus.device('the chip', 0x60000000, 0x100000, { read: (off, size) => c.bus.read(at(off), size), write: (off, size, v) => c.bus.write(at(off), size, v) });
  for (const s of image.segments) bus.load(s.address, s.bytes);
  cpu.reset();
  while (!cpu.halted) {
    cpu.run(40);
    at(0);
    during(c, c.ps - start);
    if (c.ps - start > limit) throw new Error(`no BKPT in ${limit} ps; ${c.messages().join('; ')}`);
  }
  c.output = output;
  c.global = (n, i = 0) => bus.read(image.symbols.get(n).value + 4 * i, 4);
  return c;
}
