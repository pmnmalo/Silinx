// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A processor node's variables for a Simulate run (#6558, #6541's phase 2c): an assembly program's named data, an AVR's
// .dseg labels (core/avr-asm.js), a PIC24's .bss ones (silinx-pic24's assembler), its source assembled again when the run
// is made and matched with the firmware it runs (the .hex its Build made from it: a source edited since, or a firmware
// made elsewhere, has none), each { name, addr, size } of up to 4 bytes (a wave of 8, 16 or 32 bits; a larger one, a
// buffer, left out). The adapters record their changes (core/bench-sim-avr.js, core/bench-sim-pic24.js watchVars). An
// Arduino sketch's are its globals, from its Build's ELF (#6618: core/c-debug.js); a PIC24's C program's, from XC16's
// (#7069: core/pic24-c-debug.js); an STM32's C program's, from its Build's ELF (#7068: core/stm32-debug.js); an MSP430's
// C or assembly program's, from its Build's ELF (#7071: core/msp430-debug.js); a Raspberry Pi Pico's C program's, from
// its Build's ELF (#9231: core/stm32-debug.js, an ARM's as an STM32's); an ESP32-C3's C program's, from its Build's ELF, a
// RISC-V's (#9232: the same reader); a PIC32's C program's, from its Build's ELF (#12187: core/pic32-debug.js). Isomorphic
// module.
import { nodeAssembly, nodeSketch } from './avr-compile.js';
import { sketchDebug, debugElfPath, elfFromText } from './c-debug.js';
import { relInNode } from './bench-layout.js';
import { readFirmware } from './avr-firmware.js';
import { avrFlash } from './avr-chips.js';
import { nodePic24Assembly } from './pic24-asm-program.js';
import { isXc16, nodeProgram } from './xc16-compile.js';
import { pic24CDebug } from './pic24-c-debug.js';
import { mcuBoard } from './bench-doc.js';
import { BUILDS } from './device-classes.js';
import { isRa4m1, isStm32, nodeArm, isMsp430, nodeMsp430, isEsp32c3C, nodeEsp32c3, isRp2040C, nodeRp2040, isPic32, nodePic32 } from './bench-plan.js';
import { stm32HexDebug } from './stm32-debug.js';
import { msp430HexDebug } from './msp430-debug.js';
import { pic32HexDebug } from './pic32-debug.js';

// what an ESP32-C3's ELF is: its machine (EM_RISCV), its globals' addresses (its SRAM's, its data's)
const ESP32C3_ELF = { machine: 243, ram: [0x3fc80000, 0x3fce0000] };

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
 *  (each instruction's line: its address, the CPU's PC there, #6565), lines ([{ file, line, addr }]: its lines in every
 *  file, an Arduino sketch's from its ELF, #6618) }, or null. */
export async function programDebug(node, files, read, hex) {
  if (!mcuBoard(node?.board) || !/\.hex$/i.test(String(node.firmware ?? '')) || typeof hex !== 'string') return null;
  if (BUILDS[mcuBoard(node.board).build]?.noLines) return null;   // (a PIC16's C lines and variables: not shown yet, #10325)
  let r, file;
  try {
    // (an STM32's C, #7068, an Arduino Uno R4's, #10124, a Raspberry Pi Pico's, #9231, an ESP32-C3's, #9232: its Build's ELF, the .hex's)
    const c3 = isEsp32c3C(node);
    if (isStm32(node) || isRa4m1(node) || isRp2040C(node) || c3) {
      const prog = (c3 ? nodeEsp32c3 : isStm32(node) || isRa4m1(node) ? nodeArm : nodeRp2040)(node, files);
      if (prog.error || prog.hex !== node.firmware) return null;
      const d = await stm32HexDebug(node, files, read, hex, c3 ? ESP32C3_ELF : undefined);
      return d && { ...d, vars: d.data.filter(v => v.size <= VAR_MAX) };
    }
    // (an MSP430's C and assembly, #7071: its Build's ELF, msp430-elf-gcc's, the .hex's)
    if (isMsp430(node)) {
      const prog = nodeMsp430(node, files);
      if (prog.error || prog.hex !== node.firmware) return null;
      return await msp430HexDebug(node, files, read, hex, prog.device);
    }
    // (a PIC32's C, #12187: its Build's ELF, mipsel-elf-gcc's, the .hex's)
    if (isPic32(node)) {
      const prog = nodePic32(node, files);
      if (prog.error || prog.hex !== node.firmware) return null;
      return await pic32HexDebug(node, files, read, hex);
    }
    if (isXc16(node)) {
      const prog = nodePic24Assembly(node, files);
      // (a C program's, #7069: its Build's ELF, XC16's)
      if (!prog) return pic24CDebugOf(node, files, read, hex);
      if (prog.error || prog.hex !== node.firmware) return null;
      file = prog.main;
      const { assembleProgram } = await import('../packages/silinx-pic24/src/asm.js');
      r = assembleProgram(await read(prog.main), { file: prog.main });
      if (r.errors.length || !r.hex) return null;
      const { parseHex } = await import('../packages/silinx-pic24/src/hex.js');
      const [a, b] = [parseHex(r.hex), parseHex(hex)];
      if (!sameWords([...a.program], [...b.program]) || a.config.size !== b.config.size) return null;
    } else {
      const asm = nodeAssembly(node, files);
      if (!asm) return sketchDebugOf(node, files, read, hex);
      if (asm.hex !== node.firmware) return null;
      file = asm.main;
      const { avrAssemble, avrNames } = await import('./avr-asm.js');
      r = avrAssemble(await read(asm.main), { file: asm.main, names: await avrNames(mcuBoard(node.board)?.mcu) });
      if (r.errors.length || !r.hex) return null;
      const [a, b] = [readFirmware('a.hex', r.hex, avrFlash(node.board)), readFirmware('b.hex', hex, avrFlash(node.board))];
      if (a.error || b.error || !sameWords([...a.program], [...b.program])) return null;
    }
  } catch { return null; }
  // (its routines, the labels of its code, and its data's, for the debugger's call stack and memory, #6609)
  const data = r.data ?? [], dataNames = new Set(data.map(v => v.name));
  const routines = Object.entries(r.labels ?? {}).filter(([n]) => !dataNames.has(n)).map(([name, addr]) => ({ name, addr }));
  const code = r.code ?? {};
  return { file, vars: data.filter(v => v.size <= VAR_MAX), data, routines, code, lines: Object.entries(code).map(([line, addr]) => ({ file, line: Number(line), addr })) };
}

// a PIC24's or a dsPIC33's (#11044) C program's (#7069): its Build's ELF (XC16's, core/pic24-c-debug.js), its firmware's; its sources its build
// folder's src/ (server/xc16-compile.js), its globals its variables
async function pic24CDebugOf(node, files, read, hex) {
  const prog = nodeProgram(node, files);
  if (prog.error || prog.hex !== node.firmware) return null;
  let elf;
  try { elf = elfFromText(await read(debugElfPath(node.id))); } catch { return null; }
  if (!elf) return null;
  const chip = await (await import('./xc16-chip.js')).xc16Chip(node.board);
  let program;
  try { program = chip.parse(hex).program; } catch { return null; }
  // (its sources by their build folder's names, src/…, or by their own in the node's folder, as XC16 built elsewhere has them)
  const names = Object.fromEntries(prog.units.flatMap(f => [[relInNode(f, node.id), f], [`src/${relInNode(f, node.id)}`, f]]));
  const d = pic24CDebug(elf, program, names, chip.ram);
  return d && { file: d.lines[0].file, vars: d.data.filter(v => v.size <= VAR_MAX), data: d.data, routines: d.routines, code: {}, lines: d.lines };
}

// an Arduino sketch's (#6618): its Build's ELF, its firmware's (core/c-debug.js), its globals its variables
async function sketchDebugOf(node, files, read, hex) {
  const sketch = nodeSketch(node, files);
  if (sketch.error || sketch.hex !== node.firmware) return null;
  let elf;
  try { elf = elfFromText(await read(debugElfPath(node.id))); } catch { return null; }
  const fw = elf && readFirmware('b.hex', hex, avrFlash(node.board));
  if (!fw || fw.error) return null;
  const names = Object.fromEntries(sketch.sources.map(f => [relInNode(f, node.id), f]));
  const d = sketchDebug(elf, fw.program, names);
  return d && { file: sketch.main, vars: d.data.filter(v => v.size <= VAR_MAX), data: d.data, routines: d.routines, code: {}, lines: d.lines };
}

