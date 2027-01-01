// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Try it a PIC32's assembly routine on the local server (#12186): the MCP's try_it with a PIC32 node's .s or .S, its program
// built by GNU as and ld in WebAssembly (@silinx/mips-gcc, server/mips-gcc.js) as its Build builds it, the routine called on
// the emulated PIC32MX (core/try-routine.js tryRoutine, core/try-asm-pic32.js), as the page's Try it does in its worker. The
// tools run in their sandbox, on the node's sources alone: no trust is asked.
import * as P from './projects.js';
import { relInNode } from '../core/bench-layout.js';
import { nodePic32 } from '../core/bench-plan.js';
import { buildPic32Asm } from '../core/try-asm-pic32.js';
import { tryRoutine, TRY_CYCLES } from '../core/try-routine.js';

/** The routine `routine` of the PIC32 node `node`'s assembly file `file` (a project's path) of the project `name` called with
 *  the registers `regs` ({ a0: 5 }): tryRoutine's result with its node. Throws an HttpError when its node's program is not
 *  buildable or has no such file. */
export async function tryPic32Asm(name, node, { file, routine, regs = {}, maxCycles = TRY_CYCLES, gcc }) {
  const prog = nodePic32(node, await P.fileTree(name));
  if (prog.error) throw new P.HttpError(400, prog.error);
  if (!prog.sources.includes(file)) throw new P.HttpError(404, `no file '${file}' in the project '${name}'`);
  const files = {}, own = relInNode(file, node.id);
  for (const f of prog.sources) files[relInNode(f, node.id)] = await P.readFile(name, f);
  const build = async () => buildPic32Asm(gcc ?? await (await import('./mips-gcc.js')).serverMipsGcc({ log: () => {} }), { files, device: prog.device, file: own, label: routine });
  return { node: node.id, ...await tryRoutine({ board: node.board, source: files[own], file, label: routine, regs, maxCycles, build }) };
}
