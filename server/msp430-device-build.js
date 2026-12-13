// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A System's MSP430 node built by the local server (#6648, phase 4b): its node's Build (POST /projects/:p/firmware, the
// System's Build All, the MCP's run_process build). Its folder's C and assembly (core/bench-plan.js nodeMsp430) compiled
// by TI's msp430-elf-gcc in WebAssembly (@silinx/msp430-gcc, downloaded once and kept: server/msp430-gcc.js) as the
// browser's Build does (core/msp430-device-build.js), its Intel HEX written as the node's firmware <id>/<id>.hex, its ELF
// kept for its debugger (build/nodes/<id>/firmware.elf.b64, as an STM32's), the compiler's errors and warnings by the
// project's file and line, its memory report. Nothing native runs: no tool of this computer's.
import fs from 'node:fs/promises';
import path from 'node:path';
import * as P from './projects.js';
import { nodeMsp430 } from '../core/bench-plan.js';
import { buildMsp430Node } from '../core/msp430-device-build.js';
import { listedCode, withListed } from '../core/listed-code.js';
import { debugElfPath, elfText } from '../core/c-debug.js';
import { takeBuildRecord, writeBuildRecord } from './bench-plan.js';
import { writeMemoryReport } from './mcu-memory.js';

/** The node `node` of the project `name` (its System `sys`: { files }) built: compileOne's result. */
export async function compileMsp430Node(job, name, sys, node) {
  const prog = nodeMsp430(node, sys.files);
  if (prog.error) throw new Error(prog.error);
  // (the drawn modules it lists, #7388: their C made for its pins, #7842, beside its own sources)
  const listed = await listedCode(node, sys.files, (f) => P.readFile(name, f), sys.preferred);
  for (const l of [...listed.lines, ...listed.errors]) job.log(l);
  if (listed.errors.length) throw new Error(`${node.id}: a module it lists is not made (${listed.errors.length} error(s))`);
  const own = withListed(node.id, prog.sources, (f) => P.readFile(name, f), listed.units);
  const record = await takeBuildRecord(name, { ...node, firmware: node.firmware || prog.hex }, [...prog.sources, ...listed.units.map((u) => u.from)]);
  const { serverMsp430Gcc } = await import('./msp430-gcc.js');
  const gcc = await serverMsp430Gcc({ log: (l) => job.log(l) });
  job.checkCancelled?.();
  const r = await buildMsp430Node(gcc, node, { ...prog, sources: own.sources }, own.read);
  for (const l of r.lines) job.log(l);
  if (!r.ok) throw new Error(r.error);
  await P.writeFile(name, prog.hex, r.hex);
  if (r.elf) await P.writeFile(name, debugElfPath(node.id), elfText(r.elf));
  // (its record in its build's folder, build/nodes/<id>/firmware/: made here, nothing else writes there)
  await fs.mkdir(P.safeJoin(P.projectDir(name), path.join('build', 'nodes', node.id, 'firmware')), { recursive: true });
  await writeBuildRecord(name, node, record);
  await writeMemoryReport(name, r.memory);
  return { node: node.id, hex: prog.hex, size: r.size, warnings: r.warnings, set: !node.firmware };
}
