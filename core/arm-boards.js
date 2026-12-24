// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The boards whose C and assembly clang builds for a Cortex-M of silinx-cortexm's, an STM32's (#6647) and an Arduino Uno
// R4's (#10124), as Try it needs them (core/try-c-stm32.js, core/try-asm-stm32.js): the build of a program for its part and
// the board that runs it, each engine loaded when one is tried. Isomorphic module.
import { ra4m1Program } from './ra4m1-compile.js';
import { stm32Program } from './stm32-compile.js';

/** The builds of those boards (core/boards-mcu.js MCU_BOARDS' `build`). */
export const ARM_BUILDS = ['stm32', 'ra4m1'];

/** The build of the program `sources` for the part `part` (nodeArm's: an STM32's chip, 'ra4m1'), stm32Program's. */
export const armProgram = (part, sources, names) => (part === 'ra4m1' ? ra4m1Program(sources, names) : stm32Program(part, sources, names));

/** The board `b` (mcuBoard's) running the ELF `elf`, on its own: core/bench-sim-stm32.js's ArmBoard. */
export async function armBoard(b, elf) {
  const firmware = { name: 'try.elf', data: elf };
  if (b.build === 'ra4m1') return new (await import('./bench-sim-ra4m1.js')).UnoR4Board({ board: b.id, firmware });
  return new (await import('./bench-sim-stm32.js')).Stm32Board({ part: b.chip, hse: b.hse, firmware });
}
