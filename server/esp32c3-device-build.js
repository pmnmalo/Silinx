// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// An ESP32-C3's C program built by the local server (#9232, phase 4): its node's Build (POST /projects/:p/firmware, the
// bench's Build All, the MCP's run_process build), as a Raspberry Pi Pico's (server/rp2040-device-build.js): its folder's C
// and assembly compiled and linked by clang and ld.lld in WebAssembly (@silinx/clang-riscv in Node, in its sandbox: no
// trust asked; server/clang-riscv.js), core/esp32c3-device-build.js as the browser edition builds it; its image written as
// the node's firmware <id>/build/<id>.hex, the ELF kept for its debugger, its memory report.
import { nodeEsp32c3 } from '../core/bench-plan.js';
import { buildEsp32c3Node } from '../core/esp32c3-device-build.js';
import { clangRiscv } from './clang-riscv.js';
import { clangRunner } from './stm32-device-build.js';
import { keepFirmware, nodeSources } from './device-build.js';

/** clang-riscv's commands as core/stm32-clang.js's runner, the package had by the first step. */
export const riscvRunner = (log) => {
  let run = null;
  return async (...step) => (await (run ??= clangRiscv({ log }).then((module) => clangRunner(log, { module }))))(...step);
};

/** The node `node` of the project `name` (its System `sys`: { files, preferred }) built by clang and ld.lld in WebAssembly
 *  (`run`: a test's): compileOne's result. */
export async function compileEsp32c3Node(job, name, sys, node, run = riscvRunner((l) => job.log(l))) {
  const prog = nodeEsp32c3(node, sys.files);
  if (prog.error) throw new Error(prog.error);
  const { own, record } = await nodeSources(job, name, sys, node, prog);
  const r = await buildEsp32c3Node(node, { ...prog, sources: own.sources }, own.read, run, { where: 'in WebAssembly on this computer' });
  job.checkCancelled?.();
  for (const l of r.lines) job.log(l);
  if (!r.ok) throw new Error(r.error);
  return keepFirmware(name, node, prog, r, record);
}
