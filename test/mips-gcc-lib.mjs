// Test helper (not a test file): a PIC32's C (#11103) built by @silinx/mips-gcc in this process, as the local server's Build
// builds it, the package kept in the tests' shared folder (SILINX_MIPS_GCC_DIR, else the system's temporary folder's
// silinx-mips-gcc-tests/<version>; downloaded by the first run, as msp430-gcc's tests do); its .hex run on the board.
//
//   exampleBuild(dir)          core/pic32-device-build.js's result for the .c and .h of the folder `dir` (an example's pic32/)
//   builtHex(files)            the .hex of the program `files` (name -> text), its lines asserted to have no error or warning
//   board(hex)                 { node, board, lit() (its LEDs lit), run(ms) (to that time), messages() (but its notes) }
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MIPS_GCC } from '../core/mips-gcc-pin.js';
import { buildPic32Node } from '../core/pic32-device-build.js';
import { nodePic32 } from '../core/bench-plan.js';
import { Pic32Explorer1632, Pic32Node } from '../packages/silinx-pic24/src/pic32/index.js';

process.env.SILINX_MIPS_GCC_DIR ??= path.join(os.tmpdir(), 'silinx-mips-gcc-tests', MIPS_GCC.version);
export const NODE = { id: 'pic32', kind: 'mcu', board: 'explorer-1632-pic32' };
/** The lines of a build that are errors or warnings. */
export const told = (lines) => lines.filter((l) => /^(ERROR|WARNING)/.test(l));

/** The program `files` (name -> text) of the node built: buildPic32Node's result. */
export async function buildFiles(files) {
  const { serverMipsGcc } = await import('../server/mips-gcc.js');
  const paths = Object.fromEntries(Object.entries(files).map(([f, t]) => [`pic32/${f}`, t]));
  return buildPic32Node(await serverMipsGcc(), NODE, nodePic32(NODE, Object.keys(paths)), async (f) => paths[f]);
}
export async function builtHex(files) {
  const r = await buildFiles(files);
  assert.deepEqual([r.ok, told(r.lines)], [true, []], r.lines.join('\n'));
  return r.hex;
}
const built = new Map();
export function exampleBuild(dir) {
  if (!built.has(dir)) built.set(dir, buildFiles(Object.fromEntries(fs.readdirSync(dir).filter((f) => /\.[ch]$/.test(f)).map((f) => [f, fs.readFileSync(path.join(dir, f), 'utf8')]))));
  return built.get(dir);
}
export function board(hex) {
  const node = new Pic32Node({ hex }), b = new Pic32Explorer1632(node);
  return { node, board: b, lit: () => Object.entries(b.leds()).filter(([, on]) => on).map(([d]) => d), run: (ms) => node.run(ms * 1e9), messages: () => node.messages().filter((m) => m.kind !== 'info') };
}
