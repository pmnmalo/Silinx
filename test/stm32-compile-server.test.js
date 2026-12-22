// An STM32 program compiled by the local server's arm-none-eabi-gcc (#6647, phase 2; server/stm32-compile.js): on a
// stand-in for gcc (test/fixtures/arm-gcc-stub: its arguments kept, its #error and #warning lines said as gcc says them,
// its ELF at STUB_ADDR), the build folder (the program's sources in src/, Silinx's files in silinx/), gcc's command, the
// messages by the project's file and line, the ELF checked against the part's flash; with the real arm-none-eabi-gcc,
// where it is installed or its image in this computer's Docker is asked for (test/compilers-lib.mjs), the Blue Pill's
// blinky built with no warning and run on the Cortex-M emulator.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileStm32 } from '../server/stm32-compile.js';
import { detectArmGcc } from '../server/zynq-ps-compile.js';
import { DOCKER_ISOLATION } from '../server/ise.js';
import { assertThere, compilersConfig, skipWithout } from './compilers-lib.mjs';
import { stm32Program, stm32GccCommand } from '../core/stm32-compile.js';
import { boot } from './stm32-lib.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const STUB = path.join(ROOT, 'test/fixtures/arm-gcc-stub/arm-none-eabi-gcc');
const WIN = process.platform === 'win32' ? 'the stand-in for arm-none-eabi-gcc is a script run by its #! line, not on Windows' : false;   // (#7121, as test/zynq-ps-compile-server.test.js's)
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-stm32-'));

test('#6647 the server\'s build: the sources in src/, Silinx\'s files in silinx/, gcc\'s command, its ELF checked against the flash', { skip: WIN }, async () => {
  const root = path.join(tmp(), 'build');
  const texts = { 'blue/main.c': 'int main(void) { return 0; }\n', 'blue/lib/led.h': '#define LED 13\n' };
  const prog = stm32Program('stm32f103c8', Object.keys(texts), { dir: 'blue', name: 'blue' });
  process.env.STUB_ADDR = String(0x08000000);
  try {
    const r = await compileStm32({ gcc: STUB, prog, texts, root });
    assert.deepEqual([r.errors, r.warnings], [[], []]);
    assert.equal(r.image.flash, 8);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, 'args.json'), 'utf8')), stm32GccCommand({ gcc: STUB, prog })[1]);
    assert.deepEqual(fs.readdirSync(path.join(root, 'silinx')).sort(), ['cortex_m.h', 'startup.c', 'stm32.h', 'stm32.ld', 'stm32f1.h', 'system.c']);
    assert.equal(fs.readFileSync(path.join(root, 'src/lib/led.h'), 'utf8'), '#define LED 13\n');
    // an ELF outside the flash: refused
    process.env.STUB_ADDR = '0';
    const out = await compileStm32({ gcc: STUB, prog, texts, root });
    assert.equal(out.elf, null);
    assert.deepEqual(out.errors, ['ERROR: its ELF: a segment at 0x00000000–0x00000007, outside the STM32F103C8\'s flash 0x08000000–0x0800FFFF (its linker script)']);
  } finally { delete process.env.STUB_ADDR; }
});

test('#6647 the server\'s build: gcc\'s errors and warnings by the project\'s file and line; gcc missing', { skip: WIN }, async () => {
  const root = path.join(tmp(), 'build');
  const texts = { 'n/main.c': 'int main(void) {\n#warning check the clock\n  return 0;\n#error no board\n}\n' };
  const prog = stm32Program('stm32f401re', Object.keys(texts), { dir: 'n', name: 'n' });
  const r = await compileStm32({ gcc: STUB, prog, texts, root });
  assert.deepEqual(r, { elf: null, image: null, errors: ['ERROR: n/main.c:4:2: #error no board'], warnings: ['WARNING: n/main.c:2:2: #warning check the clock'] });
  const none = await compileStm32({ gcc: path.join(root, 'no-gcc'), prog, texts, root });
  assert.deepEqual(none.errors, ['ERROR: arm-none-eabi-gcc failed (not found): no message']);
});

const gcc = await detectArmGcc(compilersConfig());
// arm-none-eabi-gcc's path: this computer's, or a script that runs the image's on the build folder (its working folder,
// at /work: the command's paths are relative to it), as this process's user on Linux (server/image-remote.js's rule)
function gccPath(tool, dir) {
  if (tool.via !== 'docker') return tool.path;
  const user = process.platform === 'linux' ? ` --user ${process.getuid()}:${process.getgid()}` : '';
  const sh = path.join(dir, 'arm-none-eabi-gcc');
  fs.writeFileSync(sh, `#!/bin/sh\nexec '${tool.docker}' run --rm --pull=never ${DOCKER_ISOLATION.join(' ')}${user} -v "$PWD":/work -w /work ${tool.image} arm-none-eabi-gcc "$@"\n`, { mode: 0o755 });
  return sh;
}
// (its image over ssh, a config.json's: the server compiles an STM32's program on this computer alone)
const SKIP = gcc.via === 'ssh' ? 'arm-none-eabi-gcc over ssh: an STM32\'s program is compiled on this computer' : skipWithout(gcc, 'arm-none-eabi-gcc');
test('#6647 the real arm-none-eabi-gcc: the Blue Pill\'s blinky built with no warning, run on the emulator', { skip: SKIP, timeout: 300000 }, async () => {
  assertThere(gcc, 'arm-none-eabi-gcc');
  const texts = { 'blue/main.c': `#include "stm32.h"
volatile uint32_t ticks;
void SysTick_Handler(void) { ticks++; }
int main(void) {
  RCC->APB2ENR |= RCC_APB2ENR_IOPCEN;
  GPIOC->CRH = (GPIOC->CRH & ~(GPIO_CRH_MODE13 | GPIO_CRH_CNF13)) | GPIO_CRH_MODE13_1;
  SysTick_Config(SystemCoreClock / 1000);
  while (ticks < 3) __WFI();
  __BKPT();
  return 0;
}
` };
  const prog = stm32Program('stm32f103c8', Object.keys(texts), { dir: 'blue', name: 'blue' });
  const dir = tmp();
  const r = await compileStm32({ gcc: gccPath(gcc, dir), prog, texts, root: path.join(dir, 'build') });
  assert.deepEqual([r.errors, r.warnings], [[], []]);
  const mcu = boot(r.elf, 'stm32f103c8');
  mcu.cpu.run(100000);
  assert.equal(mcu.cpu.halted?.reason, 'breakpoint');
  assert.equal(mcu.bus.read(mcu.sym('ticks'), 4), 3);
});
