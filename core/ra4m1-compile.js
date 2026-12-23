// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A C program of the RA4M1 compiled (#10124: the Arduino Uno R4's part): what its build needs besides the compiler, on the
// STM32's (core/stm32-compile.js: the startup code and the linker script it writes for any Cortex-M part, the ELF checked;
// core/stm32-clang.js stm32ClangBuild runs it, @silinx/clang-arm's Cortex-M4 multilib, in the browser and on the local
// server): Silinx's files of the build (silinx/: ra4m1.h, core/ra4m1-header.js; the startup; system.c, the clocks).
//
// The program as the board's is: Arduino's bootloader has the flash's first 16 KB, the program starts at 0x4000 with its
// vector table (IEL0_IRQHandler… the ICU's links' handlers). The startup says where that table is (VTOR), and SystemInit
// sets the clocks whatever the bootloader left: HOCO 48 MHz, ICLK 48, PCLKB and FCLK 24. Isomorphic ES module, no DOM.
import { CORTEX_M_H } from './stm32-header-core.js';
import { RA4M1_H, IRQ_RA4M1 } from './ra4m1-header.js';
import { stm32Elf, stm32LinkerScript, stm32Program, stm32Startup } from './stm32-compile.js';
import { STM32_STDIO } from './stm32-clang.js';
import { RA4M1 } from '../packages/silinx-cortexm/src/ra4m1.js';

/** Where a program starts in the flash, after the board's bootloader. */
export const RA4M1_START = 0x4000;

/** The part, as STM32_PARTS's: flash what the bootloader leaves of it, from origin; vtor: its table's address set by the
 *  startup; hz: ICLK as SystemInit sets it. */
const PART = {
  id: 'ra4m1', name: 'RA4M1', core: RA4M1.core, target: 'thumbv7em-none-eabi', cflags: ['-mcpu=cortex-m4', '-mthumb', '-mfloat-abi=soft'],
  hz: 48000000, irqs: IRQ_RA4M1, origin: RA4M1_START, flash: RA4M1.flash - RA4M1_START, sram: RA4M1.sram, vtor: true, issue: 10124,
};

/** Silinx's system.c: the manual's order (8.2.5's figure 8.2, 8.2.9, 8.2.10, 10.2.4): on MOCO while HOCO's frequency and the
 *  mode change, MEMWAIT before ICLK passes 32 MHz, the flash cache off meanwhile. */
const SYSTEM_C = String.raw`/* Silinx's system.c of the RA4M1 (#10124): HOCO at 48 MHz; ICLK, PCLKA, PCLKC and PCLKD 48 MHz, PCLKB and FCLK 24 MHz.
 * A program's own SystemInit replaces it. */
#include "ra4m1.h"

uint32_t SystemCoreClock = 48000000UL;

__attribute__((weak)) void SystemInit(void) {
  R_FCACHE->FCACHEE = 0;
  R_SYSTEM->PRCR = 0xA500U | R_SYSTEM_PRCR_PRC0_Msk | R_SYSTEM_PRCR_PRC1_Msk;
  /* on MOCO, 8 MHz, while the rest changes */
  R_SYSTEM->MOCOCR = 0;
  R_SYSTEM->SCKSCR = 1;
  /* the High-speed mode, HOCO stable or stopped as its register changes */
  if (!(R_SYSTEM->HOCOCR & R_SYSTEM_HOCOCR_HCSTP_Msk)) while (!(R_SYSTEM->OSCSF & R_SYSTEM_OSCSF_HOCOSF_Msk)) { }
  R_SYSTEM->OPCCR = 0;
  while (R_SYSTEM->OPCCR & R_SYSTEM_OPCCR_OPCMTSF_Msk) { }
  /* HOCO at 48 MHz (HCFRQ1 4), set with it stopped */
  if (R_SYSTEM->HOCOCR2 != 4U << 3) {
    R_SYSTEM->HOCOCR = R_SYSTEM_HOCOCR_HCSTP_Msk;
    while (R_SYSTEM->OSCSF & R_SYSTEM_OSCSF_HOCOSF_Msk) { }
    R_SYSTEM->HOCOCR2 = 4U << 3;
  }
  R_SYSTEM->HOCOCR = 0;
  while (!(R_SYSTEM->OSCSF & R_SYSTEM_OSCSF_HOCOSF_Msk)) { }
  /* the flash's wait, then the dividers, then HOCO */
  R_SYSTEM->MEMWAIT = R_SYSTEM_MEMWAIT_MEMWAIT_Msk;
  R_SYSTEM->SCKDIVCR = 0x10010100UL;
  R_SYSTEM->SCKSCR = 0;
  R_SYSTEM->PRCR = 0xA500U;
  R_FCACHE->FCACHEIV = R_FCACHE_FCACHEIV_FCACHEIV_Msk;
  while (R_FCACHE->FCACHEIV & R_FCACHE_FCACHEIV_FCACHEIV_Msk) { }
  R_FCACHE->FCACHEE = R_FCACHE_FCACHEE_FCACHEEN_Msk;
}
`;

/** Silinx's files of a build: silinx/ path -> text (the startup and the linker script unless the program has its own). */
export const ra4m1SilinxFiles = ({ startup = false, script = false } = {}) => ({
  'cortex_m.h': CORTEX_M_H, 'ra4m1.h': RA4M1_H, 'system.c': SYSTEM_C, 'stdio.c': STM32_STDIO,
  ...(startup ? {} : { 'startup.c': stm32Startup(PART) }),
  ...(script ? {} : { 'ra4m1.ld': stm32LinkerScript(PART) }),
});

// pages of 4 KB: in lld's of 64 KB, the ELF's headers before 0x4000 in its page would be loaded at 0, over the bootloader
const LDFLAGS = ['-z', 'max-page-size=4096'];

/** The program of `files` (the paths of its folder: `dir`, its node's in the project), as stm32Program's, with what
 *  stm32ClangBuild needs of another part; or { error }. */
export function ra4m1Program(files, { dir = '', name = 'program' } = {}) {
  const prog = stm32Program(PART, files, { dir, name });
  if (prog.error) return prog;
  const silinxFiles = ra4m1SilinxFiles({ startup: !!prog.startup, script: !!prog.script });
  return { ...prog, silinxFiles, silinxUnits: Object.keys(silinxFiles).filter((f) => /\.c$/.test(f)).map((f) => `silinx/${f}`), ld: 'silinx/ra4m1.ld', ldflags: LDFLAGS };
}

/** The program's ELF (`bytes`) checked, as stm32Elf's: its image after the bootloader, its vector table at RA4M1_START. */
export const ra4m1Elf = (bytes) => stm32Elf(bytes, PART);
