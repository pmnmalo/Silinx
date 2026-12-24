// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A Raspberry Pi Pico's C program built by the local server (#9231, phase 2): its node's Build (POST /projects/:p/firmware,
// the bench's Build All, the MCP's run_process build), as an STM32's with no arm-none-eabi-gcc (server/stm32-device-build.js
// compileStm32NodeClang): its folder's C and assembly (core/bench-plan.js nodeRp2040) compiled and linked by clang and
// ld.lld in WebAssembly (@silinx/clang-arm in Node, in its sandbox: no trust asked; installed or downloaded by its first
// use, server/clang-arm.js), core/rp2040-device-build.js as the browser edition builds it; its image written as the node's
// firmware <id>/build/<id>.hex (a project's files are text), the ELF kept for its debugger, its memory report.
import fs from 'node:fs/promises';
import path from 'node:path';
import * as P from './projects.js';
import { noteRemoved } from './own-writes.js';
import { nodeRp2040 } from '../core/bench-plan.js';
import { debugElfPath, elfText } from '../core/c-debug.js';
import { takeBuildRecord, writeBuildRecord } from './bench-plan.js';
import { writeMemoryReport } from './mcu-memory.js';
import { listedCode, withListed } from '../core/listed-code.js';
import { buildRp2040Node } from '../core/rp2040-device-build.js';
import { uf2Path } from '../core/bench-program.js';
import { clangRunner } from './stm32-device-build.js';

/** The node `node` of the project `name` (its System `sys`: { files, preferred }) built by clang and ld.lld in WebAssembly (`run`:
 *  clangRunner's, a test's): compileOne's result. */
export async function compileRp2040Node(job, name, sys, node, run = clangRunner((l) => job.log(l))) {
  const prog = nodeRp2040(node, sys.files);
  if (prog.error) throw new Error(prog.error);
  // (the modules it lists, as an STM32's: a drawing's C for the RP2040 not made yet, said)
  const listed = await listedCode(node, sys.files, (f) => P.readFile(name, f), sys.preferred);
  for (const l of [...listed.lines, ...listed.errors]) job.log(l);
  if (listed.errors.length) throw new Error(`${node.id}: a module it lists is not made (${listed.errors.length} error(s))`);
  const record = await takeBuildRecord(name, { ...node, firmware: node.firmware || prog.hex }, [...prog.sources, ...listed.units.map((u) => u.from)]);
  const own = withListed(node.id, prog.sources, (f) => P.readFile(name, f), listed.units);
  const r = await buildRp2040Node(node, { ...prog, sources: own.sources }, own.read, run, { where: 'in WebAssembly on this computer' });
  job.checkCancelled?.();
  for (const l of r.lines) job.log(l);
  if (!r.ok) throw new Error(r.error);
  await P.writeFile(name, prog.hex, r.hex);
  const uf2 = P.safeJoin(P.projectDir(name), uf2Path(node.id, prog.hex));
  if (await fs.stat(uf2).then(() => true, () => false)) noteRemoved(uf2);   // (the server's own, never told as another program's, #10113)
  await fs.rm(uf2, { force: true });   // (the .uf2 of the build before: Program makes this one's)
  await P.writeFile(name, debugElfPath(node.id), elfText(r.elf));
  await fs.mkdir(P.safeJoin(P.projectDir(name), path.join('build', 'nodes', node.id, 'firmware')), { recursive: true });
  await writeBuildRecord(name, node, record);
  await writeMemoryReport(name, r.memory);
  return { node: node.id, hex: prog.hex, warnings: r.warnings, set: !node.firmware };
}
