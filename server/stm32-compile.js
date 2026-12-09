// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// An STM32 program compiled by the local server (#6647, phase 2): arm-none-eabi-gcc, the user's (the Arm GNU Toolchain,
// found as a Zynq's PS program's compiler is: config.json's paths['arm-none-eabi-gcc'], the PATH, Homebrew's or Arm's
// installer's folders, server/zynq-ps-compile.js armGccPath), with newlib-nano and libgcc for the part's core, so its C
// library and floating point are there (the browser's clang build has neither: core/stm32-clang.js). The program's
// sources are written into its build folder's src/, Silinx's files into silinx/ (core/stm32-compile.js), and linked to
// out/<name>.elf, checked to be in the part's flash; the compiler's errors and warnings by the project's file and line.
// A board's Compile process and its MCP tool call it when the STM32 boards come (#6647's phase 5).
import fs from 'node:fs/promises';
import path from 'node:path';
import { capture } from './jobs.js';
import { emptyBuildFolder } from './system-plan.js';
import { stm32Elf, stm32FileOf, stm32GccCommand, stm32Messages, stm32SilinxFiles, stm32Src } from '../core/stm32-compile.js';

/**
 * The program `prog` (core/stm32-compile.js stm32Program's) of the sources `texts` (their project paths to their text)
 * built in the folder `root` (emptied first, its record of the last build kept) by `gcc` (arm-none-eabi-gcc's path: armGccPath's): { elf (its bytes, or null), image
 * (stm32Elf's: its segments, flash and SRAM used), errors, warnings }.
 */
export async function compileStm32({ gcc, prog, texts, root, timeoutMs = 120000 }) {
  await emptyBuildFolder(root);   // (but for the record of its last build, #7947)
  const write = async (rel, text) => {
    const to = path.join(root, rel);
    await fs.mkdir(path.dirname(to), { recursive: true });
    await fs.writeFile(to, text);
  };
  for (const f of prog.sources) await write(stm32Src(prog, f), texts[f] ?? '');
  for (const [f, text] of Object.entries(stm32SilinxFiles(prog.id, { startup: !!prog.startup, script: !!prog.script }))) await write(`silinx/${f}`, text);
  await fs.mkdir(path.join(root, 'out'), { recursive: true });
  const [cmd, args] = stm32GccCommand({ gcc, prog });
  const r = await capture(cmd, args, { cwd: root, timeoutMs });
  const m = stm32Messages(r.out || '', (p) => stm32FileOf(p, root, prog), prog.id);
  if (r.code !== 0) {
    if (!m.errors.length) m.errors.push(`ERROR: arm-none-eabi-gcc failed (${r.error || `exit code ${r.code}`}): ${String(r.out || '').trim().split('\n').slice(-3).join(' ').slice(0, 300) || 'no message'}`);
    return { elf: null, image: null, ...m };
  }
  const bytes = await fs.readFile(path.join(root, prog.elf)).catch(() => null);
  if (!bytes) return { elf: null, image: null, errors: [...m.errors, `ERROR: arm-none-eabi-gcc made no ${prog.elf}`], warnings: m.warnings };
  const image = stm32Elf(new Uint8Array(bytes), prog.id);
  if (image.error) return { elf: null, image: null, errors: [...m.errors, `ERROR: ${image.error}`], warnings: m.warnings };
  return { elf: new Uint8Array(bytes), image, ...m };
}
