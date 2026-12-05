// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Try it a C function of an STM32 node on the local server (#7081): the MCP's try_routine with an STM32's .c. Its program
// built by clang and ld.lld in WebAssembly (@silinx/clang-arm, in Node), as the browser edition's Build and Try it build
// it in the page (core/stm32-clang.js), with a caller in place of its main (core/try-c-stm32.js buildStm32Try), and run on
// the emulated STM32 (tryStm32Function). clang runs in its sandbox, on the node's sources alone: no trust is asked.
import * as P from './projects.js';
import { relInNode } from '../core/system-layout.js';
import { nodeStm32 } from '../core/system-plan.js';
import { isStm32Board, buildStm32Try, tryStm32Function, TRY_STM32_CYCLES } from '../core/try-c-stm32.js';

const decoder = new TextDecoder();

// @silinx/clang-arm's commands as core/stm32-clang.js's runner: { tree, output, ok }
async function clangHere(tool, args, tree) {
  const { commands } = await import('@silinx/clang-arm');
  let output = '';
  const o = { stdout: b => { if (b) output += decoder.decode(b); }, stderr: b => { if (b) output += decoder.decode(b); } };
  try {
    return { tree: await commands[tool](args, tree, o), output, ok: true };
  } catch (e) {
    return { tree, output: `${output}${e.code === undefined ? e.message : ''}`, ok: false };
  }
}

/**
 * The function `fn` of the STM32 node's C file `file` (a project's path) of the project `name` called with `args`
 * (numbers): tryStm32Function's result with its node ({ node, …, lines } or { node, error }). Throws an HttpError when
 * it cannot be tried: no STM32 node's file, not a .c, its node's program not buildable.
 */
export async function tryStm32(name, { file, fn, args = [], maxCycles = TRY_STM32_CYCLES, run = clangHere }) {
  const { projectSystemOf } = await import('./system-plan.js');
  const { model } = await projectSystemOf(name);
  const node = model.nodes.find(n => isStm32Board(n.board) && relInNode(file, n.id) != null);
  if (!node) throw new P.HttpError(400, `${file} is in no STM32 node's folder of the project '${name}'`);
  if (!/\.c$/i.test(file)) throw new P.HttpError(400, `${file}: an STM32's function is tried in its C (a .c file)`);
  const prog = nodeStm32(node, await P.fileTree(name));
  if (prog.error) throw new P.HttpError(400, prog.error);
  if (!prog.sources.includes(file)) throw new P.HttpError(404, `no file '${file}' in the project '${name}'`);
  const files = { [relInNode(file, node.id)]: await P.readFile(name, file) };
  const r = await tryStm32Function({ build: o => buildStm32Try(node, prog, f => P.readFile(name, f), run, o.harness), board: node.board, files, file: relInNode(file, node.id), fn, args, maxCycles });
  return { node: node.id, ...r };
}
