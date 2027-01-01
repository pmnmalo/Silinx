// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A bench's PIC32 node built by the local server (#11103): its node's Build (POST /projects/:p/firmware, Build All, the
// MCP's run_process build). Its folder's C (core/bench-plan.js nodePic32) compiled by GNU GCC in WebAssembly
// (@silinx/mips-gcc, downloaded once and kept: server/mips-gcc.js) as the browser's Build does (core/pic32-device-build.js),
// its Intel HEX written as the node's firmware <id>/build/<id>.hex, the compiler's errors and warnings by the project's
// file and line, its memory report. Nothing native runs: no tool of this computer's, no trust asked.
import * as P from './projects.js';
import { nodePic32 } from '../core/bench-plan.js';
import { buildPic32Node } from '../core/pic32-device-build.js';
import { keepFirmware, nodeSources } from './device-build.js';

/** The node `node` of the project `name` (its System `sys`: { files }) built: compileOne's result. */
export async function compilePic32Node(job, name, sys, node) {
  const prog = nodePic32(node, sys.files);
  if (prog.error) throw new Error(prog.error);
  const { own, record } = await nodeSources(job, name, sys, node, prog);
  const { serverMipsGcc } = await import('./mips-gcc.js');
  const gcc = await serverMipsGcc({ log: (l) => job.log(l) });
  job.checkCancelled?.();
  const r = await buildPic32Node(gcc, node, { ...prog, sources: own.sources }, own.read);
  for (const l of r.lines) job.log(l);
  if (!r.ok) throw new Error(r.error);
  return keepFirmware(name, node, prog, r, record);
}
