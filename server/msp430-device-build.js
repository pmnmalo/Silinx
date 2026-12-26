// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A System's MSP430 node built by the local server (#6648, phase 4b): its node's Build (POST /projects/:p/firmware, the
// System's Build All, the MCP's run_process build). Its folder's C and assembly (core/bench-plan.js nodeMsp430) compiled
// by TI's msp430-elf-gcc in WebAssembly (@silinx/msp430-gcc, downloaded once and kept: server/msp430-gcc.js) as the
// browser's Build does (core/msp430-device-build.js), its Intel HEX written as the node's firmware <id>/<id>.hex, its ELF
// kept for its debugger (build/nodes/<id>/firmware.elf.b64, as an STM32's), the compiler's errors and warnings by the
// project's file and line, its memory report. Nothing native runs: no tool of this computer's.
import { nodeMsp430 } from '../core/bench-plan.js';
import { buildMsp430Node } from '../core/msp430-device-build.js';
import { keepFirmware, nodeSources } from './device-build.js';

/** The node `node` of the project `name` (its System `sys`: { files }) built: compileOne's result. */
export async function compileMsp430Node(job, name, sys, node) {
  const prog = nodeMsp430(node, sys.files);
  if (prog.error) throw new Error(prog.error);
  const { own, record } = await nodeSources(job, name, sys, node, prog);
  const { serverMsp430Gcc } = await import('./msp430-gcc.js');
  const gcc = await serverMsp430Gcc({ log: (l) => job.log(l) });
  job.checkCancelled?.();
  const r = await buildMsp430Node(gcc, node, { ...prog, sources: own.sources }, own.read);
  for (const l of r.lines) job.log(l);
  if (!r.ok) throw new Error(r.error);
  return keepFirmware(name, node, prog, r, record);
}
