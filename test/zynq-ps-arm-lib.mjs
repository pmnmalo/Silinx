// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A PS program compiled for the ARM engine's tests (#4690), as the browser edition compiles it (core/zynq-ps-clang.js:
// Silinx's startup and linker script, clang and lld in WebAssembly).
import assert from 'node:assert/strict';
import { commands } from '@silinx/clang-arm';
import { psClangMessages, psClangSteps, psClangTree } from '../core/zynq-ps-clang.js';

/** The ELF of a PS program's C, with no message of the compiler. */
export async function compilePs(c) {
  const prog = { dir: 'ps', sources: ['ps/main.c'], units: ['ps/main.c'], startup: null, script: null, elf: 'out/a.elf' };
  let tree = psClangTree(prog, { 'ps/main.c': c }), said = '';
  const d = new TextDecoder(), io = { stdout: () => {}, stderr: (b) => { if (b) said += d.decode(b); } };
  for (const s of psClangSteps({ prog, units: ['src/main.c'] })) {
    try { tree = await commands[s.tool](s.args, tree, io); } catch { throw new Error(said); }
  }
  assert.deepEqual([psClangMessages(said), said], [{ errors: [], warnings: [] }, '']);
  return tree.out['a.elf'];
}
