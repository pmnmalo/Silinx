// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A System's STM32 node built by the local server (#6647, phase 5): its node's Build (POST /projects/:p/firmware, the
// System's Build All, the MCP's run_process build). Its folder's C and assembly (core/bench-plan.js nodeStm32) compiled by the
// user's arm-none-eabi-gcc (server/zynq-ps-compile.js detectArmGcc: this computer's; its ISE machine's image is not used
// for an STM32 yet) in build/nodes/<id>/firmware/ (server/stm32-compile.js), the ELF checked in the part's flash, its
// image written as the node's firmware <id>/<id>.hex (a project's files are text), the ELF kept for its debugger
// (build/nodes/<id>/firmware.elf.b64, as an Arduino's), the compiler's errors and warnings by the project's file and line,
// its memory report. With no arm-none-eabi-gcc here, or for a project not trusted, by clang and ld.lld in WebAssembly
// (@silinx/clang-arm in Node, in its sandbox: core/stm32-device-build.js, as the browser edition builds it), installed or
// downloaded by its first use (#7817, server/clang-arm.js; #7787: an example's firmware built before it runs).
import fs from 'node:fs/promises';
import path from 'node:path';
import * as P from './projects.js';
import { mcuBoard } from '../core/bench-doc.js';
import { isRa4m1, nodeArm, nodeStm32 } from '../core/bench-plan.js';
import { stm32Program } from '../core/stm32-compile.js';
import { debugElfPath, elfText } from '../core/c-debug.js';
import { firmwareMemory, memoryLines } from '../core/mcu-memory.js';
import { writeHex } from '../packages/silinx-cortexm/src/image.js';
import { takeBuildRecord, writeBuildRecord } from './bench-plan.js';
import { writeMemoryReport } from './mcu-memory.js';
import { listedCode, withListed } from '../core/listed-code.js';
import { buildStm32Node } from '../core/stm32-device-build.js';
import { buildRa4m1Node } from '../core/ra4m1-device-build.js';
import { clangArm } from './clang-arm.js';

const decoder = new TextDecoder();

/** @silinx/clang-arm's commands as core/stm32-clang.js's runner: { tree, output, ok }; log(line) says its download (#7817;
 *  `opts`: server/clang-arm.js clangArm's, a test's; `module`: the package's, had already). */
export const clangRunner = (log = () => {}, opts = {}) => async (tool, args, tree) => {
  const { commands } = opts.module ?? await clangArm({ log, ...opts });
  let output = '';
  const o = { stdout: b => { if (b) output += decoder.decode(b); }, stderr: b => { if (b) output += decoder.decode(b); } };
  try {
    return { tree: await commands[tool](args, tree, o), output, ok: true };
  } catch (e) {
    return { tree, output: `${output}${e.code === undefined ? e.message : ''}`, ok: false };
  }
};
/** The runner with no download said (Try it's, server/stm32-try.js). */
export const clangHere = clangRunner();

/** arm-none-eabi-gcc on this computer for an STM32's build (`detect`: detectArmGcc, a test's): its detection, or an Error
 *  that says what is missing. */
export async function stm32Gcc(detect = null) {
  const g = await (detect ?? (await import('./zynq-ps-compile.js')).detectArmGcc)();
  if (g.via !== 'local') throw new Error(`an STM32 node's Build needs arm-none-eabi-gcc on this computer (the Arm GNU Toolchain): ${g.local?.reason ?? g.reason}`);
  return g;
}

/** The node `node` of the project `name` (its System `sys`: { files }) built by `gcc` (stm32Gcc's): compileOne's result. */
export async function compileStm32Node(job, name, sys, node, gcc) {
  const prog = nodeStm32(node, sys.files);
  if (prog.error) throw new Error(prog.error);
  // (the drawn modules it lists, #7388: their C made for its pins, #7842, units of its build beside its own)
  const listed = await listedCode(node, sys.files, (f) => P.readFile(name, f), sys.preferred);
  for (const l of [...listed.lines, ...listed.errors]) job.log(l);
  if (listed.errors.length) throw new Error(`${node.id}: a module it lists is not made (${listed.errors.length} error(s))`);
  const record = await takeBuildRecord(name, { ...node, firmware: node.firmware || prog.hex }, [...prog.sources, ...listed.units.map((u) => u.from)]);
  const own = withListed(node.id, prog.sources, (f) => P.readFile(name, f), listed.units);
  const b = mcuBoard(node.board);
  const build = stm32Program(prog.part, own.sources, { dir: node.id, name: node.id });
  if (build.error) throw new Error(build.error);
  job.log(`${node.id}: its program (${build.units.length} C and assembly file(s) of ${node.id}/) for the ${b.mcu} (${b.name}), by arm-none-eabi-gcc ${gcc.version || ''} on this computer, in build/nodes/${node.id}/firmware/.`.replace(' gcc  on', ' gcc on'));
  const texts = Object.fromEntries(await Promise.all(own.sources.map(async f => [f, await own.read(f)])));
  const { compileStm32 } = await import('./stm32-compile.js');
  const root = P.safeJoin(P.projectDir(name), path.join('build', 'nodes', node.id, 'firmware'));
  const r = await compileStm32({ gcc: gcc.path, prog: build, texts, root });
  job.checkCancelled?.();
  for (const l of [...r.errors, ...r.warnings]) job.log(l);
  if (!r.elf || r.errors.length) throw new Error(`${node.id}: its program did not build (${r.errors.length || 1} error(s), ${r.warnings.length} warning(s))`);
  await P.writeFile(name, prog.hex, writeHex(r.image.segments, r.image.entry));
  await P.writeFile(name, debugElfPath(node.id), elfText(r.elf));
  await writeBuildRecord(name, node, record);
  job.log(`${node.id}: its firmware ${prog.hex}, ${r.image.flash} byte(s) of flash.`);
  const memory = firmwareMemory(node, { flash: r.image.flash, ram: r.image.sram });
  for (const l of memoryLines(memory)) job.log(l);
  await writeMemoryReport(name, memory);
  return { node: node.id, hex: prog.hex, size: r.image.flash, warnings: r.warnings.length + memory.warnings.length, set: !node.firmware };
}

/** The node `node` of the project `name` (its System `sys`: { files, preferred }) built by clang and ld.lld in WebAssembly
 *  (`run`: clangHere, a test's), as compileStm32Node builds it by gcc (#7787), or an Arduino Uno R4's (#10124: by clang alone):
 *  compileOne's result. */
export async function compileStm32NodeClang(job, name, sys, node, run = clangRunner((l) => job.log(l))) {
  const prog = nodeArm(node, sys.files);
  if (prog.error) throw new Error(prog.error);
  const listed = await listedCode(node, sys.files, (f) => P.readFile(name, f), sys.preferred);
  for (const l of [...listed.lines, ...listed.errors]) job.log(l);
  if (listed.errors.length) throw new Error(`${node.id}: a module it lists is not made (${listed.errors.length} error(s))`);
  const record = await takeBuildRecord(name, { ...node, firmware: node.firmware || prog.hex }, [...prog.sources, ...listed.units.map((u) => u.from)]);
  // (the modules it lists: their C beside its own, #7842)
  const own = withListed(node.id, prog.sources, (f) => P.readFile(name, f), listed.units);
  const r = await (isRa4m1(node) ? buildRa4m1Node : buildStm32Node)(node, { ...prog, sources: own.sources }, own.read, run, { where: 'in WebAssembly on this computer' });
  job.checkCancelled?.();
  for (const l of r.lines) job.log(l);
  if (!r.ok) throw new Error(`${node.id}: ${r.error}`);
  await P.writeFile(name, prog.hex, r.hex);
  await P.writeFile(name, debugElfPath(node.id), elfText(r.elf));
  await fs.mkdir(P.safeJoin(P.projectDir(name), path.join('build', 'nodes', node.id, 'firmware')), { recursive: true });
  await writeBuildRecord(name, node, record);
  await writeMemoryReport(name, r.memory);
  return { node: node.id, hex: prog.hex, warnings: r.warnings, set: !node.firmware };
}
