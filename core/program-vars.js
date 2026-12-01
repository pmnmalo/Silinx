// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A processor node's variables for a Simulate run (#6558, #6541's phase 2c): an assembly program's named data, an AVR's
// .dseg labels (core/avr-asm.js), a PIC24's .bss ones (silinx-pic24's assembler), its source assembled again when the run
// is made and matched with the firmware it runs (the .hex its Build made from it: a source edited since, or a firmware
// made elsewhere, has none), each { name, addr, size } of up to 4 bytes (a wave of 8, 16 or 32 bits; a larger one, a
// buffer, left out). The adapters record their changes (core/system-sim-avr.js, core/system-sim-pic24.js watchVars). A
// sketch's or a C program's (its .elf's symbols) are not yet. Isomorphic module.
import { nodeAssembly } from './avr-compile.js';
import { readFirmware } from './avr-firmware.js';
import { nodePic24Assembly } from './pic24-asm-program.js';
import { isPic24 } from './xc16-compile.js';
import { mcuBoard } from './system-doc.js';

/** The largest variable a wave shows (bytes). */
export const VAR_MAX = 4;

// two lists of words the same (an Intel HEX's records as they are laid out aside)
const sameWords = (a, b) => a.length === b.length && a.every((w, i) => w === b[i]);

/** The variables of the node `node` (a System's processor node) whose firmware's text is `hex`, from its folder's
 *  assembly source (`files` the project's paths, `read(path)` a file's text): [{ name, addr, size }], [] when it has
 *  none or its source does not make that firmware. */
export async function programVariables(node, files, read, hex) {
  return (await programDebug(node, files, read, hex))?.vars ?? [];
}

/** What a debugger knows of the node's program (programVariables' source, matched with its firmware): { file (its
 *  source's path), vars, data (its data labels, every size), routines ([{ name, addr }]: its code's labels, #6609), code
 *  (each instruction's line: its address, the CPU's PC there, #6565) }, or null. */
export async function programDebug(node, files, read, hex) {
  if (!mcuBoard(node?.board) || !/\.hex$/i.test(String(node.firmware ?? '')) || typeof hex !== 'string') return null;
  let r, file;
  try {
    if (isPic24(node)) {
      const prog = nodePic24Assembly(node, files);
      if (!prog || prog.error || prog.hex !== node.firmware) return null;
      file = prog.main;
      const { assembleProgram } = await import('../packages/silinx-pic24/src/asm.js');
      r = assembleProgram(await read(prog.main), { file: prog.main });
      if (r.errors.length || !r.hex) return null;
      const { parseHex } = await import('../packages/silinx-pic24/src/hex.js');
      const [a, b] = [parseHex(r.hex), parseHex(hex)];
      if (!sameWords([...a.program], [...b.program]) || a.config.size !== b.config.size) return null;
    } else {
      const asm = nodeAssembly(node, files);
      if (!asm || asm.hex !== node.firmware) return null;
      file = asm.main;
      const { avrAssemble } = await import('./avr-asm.js');
      r = avrAssemble(await read(asm.main), { file: asm.main });
      if (r.errors.length || !r.hex) return null;
      const [a, b] = [readFirmware('a.hex', r.hex), readFirmware('b.hex', hex)];
      if (a.error || b.error || !sameWords([...a.program], [...b.program])) return null;
    }
  } catch { return null; }
  // (its routines, the labels of its code, and its data's, for the debugger's call stack and memory, #6609)
  const data = r.data ?? [], dataNames = new Set(data.map(v => v.name));
  const routines = Object.entries(r.labels ?? {}).filter(([n]) => !dataNames.has(n)).map(([name, addr]) => ({ name, addr }));
  return { file, vars: data.filter(v => v.size <= VAR_MAX), data, routines, code: r.code ?? {} };
}

