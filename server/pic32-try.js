// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Try it a PIC32's C function on the local server (#11103): the MCP's try_it with a PIC32 node's .c. Its program built by GNU
// GCC in WebAssembly (@silinx/mips-gcc, server/mips-gcc.js) with a caller in place of its main, and run on the emulated
// PIC32MX (core/try-c-pic32.js), as the page's Try it does in its worker. The compiler runs in its sandbox, on the node's
// sources alone: no trust is asked.
import * as P from './projects.js';
import { relInNode } from '../core/bench-layout.js';
import { isPic32, nodePic32 } from '../core/bench-plan.js';
import { buildPic32Try, tryPic32Function } from '../core/try-c-pic32.js';

/**
 * The function `fn` of the PIC32 node's C file `file` (a project's path) of the project `name` called with `args`
 * (numbers): tryPic32Function's result with its node ({ node, …, lines } or { node, error }). Throws an HttpError when it
 * cannot be tried: no PIC32 node's file, not a .c, its node's program not buildable.
 */
export async function tryPic32(name, { file, fn, args = [], maxCycles, gcc }) {
  const { projectSystemOf } = await import('./bench-plan.js');
  const { model } = await projectSystemOf(name);
  const node = model.nodes.find(n => isPic32(n) && relInNode(file, n.id) != null);
  if (!node) throw new P.HttpError(400, `${file} is in no PIC32 node's folder of the project '${name}'`);
  if (!/\.c$/i.test(file)) throw new P.HttpError(400, `${file}: a PIC32's function is tried in its C (a .c file)`);
  const prog = nodePic32(node, await P.fileTree(name));
  if (prog.error) throw new P.HttpError(400, prog.error);
  if (!prog.sources.includes(file)) throw new P.HttpError(404, `no file '${file}' in the project '${name}'`);
  const files = {};
  for (const f of prog.sources) files[relInNode(f, node.id)] = await P.readFile(name, f);
  gcc ??= await (await import('./mips-gcc.js')).serverMipsGcc({ log: () => {} });
  const r = await tryPic32Function({ build: o => buildPic32Try(gcc, { files, device: prog.device, harness: o.harness, dir: `${node.id}/` }), files, file: relInNode(file, node.id), fn, args, maxCycles });
  return { node: node.id, ...r };
}
