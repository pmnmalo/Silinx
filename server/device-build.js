// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A processor node's Build on the local server, the part its processors share (#11032: stm32-, rp2040-, esp32c3-, msp430- and
// pic16-device-build.js): what it builds (its sources, the modules it lists) with its build's record, then what the build made kept in
// the project: its firmware, its ELF for the debugger, its record, its memory report.
import fs from 'node:fs/promises';
import path from 'node:path';
import * as P from './projects.js';
import { debugElfPath, elfText } from '../core/c-debug.js';
import { listedCode, withListed } from '../core/listed-code.js';
import { takeBuildRecord, writeBuildRecord } from './bench-plan.js';
import { writeMemoryReport } from './mcu-memory.js';

/** A node's program `prog` (nodeStm32's, nodeRp2040's…) with the drawn modules it lists (#7388: their C made for its pins, #7842, beside
 *  its own sources): { own: { sources, read }, record (its build's, taken before it) }; a module that is not made is an Error, said. */
export async function nodeSources(job, name, sys, node, prog) {
  const read = (f) => P.readFile(name, f);
  const listed = await listedCode(node, sys.files, read, sys.preferred);
  for (const l of [...listed.lines, ...listed.errors]) job.log(l);
  if (listed.errors.length) throw new Error(`${node.id}: a module it lists is not made (${listed.errors.length} error(s))`);
  const record = await nodeRecord(name, node, prog, listed.units.map((u) => u.from));
  return { own: withListed(node.id, prog.sources, read, listed.units), record };
}

/** The record of a node's build, taken before it: its sources and `more`. */
export const nodeRecord = (name, node, prog, more = []) => takeBuildRecord(name, { ...node, firmware: node.firmware || prog.hex }, [...prog.sources, ...more]);

/** What a node's build `r` made ({ hex, elf?, memory, warnings, size? }) kept in the project; `written()` once its firmware is.
 *  → compileOne's result. */
export async function keepFirmware(name, node, prog, r, record, { written = async () => {} } = {}) {
  await P.writeFile(name, prog.hex, r.hex);
  await written();
  if (r.elf) await P.writeFile(name, debugElfPath(node.id), elfText(r.elf));
  // (its record in its build's folder, build/nodes/<id>/firmware/: made here, nothing else writes there)
  await fs.mkdir(P.safeJoin(P.projectDir(name), path.join('build', 'nodes', node.id, 'firmware')), { recursive: true });
  await writeBuildRecord(name, node, record);
  await writeMemoryReport(name, r.memory);
  return { node: node.id, hex: prog.hex, ...(r.size === undefined ? {} : { size: r.size }), warnings: r.warnings, set: !node.firmware };
}
