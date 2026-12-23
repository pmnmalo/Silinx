// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Try it a C function of an ESP32-C3's program on the local server (#9232): the MCP's try_it with its .c, as a Raspberry Pi
// Pico's (server/rp2040-try.js): built by clang for the RISC-V in WebAssembly in Node, in its sandbox (no trust asked), with
// a caller in place of its main, and run on the bench's ESP32-C3 (core/try-c-esp32c3.js).
import * as P from './projects.js';
import { relInNode } from '../core/bench-layout.js';
import { isEsp32c3C, nodeEsp32c3 } from '../core/bench-plan.js';
import { buildEsp32c3Try, tryEsp32c3Function } from '../core/try-c-esp32c3.js';
import { riscvRunner } from './esp32c3-device-build.js';

/**
 * The function `fn` of the ESP32-C3 node's C file `file` (a project's path) of the project `name` called with `args`
 * (numbers): tryEsp32c3Function's result with its node ({ node, …, lines } or { node, error }). Throws an HttpError when
 * it cannot be tried: no such node's file, not a .c, its node's program not buildable. `run`: a test's runner.
 */
export async function tryEsp32c3(name, { file, fn, args = [], maxCycles, run = riscvRunner(() => {}) }) {
  const { projectSystemOf } = await import('./bench-plan.js');
  const { model } = await projectSystemOf(name);
  const node = model.nodes.find(n => isEsp32c3C(n) && relInNode(file, n.id) != null);
  if (!node) throw new P.HttpError(400, `${file} is in the folder of no ESP32-C3 in C of the project '${name}'`);
  if (!/\.c$/i.test(file)) throw new P.HttpError(400, `${file}: an ESP32-C3's function is tried in its C (a .c file), not its assembly's routines yet`);
  const prog = nodeEsp32c3(node, await P.fileTree(name));
  if (prog.error) throw new P.HttpError(400, prog.error);
  if (!prog.sources.includes(file)) throw new P.HttpError(404, `no file '${file}' in the project '${name}'`);
  const rel = relInNode(file, node.id), files = { [rel]: await P.readFile(name, file) };
  const r = await tryEsp32c3Function({ build: o => buildEsp32c3Try(node, prog, f => P.readFile(name, f), run, o.harness), board: node.board, files, file: rel, fn, args, maxCycles });
  return { node: node.id, ...r };
}
