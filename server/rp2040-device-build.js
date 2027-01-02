// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A Raspberry Pi Pico's C program built by the local server (#9231, phase 2): its node's Build (POST /projects/:p/firmware,
// the bench's Build All, the MCP's run_process build), as an STM32's with no arm-none-eabi-gcc (server/stm32-device-build.js
// compileStm32NodeClang): its folder's C and assembly (core/bench-plan.js nodeRp2040) compiled and linked by clang and
// ld.lld in WebAssembly (@silinx/clang-arm in Node, in its sandbox: no trust asked; installed or downloaded by its first
// use, server/clang-arm.js), core/rp2040-device-build.js as the browser edition builds it; its image written as the node's
// firmware <id>/build/<id>.hex (a project's files are text), the ELF kept for its debugger, its memory report.
import fs from 'node:fs/promises';
import * as P from './projects.js';
import { noteRemoved, noteGone } from './own-writes.js';
import { nodeRp2040 } from '../core/bench-plan.js';
import { buildRp2040Node } from '../core/rp2040-device-build.js';
import { uf2Path } from '../core/bench-program.js';
import { clangRunner } from './stm32-device-build.js';
import { keepFirmware, nodeSources } from './device-build.js';

/** The node `node` of the project `name` (its System `sys`: { files, preferred }) built by clang and ld.lld in WebAssembly (`run`:
 *  clangRunner's, a test's): compileOne's result. */
export async function compileRp2040Node(job, name, sys, node, run = clangRunner((l) => job.log(l))) {
  const prog = nodeRp2040(node, sys.files);
  if (prog.error) throw new Error(prog.error);
  const { own, record } = await nodeSources(job, name, sys, node, prog);
  const r = await buildRp2040Node(node, { ...prog, sources: own.sources }, own.read, run, { where: 'in WebAssembly on this computer' });
  job.checkCancelled?.();
  for (const l of r.lines) job.log(l);
  if (!r.ok) throw new Error(r.error);
  const uf2 = P.safeJoin(P.projectDir(name), uf2Path(node.id, prog.hex));
  return keepFirmware(name, node, prog, r, record, { written: async () => {   // (the .uf2 of the build before: Program makes this one's)
    const own = await fs.stat(uf2).then(() => noteRemoved(uf2), () => null);   // (the server's own, never told as another program's, #10113)
    await fs.rm(uf2, { force: true });
    if (own) noteGone(own);
  } });
}
