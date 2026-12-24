// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A bench's PIC16 node built by the local server (#10325): its node's Build (POST /projects/:p/firmware, Build All, the MCP's
// run_process build). Its folder's C (core/bench-plan.js nodePic16) compiled by Silinx's own PIC16 C compiler, as the
// browser's Build does (core/pic16-device-build.js), its Intel HEX written as the node's firmware <id>/build/<id>.hex, the
// compiler's errors and warnings by the project's file and line, its memory report. Nothing native runs: no tool of this
// computer's, no trust asked.
import fs from 'node:fs/promises';
import path from 'node:path';
import * as P from './projects.js';
import { nodePic16 } from '../core/bench-plan.js';
import { buildPic16Node } from '../core/pic16-device-build.js';
import { takeBuildRecord, writeBuildRecord } from './bench-plan.js';
import { writeMemoryReport } from './mcu-memory.js';

/** The node `node` of the project `name` (its System `sys`: { files }) built: compileOne's result. */
export async function compilePic16Node(job, name, sys, node) {
  const prog = nodePic16(node, sys.files);
  if (prog.error) throw new Error(prog.error);
  const record = await takeBuildRecord(name, { ...node, firmware: node.firmware || prog.hex }, prog.sources);
  const r = await buildPic16Node(node, prog, (f) => P.readFile(name, f));
  for (const l of r.lines) job.log(l);
  if (!r.ok) throw new Error(r.error);
  await P.writeFile(name, prog.hex, r.hex);
  // (its record in its build's folder, build/nodes/<id>/firmware/: made here, nothing else writes there)
  await fs.mkdir(P.safeJoin(P.projectDir(name), path.join('build', 'nodes', node.id, 'firmware')), { recursive: true });
  await writeBuildRecord(name, node, record);
  await writeMemoryReport(name, r.memory);
  return { node: node.id, hex: prog.hex, size: r.size, warnings: r.warnings, set: !node.firmware };
}
