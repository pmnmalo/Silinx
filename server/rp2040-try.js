// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Try it a C function of a Raspberry Pi Pico's program on the local server (#9231): the MCP's try_it with a Pico's .c, as an
// STM32's (server/stm32-try.js): built by clang in WebAssembly in Node, in its sandbox (no trust asked), with a caller in
// place of its main, and run on the bench's RP2040 (core/try-c-rp2040.js), its bootrom the local server's copy.
import * as P from './projects.js';
import './rp2040-firmware.js';
import { relInNode } from '../core/bench-layout.js';
import { isRp2040C, nodeRp2040 } from '../core/bench-plan.js';
import { buildRp2040Try, tryRp2040Function } from '../core/try-c-rp2040.js';
import { clangHere } from './stm32-device-build.js';

/**
 * The function `fn` of the Pico node's C file `file` (a project's path) of the project `name` called with `args`
 * (numbers): tryRp2040Function's result with its node ({ node, …, lines } or { node, error }). Throws an HttpError when
 * it cannot be tried: no such node's file, not a .c, its node's program not buildable.
 */
export async function tryRp2040(name, { file, fn, args = [], maxCycles, run = clangHere }) {
  const { projectSystemOf } = await import('./bench-plan.js');
  const { model } = await projectSystemOf(name);
  const node = model.nodes.find(n => isRp2040C(n) && relInNode(file, n.id) != null);
  if (!node) throw new P.HttpError(400, `${file} is in the folder of no Raspberry Pi Pico in C of the project '${name}'`);
  if (!/\.c$/i.test(file)) throw new P.HttpError(400, `${file}: a Raspberry Pi Pico's function is tried in its C (a .c file), not its assembly's routines yet`);
  const prog = nodeRp2040(node, await P.fileTree(name));
  if (prog.error) throw new P.HttpError(400, prog.error);
  if (!prog.sources.includes(file)) throw new P.HttpError(404, `no file '${file}' in the project '${name}'`);
  const rel = relInNode(file, node.id), files = { [rel]: await P.readFile(name, file) };
  const r = await tryRp2040Function({ build: o => buildRp2040Try(node, prog, f => P.readFile(name, f), run, o.harness), board: node.board, files, file: rel, fn, args, maxCycles });
  return { node: node.id, ...r };
}
