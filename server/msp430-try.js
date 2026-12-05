// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Try it an MSP430 LaunchPad's C function or assembly routine on the local server (#7082): the MCP's try_routine with an
// MSP430 node's .c or .s. Its program built by TI's msp430-elf-gcc in WebAssembly (@silinx/msp430-gcc, server/msp430-gcc.js),
// as the browser edition's Build and Try it build it in the page's worker: a C function's with a caller in place of its
// main (core/try-c-msp430.js buildMsp430Try, tryMsp430Function), an assembly routine's as its Build builds it
// (core/try-routine.js tryRoutine, core/try-asm-msp430.js), run on the emulated MSP430. The compiler runs in its sandbox,
// on the node's sources alone: no trust is asked.
import * as P from './projects.js';
import { relInNode } from '../core/system-layout.js';
import { isMsp430, nodeMsp430 } from '../core/system-plan.js';
import { buildMsp430Try, tryMsp430Function } from '../core/try-c-msp430.js';
import { tryRoutine, TRY_CYCLES } from '../core/try-routine.js';

// the MSP430 node of the file and its program: { node, prog, files (its sources' texts by their names in the build) }
async function nodeProgram(name, file, unit) {
  const { projectSystemOf } = await import('./system-plan.js');
  const { model } = await projectSystemOf(name);
  const node = model.nodes.find(n => isMsp430(n) && relInNode(file, n.id) != null);
  if (!node) throw new P.HttpError(400, `${file} is in no MSP430 node's folder of the project '${name}'`);
  if (!unit.test(file)) throw new P.HttpError(400, `${file}: an MSP430's ${unit === C ? 'function is tried in its C (a .c file)' : 'routine is tried in its assembly (a .s file)'}`);
  const prog = nodeMsp430(node, await P.fileTree(name));
  if (prog.error) throw new P.HttpError(400, prog.error);
  if (!prog.sources.includes(file)) throw new P.HttpError(404, `no file '${file}' in the project '${name}'`);
  const files = {};
  for (const f of prog.sources) files[relInNode(f, node.id)] = await P.readFile(name, f);
  return { node, prog, files };
}
const C = /\.c$/i, ASM = /\.(s|asm)$/i;

// the process's msp430-elf-gcc (downloaded once and kept)
const gccHere = async () => (await import('./msp430-gcc.js')).serverMsp430Gcc({ log: () => {} });

/**
 * The function `fn` of the MSP430 node's C file `file` (a project's path) of the project `name` called with `args`
 * (numbers): tryMsp430Function's result with its node ({ node, …, lines } or { node, error }). Throws an HttpError when it
 * cannot be tried: no MSP430 node's file, not a .c, its node's program not buildable.
 */
export async function tryMsp430(name, { file, fn, args = [], maxCycles, gcc }) {
  const { node, prog, files } = await nodeProgram(name, file, C);
  gcc ??= await gccHere();
  const r = await tryMsp430Function({ build: o => buildMsp430Try(gcc, { files, device: prog.device, harness: o.harness }), device: prog.device, files, file: relInNode(file, node.id), fn, args, dir: `${node.id}/`, ...(maxCycles ? { maxCycles } : {}) });
  return { node: node.id, ...r };
}

/**
 * The routine `routine` of the MSP430 node's assembly file `file` called with the registers `regs` ({ R12: 5 }), its node's
 * program built as its Build builds it: tryRoutine's result with its node. Throws an HttpError as tryMsp430.
 */
export async function tryMsp430Asm(name, { file, routine, regs = {}, maxCycles = TRY_CYCLES, gcc }) {
  const { node, prog, files } = await nodeProgram(name, file, ASM);
  gcc ??= await gccHere();
  const build = () => gcc.build({ files, device: prog.device, debug: true });
  const r = await tryRoutine({ board: node.board, source: files[relInNode(file, node.id)], file, label: routine, regs, maxCycles, build });
  return { node: node.id, ...r };
}
